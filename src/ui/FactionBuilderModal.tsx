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
  PlusCircle,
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
  type ArtifactEffect,
  type ArtifactRarity,
  type ArtifactSlotType,
  type BuildingId,
  type CoreFactionId,
  type CoreSpellId,
  type CreatureAbilityId,
  type CreatureDefinition,
  type CreatureId,
  type CustomArtAsset,
  type CustomBuildingSpecialEffect,
  type CustomFactionBundle,
  type CustomGrailBonusKind,
  type FactionId,
  type HeroClassId,
  type HeroTemplate,
  type PrimaryStats,
  type ResourceType,
  type SecondarySkillId,
  type SpellDefinition,
  type SpellId,
  type SpellSchool,
  type SpellTargetType,
  type SpellTier,
  type StatusEffectType,
  type TerrainType,
} from '../core';
import {
  ALL_BULK_ART_GROUP_IDS,
  DEFAULT_AI_TOKEN_CONFIG,
  GEMINI_IMAGE_MODEL_PRESETS,
  GEMINI_TEXT_MODEL_PRESETS,
  OPENAI_TEXT_MODEL_PRESETS,
  analyzeFactionBalance,
  applyArtAssetToBundle,
  applyFactionPatch,
  buildBulkArtGenerationPlan,
  buildFactionCohesionBrief,
  buildSpellScaling,
  clearAiTokenConfig,
  clearArtAssetFromBundle,
  createBlankCustomFaction,
  generateFactionArtSheet,
  generateSvgArtBatch,
  getArtSheetPreviewSpec,
  getBulkArtGroupSummaries,
  getDefaultArtPrompt,
  getStarterFactionBlueprints,
  isAiTokenReady,
  loadAiTokenConfig,
  runFactionAdvisorTurn,
  runFullFactionForge,
  sanitizeSvgMarkup,
  saveAiTokenConfig,
  slugifyFactionId,
  splitMultiSheetPrompt,
  testAiConnection,
  upgradeAssetWithGeminiImage,
  validateAndNormalizeFactionBundle,
  type AiProviderKind,
  type AiTokenConfig,
  type ArtSheetKind,
  type BuilderArtTarget,
  type BuilderChatMessage,
  type BulkArtGroupId,
  type SimpleSpellMode,
  type StageProgressEvent,
} from '../factionBuilder';
import {
  CREATURES,
  HEROES,
  SECONDARY_SKILLS,
  SPELLS,
  getFactionCreatures,
  getFactionHeroes,
} from '../data';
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

const TERRAIN_OPTIONS: TerrainType[] = ['grass', 'dirt', 'sand', 'snow', 'swamp', 'rough', 'lava', 'subterranean'];
const GRAIL_OPTIONS: CustomGrailBonusKind[] = ['morale', 'luck', 'spell_power', 'attack', 'necromancy', 'defense', 'speed'];
const HERO_CLASSES: HeroClassId[] = ['knight', 'cleric', 'death_knight', 'necromancer', 'ranger', 'druid', 'alchemist', 'wizard', 'demoniac', 'heretic'];
const PRIMARY_STATS_KEYS: Array<keyof PrimaryStats> = ['attack', 'defense', 'power', 'knowledge'];
const SPELL_TARGET_OPTIONS: SpellTargetType[] = [
  'single_enemy', 'all_enemies', 'single_ally', 'all_allies', 'all_units',
  'hex_area_1', 'hex_area_2', 'empty_hex', 'dead_ally', 'obstacle', 'self',
  'map_tile', 'town',
];
const SPELL_STATUS_OPTIONS: StatusEffectType[] = [
  'haste', 'slow', 'bless', 'curse', 'shield', 'air_shield', 'stone_skin',
  'bloodlust', 'precision', 'prayer', 'mirth', 'fortune', 'misfortune',
  'sorrow', 'weakness', 'blind', 'berserk', 'frenzy', 'counterstrike',
  'anti_magic', 'forgetfulness', 'fire_shield', 'disrupting_ray', 'slayer',
];
const ARTIFACT_SLOTS: ArtifactSlotType[] = ['weapon', 'shield', 'helm', 'torso', 'cape', 'neck', 'ring', 'feet', 'misc'];
const ARTIFACT_RARITIES: ArtifactRarity[] = ['treasure', 'minor', 'major', 'relic'];
const ARTIFACT_EFFECT_KINDS: Array<{ kind: ArtifactEffect['kind']; label: string }> = [
  { kind: 'primary_stat', label: 'Primary Stat' },
  { kind: 'morale', label: 'Morale' },
  { kind: 'luck', label: 'Luck' },
  { kind: 'speed', label: 'Combat Speed' },
  { kind: 'movement', label: 'Adventure Move' },
  { kind: 'mana_regen', label: 'Mana Regen' },
];
const ENFORCEABLE_SKILL_IDS: SecondarySkillId[] = [
  'archery', 'armorer', 'artillery', 'estates', 'first_aid', 'intelligence',
  'logistics', 'navigation', 'necromancy', 'offense', 'resistance', 'scouting', 'sorcery',
];
const STAT_SPECIALTY_TARGETS: Array<{ id: string; label: string }> = [
  { id: 'attack', label: 'Attack' },
  { id: 'defense', label: 'Defense' },
  { id: 'power', label: 'Spell Power' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'all', label: 'All Primary Stats' },
  { id: 'ballista', label: 'Ballista (Atk/Def)' },
];

function describeSpecialtyEffect(hero: HeroTemplate, bundle: CustomFactionBundle): string {
  const sp = hero.specialty;
  const flat = sp.flatBonus ?? 1;
  const pct = Math.round((sp.perLevelBonus ?? 0.05) * 100);
  if (sp.kind === 'creature') {
    const targetName =
      bundle.creatures.find((c) => c.id === sp.targetId)?.pluralName ??
      (sp.targetId ? CREATURES[sp.targetId]?.pluralName : undefined) ??
      sp.label;
    return `Enforced: +${flat} Atk/Def (+${pct}%/lvl scaling) to ${targetName} in combat.`;
  }
  if (sp.kind === 'spell') {
    const spellName =
      bundle.spells.find((s) => s.id === sp.targetId)?.name ??
      (sp.targetId ? SPELLS[sp.targetId]?.name : undefined) ??
      sp.label;
    return `Enforced: +${pct}%/lvl ${spellName} damage/healing (or bonus potency & duration on buffs/debuffs).`;
  }
  if (sp.kind === 'skill') {
    const skId = sp.targetId as SecondarySkillId | undefined;
    const skName = skId ? SECONDARY_SKILLS[skId]?.name ?? humanizeId(skId) : sp.label;
    const wm = hero.startingWarMachines
      ? ` Starts with ${[
          hero.startingWarMachines.ballista ? 'Ballista' : '',
          hero.startingWarMachines.firstAidTent ? 'First Aid Tent' : '',
          hero.startingWarMachines.ammoCart ? 'Ammo Cart' : '',
        ].filter(Boolean).join(', ')}.`
      : '';
    return `Enforced: +${pct}%/lvl bonus to ${skName} effect${sp.flatBonus ? ` (+${flat} flat)` : ''}.${wm}`;
  }
  if (sp.kind === 'resource') {
    const resName = sp.targetId ? humanizeId(sp.targetId) : 'Gold';
    return `Enforced: +${flat} ${resName} per day.`;
  }
  if (sp.kind === 'speed') {
    return `Enforced: +${sp.flatBonus ?? 2} Speed to all units in ${hero.name}'s army.`;
  }
  if (!sp.targetId || sp.targetId === 'ballista') {
    return `Enforced: +${flat} Ballista Atk/Def (+${pct}%/lvl) during combat.`;
  }
  const statLabel = sp.targetId === 'all' ? 'all primary stats' : humanizeId(sp.targetId);
  return `Enforced: +${flat} ${statLabel}${sp.perLevelBonus ? ` (+${sp.perLevelBonus}/lvl)` : ''} on hero stats.`;
}
const EDITABLE_ABILITIES: CreatureAbilityId[] = [
  'flying',
  'shooter',
  'no_melee_penalty',
  'no_obstacle_penalty',
  'double_strike',
  'double_shot',
  'no_retaliation',
  'extra_retaliation',
  'jousting',
  'dragon_breath',
  'morale_aura',
  'life_drain',
  'regenerate_top',
  'fear',
  'magic_immunity',
  'spell_immunity_1_3',
  'undead',
  'archangel_resurrect',
];

function tabFromSummaryChip(item: string): ShowcaseTab {
  if (item.startsWith('Creatures:')) return 'creatures';
  if (item.startsWith('Heroes:')) return 'heroes';
  if (item.startsWith('Spells:') || item.startsWith('Relics:')) return 'spells';
  if (item.startsWith('Town:')) return 'town';
  return 'overview';
}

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
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('overview');
  const [mobilePane, setMobilePane] = useState<'forge' | 'showcase'>('showcase');
  const [createWizardOpen, setCreateWizardOpen] = useState<boolean>(() => savedFactions.length === 0);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // Quick-Start Wizard Fields
  const [wizardName, setWizardName] = useState('');
  const [wizardAlignment, setWizardAlignment] = useState<'auto' | 'Good' | 'Evil'>('auto');
  const [wizardTerrain, setWizardTerrain] = useState<'auto' | TerrainType>('auto');
  const [wizardDesc, setWizardDesc] = useState('');

  const [selectedCreatureId, setSelectedCreatureId] = useState<string>(() => bundle.creatures[0]?.id ?? '');
  const [spriteFlipped, setSpriteFlipped] = useState(false);
  const [selectedHeroId, setSelectedHeroId] = useState<string>(() => bundle.heroes[0]?.id ?? '');

  const [tokenConfig, setTokenConfig] = useState<AiTokenConfig>(() => loadAiTokenConfig());
  const [tokenPopoverOpen, setTokenPopoverOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [connStatus, setConnStatus] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const [promptText, setPromptText] = useState('');
  const [chat, setChat] = useState<BuilderChatMessage[]>(() => {
    const ready = isAiTokenReady(loadAiTokenConfig());
    const cfg = loadAiTokenConfig();
    return [
      {
        id: 'welcome',
        role: 'assistant',
        text: ready
          ? `AI Co-Pilot ready (${cfg.model}). Describe a brand-new faction or edits to the current faction below, or click + New Faction to open the guided wizard.`
          : 'Local Forge is active (instant & free). Describe a new faction or edits to the current faction below, click + New Faction for the guided wizard, or connect a Gemini API key anytime.',
        timestamp: new Date().toISOString(),
        suggestedPrompts: [
          'Make Tier 7 a flying dragon with dragon breath',
          'Shift colors to emerald and antique gold',
          'Give heroes stronger starting armies',
        ],
      },
    ];
  });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<StageProgressEvent | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [lastUpdateBanner, setLastUpdateBanner] = useState<{ title: string; items: string[] } | null>(null);

  const [artStudio, setArtStudio] = useState<
    | { mode: 'single'; target: BuilderArtTarget }
    | { mode: 'sheet'; kinds: ArtSheetKind[] }
    | { mode: 'bulk' }
    | null
  >(null);
  const [bulkSelectedGroups, setBulkSelectedGroups] = useState<BulkArtGroupId[]>(ALL_BULK_ART_GROUP_IDS);
  const [bulkSkipExisting, setBulkSkipExisting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number; label: string } | null>(null);
  const [artPromptDraft, setArtPromptDraft] = useState('');
  const [artDirectionDraft, setArtDirectionDraft] = useState('');
  const [artAdvancedSvgOpen, setArtAdvancedSvgOpen] = useState(false);
  const [artStudioFeedback, setArtStudioFeedback] = useState<string | null>(null);
  const [artEditorSvg, setArtEditorSvg] = useState('');
  const [artEditorError, setArtEditorError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageBodyRef = useRef<HTMLDivElement>(null);
  const bulkCancelRef = useRef(false);

  const balance = useMemo(() => analyzeFactionBalance(bundle), [bundle]);
  const bundleJson = useMemo(() => exportCustomFactionJson(bundle), [bundle]);
  const bundleKb = useMemo(() => (bundleJson.length / 1024).toFixed(1), [bundleJson]);
  const allCoreSpells = useMemo(() => {
    const grouped: Record<SpellSchool, SpellDefinition[]> = {
      air: [],
      earth: [],
      fire: [],
      water: [],
    };
    for (const sp of Object.values(SPELLS)) {
      if (sp.id.startsWith('custom_spell_')) continue;
      grouped[sp.school].push(sp);
    }
    for (const sc of SPELL_SCHOOLS) {
      grouped[sc].sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
    }
    return grouped;
  }, []);
  const allCoreHeroes = useMemo(() => {
    const grouped: Record<CoreFactionId, HeroTemplate[]> = {
      castle: [],
      necropolis: [],
      rampart: [],
      tower: [],
      inferno: [],
    };
    for (const h of Object.values(HEROES)) {
      if (h.id.startsWith('custom_')) continue;
      if (h.faction in grouped) {
        grouped[h.faction as CoreFactionId].push(h);
      }
    }
    for (const f of CORE_FACTIONS) {
      grouped[f].sort((a, b) => a.name.localeCompare(b.name));
    }
    return grouped;
  }, []);
  const selectedCreature = bundle.creatures.find((c) => c.id === selectedCreatureId) ?? bundle.creatures[0];
  const selectedHero = bundle.heroes.find((h) => h.id === selectedHeroId) ?? bundle.heroes[0];
  const aiReady = isAiTokenReady(tokenConfig);

  const pushToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  const commitBundle = (next: CustomFactionBundle, markDirty = true) => {
    setUndoStack((prev) => [...prev.slice(-9), bundle]);
    setBundle(next);
    if (markDirty) setHasUnsavedChanges(true);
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
      setHasUnsavedChanges(true);
      return prev.slice(0, -1);
    });
  };

  const appendChat = (msg: Omit<BuilderChatMessage, 'id' | 'timestamp'>) => {
    setChat((prev) => [
      ...prev.slice(-30),
      { ...msg, id: `msg_${Date.now()}_${prev.length}`, timestamp: new Date().toISOString() },
    ]);
  };

  const stageForTab = activeTab === 'bundle' ? 'review' : activeTab === 'overview' ? 'concept' : activeTab;

  const handleSendPrompt = async (overrideText?: string) => {
    const text = (overrideText ?? promptText).trim();
    if (!text || busy) return;
    setPromptText('');
    appendChat({ role: 'user', text, stage: stageForTab });
    setBusy(true);
    try {
      const res = await runFactionAdvisorTurn(tokenConfig, bundle, chat, text, stageForTab);
      if (res.patch) {
        if (res.replaceBundle) {
          const nextName = res.patch.meta?.name ?? 'Custom Realm';
          const forged = validateAndNormalizeFactionBundle({
            ...res.patch,
            id: slugifyFactionId(nextName),
          }).value;
          commitBundle(forged);
          setActiveTab('overview');
          setMobilePane('showcase');
          setLastUpdateBanner({
            title: `Created "${forged.meta.name}"`,
            items: res.appliedSummary ?? [`Faction: ${forged.meta.name}`],
          });
          pushToast(`Forged "${forged.meta.name}"!`);
        } else {
          const next = applyFactionPatch(bundle, res.patch);
          commitBundle(next);
          if (res.appliedSummary?.length) {
            setLastUpdateBanner({
              title: `Updated "${next.meta.name}"`,
              items: res.appliedSummary,
            });
          }
          pushToast(res.appliedSummary?.[0] ?? `Updated "${next.meta.name}"!`);
        }
      }
      appendChat({
        role: 'assistant',
        text: res.reply,
        stage: stageForTab,
        appliedSummary: res.appliedSummary,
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

  const runForgeWithConcept = async (concept: string) => {
    const cleanConcept = concept.trim();
    if (!cleanConcept || busy) return;
    setBusy(true);
    setProgress({ stage: 'concept', message: 'Starting faction forge...', progressPct: 10 });
    appendChat({ role: 'user', text: `Forge full faction: ${cleanConcept}`, stage: 'concept' });
    try {
      const res = await runFullFactionForge(tokenConfig, cleanConcept, (ev) => setProgress(ev));
      commitBundle(res.bundle);
      setCreateWizardOpen(false);
      setActiveTab('overview');
      setMobilePane('showcase');
      setLastUpdateBanner({
        title: `Forged "${res.bundle.meta.name}"`,
        items: res.appliedSummary,
      });
      appendChat({
        role: 'assistant',
        text: res.summary,
        stage: 'review',
        appliedSummary: res.appliedSummary,
        suggestedPrompts: [
          'Make Tier 7 a flying dragon with dragon breath',
          'Shift colors to emerald and antique gold',
          'Give heroes stronger starting armies',
        ],
        usage: res.totalTokens ? { totalTokens: res.totalTokens, model: tokenConfig.model } : undefined,
      });
      pushToast(`Forged "${res.bundle.meta.name}"! Review tabs & click Save & Play.`);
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

  const handleCloseWizard = () => {
    setCreateWizardOpen(false);
    stageBodyRef.current?.scrollTo({ top: 0 });
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  };

  const handleWizardForge = async () => {
    const parts: string[] = [];
    const trimmedName = wizardName.trim();
    const trimmedDesc = wizardDesc.trim();
    const escapedName = trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const descHasName =
      Boolean(trimmedName) &&
      new RegExp(`\\b${escapedName}\\b`, 'i').test(trimmedDesc);
    if (trimmedName && !descHasName) parts.push(`The ${trimmedName} faction.`);
    if (trimmedDesc) parts.push(trimmedDesc);
    if (wizardAlignment !== 'auto') parts.push(`This is a ${wizardAlignment.toLowerCase()} faction.`);
    if (wizardTerrain !== 'auto') parts.push(`Normally dwelling in ${wizardTerrain === 'grass' ? 'The woodlands' : wizardTerrain}.`);
    const combined = parts.join(' ').trim();
    if (!combined) {
      pushToast('Enter a faction name or description first, or click Start Blank.');
      return;
    }
    await runForgeWithConcept(combined);
  };

  const handleStartBlank = () => {
    const blank = createBlankCustomFaction(wizardName.trim() || 'My Custom Faction');
    if (wizardAlignment !== 'auto') blank.meta.alignment = wizardAlignment;
    if (wizardTerrain !== 'auto') blank.meta.nativeTerrain = wizardTerrain;
    const normalized = validateAndNormalizeFactionBundle(blank).value;
    commitBundle(normalized);
    setCreateWizardOpen(false);
    setActiveTab('overview');
    setMobilePane('showcase');
    setLastUpdateBanner({
      title: `Created blank "${normalized.meta.name}"`,
      items: [`Faction: ${normalized.meta.name} (${normalized.meta.alignment})`],
    });
    appendChat({
      role: 'assistant',
      text: `Created blank faction "${normalized.meta.name}". Edit creatures, heroes, spells, relics, and buildings directly in the tabs — then click Save & Play!`,
      appliedSummary: [`Faction: ${normalized.meta.name} (${normalized.meta.alignment})`],
    });
    pushToast(`Created blank faction "${normalized.meta.name}".`);
  };

  const getInitialArtDirection = () => {
    const raw = (bundle.designNotes ?? '').trim();
    if (!raw || /^Synthesized locally directly from your prompt/i.test(raw)) {
      return buildFactionCohesionBrief(bundle, '');
    }
    return raw;
  };

  const handleOpenSingleArt = (target: BuilderArtTarget) => {
    const asset = getAssetForTarget(bundle, target);
    const preview = getDefaultArtPrompt(bundle, target);
    const savedPrompt = asset?.artPrompt?.trim() ?? '';
    const isLegacySheetPrompt = /Cell\s+1\s*\(row|===\s*Sheet\s+\d+/i.test(savedPrompt);
    setArtStudio({ mode: 'single', target });
    setArtPromptDraft(savedPrompt && !isLegacySheetPrompt ? savedPrompt : preview.defaultPrompt);
    setArtDirectionDraft(getInitialArtDirection());
    setArtAdvancedSvgOpen(false);
    setArtStudioFeedback(null);
    setBulkProgress(null);
    setArtEditorSvg(asset?.svg ?? '');
    setArtEditorError(null);
  };

  const handleOpenSheetArt = (kinds: ArtSheetKind[]) => {
    const spec = getArtSheetPreviewSpec(bundle, kinds);
    setArtStudio({ mode: 'sheet', kinds });
    setArtPromptDraft(spec.defaultPrompt);
    setArtDirectionDraft(getInitialArtDirection());
    setArtAdvancedSvgOpen(false);
    setArtStudioFeedback(null);
    setBulkProgress(null);
    setArtEditorSvg('');
    setArtEditorError(null);
  };

  const handleOpenBulkArt = () => {
    const hasAnyCustom = getBulkArtGroupSummaries(bundle).some((g) => g.existingCustomCount > 0);
    setArtStudio({ mode: 'bulk' });
    setBulkSelectedGroups(ALL_BULK_ART_GROUP_IDS);
    setBulkSkipExisting(hasAnyCustom);
    setArtDirectionDraft(getInitialArtDirection());
    setArtPromptDraft('');
    setArtAdvancedSvgOpen(false);
    setArtStudioFeedback(null);
    setBulkProgress(null);
    setArtEditorSvg('');
    setArtEditorError(null);
  };

  const handleRunArtStudio = async () => {
    if (!artStudio || busy) return;
    if (tokenConfig.provider !== 'gemini' || !aiReady) {
      pushToast('Connect a Gemini API key in AI Settings to generate HD painted art.');
      setTokenPopoverOpen(true);
      return;
    }

    const trimmedDir = artDirectionDraft.trim();
    const baseBundle =
      trimmedDir && trimmedDir !== (bundle.designNotes ?? '').trim()
        ? applyFactionPatch(bundle, { designNotes: trimmedDir })
        : bundle;

    setBusy(true);
    setArtStudioFeedback(null);
    bulkCancelRef.current = false;
    try {
      if (artStudio.mode === 'single') {
        const next = await upgradeAssetWithGeminiImage(
          tokenConfig,
          baseBundle,
          artStudio.target,
          { customPrompt: artPromptDraft, artDirection: trimmedDir },
        );
        commitBundle(next);
        const label = labelForTarget(artStudio.target);
        setArtStudioFeedback(`Updated ${label} with cohesive HD art.`);
        setLastUpdateBanner({ title: 'AI Art Updated', items: [`Art: ${label}`] });
        pushToast(`Updated ${label} to HD art!`);
      } else if (artStudio.mode === 'bulk') {
        const plan = buildBulkArtGenerationPlan(baseBundle, bulkSelectedGroups, {
          skipExisting: bulkSkipExisting,
        });
        if (plan.steps.length === 0) {
          setArtStudioFeedback(
            "All selected assets already have custom AI art (uncheck 'Skip assets that already have custom AI art' to regenerate them).",
          );
          return;
        }
        const extraNote = artPromptDraft.trim();
        let next = baseBundle;
        let totalUpdated = 0;
        let completedSteps = 0;
        const completedLabels: string[] = [];

        for (let i = 0; i < plan.steps.length; i++) {
          if (bulkCancelRef.current) break;
          const step = plan.steps[i];
          setBulkProgress({ current: i + 1, total: plan.steps.length, label: step.label });
          if (step.mode === 'single') {
            const singlePrompt = extraNote
              ? `${getDefaultArtPrompt(next, step.target).defaultPrompt} Extra direction: ${extraNote}`
              : undefined;
            next = await upgradeAssetWithGeminiImage(tokenConfig, next, step.target, {
              customPrompt: singlePrompt,
              artDirection: trimmedDir,
            });
            totalUpdated += 1;
          } else {
            const sheetPrompt = extraNote
              ? `${getArtSheetPreviewSpec(next, [step.sheetKind]).defaultPrompt}\nExtra direction: ${extraNote}`
              : undefined;
            const res = await generateFactionArtSheet(tokenConfig, next, step.sheetKind, {
              customPrompt: sheetPrompt,
              artDirection: trimmedDir,
            });
            next = res.bundle;
            totalUpdated += res.updatedCount;
          }
          completedSteps += 1;
          completedLabels.push(step.label);
          commitBundle(next);
        }

        const cancelled = bulkCancelRef.current;
        const msg = cancelled
          ? `Stopped after ${completedSteps}/${plan.steps.length} calls (${totalUpdated} assets saved).`
          : `Bulk complete: updated ${totalUpdated} assets across ${completedSteps} API calls.`;
        setArtStudioFeedback(msg);
        setLastUpdateBanner({
          title: cancelled ? `Bulk AI Art Stopped (${totalUpdated} assets)` : `All Faction AI Art Updated (${totalUpdated} assets)`,
          items: completedLabels.slice(0, 6),
        });
        pushToast(msg);
      } else {
        const calls = artStudio.kinds.length;
        const perSheetPrompts = splitMultiSheetPrompt(artPromptDraft, artStudio.kinds);
        let next = baseBundle;
        let totalUpdated = 0;
        let lastModel = tokenConfig.imageModel;
        for (let idx = 0; idx < artStudio.kinds.length; idx++) {
          const k = artStudio.kinds[idx];
          const res = await generateFactionArtSheet(tokenConfig, next, k, {
            customPrompt: perSheetPrompts[idx],
            artDirection: trimmedDir,
          });
          next = res.bundle;
          totalUpdated += res.updatedCount;
          lastModel = res.model;
          commitBundle(next);
        }
        const spec = getArtSheetPreviewSpec(next, artStudio.kinds);
        setArtStudioFeedback(`Updated ${totalUpdated} assets via ${lastModel} (${calls} ${calls === 1 ? 'call' : 'calls'}).`);
        setLastUpdateBanner({
          title: `AI Art Sheet Updated (${totalUpdated} assets)`,
          items: spec.affectedItems.slice(0, 6).map((a) => a.label),
        });
        pushToast(`Generated ${totalUpdated} HD asset(s) via ${lastModel}!`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'HD art generation failed.';
      setArtStudioFeedback(`Error: ${msg}`);
      pushToast(msg);
    } finally {
      setBusy(false);
      setBulkProgress(null);
      bulkCancelRef.current = false;
    }
  };

  const handleSaveArtSvg = () => {
    if (!artStudio || artStudio.mode !== 'single') return;
    const target = artStudio.target;
    const prev = getAssetForTarget(bundle, target);
    const w = prev?.width ?? (target.kind === 'townPanorama' || target.kind === 'combatArena' ? 1536 : 256);
    const h = prev?.height ?? (target.kind === 'townPanorama' || target.kind === 'combatArena' ? 864 : 256);
    const clean = sanitizeSvgMarkup(artEditorSvg, w, h);
    if (!clean) {
      setArtEditorError('SVG must contain a valid <svg>...</svg> root and at least one safe shape element.');
      return;
    }
    commitBundle(
      applyArtAssetToBundle(bundle, target, {
        format: 'svg',
        svg: clean,
        width: w,
        height: h,
        artPrompt: artPromptDraft.trim() || undefined,
        generatorNote: 'Edited SVG code',
      }),
    );
    setArtEditorError(null);
    setArtStudioFeedback(`Saved custom SVG for ${labelForTarget(target)}.`);
    pushToast(`Saved SVG code for ${labelForTarget(target)}.`);
  };

  const handleClearArtToTemplate = (target: BuilderArtTarget) => {
    commitBundle(clearArtAssetFromBundle(bundle, target));
    setArtEditorSvg('');
    setArtStudioFeedback(`Reset ${labelForTarget(target)} to ${humanizeId(bundle.visualTemplate)} HD template art.`);
    pushToast(`Reset ${labelForTarget(target)} to ${humanizeId(bundle.visualTemplate)} HD template art.`);
  };

  const handleRegenArtWithAi = async (target: BuilderArtTarget) => {
    if (!aiReady) {
      handleClearArtToTemplate(target);
      return;
    }
    setBusy(true);
    try {
      const res = await generateSvgArtBatch(tokenConfig, bundle, [target], {
        customPrompt: artPromptDraft,
        artDirection: artDirectionDraft,
      });
      commitBundle(res.bundle);
      setArtEditorSvg(getAssetForTarget(res.bundle, target)?.svg ?? '');
      setArtStudioFeedback(`AI authored SVG for ${labelForTarget(target)}.`);
      pushToast(`AI authored SVG for ${labelForTarget(target)}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SVG generation failed.';
      setArtStudioFeedback(`Error: ${msg}`);
      pushToast(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToLibrary = async () => {
    const validated = validateAndNormalizeFactionBundle(bundle).value;
    setBundle(validated);
    setHasUnsavedChanges(false);
    await onSaveFaction(validated);
    pushToast(`Saved "${validated.meta.name}" to library.`);
  };

  const handlePlayNow = async () => {
    const validated = validateAndNormalizeFactionBundle(bundle).value;
    setHasUnsavedChanges(false);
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
        setCreateWizardOpen(false);
        setActiveTab('overview');
        setMobilePane('showcase');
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
    for (const b of bundle.buildings) {
      const bi = bundle.assets.buildingIcons[b.id];
      rows.push({ label: `Building: ${b.name}`, format: bi?.format ?? 'template', size: assetByteSize(bi), target: { kind: 'buildingIcon', id: b.id, label: b.name } });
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
          <div style={{ minWidth: 0 }}>
            <div className="fb-brand-row">
              <span className="font-display fb-title">{bundle.meta.name}</span>
              <span className="fb-badge" style={{ borderColor: ratingColor, color: ratingColor }}>
                {balance.overallRating}
              </span>
              <span className="fb-badge">{bundle.meta.alignment}</span>
              <span className="fb-badge">{humanizeId(bundle.meta.nativeTerrain)}</span>
            </div>
            <div className="fb-subtitle">
              {bundle.meta.subtitle} · {bundleKb} KB bundle{hasUnsavedChanges ? ' · Unsaved' : ''}
            </div>
          </div>
        </div>

        <button type="button" className="hud-icon-btn fb-close-btn" onClick={onClose} aria-label="Close Faction Builder">
          <X size={16} />
        </button>

        <div className="fb-header-actions">
          <button
            type="button"
            className="homm-btn fb-accent-btn"
            onClick={() => setCreateWizardOpen(true)}
            title="Start a brand-new custom faction"
          >
            <PlusCircle size={14} />
            <span>New Faction</span>
          </button>
          <button
            type="button"
            className="homm-btn"
            onClick={() => setTokenPopoverOpen((v) => !v)}
            title="Configure optional Gemini / OpenAI-compatible AI token"
          >
            <Settings size={14} />
            <span>{aiReady ? `${tokenConfig.model}` : 'Local Mode · Connect AI'}</span>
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
          <button
            type="button"
            className="homm-btn"
            onClick={() => void handleSaveToLibrary()}
            title={hasUnsavedChanges ? 'You have unsaved changes' : 'All changes saved to library'}
          >
            <Save size={14} />
            <span>
              {hasUnsavedChanges ? 'Save*' : 'Saved'}
              {hasUnsavedChanges && <span className="fb-dirty-dot" aria-hidden="true" />}
            </span>
          </button>
          <button type="button" className="homm-btn fb-play-btn" onClick={() => void handlePlayNow()}>
            <Play size={14} />
            <span>Save &amp; Play</span>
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
                    commitBundle(JSON.parse(JSON.stringify(sf)) as CustomFactionBundle, false);
                    setHasUnsavedChanges(false);
                    setCreateWizardOpen(false);
                    setMobilePane('showcase');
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

      {/* Mobile Mode Toggle (shown <= 980px) */}
      <div className="fb-mobile-mode-bar" role="tablist" aria-label="Studio workspace view">
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'forge'}
          className={`fb-mobile-mode-btn ${mobilePane === 'forge' ? 'active' : ''}`}
          onClick={() => setMobilePane('forge')}
        >
          <Wand2 size={14} />
          <span>Forge &amp; Prompt</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'showcase'}
          className={`fb-mobile-mode-btn ${mobilePane === 'showcase' ? 'active' : ''}`}
          onClick={() => setMobilePane('showcase')}
        >
          <Shield size={14} />
          <span>Showcase &amp; Edit</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className={`fb-workspace fb-mobile-${mobilePane}`}>
        {/* Left Guided Forge Panel */}
        <aside className="fb-copilot">
          <div className="fb-mode-strip">
            <span className={`fb-mode-dot ${aiReady ? 'is-ai' : ''}`} aria-hidden="true" />
            <span style={{ flex: 1, minWidth: 0 }}>
              {aiReady ? `AI Active: ${tokenConfig.model}` : 'Local Forge Active (Instant · Free)'}
            </span>
            <button
              type="button"
              className="fb-link-btn"
              onClick={() => setTokenPopoverOpen(true)}
            >
              {aiReady ? 'Settings' : 'Optional AI'}
            </button>
          </div>

          <div className="fb-quick-actions">
            <button type="button" className="homm-btn fb-accent-btn" disabled={busy} onClick={() => setCreateWizardOpen(true)}>
              <PlusCircle size={14} />
              <span>New Faction</span>
            </button>
            <button type="button" className="hud-icon-btn" disabled={undoStack.length === 0} onClick={handleUndo} title="Undo last change">
              <Undo2 size={14} />
              <span>Undo</span>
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
                    setActiveTab('overview');
                    setMobilePane('showcase');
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
                {m.appliedSummary?.length ? (
                  <div className="fb-applied-chips">
                    {m.appliedSummary.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className="fb-applied-chip"
                        onClick={() => {
                          setActiveTab(tabFromSummaryChip(item));
                          setMobilePane('showcase');
                        }}
                        title="Tap to inspect & edit this section"
                      >
                        <Check size={11} />
                        <span>{item}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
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
            <label htmlFor="fb-composer-input" className="fb-muted" style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Edit &ldquo;{bundle.meta.name}&rdquo; or describe a new faction
            </label>
            <textarea
              id="fb-composer-input"
              className="homm-input fb-textarea"
              placeholder="e.g. 'Add hero Aria', 'Make Tier 7 a flying dragon', or describe a brand-new faction..."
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
              <span>{busy ? 'Applying...' : 'Apply Prompt'}</span>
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

          <div ref={stageBodyRef} className="fb-stage-body">
            {lastUpdateBanner && (
              <div className="fb-update-banner" role="status">
                <Check size={15} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{lastUpdateBanner.title}</strong>
                  {lastUpdateBanner.items.length > 0 && (
                    <span className="fb-update-banner-items"> · {lastUpdateBanner.items.join(' · ')}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="hud-icon-btn"
                  aria-label="Dismiss update banner"
                  onClick={() => setLastUpdateBanner(null)}
                >
                  <X size={13} />
                </button>
              </div>
            )}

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
                    <button type="button" className="hud-icon-btn fb-accent-btn" disabled={busy} onClick={handleOpenBulkArt}>
                      <Sparkles size={13} /> Generate All Faction Art (Bulk)
                    </button>
                    <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSheetArt(['icons'])}>
                      <Sparkles size={13} /> AI Sheet: Icons (4 items · 1 call)
                    </button>
                    <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSingleArt({ kind: 'townPanorama' })}>
                      <Sparkles size={13} /> AI Art: Town Panorama
                    </button>
                    <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSingleArt({ kind: 'crest' })}>
                      <Sparkles size={13} /> AI Art: Crest
                    </button>
                    <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSingleArt({ kind: 'townMapIcon' })}>
                      <Sparkles size={13} /> AI Art: Map Icon
                    </button>
                    <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSingleArt({ kind: 'combatArena' })}>
                      <Sparkles size={13} /> AI Art: Combat Arena
                    </button>
                  </div>
                </div>

                {/* Live Faction Contents Summary */}
                <div className="fb-card fb-span-2">
                  <h3 className="fb-card-title">What&apos;s In This Faction (Tap Any Box to Edit)</h3>
                  <div className="fb-summary-strip">
                    <button type="button" className="fb-summary-box" onClick={() => setActiveTab('creatures')}>
                      <div className="fb-summary-label">
                        <Swords size={13} /> Creatures ({bundle.creatures.length})
                      </div>
                      <div className="fb-summary-value">
                        {bundle.creatures.filter((c) => !c.upgraded).map((c) => c.name).join(' · ')}
                      </div>
                    </button>
                    <button type="button" className="fb-summary-box" onClick={() => setActiveTab('heroes')}>
                      <div className="fb-summary-label">
                        <Sparkles size={13} /> Heroes ({bundle.heroes.length})
                      </div>
                      <div className="fb-summary-value">
                        {bundle.heroes.map((h) => h.name).join(' · ')}
                      </div>
                    </button>
                    <button type="button" className="fb-summary-box" onClick={() => setActiveTab('spells')}>
                      <div className="fb-summary-label">
                        <BookOpen size={13} /> Spells ({bundle.spells.length})
                      </div>
                      <div className="fb-summary-value">
                        {bundle.spells.length ? bundle.spells.map((s) => s.name).join(' · ') : 'None yet — tap to add'}
                      </div>
                    </button>
                    <button type="button" className="fb-summary-box" onClick={() => setActiveTab('spells')}>
                      <div className="fb-summary-label">
                        <Shield size={13} /> Relics ({bundle.artifacts.length})
                      </div>
                      <div className="fb-summary-value">
                        {bundle.artifacts.length ? bundle.artifacts.map((a) => a.name).join(' · ') : 'None yet — tap to add'}
                      </div>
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
                    <label className="fb-field fb-field-full">
                      <span>Description</span>
                      <textarea className="homm-input" rows={2} value={bundle.meta.description} onChange={(e) => handleUpdateMeta({ description: e.target.value })} />
                    </label>
                    <label className="fb-field fb-field-full">
                      <span>Town Names (comma-separated)</span>
                      <input
                        className="homm-input"
                        value={bundle.townNames.join(', ')}
                        onChange={(e) => {
                          const names = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                          commitBundle(applyFactionPatch(bundle, { townNames: names.length ? names : [bundle.meta.name] }));
                        }}
                      />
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
                        <button type="button" className="hud-icon-btn fb-accent-btn" disabled={busy} onClick={() => handleOpenSheetArt(['creatures_t1_t4', 'creatures_t5_t7'])}>
                          <Sparkles size={13} /> AI Sheet: All 14 Sprites (2 calls)
                        </button>
                        <button type="button" className="hud-icon-btn fb-accent-btn" disabled={busy} onClick={() => handleOpenSheetArt(['creature_portraits_t1_t4', 'creature_portraits_t5_t7'])}>
                          <Sparkles size={13} /> AI Sheet: All 14 Portraits (2 calls)
                        </button>
                        <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSingleArt({ kind: 'creatureSprite', id: selectedCreature.id, label: selectedCreature.name })}>
                          <Sparkles size={13} /> AI Art: This Sprite
                        </button>
                        <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSingleArt({ kind: 'creaturePortrait', id: selectedCreature.id, label: selectedCreature.name })}>
                          <Sparkles size={13} /> AI Art: This Portrait
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="fb-form-grid" style={{ marginTop: 14 }}>
                    <label className="fb-field"><span>Name</span><input className="homm-input" value={selectedCreature.name} onChange={(e) => handleUpdateCreature(selectedCreature.id, { name: e.target.value })} /></label>
                    <label className="fb-field"><span>Plural Name</span><input className="homm-input" value={selectedCreature.pluralName} onChange={(e) => handleUpdateCreature(selectedCreature.id, { pluralName: e.target.value })} /></label>
                    <label className="fb-field fb-field-full"><span>Description</span><textarea className="homm-input" rows={2} value={selectedCreature.description} onChange={(e) => handleUpdateCreature(selectedCreature.id, { description: e.target.value })} /></label>
                    <label className="fb-field"><span>Attack</span><input className="homm-input" type="number" value={selectedCreature.attack} onChange={(e) => handleUpdateCreature(selectedCreature.id, { attack: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Defense</span><input className="homm-input" type="number" value={selectedCreature.defense} onChange={(e) => handleUpdateCreature(selectedCreature.id, { defense: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Min Dmg</span><input className="homm-input" type="number" value={selectedCreature.minDamage} onChange={(e) => handleUpdateCreature(selectedCreature.id, { minDamage: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Max Dmg</span><input className="homm-input" type="number" value={selectedCreature.maxDamage} onChange={(e) => handleUpdateCreature(selectedCreature.id, { maxDamage: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>HP</span><input className="homm-input" type="number" value={selectedCreature.hp} onChange={(e) => handleUpdateCreature(selectedCreature.id, { hp: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Speed</span><input className="homm-input" type="number" value={selectedCreature.speed} onChange={(e) => handleUpdateCreature(selectedCreature.id, { speed: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Growth / Wk</span><input className="homm-input" type="number" value={selectedCreature.weeklyGrowth} onChange={(e) => handleUpdateCreature(selectedCreature.id, { weeklyGrowth: Number(e.target.value) })} /></label>
                    <label className="fb-field"><span>Gold Cost</span><input className="homm-input" type="number" value={selectedCreature.cost.gold ?? 0} onChange={(e) => handleUpdateCreature(selectedCreature.id, { cost: { ...selectedCreature.cost, gold: Number(e.target.value) } })} /></label>
                    <label className="fb-field">
                      <span>Size</span>
                      <select className="homm-select" value={selectedCreature.size} onChange={(e) => handleUpdateCreature(selectedCreature.id, { size: Number(e.target.value) === 2 ? 2 : 1 })}>
                        <option value={1}>1-Hex Unit</option>
                        <option value={2}>2-Hex Large</option>
                      </select>
                    </label>
                    <label className="fb-field">
                      <span>Ranged Shots</span>
                      <input
                        className="homm-input"
                        type="number"
                        min={0}
                        max={48}
                        value={selectedCreature.shots}
                        onChange={(e) => {
                          const shots = Math.max(0, Math.min(48, Number(e.target.value) || 0));
                          const abs = new Set<CreatureAbilityId>(selectedCreature.abilities);
                          if (shots > 0) abs.add('shooter');
                          else abs.delete('shooter');
                          handleUpdateCreature(selectedCreature.id, { shots, abilities: Array.from(abs) });
                        }}
                      />
                    </label>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <div className="fb-muted" style={{ fontSize: '0.72rem', textTransform: 'uppercase', marginBottom: 6 }}>
                      Combat Abilities (tap to toggle)
                    </div>
                    <div className="fb-ability-picker">
                      {EDITABLE_ABILITIES.map((ab) => {
                        const active = selectedCreature.abilities.includes(ab);
                        return (
                          <button
                            key={ab}
                            type="button"
                            className={`fb-ability-chip ${active ? 'active' : ''}`}
                            title={CREATURE_ABILITY_INFO[ab]?.description}
                            onClick={() => {
                              const nextSet = new Set<CreatureAbilityId>(selectedCreature.abilities);
                              let nextShots = selectedCreature.shots;
                              if (active) {
                                nextSet.delete(ab);
                                if (ab === 'shooter') nextShots = 0;
                              } else {
                                nextSet.add(ab);
                                if (ab === 'shooter' && nextShots < 8) nextShots = 12;
                              }
                              handleUpdateCreature(selectedCreature.id, {
                                abilities: Array.from(nextSet),
                                shots: nextShots,
                              });
                            }}
                          >
                            {CREATURE_ABILITY_INFO[ab]?.name ?? humanizeId(ab)}
                          </button>
                        );
                      })}
                    </div>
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
                        const short = bundle.id.slice(7, 20);
                        const idx = bundle.heroes.length + 1;
                        const newHero = {
                          ...selectedHero,
                          id: `custom_${short}_hero_champion_${idx}_${Date.now().toString(36).slice(-3)}`,
                          name: `Champion ${idx}`,
                          startingArmy: selectedHero.startingArmy.map((s) => ({ ...s })),
                          startingSkills: selectedHero.startingSkills.map((s) => ({ ...s })),
                          startingSpells: [...selectedHero.startingSpells],
                          specialty: { ...selectedHero.specialty },
                        };
                        const next = applyFactionPatch(bundle, { heroes: [...bundle.heroes, newHero] });
                        commitBundle(next);
                        setSelectedHeroId(next.heroes[next.heroes.length - 1]?.id ?? '');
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h3 className="font-display" style={{ margin: 0, color: bundle.meta.accentHex }}>{selectedHero.name}</h3>
                        {bundle.heroes.length > 1 && (
                          <button
                            type="button"
                            className="hud-icon-btn fb-danger-btn"
                            onClick={() => {
                              const remaining = bundle.heroes.filter((h) => h.id !== selectedHero.id);
                              commitBundle(applyFactionPatch(bundle, { heroes: remaining }));
                            }}
                          >
                            <Trash2 size={13} /> Delete Hero
                          </button>
                        )}
                      </div>
                      <div className="fb-muted">{selectedHero.title} · {selectedHero.heroClassLabel ?? humanizeId(selectedHero.heroClass)}</div>
                      <p style={{ fontSize: '0.82rem', margin: '6px 0' }}>{selectedHero.biography}</p>
                      <div className="fb-inline-actions">
                        <button type="button" className="hud-icon-btn fb-accent-btn" disabled={busy} onClick={() => handleOpenSheetArt(['heroes'])}>
                          <Sparkles size={13} /> AI Sheet: Hero Portraits (1 call)
                        </button>
                        <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => handleOpenSingleArt({ kind: 'heroPortrait', id: selectedHero.id, label: selectedHero.name })}>
                          <Sparkles size={13} /> AI Art: This Portrait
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
                    <label className="fb-field fb-field-full">
                      <span>Biography</span>
                      <textarea className="homm-input" rows={2} value={selectedHero.biography} onChange={(e) => commitBundle(applyFactionPatch(bundle, { heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, biography: e.target.value } : h) }))} />
                    </label>
                    {PRIMARY_STATS_KEYS.map((statKey) => (
                      <label key={statKey} className="fb-field">
                        <span>Start {humanizeId(statKey)}</span>
                        <input
                          className="homm-input"
                          type="number"
                          min={0}
                          max={6}
                          value={selectedHero.startingStats[statKey]}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(6, Number(e.target.value) || 0));
                            commitBundle(applyFactionPatch(bundle, {
                              heroes: bundle.heroes.map((h) =>
                                h.id === selectedHero.id
                                  ? { ...h, startingStats: { ...h.startingStats, [statKey]: val } }
                                  : h,
                              ),
                            }));
                          }}
                        />
                      </label>
                    ))}
                    <label className="fb-field fb-field-full">
                      <span>Starting Spell</span>
                      <select
                        className="homm-select"
                        value={selectedHero.startingSpells[0] ?? 'magic_arrow'}
                        onChange={(e) => {
                          commitBundle(applyFactionPatch(bundle, {
                            heroes: bundle.heroes.map((h) =>
                              h.id === selectedHero.id ? { ...h, startingSpells: [e.target.value as SpellId] } : h,
                            ),
                          }));
                        }}
                      >
                        {bundle.spells.length > 0 && (
                          <optgroup label="Faction Spells">
                            {bundle.spells.map((s) => (
                              <option key={s.id} value={s.id}>{s.name} (T{s.tier})</option>
                            ))}
                          </optgroup>
                        )}
                        {SPELL_SCHOOLS.map((sc) => (
                          <optgroup key={sc} label={`${humanizeId(sc)} Magic`}>
                            {allCoreSpells[sc].map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} (T{s.tier}{s.context === 'adventure' ? ' • Adv' : ''})
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Starting Army Editor */}
                  <div style={{ marginTop: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <span className="fb-muted" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>Starting Army</span>
                      {selectedHero.startingArmy.length < 3 && (
                        <button
                          type="button"
                          className="hud-icon-btn"
                          onClick={() => {
                            const nextArmy = [...selectedHero.startingArmy, { creatureId: bundle.creatures[0].id, count: 6 }];
                            commitBundle(applyFactionPatch(bundle, {
                              heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, startingArmy: nextArmy } : h),
                            }));
                          }}
                        >
                          <Plus size={12} /> Add Stack
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {selectedHero.startingArmy.map((slot, idx) => (
                        <div key={`${slot.creatureId}_${idx}`} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <select
                            className="homm-select"
                            style={{ flex: 1 }}
                            value={slot.creatureId}
                            onChange={(e) => {
                              const nextArmy = selectedHero.startingArmy.map((a, i) =>
                                i === idx ? { ...a, creatureId: e.target.value as CreatureId } : a,
                              );
                              commitBundle(applyFactionPatch(bundle, {
                                heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, startingArmy: nextArmy } : h),
                              }));
                            }}
                          >
                            {bundle.creatures.map((c) => (
                              <option key={c.id} value={c.id}>T{c.tier}{c.upgraded ? '+' : ''} {c.name}</option>
                            ))}
                          </select>
                          <input
                            className="homm-input"
                            style={{ width: 72 }}
                            type="number"
                            min={1}
                            max={60}
                            value={slot.count}
                            onChange={(e) => {
                              const count = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                              const nextArmy = selectedHero.startingArmy.map((a, i) =>
                                i === idx ? { ...a, count } : a,
                              );
                              commitBundle(applyFactionPatch(bundle, {
                                heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, startingArmy: nextArmy } : h),
                              }));
                            }}
                          />
                          {selectedHero.startingArmy.length > 1 && (
                            <button
                              type="button"
                              className="hud-icon-btn fb-danger-btn"
                              aria-label="Remove starting stack"
                              onClick={() => {
                                const nextArmy = selectedHero.startingArmy.filter((_, i) => i !== idx);
                                commitBundle(applyFactionPatch(bundle, {
                                  heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, startingArmy: nextArmy } : h),
                                }));
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Specialty Editor */}
                  <div className="fb-form-grid" style={{ marginTop: 14 }}>
                    <label className="fb-field fb-field-full">
                      <span>Mimic Core Hero Ability (All 41 Core Heroes)</span>
                      <select
                        className="homm-select"
                        value=""
                        onChange={(e) => {
                          const src = HEROES[e.target.value];
                          if (!src) return;
                          const nextSpec = { ...src.specialty };
                          let nextSkills = [...selectedHero.startingSkills];
                          let nextSpells = [...selectedHero.startingSpells];
                          let nextMachines = selectedHero.startingWarMachines
                            ? { ...selectedHero.startingWarMachines }
                            : undefined;

                          if (src.specialty.kind === 'creature') {
                            const srcTier = src.specialty.targetId
                              ? CREATURES[src.specialty.targetId]?.tier ?? 1
                              : 1;
                            const match =
                              bundle.creatures.find((c) => !c.upgraded && c.tier === srcTier) ??
                              bundle.creatures.find((c) => c.tier === srcTier) ??
                              bundle.creatures[0];
                            if (match) {
                              nextSpec.targetId = match.id;
                              nextSpec.label = match.name;
                              nextSpec.description = `Boosts ${match.pluralName} Attack, Defense, and Speed as ${selectedHero.name} levels up.`;
                            }
                          } else if (src.specialty.kind === 'skill' && src.specialty.targetId) {
                            const skId = src.specialty.targetId as SecondarySkillId;
                            if (!nextSkills.some((sk) => sk.skillId === skId)) {
                              nextSkills =
                                nextSkills.length < 2
                                  ? [...nextSkills, { skillId: skId, level: 'basic' }]
                                  : [nextSkills[0], { skillId: skId, level: 'basic' }];
                            }
                          } else if (src.specialty.kind === 'spell' && src.specialty.targetId) {
                            const spId = src.specialty.targetId as SpellId;
                            if (!nextSpells.includes(spId)) {
                              nextSpells = [...nextSpells.slice(0, 2), spId];
                            }
                          }
                          if (src.startingWarMachines) {
                            nextMachines = { ...nextMachines, ...src.startingWarMachines };
                          }

                          commitBundle(applyFactionPatch(bundle, {
                            heroes: bundle.heroes.map((h) =>
                              h.id === selectedHero.id
                                ? {
                                    ...h,
                                    specialty: nextSpec,
                                    startingSkills: nextSkills,
                                    startingSpells: nextSpells,
                                    ...(nextMachines ? { startingWarMachines: nextMachines } : {}),
                                  }
                                : h,
                            ),
                          }));
                        }}
                      >
                        <option value="">Choose a core hero ability to copy...</option>
                        {CORE_FACTIONS.map((fac) => (
                          <optgroup key={fac} label={humanizeId(fac)}>
                            {allCoreHeroes[fac].map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name} — {h.specialty.label} ({h.specialty.kind})
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                    <label className="fb-field">
                      <span>Specialty Kind</span>
                      <select
                        className="homm-select"
                        value={selectedHero.specialty.kind}
                        onChange={(e) => {
                          const kind = e.target.value as typeof selectedHero.specialty.kind;
                          const defaultTargetId =
                            kind === 'creature'
                              ? bundle.creatures[0]?.id
                              : kind === 'spell'
                                ? bundle.spells[0]?.id ?? 'magic_arrow'
                                : kind === 'skill'
                                  ? 'archery'
                                  : kind === 'resource'
                                    ? 'gold'
                                    : kind === 'stats'
                                      ? 'attack'
                                      : undefined;
                          const defaultFlat =
                            kind === 'resource' ? 350 : kind === 'speed' ? 2 : kind === 'skill' ? 0 : 1;
                          commitBundle(applyFactionPatch(bundle, {
                            heroes: bundle.heroes.map((h) =>
                              h.id === selectedHero.id
                                ? {
                                    ...h,
                                    specialty: {
                                      ...h.specialty,
                                      kind,
                                      targetId: defaultTargetId,
                                      flatBonus: defaultFlat,
                                    },
                                  }
                                : h,
                            ),
                          }));
                        }}
                      >
                        <option value="creature">Creature</option>
                        <option value="spell">Spell</option>
                        <option value="skill">Secondary Skill</option>
                        <option value="resource">Daily Resource</option>
                        <option value="speed">Army Speed</option>
                        <option value="stats">Stats / Ballista</option>
                      </select>
                    </label>
                    {selectedHero.specialty.kind !== 'speed' && (
                      <label className="fb-field">
                        <span>Specialty Target</span>
                        <select
                          className="homm-select"
                          value={selectedHero.specialty.targetId ?? ''}
                          onChange={(e) => {
                            const targetId = e.target.value || undefined;
                            commitBundle(applyFactionPatch(bundle, {
                              heroes: bundle.heroes.map((h) =>
                                h.id === selectedHero.id
                                  ? { ...h, specialty: { ...h.specialty, targetId } }
                                  : h,
                              ),
                            }));
                          }}
                        >
                          {selectedHero.specialty.kind === 'creature' &&
                            bundle.creatures.map((c) => (
                              <option key={c.id} value={c.id}>
                                T{c.tier}{c.upgraded ? '+' : ''} {c.name}
                              </option>
                            ))}
                          {selectedHero.specialty.kind === 'spell' && (
                            <>
                              {bundle.spells.length > 0 && (
                                <optgroup label="Faction Spells">
                                  {bundle.spells.map((s) => (
                                    <option key={s.id} value={s.id}>{s.name} (T{s.tier})</option>
                                  ))}
                                </optgroup>
                              )}
                              {SPELL_SCHOOLS.map((sc) => (
                                <optgroup key={sc} label={`${humanizeId(sc)} Magic`}>
                                  {allCoreSpells[sc].map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name} (T{s.tier}{s.context === 'adventure' ? ' • Adv' : ''})
                                    </option>
                                  ))}
                                </optgroup>
                              ))}
                            </>
                          )}
                          {selectedHero.specialty.kind === 'skill' &&
                            ENFORCEABLE_SKILL_IDS.map((sk) => (
                              <option key={sk} value={sk}>
                                {SECONDARY_SKILLS[sk]?.name ?? humanizeId(sk)}
                              </option>
                            ))}
                          {selectedHero.specialty.kind === 'resource' &&
                            RESOURCE_TYPES.map((r) => (
                              <option key={r} value={r}>{humanizeId(r)}</option>
                            ))}
                          {selectedHero.specialty.kind === 'stats' &&
                            STAT_SPECIALTY_TARGETS.map((st) => (
                              <option key={st.id} value={st.id}>{st.label}</option>
                            ))}
                        </select>
                      </label>
                    )}
                    <label className="fb-field">
                      <span>Flat Bonus</span>
                      <input
                        className="homm-input"
                        type="number"
                        min={0}
                        max={1000}
                        value={selectedHero.specialty.flatBonus ?? (selectedHero.specialty.kind === 'speed' ? 2 : 1)}
                        onChange={(e) => {
                          const flatBonus = Math.max(0, Math.min(1000, Number(e.target.value) || 0));
                          commitBundle(applyFactionPatch(bundle, {
                            heroes: bundle.heroes.map((h) =>
                              h.id === selectedHero.id ? { ...h, specialty: { ...h.specialty, flatBonus } } : h,
                            ),
                          }));
                        }}
                      />
                    </label>
                    <label className="fb-field">
                      <span>Per-Level Bonus (%)</span>
                      <input
                        className="homm-input"
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={Math.round((selectedHero.specialty.perLevelBonus ?? 0.05) * 100)}
                        onChange={(e) => {
                          const perLevelBonus = Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100;
                          commitBundle(applyFactionPatch(bundle, {
                            heroes: bundle.heroes.map((h) =>
                              h.id === selectedHero.id ? { ...h, specialty: { ...h.specialty, perLevelBonus } } : h,
                            ),
                          }));
                        }}
                      />
                    </label>
                    <label className="fb-field">
                      <span>Specialty Label</span>
                      <input
                        className="homm-input"
                        value={selectedHero.specialty.label}
                        onChange={(e) => commitBundle(applyFactionPatch(bundle, {
                          heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, specialty: { ...h.specialty, label: e.target.value } } : h),
                        }))}
                      />
                    </label>
                    <label className="fb-field fb-field-full">
                      <span>Specialty Description</span>
                      <input
                        className="homm-input"
                        value={selectedHero.specialty.description}
                        onChange={(e) => commitBundle(applyFactionPatch(bundle, {
                          heroes: bundle.heroes.map((h) => h.id === selectedHero.id ? { ...h, specialty: { ...h.specialty, description: e.target.value } } : h),
                        }))}
                      />
                    </label>
                    <div
                      style={{
                        gridColumn: '1 / -1',
                        background: 'rgba(22, 101, 52, 0.25)',
                        border: '1px solid rgba(74, 222, 128, 0.4)',
                        borderRadius: 6,
                        padding: '6px 10px',
                        fontSize: '0.75rem',
                        color: '#bbf7d0',
                      }}
                    >
                      {describeSpecialtyEffect(selectedHero, bundle)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SPELLS & RELICS TAB */}
            {activeTab === 'spells' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="fb-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h3 className="fb-card-title" style={{ margin: 0 }}>Spells &amp; Relics Art Studio</h3>
                    <div className="fb-muted" style={{ fontSize: '0.75rem', marginTop: 2 }}>
                      Paint cohesive icons for all spells and relics in one batch — or customize each icon individually below.
                    </div>
                  </div>
                  <div className="fb-inline-actions">
                    <button
                      type="button"
                      className="hud-icon-btn fb-accent-btn"
                      disabled={busy || (bundle.spells.length === 0 && bundle.artifacts.length === 0)}
                      onClick={() => handleOpenSheetArt(['spells_relics'])}
                    >
                      <Sparkles size={13} /> AI Sheet: All Spells &amp; Relics (1 call)
                    </button>
                  </div>
                </div>
                <div className="fb-overview-grid">
                <div className="fb-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <h3 className="fb-card-title" style={{ margin: 0 }}>Custom Faction Spells ({bundle.spells.length}/8)</h3>
                    {bundle.spells.length < 8 && (
                      <button
                        type="button"
                        className="hud-icon-btn fb-accent-btn"
                        onClick={() => {
                          const short = bundle.id.slice(7, 20);
                          const idx = bundle.spells.length + 1;
                          const newSpell = {
                            id: `custom_spell_${short}_spell_${idx}_${Date.now().toString(36).slice(-3)}` as SpellId,
                            name: `New Spell ${idx}`,
                            school: 'fire' as SpellSchool,
                            tier: 2 as SpellTier,
                            context: 'combat' as const,
                            targetType: 'single_enemy' as SpellTargetType,
                            description: 'Deals magic damage to a target enemy stack.',
                            isDamageSpell: true,
                            healAmount: false,
                            vfxColorHex: bundle.meta.accentHex,
                            factionAffinity: bundle.id,
                            scaling: buildSpellScaling('damage', 2),
                          };
                          commitBundle(applyFactionPatch(bundle, { spells: [...bundle.spells, newSpell] }));
                        }}
                      >
                        <Plus size={13} /> Add Spell
                      </button>
                    )}
                  </div>
                  {bundle.spells.map((sp) => {
                    const spellMode: SimpleSpellMode = sp.healAmount
                      ? 'heal'
                      : sp.isDamageSpell
                        ? 'damage'
                        : sp.targetType === 'all_enemies' || sp.targetType === 'single_enemy'
                          ? 'debuff'
                          : 'buff';
                    const isMass = sp.targetType === 'all_enemies' || sp.targetType === 'all_allies';
                    const updateSpell = (patch: Partial<typeof sp>) => {
                      commitBundle(applyFactionPatch(bundle, {
                        spells: bundle.spells.map((x) => (x.id === sp.id ? { ...x, ...patch } : x)),
                      }));
                    };
                    const patchScalingField = (
                      field: 'manaCost' | 'baseValue' | 'powerMultiplier',
                      nextVal: number,
                    ) => {
                      const clampVal = (v: number) =>
                        field === 'manaCost'
                          ? Math.max(1, Math.min(50, Math.round(v)))
                          : field === 'baseValue'
                            ? Math.max(0, Math.min(500, Math.round(v)))
                            : Math.max(0, Math.min(120, Math.round(v * 100) / 100));
                      const delta = nextVal - sp.scaling.none[field];
                      const nextLevel = (base: number) =>
                        clampVal(field === 'manaCost' ? Math.max(1, base + delta) : Math.max(0, base + delta));
                      updateSpell({
                        scaling: {
                          none: { ...sp.scaling.none, [field]: clampVal(nextVal) },
                          basic: { ...sp.scaling.basic, [field]: nextLevel(sp.scaling.basic[field]) },
                          advanced: { ...sp.scaling.advanced, [field]: nextLevel(sp.scaling.advanced[field]) },
                          expert: { ...sp.scaling.expert, [field]: nextLevel(sp.scaling.expert[field]) },
                        },
                      });
                    };
                    const mimicCoreDef = sp.mimicSpellId ? SPELLS[sp.mimicSpellId] : undefined;
                    return (
                      <div key={sp.id} className="fb-entity-card fb-entity-editor">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <ArtPreviewImg asset={bundle.assets.spellIcons[sp.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'spellIcon', id: sp.id, label: sp.name })} alt={sp.name} style={{ width: 46, height: 46, borderRadius: 8 }} />
                          <input
                            className="homm-input"
                            style={{ flex: 1, fontWeight: 700 }}
                            value={sp.name}
                            onChange={(e) => updateSpell({ name: e.target.value })}
                          />
                          <button type="button" className="hud-icon-btn" onClick={() => handleOpenSingleArt({ kind: 'spellIcon', id: sp.id, label: sp.name })} title="Customize spell icon with AI Art Studio">
                            <Sparkles size={13} /> Art
                          </button>
                          <button
                            type="button"
                            className="hud-icon-btn fb-danger-btn"
                            title="Delete spell"
                            onClick={() => commitBundle(applyFactionPatch(bundle, { spells: bundle.spells.filter((x) => x.id !== sp.id) }))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <textarea
                          className="homm-input"
                          rows={2}
                          value={sp.description}
                          onChange={(e) => updateSpell({ description: e.target.value })}
                        />
                        <div className="fb-form-grid">
                          <label className="fb-field fb-field-full">
                            <span>Mimic Core Spell (All 58 Spells)</span>
                            <select
                              className="homm-select"
                              value={sp.mimicSpellId ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val) {
                                  updateSpell({ mimicSpellId: undefined });
                                  return;
                                }
                                const core = SPELLS[val];
                                if (!core) return;
                                updateSpell({
                                  mimicSpellId: core.id as CoreSpellId,
                                  school: core.school,
                                  tier: core.tier,
                                  context: core.context,
                                  targetType: core.targetType,
                                  isDamageSpell: core.isDamageSpell,
                                  healAmount: core.healAmount,
                                  statusEffect: core.statusEffect,
                                  isMindSpell: core.isMindSpell,
                                  affectsUndead: core.affectsUndead,
                                  onlyUndead: core.onlyUndead,
                                  resurrectLiving: core.resurrectLiving,
                                  resurrectUndead: core.resurrectUndead,
                                  chainBounces: core.chainBounces,
                                  ringAoe: core.ringAoe,
                                  scaling: JSON.parse(JSON.stringify(core.scaling)),
                                });
                              }}
                            >
                              <option value="">Custom Basic Spell (No Core Mimic)</option>
                              {SPELL_SCHOOLS.map((sc) => (
                                <optgroup key={sc} label={`${humanizeId(sc)} Magic`}>
                                  {allCoreSpells[sc].map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name} (T{c.tier}{c.context === 'adventure' ? ' • Adventure' : ''})
                                    </option>
                                  ))}
                                </optgroup>
                              ))}
                            </select>
                          </label>
                          {mimicCoreDef && (
                            <div
                              style={{
                                gridColumn: '1 / -1',
                                background: 'rgba(30, 64, 175, 0.25)',
                                border: '1px solid rgba(96, 165, 250, 0.45)',
                                borderRadius: 6,
                                padding: '5px 10px',
                                fontSize: '0.73rem',
                                color: '#bfdbfe',
                              }}
                            >
                              Mimics: <strong>{mimicCoreDef.name}</strong> ({sp.context === 'adventure' ? 'Adventure Map' : 'Combat'} • {humanizeId(sp.targetType)})
                            </div>
                          )}
                          <label className="fb-field">
                            <span>School</span>
                            <select className="homm-select" value={sp.school} onChange={(e) => updateSpell({ school: e.target.value as SpellSchool })}>
                              {SPELL_SCHOOLS.map((sc) => <option key={sc} value={sc}>{humanizeId(sc)}</option>)}
                            </select>
                          </label>
                          <label className="fb-field">
                            <span>Tier</span>
                            <select
                              className="homm-select"
                              value={sp.tier}
                              onChange={(e) => {
                                const tier = Number(e.target.value) as SpellTier;
                                updateSpell({
                                  tier,
                                  scaling: sp.mimicSpellId
                                    ? sp.scaling
                                    : buildSpellScaling(spellMode, tier, { mass: isMass, statusEffect: sp.statusEffect }),
                                });
                              }}
                            >
                              {[1, 2, 3, 4, 5].map((t) => <option key={t} value={t}>Tier {t}</option>)}
                            </select>
                          </label>
                          <label className="fb-field">
                            <span>Type</span>
                            <select
                              className="homm-select"
                              value={spellMode}
                              onChange={(e) => {
                                const m = e.target.value as SimpleSpellMode;
                                const nextTarget: SpellTargetType = m === 'damage' || m === 'debuff' ? (isMass ? 'all_enemies' : 'single_enemy') : (isMass ? 'all_allies' : 'single_ally');
                                const nextStatus: StatusEffectType | undefined = m === 'buff' ? 'haste' : m === 'debuff' ? 'weakness' : undefined;
                                updateSpell({
                                  mimicSpellId: undefined,
                                  isDamageSpell: m === 'damage',
                                  healAmount: m === 'heal',
                                  targetType: nextTarget,
                                  statusEffect: nextStatus,
                                  scaling: buildSpellScaling(m, sp.tier, { mass: isMass, statusEffect: nextStatus }),
                                });
                              }}
                            >
                              <option value="damage">Damage</option>
                              <option value="heal">Heal</option>
                              <option value="buff">Buff</option>
                              <option value="debuff">Debuff</option>
                            </select>
                          </label>
                          <label className="fb-field">
                            <span>Target</span>
                            <select
                              className="homm-select"
                              value={sp.targetType}
                              onChange={(e) => {
                                const targetType = e.target.value as SpellTargetType;
                                const massFlag = targetType === 'all_enemies' || targetType === 'all_allies';
                                updateSpell({
                                  targetType,
                                  scaling: sp.mimicSpellId
                                    ? {
                                        none: { ...sp.scaling.none, massTarget: massFlag },
                                        basic: { ...sp.scaling.basic, massTarget: massFlag },
                                        advanced: { ...sp.scaling.advanced, massTarget: massFlag },
                                        expert: { ...sp.scaling.expert, massTarget: massFlag },
                                      }
                                    : buildSpellScaling(spellMode, sp.tier, {
                                        baseMana: sp.scaling.none.manaCost,
                                        baseValue: sp.scaling.none.baseValue,
                                        powerMultiplier: sp.scaling.none.powerMultiplier,
                                        mass: massFlag,
                                        statusEffect: sp.statusEffect,
                                      }),
                                });
                              }}
                            >
                              {SPELL_TARGET_OPTIONS.map((t) => <option key={t} value={t}>{humanizeId(t)}</option>)}
                            </select>
                          </label>
                          {(spellMode === 'buff' || spellMode === 'debuff') && (
                            <label className="fb-field">
                              <span>Status Effect</span>
                              <select
                                className="homm-select"
                                value={sp.statusEffect ?? (spellMode === 'buff' ? 'haste' : 'weakness')}
                                onChange={(e) => {
                                  const statusEffect = e.target.value as StatusEffectType;
                                  updateSpell({
                                    statusEffect,
                                    scaling: sp.mimicSpellId
                                      ? sp.scaling
                                      : buildSpellScaling(spellMode, sp.tier, {
                                          baseMana: sp.scaling.none.manaCost,
                                          baseValue: sp.scaling.none.baseValue,
                                          powerMultiplier: sp.scaling.none.powerMultiplier,
                                          mass: isMass,
                                          statusEffect,
                                        }),
                                  });
                                }}
                              >
                                {SPELL_STATUS_OPTIONS.map((st) => <option key={st} value={st}>{humanizeId(st)}</option>)}
                              </select>
                            </label>
                          )}
                          <label className="fb-field">
                            <span>Mana</span>
                            <input
                              className="homm-input"
                              type="number"
                              min={1}
                              max={50}
                              value={sp.scaling.none.manaCost}
                              onChange={(e) =>
                                patchScalingField('manaCost', Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                              }
                            />
                          </label>
                          <label className="fb-field">
                            <span>Base Power</span>
                            <input
                              className="homm-input"
                              type="number"
                              min={0}
                              max={500}
                              value={sp.scaling.none.baseValue}
                              onChange={(e) =>
                                patchScalingField('baseValue', Math.max(0, Math.min(500, Number(e.target.value) || 0)))
                              }
                            />
                          </label>
                          <label className="fb-field">
                            <span>Power Mult</span>
                            <input
                              className="homm-input"
                              type="number"
                              min={0}
                              max={120}
                              value={sp.scaling.none.powerMultiplier}
                              onChange={(e) =>
                                patchScalingField('powerMultiplier', Math.max(0, Math.min(120, Number(e.target.value) || 0)))
                              }
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                  {bundle.spells.length === 0 && (
                    <div className="fb-muted" style={{ padding: '10px 0' }}>No custom spells yet. Click &ldquo;Add Spell&rdquo; above!</div>
                  )}
                </div>

                <div className="fb-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <h3 className="fb-card-title" style={{ margin: 0 }}>Custom Faction Relics ({bundle.artifacts.length}/6)</h3>
                    {bundle.artifacts.length < 6 && (
                      <button
                        type="button"
                        className="hud-icon-btn fb-accent-btn"
                        onClick={() => {
                          const short = bundle.id.slice(7, 20);
                          const idx = bundle.artifacts.length + 1;
                          const newArt = {
                            id: `custom_${short}_art_relic_${idx}_${Date.now().toString(36).slice(-3)}`,
                            name: `New Relic ${idx}`,
                            slotType: 'misc' as ArtifactSlotType,
                            rarity: 'major' as ArtifactRarity,
                            cost: 6000,
                            description: 'Grants +2 Attack.',
                            effects: [{ kind: 'primary_stat' as const, stat: 'attack' as keyof PrimaryStats, value: 2 }],
                          };
                          commitBundle(applyFactionPatch(bundle, { artifacts: [...bundle.artifacts, newArt] }));
                        }}
                      >
                        <Plus size={13} /> Add Relic
                      </button>
                    )}
                  </div>
                  {bundle.artifacts.map((art) => {
                    const fx = art.effects[0] ?? { kind: 'primary_stat' as const, stat: 'attack' as keyof PrimaryStats, value: 2 };
                    const updateArt = (patch: Partial<typeof art>) => {
                      commitBundle(applyFactionPatch(bundle, {
                        artifacts: bundle.artifacts.map((x) => (x.id === art.id ? { ...x, ...patch } : x)),
                      }));
                    };
                    return (
                      <div key={art.id} className="fb-entity-card fb-entity-editor">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <ArtPreviewImg asset={bundle.assets.artifactIcons[art.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'artifactIcon', id: art.id, label: art.name })} alt={art.name} style={{ width: 46, height: 46, borderRadius: 8 }} />
                          <input
                            className="homm-input"
                            style={{ flex: 1, fontWeight: 700 }}
                            value={art.name}
                            onChange={(e) => updateArt({ name: e.target.value })}
                          />
                          <button type="button" className="hud-icon-btn" onClick={() => handleOpenSingleArt({ kind: 'artifactIcon', id: art.id, label: art.name })} title="Customize relic icon with AI Art Studio">
                            <Sparkles size={13} /> Art
                          </button>
                          <button
                            type="button"
                            className="hud-icon-btn fb-danger-btn"
                            title="Delete relic"
                            onClick={() => commitBundle(applyFactionPatch(bundle, { artifacts: bundle.artifacts.filter((x) => x.id !== art.id) }))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <input
                          className="homm-input"
                          value={art.description}
                          onChange={(e) => updateArt({ description: e.target.value })}
                        />
                        <div className="fb-form-grid">
                          <label className="fb-field">
                            <span>Slot</span>
                            <select className="homm-select" value={art.slotType} onChange={(e) => updateArt({ slotType: e.target.value as ArtifactSlotType })}>
                              {ARTIFACT_SLOTS.map((sl) => <option key={sl} value={sl}>{humanizeId(sl)}</option>)}
                            </select>
                          </label>
                          <label className="fb-field">
                            <span>Rarity</span>
                            <select className="homm-select" value={art.rarity} onChange={(e) => updateArt({ rarity: e.target.value as ArtifactRarity })}>
                              {ARTIFACT_RARITIES.map((r) => <option key={r} value={r}>{humanizeId(r)}</option>)}
                            </select>
                          </label>
                          <label className="fb-field">
                            <span>Gold Cost</span>
                            <input className="homm-input" type="number" min={500} max={30000} step={500} value={art.cost} onChange={(e) => updateArt({ cost: Number(e.target.value) || 3000 })} />
                          </label>
                          <label className="fb-field">
                            <span>Effect</span>
                            <select
                              className="homm-select"
                              value={fx.kind}
                              onChange={(e) => {
                                const kind = e.target.value as ArtifactEffect['kind'];
                                updateArt({
                                  effects: [{ kind, stat: kind === 'primary_stat' ? (fx.stat ?? 'attack') : undefined, value: fx.value || 1 }],
                                });
                              }}
                            >
                              {ARTIFACT_EFFECT_KINDS.map((ef) => <option key={ef.kind} value={ef.kind}>{ef.label}</option>)}
                            </select>
                          </label>
                          {fx.kind === 'primary_stat' && (
                            <label className="fb-field">
                              <span>Stat</span>
                              <select
                                className="homm-select"
                                value={fx.stat ?? 'attack'}
                                onChange={(e) => updateArt({ effects: [{ ...fx, stat: e.target.value as keyof PrimaryStats }] })}
                              >
                                {PRIMARY_STATS_KEYS.map((sk) => <option key={sk} value={sk}>{humanizeId(sk)}</option>)}
                              </select>
                            </label>
                          )}
                          <label className="fb-field">
                            <span>Bonus Value</span>
                            <input
                              className="homm-input"
                              type="number"
                              min={1}
                              max={500}
                              value={fx.value}
                              onChange={(e) => updateArt({ effects: [{ ...fx, value: Math.max(1, Number(e.target.value) || 1) }] })}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                  {bundle.artifacts.length === 0 && (
                    <div className="fb-muted" style={{ padding: '10px 0' }}>No custom relics yet. Click &ldquo;Add Relic&rdquo; above!</div>
                  )}
                </div>
              </div>
              </div>
            )}

            {/* TOWN & BUILDINGS TAB */}
            {activeTab === 'town' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="fb-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h3 className="fb-card-title" style={{ margin: 0 }}>Town Buildings Art Studio</h3>
                    <div className="fb-muted" style={{ fontSize: '0.75rem', marginTop: 2 }}>
                      Generate cohesive architectural icons for all dwellings and special buildings together — or customize individual buildings below.
                    </div>
                  </div>
                  <div className="fb-inline-actions">
                    <button
                      type="button"
                      className="hud-icon-btn fb-accent-btn"
                      disabled={busy}
                      onClick={() => handleOpenSheetArt(['buildings_t1_t4', 'buildings_t5_special'])}
                    >
                      <Sparkles size={13} /> AI Sheet: All Town Buildings (2 calls)
                    </button>
                    <button
                      type="button"
                      className="hud-icon-btn"
                      disabled={busy}
                      onClick={() => handleOpenSheetArt(['buildings_t1_t4'])}
                    >
                      <Sparkles size={13} /> Dwellings T1–T4 (1 call)
                    </button>
                    <button
                      type="button"
                      className="hud-icon-btn"
                      disabled={busy}
                      onClick={() => handleOpenSheetArt(['buildings_t5_special'])}
                    >
                      <Sparkles size={13} /> T5–T7 &amp; Specials (1 call)
                    </button>
                  </div>
                </div>
                <div className="fb-overview-grid">
                <div className="fb-card">
                  <h3 className="fb-card-title">Dwellings (Tiers 1–7)</h3>
                  {bundle.buildings.filter((b) => b.category === 'dwelling').map((b) => {
                    const updateBldg = (patch: Partial<typeof b>) => {
                      commitBundle(applyFactionPatch(bundle, {
                        buildings: bundle.buildings.map((x) => (x.id === b.id ? { ...x, ...patch } : x)),
                      }));
                    };
                    return (
                      <div key={b.id} className="fb-entity-card" style={{ padding: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <ArtPreviewImg asset={bundle.assets.buildingIcons[b.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'buildingIcon', id: b.id, label: b.name })} alt={b.name} style={{ width: 38, height: 38, borderRadius: 6 }} />
                          <input className="homm-input" style={{ flex: 1, fontWeight: 700 }} value={b.name} onChange={(e) => updateBldg({ name: e.target.value })} />
                          <button type="button" className="hud-icon-btn" onClick={() => handleOpenSingleArt({ kind: 'buildingIcon', id: b.id, label: b.name })} title="Customize building icon with AI Art Studio">
                            <Sparkles size={12} /> Art
                          </button>
                        </div>
                        <input className="homm-input" value={b.description} onChange={(e) => updateBldg({ description: e.target.value })} />
                      </div>
                    );
                  })}
                </div>
                <div className="fb-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <h3 className="fb-card-title" style={{ margin: 0 }}>Special Buildings &amp; Grail</h3>
                    {bundle.buildings.filter((b) => b.category === 'special').length < 4 && (
                      <button
                        type="button"
                        className="hud-icon-btn fb-accent-btn"
                        onClick={() => {
                          const short = bundle.id.slice(7, 20);
                          const idx = bundle.buildings.filter((b) => b.category === 'special').length + 1;
                          const newBldg = {
                            id: `custom_bldg_${short}_special_${idx}_${Date.now().toString(36).slice(-3)}` as BuildingId,
                            name: `${bundle.meta.name.split(/\s+/)[0] || 'Realm'} Hall ${idx}`,
                            faction: bundle.id,
                            category: 'special' as const,
                            description: 'Visiting heroes permanently gain +1 Knowledge once.',
                            cost: { gold: 2500, wood: 5, ore: 5 },
                            prerequisites: ['fort' as BuildingId],
                            specialEffect: { kind: 'visit_stat_bonus' as const, stat: 'knowledge' as keyof PrimaryStats, amount: 1 },
                          };
                          commitBundle(applyFactionPatch(bundle, { buildings: [...bundle.buildings, newBldg] }));
                        }}
                      >
                        <Plus size={13} /> Add Special
                      </button>
                    )}
                  </div>
                  <div className="fb-entity-card">
                    <ArtPreviewImg asset={bundle.assets.crest} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'crest' })} alt="Grail" style={{ width: 44, height: 44, borderRadius: 6 }} />
                    <div>
                      <strong>★ {bundle.meta.grailBuildingName} (Grail)</strong>
                      <div className="fb-muted" style={{ fontSize: '0.75rem' }}>{bundle.meta.grailBonusDescription}</div>
                    </div>
                  </div>
                  {bundle.buildings.filter((b) => b.category === 'special').map((b) => {
                    const updateSpecial = (patch: Partial<typeof b>) => {
                      commitBundle(applyFactionPatch(bundle, {
                        buildings: bundle.buildings.map((x) => (x.id === b.id ? { ...x, ...patch } : x)),
                      }));
                    };
                    return (
                      <div key={b.id} className="fb-entity-card fb-entity-editor">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <ArtPreviewImg asset={bundle.assets.buildingIcons[b.id]} fallbackUrl={getTemplateFallbackUrl(bundle, { kind: 'buildingIcon', id: b.id, label: b.name })} alt={b.name} style={{ width: 40, height: 40, borderRadius: 6 }} />
                          <input className="homm-input" style={{ flex: 1, fontWeight: 700 }} value={b.name} onChange={(e) => updateSpecial({ name: e.target.value })} />
                          <button type="button" className="hud-icon-btn" onClick={() => handleOpenSingleArt({ kind: 'buildingIcon', id: b.id, label: b.name })} title="Customize building icon with AI Art Studio">
                            <Sparkles size={12} /> Art
                          </button>
                          <button
                            type="button"
                            className="hud-icon-btn fb-danger-btn"
                            title="Delete special building"
                            onClick={() => commitBundle(applyFactionPatch(bundle, { buildings: bundle.buildings.filter((x) => x.id !== b.id) }))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <input className="homm-input" value={b.description} onChange={(e) => updateSpecial({ description: e.target.value })} />
                        <div className="fb-form-grid">
                          <label className="fb-field">
                            <span>Gold Cost</span>
                            <input
                              className="homm-input"
                              type="number"
                              min={500}
                              max={20000}
                              step={500}
                              value={b.cost.gold ?? 2500}
                              onChange={(e) => updateSpecial({ cost: { ...b.cost, gold: Math.max(500, Number(e.target.value) || 2500) } })}
                            />
                          </label>
                          <label className="fb-field">
                            <span>Effect</span>
                            <select
                              className="homm-select"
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
                                updateSpecial({ specialEffect: fx });
                              }}
                            >
                              <option value="visit_stat_bonus">Visit: +1 Stat</option>
                              <option value="mage_guild_extra_spell">Mage Guild +1 Spell</option>
                              <option value="daily_gold_interest_pct">Weekly +10% Gold Interest</option>
                              <option value="allied_morale_aura">Defender +2 Morale Aura</option>
                              <option value="scouting_radius_bonus">Town +3 Vision Radius</option>
                            </select>
                          </label>
                          {b.specialEffect?.kind === 'visit_stat_bonus' && (
                            <label className="fb-field">
                              <span>Stat Bonus</span>
                              <select
                                className="homm-select"
                                value={b.specialEffect.stat}
                                onChange={(e) => updateSpecial({
                                  specialEffect: { kind: 'visit_stat_bonus', stat: e.target.value as keyof PrimaryStats, amount: 1 },
                                })}
                              >
                                {PRIMARY_STATS_KEYS.map((sk) => <option key={sk} value={sk}>{humanizeId(sk)}</option>)}
                              </select>
                            </label>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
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
                        <button type="button" className="hud-icon-btn" onClick={() => handleOpenSingleArt(row.target)} title="Customize asset with AI Art Studio">
                          <Sparkles size={12} /> Art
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

      {/* Unified AI Art Studio Modal */}
      {artStudio && (() => {
        const singlePreview = artStudio.mode === 'single' ? getDefaultArtPrompt(bundle, artStudio.target) : null;
        const sheetSpec = artStudio.mode === 'sheet' ? getArtSheetPreviewSpec(bundle, artStudio.kinds) : null;
        const bulkSummaries = artStudio.mode === 'bulk' ? getBulkArtGroupSummaries(bundle) : null;
        const bulkPlan = artStudio.mode === 'bulk'
          ? buildBulkArtGenerationPlan(bundle, bulkSelectedGroups, { skipExisting: bulkSkipExisting })
          : null;
        const studioTitle = singlePreview
          ? singlePreview.title
          : sheetSpec
            ? sheetSpec.title
            : 'Generate All Faction Art (Bulk Approval)';
        const scopeLabel = singlePreview
          ? singlePreview.scopeLabel
          : sheetSpec
            ? sheetSpec.scopeLabel
            : `Updates ${bulkPlan!.totalAssets} Asset${bulkPlan!.totalAssets === 1 ? '' : 's'} · ${bulkPlan!.totalCalls} API Call${bulkPlan!.totalCalls === 1 ? '' : 's'}`;
        const defaultPrompt = singlePreview ? singlePreview.defaultPrompt : sheetSpec ? sheetSpec.defaultPrompt : '';
        const currentAsset = artStudio.mode === 'single' ? getAssetForTarget(bundle, artStudio.target) : undefined;
        const geminiReady = aiReady && tokenConfig.provider === 'gemini';

        return (
          <div className="fb-art-modal-backdrop" onClick={() => { if (!busy) setArtStudio(null); }} role="dialog" aria-modal="true" aria-label={`AI Art Studio — ${studioTitle}`}>
            <div className="fb-art-modal hud-glass-strong" onClick={(e) => e.stopPropagation()}>
              <div className="fb-popover-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                  <strong className="font-display">AI Art Studio — {studioTitle}</strong>
                  <span className="fb-badge">{scopeLabel}</span>
                </div>
                <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => setArtStudio(null)} aria-label="Close AI Art Studio">
                  <X size={15} />
                </button>
              </div>

              <div className="fb-art-editor-grid">
                {artStudio.mode === 'single' ? (
                  <div className="fb-art-preview-box">
                    <ArtPreviewImg
                      asset={currentAsset}
                      fallbackUrl={getTemplateFallbackUrl(bundle, artStudio.target)}
                      alt={studioTitle}
                    />
                    <div className="fb-muted">
                      {currentAsset ? `Custom ${currentAsset.format.toUpperCase()} art` : `${humanizeId(bundle.visualTemplate)} HD template fallback`}
                    </div>
                    <button
                      type="button"
                      className="hud-icon-btn"
                      disabled={busy}
                      onClick={() => handleClearArtToTemplate(artStudio.target)}
                    >
                      <RefreshCw size={13} /> Reset to Template HD
                    </button>
                  </div>
                ) : artStudio.mode === 'bulk' ? (
                  <div className="fb-art-scope-panel">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: '0.78rem', color: '#f7dc84' }}>
                        Asset Groups ({bulkSelectedGroups.length}/{bulkSummaries!.length})
                      </strong>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="fb-link-btn"
                          disabled={busy}
                          onClick={() => setBulkSelectedGroups(ALL_BULK_ART_GROUP_IDS)}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          className="fb-link-btn"
                          disabled={busy}
                          onClick={() => setBulkSelectedGroups([])}
                        >
                          None
                        </button>
                      </div>
                    </div>
                    <label className="fb-bulk-skip-toggle">
                      <input
                        type="checkbox"
                        checked={bulkSkipExisting}
                        disabled={busy}
                        onChange={(e) => setBulkSkipExisting(e.target.checked)}
                      />
                      <span>Skip assets that already have custom AI art</span>
                    </label>
                    <div className="fb-bulk-checklist">
                      {bulkSummaries!.map((grp) => {
                        const checked = bulkSelectedGroups.includes(grp.id);
                        return (
                          <label key={grp.id} className="fb-bulk-row">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={busy}
                              onChange={() => {
                                setBulkSelectedGroups((prev) =>
                                  prev.includes(grp.id)
                                    ? prev.filter((id) => id !== grp.id)
                                    : [...prev, grp.id],
                                );
                              }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600 }}>{grp.label}</div>
                              <div className="fb-bulk-row-meta">
                                <span>{grp.existingCustomCount}/{grp.totalAssets} custom</span>
                                <span>{grp.callCount} {grp.callCount === 1 ? 'call' : 'calls'}</span>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="fb-art-scope-panel">
                    <strong style={{ fontSize: '0.78rem', color: '#f7dc84' }}>
                      Affected Assets ({sheetSpec!.affectedItems.length})
                    </strong>
                    <div className="fb-art-scope-grid">
                      {sheetSpec!.affectedItems.map((item, idx) => (
                        <div key={`${item.target.kind}-${'id' in item.target ? item.target.id : idx}`} className="fb-art-scope-item">
                          <ArtPreviewImg
                            asset={getAssetForTarget(bundle, item.target)}
                            fallbackUrl={getTemplateFallbackUrl(bundle, item.target)}
                            alt={item.label}
                          />
                          <span>{item.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
                  <label className="fb-field">
                    <span>Shared Faction Art Direction (kept cohesive across all assets)</span>
                    <textarea
                      className="homm-input fb-art-studio-prompt"
                      rows={artStudio.mode === 'bulk' ? 3 : 2}
                      value={artDirectionDraft}
                      disabled={busy}
                      onChange={(e) => setArtDirectionDraft(e.target.value)}
                      placeholder={buildFactionCohesionBrief(bundle)}
                    />
                    <span className="fb-muted">
                      {artStudio.mode === 'bulk'
                        ? 'Faction Crest & Town Panorama run first so all creatures, heroes, icons, and buildings reuse them as visual anchors.'
                        : 'Existing custom assets (e.g. sprite/crest) are automatically sent as visual anchors so generated art matches your faction theme.'}
                    </span>
                  </label>

                  {artStudio.mode === 'bulk' ? (
                    <label className="fb-field">
                      <span>Optional Extra Instructions for All Selected Assets</span>
                      <textarea
                        className="homm-input fb-art-studio-prompt"
                        rows={3}
                        disabled={busy}
                        value={artPromptDraft}
                        onChange={(e) => setArtPromptDraft(e.target.value)}
                        placeholder="e.g. bright stadium dusk lighting, bold emerald & gold heraldic trim, crisp dark-fantasy oil-paint finish"
                      />
                    </label>
                  ) : (
                    <label className="fb-field">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span>Prompt for {studioTitle}</span>
                        <button
                          type="button"
                          className="hud-icon-btn"
                          onClick={() => setArtPromptDraft(defaultPrompt)}
                        >
                          <RefreshCw size={12} /> Reset Default Prompt
                        </button>
                      </div>
                      <textarea
                        className="homm-input fb-art-studio-prompt"
                        rows={artStudio.mode === 'sheet' ? 6 : 4}
                        value={artPromptDraft}
                        onChange={(e) => setArtPromptDraft(e.target.value)}
                      />
                    </label>
                  )}

                  {artStudio.mode === 'bulk' && bulkProgress && (
                    <div className="fb-bulk-progress" role="status">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <span>Step {bulkProgress.current}/{bulkProgress.total}: {bulkProgress.label}</span>
                        <span>{Math.round((bulkProgress.current / bulkProgress.total) * 100)}%</span>
                      </div>
                      <div className="fb-bulk-progress-bar">
                        <div style={{ width: `${Math.round((bulkProgress.current / bulkProgress.total) * 100)}%` }} />
                      </div>
                    </div>
                  )}

                  {artStudioFeedback && (
                    <div className={`fb-art-feedback ${artStudioFeedback.startsWith('Error:') ? 'is-error' : 'is-success'}`}>
                      {artStudioFeedback}
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                    {artStudio.mode === 'bulk' && busy ? (
                      <button
                        type="button"
                        className="homm-btn fb-danger-btn"
                        onClick={() => {
                          bulkCancelRef.current = true;
                          pushToast('Stopping after current API call finishes…');
                        }}
                      >
                        Stop After Current Step
                      </button>
                    ) : (
                      <button type="button" className="homm-btn" disabled={busy} onClick={() => setArtStudio(null)}>
                        Close
                      </button>
                    )}
                    <button
                      type="button"
                      className="homm-btn fb-accent-btn"
                      disabled={busy || (geminiReady && artStudio.mode === 'bulk' && bulkPlan!.totalCalls === 0)}
                      onClick={() => void handleRunArtStudio()}
                    >
                      {!geminiReady ? (
                        <>
                          <Sparkles size={14} /> Connect Gemini API Key
                        </>
                      ) : busy ? (
                        artStudio.mode === 'bulk' && bulkProgress
                          ? `Generating (${bulkProgress.current}/${bulkProgress.total})…`
                          : 'Generating HD Art…'
                      ) : artStudio.mode === 'single' ? (
                        <>
                          <Sparkles size={14} /> Generate HD Art (1 Call)
                        </>
                      ) : artStudio.mode === 'bulk' ? (
                        <>
                          <Sparkles size={14} /> Approve &amp; Generate ({bulkPlan!.totalAssets} Assets · {bulkPlan!.totalCalls} {bulkPlan!.totalCalls === 1 ? 'Call' : 'Calls'})
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} /> Generate All {sheetSpec!.affectedItems.length} Assets ({sheetSpec!.apiCalls} {sheetSpec!.apiCalls === 1 ? 'Call' : 'Calls'})
                        </>
                      )}
                    </button>
                  </div>

                  {artStudio.mode === 'single' && (
                    <>
                      <button
                        type="button"
                        className="hud-icon-btn fb-advanced-toggle"
                        onClick={() => setArtAdvancedSvgOpen((v) => !v)}
                      >
                        <Code size={13} /> {artAdvancedSvgOpen ? 'Hide' : 'Show'} Advanced: Raw SVG Code
                      </button>
                      {artAdvancedSvgOpen && (
                        <div className="fb-advanced-svg">
                          <textarea
                            className="homm-input fb-json-view"
                            style={{ minHeight: 160, height: 180 }}
                            value={artEditorSvg}
                            onChange={(e) => setArtEditorSvg(e.target.value)}
                            placeholder="Optional raw <svg>...</svg> markup"
                          />
                          {artEditorError && <div style={{ color: '#f87171', fontSize: '0.76rem' }}>{artEditorError}</div>}
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                            <button type="button" className="hud-icon-btn" disabled={busy} onClick={() => void handleRegenArtWithAi(artStudio.target)}>
                              <Wand2 size={13} /> AI Rewrite SVG
                            </button>
                            <button type="button" className="homm-btn fb-accent-btn" onClick={handleSaveArtSvg}>
                              Apply Sanitized SVG
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Guided Create New Faction Quick-Start Wizard */}
      {createWizardOpen && (
        <div
          className="fb-wizard-backdrop"
          onClick={handleCloseWizard}
          role="dialog"
          aria-modal="true"
          aria-labelledby="fb-wizard-title"
        >
          <div className="fb-wizard-card" onClick={(e) => e.stopPropagation()}>
            <div className="fb-popover-head">
              <strong id="fb-wizard-title" className="font-display" style={{ fontSize: '1.05rem' }}>
                Forge a New Playable Faction
              </strong>
              <button
                type="button"
                className="hud-icon-btn"
                onClick={handleCloseWizard}
                aria-label="Close Create Faction wizard"
              >
                <X size={15} />
              </button>
            </div>
            <p className="fb-muted" style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.45 }}>
              Works <strong style={{ color: '#86efac' }}>instantly in Local Mode</strong> with zero setup — name your monsters, heroes, spells, alignment, and homeland to generate a real playable faction immediately. Connect an optional Gemini API key anytime for deeper AI writing &amp; HD painted art.
            </p>

            <div className="fb-wizard-grid">
              <label className="fb-field">
                <span>Faction Name (Optional)</span>
                <input
                  className="homm-input"
                  placeholder="e.g. Sportagen, Frostfang Clan..."
                  value={wizardName}
                  onChange={(e) => setWizardName(e.target.value)}
                />
              </label>
              <label className="fb-field">
                <span>Alignment</span>
                <select
                  className="homm-select"
                  value={wizardAlignment}
                  onChange={(e) => setWizardAlignment(e.target.value as 'auto' | 'Good' | 'Evil')}
                >
                  <option value="auto">Auto-detect from description</option>
                  <option value="Good">Good</option>
                  <option value="Evil">Evil</option>
                </select>
              </label>
              <label className="fb-field">
                <span>Homeland Terrain</span>
                <select
                  className="homm-select"
                  value={wizardTerrain}
                  onChange={(e) => setWizardTerrain(e.target.value as 'auto' | TerrainType)}
                >
                  <option value="auto">Auto-detect from description</option>
                  <option value="grass">Woodlands (Grass)</option>
                  <option value="snow">Snow / Tundra</option>
                  <option value="sand">Desert (Sand)</option>
                  <option value="swamp">Swamp / Marsh</option>
                  <option value="lava">Volcanic (Lava)</option>
                  <option value="subterranean">Underground</option>
                  <option value="rough">Rough Crags</option>
                </select>
              </label>
            </div>

            <label className="fb-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span>Describe Your Faction</span>
                <button
                  type="button"
                  className="fb-link-btn"
                  onClick={() => {
                    setWizardName('Emberclaw');
                    setWizardAlignment('Evil');
                    setWizardTerrain('lava');
                    setWizardDesc(
                      'Monsters include ash imps, magma hounds, cinder archers, obsidian knights, lava golems, and the final tier monster is the Volcanic Dragon. Two heroes. Ignis and Vexara. Spells include Meteor Rain that inflicts damage upon all enemies. Another spell is Molten Shield that protects allied units.',
                    );
                  }}
                >
                  Fill Example
                </button>
              </div>
              <textarea
                className="homm-input fb-wizard-textarea"
                rows={5}
                placeholder="Describe your theme, monsters (e.g. 'Monsters include goblins, wolf riders, and the final tier monster is the Hydra'), heroes ('Two heroes. Aria and Kael'), and spells ('Spells include Firestorm that damages all enemies. Another spell is Heal that heals allies.')."
                value={wizardDesc}
                onChange={(e) => setWizardDesc(e.target.value)}
              />
            </label>

            <div className="fb-wizard-actions">
              <button
                type="button"
                className="homm-btn fb-accent-btn"
                disabled={busy}
                onClick={() => void handleWizardForge()}
                style={{ padding: '9px 16px', fontSize: '0.88rem' }}
              >
                <Wand2 size={15} />
                <span>{busy ? 'Forging...' : 'Forge My Faction'}</span>
              </button>
              <button
                type="button"
                className="homm-btn"
                disabled={busy}
                onClick={handleStartBlank}
              >
                <Plus size={14} />
                <span>Start Blank &amp; Edit Manually</span>
              </button>
              <button
                type="button"
                className="homm-btn"
                onClick={handleCloseWizard}
              >
                <span>Continue Editing Current</span>
              </button>
            </div>

            <div className="fb-blueprints" style={{ marginTop: 4 }}>
              <span className="fb-muted" style={{ fontSize: '0.68rem', textTransform: 'uppercase' }}>
                Or Remix a Starter Blueprint:
              </span>
              <div className="fb-chip-row">
                {starters.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    className="fb-chip"
                    onClick={() => {
                      commitBundle(JSON.parse(JSON.stringify(bp)) as CustomFactionBundle);
                      setCreateWizardOpen(false);
                      setActiveTab('overview');
                      setMobilePane('showcase');
                      pushToast(`Loaded "${bp.meta.name}" blueprint.`);
                    }}
                  >
                    {bp.meta.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
