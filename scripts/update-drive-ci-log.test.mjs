import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  compactSummaryDocument,
  createEmptyDocument,
  determineOverallStatus,
  extractFailureTail,
  main,
  parseExistingDocument,
  truncateCommitMessage,
} from './update-drive-ci-log.mjs';

function makeRun(id, overrides = {}) {
  const ts = new Date(Date.UTC(2026, 11, 26, 12, 0, id)).toISOString();
  return {
    run_id: id,
    run_number: id,
    attempt: 1,
    env: id % 2 === 0 ? 'prod' : 'dev',
    status: 'success',
    workflow: 'Deploy to GitHub Pages',
    event: 'push',
    branch: id % 2 === 0 ? 'main' : 'dev',
    commit_sha: `${String(id).padStart(7, '0')}abcdef0123456789abcdef0123456789abcde`.slice(0, 40),
    commit_message: `chore: run ${id}`,
    actor: 'evwhiz',
    started_at: ts,
    finished_at: ts,
    duration_sec: 65,
    url: id % 2 === 0 ? 'https://evwhiz.github.io/chroniclz/' : 'https://evwhiz.github.io/chroniclz/dev/',
    run_url: `https://github.com/evwhiz/chroniclz/actions/runs/${id}`,
    jobs: { build: 'success', deploy: 'success' },
    ...overrides,
  };
}

test('extractFailureTail strips ANSI codes, timestamps, and scrubs secrets while bounding lines and chars', () => {
  const lines = [];
  for (let i = 1; i <= 40; i += 1) {
    lines.push(`2026-12-26T19:00:${String(i % 60).padStart(2, '0')}.1234567Z \u001b[31merror line ${i}\u001b[0m`);
  }
  lines.push('2026-12-26T19:01:00.0000000Z token=ghp_1234567890abcdefghij1234567890');
  lines.push('2026-12-26T19:01:01.0000000Z Authorization: Bearer secret-token-value');

  const tail = extractFailureTail(lines.join('\n'), { maxLines: 5, maxChars: 240 });
  assert.ok(tail);
  assert.ok(tail.startsWith('…\n'));
  assert.ok(!tail.includes('\u001b['));
  assert.ok(!tail.includes('2026-12-26T'));
  assert.ok(!tail.includes('ghp_1234567890'));
  assert.ok(!tail.includes('secret-token-value'));
  assert.ok(tail.includes('[REDACTED]'));
  assert.ok(tail.length <= 240);
  assert.ok(tail.includes('error line 40'));
});

test('truncateCommitMessage keeps only the first line capped cleanly', () => {
  const msg = 'feat: very long summary line ' + 'x'.repeat(200) + '\n\nMore details on line 3';
  const result = truncateCommitMessage(msg, 40);
  assert.equal(result.length <= 40, true);
  assert.equal(result.endsWith('…'), true);
  assert.equal(result.includes('\n'), false);
});

test('determineOverallStatus handles success, failure, cancelled, skipped, and sync failure', () => {
  assert.equal(determineOverallStatus({ buildResult: 'success', deployResult: 'success', syncResult: 'success' }), 'success');
  assert.equal(determineOverallStatus({ buildResult: 'failure', deployResult: 'skipped', syncResult: 'skipped' }), 'failure');
  assert.equal(determineOverallStatus({ buildResult: 'success', deployResult: 'failure', syncResult: 'skipped' }), 'failure');
  assert.equal(determineOverallStatus({ buildResult: 'success', deployResult: 'success', syncResult: 'failure' }), 'failure');
  assert.equal(determineOverallStatus({ buildResult: 'cancelled', deployResult: 'skipped' }), 'cancelled');
  assert.equal(determineOverallStatus({ buildResult: 'success', deployResult: 'skipped' }), 'skipped');
});

test('compactSummaryDocument caps runs to maxRuns, deduplicates reruns, and tracks latest_by_env', () => {
  let doc = createEmptyDocument('evwhiz/chroniclz', { maxRuns: 5, maxBytes: 32_768 });
  for (let i = 1; i <= 8; i += 1) {
    const out = compactSummaryDocument(doc, makeRun(i), { maxRuns: 5, maxBytes: 32_768 });
    doc = out.doc;
  }

  assert.equal(doc.runs.length, 5);
  assert.equal(doc.runs[0].run_id, 8);
  assert.equal(doc.runs[4].run_id, 4);
  assert.equal(doc.stats.runs_retained, 5);
  assert.equal(doc.stats.total_runs_recorded, 8);
  assert.equal(doc.stats.pruned_runs_total, 3);
  assert.equal(doc.latest_by_env.prod.run_id, 8);
  assert.equal(doc.latest_by_env.prod.last_deployed_url, 'https://evwhiz.github.io/chroniclz/');
  assert.equal(doc.latest_by_env.dev.run_id, 7);

  // Deduplicate same (run_id, attempt) and preserve last_deployed_* when a later run fails
  const rerun = compactSummaryDocument(
    doc,
    makeRun(8, {
      status: 'failure',
      failed_step: 'build / Run tests',
      url: null,
      jobs: { build: 'failure', deploy: 'skipped', sync_gh_pages: 'skipped' },
    }),
    { maxRuns: 5, maxBytes: 32_768 },
  );
  assert.equal(rerun.doc.runs.length, 5);
  assert.equal(rerun.doc.stats.total_runs_recorded, 8);
  assert.equal(rerun.doc.runs[0].status, 'failure');
  assert.equal(rerun.doc.latest_by_env.prod.failed_step, 'build / Run tests');
  assert.equal(rerun.doc.latest_by_env.prod.url, null);
  assert.equal(rerun.doc.latest_by_env.prod.last_deployed_url, 'https://evwhiz.github.io/chroniclz/');
  assert.equal(rerun.doc.latest_by_env.prod.last_deployed_commit, '0000006');
});

test('compactSummaryDocument enforces strict maxBytes cap by pruning oldest entries', () => {
  let doc = createEmptyDocument('evwhiz/chroniclz', { maxRuns: 20, maxBytes: 2_000 });
  let lastResult;
  for (let i = 1; i <= 10; i += 1) {
    lastResult = compactSummaryDocument(
      doc,
      makeRun(i, {
        status: 'failure',
        failed_step: 'build / Run tests',
        failure_tail: `failing detail ${i}: ` + 'E'.repeat(300),
      }),
      { maxRuns: 20, maxBytes: 2_000 },
    );
    doc = lastResult.doc;
  }

  assert.ok(lastResult.byteLength <= 2_000);
  assert.ok(doc.runs.length >= 1 && doc.runs.length < 10);
  assert.equal(doc.runs[0].run_id, 10);
  assert.ok(doc.stats.pruned_runs_total > 0);
});

test('parseExistingDocument gracefully initializes empty or invalid JSON', () => {
  const empty = parseExistingDocument('', 'evwhiz/chroniclz', {});
  assert.equal(empty.schema_version, 1);
  assert.deepEqual(empty.runs, []);

  const invalid = parseExistingDocument('{not valid json', 'evwhiz/chroniclz', {});
  assert.equal(invalid.schema_version, 1);
  assert.deepEqual(invalid.runs, []);
});

test('main skips cleanly when Drive credentials are absent', async () => {
  await main({
    GITHUB_REPOSITORY: 'evwhiz/chroniclz',
    GDRIVE_LOG_FILE_ID: '',
  });
  await main({
    GITHUB_REPOSITORY: 'evwhiz/chroniclz',
    GDRIVE_LOG_FILE_ID: 'file123',
  });
});

test('main writes compact JSON to LOCAL_LOG_PATH and suppresses url when deploy skipped', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'chroniclz-ci-log-'));
  const filePath = join(dir, 'chroniclz_cicd_run_summary.json');
  try {
    await main({
      LOCAL_LOG_PATH: filePath,
      GITHUB_REPOSITORY: 'evwhiz/chroniclz',
      GITHUB_RUN_ID: '42',
      GITHUB_RUN_NUMBER: '7',
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_WORKFLOW: 'Deploy to GitHub Pages',
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF_NAME: 'main',
      GITHUB_SHA: '29c2da7abcdef1234567890abcdef1234567890a',
      GITHUB_ACTOR: 'evwhiz',
      BUILD_RESULT: 'success',
      DEPLOY_RESULT: 'success',
      SYNC_RESULT: 'success',
      DEPLOY_ENV: 'prod',
      DEPLOY_URL: 'https://evwhiz.github.io/chroniclz/',
    });

    await main({
      LOCAL_LOG_PATH: filePath,
      GITHUB_REPOSITORY: 'evwhiz/chroniclz',
      GITHUB_RUN_ID: '43',
      GITHUB_RUN_NUMBER: '8',
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_WORKFLOW: 'Deploy to GitHub Pages',
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF_NAME: 'main',
      GITHUB_SHA: 'deadbeef1234567890abcdef1234567890abcdef',
      GITHUB_ACTOR: 'evwhiz',
      BUILD_RESULT: 'failure',
      DEPLOY_RESULT: 'skipped',
      SYNC_RESULT: 'skipped',
      DEPLOY_ENV: 'prod',
      DEPLOY_URL: 'https://evwhiz.github.io/chroniclz/',
    });

    const parsed = JSON.parse(await readFile(filePath, 'utf8'));
    assert.equal(parsed.schema_version, 1);
    assert.equal(parsed.stats.runs_retained, 2);
    assert.equal(parsed.runs[0].status, 'failure');
    assert.equal(parsed.runs[0].url, null);
    assert.equal(parsed.runs[0].jobs.sync_gh_pages, 'skipped');
    assert.equal(parsed.latest_by_env.prod.status, 'failure');
    assert.equal(parsed.latest_by_env.prod.url, null);
    assert.equal(parsed.latest_by_env.prod.last_deployed_url, 'https://evwhiz.github.io/chroniclz/');
    assert.equal(parsed.latest_by_env.prod.last_deployed_commit, '29c2da7');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
