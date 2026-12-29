// =============================================================================
// Chroniclz — Faction Forge & Showcase Room Modal
// =============================================================================
// Full-screen dark-fantasy studio for designing, generating (via low-cost AI
// token writing code OR offline synthesis), inspecting, editing, saving,
// exporting, importing, and launching custom playable factions.

import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  Code,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  CORE_FACTIONS,
  RESOURCE_TYPES,
  SPELL_SCHOOLS,
  type CoreFactionId,
  type CreatureDefinition,
  type CustomArtAsset,
  type CustomBuildingSpecialEffect,
  type CustomFactionBundle,
  type CustomGrailBonusKind,
  type FactionId,
  type HeroClassId,
  type ResourceType,
  type SpellSchool,
  type TerrainType,
} from '../core';
import {
  DEFAULT_AI_TOKEN_CONFIG,
  GEMINI_IMAGE_MODEL_PRESETS,
  GEMINI_TEXT_MODEL_PRESETS,
  OPENAI_TEXT_MODEL_PRESETS,
  analyzeFactionBalance,
  applyArtAssetToBundle,
  applyFactionPatch,
  clearAiTokenConfig,
  clearArtAssetFromBundle,
  generateFactionArtSheet,
  generateSvgArtBatch,
  getStarterFactionBlueprints,
  isAiTokenReady,
  loadAiTokenConfig,
  runFactionAdvisorTurn,
  runFullFactionForge,
  runStageGeneration,
  sanitizeSvgMarkup,
  saveAiTokenConfig,
  testAiConnection,
  upgradeAssetWithGeminiImage,
  validateAndNormalizeFactionBundle,
  type AiProviderKind,
  type AiTokenConfig,
  type ArtSheetKind,
  type BuilderArtTarget,
  type BuilderChatMessage,
  type BuilderStage,
  type StageProgressEvent,
} from '../factionBuilder';
import { getFactionCreatures, getFactionHeroes } from '../data';
import { exportCustomFactionJson, importCustomFactionJson } from '../engine/storage';
import { customArtToDataUrl } from '../renderer/customArtRenderer';
import { getFactionCrestUrl, spriteFactory } from '../renderer/spriteFactory';
import { CREATURE_ABILITY_INFO, humanizeId } from './uiHelpers';

export interface FactionBuilderModalProps {
  savedFactions: CustomFactionBundle[];
  onSaveFaction: (bundle: CustomFactionBundle) => Promise<void>;
  onDeleteFaction: (factionId: string) => Promise<void>;
  onPlayFaction: (factionId: FactionId) => void;
  onPreviewAudioTheme?: (theme: CoreFactionId) => void;
  onClose: () => void;
}

type ShowcaseTab = 'overview' | 'creatures' | 'heroes' | 'spells' | 'town' | 'bundle';

const STAGE_STEPS: Array<{ id: BuilderStage; label: string; tab: ShowcaseTab }> = [
  { id: 'concept', label: 'Concept', tab: 'overview' },
  { id: 'creatures', label: 'Creatures', tab: 'creatures' },
  { id: 'heroes', label: 'Heroes', tab: 'heroes' },
  { id: 'spells', label: 'Spells & Relics', tab: 'spells' },
  { id: 'town', label: 'Town', tab: 'town' },
  { id: 'visuals', label: 'Art Code', tab: 'overview' },
  { id: 'review', label: 'Bundle', tab: 'bundle' },
];

const TERRAIN_OPTIONS: TerrainType[] = ['grass', 'dirt', 'sand', 'snow', 'swamp', 'rough', 'lava', 'subterranean'];
const GRAIL_OPTIONS: CustomGrailBonusKind[] = ['morale', 'luck', 'spell_power', 'attack', 'necromancy', 'defense', 'speed'];
const HERO_CLASSES: HeroClassId[] = ['knight', 'cleric', 'death_knight', 'necromancer', 'ranger', 'druid', 'alchemist', 'wizard', 'demoniac', 'heretic'];

function getAssetForTarget(bundle: CustomFactionBundle, target: BuilderArtTarget): CustomArtAsset | undefined {
  switch (target.kind) {
    case 'crest': return bundle.assets.crest;
    case 'townPanorama': return bundle.assets.townPanorama;
    case 'townMapIcon': return bundle.assets.townMapIcon;
    case 'combatArena': return bundle.assets.combatArena;
    case 'creatureSprite': return bundle.assets.creatureSprites[target.id];
    case 'creaturePortrait': return bundle.assets.creaturePortraits[target.id];
    case 'heroPortrait': return bundle.assets.heroPortraits[target.id];
    case 'spellIcon': return bundle.assets.spellIcons[target.id];
    case 'buildingIcon': return bundle.assets.buildingIcons[target.id];
    case 'artifactIcon': return bundle.assets.artifactIcons[target.id];
  }
}

function getTemplateFallbackUrl(bundle: CustomFactionBundle, target: BuilderArtTarget): string | undefined {
  const tpl = bundle.visualTemplate || 'castle';
  switch (target.kind) {
    case 'crest':
      return getFactionCrestUrl(tpl);
    case 'townPanorama':
      return spriteFactory.getTownPanoramaUrl(tpl) ?? undefined;
    case 'townMapIcon':
      return getFactionCrestUrl(tpl);
    case 'combatArena':
      return (
        spriteFactory.getCombatArenaUrl(`arena_${tpl}`) ??
        spriteFactory.getCombatArenaUrl('arena_grass') ??
        undefined
      );
    case 'creatureSprite': {
      const c = bundle.creatures.find((x) => x.id === target.id);
      const coreList = getFactionCreatures(tpl);
      const match =
        coreList.find((x) => x.tier === (c?.tier ?? 1) && Boolean(x.upgraded) === Boolean(c?.upgraded)) ??
        coreList.find((x) => x.tier === (c?.tier ?? 1)) ??
        coreList[0];
      return match ? (spriteFactory.getCreatureSpriteUrl(match.id) ?? spriteFactory.getCreaturePortraitUrl(match.id)) : undefined;
    }
    case 'creaturePortrait': {
      const c = bundle.creatures.find((x) => x.id === target.id);
      const coreList = getFactionCreatures(tpl);
      const match =
        coreList.find((x) => x.tier === (c?.tier ?? 1) && Boolean(x.upgraded) === Boolean(c?.upgraded)) ??
        coreList.find((x) => x.tier === (c?.tier ?? 1)) ??
        coreList[0];
      return match ? spriteFactory.getCreaturePortraitUrl(match.id) : undefined;
    }
    case 'heroPortrait': {
      const idx = Math.max(0, bundle.heroes.findIndex((x) => x.id === target.id));
      const coreHeroes = getFactionHeroes(tpl);
      const pick = coreHeroes[idx % Math.max(1, coreHeroes.length)];
      return pick ? spriteFactory.getHeroPortraitUrl(pick.id, tpl, pick.portraitPalette) : undefined;
    }
    case 'spellIcon': {
      const s = bundle.spells.find((x) => x.id === target.id);
      return s ? spriteFactory.getSpellIconUrl('magic_arrow', s.school) : undefined;
    }
    case 'buildingIcon':
      return spriteFactory.getBuildingIconUrl('fort', tpl);
    case 'artifactIcon': {
      const a = bundle.artifacts.find((x) => x.id === target.id);
      return a ? spriteFactory.getArtifactIconUrl('centaurs_axe', a.slotType, a.rarity) : undefined;
    }
  }
}

function labelForTarget(target: BuilderArtTarget): string {
  switch (target.kind) {
    case 'crest': return 'Faction Crest';
    case 'townPanorama': return 'Town Panorama';
    case 'townMapIcon': return 'Town Map Icon';
    case 'combatArena': return 'Combat Arena';
    default: return target.label;
  }
}

function assetByteSize(asset: CustomArtAsset | undefined): number {
  if (!asset) return 0;
  return (asset.svg?.length ?? 0) + (asset.dataUrl?.length ?? 0);
}

function ArtPreviewImg({
  asset,
  fallbackUrl,
  alt,
  className,
  style,
}: {
  asset: CustomArtAsset | undefined;
  fallbackUrl?: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const customSrc = useMemo(() => customArtToDataUrl(asset), [asset]);
  const src = customSrc ?? fallbackUrl;
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      title={customSrc ? undefined : 'Template HD art (upgrade with Gemini HD Sheet)'}
      draggable={false}
    />
  );
}

export const FactionBuilderModal: React.FC<FactionBuilderModalProps> = ({
  savedFactions,
  onSaveFaction,
  onDeleteFaction,
  onPlayFaction,
  onPreviewAudioTheme,
  onClose,
}) => {
  const starters = useMemo(() => getStarterFactionBlueprints(), []);
  const [bundle, setBundle] = useState<CustomFactionBundle>(() =>
    savedFactions[0] ? JSON.parse(JSON.stringify(savedFactions[0])) as CustomFactionBundle : starters[0],
  );
  const [undoStack, setUndoStack] = useState<CustomFactionBundle[]>([]);
  const [activeStage, setActiveStage] = useState<BuilderStage>('concept');
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('overview');
  const [selectedCreatureId, setSelectedCreatureId] = useState<string>(() => bundle.creatures[0]?.id ?? '');
  const [spriteFlipped, setSpriteFlipped] = useState(false);
  const [selectedHeroId, setSelectedHeroId] = useState<string>(() => bundle.heroes[0]?.id ?? '');

  const [tokenConfig, setTokenConfig] = useState<AiTokenConfig>(() => loadAiTokenConfig());
  const [tokenPopoverOpen, setTokenPopoverOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [connStatus, setConnStatus] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const [promptText, setPromptText] = useState('');
  const [chat, setChat] = useState<BuilderChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Welcome to the Faction Forge & Showcase! Pick a starter blueprint, describe a custom realm to forge it offline for free, or connect a low-cost Gemini / OpenAI-compatible token to co-design stats and SVG artwork code.',
      timestamp: new Date().toISOString(),
      suggestedPrompts: [
        'A sunken coral empire with tidal magic and sea leviathans',
        'A clockwork brass sky-citadel with voltaic riflemen',
        'A fungal deepwood coven with poison spores and bog wyrms',
      ],
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<StageProgressEvent | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const [artEditorTarget, setArtEditorTarget] = useState<BuilderArtTarget | null>(null);
  const [artEditorSvg, setArtEditorSvg] = useState('');
  const [artEditorError, setArtEditorError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const balance = useMemo(() => analyzeFactionBalance(bundle), [bundle]);
  const bundleJson = useMemo(() => exportCustomFactionJson(bundle), [bundle]);
  const bundleKb = useMemo(() => (bundleJson.length / 1024).toFixed(1), [bundleJson]);
  const selectedCreature = bundle.creatures.find((c) => c.id === selectedCreatureId) ?? bundle.creatures[0];
  const selectedHero = bundle.heroes.find((h) => h.id === selectedHeroId) ?? bundle.heroes[0];
  const aiReady = isAiTokenReady(tokenConfig);

  const pushToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const commitBundle = (next: CustomFactionBundle) => {
    setUndoStack((prev) => [...prev.slice(-9), bundle]);
    setBundle(next);
    if (!next.creatures.some((c) => c.id === selectedCreatureId)) {
      setSelectedCreatureId(next.creatures[0]?.id ?? '');
    }
    if (!next.heroes.some((h) => h.id === selectedHeroId)) {
      setSelectedHeroId(next.heroes[0]?.id ?? '');
    }
  };

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setBundle(last);
      return prev.slice(0, -1);
    });
  };

  const appendChat = (msg: Omit<BuilderChatMessage, 'id' | 'timestamp'>) => {
    setChat((prev) => [
      ...prev.slice(-30),
      { ...msg, id: `msg_${Date.now()}_${prev.length}`, timestamp: new Date().toISOString() },
    ]);
  };

  const handleSendPrompt = async (overrideText?: string) => {
    const text = (overrideText ?? promptText).trim();
    if (!text || busy) return;
    setPromptText('');
    appendChat({ role: 'user', text, stage: activeStage });
    setBusy(true);
    try {
      const res = await runFactionAdvisorTurn(tokenConfig, bundle, chat, text, activeStage);
      if (res.patch) {
        commitBundle(applyFactionPatch(bundle, res.patch));
      }
      appendChat({
        role: 'assistant',
        text: res.reply,
        stage: activeStage,
        suggestedPrompts: res.suggestedPrompts,
        usage: res.usage,
      });
    } catch (err) {
      appendChat({
        role: 'assistant',
        text: err instanceof Error ? err.message : 'Generation failed.',
        error: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleForgeFull = async () => {
    const concept = promptText.trim() || bundle.conceptPrompt || bundle.meta.description || bundle.meta.name;
    if (busy) return;
    setBusy(true);
    setProgress({ stage: 'concept', message: 'Starting faction forge...', progressPct: 5 });
    appendChat({ role: 'user', text: `Forge full faction: ${concept}`, stage: 'concept' });
    try {
      const res = await runFullFactionForge(tokenConfig, concept, (ev) => setProgress(ev));
      commitBundle(res.bundle);
      setActiveTab('overview');
      appendChat({
        role: 'assistant',
        text: res.summary,
        stage: 'review',
        usage: res.totalTokens ? { totalTokens: res.totalTokens, model: tokenConfig.model } : undefined,
      });
      pushToast(`Forged ${res.bundle.meta.name}!`);
    } catch (err) {
      appendChat({
        role: 'assistant',
        text: err instanceof Error ? err.message : 'Full forge failed.',
        error: true,
      });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleDraftStage = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await runStageGeneration(
        tokenConfig,
        bundle,
        activeStage,
        promptText.trim() || bundle.conceptPrompt,
      );
      commitBundle(res.bundle);
      appendChat({ role: 'assistant', text: res.reply, stage: activeStage, usage: res.usage });
      pushToast(`Updated ${activeStage} stage.`);
    } catch (err) {
      appendChat({
        role: 'assistant',
        text: err instanceof Error ? err.message : 'Stage draft failed.',
        error: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenArtEditor = (target: BuilderArtTarget) => {
    const asset = getAssetForTarget(bundle, target);
    setArtEditorTarget(target);
    setArtEditorSvg(asset?.svg ?? '');
    setArtEditorError(null);
  };

  const handleSaveArtSvg = () => {
    if (!artEditorTarget) return;
    const prev = getAssetForTarget(bundle, artEditorTarget);
    const w = prev?.width ?? (artEditorTarget.kind === 'townPanorama' || artEditorTarget.kind === 'combatArena' ? 1536 : 256);
    const h = prev?.height ?? (artEditorTarget.kind === 'townPanorama' || artEditorTarget.kind === 'combatArena' ? 864 : 256);
    const clean = sanitizeSvgMarkup(artEditorSvg, w, h);
    if (!clean) {
      setArtEditorError('SVG must contain a valid <svg>...</svg> root and at least one safe shape element.');
      return;
    }
    commitBundle(
      applyArtAssetToBundle(bundle, artEditorTarget, {
        format: 'svg',
        svg: clean,
        width: w,
        height: h,
        generatorNote: 'Edited SVG code',
      }),
    );
    setArtEditorError(null);
    pushToast(`Saved SVG code for ${labelForTarget(artEditorTarget)}.`);
  };

  const handleClearArtToTemplate = (target: BuilderArtTarget) => {
    commitBundle(clearArtAssetFromBundle(bundle, target));
    if (artEditorTarget) setArtEditorSvg('');
    pushToast(`Reset ${labelForTarget(target)} to ${humanizeId(bundle.visualTemplate)} HD template art.`);
  };

  const handleRegenArtWithAi = async (target: BuilderArtTarget) => {
    if (!aiReady) {
      handleClearArtToTemplate(target);
      return;
    }
    setBusy(true);
    try {
      const res = await generateSvgArtBatch(tokenConfig, bundle, [target]);
      commitBundle(res.bundle);
      if (artEditorTarget) {
        setArtEditorSvg(getAssetForTarget(res.bundle, target)?.svg ?? '');
      }
      pushToast(`AI authored SVG for ${labelForTarget(target)}.`);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'SVG generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateArtSheet = async (kinds: ArtSheetKind[], label: string) => {
    if (tokenConfig.provider !== 'gemini' || !aiReady) {
      pushToast('Set a Gemini API token in AI Token Settings to generate HD art sheets.');
      setTokenPopoverOpen(true);
      return;
    }
    const calls = kinds.length;
    const confirmed =
      typeof window === 'undefined' ||
      window.confirm(
        `Generate ${label} using Gemini (${calls} batched API ${calls === 1 ? 'call' : 'calls'})?\n\nModel: ${tokenConfig.imageModel}\nUses style-anchor reference PNGs and client-side #FF00FF chroma-key cutouts.`,
      );
    if (!confirmed) return;

    setBusy(true);
    try {
      let next = bundle;
      let totalUpdated = 0;
      let lastModel = tokenConfig.imageModel;
      for (const k of kinds) {
        const res = await generateFactionArtSheet(tokenConfig, next, k);
        next = res.bundle;
        totalUpdated += res.updatedCount;
        lastModel = res.model;
        commitBundle(next);
      }
      pushToast(`Generated ${totalUpdated} HD asset(s) via ${lastModel} (${calls} ${calls === 1 ? 'call' : 'calls'})!`);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'HD sheet generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpgradeArtRaster = async (target: BuilderArtTarget) => {
    if (tokenConfig.provider !== 'gemini' || !aiReady) {
      pushToast('Set a Gemini API token in AI Token Settings to upgrade art to HD raster.');
      setTokenPopoverOpen(true);
      return;
    }
    setBusy(true);
    try {
      const next = await upgradeAssetWithGeminiImage(tokenConfig, bundle, target);
      commitBundle(next);
      pushToast(`Upgraded ${labelForTarget(target)} to HD raster!`);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'HD raster upgrade failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToLibrary = async () => {
    const validated = validateAndNormalizeFactionBundle(bundle).value;
    setBundle(validated);
    await onSaveFaction(validated);
    pushToast(`Saved "${validated.meta.name}" to library.`);
  };

  const handlePlayNow = async () => {
    const validated = validateAndNormalizeFactionBundle(bundle).value;
    await onSaveFaction(validated);
    onPlayFaction(validated.id);
  };

  const handleExportDownload = () => {
    const blob = new Blob([bundleJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${bundle.id}.chroniclz-faction.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Downloaded ${bundle.id}.chroniclz-faction.json`);
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = importCustomFactionJson(String(reader.result ?? ''));
        commitBundle(imported);
        setActiveTab('overview');
        pushToast(`Imported "${imported.meta.name}"!`);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Invalid bundle file.');
      }
    };
    reader.readAsText(file);
  };

  const handleUpdateMeta = (patch: Partial<CustomFactionBundle['meta']>) => {
    commitBundle(applyFactionPatch(bundle, { meta: patch }));
  };

  const handleUpdateCreature = (id: string, patch: Partial<CreatureDefinition>) => {
    const creatures = bundle.creatures.map((c) => (c.id === id ? { ...c, ...patch } : c));
    commitBundle(applyFactionPatch(bundle, { creatures }));
  };

  const handleSaveToken = (next: AiTokenConfig) => {
    setTokenConfig(next);
    saveAiTokenConfig(next);
  };

  const handleTestConnection = async () => {
    setConnStatus('Testing...');
    const res = await testAiConnection(tokenConfig);
    setConnStatus(res.message);
  };

  const ratingColor =
    balance.overallRating === 'Balanced'
      ? '#4ade80'
      : balance.overallRating === 'Overpowered'
        ? '#f97316'
        : '#38bdf8';

  const artManifestRows = useMemo(() => {
    const rows: Array<{ label: string; format: string; size: number; target: BuilderArtTarget }> = [
      { label: 'Faction Crest', format: bundle.assets.crest?.format ?? 'template', size: assetByteSize(bundle.assets.crest), target: { kind: 'crest' } },
      { label: 'Town Panorama', format: bundle.assets.townPanorama?.format ?? 'template', size: assetByteSize(bundle.assets.townPanorama), target: { kind: 'townPanorama' } },
      { label: 'Town Map Icon', format: bundle.assets.townMapIcon?.format ?? 'template', size: assetByteSize(bundle.assets.townMapIcon), target: { kind: 'townMapIcon' } },
      { label: 'Combat Arena', format: bundle.assets.combatArena?.format ?? 'template', size: assetByteSize(bundle.assets.combatArena), target: { kind: 'combatArena' } },
    ];
    for (const c of bundle.creatures) {
      const sp = bundle.assets.creatureSprites[c.id];
      const pt = bundle.assets.creaturePortraits[c.id];
      rows.push({ label: `${c.name} Sprite`, format: sp?.format ?? 'template', size: assetByteSize(sp), target: { kind: 'creatureSprite', id: c.id, label: c.name } });
      rows.push({ label: `${c.name} Portrait`, format: pt?.format ?? 'template', size: assetByteSize(pt), target: { kind: 'creaturePortrait', id: c.id, label: c.name } });
    }
    for (const h of bundle.heroes) {
      const hp = bundle.assets.heroPortraits[h.id];
      rows.push({ label: `Hero: ${h.name}`, format: hp?.format ?? 'template', size: assetByteSize(hp), target: { kind: 'heroPortrait', id: h.id, label: h.name } });
    }
    for (const s of bundle.spells) {
      const si = bundle.assets.spellIcons[s.id];
      rows.push({ label: `Spell: ${s.name}`, format: si?.format ?? 'template', size: assetByteSize(si), target: { kind: 'spellIcon', id: s.id, label: s.name } });
    }
    for (const a of bundle.artifacts) {
      const ai = bundle.assets.artifactIcons[a.id];
      rows.push({ label: `Relic: ${a.name}`, format: ai?.format ?? 'template', size: assetByteSize(ai), target: { kind: 'artifactIcon', id: a.id, label: a.name } });
    }
    return rows;
  }, [bundle]);

  return (
    <div
      className="fb-overlay"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        handleImportFile(e.dataTransfer.files?.[0]);
      }}
    >
      {/* Hidden Import File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.chroniclz-faction.json"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleImportFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Studio Header */}
      <header className="fb-header">
        <div className="fb-brand">
          <ArtPreviewImg
            asset={bundle.assets.crest}
            fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'crest' })}
            alt={bundle.meta.name}
            className="fb-header-crest"
          />
          <div>
            <div className="fb-brand-row">
              <span className="font-display fb-title">{bundle.meta.name}</span>
              <span className="fb-badge" style={{ borderColor: ratingColor, color: ratingColor }}>
                {balance.overallRating}
              </span>
              <span className="fb-badge">{bundle.meta.alignment}</span>
              <span className="fb-badge">{humanizeId(bundle.meta.nativeTerrain)}</span>
            </div>
            <div className="fb-subtitle">{bundle.meta.subtitle} · {bundleKb} KB bundle</div>
          </div>
        </div>

        <div className="fb-header-actions">
          <button
            type="button"
            className="homm-btn"
            onClick={() => setTokenPopoverOpen((v) => !v)}
            title="Configure BYOK low-cost AI token"
          >
            <Settings size={14} />
            <span>{aiReady ? `${tokenConfig.model}` : 'AI Token (Offline)'}</span>
          </button>
          <button type="button" className="homm-btn" onClick={() => setLibraryOpen((v) => !v)}>
            <BookOpen size={14} />
            <span>Library ({savedFactions.length})</span>
          </button>
          <button type="button" className="homm-btn" onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} />
            <span>Import</span>
          </button>
          <button type="button" className="homm-btn" onClick={handleExportDownload}>
            <Download size={14} />
            <span>Export</span>
          </button>
          <button type="button" className="homm-btn" onClick={() => void handleSaveToLibrary()}>
            <Save size={14} />
            <span>Save</span>
          </button>
          <button type="button" className="homm-btn fb-play-btn" onClick={() => void handlePlayNow()}>
            <Play size={14} />
            <span>Play This Faction</span>
          </button>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close Faction Builder">
            <X size={16} />
          </button>
        </div>
      </header>

      {/* AI Token Popover */}
      {tokenPopoverOpen && (
        <div className="fb-popover hud-glass-strong">
          <div className="fb-popover-head">
            <strong className="font-display">AI Token &amp; Model Config</strong>
            <button type="button" className="hud-icon-btn" onClick={() => setTokenPopoverOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <p className="fb-muted" style={{ fontSize: '0.75rem', margin: '0 0 8px' }}>
            Stored locally in your browser only. Never written into exported faction bundles or saved games.
          </p>
          <label className="fb-field">
            <span>Provider</span>
            <select
              className="homm-select"
              value={tokenConfig.provider}
              onChange={(e) => {
                const provider = e.target.value as AiProviderKind;
                const model =
                  provider === 'gemini'
                    ? GEMINI_TEXT_MODEL_PRESETS[0].id
                    : provider === 'openai_compatible'
                      ? OPENAI_TEXT_MODEL_PRESETS[0].id
                      : tokenConfig.model;
                handleSaveToken({ ...tokenConfig, provider, model });
              }}
            >
              <option value="offline">Offline Synthesizer (Free, No Token)</option>
              <option value="gemini">Google Gemini (Low-Cost Code Models)</option>
              <option value="openai_compatible">OpenAI-Compatible API / Proxy</option>
            </select>
          </label>
          {tokenConfig.provider !== 'offline' && (
            <>
              <div className="fb-field">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <label htmlFor="fb-api-token-input">API Token</label>
                  {tokenConfig.provider === 'gemini' && (
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        color: '#f7dc84',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        textDecoration: 'underline',
                        textUnderlineOffset: 2,
                      }}
                    >
                      Get Gemini API Key
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="fb-api-token-input"
                    className="homm-input"
                    style={{ flex: 1 }}
                    type={showKey ? 'text' : 'password'}
                    placeholder={tokenConfig.provider === 'gemini' ? 'AIza...' : 'sk-...'}
                    value={tokenConfig.apiKey}
                    onChange={(e) => handleSaveToken({ ...tokenConfig, apiKey: e.target.value })}
                  />
                  <button type="button" className="hud-icon-btn" onClick={() => setShowKey((v) => !v)}>
                    {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
              <label className="fb-field">
                <span>Code / Text Model</span>
                <select
                  className="homm-select"
                  value={tokenConfig.model}
                  onChange={(e) => handleSaveToken({ ...tokenConfig, model: e.target.value })}
                >
                  {(tokenConfig.provider === 'gemini' ? GEMINI_TEXT_MODEL_PRESETS : OPENAI_TEXT_MODEL_PRESETS).map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              {tokenConfig.provider === 'gemini' && (
                <label className="fb-field">
                  <span>Optional HD Raster Upgrade Model</span>
                  <select
                    className="homm-select"
                    value={tokenConfig.imageModel}
                    onChange={(e) => handleSaveToken({ ...tokenConfig, imageModel: e.target.value })}
                  >
                    {GEMINI_IMAGE_MODEL_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="fb-field">
                <span>Optional Proxy Endpoint URL</span>
                <input
                  className="homm-input"
                  type="url"
                  placeholder={tokenConfig.provider === 'gemini' ? 'https://generativelanguage.googleapis.com' : 'https://api.openai.com/v1'}
                  value={tokenConfig.customEndpointUrl}
                  onChange={(e) => handleSaveToken({ ...tokenConfig, customEndpointUrl: e.target.value })}
                />
              </label>
              <label className="fb-check">
                <input
                  type="checkbox"
                  checked={tokenConfig.persistToken}
                  onChange={(e) => handleSaveToken({ ...tokenConfig, persistToken: e.target.checked })}
                />
                <span>Remember token across browser restarts (otherwise session-only)</span>
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="homm-btn" onClick={() => void handleTestConnection()}>
                  Test Connection
                </button>
                <button
                  type="button"
                  className="homm-btn"
                  onClick={() => {
                    clearAiTokenConfig();
                    setTokenConfig({ ...DEFAULT_AI_TOKEN_CONFIG });
                    setConnStatus('Cleared saved token.');
                  }}
                >
                  Clear Token
                </button>
              </div>
            </>
          )}
          {connStatus && <div className="fb-conn-status">{connStatus}</div>}
        </div>
      )}

      {/* Saved Factions Library Drawer */}
      {libraryOpen && (
        <div className="fb-popover fb-library hud-glass-strong">
          <div className="fb-popover-head">
            <strong className="font-display">Saved Factions Library</strong>
            <button type="button" className="hud-icon-btn" onClick={() => setLibraryOpen(false)}>
              <X size={14} />
            </button>
          </div>
          {savedFactions.length === 0 ? (
            <div className="fb-muted" style={{ padding: '12px 0' }}>
              No saved factions yet. Click Save to store your current bundle in IndexedDB.
            </div>
          ) : (
            savedFactions.map((sf) => (
              <div key={sf.id} className="fb-lib-row">
                <ArtPreviewImg asset={sf.assets.crest} fallbackUrl={getTemplateFallbackUrl(sf, { kind: 'crest' })} alt={sf.meta.name} style={{ width: 32, height: 32, borderRadius: 6 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{sf.meta.name}</div>
                  <div className="fb-muted" style={{ fontSize: '0.7rem' }}>{sf.meta.subtitle}</div>
                </div>
                <button
                  type="button"
                  className="hud-icon-btn"
                  onClick={() => {
                    commitBundle(JSON.parse(JSON.stringify(sf)) as CustomFactionBundle);
                    setLibraryOpen(false);
                  }}
                >
                  Load
                </button>
                <button
                  type="button"
                  className="hud-icon-btn"
                  aria-label={`Delete ${sf.meta.name}`}
                  onClick={() => void onDeleteFaction(sf.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {toast && <div className="fb-toast">{toast}</div>}

      {/* Main Split Workspace */}
      <div className="fb-workspace">
        {/* Left Guided AI Co-Pilot Panel */}
        <aside className="fb-copilot">
          <div className="fb-stepper">
            {STAGE_STEPS.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`fb-step ${activeStage === st.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveStage(st.id);
                  setActiveTab(st.tab);
                }}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="fb-quick-actions">
            <button type="button" className="homm-btn fb-accent-btn" disabled={busy} onClick={() => void handleForgeFull()}>
              <Wand2 size={14} />
              <span>Forge Full Faction</span>
            </button>
            <button type="button" className="homm-btn" disabled={busy} onClick={() => void handleDraftStage()}>
              <Sparkles size={14} />
              <span>Draft Stage</span>
            </button>
            <button type="button" className="hud-icon-btn" disabled={undoStack.length === 0} onClick={handleUndo} title="Undo last change">
              <Undo2 size={14} />
            </button>
          </div>

          <div className="fb-blueprints">
            <span className="fb-muted" style={{ fontSize: '0.68rem', textTransform: 'uppercase' }}>Starter Blueprints:</span>
            <div className="fb-chip-row">
              {starters.map((bp) => (
                <button
                  key={bp.id}
                  type="button"
                  className="fb-chip"
                  onClick={() => {
                    commitBundle(JSON.parse(JSON.stringify(bp)) as CustomFactionBundle);
                    pushToast(`Loaded "${bp.meta.name}" blueprint.`);
                  }}
                >
                  {bp.meta.name}
                </button>
              ))}
            </div>
          </div>

          {progress && (
            <div className="fb-progress">
              <div className="fb-progress-bar" style={{ width: `${progress.progressPct}%` }} />
              <span>{progress.message}</span>
            </div>
          )}

          <div className="fb-chat-log">
            {chat.map((m) => (
              <div key={m.id} className={`fb-chat-msg ${m.role} ${m.error ? 'err' : ''}`}>
                <div className="fb-chat-text">{m.text}</div>
                {m.usage?.totalTokens ? (
                  <div className="fb-chat-meta">{m.usage.model} · {m.usage.totalTokens} tokens</div>
                ) : null}
                {m.suggestedPrompts?.length ? (
                  <div className="fb-chip-row" style={{ marginTop: 6 }}>
                    {m.suggestedPrompts.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        className="fb-chip"
                        disabled={busy}
                        onClick={() => void handleSendPrompt(sp)}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          <div className="fb-composer">
            <textarea
              className="homm-input fb-textarea"
              placeholder="Describe your faction, monsters, heroes, spells, or request edits..."
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendPrompt();
                }
              }}
            />
            <button
              type="button"
              className="homm-btn fb-accent-btn"
              disabled={busy || !promptText.trim()}
              onClick={() => void handleSendPrompt()}
            >
              <Send size={14} />
              <span>Send</span>
            </button>
          </div>
        </aside>

        {/* Right Showcase Room */}
        <section className="fb-showcase">
          <nav className="fb-tabs">
            {([
              ['overview', 'Overview', Shield],
              ['creatures', `Creatures (${bundle.creatures.length})`, Swords],
              ['heroes', `Heroes (${bundle.heroes.length})`, Sparkles],
              ['spells', `Spells (${bundle.spells.length}) & Relics (${bundle.artifacts.length})`, BookOpen],
              ['town', 'Town & Buildings', Building2],
              ['bundle', 'Bundle & Code', Code],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={`fb-tab ${activeTab === id ? 'active' : ''}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="fb-stage-body">
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="fb-overview-grid">
                <div className="fb-card fb-span-2">
                  <div className="fb-panorama-wrap">
                    <ArtPreviewImg
                      asset={bundle.assets.townPanorama}
                      fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'townPanorama' })}
                      alt="Town Panorama"
                      className="fb-panorama-img"
                    />
                    <div className="fb-panorama-overlay">
                      <ArtPreviewImg
                        asset={bundle.assets.crest}
                        fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'crest' })}
                        alt="Crest"
                        className="fb-crest-large"
                      />
                      <div>
                        <h2 className="font-display" style={{ margin: 0, color: bundle.meta.accentHex }}>{bundle.meta.name}</h2>
                        <div className="fb-muted">{bundle.meta.subtitle}</div>
                        <p style={{ margin: '6px 0 0', fontSize: '0.84rem', maxWidth: 560 }}>{bundle.meta.description}</p>
                      </div>
                    </div>
                  </div>
                  <div className="fb-inline-actions" style={{ marginTop: 10 }}>
                    <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleGenerateArtSheet(['icons'], 'Crest, Town Icon & Relic Sheet')}>
                      <Sparkles size={13} /> Icons Sheet (1 call)
                    </button>
                    <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleUpgradeArtRaster({ kind: 'townPanorama' })}>
                      <Sparkles size={13} /> HD Panorama (1 call)
                    </button>
                    <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'crest' })}>
                      <Code size={13} /> Crest SVG
                    </button>
                    <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'townPanorama' })}>
                      <Code size={13} /> Panorama SVG
                    </button>
                    <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'townMapIcon' })}>
                      <Code size={13} /> Map Icon SVG
                    </button>
                    <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'combatArena' })}>
                      <Code size={13} /> Arena SVG
                    </button>
                  </div>
                </div>

                <div className="fb-card">
                  <h3 className="fb-card-title">Realm Identity</h3>
                  <div className="fb-form-grid">
                    <label className="fb-field">
                      <span>Faction Name</span>
                      <input className="homm-input" value={bundle.meta.name} onChange={(e) => handleUpdateMeta({ name: e.target.value })} />
                    </label>
                    <label className="fb-field">
                      <span>Subtitle</span>
                      <input className="homm-input" value={bundle.meta.subtitle} onChange={(e) => handleUpdateMeta({ subtitle: e.target.value })} />
                    </label>
                    <label className="fb-field">
                      <span>Alignment</span>
                      <select className="homm-select" value={bundle.meta.alignment} onChange={(e) => handleUpdateMeta({ alignment: e.target.value as 'Good' | 'Evil' })}>
                        <option value="Good">Good</option>
                        <option value="Evil">Evil</option>
                      </select>
                    </label>
                    <label className="fb-field">
                      <span>Native Terrain</span>
                      <select className="homm-select" value={bundle.meta.nativeTerrain} onChange={(e) => handleUpdateMeta({ nativeTerrain: e.target.value as TerrainType })}>
                        {TERRAIN_OPTIONS.map((t) => <option key={t} value={t}>{humanizeId(t)}</option>)}
                      </select>
                    </label>
                    <label className="fb-field">
                      <span>Accent Color</span>
                      <input type="color" value={bundle.meta.accentHex} onChange={(e) => handleUpdateMeta({ accentHex: e.target.value })} />
                    </label>
                    <label className="fb-field">
                      <span>Secondary Color</span>
                      <input type="color" value={bundle.meta.secondaryHex} onChange={(e) => handleUpdateMeta({ secondaryHex: e.target.value })} />
                    </label>
                    <label className="fb-field">
                      <span>Grail Monument</span>
                      <input className="homm-input" value={bundle.meta.grailBuildingName} onChange={(e) => handleUpdateMeta({ grailBuildingName: e.target.value })} />
                    </label>
                    <label className="fb-field">
                      <span>Grail Bonus</span>
                      <select className="homm-select" value={bundle.meta.grailBonusKind ?? 'morale'} onChange={(e) => handleUpdateMeta({ grailBonusKind: e.target.value as CustomGrailBonusKind })}>
                        {GRAIL_OPTIONS.map((g) => <option key={g} value={g}>{humanizeId(g)}</option>)}
                      </select>
                    </label>
                    <label className="fb-field">
                      <span>Visual Layout Template</span>
                      <select className="homm-select" value={bundle.visualTemplate} onChange={(e) => commitBundle(applyFactionPatch(bundle, { visualTemplate: e.target.value as CoreFactionId }))}>
                        {CORE_FACTIONS.map((f) => <option key={f} value={f}>{humanizeId(f)}</option>)}
                      </select>
                    </label>
                    <label className="fb-field">
                      <span>Audio Theme</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select className="homm-select" style={{ flex: 1 }} value={bundle.audioTheme} onChange={(e) => commitBundle(applyFactionPatch(bundle, { audioTheme: e.target.value as CoreFactionId }))}>
                          {CORE_FACTIONS.map((f) => <option key={f} value={f}>{humanizeId(f)}</option>)}
                        </select>
                        {onPreviewAudioTheme && (
                          <button type="button" className="hud-icon-btn" onClick={() => onPreviewAudioTheme(bundle.audioTheme)}>
                            <Play size={13} />
                          </button>
                        )}
                      </div>
                    </label>
                    <label className="fb-field">
                      <span>Resource Silo</span>
                      <select className="homm-select" value={bundle.meta.resourceSiloResource} onChange={(e) => handleUpdateMeta({ resourceSiloResource: e.target.value as ResourceType })}>
                        {RESOURCE_TYPES.filter((r) => r !== 'gold').map((r) => <option key={r} value={r}>{humanizeId(r)}</option>)}
                      </select>
                    </label>
                  </div>
                </div>

                <div className="fb-card">
                  <h3 className="fb-card-title">Visual Artifacts &amp; Balance vs Core</h3>
                  <div className="fb-thumb-strip">
                    <div className="fb-thumb">
                      <ArtPreviewImg asset={bundle.assets.townMapIcon} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'townMapIcon' })} alt="Town Map Icon" />
                      <span>Map Icon</span>
                    </div>
                    <div className="fb-thumb">
                      <ArtPreviewImg asset={bundle.assets.combatArena} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'combatArena' })} alt="Combat Arena" />
                      <span>Combat Arena</span>
                    </div>
                  </div>
                  <div className="fb-balance-table">
                    <div className="fb-balance-row fb-balance-head">
                      <span>Tier</span><span>HP</span><span>Dmg</span><span>Spd</span><span>Cost</span><span>Ratio</span>
                    </div>
                    {balance.tierComparisons.map((tc) => (
                      <div key={tc.tier} className="fb-balance-row">
                        <span>T{tc.tier}</span>
                        <span>{tc.customHp} <small>({tc.coreAvgHp})</small></span>
                        <span>{tc.customAvgDmg} <small>({tc.coreAvgDmg})</small></span>
                        <span>{tc.customSpeed} <small>({tc.coreAvgSpeed})</small></span>
                        <span>{tc.customGoldCost}g</span>
                        <span style={{ color: tc.powerRatio > 1.25 ? '#f97316' : tc.powerRatio < 0.8 ? '#38bdf8' : '#4ade80' }}>
                          {tc.powerRatio.toFixed(2)}×
                        </span>
                      </div>
                    ))}
                  </div>
                  <ul className="fb-hints">
                    {balance.hints.map((h) => <li key={h}>{h}</li>)}
                  </ul>
                </div>
              </div>
            )}

            {/* CREATURES TAB */}
            {activeTab === 'creatures' && selectedCreature && (
              <div className="fb-split-detail">
                <div className="fb-roster-list">
                  {bundle.creatures.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`fb-roster-item ${selectedCreature.id === c.id ? 'active' : ''}`}
                      onClick={() => setSelectedCreatureId(c.id)}
                    >
                      <ArtPreviewImg
                        asset={bundle.assets.creaturePortraits[c.id]}
                        fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'creaturePortrait', id: c.id, label: c.name })}
                        alt={c.name}
                        style={{ width: 38, height: 38, borderRadius: 6 }}
                      />
                      <div style={{ textAlign: 'left', flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{c.name}</div>
                        <div className="fb-muted" style={{ fontSize: '0.7rem' }}>
                          T{c.tier}{c.upgraded ? '+' : ''} · HP {c.hp} · {c.cost.gold ?? 0}g
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
                <div className="fb-card fb-spotlight">
                  <div className="fb-spotlight-head">
                    <div className="fb-pedestal">
                      <ArtPreviewImg
                        asset={bundle.assets.creatureSprites[selectedCreature.id]}
                        fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'creatureSprite', id: selectedCreature.id, label: selectedCreature.name })}
                        alt={selectedCreature.name}
                        style={{
                          width: 176,
                          height: 176,
                          objectFit: 'contain',
                          transform: spriteFlipped ? 'scaleX(-1)' : undefined,
                        }}
                      />
                    </div>
                    <ArtPreviewImg
                      asset={bundle.assets.creaturePortraits[selectedCreature.id]}
                      fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'creaturePortrait', id: selectedCreature.id, label: selectedCreature.name })}
                      alt={`${selectedCreature.name} portrait`}
                      style={{ width: 108, height: 108, borderRadius: 12 }}
                    />
                    <div style={{ flex: 1 }}>
                      <h3 className="font-display" style={{ margin: 0, color: bundle.meta.accentHex }}>
                        {selectedCreature.name} (Tier {selectedCreature.tier}{selectedCreature.upgraded ? ' Upgraded' : ''})
                      </h3>
                      <p className="fb-muted" style={{ fontSize: '0.82rem', margin: '4px 0 8px' }}>{selectedCreature.description}</p>
                      <div className="fb-inline-actions">
                        <button type="button" className="hud-icon-btn" onClick={() => setSpriteFlipped((v) => !v)}>Flip Facing</button>
                        <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleGenerateArtSheet(['creatures_t1_t4', 'creatures_t5_t7'], 'All 14 Creature Sprites')}>
                          <Sparkles size={13} /> Creature Sheets (2 calls)
                        </button>
                        <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleUpgradeArtRaster({ kind: 'creatureSprite', id: selectedCreature.id, label: selectedCreature.name })}>
                          <Sparkles size={13} /> Single Sprite (1 call)
                        </button>
                        <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'creatureSprite', id: selectedCreature.id, label: selectedCreature.name })}>
                          <Code size={13} /> Sprite SVG
                        </button>
                        <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'creaturePortrait', id: selectedCreature.id, label: selectedCreature.name })}>
                          <Code size={13} /> Portrait SVG
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="fb-form-grid" style={{ marginTop: 14 }}>
                    <label className="fb-field"><span>Name</span><input className="homm-input" value={selectedCreature.name} onChange={(e) => handleUpdateCreature(selectedCreature.id, { name: e.target.value })} /></label>
                    <label className="fb-field"><span>Attack</span><input className="homm-input" type="number" value={selectedCreature.attack} onChange={(e) => handleUpdateCreature(selectedCreature.id, { attack: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Defense</span><input className="homm-input" type="number" value={selectedCreature.defense} onChange={(e) => handleUpdateCreature(selectedCreature.id, { defense: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Min Dmg</span><input className="homm-input" type="number" value={selectedCreature.minDamage} onChange={(e) => handleUpdateCreature(selectedCreature.id, { minDamage: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Max Dmg</span><input className="homm-input" type="number" value={selectedCreature.maxDamage} onChange={(e) => handleUpdateCreature(selectedCreature.id, { maxDamage: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>HP</span><input className="homm-input" type="number" value={selectedCreature.hp} onChange={(e) => handleUpdateCreature(selectedCreature.id, { hp: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Speed</span><input className="homm-input" type="number" value={selectedCreature.speed} onChange={(e) => handleUpdateCreature(selectedCreature.id, { speed: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Growth / Wk</span><input className="homm-input" type="number" value={selectedCreature.weeklyGrowth} onChange={(e) => handleUpdateCreature(selectedCreature.id, { weeklyGrowth: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Gold Cost</span><input className="homm-input" type="number" value={selectedCreature.cost.gold ?? 0} onChange={(e) => handleUpdateCreature(selectedCreature.id, { cost: { ...selectedCreature.cost, gold: Number(e.target.value) } })} /></label>
                  </div>
                  <div className="fb-chip-row" style={{ marginTop: 12 }}>
                    {selectedCreature.abilities.map((ab) => (
                      <span key={ab} className="fb-badge" title={CREATURE_ABILITY_INFO[ab]?.description}>
                        {CREATURE_ABILITY_INFO[ab]?.name ?? humanizeId(ab)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* HEROES TAB */}
            {activeTab === 'heroes' && selectedHero && (
              <div className="fb-split-detail">
                <div className="fb-roster-list">
                  {bundle.heroes.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      className={`fb-roster-item ${selectedHero.id === h.id ? 'active' : ''}`}
                      onClick={() => setSelectedHeroId(h.id)}
                    >
                      <ArtPreviewImg
                        asset={bundle.assets.heroPortraits[h.id]}
                        fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'heroPortrait', id: h.id, label: h.name })}
                        alt={h.name}
                        style={{ width: 38, height: 38, borderRadius: 6 }}
                      />
                      <div style={{ textAlign: 'left', flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{h.name}</div>
                        <div className="fb-muted" style={{ fontSize: '0.7rem' }}>{h.heroClassLabel ?? humanizeId(h.heroClass)}</div>
                      </div>
                    </button>
                  ))}
                  {bundle.heroes.length < 8 && (
                    <button
                      type="button"
                      className="homm-btn"
                      onClick={() => {
                        const newHero = {
                          ...selectedHero,
                          id: `${bundle.id}_hero_${Date.now()}`,
                          name: `Champion ${bundle.heroes.length + 1}`,
                        };
                        commitBundle(applyFactionPatch(bundle, { heroes: [...bundle.heroes, newHero] }));
                      }}
                    >
                      <Plus size={14} /> Add Hero
                    </button>
                  )}
                </div>
                <div className="fb-card fb-spotlight">
                  <div className="fb-spotlight-head">
                    <ArtPreviewImg
                      asset={bundle.assets.heroPortraits[selectedHero.id]}
                      fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'heroPortrait', id: selectedHero.id, label: selectedHero.name })}
                      alt={selectedHero.name}
                      style={{ width: 120, height: 120, borderRadius: 12 }}
                    />
                    <div style={{ flex: 1 }}>
                      <h3 className="font-display" style={{ margin: 0, color: bundle.meta.accentHex }}>{selectedHero.name}</h3>
                      <div className="fb-muted">{selectedHero.title} · {selectedHero.heroClassLabel ?? humanizeId(selectedHero.heroClass)}</div>
                      <p style={{ fontSize: '0.82rem', margin: '6px 0' }}>{selectedHero.biography}</p>
                      <div className="fb-inline-actions">
                        <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleGenerateArtSheet(['heroes'], '4 Hero Portraits')}>
                          <Sparkles size={13} /> Hero Sheet (1 call)
                        </button>
                        <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleUpgradeArtRaster({ kind: 'heroPortrait', id: selectedHero.id, label: selectedHero.name })}>
                          <Sparkles size={13} /> Single Portrait (1 call)
                        </button>
                        <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'heroPortrait', id: selectedHero.id, label: selectedHero.name })}>
                          <Code size={13} /> Portrait SVG
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="fb-form-grid" style={{ marginTop: 14 }}>
                    <label className="fb-field"><span>Name</span><input className="homm-input" value={selectedHero.name} onChange={(e) => commitBundle(applyFactionPatch(bundle, { heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, name: e.target.value } : h) }))} /></label>
                    <label className="fb-field"><span>Title</span><input className="homm-input" value={selectedHero.title} onChange={(e) => commitBundle(applyFactionPatch(bundle, { heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, title: e.target.value } : h) }))} /></label>
                    <label className="fb-field"><span>Class Label</span><input className="homm-input" value={selectedHero.heroClassLabel ?? ''} onChange={(e) => commitBundle(applyFactionPatch(bundle, { heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, heroClassLabel: e.target.value } : h) }))} /></label>
                    <label className="fb-field">
                      <span>Engine Class</span>
                      <select className="homm-select" value={selectedHero.heroClass} onChange={(e) => commitBundle(applyFactionPatch(bundle, { heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, heroClass: e.target.value as HeroClassId } : h) }))}>
                        {HERO_CLASSES.map((c) => <option key={c} value={c}>{humanizeId(c)}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="fb-muted" style={{ fontSize: '0.78rem', marginTop: 12 }}>
                    <strong>Specialty:</strong> {selectedHero.specialty.label} — {selectedHero.specialty.description}
                  </div>
                  <div className="fb-muted" style={{ fontSize: '0.78rem', marginTop: 6 }}>
                    <strong>Starting Army:</strong>{' '}
                    {selectedHero.startingArmy.map((s) => `${s.count}× ${bundle.creatures.find((c) => c.id === s.creatureId)?.name ?? s.creatureId}`).join(', ')}
                  </div>
                </div>
              </div>
            )}

            {/* SPELLS & RELICS TAB */}
            {activeTab === 'spells' && (
              <div className="fb-overview-grid">
                <div className="fb-card">
                  <h3 className="fb-card-title">Custom Faction Spells</h3>
                  {bundle.spells.map((sp) => (
                    <div key={sp.id} className="fb-entity-card">
                      <ArtPreviewImg asset={bundle.assets.spellIcons[sp.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'spellIcon', id: sp.id, label: sp.name })} alt={sp.name} style={{ width: 52, height: 52, borderRadius: 8 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong>{sp.name}</strong>
                          <span className="fb-badge">T{sp.tier} {humanizeId(sp.school)}</span>
                          <select
                            className="homm-select"
                            style={{ fontSize: '0.7rem', padding: '2px 4px' }}
                            value={sp.school}
                            onChange={(e) => commitBundle(applyFactionPatch(bundle, { spells: bundle.spells.map((x) => x.id === sp.id ? { ...x, school: e.target.value as SpellSchool } : x) }))}
                          >
                            {SPELL_SCHOOLS.map((sc) => <option key={sc} value={sc}>{humanizeId(sc)}</option>)}
                          </select>
                        </div>
                        <div className="fb-muted" style={{ fontSize: '0.76rem', margin: '3px 0' }}>{sp.description}</div>
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                          None: {sp.scaling.none.manaCost}mp · Basic: {sp.scaling.basic.manaCost}mp · Adv: {sp.scaling.advanced.manaCost}mp · Exp: {sp.scaling.expert.manaCost}mp
                        </div>
                      </div>
                      <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'spellIcon', id: sp.id, label: sp.name })}>
                        <Code size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="fb-card">
                  <h3 className="fb-card-title">Custom Faction Relics</h3>
                  {bundle.artifacts.map((art) => (
                    <div key={art.id} className="fb-entity-card">
                      <ArtPreviewImg asset={bundle.assets.artifactIcons[art.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'artifactIcon', id: art.id, label: art.name })} alt={art.name} style={{ width: 52, height: 52, borderRadius: 8 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong>{art.name}</strong>
                          <span className="fb-badge">{humanizeId(art.rarity)} · {humanizeId(art.slotType)}</span>
                        </div>
                        <div className="fb-muted" style={{ fontSize: '0.76rem', marginTop: 3 }}>{art.description}</div>
                      </div>
                      <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'artifactIcon', id: art.id, label: art.name })}>
                        <Code size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TOWN & BUILDINGS TAB */}
            {activeTab === 'town' && (
              <div className="fb-overview-grid">
                <div className="fb-card">
                  <h3 className="fb-card-title">Dwellings (Tiers 1–7)</h3>
                  {bundle.buildings.filter((b) => b.category === 'dwelling').map((b) => (
                    <div key={b.id} className="fb-entity-card" style={{ padding: '6px 8px' }}>
                      <ArtPreviewImg asset={bundle.assets.buildingIcons[b.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'buildingIcon', id: b.id, label: b.name })} alt={b.name} style={{ width: 38, height: 38, borderRadius: 6 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{b.name}</div>
                        <div className="fb-muted" style={{ fontSize: '0.7rem' }}>{b.description}</div>
                      </div>
                      <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor({ kind: 'buildingIcon', id: b.id, label: b.name })}>
                        <Code size={12} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="fb-card">
                  <h3 className="fb-card-title">Special Buildings &amp; Grail</h3>
                  <div className="fb-entity-card">
                    <ArtPreviewImg asset={bundle.assets.crest} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'crest' })} alt="Grail" style={{ width: 44, height: 44, borderRadius: 6 }} />
                    <div>
                      <strong>★ {bundle.meta.grailBuildingName} (Grail)</strong>
                      <div className="fb-muted" style={{ fontSize: '0.75rem' }}>{bundle.meta.grailBonusDescription}</div>
                    </div>
                  </div>
                  {bundle.buildings.filter((b) => b.category === 'special').map((b) => (
                    <div key={b.id} className="fb-entity-card">
                      <ArtPreviewImg asset={bundle.assets.buildingIcons[b.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'buildingIcon', id: b.id, label: b.name })} alt={b.name} style={{ width: 44, height: 44, borderRadius: 6 }} />
                      <div style={{ flex: 1 }}>
                        <strong>{b.name}</strong>
                        <div className="fb-muted" style={{ fontSize: '0.74rem' }}>{b.description}</div>
                        <select
                          className="homm-select"
                          style={{ marginTop: 4, fontSize: '0.7rem' }}
                          value={b.specialEffect?.kind ?? 'visit_stat_bonus'}
                          onChange={(e) => {
                            const k = e.target.value as CustomBuildingSpecialEffect['kind'];
                            const fx: CustomBuildingSpecialEffect =
                              k === 'daily_gold_interest_pct'
                                ? { kind: 'daily_gold_interest_pct', pct: 10 }
                                : k === 'mage_guild_extra_spell'
                                  ? { kind: 'mage_guild_extra_spell' }
                                  : k === 'allied_morale_aura'
                                    ? { kind: 'allied_morale_aura', amount: 2 }
                                    : k === 'scouting_radius_bonus'
                                      ? { kind: 'scouting_radius_bonus', amount: 3 }
                                      : { kind: 'visit_stat_bonus', stat: 'knowledge', amount: 1 };
                            commitBundle(applyFactionPatch(bundle, {
                              buildings: bundle.buildings.map((x) => x.id === b.id ? { ...x, specialEffect: fx } : x),
                            }));
                          }}
                        >
                          <option value="visit_stat_bonus">Visit: +1 Stat</option>
                          <option value="mage_guild_extra_spell">Mage Guild +1 Spell</option>
                          <option value="daily_gold_interest_pct">Weekly +10% Gold Interest</option>
                          <option value="allied_morale_aura">Defender +2 Morale Aura</option>
                          <option value="scouting_radius_bonus">Town +3 Vision Radius</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* BUNDLE & CODE TAB */}
            {activeTab === 'bundle' && (
              <div className="fb-overview-grid">
                <div className="fb-card">
                  <h3 className="fb-card-title">Artifact Manifest ({artManifestRows.length} Visuals · {bundleKb} KB)</h3>
                  <div className="fb-manifest-list">
                    {artManifestRows.map((row) => (
                      <div key={row.label} className="fb-manifest-row">
                        <span>{row.label}</span>
                        <span className="fb-badge">{row.format}</span>
                        <span className="fb-muted">{(row.size / 1024).toFixed(1)} KB</span>
                        <button type="button" className="hud-icon-btn" onClick={() => handleOpenArtEditor(row.target)}>
                          <Code size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="fb-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 className="fb-card-title" style={{ margin: 0 }}>Portable Bundle JSON</h3>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="hud-icon-btn"
                        onClick={() => {
                          void navigator.clipboard?.writeText(bundleJson);
                          setCopiedJson(true);
                          setTimeout(() => setCopiedJson(false), 1800);
                        }}
                      >
                        {copiedJson ? <Check size={13} /> : <Copy size={13} />} {copiedJson ? 'Copied' : 'Copy'}
                      </button>
                      <button type="button" className="hud-icon-btn" onClick={handleExportDownload}>
                        <Download size={13} /> .chroniclz-faction.json
                      </button>
                    </div>
                  </div>
                  <textarea className="homm-input fb-json-view" readOnly value={bundleJson} />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Art Code Inspector Sub-Modal */}
      {artEditorTarget && (
        <div className="fb-art-modal-backdrop" onClick={() => setArtEditorTarget(null)}>
          <div className="fb-art-modal hud-glass-strong" onClick={(e) => e.stopPropagation()}>
            <div className="fb-popover-head">
              <strong className="font-display">Art Code Inspector — {labelForTarget(artEditorTarget)}</strong>
              <button type="button" className="hud-icon-btn" onClick={() => setArtEditorTarget(null)}><X size={15} /></button>
            </div>
            <div className="fb-art-editor-grid">
              <div className="fb-art-preview-box">
                <ArtPreviewImg
                  asset={
                    sanitizeSvgMarkup(artEditorSvg, 256, 256)
                      ? {
                          format: 'svg',
                          svg: sanitizeSvgMarkup(artEditorSvg, 256, 256)!,
                          width: 256,
                          height: 256,
                        }
                      : undefined
                  }
                  fallbackUrl={getTemplateFallbackUrl(bundle, artEditorTarget)}
                  alt="Art Preview"
                  style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain' }}
                />
                <div className="fb-inline-actions" style={{ marginTop: 10 }}>
                  <button type="button" className="hud-icon-btn" onClick={() => handleClearArtToTemplate(artEditorTarget)}>
                    <RefreshCw size={13} /> Reset to Template HD
                  </button>
                  <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleRegenArtWithAi(artEditorTarget)}>
                    <Wand2 size={13} /> AI Rewrite SVG
                  </button>
                  <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleUpgradeArtRaster(artEditorTarget)}>
                    <Sparkles size={13} /> HD Raster (1 call)
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <textarea
                  className="homm-input fb-json-view"
                  style={{ height: 240 }}
                  value={artEditorSvg}
                  onChange={(e) => setArtEditorSvg(e.target.value)}
                />
                {artEditorError && <div style={{ color: '#f87171', fontSize: '0.76rem' }}>{artEditorError}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="homm-btn" onClick={() => setArtEditorTarget(null)}>Cancel</button>
                  <button type="button" className="homm-btn fb-accent-btn" onClick={handleSaveArtSvg}>Apply Sanitized SVG</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
