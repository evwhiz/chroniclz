import React, { useEffect, useState } from 'react';
import { getFactionCrestUrl, getResourceIconUrl } from '../renderer';
import {
  FACTION_META,
  MINE_DAILY_YIELD,
  RESOURCE_META,
  RESOURCE_TYPES,
  TOWN_HALL_DAILY_GOLD,
  createEmptyResources,
  getXpForLevel,
  type ArtifactDefinition,
  type CreatureAbilityId,
  type CreatureId,
  type FactionId,
  type GameState,
  type HeroState,
  type PartialResourceBundle,
  type PrimaryStats,
  type ResourceBundle,
  type ResourceType,
  type SecondarySkillId,
  type SkillLevel,
  type SkillMastery,
  type SpellDefinition,
  type SpellTier,
  type TownState,
} from '../core';

// -----------------------------------------------------------------------------
// Classic HoMM III Monster Quantity Tiers
// -----------------------------------------------------------------------------

export interface QuantityTierInfo {
  label: string;
  range: string;
}

export function getMonsterQuantityTier(count: number): QuantityTierInfo {
  if (count <= 4) return { label: 'Few', range: '1–4' };
  if (count <= 9) return { label: 'Several', range: '5–9' };
  if (count <= 19) return { label: 'Pack', range: '10–19' };
  if (count <= 49) return { label: 'Lots', range: '20–49' };
  if (count <= 99) return { label: 'Horde', range: '50–99' };
  if (count <= 249) return { label: 'Throng', range: '100–249' };
  if (count <= 499) return { label: 'Swarm', range: '250–499' };
  if (count <= 999) return { label: 'Zounds', range: '500–999' };
  return { label: 'Legion', range: '1000+' };
}

// -----------------------------------------------------------------------------
// Creature Ability Human-Readable Descriptions (All 30 Abilities)
// -----------------------------------------------------------------------------

export const CREATURE_ABILITY_INFO: Record<
  CreatureAbilityId,
  { name: string; description: string }
> = {
  undead: {
    name: 'Undead',
    description: 'Immune to Morale, Mind spells, Bless, Curse, and Resurrection; healed by Animate Dead.',
  },
  flying: {
    name: 'Flying',
    description: 'Flies effortlessly over battlefield obstacles, moats, and castle walls.',
  },
  shooter: {
    name: 'Ranged Shooter',
    description: 'Fires ranged volleys while no enemy stands adjacent.',
  },
  no_melee_penalty: {
    name: 'No Melee Penalty',
    description: 'Deals full damage in melee combat despite being a ranged unit.',
  },
  no_obstacle_penalty: {
    name: 'No Obstacle Penalty',
    description: 'Ranged attacks ignore castle wall obstacle damage reduction.',
  },
  no_retaliation: {
    name: 'No Retaliation',
    description: 'Enemies cannot retaliate against this creature’s melee strikes.',
  },
  extra_retaliation: {
    name: 'Two Retaliations',
    description: 'Can retaliate up to twice per combat round.',
  },
  unlimited_retaliation: {
    name: 'Unlimited Retaliations',
    description: 'Retaliates against every single melee attack received each round.',
  },
  double_strike: {
    name: 'Double Strike',
    description: 'Strikes twice in melee combat on every attack.',
  },
  double_shot: {
    name: 'Double Shot',
    description: 'Fires two consecutive ranged volleys per attack.',
  },
  jousting: {
    name: 'Jousting Bonus',
    description: 'Gains +5% attack damage for every hex traversed before striking.',
  },
  immune_to_jousting: {
    name: 'Immune to Jousting',
    description: 'Negates enemy Cavalier & Champion jousting charge bonuses.',
  },
  archangel_resurrect: {
    name: 'Resurrect Allies',
    description: 'Once per battle, permanently resurrects fallen allied creatures.',
  },
  morale_aura: {
    name: 'Morale Aura (+1)',
    description: 'Grants +1 Morale to all living creatures in its army.',
  },
  negative_morale_aura: {
    name: 'Dread Aura (-1)',
    description: 'Reduces enemy living creatures’ Morale by -1.',
  },
  hates_devils: {
    name: 'Hates Devils',
    description: 'Deals 150% damage against Devils and Arch Devils.',
  },
  disease: {
    name: 'Disease',
    description: '20% chance on hit to afflict living targets with -2 Attack & -2 Defense.',
  },
  regenerate_top: {
    name: 'Regenerate',
    description: 'Top creature restores full hit points at the start of its turn.',
  },
  mana_drain: {
    name: 'Mana Drain',
    description: 'Drains 2 Spell Points from the opposing hero at the start of each round.',
  },
  life_drain: {
    name: 'Life Drain',
    description: 'Drains life from living enemies to heal and resurrect fallen Vampires.',
  },
  death_cloud: {
    name: 'Death Cloud',
    description: 'Ranged attack unleashes a toxic cloud harming living units on the target & all 6 adjacent hexes.',
  },
  curse: {
    name: 'Curse Strike',
    description: '20% chance on hit to curse the target, forcing minimum damage.',
  },
  death_blow: {
    name: 'Death Blow',
    description: '20% chance on hit to inflict devastating double damage.',
  },
  aging: {
    name: 'Aging',
    description: '20% chance on hit to halve target maximum HP for 3 rounds.',
  },
  fear: {
    name: 'Fear',
    description: 'Terrifies adjacent living enemies, occasionally causing them to lose their turn.',
  },
  dragon_breath: {
    name: 'Dragon Breath',
    description: 'Melee breath attack strikes both the target hex and the hex directly behind it.',
  },
  magic_immunity: {
    name: 'Magic Immunity',
    description: 'Completely immune to all direct and area spells.',
  },
  spell_immunity_1_3: {
    name: 'Spell Immunity (L1–3)',
    description: 'Immune to all Level 1–3 spells.',
  },
  spell_immunity_1_4: {
    name: 'Spell Immunity (L1–4)',
    description: 'Immune to all Level 1–4 spells.',
  },
  mind_immunity: {
    name: 'Mind Immunity',
    description: 'Immune to Mind spells such as Blind, Berserk, Sorrow, and Forgetfulness.',
  },
};

// -----------------------------------------------------------------------------
// Wisdom Requirement Helpers (Aligned with HoMM III Tier 1-5 Rules)
// -----------------------------------------------------------------------------

export function getRequiredWisdomForTier(tier: SpellTier): SkillLevel | null {
  if (tier <= 2) return null;
  if (tier === 3) return 'basic';
  if (tier === 4) return 'advanced';
  return 'expert';
}

export function formatWisdomRequirementLabel(tier: SpellTier): string {
  const req = getRequiredWisdomForTier(tier);
  if (!req) return 'None (All Heroes)';
  if (req === 'basic') return 'Basic Wisdom';
  if (req === 'advanced') return 'Advanced Wisdom';
  return 'Expert Wisdom';
}

export function formatWisdomShortBadge(tier: SpellTier): string {
  const req = getRequiredWisdomForTier(tier);
  if (!req) return 'No Wisdom';
  if (req === 'basic') return 'Basic Wis.';
  if (req === 'advanced') return 'Adv. Wis.';
  return 'Exp. Wis.';
}

export function heroMeetsWisdomTier(
  hero: HeroState | null | undefined,
  tier: SpellTier,
): boolean {
  const req = getRequiredWisdomForTier(tier);
  if (!req) return true;
  if (!hero) return false;
  const lvl = getHeroSkillMastery(hero, 'wisdom');
  const rank: Record<SkillMastery, number> = {
    none: 0,
    basic: 1,
    advanced: 2,
    expert: 3,
  };
  return rank[lvl] >= rank[req];
}

// -----------------------------------------------------------------------------
// Resource Formatting & Economy Helpers
// -----------------------------------------------------------------------------

export function getCreatureAccentHex(faction: FactionId | 'neutral'): string {
  if (faction === 'neutral') return '#f59e0b';
  return FACTION_META[faction]?.accentHex ?? '#d4af37';
}

export function getTownTierSummary(town: TownState): {
  hallLabel: string;
  fortLabel: string;
  hasGrail: boolean;
  label: string;
} {
  const hallLabel = town.buildings.includes('capitol')
    ? 'Capitol'
    : town.buildings.includes('city_hall')
      ? 'City Hall'
      : town.buildings.includes('town_hall')
        ? 'Town Hall'
        : 'Village Hall';

  const fortLabel = town.buildings.includes('castle')
    ? 'Castle'
    : town.buildings.includes('citadel')
      ? 'Citadel'
      : town.buildings.includes('fort')
        ? 'Fort'
        : 'Unfortified';

  const hasGrail = Boolean(town.hasGrail || town.buildings.includes('grail_building'));
  const base = `${hallLabel} · ${fortLabel}`;
  return {
    hallLabel,
    fortLabel,
    hasGrail,
    label: hasGrail ? `${base} · ★ Grail Monument` : base,
  };
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function canAffordCost(
  treasury: ResourceBundle,
  cost: PartialResourceBundle | undefined,
): boolean {
  if (!cost) return true;
  for (const res of RESOURCE_TYPES) {
    const needed = cost[res] ?? 0;
    if (needed > 0 && (treasury[res] ?? 0) < needed) {
      return false;
    }
  }
  return true;
}

export function getCostEntries(
  cost: PartialResourceBundle | undefined,
): Array<{ resource: ResourceType; amount: number }> {
  if (!cost) return [];
  const entries: Array<{ resource: ResourceType; amount: number }> = [];
  for (const resource of RESOURCE_TYPES) {
    const amount = cost[resource] ?? 0;
    if (amount > 0) {
      entries.push({ resource, amount });
    }
  }
  return entries;
}

export function computePlayerDailyIncome(
  state: GameState,
  playerId: string,
  artifactsById?: Record<string, ArtifactDefinition>,
): ResourceBundle {
  const income = createEmptyResources();
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return income;

  // Towns
  for (const townId of player.townIds) {
    const town = state.towns[townId];
    if (!town) continue;
    if (town.buildings.includes('capitol')) {
      income.gold += TOWN_HALL_DAILY_GOLD.capitol;
    } else if (town.buildings.includes('city_hall')) {
      income.gold += TOWN_HALL_DAILY_GOLD.city_hall;
    } else if (town.buildings.includes('town_hall')) {
      income.gold += TOWN_HALL_DAILY_GOLD.town_hall;
    } else {
      income.gold += TOWN_HALL_DAILY_GOLD.village_hall;
    }
    if (town.hasGrail || town.buildings.includes('grail_building')) {
      income.gold += TOWN_HALL_DAILY_GOLD.grail_building;
    }
    if (town.buildings.includes('resource_silo')) {
      const meta = FACTION_META[town.faction];
      income[meta.resourceSiloResource] += meta.resourceSiloAmount;
    }
  }

  // Mines
  for (const obj of Object.values(state.map.objects)) {
    if (obj.type === 'mine' && obj.ownerId === playerId && obj.data.resourceType) {
      const rt = obj.data.resourceType;
      income[rt] += MINE_DAILY_YIELD[rt] ?? 1;
    }
  }

  // Heroes (Estates skill, resource specialties, daily resource artifacts)
  for (const heroId of player.heroIds) {
    const hero = state.heroes[heroId];
    if (!hero || !hero.alive) continue;
    const estates = hero.secondarySkills.find((s) => s.skillId === 'estates');
    if (estates) {
      income.gold +=
        estates.level === 'expert' ? 500 : estates.level === 'advanced' ? 250 : 125;
    }
    if (hero.specialty.kind === 'resource' && hero.specialty.targetId) {
      const rt = hero.specialty.targetId as ResourceType;
      if (rt in income) {
        income[rt] += hero.specialty.flatBonus ?? (rt === 'gold' ? 350 : 1);
      }
    }
    if (artifactsById) {
      for (const artId of Object.values(hero.equipment)) {
        if (!artId) continue;
        const art = artifactsById[artId];
        if (!art) continue;
        for (const eff of art.effects) {
          if (eff.kind === 'daily_resource' && eff.resource) {
            income[eff.resource] += eff.value;
          }
        }
      }
    }
  }

  return income;
}

// -----------------------------------------------------------------------------
// Hero Stat, Skill & Spell Helpers
// -----------------------------------------------------------------------------

export function getHeroSkillMastery(
  hero: HeroState | null | undefined,
  skillId: SecondarySkillId,
): SkillMastery {
  if (!hero) return 'none';
  const found = hero.secondarySkills.find((s) => s.skillId === skillId);
  return found ? found.level : 'none';
}

export function getHeroEffectiveStats(
  hero: HeroState,
  artifactsById?: Record<string, ArtifactDefinition>,
): { total: PrimaryStats; bonus: PrimaryStats; morale: number; luck: number } {
  const bonus: PrimaryStats = { attack: 0, defense: 0, power: 0, knowledge: 0 };
  let morale = hero.temporaryBonuses?.moraleUntilNextBattle ?? 0;
  let luck = hero.temporaryBonuses?.luckUntilNextBattle ?? 0;

  const leadership = getHeroSkillMastery(hero, 'leadership');
  if (leadership === 'basic') morale += 1;
  else if (leadership === 'advanced') morale += 2;
  else if (leadership === 'expert') morale += 3;

  const luckSkill = getHeroSkillMastery(hero, 'luck');
  if (luckSkill === 'basic') luck += 1;
  else if (luckSkill === 'advanced') luck += 2;
  else if (luckSkill === 'expert') luck += 3;

  if (artifactsById) {
    for (const artId of Object.values(hero.equipment)) {
      if (!artId) continue;
      const art = artifactsById[artId];
      if (!art) continue;
      for (const eff of art.effects) {
        if (eff.kind === 'primary_stat' && eff.stat) {
          bonus[eff.stat] += eff.value;
        } else if (eff.kind === 'morale') {
          morale += eff.value;
        } else if (eff.kind === 'luck') {
          luck += eff.value;
        }
      }
    }
  }

  return {
    total: {
      attack: Math.max(0, hero.stats.attack + bonus.attack),
      defense: Math.max(0, hero.stats.defense + bonus.defense),
      power: Math.max(1, hero.stats.power + bonus.power),
      knowledge: Math.max(1, hero.stats.knowledge + bonus.knowledge),
    },
    bonus,
    morale: Math.max(-3, Math.min(3, morale)),
    luck: Math.max(-3, Math.min(3, luck)),
  };
}

export function getHeroXpProgress(hero: HeroState): {
  currentLevelXp: number;
  nextLevelXp: number;
  pct: number;
} {
  const currentLevelXp = getXpForLevel(hero.level);
  const nextLevelXp = getXpForLevel(hero.level + 1);
  const span = Math.max(1, nextLevelXp - currentLevelXp);
  const pct = Math.max(0, Math.min(100, ((hero.xp - currentLevelXp) / span) * 100));
  return { currentLevelXp, nextLevelXp, pct };
}

export function getSpellMasteryForHero(
  hero: HeroState | null | undefined,
  spell: SpellDefinition,
): SkillMastery {
  const skillMap: Record<SpellDefinition['school'], SecondarySkillId> = {
    air: 'air_magic',
    earth: 'earth_magic',
    fire: 'fire_magic',
    water: 'water_magic',
  };
  return getHeroSkillMastery(hero, skillMap[spell.school]);
}

export function humanizeId(id: string): string {
  return id
    .split('_')
    .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

// -----------------------------------------------------------------------------
// Crisp SVG Resource & Faction Emblems (Zero External Image Failures)
// -----------------------------------------------------------------------------

export const ResourceSvgIcon: React.FC<{
  type: ResourceType;
  size?: number;
}> = ({ type, size = 16 }) => {
  const iconSrc = getResourceIconUrl(type);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [iconSrc]);

  if (iconSrc && !imgFailed) {
    return (
      <img
        src={iconSrc}
        alt={RESOURCE_META[type].label}
        width={size}
        height={size}
        draggable={false}
        onError={() => setImgFailed(true)}
        style={{
          width: size,
          height: size,
          objectFit: 'cover',
          borderRadius: Math.max(3, Math.round(size * 0.22)),
          border: '1px solid rgba(212, 175, 55, 0.36)',
          background: '#0c0f1a',
          flexShrink: 0,
          display: 'inline-block',
        }}
      />
    );
  }

  const color = RESOURCE_META[type].color;
  switch (type) {
    case 'gold':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <defs>
            <radialGradient id="res-gold-g" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fff3b0" />
              <stop offset="55%" stopColor="#f5c542" />
              <stop offset="100%" stopColor="#9a6f14" />
            </radialGradient>
          </defs>
          <circle cx="10" cy="10" r="8" fill="url(#res-gold-g)" stroke="#fef08a" strokeWidth="1.2" />
          <circle cx="10" cy="10" r="5" fill="none" stroke="#7c5308" strokeWidth="1" opacity="0.7" />
        </svg>
      );
    case 'wood':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <rect x="2.5" y="10.5" width="15" height="5" rx="2.2" fill="#854d0e" stroke="#d97706" strokeWidth="1" />
          <rect x="4" y="5" width="12" height="5" rx="2.2" fill="#a16207" stroke="#f59e0b" strokeWidth="1" />
          <circle cx="14.5" cy="7.5" r="1.4" fill="#fde68a" />
          <circle cx="15.5" cy="13" r="1.4" fill="#fde68a" />
        </svg>
      );
    case 'ore':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="4,15 2,9 7,4 14,5 18,10 15,16" fill="#64748b" stroke="#cbd5e1" strokeWidth="1.2" />
          <polygon points="7,4 14,5 11,10 5,9" fill="#94a3b8" />
        </svg>
      );
    case 'mercury':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <path d="M8 3h4v3l3.5 5.5A4.5 4.5 0 0 1 11.7 18H8.3a4.5 4.5 0 0 1-3.8-6.5L8 6V3z" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="1.2" />
          <circle cx="9.2" cy="12.5" r="2.2" fill="#f8fafc" opacity="0.85" />
        </svg>
      );
    case 'sulfur':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="3,16 7,6 11,10 14,4 17,16" fill="#ca8a04" stroke="#fde047" strokeWidth="1.2" />
          <polygon points="7,6 11,10 8,16 4,16" fill="#facc15" opacity="0.85" />
        </svg>
      );
    case 'crystal':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="10,2 15,7 13,18 7,18 5,7" fill="#dc2626" stroke="#fca5a5" strokeWidth="1.2" />
          <polygon points="10,2 12,8 10,17 7,8" fill="#f87171" opacity="0.7" />
        </svg>
      );
    case 'gems':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="5,4 15,4 18,9 10,17 2,9" fill="#0284c7" stroke="#7dd3fc" strokeWidth="1.2" />
          <polygon points="6,5 14,5 10,15" fill="#38bdf8" opacity="0.7" />
        </svg>
      );
    default:
      return (
        <span
          style={{
            display: 'inline-block',
            width: size,
            height: size,
            borderRadius: '50%',
            background: color,
          }}
        />
      );
  }
};

export const FactionCrestSvg: React.FC<{
  faction: FactionId;
  size?: number;
}> = ({ faction, size = 24 }) => {
  const crestUrl = getFactionCrestUrl(faction);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [crestUrl]);

  if (crestUrl && !imgFailed) {
    return (
      <img
        src={crestUrl}
        alt={`${FACTION_META[faction]?.name ?? faction} crest`}
        width={size}
        height={size}
        draggable={false}
        onError={() => setImgFailed(true)}
        style={{
          width: size,
          height: size,
          objectFit: 'contain',
          flexShrink: 0,
          display: 'inline-block',
          filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.72))',
        }}
      />
    );
  }

  if (faction === 'castle') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M16 2 L27 6 V15 C27 22.5 22 27.5 16 30 C10 27.5 5 22.5 5 15 V6 Z"
          fill="#1e3a8a"
          stroke="#f7dc84"
          strokeWidth="2"
        />
        <path d="M16 7 L19.5 15 L16 23 L12.5 15 Z" fill="#f7dc84" />
        <path d="M10 13 H22" stroke="#f7dc84" strokeWidth="2" />
      </svg>
    );
  }
  if (faction === 'rampart') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M16 2 L27 6 V15 C27 22.5 22 27.5 16 30 C10 27.5 5 22.5 5 15 V6 Z"
          fill="#143d24"
          stroke="#4ade80"
          strokeWidth="2"
        />
        <path d="M16 6 L22 17 H17.5 L20.5 24 H11.5 L14.5 17 H10 Z" fill="#86efac" />
      </svg>
    );
  }
  if (faction === 'tower') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M16 2 L27 6 V15 C27 22.5 22 27.5 16 30 C10 27.5 5 22.5 5 15 V6 Z"
          fill="#1e2948"
          stroke="#7dd3fc"
          strokeWidth="2"
        />
        <path d="M16 6 L21 15 L16 24 L11 15 Z" fill="#bae6fd" />
        <circle cx="16" cy="15" r="2.2" fill="#0284c7" />
      </svg>
    );
  }
  if (faction === 'inferno') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M16 2 L27 6 V15 C27 22.5 22 27.5 16 30 C10 27.5 5 22.5 5 15 V6 Z"
          fill="#3b0d0c"
          stroke="#fb923c"
          strokeWidth="2"
        />
        <path
          d="M16 6 C18.5 11 22 13.5 21 19 C20 22.5 17.8 24.5 16 25 C14.2 24.5 12 22.5 11 19 C10 13.5 13.5 11 16 6 Z"
          fill="#fdba74"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M16 2 L27 6 V15 C27 22.5 22 27.5 16 30 C10 27.5 5 22.5 5 15 V6 Z"
        fill="#1e1233"
        stroke="#4ade80"
        strokeWidth="2"
      />
      <circle cx="16" cy="14" r="5.5" fill="#d1fae5" opacity="0.9" />
      <circle cx="14" cy="13.5" r="1.3" fill="#0f172a" />
      <circle cx="18" cy="13.5" r="1.3" fill="#0f172a" />
      <rect x="13.5" y="19" width="5" height="3.5" rx="1" fill="#a7f3d0" />
    </svg>
  );
};

// -----------------------------------------------------------------------------
// Portrait / Icon Renderer Helper with Graceful Illustrated -> Procedural Fallback
// -----------------------------------------------------------------------------

export interface UiAssetResolver {
  getCreaturePortraitUrl?: (creatureId: CreatureId) => string;
  getCreatureFallbackUrl?: (creatureId: CreatureId) => string;
  getHeroPortraitUrl?: (templateId: string, faction: FactionId) => string;
  getHeroFallbackUrl?: (templateId: string, faction: FactionId) => string;
  getArtifactIconUrl?: (artifactId: string) => string;
  getSpellIconUrl?: (spellId: string) => string;
  getBuildingIconUrl?: (buildingId: string, faction: FactionId) => string;
  getSecondarySkillIconUrl?: (skillId: SecondarySkillId, level?: SkillLevel) => string;
  getResourceIconUrl?: (resource: ResourceType) => string;
}

export const SafePortraitImg: React.FC<{
  src?: string;
  fallbackSrc?: string;
  alt: string;
  size: number;
  fallbackLabel?: string;
  accent?: string;
  rounded?: number;
}> = ({ src, fallbackSrc, alt, size, fallbackLabel, accent = '#d4af37', rounded = 6 }) => {
  const [activeSrc, setActiveSrc] = useState<string | undefined>(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src);
    setFailed(false);
  }, [src]);

  if (activeSrc && !failed) {
    return (
      <img
        src={activeSrc}
        alt={alt}
        width={size}
        height={size}
        draggable={false}
        onError={() => {
          if (fallbackSrc && activeSrc !== fallbackSrc) {
            setActiveSrc(fallbackSrc);
          } else {
            setFailed(true);
          }
        }}
        style={{
          width: size,
          height: size,
          aspectRatio: '1 / 1',
          objectFit: 'cover',
          objectPosition: 'center',
          borderRadius: rounded,
          border: `1px solid ${accent}88`,
          boxShadow: 'inset 0 0 0 1px rgba(0, 0, 0, 0.45)',
          background: '#0d101b',
          flexShrink: 0,
          display: 'block',
        }}
      />
    );
  }
  const initials = (fallbackLabel ?? alt)
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: rounded,
        border: `1px solid ${accent}88`,
        background: `radial-gradient(circle at 30% 25%, ${accent}44, #101320 80%)`,
        color: '#f3ead3',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'var(--font-display)',
        fontWeight: 700,
        fontSize: Math.max(10, Math.floor(size * 0.36)),
        flexShrink: 0,
      }}
    >
      {initials || '?'}
    </div>
  );
};
