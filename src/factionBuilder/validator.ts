// =============================================================================
// Custom Faction Builder — Validation, Patching & Balance Analysis
// =============================================================================
// 100% Node-safe (no DOM, React, or PixiJS imports).

import {
  CORE_FACTIONS,
  CUSTOM_FACTION_BUNDLE_KIND,
  CUSTOM_FACTION_BUNDLE_VERSION,
  RESOURCE_TYPES,
  SPELL_SCHOOLS,
  isCoreFaction,
  type ArtifactDefinition,
  type ArtifactEffect,
  type ArtifactRarity,
  type ArtifactSlotType,
  type BuildingDefinition,
  type BuildingId,
  type CoreFactionId,
  type CoreSpellId,
  type CreatureAbilityId,
  type CreatureDefinition,
  type CreatureId,
  type CreatureTier,
  type CustomBuildingSpecialEffect,
  type CustomFactionBundle,
  type CustomFactionId,
  type CustomGrailBonusKind,
  type FactionMeta,
  type HeroClassId,
  type HeroTemplate,
  type PartialResourceBundle,
  type PrimaryStats,
  type ResourceType,
  type SecondarySkillId,
  type SkillLevel,
  type SkillMastery,
  type SpellContext,
  type SpellDefinition,
  type SpellId,
  type SpellSchool,
  type SpellTargetType,
  type SpellTier,
  type StatusEffectType,
  type TerrainType,
} from '../core';
import { CREATURE_LIST } from '../data/creatures';
import { SPELLS } from '../data/spells';
import { ensureCompleteFactionAssets } from './proceduralArt';
import type {
  FactionBalanceRating,
  FactionBalanceReport,
  FactionPatch,
  TierBalanceComparison,
  ValidationResult,
} from './types';

// -----------------------------------------------------------------------------
// Canonical Enum Allowlists
// -----------------------------------------------------------------------------

export const VALID_CREATURE_ABILITIES = new Set<CreatureAbilityId>([
  'undead', 'flying', 'shooter', 'no_melee_penalty', 'no_obstacle_penalty',
  'no_retaliation', 'extra_retaliation', 'unlimited_retaliation', 'double_strike',
  'double_shot', 'jousting', 'immune_to_jousting', 'archangel_resurrect',
  'morale_aura', 'negative_morale_aura', 'hates_devils', 'disease',
  'regenerate_top', 'mana_drain', 'life_drain', 'death_cloud', 'curse',
  'death_blow', 'aging', 'fear', 'dragon_breath', 'magic_immunity',
  'spell_immunity_1_3', 'spell_immunity_1_4', 'mind_immunity',
]);

export const VALID_HERO_CLASSES = new Set<HeroClassId>([
  'knight', 'cleric', 'death_knight', 'necromancer', 'ranger',
  'druid', 'alchemist', 'wizard', 'demoniac', 'heretic',
]);

export const VALID_SECONDARY_SKILLS = new Set<SecondarySkillId>([
  'air_magic', 'archery', 'armorer', 'artillery', 'ballistics', 'diplomacy',
  'eagle_eye', 'earth_magic', 'estates', 'fire_magic', 'first_aid',
  'intelligence', 'leadership', 'learning', 'logistics', 'luck', 'mysticism',
  'navigation', 'necromancy', 'offense', 'pathfinding', 'resistance', 'scholar',
  'scouting', 'sorcery', 'tactics', 'water_magic', 'wisdom',
]);

export const VALID_TERRAINS = new Set<TerrainType>([
  'grass', 'dirt', 'sand', 'snow', 'swamp', 'rough', 'lava', 'subterranean',
]);

export const VALID_GRAIL_BONUSES = new Set<CustomGrailBonusKind>([
  'morale', 'luck', 'spell_power', 'attack', 'necromancy', 'defense', 'speed',
]);

export const VALID_STATUS_EFFECTS = new Set<StatusEffectType>([
  'haste', 'slow', 'bless', 'curse', 'shield', 'air_shield', 'stone_skin',
  'bloodlust', 'precision', 'prayer', 'mirth', 'fortune', 'misfortune',
  'sorrow', 'weakness', 'blind', 'berserk', 'frenzy', 'counterstrike',
  'anti_magic', 'forgetfulness', 'fire_shield', 'disrupting_ray', 'slayer',
  'aging', 'disease',
]);

export const VALID_SPELL_TARGETS = new Set<SpellTargetType>([
  'single_enemy', 'single_ally', 'all_enemies', 'all_allies', 'all_units',
  'hex_area_1', 'hex_area_2', 'empty_hex', 'dead_ally', 'obstacle', 'self',
  'map_tile', 'town',
]);

export const VALID_ARTIFACT_SLOTS = new Set<ArtifactSlotType>([
  'helm', 'cape', 'neck', 'weapon', 'shield', 'torso', 'ring', 'feet', 'misc',
]);

export const VALID_ARTIFACT_RARITIES = new Set<ArtifactRarity>([
  'treasure', 'minor', 'major', 'relic',
]);

const DEFAULT_TIER_STATS: Array<{
  atk: number; def: number; minD: number; maxD: number; hp: number; spd: number;
  growth: number; gold: number; rareRes?: ResourceType; rareAmt?: number; aiVal: number;
}> = [
  { atk: 4, def: 4, minD: 1, maxD: 3, hp: 9, spd: 5, growth: 14, gold: 60, aiVal: 80 },
  { atk: 6, def: 5, minD: 2, maxD: 4, hp: 14, spd: 5, growth: 9, gold: 120, aiVal: 145 },
  { atk: 8, def: 8, minD: 3, maxD: 6, hp: 25, spd: 6, growth: 7, gold: 210, aiVal: 320 },
  { atk: 10, def: 10, minD: 6, maxD: 9, hp: 38, spd: 6, growth: 4, gold: 380, aiVal: 560 },
  { atk: 13, def: 12, minD: 10, maxD: 14, hp: 55, spd: 7, growth: 3, gold: 580, aiVal: 900 },
  { atk: 16, def: 15, minD: 15, maxD: 24, hp: 100, spd: 8, growth: 2, gold: 1100, aiVal: 1680 },
  { atk: 22, def: 22, minD: 35, maxD: 48, hp: 200, spd: 11, growth: 1, gold: 3200, rareRes: 'gems', rareAmt: 1, aiVal: 4200 },
];

const DEFAULT_DWELLING_COSTS: Array<{ base: PartialResourceBundle; upg: PartialResourceBundle }> = [
  { base: { gold: 500, ore: 5 }, upg: { gold: 1000, wood: 5 } },
  { base: { gold: 1000, wood: 5, ore: 5 }, upg: { gold: 1000, wood: 5, ore: 5 } },
  { base: { gold: 1500, ore: 10 }, upg: { gold: 1500, ore: 5, crystal: 2 } },
  { base: { gold: 2500, wood: 10, ore: 10 }, upg: { gold: 2000, wood: 5, gems: 4 } },
  { base: { gold: 3500, wood: 5, ore: 5, mercury: 4 }, upg: { gold: 2500, sulfur: 5, crystal: 5 } },
  { base: { gold: 5500, wood: 15, ore: 15 }, upg: { gold: 3500, gems: 8 } },
  { base: { gold: 15000, wood: 15, ore: 15, gems: 15 }, upg: { gold: 15000, wood: 10, ore: 10, gems: 15 } },
];

// -----------------------------------------------------------------------------
// Slug & Sanitization Helpers
// -----------------------------------------------------------------------------

export function slugifyPart(input: string, fallback = 'realm'): string {
  const clean = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return clean || fallback;
}

export function slugifyFactionId(name: string): CustomFactionId {
  const body = slugifyPart(name.replace(/^custom_/i, ''), 'realm');
  return `custom_${body}`;
}

export function stripEntityPrefix(
  rawId: string,
  factionPrefix: string,
  kindPrefixes: string[] = [],
): string {
  let clean = String(rawId || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const prefixes = [
    'custom_spell_',
    'custom_bldg_',
    'custom_',
    `${factionPrefix.toLowerCase()}_`,
    ...kindPrefixes.map((k) => `${k.toLowerCase()}_`),
  ];
  let changed = true;
  while (changed && clean.length > 0) {
    changed = false;
    for (const p of prefixes) {
      if (p.length > 1 && clean.startsWith(p)) {
        clean = clean.slice(p.length);
        changed = true;
      }
    }
  }
  return clean;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNum(v, min, max, fallback));
}

function cleanHex(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim())) {
    return v.trim().toLowerCase();
  }
  return fallback;
}

function cleanCost(raw: unknown, fallback: PartialResourceBundle): PartialResourceBundle {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const rec = raw as Record<string, unknown>;
  const out: PartialResourceBundle = {};
  for (const r of RESOURCE_TYPES) {
    const val = rec[r];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[r] = Math.round(Math.min(50000, val));
    }
  }
  return Object.keys(out).length > 0 ? out : { ...fallback };
}

function pickCoreFaction(v: unknown, fallback: CoreFactionId = 'castle'): CoreFactionId {
  if (typeof v === 'string' && isCoreFaction(v)) return v;
  return fallback;
}

function cleanStr(v: unknown, fallback: string, maxLen = 280): string {
  if (typeof v !== 'string') return fallback;
  const t = v.trim();
  return t ? t.slice(0, maxLen) : fallback;
}

function grailDescriptionFor(kind: CustomGrailBonusKind): string {
  switch (kind) {
    case 'morale':
      return '+5000 gold/day, +50% creature growth, +2 Morale to all allied heroes.';
    case 'luck':
      return '+5000 gold/day, +50% creature growth, +2 Luck to all allied heroes.';
    case 'spell_power':
      return '+5000 gold/day, +50% creature growth, reveals the entire world map and +2 Spell Power to allied heroes.';
    case 'attack':
      return '+5000 gold/day, +50% creature growth, +15 weekly Tier-1 growth and +2 Attack to all allied heroes.';
    case 'necromancy':
      return '+5000 gold/day, +50% creature growth, +20% Necromancy to all allied heroes.';
    case 'defense':
      return '+5000 gold/day, +50% creature growth, +3 Defense to all allied heroes.';
    case 'speed':
      return '+5000 gold/day, +50% creature growth, +1 battlefield Speed to all allied units.';
  }
}

// -----------------------------------------------------------------------------
// Full Bundle Validation & Normalization
// -----------------------------------------------------------------------------

export function validateAndNormalizeFactionBundle(
  raw: unknown,
): ValidationResult<CustomFactionBundle> {
  const warnings: string[] = [];
  let repaired = false;

  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid custom faction bundle: expected a JSON object.');
  }

  const src = raw as Partial<CustomFactionBundle> & Record<string, unknown>;
  const rawMeta = (src.meta && typeof src.meta === 'object' ? src.meta : {}) as Partial<FactionMeta>;
  const rawName = cleanStr(rawMeta.name ?? src.id, 'Custom Realm', 42);
  const factionId: CustomFactionId =
    typeof src.id === 'string' && /^custom_[a-z0-9_]+$/.test(src.id)
      ? (src.id as CustomFactionId)
      : slugifyFactionId(rawName);
  if (factionId !== src.id) {
    repaired = true;
    warnings.push(`Normalized faction ID to "${factionId}".`);
  }

  const visualTemplate = pickCoreFaction(src.visualTemplate ?? rawMeta.visualTemplate, 'castle');
  const audioTheme = pickCoreFaction(src.audioTheme ?? rawMeta.audioTheme, visualTemplate);
  const nativeTerrain: TerrainType =
    rawMeta.nativeTerrain && VALID_TERRAINS.has(rawMeta.nativeTerrain)
      ? rawMeta.nativeTerrain
      : 'grass';
  const alignment: 'Good' | 'Evil' = rawMeta.alignment === 'Evil' ? 'Evil' : 'Good';
  const grailBonusKind: CustomGrailBonusKind =
    rawMeta.grailBonusKind && VALID_GRAIL_BONUSES.has(rawMeta.grailBonusKind)
      ? rawMeta.grailBonusKind
      : 'morale';
  const siloRes: ResourceType =
    rawMeta.resourceSiloResource && (RESOURCE_TYPES as readonly string[]).includes(rawMeta.resourceSiloResource)
      ? rawMeta.resourceSiloResource
      : 'crystal';

  const townNames =
    Array.isArray(src.townNames) && src.townNames.length > 0
      ? src.townNames.map((n) => cleanStr(n, `${rawName} Keep`, 40)).slice(0, 12)
      : [`${rawName} Citadel`, `High ${rawName}`, `New ${rawName}`, `${rawName} Haven`, `${rawName} Spire`, `Dawnwatch`];

  const meta: FactionMeta = {
    id: factionId,
    name: rawName,
    subtitle: cleanStr(rawMeta.subtitle, `Realm of ${rawName}`, 64),
    alignment,
    nativeTerrain,
    accentHex: cleanHex(rawMeta.accentHex, '#38bdf8'),
    secondaryHex: cleanHex(rawMeta.secondaryHex, '#1e3a8a'),
    grailBuildingName: cleanStr(rawMeta.grailBuildingName, `${rawName} Monument`, 48),
    grailBonusDescription: cleanStr(rawMeta.grailBonusDescription, grailDescriptionFor(grailBonusKind), 180),
    grailBonusKind,
    resourceSiloResource: siloRes,
    resourceSiloAmount: clampInt(rawMeta.resourceSiloAmount, 1, 2, 1),
    isCustom: true,
    visualTemplate,
    audioTheme,
    description: cleanStr(rawMeta.description, `A custom ${alignment.toLowerCase()} realm forged in the Chroniclz Faction Studio.`, 320),
    townNames,
  };

  // --- Creatures: guarantee exactly 14 (Tiers 1..7 base + upgraded) ---
  const rawCreatures = Array.isArray(src.creatures) ? src.creatures : [];
  const creatures: CreatureDefinition[] = [];
  const oldToNewCreatureId = new Map<string, CreatureId>();
  const shortPrefix = factionId.slice(7, 20);

  for (let tier = 1 as CreatureTier; tier <= 7; tier = (tier + 1) as CreatureTier) {
    const defBase = DEFAULT_TIER_STATS[tier - 1];
    const matchingTier = rawCreatures.filter((c) => c && clampInt(c.tier, 1, 7, 1) === tier);
    const rawBase = matchingTier.find((c) => !c.upgraded) ?? matchingTier[0];
    const rawUpg = matchingTier.find((c) => c.upgraded) ?? matchingTier[1];

    const baseName = cleanStr(rawBase?.name, `${rawName} Tier ${tier}`, 36);
    const baseSlug = slugifyPart(
      rawBase?.id ? stripEntityPrefix(rawBase.id, shortPrefix) : baseName,
      `t${tier}`,
    );
    const baseId = `custom_${shortPrefix}_${baseSlug}` as CreatureId;

    const upgName = cleanStr(rawUpg?.name, `Elder ${baseName}`, 36);
    const upgSlug = slugifyPart(
      rawUpg?.id ? stripEntityPrefix(rawUpg.id, shortPrefix) : upgName,
      `t${tier}_upg`,
    );
    const upgId = (upgSlug === baseSlug ? `custom_${shortPrefix}_${baseSlug}_upg` : `custom_${shortPrefix}_${upgSlug}`) as CreatureId;

    if (rawBase?.id) oldToNewCreatureId.set(rawBase.id, baseId);
    if (rawUpg?.id) oldToNewCreatureId.set(rawUpg.id, upgId);

    const buildCreature = (
      rc: Partial<CreatureDefinition> | undefined,
      id: CreatureId,
      name: string,
      upgraded: boolean,
    ): CreatureDefinition => {
      const mult = upgraded ? 1.25 : 1.0;
      const abilities = Array.isArray(rc?.abilities)
        ? Array.from(
            new Set(
              rc.abilities.filter((a): a is CreatureAbilityId =>
                typeof a === 'string' && VALID_CREATURE_ABILITIES.has(a as CreatureAbilityId),
              ),
            ),
          )
        : [];
      let shots = clampInt(rc?.shots, 0, 48, abilities.includes('shooter') ? 12 : 0);
      if (abilities.includes('shooter') && shots < 8) {
        shots = 12;
        repaired = true;
      }
      if (!abilities.includes('shooter') && shots > 0) {
        abilities.push('shooter');
        repaired = true;
      }
      const minDamage = clampInt(rc?.minDamage, 1, 120, Math.round(defBase.minD * mult));
      const maxDamage = Math.max(minDamage, clampInt(rc?.maxDamage, minDamage, 150, Math.round(defBase.maxD * mult)));
      const hp = clampInt(rc?.hp, 1, 600, Math.round(defBase.hp * mult));
      const attack = clampInt(rc?.attack, 1, 40, Math.round(defBase.atk + (upgraded ? 2 : 0)));
      const defense = clampInt(rc?.defense, 1, 40, Math.round(defBase.def + (upgraded ? 2 : 0)));
      const speed = clampInt(rc?.speed, 2, 18, Math.round(defBase.spd + (upgraded ? 1 : 0)));
      const defaultCost: PartialResourceBundle = { gold: Math.round(defBase.gold * (upgraded ? 1.28 : 1)) };
      if (tier === 7 && defBase.rareRes && defBase.rareAmt) {
        defaultCost[defBase.rareRes] = defBase.rareAmt * (upgraded ? 2 : 1);
      }
      const cost = cleanCost(rc?.cost, defaultCost);
      const aiValue = clampInt(rc?.aiValue, 20, 12000, Math.round(defBase.aiVal * (upgraded ? 1.32 : 1)));
      const fightValue = clampInt(rc?.fightValue, 20, 10000, Math.round(aiValue * 0.85));

      return {
        id,
        name,
        pluralName: cleanStr(rc?.pluralName, name.endsWith('s') ? name : `${name}s`, 42),
        faction: factionId,
        tier,
        upgraded,
        baseCreatureId: baseId,
        upgradesTo: upgraded ? undefined : upgId,
        size: rc?.size === 2 ? 2 : 1,
        attack,
        defense,
        minDamage,
        maxDamage,
        hp,
        speed,
        shots,
        weeklyGrowth: clampInt(rc?.weeklyGrowth, 1, 30, defBase.growth),
        aiValue,
        fightValue,
        cost,
        abilities,
        description: cleanStr(
          rc?.description,
          `${upgraded ? 'Elite upgraded' : 'Core'} Tier ${tier} warrior of ${rawName}.`,
          220,
        ),
      };
    };

    if (!rawBase || !rawUpg) {
      repaired = true;
      warnings.push(`Filled missing Tier ${tier} ${!rawBase ? 'base' : 'upgraded'} creature with balanced default.`);
    }

    creatures.push(buildCreature(rawBase, baseId, baseName, false));
    creatures.push(buildCreature(rawUpg, upgId, upgName, true));
  }

  // --- Spells (0..8 custom spells) ---
  const rawSpells = Array.isArray(src.spells) ? src.spells : [];
  const spells: SpellDefinition[] = [];
  const oldToNewSpellId = new Map<string, SpellId>();
  const seenSpellIds = new Set<string>();

  for (const rs of rawSpells.slice(0, 8)) {
    if (!rs || typeof rs !== 'object') continue;
    const rsRec = rs as Partial<SpellDefinition> & Record<string, unknown>;
    const rawSpellName = rs.name ?? rsRec.title ?? rsRec.spellName;
    const sName = cleanStr(rawSpellName, 'Arcane Surge', 36);
    let slug = slugifyPart(
      rs.id ? stripEntityPrefix(String(rs.id), shortPrefix) : sName,
      'surge',
    );
    let spellId = `custom_spell_${shortPrefix}_${slug}` as SpellId;
    if (seenSpellIds.has(spellId)) {
      slug = `${slug}_${spells.length + 1}`;
      spellId = `custom_spell_${shortPrefix}_${slug}` as SpellId;
    }
    seenSpellIds.add(spellId);
    if (rs.id) oldToNewSpellId.set(rs.id, spellId);

    const rawMimic = typeof rs.mimicSpellId === 'string' ? rs.mimicSpellId : undefined;
    const mimicSpellId: CoreSpellId | undefined =
      rawMimic && !rawMimic.startsWith('custom_spell_') && SPELLS[rawMimic]
        ? (rawMimic as CoreSpellId)
        : undefined;
    const mimicDef = mimicSpellId ? SPELLS[mimicSpellId] : undefined;

    const school: SpellSchool =
      rs.school && (SPELL_SCHOOLS as readonly string[]).includes(rs.school)
        ? rs.school
        : mimicDef?.school ?? 'water';
    const tier = (
      rs.tier !== undefined ? clampInt(rs.tier, 1, 5, mimicDef?.tier ?? 2) : mimicDef?.tier ?? 2
    ) as SpellTier;
    const context: SpellContext =
      rs.context === 'adventure' || rs.context === 'combat'
        ? rs.context
        : mimicDef?.context ?? 'combat';
    const descText = cleanStr(
      rs.description ?? rsRec.effect,
      mimicDef?.description ?? `Signature ${school} spell of ${rawName}.`,
      220,
    );

    let isDamageSpell =
      rs.isDamageSpell !== undefined
        ? Boolean(rs.isDamageSpell)
        : Boolean(mimicDef?.isDamageSpell);
    let healAmount =
      rs.healAmount !== undefined
        ? Boolean(rs.healAmount)
        : Boolean(mimicDef?.healAmount);
    let statusEffect: StatusEffectType | undefined =
      rs.statusEffect && VALID_STATUS_EFFECTS.has(rs.statusEffect)
        ? rs.statusEffect
        : rs.statusEffect === undefined
          ? mimicDef?.statusEffect
          : undefined;

    if (!mimicDef && !isDamageSpell && !healAmount && !statusEffect) {
      const hint = `${sName} ${descText}`.toLowerCase();
      if (/\b(?:heal|heals|healing|cure|cures|restore|restores|mend|mends|revive|snack|soothe|growth)\b/.test(hint)) {
        healAmount = true;
      } else if (/\b(?:damage|damages|inflict|inflicts|blast|crush|slam|screech|strike|bolt|burn|smite|hurt|grasp|storm|rain|zap|explode|poison|shard)\b/.test(hint)) {
        isDamageSpell = true;
      } else if (/\b(?:slow|freeze|curse|blind|weaken|weakness|berserk|misfortune|sorrow|disrupt|prevent)\b/.test(hint)) {
        statusEffect = /slow|freeze|prevent/.test(hint)
          ? 'slow'
          : /blind/.test(hint)
            ? 'blind'
            : /curse/.test(hint)
              ? 'curse'
              : 'weakness';
      } else if (/\b(?:speed|haste|shield|armor|protect|bless|prayer|rally|boost|strength)\b/.test(hint)) {
        statusEffect = /shield|armor|protect/.test(hint)
          ? 'shield'
          : /bless/.test(hint)
            ? 'bless'
            : /prayer/.test(hint)
              ? 'prayer'
              : 'haste';
      }
    }

    const hintMass = /\b(?:all|every|mass|entire|map|non-)\b/i.test(`${sName} ${descText}`);
    const isHarmful =
      isDamageSpell ||
      statusEffect === 'slow' ||
      statusEffect === 'curse' ||
      statusEffect === 'weakness' ||
      statusEffect === 'blind' ||
      statusEffect === 'misfortune' ||
      statusEffect === 'sorrow';
    const targetType: SpellTargetType =
      rs.targetType && VALID_SPELL_TARGETS.has(rs.targetType)
        ? rs.targetType
        : mimicDef
          ? mimicDef.targetType
          : healAmount
            ? hintMass ? 'all_allies' : 'single_ally'
            : isHarmful
              ? hintMass ? 'all_enemies' : 'single_enemy'
              : hintMass ? 'all_allies' : 'single_ally';

    const baseMana = clampInt(
      rs.scaling?.none?.manaCost,
      1,
      50,
      mimicDef?.scaling.none.manaCost ?? 4 + tier * 3,
    );
    const defaultVal = isDamageSpell ? 15 + tier * 20 : healAmount ? 15 + tier * 15 : 2 + Math.floor(tier / 2);
    const defaultMult = isDamageSpell ? 10 + tier * 5 : healAmount ? 15 : 0;

    const normScaling = (m: SkillMastery) => {
      const sc = rs.scaling?.[m];
      const msc = mimicDef?.scaling[m];
      const manaFallback = msc?.manaCost ?? (m === 'none' ? baseMana : Math.max(2, baseMana - 2));
      const valMult = m === 'none' ? 1 : m === 'basic' ? 1.15 : m === 'advanced' ? 1.45 : 1.75;
      const durRaw = sc?.durationRounds ?? msc?.durationRounds;
      const aoeRaw = sc?.aoeRadius ?? msc?.aoeRadius;
      return {
        manaCost: clampInt(sc?.manaCost, 1, 50, manaFallback),
        baseValue: clampNum(sc?.baseValue, 0, 500, msc?.baseValue ?? Math.round(defaultVal * valMult)),
        powerMultiplier: clampNum(sc?.powerMultiplier, 0, 120, msc?.powerMultiplier ?? defaultMult),
        durationRounds: durRaw !== undefined ? clampInt(durRaw, 1, 20, 3) : undefined,
        aoeRadius: aoeRaw !== undefined ? clampInt(aoeRaw, 0, 30, 1) : undefined,
        massTarget:
          sc?.massTarget !== undefined
            ? Boolean(sc.massTarget)
            : msc?.massTarget !== undefined
              ? Boolean(msc.massTarget)
              : targetType === 'all_enemies' || targetType === 'all_allies',
        description: cleanStr(sc?.description, msc?.description ?? `${sName} (${m} mastery).`, 180),
      };
    };

    spells.push({
      id: spellId,
      name: sName,
      school,
      tier,
      context,
      targetType,
      description: descText,
      scaling: {
        none: normScaling('none'),
        basic: normScaling('basic'),
        advanced: normScaling('advanced'),
        expert: normScaling('expert'),
      },
      isDamageSpell,
      isMindSpell: rs.isMindSpell !== undefined ? Boolean(rs.isMindSpell) : Boolean(mimicDef?.isMindSpell),
      affectsUndead:
        rs.affectsUndead !== undefined
          ? rs.affectsUndead !== false
          : mimicDef?.affectsUndead !== false,
      onlyUndead: rs.onlyUndead !== undefined ? Boolean(rs.onlyUndead) : Boolean(mimicDef?.onlyUndead),
      statusEffect,
      vfxColorHex: cleanHex(rs.vfxColorHex, mimicDef?.vfxColorHex ?? meta.accentHex),
      factionAffinity: factionId,
      healAmount,
      resurrectLiving:
        rs.resurrectLiving !== undefined ? Boolean(rs.resurrectLiving) : Boolean(mimicDef?.resurrectLiving),
      resurrectUndead:
        rs.resurrectUndead !== undefined ? Boolean(rs.resurrectUndead) : Boolean(mimicDef?.resurrectUndead),
      chainBounces: rs.chainBounces ? clampInt(rs.chainBounces, 2, 6, 4) : mimicDef?.chainBounces,
      ringAoe: rs.ringAoe !== undefined ? Boolean(rs.ringAoe) : Boolean(mimicDef?.ringAoe),
      mimicSpellId,
    });
  }

  // --- Heroes (1..8) ---
  const rawHeroes = Array.isArray(src.heroes) ? src.heroes : [];
  const heroes: HeroTemplate[] = [];
  const seenHeroIds = new Set<string>();

  for (const rh of rawHeroes.slice(0, 8)) {
    if (!rh || typeof rh !== 'object') continue;
    const hName = cleanStr(rh.name, `${rawName} Champion`, 32);
    let slug = slugifyPart(
      rh.id ? stripEntityPrefix(String(rh.id), shortPrefix, ['hero']) : hName,
      'hero',
    );
    let heroId = `custom_${shortPrefix}_hero_${slug}`;
    if (seenHeroIds.has(heroId)) {
      heroId = `${heroId}_${heroes.length + 1}`;
    }
    seenHeroIds.add(heroId);

    const heroClass: HeroClassId =
      rh.heroClass && VALID_HERO_CLASSES.has(rh.heroClass) ? rh.heroClass : 'knight';

    const startingSkills = (Array.isArray(rh.startingSkills) ? rh.startingSkills : [])
      .filter((s) => s && VALID_SECONDARY_SKILLS.has(s.skillId))
      .slice(0, 2)
      .map((s) => ({
        skillId: s.skillId,
        level: (['basic', 'advanced', 'expert'].includes(s.level) ? s.level : 'basic') as SkillLevel,
      }));
    if (startingSkills.length === 0) {
      startingSkills.push({ skillId: 'wisdom', level: 'basic' });
    }

    const startingSpells = (Array.isArray(rh.startingSpells) ? rh.startingSpells : [])
      .map((sid) => oldToNewSpellId.get(sid) ?? sid)
      .filter((sid): sid is SpellId => typeof sid === 'string' && sid.length > 0)
      .slice(0, 3);
    if (startingSpells.length === 0 && spells.length > 0) {
      startingSpells.push(spells[0].id);
    }

    const mappedArmy = (Array.isArray(rh.startingArmy) ? rh.startingArmy : [])
      .map((slot) => {
        if (!slot) return null;
        const resolved = oldToNewCreatureId.get(slot.creatureId) ?? creatures.find((c) => c.id === slot.creatureId)?.id;
        if (!resolved) return null;
        return {
          creatureId: resolved,
          count: clampInt(slot.count, 1, 60, 8),
        };
      })
      .filter((x): x is { creatureId: CreatureId; count: number } => x !== null)
      .slice(0, 4);

    if (mappedArmy.length === 0) {
      mappedArmy.push(
        { creatureId: creatures[0].id, count: 16 },
        { creatureId: creatures[2].id, count: 6 },
      );
      repaired = true;
    }

    const palette: [string, string, string] = Array.isArray(rh.portraitPalette) && rh.portraitPalette.length === 3
      ? [
          cleanHex(rh.portraitPalette[0], meta.accentHex),
          cleanHex(rh.portraitPalette[1], meta.secondaryHex),
          cleanHex(rh.portraitPalette[2], '#111827'),
        ]
      : [meta.accentHex, meta.secondaryHex, '#111827'];

    const startingWarMachines =
      rh.startingWarMachines && typeof rh.startingWarMachines === 'object'
        ? {
            ...(rh.startingWarMachines.ballista ? { ballista: true } : {}),
            ...(rh.startingWarMachines.firstAidTent ? { firstAidTent: true } : {}),
            ...(rh.startingWarMachines.ammoCart ? { ammoCart: true } : {}),
          }
        : undefined;

    const specKind: HeroTemplate['specialty']['kind'] =
      rh.specialty?.kind === 'creature' ||
      rh.specialty?.kind === 'spell' ||
      rh.specialty?.kind === 'skill' ||
      rh.specialty?.kind === 'resource' ||
      rh.specialty?.kind === 'speed' ||
      rh.specialty?.kind === 'stats'
        ? rh.specialty.kind
        : 'creature';
    const rawTid = typeof rh.specialty?.targetId === 'string' ? rh.specialty.targetId : undefined;
    const specTargetId =
      specKind === 'creature'
        ? rawTid
          ? oldToNewCreatureId.get(rawTid) ??
            (creatures.some((c) => c.id === rawTid) ? rawTid : creatures[0].id)
          : creatures[0].id
        : specKind === 'spell'
          ? rawTid && oldToNewSpellId.has(rawTid)
            ? oldToNewSpellId.get(rawTid)!
            : rawTid && !rawTid.startsWith('custom_spell_') && SPELLS[rawTid]
              ? rawTid
              : rawTid && spells.some((s) => s.id === rawTid)
                ? rawTid
                : spells[0]?.id ?? 'magic_arrow'
          : specKind === 'skill'
            ? rawTid && VALID_SECONDARY_SKILLS.has(rawTid as SecondarySkillId)
              ? rawTid
              : 'archery'
            : specKind === 'resource'
              ? rawTid && (RESOURCE_TYPES as readonly string[]).includes(rawTid)
                ? rawTid
                : 'gold'
              : specKind === 'stats'
                ? rawTid && ['attack', 'defense', 'power', 'knowledge', 'all', 'ballista'].includes(rawTid)
                  ? rawTid
                  : undefined
                : undefined;

    heroes.push({
      id: heroId,
      name: hName,
      title: cleanStr(rh.title, `Vanguard of ${rawName}`, 48),
      faction: factionId,
      heroClass,
      heroClassLabel: cleanStr(rh.heroClassLabel, heroClass.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), 32),
      biography: cleanStr(rh.biography, `A sworn leader of ${rawName} rallying allies to victory.`, 280),
      startingStats: {
        attack: clampInt(rh.startingStats?.attack, 0, 6, 2),
        defense: clampInt(rh.startingStats?.defense, 0, 6, 2),
        power: clampInt(rh.startingStats?.power, 0, 6, 1),
        knowledge: clampInt(rh.startingStats?.knowledge, 0, 6, 1),
      },
      startingSkills,
      startingSpells,
      startingArmy: mappedArmy,
      ...(startingWarMachines && Object.keys(startingWarMachines).length > 0
        ? { startingWarMachines }
        : {}),
      specialty: {
        kind: specKind,
        targetId: specTargetId,
        label: cleanStr(rh.specialty?.label, creatures[0].name, 36),
        description: cleanStr(rh.specialty?.description, `Bolsters ${rawName} armies with experience.`, 160),
        flatBonus: rh.specialty?.flatBonus !== undefined ? clampNum(rh.specialty.flatBonus, 0, 1000, 1) : undefined,
        perLevelBonus: rh.specialty?.perLevelBonus !== undefined ? clampNum(rh.specialty.perLevelBonus, 0, 2, 0.05) : undefined,
      },
      portraitPalette: palette,
    });
  }

  if (heroes.length === 0) {
    repaired = true;
    warnings.push('Created default faction hero because none were supplied.');
    heroes.push({
      id: `custom_${shortPrefix}_hero_commander`,
      name: `${rawName} Warden`,
      title: `High Marshal of ${rawName}`,
      faction: factionId,
      heroClass: 'knight',
      heroClassLabel: 'Warden',
      biography: `First marshal sworn to defend the banners of ${rawName}.`,
      startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
      startingSkills: [
        { skillId: 'leadership', level: 'basic' },
        { skillId: 'offense', level: 'basic' },
      ],
      startingSpells: spells.length > 0 ? [spells[0].id] : ['magic_arrow'],
      startingArmy: [
        { creatureId: creatures[0].id, count: 16 },
        { creatureId: creatures[2].id, count: 6 },
      ],
      specialty: {
        kind: 'creature',
        targetId: creatures[0].id,
        label: creatures[0].pluralName,
        description: `Boosts ${creatures[0].pluralName} Attack, Defense, and Speed per hero level.`,
      },
      portraitPalette: [meta.accentHex, meta.secondaryHex, '#111827'],
    });
  }

  // --- Artifacts (0..6) ---
  const rawArtifacts = Array.isArray(src.artifacts) ? src.artifacts : [];
  const artifacts: ArtifactDefinition[] = [];
  const seenArtIds = new Set<string>();
  for (const ra of rawArtifacts.slice(0, 6)) {
    if (!ra || typeof ra !== 'object') continue;
    const aName = cleanStr(ra.name, `${rawName} Relic`, 40);
    let artId = `custom_${shortPrefix}_art_${slugifyPart(
      ra.id ? stripEntityPrefix(String(ra.id), shortPrefix, ['art']) : aName,
      'relic',
    )}`;
    if (seenArtIds.has(artId)) artId = `${artId}_${artifacts.length + 1}`;
    seenArtIds.add(artId);

    const slotType: ArtifactSlotType =
      ra.slotType && VALID_ARTIFACT_SLOTS.has(ra.slotType) ? ra.slotType : 'misc';
    const rarity: ArtifactRarity =
      ra.rarity && VALID_ARTIFACT_RARITIES.has(ra.rarity) ? ra.rarity : 'major';
    const validEffectKinds = new Set<ArtifactEffect['kind']>([
      'primary_stat', 'morale', 'luck', 'speed', 'movement', 'sea_movement',
      'mana_regen', 'spell_duration', 'spell_power_pct', 'necromancy_pct',
      'magic_resistance_pct', 'daily_resource', 'grant_all_spells_school',
      'grant_spell', 'archer_damage_pct', 'no_range_penalty',
      'prevent_morale_penalty', 'shackles_of_war',
    ]);
    const validStats = new Set<keyof PrimaryStats>(['attack', 'defense', 'power', 'knowledge']);
    const effects: ArtifactEffect[] = (Array.isArray(ra.effects) ? ra.effects : [])
      .slice(0, 3)
      .filter((e): e is ArtifactEffect => Boolean(e && typeof e === 'object'))
      .map((e) => {
        const rec = e as unknown as Record<string, unknown>;
        const rawKind = typeof rec.kind === 'string' ? (rec.kind as ArtifactEffect['kind']) : 'primary_stat';
        const kind: ArtifactEffect['kind'] = validEffectKinds.has(rawKind) ? rawKind : 'primary_stat';
        const stat: keyof PrimaryStats | undefined =
          kind === 'primary_stat'
            ? validStats.has(rec.stat as keyof PrimaryStats)
              ? (rec.stat as keyof PrimaryStats)
              : 'attack'
            : undefined;
        const value = clampInt(rec.value ?? rec.amount ?? rec.bonus, 1, 500, 2);
        return {
          ...e,
          kind,
          stat,
          value,
        };
      });
    if (effects.length === 0) {
      effects.push({ kind: 'primary_stat', stat: 'power', value: 2 });
    }
    artifacts.push({
      id: artId,
      name: aName,
      slotType,
      rarity,
      cost: clampInt(ra.cost, 500, 30000, rarity === 'relic' ? 12000 : rarity === 'major' ? 6000 : 3000),
      description: cleanStr(ra.description, `A revered relic forged by ${rawName}.`, 200),
      effects,
    });
  }

  // --- Buildings: always guarantee dwelling_1..7 + _upg + preserve custom_bldg_* specials ---
  const rawBuildings = Array.isArray(src.buildings) ? src.buildings : [];
  const buildings: BuildingDefinition[] = [];

  for (let tier = 1 as CreatureTier; tier <= 7; tier = (tier + 1) as CreatureTier) {
    const baseCreature = creatures[(tier - 1) * 2];
    const upgCreature = creatures[(tier - 1) * 2 + 1];
    const baseId = `dwelling_${tier}` as BuildingId;
    const upgId = `dwelling_${tier}_upg` as BuildingId;
    const rb = rawBuildings.find((b) => b?.id === baseId);
    const ru = rawBuildings.find((b) => b?.id === upgId);
    const defCost = DEFAULT_DWELLING_COSTS[tier - 1];
    const basePrereqs: BuildingId[] =
      tier === 1
        ? ['fort']
        : tier === 2
          ? ['dwelling_1']
          : tier === 3
            ? ['dwelling_1']
            : tier === 4
              ? ['dwelling_2', 'mage_guild_1']
              : tier === 5
                ? ['dwelling_3']
                : tier === 6
                  ? ['dwelling_4', 'dwelling_5']
                  : ['dwelling_5', 'dwelling_6'];

    const bName = cleanStr(rb?.name, `${baseCreature.name} Hall`, 40);
    buildings.push({
      id: baseId,
      name: bName,
      faction: factionId,
      category: 'dwelling',
      description: cleanStr(rb?.description, `Recruits ${baseCreature.pluralName} (${baseCreature.weeklyGrowth}/week).`, 180),
      cost: cleanCost(rb?.cost, defCost.base),
      prerequisites: basePrereqs,
      dwellingTier: tier,
      upgradedDwelling: false,
      creatureId: baseCreature.id,
    });
    buildings.push({
      id: upgId,
      name: cleanStr(ru?.name, `Upg. ${bName}`, 42),
      faction: factionId,
      category: 'dwelling',
      description: cleanStr(ru?.description, `Upgrades ${bName} to recruit ${upgCreature.pluralName}.`, 180),
      cost: cleanCost(ru?.cost, defCost.upg),
      prerequisites: [baseId],
      dwellingTier: tier,
      upgradedDwelling: true,
      creatureId: upgCreature.id,
    });
  }

  const seenSpecialIds = new Set<string>();
  const rawSpecials = rawBuildings.filter(
    (b) => b && typeof b.id === 'string' && b.category === 'special',
  );
  for (const rs of rawSpecials.slice(0, 4)) {
    const spName = cleanStr(rs.name, `${rawName} Sanctum`, 40);
    let spId = `custom_bldg_${shortPrefix}_${slugifyPart(
      stripEntityPrefix(rs.id, shortPrefix),
      'special',
    )}` as BuildingId;
    if (seenSpecialIds.has(spId)) spId = `${spId}_${seenSpecialIds.size + 1}` as BuildingId;
    seenSpecialIds.add(spId);

    const specialEffect: CustomBuildingSpecialEffect =
      rs.specialEffect && typeof rs.specialEffect.kind === 'string'
        ? rs.specialEffect
        : { kind: 'visit_stat_bonus', stat: 'knowledge', amount: 1 };

    buildings.push({
      id: spId,
      name: spName,
      faction: factionId,
      category: 'special',
      description: cleanStr(rs.description, `Special structure granting unique bonuses to ${rawName}.`, 200),
      cost: cleanCost(rs.cost, { gold: 2000, wood: 5, ore: 5 }),
      prerequisites: ['fort'],
      specialEffect,
      weeklyGrowthBonus:
        specialEffect.kind === 'growth_bonus'
          ? {
              creatureId:
                (rs.weeklyGrowthBonus?.creatureId && oldToNewCreatureId.get(rs.weeklyGrowthBonus.creatureId)) ??
                creatures[0].id,
              amount: clampInt(rs.weeklyGrowthBonus?.amount, 1, 10, 3),
            }
          : undefined,
    });
  }

  const nowIso = new Date().toISOString();
  const partialBundle = {
    meta,
    creatures,
    heroes,
    spells,
    artifacts,
    buildings,
    assets: src.assets,
  };

  const assets = ensureCompleteFactionAssets(partialBundle);

  const bundle: CustomFactionBundle = {
    kind: CUSTOM_FACTION_BUNDLE_KIND,
    schemaVersion: CUSTOM_FACTION_BUNDLE_VERSION,
    id: factionId,
    createdAt: typeof src.createdAt === 'string' ? src.createdAt : nowIso,
    updatedAt: nowIso,
    conceptPrompt: cleanStr(src.conceptPrompt, `A custom fantasy realm named ${rawName}.`, 1200),
    authorNote: src.authorNote ? cleanStr(src.authorNote, '', 300) : undefined,
    designNotes: src.designNotes ? cleanStr(src.designNotes, '', 1200) : undefined,
    visualTemplate,
    audioTheme,
    meta,
    townNames,
    creatures,
    heroes,
    spells,
    artifacts,
    buildings,
    assets,
  };

  return { value: bundle, warnings, repaired };
}

// -----------------------------------------------------------------------------
// Patch Application (safe partial updates from AI co-pilot or manual edits)
// -----------------------------------------------------------------------------

export function applyFactionPatch(
  bundle: CustomFactionBundle,
  patch: FactionPatch,
): CustomFactionBundle {
  const merged: CustomFactionBundle = {
    ...bundle,
    conceptPrompt: patch.conceptPrompt ?? bundle.conceptPrompt,
    authorNote: patch.authorNote ?? bundle.authorNote,
    designNotes: patch.designNotes ?? bundle.designNotes,
    visualTemplate: patch.visualTemplate ?? bundle.visualTemplate,
    audioTheme: patch.audioTheme ?? bundle.audioTheme,
    meta: patch.meta ? { ...bundle.meta, ...patch.meta } : bundle.meta,
    townNames: patch.townNames?.length ? patch.townNames : bundle.townNames,
    creatures: patch.creatures?.length ? patch.creatures : bundle.creatures,
    heroes: patch.heroes?.length ? patch.heroes : bundle.heroes,
    spells: patch.spells ? patch.spells : bundle.spells,
    artifacts: patch.artifacts ? patch.artifacts : bundle.artifacts,
    buildings: patch.buildings?.length ? patch.buildings : bundle.buildings,
    assets: patch.assets
      ? {
          ...bundle.assets,
          ...patch.assets,
          creatureSprites: {
            ...bundle.assets.creatureSprites,
            ...(patch.assets.creatureSprites ?? {}),
          },
          creaturePortraits: {
            ...bundle.assets.creaturePortraits,
            ...(patch.assets.creaturePortraits ?? {}),
          },
          heroPortraits: {
            ...bundle.assets.heroPortraits,
            ...(patch.assets.heroPortraits ?? {}),
          },
          spellIcons: {
            ...bundle.assets.spellIcons,
            ...(patch.assets.spellIcons ?? {}),
          },
          buildingIcons: {
            ...bundle.assets.buildingIcons,
            ...(patch.assets.buildingIcons ?? {}),
          },
          artifactIcons: {
            ...bundle.assets.artifactIcons,
            ...(patch.assets.artifactIcons ?? {}),
          },
        }
      : bundle.assets,
    updatedAt: new Date().toISOString(),
  };

  return validateAndNormalizeFactionBundle(merged).value;
}

// -----------------------------------------------------------------------------
// Balance Analyzer vs. Core 5 Factions
// -----------------------------------------------------------------------------

export function analyzeFactionBalance(bundle: CustomFactionBundle): FactionBalanceReport {
  const coreCreatures = CREATURE_LIST.filter((c) => isCoreFaction(c.faction) && CORE_FACTIONS.includes(c.faction));
  const tierComparisons: TierBalanceComparison[] = [];
  const hints: string[] = [];

  let ratioSum = 0;
  let hpRatioSum = 0;
  let dmgRatioSum = 0;

  for (let tier = 1; tier <= 7; tier++) {
    const coreTier = coreCreatures.filter((c) => c.tier === tier);
    const customTier = bundle.creatures.filter((c) => c.tier === tier);
    const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 1);

    const coreAvgHp = avg(coreTier.map((c) => c.hp));
    const coreAvgDmg = avg(coreTier.map((c) => (c.minDamage + c.maxDamage) / 2));
    const coreAvgSpeed = avg(coreTier.map((c) => c.speed));
    const coreAvgGoldCost = avg(coreTier.map((c) => c.cost.gold ?? 100));
    const coreAvgFightValue = avg(coreTier.map((c) => c.fightValue));

    const customHp = avg(customTier.map((c) => c.hp));
    const customAvgDmg = avg(customTier.map((c) => (c.minDamage + c.maxDamage) / 2));
    const customSpeed = avg(customTier.map((c) => c.speed));
    const customGoldCost = avg(customTier.map((c) => c.cost.gold ?? 100));
    const customFightValue = avg(customTier.map((c) => c.fightValue));

    const hpRatio = customHp / Math.max(1, coreAvgHp);
    const dmgRatio = customAvgDmg / Math.max(1, coreAvgDmg);
    const speedRatio = customSpeed / Math.max(1, coreAvgSpeed);
    const costRatio = customGoldCost / Math.max(1, coreAvgGoldCost);
    const powerRatio = (hpRatio * 0.4 + dmgRatio * 0.4 + speedRatio * 0.2) / Math.max(0.5, costRatio * 0.5 + 0.5);

    ratioSum += powerRatio;
    hpRatioSum += hpRatio;
    dmgRatioSum += dmgRatio;

    if (powerRatio > 1.28) {
      hints.push(`Tier ${tier} looks overtuned (${Math.round((powerRatio - 1) * 100)}% above core avg value). Consider raising gold cost or trimming HP/damage.`);
    } else if (powerRatio < 0.78) {
      hints.push(`Tier ${tier} feels fragile or pricey (${Math.round((1 - powerRatio) * 100)}% below core avg value). Consider lowering gold cost or boosting stats.`);
    }

    tierComparisons.push({
      tier,
      customHp: Math.round(customHp),
      coreAvgHp: Math.round(coreAvgHp),
      customAvgDmg: Number(customAvgDmg.toFixed(1)),
      coreAvgDmg: Number(coreAvgDmg.toFixed(1)),
      customSpeed: Number(customSpeed.toFixed(1)),
      coreAvgSpeed: Number(coreAvgSpeed.toFixed(1)),
      customGoldCost: Math.round(customGoldCost),
      coreAvgGoldCost: Math.round(coreAvgGoldCost),
      customFightValue: Math.round(customFightValue),
      coreAvgFightValue: Math.round(coreAvgFightValue),
      powerRatio: Number(powerRatio.toFixed(2)),
    });
  }

  const avgPower = ratioSum / 7;
  const avgHpRatio = hpRatioSum / 7;
  const avgDmgRatio = dmgRatioSum / 7;

  let overallRating: FactionBalanceRating = 'Balanced';
  if (avgPower > 1.18) overallRating = 'Overpowered';
  else if (avgPower < 0.84) overallRating = 'Underpowered';
  else if (avgDmgRatio > avgHpRatio + 0.22) overallRating = 'Glass Cannon';
  else if (avgHpRatio > avgDmgRatio + 0.22) overallRating = 'Tanky';

  const shooters = bundle.creatures.filter((c) => !c.upgraded && c.abilities.includes('shooter')).length;
  const flyers = bundle.creatures.filter((c) => !c.upgraded && c.abilities.includes('flying')).length;
  if (shooters === 0) {
    hints.push('No ranged shooters on the roster — sieges and kiting battles will be tougher.');
  }
  if (flyers === 0) {
    hints.push('No flying units — consider giving Tier 3 or Tier 7 wings for siege wall pressure.');
  }
  if (hints.length === 0) {
    hints.push('Curve tracks closely with the 5 core Chroniclz factions across Tiers 1–7.');
  }

  return {
    overallRating,
    averagePowerRatio: Number(avgPower.toFixed(2)),
    tierComparisons,
    hints: hints.slice(0, 5),
  };
}

// -----------------------------------------------------------------------------
// Change Summary (concise, clickable pills in the Forge chat log)
// -----------------------------------------------------------------------------

function formatTerrainLabel(t: TerrainType): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function summarizeBundleChanges(
  prev: CustomFactionBundle | null,
  next: CustomFactionBundle,
): string[] {
  const items: string[] = [];
  const t1Base = next.creatures.find((c) => c.tier === 1 && !c.upgraded) ?? next.creatures[0];
  const t7Base = next.creatures.find((c) => c.tier === 7 && !c.upgraded) ?? next.creatures[next.creatures.length - 1];
  const dwellings = next.buildings.filter((b) => b.category === 'dwelling' && !b.upgradedDwelling).length;
  const specials = next.buildings.filter((b) => b.category === 'special').length;

  const metaChanged =
    !prev ||
    prev.meta.name !== next.meta.name ||
    prev.meta.alignment !== next.meta.alignment ||
    prev.meta.nativeTerrain !== next.meta.nativeTerrain ||
    prev.meta.accentHex !== next.meta.accentHex ||
    prev.meta.secondaryHex !== next.meta.secondaryHex ||
    prev.meta.description !== next.meta.description ||
    prev.meta.grailBuildingName !== next.meta.grailBuildingName ||
    prev.visualTemplate !== next.visualTemplate;
  if (metaChanged) {
    items.push(
      `Faction: ${next.meta.name} (${next.meta.alignment} · ${formatTerrainLabel(next.meta.nativeTerrain)})`,
    );
  }

  const creaturesChanged =
    !prev || JSON.stringify(prev.creatures) !== JSON.stringify(next.creatures);
  if (creaturesChanged && t1Base && t7Base) {
    items.push(`Creatures: ${t1Base.name} → ${t7Base.name} (${next.creatures.length})`);
  }

  const heroesChanged =
    !prev || JSON.stringify(prev.heroes) !== JSON.stringify(next.heroes);
  if (heroesChanged) {
    const names = next.heroes.slice(0, 3).map((h) => h.name).join(', ');
    const more = next.heroes.length > 3 ? ` +${next.heroes.length - 3}` : '';
    items.push(`Heroes: ${names}${more}`);
  }

  const spellsChanged =
    !prev || JSON.stringify(prev.spells) !== JSON.stringify(next.spells);
  if (spellsChanged) {
    const names = next.spells.slice(0, 3).map((s) => s.name).join(', ');
    const more = next.spells.length > 3 ? ` +${next.spells.length - 3}` : '';
    items.push(
      next.spells.length > 0 ? `Spells: ${names}${more}` : 'Spells: none',
    );
  }

  const artifactsChanged =
    !prev || JSON.stringify(prev.artifacts) !== JSON.stringify(next.artifacts);
  if (artifactsChanged) {
    const names = next.artifacts.slice(0, 2).map((a) => a.name).join(', ');
    const more = next.artifacts.length > 2 ? ` +${next.artifacts.length - 2}` : '';
    items.push(
      next.artifacts.length > 0 ? `Relics: ${names}${more}` : 'Relics: none',
    );
  }

  const townChanged =
    !prev ||
    JSON.stringify(prev.buildings) !== JSON.stringify(next.buildings) ||
    JSON.stringify(prev.townNames) !== JSON.stringify(next.townNames);
  if (townChanged) {
    items.push(`Town: ${dwellings} dwellings + ${specials} specials`);
  }

  return items.slice(0, 6);
}

