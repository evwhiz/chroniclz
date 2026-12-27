#!/usr/bin/env node
// =============================================================================
// Chroniclz — Bounded Google Drive CI/CD Run Summary Updater
// =============================================================================
// Zero-dependency Node.js 22 script invoked by GitHub Actions after build &
// deploy finish. Writes a compact, size-bounded JSON summary
// (`chroniclz_cicd_run_summary.json`) to Google Drive so downstream Gemini
// agents can read deployment status and recent failures cheaply.
//
// Size guarantees:
//   - Rolling ring buffer (default: max 20 runs, newest first, deduped by run_id)
//   - Hard UTF-8 byte cap (default: 32 KB), pruning oldest runs if exceeded
//   - Compact failure tails only (stripped ANSI/timestamps, secret-scrubbed,
//     last 25 non-empty lines, max 1,200 chars)
//   - Compact `latest_by_env` pointers for O(1) prod/dev status checks
//
// Authentication:
//   - GDRIVE_SERVICE_ACCOUNT_KEY  (JSON key for a service account shared as
//                                   Editor on the existing Drive JSON file)
//
// Required target file:
//   - GDRIVE_LOG_FILE_ID           (Google Drive file ID of the JSON file)
//
// Optional overrides:
//   - CI_LOG_MAX_RUNS              (default: 20)
//   - CI_LOG_MAX_BYTES             (default: 32768)
//   - CI_LOG_MAX_ERROR_LINES       (default: 25)
//   - CI_LOG_MAX_ERROR_CHARS       (default: 1200)
//   - LOCAL_LOG_PATH               (read/write a local JSON file instead of Drive)
//   - DRY_RUN=true                 (print resulting JSON instead of writing)

import { createSign } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const SCHEMA_VERSION = 1;
export const DEFAULT_MAX_RUNS = 20;
export const DEFAULT_MAX_BYTES = 32_768;
export const DEFAULT_MAX_ERROR_LINES = 25;
export const DEFAULT_MAX_ERROR_CHARS = 1_200;
export const DEFAULT_MAX_COMMIT_MESSAGE_CHARS = 140;

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

// eslint-disable-next-line no-control-regex
const ANSI_REGEX = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
const TIMESTAMP_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\s*/;

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bya29\.[A-Za-z0-9\-_]{20,}\b/g,
  /\bAIza[0-9A-Za-z\-_]{20,}\b/g,
  /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
];

function positiveInt(value, fallback) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function sanitizeText(text) {
  let out = String(text ?? '').replace(ANSI_REGEX, '');
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, '[REDACTED]');
  }
  return out;
}

export function stripAnsiAndTimestamps(raw) {
  return sanitizeText(raw)
    .split(/\r?\n/)
    .map((line) => line.replace(TIMESTAMP_PREFIX_REGEX, '').trimEnd());
}

export function extractFailureTail(
  rawLog,
  {
    maxLines = DEFAULT_MAX_ERROR_LINES,
    maxChars = DEFAULT_MAX_ERROR_CHARS,
  } = {},
) {
  const cleanedLines = stripAnsiAndTimestamps(rawLog)
    .map((line) => line.replace(/^##\[(?:group|endgroup|command)\]/, '').trimEnd())
    .filter((line) => line.trim().length > 0);

  if (cleanedLines.length === 0) return null;

  const sliced = cleanedLines.slice(-maxLines);
  let tail = sliced.join('\n');
  let truncated = cleanedLines.length > sliced.length;

  if (tail.length > maxChars) {
    truncated = true;
    const budget = Math.max(0, maxChars - 2); // reserve for "…\n"
    tail = budget > 0 ? tail.slice(-budget) : '';
    const firstNewline = tail.indexOf('\n');
    if (firstNewline >= 0 && firstNewline < Math.floor(budget * 0.4)) {
      tail = tail.slice(firstNewline + 1);
    }
  }

  return truncated ? `…\n${tail}` : tail;
}

export function truncateCommitMessage(message, maxChars = DEFAULT_MAX_COMMIT_MESSAGE_CHARS) {
  const firstLine = sanitizeText(message).split(/\r?\n/, 1)[0].trim();
  if (!firstLine) return '';
  if (firstLine.length <= maxChars) return firstLine;
  return `${firstLine.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function determineOverallStatus({ buildResult, deployResult, syncResult }) {
  const results = [buildResult, deployResult, syncResult].filter(Boolean);
  if (results.includes('failure')) return 'failure';
  if (results.includes('cancelled')) return 'cancelled';
  const deployOk = deployResult === 'success' || !deployResult;
  const syncOk = syncResult === 'success' || !syncResult;
  if (buildResult === 'success' && deployOk && syncOk) {
    return 'success';
  }
  if (buildResult === 'success' && deployResult === 'skipped') return 'skipped';
  return 'unknown';
}

export function createEmptyDocument(repo, limits = {}) {
  return {
    schema_version: SCHEMA_VERSION,
    repo,
    updated_at: new Date().toISOString(),
    limits: {
      max_runs: limits.maxRuns ?? DEFAULT_MAX_RUNS,
      max_bytes: limits.maxBytes ?? DEFAULT_MAX_BYTES,
      max_error_lines: limits.maxErrorLines ?? DEFAULT_MAX_ERROR_LINES,
      max_error_chars: limits.maxErrorChars ?? DEFAULT_MAX_ERROR_CHARS,
      max_commit_message_chars: limits.maxCommitMessageChars ?? DEFAULT_MAX_COMMIT_MESSAGE_CHARS,
    },
    stats: {
      runs_retained: 0,
      total_runs_recorded: 0,
      pruned_runs_total: 0,
    },
    latest_by_env: {},
    runs: [],
  };
}

function buildEnvPointer(run, previousPointer) {
  const commitShort = run.commit_sha ? run.commit_sha.slice(0, 7) : '';
  const isDeployed = run.jobs?.deploy === 'success' && Boolean(run.url);
  const pointer = {
    status: run.status,
    run_id: run.run_id,
    run_number: run.run_number,
    commit_short: commitShort,
    branch: run.branch,
    finished_at: run.finished_at,
    url: isDeployed ? run.url : null,
    run_url: run.run_url,
  };
  if (run.failed_step) pointer.failed_step = run.failed_step;
  if (isDeployed) {
    pointer.last_deployed_url = run.url;
    pointer.last_deployed_commit = commitShort;
    pointer.last_deployed_at = run.finished_at;
  } else if (previousPointer?.last_deployed_url) {
    pointer.last_deployed_url = previousPointer.last_deployed_url;
    pointer.last_deployed_commit = previousPointer.last_deployed_commit;
    pointer.last_deployed_at = previousPointer.last_deployed_at;
  } else if (previousPointer?.url && previousPointer?.status === 'success') {
    pointer.last_deployed_url = previousPointer.url;
    pointer.last_deployed_commit = previousPointer.commit_short;
    pointer.last_deployed_at = previousPointer.finished_at;
  }
  return pointer;
}

export function parseExistingDocument(rawText, repo, limits) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return createEmptyDocument(repo, limits);
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyDocument(repo, limits);
    }
    return {
      ...createEmptyDocument(repo, limits),
      ...parsed,
      schema_version: SCHEMA_VERSION,
      repo: parsed.repo || repo,
      stats: {
        runs_retained: 0,
        total_runs_recorded: Number(parsed.stats?.total_runs_recorded) || 0,
        pruned_runs_total: Number(parsed.stats?.pruned_runs_total) || 0,
      },
      latest_by_env:
        parsed.latest_by_env && typeof parsed.latest_by_env === 'object'
          ? { ...parsed.latest_by_env }
          : {},
      runs: Array.isArray(parsed.runs) ? parsed.runs.filter((r) => r && typeof r === 'object') : [],
    };
  } catch {
    console.warn('Existing summary JSON was invalid; reinitializing fresh document.');
    return createEmptyDocument(repo, limits);
  }
}

export function compactSummaryDocument(existingDoc, newRun, options = {}) {
  const maxRuns = options.maxRuns ?? DEFAULT_MAX_RUNS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxErrorLines = options.maxErrorLines ?? DEFAULT_MAX_ERROR_LINES;
  const maxErrorChars = options.maxErrorChars ?? DEFAULT_MAX_ERROR_CHARS;
  const maxCommitMessageChars =
    options.maxCommitMessageChars ?? DEFAULT_MAX_COMMIT_MESSAGE_CHARS;
  const updatedAt = options.now ?? new Date().toISOString();
  const repo = options.repo ?? existingDoc?.repo ?? 'evwhiz/chroniclz';

  const priorRuns = Array.isArray(existingDoc?.runs) ? existingDoc.runs : [];
  const priorExisted = priorRuns.some(
    (r) => r && String(r.run_id) === String(newRun.run_id) && (r.attempt ?? 1) === (newRun.attempt ?? 1),
  );

  // Deduplicate by (run_id, attempt) and keep newest first
  const dedupedMap = new Map();
  for (const r of [newRun, ...priorRuns]) {
    if (!r || r.run_id == null) continue;
    const key = `${r.run_id}:${r.attempt ?? 1}`;
    if (!dedupedMap.has(key)) dedupedMap.set(key, r);
  }

  let runs = Array.from(dedupedMap.values()).sort((a, b) => {
    const ta = Date.parse(a.finished_at || a.started_at || '') || 0;
    const tb = Date.parse(b.finished_at || b.started_at || '') || 0;
    if (tb !== ta) return tb - ta;
    return (Number(b.run_id) || 0) - (Number(a.run_id) || 0);
  });

  const beforeCapCount = runs.length;
  let prunedThisPass = 0;

  if (runs.length > maxRuns) {
    prunedThisPass += runs.length - maxRuns;
    runs = runs.slice(0, maxRuns);
  }

  // Update latest_by_env from retained runs while preserving previous pointer
  // for an environment if recent history happens to contain only the other env.
  const latestByEnv = {
    ...(existingDoc?.latest_by_env && typeof existingDoc.latest_by_env === 'object'
      ? existingDoc.latest_by_env
      : {}),
  };
  for (const r of [...runs].reverse()) {
    if (r.env) latestByEnv[r.env] = buildEnvPointer(r, latestByEnv[r.env]);
  }

  const prevTotal = Number(existingDoc?.stats?.total_runs_recorded) || beforeCapCount - (priorExisted ? 0 : 1);
  const prevPruned = Number(existingDoc?.stats?.pruned_runs_total) || 0;
  const totalRunsRecorded = Math.max(runs.length, prevTotal + (priorExisted ? 0 : 1));

  const buildDoc = () => ({
    schema_version: SCHEMA_VERSION,
    repo,
    updated_at: updatedAt,
    limits: {
      max_runs: maxRuns,
      max_bytes: maxBytes,
      max_error_lines: maxErrorLines,
      max_error_chars: maxErrorChars,
      max_commit_message_chars: maxCommitMessageChars,
    },
    stats: {
      runs_retained: runs.length,
      total_runs_recorded: totalRunsRecorded,
      pruned_runs_total: prevPruned + prunedThisPass,
    },
    latest_by_env: latestByEnv,
    runs,
  });

  let doc = buildDoc();
  let json = `${JSON.stringify(doc, null, 2)}\n`;

  // Enforce hard byte cap: drop oldest entries first (always keep at least 1).
  while (Buffer.byteLength(json, 'utf8') > maxBytes && runs.length > 1) {
    runs = runs.slice(0, -1);
    prunedThisPass += 1;
    doc = buildDoc();
    json = `${JSON.stringify(doc, null, 2)}\n`;
  }

  // If still over budget with 1 run, switch to minified JSON.
  if (Buffer.byteLength(json, 'utf8') > maxBytes) {
    json = JSON.stringify(doc);
  }

  // Final safety valve: trim failure_tail on the remaining entry until it fits.
  if (Buffer.byteLength(json, 'utf8') > maxBytes && runs.length === 1 && runs[0].failure_tail) {
    const trimmedRun = { ...runs[0] };
    while (Buffer.byteLength(json, 'utf8') > maxBytes && trimmedRun.failure_tail.length > 0) {
      const nextLen = Math.max(0, Math.floor(trimmedRun.failure_tail.length / 2) - 16);
      trimmedRun.failure_tail =
        nextLen > 0 ? `…\n${trimmedRun.failure_tail.slice(-nextLen)}` : '';
      if (!trimmedRun.failure_tail) delete trimmedRun.failure_tail;
      runs = [trimmedRun];
      doc = buildDoc();
      json = JSON.stringify(doc);
    }
  }

  return { doc, json, byteLength: Buffer.byteLength(json, 'utf8'), prunedThisPass };
}

async function fetchWithRetry(url, init = {}, retries = 3) {
  let lastError;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, init);
      if (!RETRYABLE_STATUSES.has(res.status) || attempt === retries) {
        return res;
      }
      await new Promise((r) => setTimeout(r, 400 * 2 ** (attempt - 1)));
    } catch (err) {
      lastError = err;
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 400 * 2 ** (attempt - 1)));
    }
  }
  throw lastError ?? new Error(`Failed request to ${url}`);
}

async function getAccessTokenFromServiceAccount(rawKeyJson) {
  const key = JSON.parse(rawKeyJson);
  if (!key.client_email || !key.private_key) {
    throw new Error('GDRIVE_SERVICE_ACCOUNT_KEY is missing client_email or private_key.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: key.client_email,
      scope: DRIVE_SCOPE,
      aud: key.token_uri || 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer
    .sign(key.private_key)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  const res = await fetchWithRetry(key.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Service account token exchange failed (HTTP ${res.status}).`);
  }
  const data = await res.json();
  if (!data.access_token) throw new Error('Token response missing access_token.');
  return data.access_token;
}

async function resolveGoogleAccessToken(env) {
  if (env.GDRIVE_SERVICE_ACCOUNT_KEY?.trim()) {
    return getAccessTokenFromServiceAccount(env.GDRIVE_SERVICE_ACCOUNT_KEY);
  }
  return null;
}

async function formatDriveApiError(res) {
  try {
    const text = await res.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text);
      const reason = parsed?.error?.errors?.[0]?.reason || parsed?.error?.status || '';
      const message = parsed?.error?.message || '';
      const detail = [reason, message].filter(Boolean).join(': ');
      if (detail) return ` — ${sanitizeText(detail).slice(0, 400)}`;
    } catch {
      return ` — ${sanitizeText(text).slice(0, 200)}`;
    }
  } catch {
    // Ignore body read error
  }
  return '';
}

async function readDriveFileText(fileId, accessToken) {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const res = await fetchWithRetry(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) {
    throw new Error(`Google Drive file not found (${fileId}). Ensure it exists and is shared with the CI credentials.`);
  }
  if (!res.ok) {
    const detail = await formatDriveApiError(res);
    throw new Error(`Failed reading Google Drive file (HTTP ${res.status})${detail}.`);
  }
  return res.text();
}

async function writeDriveFileText(fileId, accessToken, jsonContent) {
  const url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true`;
  const res = await fetchWithRetry(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: jsonContent,
  });
  if (!res.ok) {
    const detail = await formatDriveApiError(res);
    throw new Error(`Failed updating Google Drive file (HTTP ${res.status})${detail}.`);
  }
}

async function githubApiFetch(path, token, { accept = 'application/vnd.github+json' } = {}) {
  const apiUrl = process.env.GITHUB_API_URL || 'https://api.github.com';
  return fetchWithRetry(`${apiUrl}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: accept,
      'User-Agent': 'chroniclz-ci-drive-logger',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
}

async function readCommitMessage(env, repo, sha, token) {
  if (env.GITHUB_EVENT_PATH) {
    try {
      const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
      const msg = event?.head_commit?.message;
      if (typeof msg === 'string' && msg.trim()) return msg;
    } catch {
      // Fall through to GitHub API lookup
    }
  }
  if (token && repo && sha) {
    try {
      const res = await githubApiFetch(`/repos/${repo}/commits/${sha}`, token);
      if (res.ok) {
        const data = await res.json();
        return data?.commit?.message ?? '';
      }
    } catch {
      // Ignore non-fatal commit message lookup errors
    }
  }
  return '';
}

async function inspectRunJobs({ repo, runId, token, maxErrorLines, maxErrorChars }) {
  if (!token || !repo || !runId) {
    return { startedAt: null, failedStep: null, failureTail: null, jobs: {} };
  }
  let startedAt = null;
  let failedStep = null;
  let failureTail = null;
  const jobsMap = {};

  try {
    const res = await githubApiFetch(`/repos/${repo}/actions/runs/${runId}/jobs?per_page=50`, token);
    if (!res.ok) {
      return { startedAt, failedStep, failureTail, jobs: jobsMap };
    }
    const data = await res.json();
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    const currentJobName = process.env.GITHUB_JOB || 'report';

    const canonicalSkip = new Set([currentJobName, 'build', 'deploy', 'sync-gh-pages', 'sync_gh_pages', 'report']);
    let failedJob = null;
    for (const job of jobs) {
      if (job.name && !canonicalSkip.has(job.name) && !job.name.startsWith('Report ')) {
        jobsMap[job.name] = job.conclusion || job.status || 'unknown';
      }
      if (job.started_at && (!startedAt || Date.parse(job.started_at) < Date.parse(startedAt))) {
        startedAt = job.started_at;
      }
      if (!failedJob && job.conclusion === 'failure') {
        failedJob = job;
      }
    }

    if (failedJob) {
      const failingStepObj = Array.isArray(failedJob.steps)
        ? failedJob.steps.find((s) => s.conclusion === 'failure')
        : null;
      failedStep = failingStepObj
        ? `${failedJob.name} / ${failingStepObj.name}`
        : failedJob.name;

      const logRes = await githubApiFetch(
        `/repos/${repo}/actions/jobs/${failedJob.id}/logs`,
        token,
        { accept: 'application/vnd.github+json' },
      );
      if (logRes.ok) {
        const rawLog = await logRes.text();
        failureTail = extractFailureTail(rawLog, {
          maxLines: maxErrorLines,
          maxChars: maxErrorChars,
        });
      }
    }
  } catch (err) {
    console.warn(`Unable to inspect GitHub Actions job details: ${err?.message ?? err}`);
  }

  return { startedAt, failedStep, failureTail, jobs: jobsMap };
}

export async function main(env = process.env) {
  const dryRun = env.DRY_RUN === 'true' || process.argv.includes('--dry-run');
  const localLogPath = env.LOCAL_LOG_PATH?.trim() || '';
  const fileId = env.GDRIVE_LOG_FILE_ID?.trim() || '';
  const repo = env.GITHUB_REPOSITORY || 'evwhiz/chroniclz';
  const runId = Number.parseInt(env.GITHUB_RUN_ID || '0', 10) || Date.now();
  const runNumber = Number.parseInt(env.GITHUB_RUN_NUMBER || '0', 10) || 0;
  const attempt = Number.parseInt(env.GITHUB_RUN_ATTEMPT || '1', 10) || 1;
  const finishedAt = new Date().toISOString();

  const limits = {
    maxRuns: positiveInt(env.CI_LOG_MAX_RUNS, DEFAULT_MAX_RUNS),
    maxBytes: positiveInt(env.CI_LOG_MAX_BYTES, DEFAULT_MAX_BYTES),
    maxErrorLines: positiveInt(env.CI_LOG_MAX_ERROR_LINES, DEFAULT_MAX_ERROR_LINES),
    maxErrorChars: positiveInt(env.CI_LOG_MAX_ERROR_CHARS, DEFAULT_MAX_ERROR_CHARS),
    maxCommitMessageChars: DEFAULT_MAX_COMMIT_MESSAGE_CHARS,
  };

  let accessToken = null;
  if (!localLogPath) {
    if (!fileId) {
      console.log('::notice::Skipping Google Drive CI summary update (GDRIVE_LOG_FILE_ID is not set).');
      return;
    }
    accessToken = await resolveGoogleAccessToken(env);
    if (!accessToken) {
      console.log(
        '::notice::Skipping Google Drive CI summary update (GDRIVE_SERVICE_ACCOUNT_KEY is not set).',
      );
      return;
    }
  }

  const ghToken = env.GITHUB_TOKEN || '';
  const buildResult = env.BUILD_RESULT || 'unknown';
  const deployResult = env.DEPLOY_RESULT || 'unknown';
  const syncResult = env.SYNC_RESULT || '';
  const status = determineOverallStatus({
    buildResult,
    deployResult,
    syncResult: syncResult || undefined,
  });

  const [commitMessageRaw, jobInfo] = await Promise.all([
    readCommitMessage(env, repo, env.GITHUB_SHA || '', ghToken),
    inspectRunJobs({
      repo,
      runId: env.GITHUB_RUN_ID || '',
      token: ghToken,
      maxErrorLines: limits.maxErrorLines,
      maxErrorChars: limits.maxErrorChars,
    }),
  ]);

  const startedAt = jobInfo.startedAt || env.RUN_STARTED_AT || finishedAt;
  const durationSec = Math.max(
    0,
    Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000),
  );

  const serverUrl = env.GITHUB_SERVER_URL || 'https://github.com';
  const runUrl = env.GITHUB_RUN_ID
    ? `${serverUrl}/${repo}/actions/runs/${env.GITHUB_RUN_ID}`
    : '';

  const jobs = {
    build: buildResult,
    deploy: deployResult,
    ...(syncResult ? { sync_gh_pages: syncResult } : {}),
    ...jobInfo.jobs,
  };

  const deployedUrl = deployResult === 'success' ? env.DEPLOY_URL || null : null;

  const entry = {
    run_id: runId,
    run_number: runNumber,
    attempt,
    env: env.DEPLOY_ENV || 'prod',
    status,
    workflow: env.GITHUB_WORKFLOW || 'Deploy to GitHub Pages',
    event: env.GITHUB_EVENT_NAME || 'push',
    branch: env.GITHUB_REF_NAME || 'main',
    commit_sha: env.GITHUB_SHA || '',
    commit_message: truncateCommitMessage(commitMessageRaw, limits.maxCommitMessageChars),
    actor: env.GITHUB_ACTOR || '',
    started_at: startedAt,
    finished_at: finishedAt,
    duration_sec: durationSec,
    url: deployedUrl,
    run_url: runUrl,
    jobs,
  };
  if (env.SKIP_TESTS === 'true') entry.skipped_tests = true;
  if (jobInfo.failedStep) entry.failed_step = jobInfo.failedStep;
  if (jobInfo.failureTail) entry.failure_tail = jobInfo.failureTail;

  let existingText = '';
  if (localLogPath) {
    try {
      existingText = await readFile(localLogPath, 'utf8');
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
  } else {
    existingText = await readDriveFileText(fileId, accessToken);
  }

  const existingDoc = parseExistingDocument(existingText, repo, limits);
  const { doc, json, byteLength, prunedThisPass } = compactSummaryDocument(existingDoc, entry, {
    ...limits,
    repo,
    now: finishedAt,
  });

  if (dryRun) {
    console.log(json);
    return;
  }

  if (localLogPath) {
    await writeFile(localLogPath, json, 'utf8');
  } else {
    await writeDriveFileText(fileId, accessToken, json);
  }

  console.log(
    `Updated CI/CD run summary (${doc.stats.runs_retained} runs retained, ${prunedThisPass} pruned this pass, ${byteLength}/${limits.maxBytes} bytes).`,
  );
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main().catch((err) => {
    const rawMsg = sanitizeText(err?.message ?? err);
    const cmdMsg = rawMsg.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    console.error(`::error::Failed to update CI/CD summary: ${cmdMsg}`);
    process.exitCode = 1;
  });
}
