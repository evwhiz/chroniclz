import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Crown,
  Dices,
  FolderOpen,
  Info,
  Layers,
  Play,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DIFFICULTY_CONFIGS,
  DIFFICULTY_ORDER,
  FACTIONS,
  FACTION_META,
  MAP_SIZE_CONFIGS,
  MAP_SIZE_ORDER,
  PLAYER_COLORS,
  PLAYER_COLOR_HEX,
  RESOURCE_SCARCITY_CONFIGS,
  RESOURCE_SCARCITY_ORDER,
  type AudioSettings,
  type CreatureDefinition,
  type CreatureId,
  type DifficultyId,
  type FactionId,
  type HeroTemplate,
  type MapSizeId,
  type NewGameConfig,
  type NewGamePlayerConfig,
  type PlayerColor,
  type ResourceScarcityId,
  type SecondarySkillDefinition,
  type SecondarySkillId,
  type SpellDefinition,
  type SpellId,
} from '../core';
import {
  CREATURES,
  HERO_LIST,
  SECONDARY_SKILLS,
  SPELLS,
  getFactionHeroes,
} from '../data';
import {
  FactionCrestSvg,
  ResourceSvgIcon,
  SafePortraitImg,
  formatNumber,
  humanizeId,
  type UiAssetResolver,
} from './uiHelpers';
import { getHomeScreenBackdropUrl } from '../renderer';
import { CreatureTooltipBody, RichTooltip, SpellTooltipBody } from './RichTooltip';

export interface StartScreenProps {
  onStartGame: (config: NewGameConfig) => void;
  onOpenLoadGame: () => void;
  onOpenHallOfFame: () => void;
  saveCount?: number;
  audioSettings?: AudioSettings;
  assets?: UiAssetResolver;
  onToggleMute?: () => void;
  onPlayClick?: () => void;
}

const FACTION_DEFAULT_NAMES: Record<FactionId, string[]> = {
  castle: [
    'Lord Roland',
    'Lady Catherine',
    'Sir Christian',
    'Lady Valeska',
    'Sir Orrin',
    'Sir Edric',
    'Captain Sylvia',
    'Lady Adela',
  ],
  necropolis: [
    'Sandro the Lich',
    'Lord Vokial',
    'Lord Clavius',
    'Lady Isra',
    'Straker',
    'Moandor',
    'Charna',
    'Tamika',
  ],
  rampart: [
    'Mephala',
    'Ivor',
    'Kyrre',
    'Ufretin',
    'Gem',
    'Elleshar',
    'Coronius',
    'Uland',
  ],
  tower: [
    'Solmyr',
    'Fafner',
    'Neela',
    'Josephine',
    'Torosar',
    'Theodorus',
    'Astral',
    'Cyra',
  ],
  inferno: [
    'Calh',
    'Fiona',
    'Marius',
    'Rashka',
    'Xarfax',
    'Zydar',
    'Ayden',
    'Ash',
  ],
};

const ALL_DEFAULT_NAME_SET = new Set<string>([
  ...FACTION_DEFAULT_NAMES.castle,
  ...FACTION_DEFAULT_NAMES.necropolis,
  ...FACTION_DEFAULT_NAMES.rampart,
  ...FACTION_DEFAULT_NAMES.tower,
  ...FACTION_DEFAULT_NAMES.inferno,
]);

function pickFactionDefaultName(faction: FactionId, index: number, usedNames?: Set<string>): string {
  const pool = FACTION_DEFAULT_NAMES[faction];
  if (usedNames) {
    const unused = pool.find((n) => !usedNames.has(n));
    if (unused) return unused;
  }
  return pool[index % pool.length] ?? `${FACTION_META[faction].name} Lord ${index + 1}`;
}

function pickDefaultHeroForFaction(
  faction: FactionId,
  usedHeroIds: Set<string>,
): string | undefined {
  const factionHeroes = getFactionHeroes(faction);
  const free = factionHeroes.find((h) => !usedHeroIds.has(h.id));
  return free?.id ?? factionHeroes[0]?.id;
}

const AMBIENT_EMBERS = [
  { left: '8%', size: 3, dur: '11s', delay: '0s' },
  { left: '16%', size: 4, dur: '14s', delay: '2.4s' },
  { left: '25%', size: 2.5, dur: '10s', delay: '1.1s' },
  { left: '34%', size: 3.5, dur: '13s', delay: '4.2s' },
  { left: '46%', size: 3, dur: '12s', delay: '0.7s' },
  { left: '58%', size: 4, dur: '15s', delay: '3.1s' },
  { left: '68%', size: 2.5, dur: '9.5s', delay: '5.0s' },
  { left: '77%', size: 3.5, dur: '13.5s', delay: '1.8s' },
  { left: '86%', size: 3, dur: '11.5s', delay: '3.8s' },
  { left: '93%', size: 4, dur: '14.5s', delay: '0.4s' },
];

function makeInitialPlayers(count: number): NewGamePlayerConfig[] {
  const players: NewGamePlayerConfig[] = [];
  const usedNames = new Set<string>();
  const usedHeroes = new Set<string>();
  for (let i = 0; i < count; i++) {
    const faction: FactionId = FACTIONS[i % FACTIONS.length];
    const color: PlayerColor = PLAYER_COLORS[i % PLAYER_COLORS.length];
    const name = pickFactionDefaultName(faction, i, usedNames);
    usedNames.add(name);
    const heroId = pickDefaultHeroForFaction(faction, usedHeroes);
    if (heroId) usedHeroes.add(heroId);
    players.push({
      name,
      color,
      faction,
      type: i === 0 ? 'human' : 'ai',
      team: i,
      startingHeroTemplateId: heroId,
    });
  }
  return players;
}

function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

// -----------------------------------------------------------------------------
// Faction 8-Hero Gallery + Full Pre-Game Hero Analysis Inspector
// -----------------------------------------------------------------------------

interface HeroGalleryInspectorProps {
  faction: FactionId;
  selectedHeroId?: string;
  takenHeroIds: Set<string>;
  assets?: UiAssetResolver;
  creaturesById: Record<CreatureId, CreatureDefinition>;
  skillsById: Record<SecondarySkillId, SecondarySkillDefinition>;
  spellsById: Record<SpellId, SpellDefinition>;
  onSelectHero: (heroId: string | undefined) => void;
}

const HeroGalleryInspector: React.FC<HeroGalleryInspectorProps> = ({
  faction,
  selectedHeroId,
  takenHeroIds,
  assets,
  creaturesById,
  skillsById,
  spellsById,
  onSelectHero,
}) => {
  const factionHeroes = useMemo(() => getFactionHeroes(faction), [faction]);
  const [hoveredHeroId, setHoveredHeroId] = useState<string | null>(null);
  const accent = FACTION_META[faction].accentHex;

  const inspectedHero: HeroTemplate | null = useMemo(() => {
    const id = hoveredHeroId ?? selectedHeroId;
    if (id) {
      const found = factionHeroes.find((h) => h.id === id);
      if (found) return found;
    }
    return factionHeroes[0] ?? null;
  }, [hoveredHeroId, selectedHeroId, factionHeroes]);

  const startsWithSpellbook = Boolean(
    inspectedHero &&
      (inspectedHero.startingSpells.length > 0 ||
        inspectedHero.heroClass === 'cleric' ||
        inspectedHero.heroClass === 'necromancer' ||
        inspectedHero.heroClass === 'druid' ||
        inspectedHero.heroClass === 'wizard' ||
        inspectedHero.heroClass === 'heretic'),
  );

  return (
    <div
      style={{
        padding: 12,
        borderRadius: 10,
        background: 'rgba(9, 12, 20, 0.9)',
        border: `1px solid ${accent}55`,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 0.95fr) minmax(0, 1.15fr)',
        gap: 12,
      }}
    >
      {/* Left: 8-Hero Portrait Grid + Random */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div className="hud-section-header" style={{ marginBottom: 0 }}>
          <span>{FACTION_META[faction].name} Roster (8 Heroes)</span>
          <button
            type="button"
            className={`hud-icon-btn ${!selectedHeroId ? 'active' : ''}`}
            style={{ height: 22, padding: '0 7px', fontSize: '0.66rem' }}
            onClick={() => onSelectHero(undefined)}
          >
            <Dices size={11} />
            Random
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 6,
          }}
        >
          {factionHeroes.map((h) => {
            const isSelected = selectedHeroId === h.id;
            const isTaken = takenHeroIds.has(h.id) && !isSelected;
            return (
              <button
                key={h.id}
                type="button"
                disabled={isTaken}
                onMouseEnter={() => setHoveredHeroId(h.id)}
                onMouseLeave={() => setHoveredHeroId(null)}
                onClick={() => onSelectHero(h.id)}
                style={{
                  padding: 4,
                  borderRadius: 7,
                  background: isSelected
                    ? `${accent}26`
                    : 'rgba(255,255,255,0.035)',
                  border: `1px solid ${
                    isSelected
                      ? '#f7dc84'
                      : isTaken
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(212,175,55,0.22)'
                  }`,
                  boxShadow: isSelected ? `0 0 12px ${accent}44` : 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                  opacity: isTaken ? 0.38 : 1,
                }}
              >
                <SafePortraitImg
                  src={assets?.getHeroPortraitUrl?.(h.id, h.faction)}
                  fallbackSrc={assets?.getHeroFallbackUrl?.(h.id, h.faction)}
                  alt={h.name}
                  size={48}
                  accent={isSelected ? '#f7dc84' : accent}
                  rounded={6}
                />
                <span
                  style={{
                    fontSize: '0.64rem',
                    fontWeight: 600,
                    color: isSelected ? 'var(--gold-bright)' : 'var(--text-parchment)',
                    maxWidth: '100%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {h.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Full Pre-Game Hero Analysis Inspector */}
      {inspectedHero && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            paddingLeft: 10,
            borderLeft: '1px solid rgba(212,175,55,0.2)',
          }}
        >
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <SafePortraitImg
              src={assets?.getHeroPortraitUrl?.(inspectedHero.id, inspectedHero.faction)}
              fallbackSrc={assets?.getHeroFallbackUrl?.(inspectedHero.id, inspectedHero.faction)}
              alt={inspectedHero.name}
              size={66}
              accent={accent}
              rounded={9}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong className="font-display" style={{ fontSize: '0.96rem', color: 'var(--gold-bright)' }}>
                  {inspectedHero.name}
                </strong>
                <span
                  className="pill-badge"
                  style={{ background: `${accent}22`, color: accent }}
                >
                  {humanizeId(inspectedHero.heroClass)}
                </span>
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                {inspectedHero.title}
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 9,
                  fontSize: '0.72rem',
                  color: 'var(--text-parchment)',
                  marginTop: 4,
                }}
              >
                <span>Atk <strong>{inspectedHero.startingStats.attack}</strong></span>
                <span>Def <strong>{inspectedHero.startingStats.defense}</strong></span>
                <span>Pow <strong>{inspectedHero.startingStats.power}</strong></span>
                <span>Knw <strong>{inspectedHero.startingStats.knowledge}</strong></span>
              </div>
            </div>
          </div>

          {/* Specialty */}
          <div
            style={{
              padding: '5px 8px',
              borderRadius: 6,
              background: 'rgba(212,175,55,0.08)',
              border: '1px solid rgba(212,175,55,0.24)',
              fontSize: '0.71rem',
            }}
          >
            <strong style={{ color: 'var(--gold-bright)' }}>
              Specialty — {inspectedHero.specialty.label}:
            </strong>{' '}
            <span style={{ color: 'var(--text-primary)' }}>
              {inspectedHero.specialty.description}
            </span>
          </div>

          {/* Starting Skills & Spells */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {inspectedHero.startingSkills.map((sk) => {
              const def = skillsById[sk.skillId];
              return (
                <RichTooltip
                  key={sk.skillId}
                  content={def ? `${def.name} (${sk.level}): ${def.descriptions[sk.level]}` : null}
                >
                  <span
                    className="pill-badge"
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(212,175,55,0.28)',
                      color: 'var(--text-parchment)',
                      padding: '2px 7px 2px 3px',
                    }}
                  >
                    <SafePortraitImg
                      src={assets?.getSecondarySkillIconUrl?.(sk.skillId, sk.level)}
                      alt={def?.name ?? sk.skillId}
                      size={18}
                      rounded={4}
                    />
                    <span>
                      {humanizeId(sk.level)} {def?.name ?? humanizeId(sk.skillId)}
                    </span>
                  </span>
                </RichTooltip>
              );
            })}

            {inspectedHero.startingSpells.length > 0 ? (
              inspectedHero.startingSpells.map((spId) => {
                const sp = spellsById[spId];
                if (!sp) return null;
                return (
                  <RichTooltip
                    key={spId}
                    content={<SpellTooltipBody spell={sp} assets={assets} />}
                  >
                    <span
                      className="pill-badge"
                      style={{
                        background: 'rgba(56, 189, 248, 0.14)',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        color: '#bae6fd',
                        padding: '2px 7px 2px 3px',
                      }}
                    >
                      <SafePortraitImg
                        src={assets?.getSpellIconUrl?.(spId)}
                        alt={sp.name}
                        size={18}
                        rounded={4}
                      />
                      <span>{sp.name}</span>
                    </span>
                  </RichTooltip>
                );
              })
            ) : (
              <span
                className="pill-badge"
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  color: startsWithSpellbook ? '#93c5fd' : 'var(--text-muted)',
                }}
              >
                <BookOpen size={11} />
                {startsWithSpellbook ? 'Has Spellbook' : 'No Starting Spellbook'}
              </span>
            )}
          </div>

          {/* Starting Army */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.67rem', color: 'var(--gold-primary)', textTransform: 'uppercase' }}>
              Starting Army:
            </span>
            {inspectedHero.startingArmy.map((slot, idx) => {
              const cr = creaturesById[slot.creatureId];
              if (!cr) return null;
              return (
                <RichTooltip
                  key={idx}
                  content={<CreatureTooltipBody creature={cr} count={slot.count} assets={assets} />}
                >
                  <span
                    className="pill-badge"
                    style={{
                      background: 'rgba(255,255,255,0.05)',
                      border: '1px solid rgba(212,175,55,0.26)',
                      color: 'var(--text-parchment)',
                      padding: '2px 7px 2px 3px',
                    }}
                  >
                    <SafePortraitImg
                      src={assets?.getCreaturePortraitUrl?.(slot.creatureId)}
                      fallbackSrc={assets?.getCreatureFallbackUrl?.(slot.creatureId)}
                      alt={cr.name}
                      size={20}
                      rounded={4}
                    />
                    <span>
                      {slot.count} {cr.pluralName}
                    </span>
                  </span>
                </RichTooltip>
              );
            })}
          </div>

          {/* Biography */}
          <div
            className="font-serif"
            style={{
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.35,
            }}
          >
            {inspectedHero.biography}
          </div>
        </div>
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
// Main StartScreen Component
// -----------------------------------------------------------------------------

export const StartScreen: React.FC<StartScreenProps> = ({
  onStartGame,
  onOpenLoadGame,
  onOpenHallOfFame,
  saveCount = 0,
  audioSettings,
  assets,
  onToggleMute,
  onPlayClick,
}) => {
  const [view, setView] = useState<'landing' | 'rmg'>('landing');

  // Quick-Start ("Shattered Crown") hero & faction selection
  const [starterFaction, setStarterFaction] = useState<FactionId>('castle');
  const [starterHeroId, setStarterHeroId] = useState<string | undefined>('orrin');
  const [starterGalleryOpen, setStarterGalleryOpen] = useState(false);

  // Quick-start & RMG shared settings
  const [mapSize, setMapSize] = useState<MapSizeId>('medium');
  const [hasUnderground, setHasUnderground] = useState(true);
  const [difficulty, setDifficulty] = useState<DifficultyId>('intermediate');
  const [resourceScarcity, setResourceScarcity] = useState<ResourceScarcityId>('ample');
  const [grailVictoryEnabled, setGrailVictoryEnabled] = useState(true);
  const [seed, setSeed] = useState<number>(() => randomSeed());
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [players, setPlayers] = useState<NewGamePlayerConfig[]>(() => makeInitialPlayers(2));
  const [editingHeroPlayerIdx, setEditingHeroPlayerIdx] = useState<number | null>(null);
  const [hoveredDifficulty, setHoveredDifficulty] = useState<DifficultyId | null>(null);

  const activeDifficultyInfo = DIFFICULTY_CONFIGS[hoveredDifficulty ?? difficulty];
  const activeScarcityInfo = RESOURCE_SCARCITY_CONFIGS[resourceScarcity];

  const heroById = useMemo(() => {
    const map: Record<string, HeroTemplate> = {};
    for (const h of HERO_LIST) map[h.id] = h;
    return map;
  }, []);

  const handlePlayerCountChange = (nextCount: number) => {
    const clamped = Math.max(2, Math.min(8, nextCount));
    setPlayerCount(clamped);
    setEditingHeroPlayerIdx((curr) => (curr !== null && curr >= clamped ? null : curr));
    setPlayers((prev) => {
      if (prev.length === clamped) return prev;
      if (prev.length > clamped) return prev.slice(0, clamped);
      const next = [...prev];
      const usedColors = new Set(next.map((p) => p.color));
      const usedNames = new Set(next.map((p) => p.name));
      const usedHeroes = new Set(
        next
          .map((p) => p.startingHeroTemplateId)
          .filter((id): id is string => Boolean(id)),
      );
      for (let i = prev.length; i < clamped; i++) {
        const nextColor =
          PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
          PLAYER_COLORS[i % PLAYER_COLORS.length];
        usedColors.add(nextColor);
        const faction: FactionId = FACTIONS[i % FACTIONS.length];
        const name = pickFactionDefaultName(faction, i, usedNames);
        usedNames.add(name);
        const heroId = pickDefaultHeroForFaction(faction, usedHeroes);
        if (heroId) usedHeroes.add(heroId);
        next.push({
          name,
          color: nextColor,
          faction,
          type: 'ai',
          team: i,
          startingHeroTemplateId: heroId,
        });
      }
      return next;
    });
  };

  const updatePlayer = (index: number, patch: Partial<NewGamePlayerConfig>) => {
    setPlayers((prev) => {
      const usedNames = new Set(prev.filter((_, i) => i !== index).map((p) => p.name));
      const usedHeroes = new Set(
        prev
          .filter((_, i) => i !== index)
          .map((p) => p.startingHeroTemplateId)
          .filter((id): id is string => Boolean(id)),
      );
      return prev.map((p, idx) => {
        if (idx !== index) return p;
        const next = { ...p, ...patch };
        // Auto-sync faction-appropriate default name & default hero when switching factions!
        if (patch.faction && patch.faction !== p.faction) {
          if (ALL_DEFAULT_NAME_SET.has(p.name)) {
            next.name = pickFactionDefaultName(patch.faction, idx, usedNames);
          }
          next.startingHeroTemplateId = pickDefaultHeroForFaction(patch.faction, usedHeroes);
        }
        return next;
      });
    });
  };

  const humanCount = useMemo(
    () => players.filter((p) => p.type === 'human').length,
    [players],
  );

  const starterEnemyFaction: FactionId =
    starterFaction === 'castle' ? 'necropolis' : 'castle';

  const starterBannerColorMap: Record<FactionId, PlayerColor> = {
    castle: 'blue',
    necropolis: 'purple',
    rampart: 'green',
    tower: 'teal',
    inferno: 'orange',
  };

  const handleQuickStartStarter = () => {
    onPlayClick?.();
    const enemyFaction = starterEnemyFaction;
    const enemyHeroId = getFactionHeroes(enemyFaction)[0]?.id;
    const starterConfig: NewGameConfig = {
      mapTemplate: 'starter_balanced',
      mapSize: 'small',
      hasUnderground: true,
      seed: 19990303,
      difficulty,
      resourceScarcity,
      grailVictoryEnabled: true,
      players: [
        {
          name: pickFactionDefaultName(starterFaction, 0),
          color: starterBannerColorMap[starterFaction],
          faction: starterFaction,
          type: 'human',
          team: 0,
          startingHeroTemplateId: starterHeroId,
        },
        {
          name: pickFactionDefaultName(enemyFaction, 0),
          color: 'red',
          faction: enemyFaction,
          type: 'ai',
          team: 1,
          startingHeroTemplateId: enemyHeroId,
        },
      ],
    };
    onStartGame(starterConfig);
  };

  const handleLaunchRmg = () => {
    onPlayClick?.();
    const sanitizedPlayers = players.map((p, idx) => ({
      ...p,
      name: p.name.trim() || pickFactionDefaultName(p.faction, idx),
    }));
    if (!sanitizedPlayers.some((p) => p.type === 'human')) {
      sanitizedPlayers[0] = { ...sanitizedPlayers[0], type: 'human' };
    }
    onStartGame({
      mapTemplate: 'random_generated',
      mapSize,
      hasUnderground,
      seed: Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : randomSeed(),
      difficulty,
      resourceScarcity,
      grailVictoryEnabled,
      players: sanitizedPlayers,
    });
  };

  const starterHeroDef = starterHeroId ? heroById[starterHeroId] : null;

  return (
    <div
      className="start-screen-bg"
      style={
        { '--home-screen-bg': `url('${getHomeScreenBackdropUrl()}')` } as React.CSSProperties
      }
    >
      {/* Subtle floating ember motes */}
      <div className="chroniclz-embers-layer" aria-hidden="true">
        {AMBIENT_EMBERS.map((e, i) => (
          <span
            key={i}
            className="chroniclz-ember"
            style={{
              left: e.left,
              width: e.size,
              height: e.size,
              animationDuration: e.dur,
              animationDelay: e.delay,
            }}
          />
        ))}
      </div>

      {/* Subtle top-right audio control */}
      {audioSettings && onToggleMute && (
        <div style={{ position: 'fixed', top: 14, right: 16, zIndex: 20 }}>
          <RichTooltip
            content={
              <span>
                {audioSettings.muted
                  ? 'Click to unmute Chroniclz orchestral & lo-fi soundtrack'
                  : 'Click to mute soundtrack & sound effects'}
              </span>
            }
          >
            <button
              type="button"
              className="hud-icon-btn hud-glass"
              onClick={() => {
                onPlayClick?.();
                onToggleMute();
              }}
            >
              {audioSettings.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              <span>{audioSettings.muted ? 'Muted' : 'Audio On'}</span>
            </button>
          </RichTooltip>
        </div>
      )}

      {view === 'landing' ? (
        <div
          style={{
            position: 'relative',
            zIndex: 5,
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '22px 20px',
            gap: 16,
          }}
        >
          {/* Animated Dark-Fantasy Crest */}
          <div
            className="start-crest-glow"
            style={{
              width: 92,
              height: 92,
              borderRadius: '50%',
              border: '2px solid rgba(247, 220, 132, 0.78)',
              background:
                'radial-gradient(circle at 50% 35%, rgba(212, 175, 55, 0.3), rgba(12, 15, 26, 0.96) 72%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
            }}
          >
            <svg width="62" height="62" viewBox="0 0 80 80" aria-hidden="true">
              <defs>
                <linearGradient id="crest-gold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff3b0" />
                  <stop offset="50%" stopColor="#d4af37" />
                  <stop offset="100%" stopColor="#855d12" />
                </linearGradient>
              </defs>
              <path
                d="M16 62 L62 16 M64 62 L18 16"
                stroke="url(#crest-gold)"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <path
                d="M40 12 L62 20 V38 C62 54 52 64 40 70 C28 64 18 54 18 38 V20 Z"
                fill="#12172a"
                stroke="url(#crest-gold)"
                strokeWidth="3"
              />
              <path d="M40 15 V66" stroke="rgba(247,220,132,0.45)" strokeWidth="1.5" />
              <path d="M27 26 L36 33 L32 48 L24 41 Z" fill="#3b82f6" opacity="0.88" />
              <path d="M53 26 L44 33 L48 48 L56 41 Z" fill="#4ade80" opacity="0.85" />
              <path d="M28 24 L33 15 L40 21 L47 15 L52 24 Z" fill="url(#crest-gold)" />
            </svg>
          </div>

          {/* Brand Title Block */}
          <div style={{ textAlign: 'center', maxWidth: 680 }}>
            <div className="chroniclz-plaque" style={{ fontSize: '0.72rem', marginBottom: 8 }}>
              <Sparkles size={12} />
              <span>HD Turn-Based Fantasy Strategy</span>
              <Sparkles size={12} />
            </div>
            <h1
              style={{
                fontSize: 'clamp(2.2rem, 4.4vw, 3.6rem)',
                fontWeight: 700,
                letterSpacing: '0.14em',
                background:
                  'linear-gradient(180deg, #fff9dc 0%, #f1ca5a 48%, #9b731d 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter: 'drop-shadow(0 4px 18px rgba(0, 0, 0, 0.85))',
                lineHeight: 1.08,
              }}
            >
              CHRONICLZ
            </h1>
            <p
              className="font-serif"
              style={{
                margin: '8px auto 0',
                fontSize: '1.02rem',
                color: '#dfd8c7',
                textShadow: '0 2px 10px rgba(0,0,0,0.85)',
                maxWidth: 620,
              }}
            >
              Command Castle, Necropolis, Rampart, Tower, or Inferno heroes across sunlit
              highlands, enchanted forests, arcane snow peaks, volcanic wastelands, and aurora caverns.
            </p>
          </div>

          {/* Primary Royal Obsidian Action Card */}
          <div
            className="hud-glass-strong"
            style={{
              width: '100%',
              maxWidth: starterGalleryOpen ? 840 : 730,
              borderRadius: 14,
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              transition: 'max-width 200ms ease',
            }}
          >
            {/* Quick-start Balanced Starter Map CTA */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '12px 14px',
                borderRadius: 10,
                background:
                  'linear-gradient(135deg, rgba(212, 175, 55, 0.16) 0%, rgba(37, 99, 235, 0.12) 50%, rgba(74, 222, 128, 0.09) 100%)',
                border: '1px solid rgba(247, 220, 132, 0.48)',
              }}
            >
              <div style={{ flex: '1 1 280px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Crown size={16} color="#f7dc84" />
                  <span
                    className="font-display"
                    style={{
                      fontSize: '0.98rem',
                      fontWeight: 700,
                      color: 'var(--gold-bright)',
                    }}
                  >
                    Shattered Crown
                  </span>
                  <span
                    className="pill-badge"
                    style={{
                      background: 'rgba(212, 175, 55, 0.2)',
                      color: 'var(--gold-bright)',
                      border: '1px solid rgba(212, 175, 55, 0.4)',
                    }}
                  >
                    Balanced Starter Map
                  </span>
                </div>
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    marginTop: 4,
                  }}
                >
                  {FACTION_META[starterFaction].name} vs. {FACTION_META[starterEnemyFaction].name} •
                  Surface &amp; Underground • Inner Sea, Obelisks, Grail &amp; Dragon Utopia
                </div>
              </div>
              <button
                type="button"
                className="homm-btn homm-btn-primary"
                style={{ padding: '10px 18px', fontSize: '0.86rem' }}
                onClick={handleQuickStartStarter}
              >
                <Play size={15} fill="currentColor" />
                Quick Start
              </button>
            </div>

            {/* Quick Start Faction + Starting Hero Selector Pill */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                padding: '8px 10px',
                borderRadius: 9,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(212,175,55,0.22)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                {FACTIONS.map((f) => {
                  const active = starterFaction === f;
                  const meta = FACTION_META[f];
                  return (
                    <RichTooltip
                      key={f}
                      content={`${meta.name} — ${meta.subtitle} (Terrain: ${humanizeId(meta.nativeTerrain)}, Grail: ${meta.grailBuildingName})`}
                    >
                      <button
                        type="button"
                        className={`hud-icon-btn ${active ? 'active' : ''}`}
                        style={{
                          height: 32,
                          padding: '0 8px',
                          fontSize: '0.74rem',
                          borderColor: active ? meta.accentHex : undefined,
                          boxShadow: active ? `0 0 10px ${meta.accentHex}44` : undefined,
                        }}
                        onClick={() => {
                          onPlayClick?.();
                          setStarterFaction(f);
                          setStarterHeroId(getFactionHeroes(f)[0]?.id);
                        }}
                      >
                        <FactionCrestSvg faction={f} size={16} />
                        <span>{meta.name}</span>
                      </button>
                    </RichTooltip>
                  );
                })}
              </div>

              <button
                type="button"
                className={`hud-icon-btn ${starterGalleryOpen ? 'active' : ''}`}
                style={{ height: 38, padding: '0 10px', gap: 8 }}
                onClick={() => {
                  onPlayClick?.();
                  setStarterGalleryOpen((v) => !v);
                }}
              >
                {starterHeroDef ? (
                  <SafePortraitImg
                    src={assets?.getHeroPortraitUrl?.(starterHeroDef.id, starterHeroDef.faction)}
                    fallbackSrc={assets?.getHeroFallbackUrl?.(
                      starterHeroDef.id,
                      starterHeroDef.faction,
                    )}
                    alt={starterHeroDef.name}
                    size={28}
                    accent={FACTION_META[starterFaction].accentHex}
                    rounded={5}
                  />
                ) : (
                  <Dices size={15} />
                )}
                <span>
                  Hero: <strong>{starterHeroDef?.name ?? 'Random'}</strong>
                </span>
                <span style={{ fontSize: '0.68rem', color: 'var(--gold-primary)' }}>
                  {starterGalleryOpen ? 'Hide Gallery ▲' : 'Inspect / Pick ▼'}
                </span>
              </button>
            </div>

            {starterGalleryOpen && (
              <HeroGalleryInspector
                faction={starterFaction}
                selectedHeroId={starterHeroId}
                takenHeroIds={new Set()}
                assets={assets}
                creaturesById={CREATURES}
                skillsById={SECONDARY_SKILLS}
                spellsById={SPELLS}
                onSelectHero={(hid) => {
                  onPlayClick?.();
                  setStarterHeroId(hid);
                }}
              />
            )}

            {/* Quick Difficulty & Scarcity inline strip for Starter Map */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
              }}
            >
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.035)',
                  border: '1px solid rgba(212,175,55,0.2)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--gold-primary)',
                    marginBottom: 5,
                  }}
                >
                  AI Difficulty ({DIFFICULTY_CONFIGS[difficulty].classicRank})
                </div>
                <select
                  className="homm-select"
                  style={{ width: '100%' }}
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as DifficultyId)}
                >
                  {DIFFICULTY_ORDER.map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_CONFIGS[d].label} — {DIFFICULTY_CONFIGS[d].classicRank}
                    </option>
                  ))}
                </select>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.035)',
                  border: '1px solid rgba(212,175,55,0.2)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--gold-primary)',
                    marginBottom: 5,
                  }}
                >
                  Resource Scarcity (Symmetric)
                </div>
                <select
                  className="homm-select"
                  style={{ width: '100%' }}
                  value={resourceScarcity}
                  onChange={(e) =>
                    setResourceScarcity(e.target.value as ResourceScarcityId)
                  }
                >
                  {RESOURCE_SCARCITY_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {RESOURCE_SCARCITY_CONFIGS[s].label} (
                      {formatNumber(
                        RESOURCE_SCARCITY_CONFIGS[s].startingResources.gold,
                      )}{' '}
                      Gold)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Secondary Menu Buttons */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 10,
              }}
            >
              <button
                type="button"
                className="homm-btn"
                style={{ padding: '11px 12px' }}
                onClick={() => {
                  onPlayClick?.();
                  setView('rmg');
                }}
              >
                <Sliders size={15} />
                Random Map
              </button>
              <button
                type="button"
                className="homm-btn"
                style={{ padding: '11px 12px' }}
                onClick={() => {
                  onPlayClick?.();
                  onOpenLoadGame();
                }}
              >
                <FolderOpen size={15} />
                Load Game{saveCount > 0 ? ` (${saveCount})` : ''}
              </button>
              <button
                type="button"
                className="homm-btn"
                style={{ padding: '11px 12px' }}
                onClick={() => {
                  onPlayClick?.();
                  onOpenHallOfFame();
                }}
              >
                <Trophy size={15} />
                Hall of Fame
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              fontSize: '0.75rem',
              color: '#b8b09c',
              textShadow: '0 1px 6px rgba(0,0,0,0.9)',
            }}
          >
            <span>5 Playable Factions</span>
            <span>•</span>
            <span>{Object.keys(CREATURES).length} Classic Creatures</span>
            <span>•</span>
            <span>15×11 Hex Siege Combat</span>
            <span>•</span>
            <span>Hotseat &amp; Celestial Heavens AI</span>
          </div>
        </div>
      ) : (
        /* RMG Configurator View */
        <div
          style={{
            position: 'relative',
            zIndex: 5,
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px 16px',
          }}
        >
          <div
            className="hud-glass-strong homm-modal-window"
            style={{ width: '100%', maxWidth: 1060 }}
          >
            <div className="homm-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Compass size={20} color="#f7dc84" />
                <div>
                  <h2 style={{ fontSize: '1.1rem' }}>
                    Chroniclz — Random Map Generator (RMG)
                  </h2>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Symmetric zone-graph generator with fairness validation,
                    ocean islands, underground caverns &amp; Grail
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="homm-btn"
                onClick={() => {
                  onPlayClick?.();
                  setView('landing');
                }}
              >
                Back
              </button>
            </div>

            <div
              className="homm-modal-body"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.12fr)',
                  gap: 18,
                }}
              >
                {/* Left Column: World, Difficulty, Scarcity */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                  {/* Map Size */}
                  <div>
                    <div className="hud-section-header">
                      <span>Map Size</span>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Recommended: {MAP_SIZE_CONFIGS[mapSize].recommendedPlayers} players
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                        gap: 6,
                      }}
                    >
                      {MAP_SIZE_ORDER.map((id) => {
                        const cfg = MAP_SIZE_CONFIGS[id];
                        const active = mapSize === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              onPlayClick?.();
                              setMapSize(id);
                            }}
                            className={`hud-icon-btn ${active ? 'active' : ''}`}
                            style={{
                              height: 'auto',
                              flexDirection: 'column',
                              padding: '8px 6px',
                              gap: 2,
                            }}
                          >
                            <span
                              className="font-display"
                              style={{ fontSize: '0.82rem', fontWeight: 700 }}
                            >
                              {cfg.shortLabel}
                            </span>
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                              {cfg.width}×{cfg.height}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Difficulty with Celestial Heavens AI Summary */}
                  <div>
                    <div className="hud-section-header">
                      <span>AI Difficulty</span>
                      <span style={{ color: 'var(--gold-bright)' }}>
                        Score ×{activeDifficultyInfo.scoreMultiplier.toFixed(1)}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                        gap: 5,
                      }}
                    >
                      {DIFFICULTY_ORDER.map((id) => {
                        const cfg = DIFFICULTY_CONFIGS[id];
                        const active = difficulty === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onMouseEnter={() => setHoveredDifficulty(id)}
                            onMouseLeave={() => setHoveredDifficulty(null)}
                            onClick={() => {
                              onPlayClick?.();
                              setDifficulty(id);
                            }}
                            className={`hud-icon-btn ${active ? 'active' : ''}`}
                            style={{
                              height: 'auto',
                              flexDirection: 'column',
                              padding: '7px 4px',
                              gap: 2,
                            }}
                          >
                            <span style={{ fontSize: '0.73rem', fontWeight: 600 }}>
                              {cfg.label}
                            </span>
                            <span style={{ fontSize: '0.64rem', color: 'var(--text-secondary)' }}>
                              {Math.round(cfg.scoreMultiplier * 100)}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div
                      style={{
                        marginTop: 7,
                        padding: '9px 11px',
                        borderRadius: 8,
                        background: 'rgba(212, 175, 55, 0.08)',
                        border: '1px solid rgba(212, 175, 55, 0.25)',
                        fontSize: '0.75rem',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 4,
                          color: 'var(--gold-bright)',
                          fontWeight: 600,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Info size={13} />
                          Celestial Heavens AI — {activeDifficultyInfo.label} (
                          {activeDifficultyInfo.classicRank})
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-secondary)', marginBottom: 5 }}>
                        {activeDifficultyInfo.description}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '6px 12px',
                          color: 'var(--text-primary)',
                          fontSize: '0.71rem',
                        }}
                      >
                        <span>
                          Build Cadence:{' '}
                          <strong>
                            Every {activeDifficultyInfo.aiBuildCadenceDays}d
                          </strong>
                        </span>
                        <span>
                          Max AI Heroes:{' '}
                          <strong>{activeDifficultyInfo.aiMaxHeroes}</strong>
                        </span>
                        <span>
                          AI Gold Bonus:{' '}
                          <strong>
                            +{formatNumber(activeDifficultyInfo.aiDailyGoldBonus)}/d
                          </strong>
                        </span>
                        <span>
                          Neutrals:{' '}
                          <strong>
                            {Math.round(
                              activeDifficultyInfo.neutralStrengthMultiplier * 100,
                            )}
                            %
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Resource Scarcity (Decoupled) */}
                  <div>
                    <div className="hud-section-header">
                      <span>Resource Scarcity (Decoupled)</span>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Symmetric for Human &amp; AI
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: 6,
                      }}
                    >
                      {RESOURCE_SCARCITY_ORDER.map((id) => {
                        const cfg = RESOURCE_SCARCITY_CONFIGS[id];
                        const active = resourceScarcity === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              onPlayClick?.();
                              setResourceScarcity(id);
                            }}
                            className={`hud-icon-btn ${active ? 'active' : ''}`}
                            style={{
                              height: 'auto',
                              flexDirection: 'column',
                              padding: '8px 6px',
                              gap: 2,
                            }}
                          >
                            <span style={{ fontWeight: 600 }}>{cfg.label}</span>
                            <span style={{ fontSize: '0.67rem', color: 'var(--text-secondary)' }}>
                              {formatNumber(cfg.startingResources.gold)} Gold
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div
                      style={{
                        marginTop: 6,
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.72rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ResourceSvgIcon type="gold" size={13} />
                        {formatNumber(activeScarcityInfo.startingResources.gold)}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ResourceSvgIcon type="wood" size={13} />
                        {activeScarcityInfo.startingResources.wood}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ResourceSvgIcon type="ore" size={13} />
                        {activeScarcityInfo.startingResources.ore}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ResourceSvgIcon type="gems" size={13} />
                        {activeScarcityInfo.startingResources.gems} each rare
                      </span>
                      <span>
                        • Map Density:{' '}
                        {Math.round(activeScarcityInfo.mapResourceDensity * 100)}%
                      </span>
                    </div>
                  </div>

                  {/* Seed & Toggles */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr auto',
                      gap: 8,
                      alignItems: 'end',
                    }}
                  >
                    <div>
                      <div className="hud-section-header">
                        <span>Map Seed</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="number"
                          className="homm-input"
                          style={{ flex: 1 }}
                          value={seed}
                          onChange={(e) => setSeed(Number(e.target.value) || 1)}
                        />
                        <RichTooltip content="Generate a fresh deterministic map seed">
                          <button
                            type="button"
                            className="hud-icon-btn"
                            onClick={() => {
                              onPlayClick?.();
                              setSeed(randomSeed());
                            }}
                          >
                            <Dices size={15} />
                            Roll
                          </button>
                        </RichTooltip>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <RichTooltip content="Include Subterranean cavern layer connected by gates">
                        <button
                          type="button"
                          className={`hud-icon-btn ${hasUnderground ? 'active' : ''}`}
                          onClick={() => {
                            onPlayClick?.();
                            setHasUnderground((v) => !v);
                          }}
                        >
                          <Layers size={14} />
                          Underground
                        </button>
                      </RichTooltip>
                      <RichTooltip content="Enable winning by excavating & constructing the Grail Monument">
                        <button
                          type="button"
                          className={`hud-icon-btn ${grailVictoryEnabled ? 'active' : ''}`}
                          onClick={() => {
                            onPlayClick?.();
                            setGrailVictoryEnabled((v) => !v);
                          }}
                        >
                          <Sparkles size={14} />
                          Grail
                        </button>
                      </RichTooltip>
                    </div>
                  </div>
                </div>

                {/* Right Column: Players, Hotseat, Factions, Colors & Hero Picker */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div className="hud-section-header" style={{ marginBottom: 0 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Users size={13} />
                        Players ({playerCount}) · Click Hero to Inspect
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {[2, 3, 4, 6, 8].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          className={`hud-icon-btn ${playerCount === cnt ? 'active' : ''}`}
                          style={{ height: 26, padding: '0 8px', fontSize: '0.72rem' }}
                          onClick={() => {
                            onPlayClick?.();
                            handlePlayerCountChange(cnt);
                          }}
                        >
                          {cnt}P
                        </button>
                      ))}
                    </div>
                  </div>

                  {humanCount > 1 && (
                    <div
                      style={{
                        padding: '6px 10px',
                        borderRadius: 7,
                        background: 'rgba(56, 189, 248, 0.1)',
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        fontSize: '0.74rem',
                        color: '#bae6fd',
                      }}
                    >
                      Hotseat Mode active ({humanCount} human commanders) — turn
                      handoff screen will conceal the map between players.
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      maxHeight: 330,
                      overflowY: 'auto',
                      paddingRight: 2,
                    }}
                  >
                    {players.map((p, idx) => {
                      const colorHex = PLAYER_COLOR_HEX[p.color];
                      const chosenHero = p.startingHeroTemplateId
                        ? heroById[p.startingHeroTemplateId]
                        : null;
                      const isEditingHero = editingHeroPlayerIdx === idx;
                      return (
                        <div
                          key={idx}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '26px minmax(0, 1fr) 64px 96px 66px 118px',
                            gap: 5,
                            alignItems: 'center',
                            padding: '6px 8px',
                            borderRadius: 8,
                            background: isEditingHero
                              ? 'rgba(212, 175, 55, 0.1)'
                              : 'rgba(255,255,255,0.035)',
                            border: `1px solid ${
                              isEditingHero ? '#f7dc84' : `${colorHex.primary}55`
                            }`,
                          }}
                        >
                          <FactionCrestSvg faction={p.faction} size={22} />
                          <input
                            type="text"
                            className="homm-input"
                            style={{ padding: '4px 6px', fontSize: '0.76rem' }}
                            value={p.name}
                            maxLength={22}
                            onChange={(e) =>
                              updatePlayer(idx, { name: e.target.value })
                            }
                          />
                          <button
                            type="button"
                            className={`hud-icon-btn ${p.type === 'human' ? 'active' : ''}`}
                            style={{ height: 28, fontSize: '0.7rem', padding: '0 6px' }}
                            onClick={() => {
                              onPlayClick?.();
                              updatePlayer(idx, {
                                type: p.type === 'human' ? 'ai' : 'human',
                              });
                            }}
                          >
                            {p.type === 'human' ? 'Human' : 'AI'}
                          </button>
                          <select
                            className="homm-select"
                            style={{ padding: '4px 5px', fontSize: '0.74rem' }}
                            value={p.faction}
                            onChange={(e) =>
                              updatePlayer(idx, {
                                faction: e.target.value as FactionId,
                              })
                            }
                          >
                            {FACTIONS.map((f) => (
                              <option key={f} value={f}>
                                {FACTION_META[f].name}
                              </option>
                            ))}
                          </select>
                          <select
                            className="homm-select"
                            style={{
                              padding: '4px 4px',
                              fontSize: '0.72rem',
                              borderColor: colorHex.primary,
                            }}
                            value={p.color}
                            onChange={(e) =>
                              updatePlayer(idx, {
                                color: e.target.value as PlayerColor,
                              })
                            }
                          >
                            {PLAYER_COLORS.map((c) => (
                              <option key={c} value={c}>
                                {PLAYER_COLOR_HEX[c].label}
                              </option>
                            ))}
                          </select>
                          <RichTooltip content="Click to open 8-Hero Faction Gallery & Analysis Inspector">
                            <button
                              type="button"
                              className={`hud-icon-btn ${isEditingHero ? 'active' : ''}`}
                              style={{
                                height: 28,
                                width: '100%',
                                padding: '0 6px',
                                justifyContent: 'flex-start',
                                gap: 5,
                              }}
                              onClick={() => {
                                onPlayClick?.();
                                setEditingHeroPlayerIdx(isEditingHero ? null : idx);
                              }}
                            >
                              {chosenHero ? (
                                <SafePortraitImg
                                  src={assets?.getHeroPortraitUrl?.(
                                    chosenHero.id,
                                    chosenHero.faction,
                                  )}
                                  fallbackSrc={assets?.getHeroFallbackUrl?.(
                                    chosenHero.id,
                                    chosenHero.faction,
                                  )}
                                  alt={chosenHero.name}
                                  size={20}
                                  rounded={4}
                                />
                              ) : (
                                <Dices size={13} />
                              )}
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {chosenHero?.name ?? 'Random'}
                              </span>
                            </button>
                          </RichTooltip>
                        </div>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      marginTop: 'auto',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.07)',
                      fontSize: '0.73rem',
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Shield size={15} color="#d4af37" />
                    <span>
                      Every starting zone receives mirrored mines, dwellings,
                      and balanced guard values verified by BFS connectivity.
                    </span>
                  </div>
                </div>
              </div>

              {/* Inline Faction Hero Gallery + Full Analysis Inspector for Selected RMG Player */}
              {editingHeroPlayerIdx !== null && players[editingHeroPlayerIdx] && (
                <HeroGalleryInspector
                  faction={players[editingHeroPlayerIdx].faction}
                  selectedHeroId={players[editingHeroPlayerIdx].startingHeroTemplateId}
                  takenHeroIds={
                    new Set(
                      players
                        .filter((_, i) => i !== editingHeroPlayerIdx)
                        .map((p) => p.startingHeroTemplateId)
                        .filter((id): id is string => Boolean(id)),
                    )
                  }
                  assets={assets}
                  creaturesById={CREATURES}
                  skillsById={SECONDARY_SKILLS}
                  spellsById={SPELLS}
                  onSelectHero={(hid) => {
                    onPlayClick?.();
                    updatePlayer(editingHeroPlayerIdx, { startingHeroTemplateId: hid });
                  }}
                />
              )}
            </div>

            <div className="homm-modal-footer">
              <button
                type="button"
                className="homm-btn"
                onClick={() => {
                  onPlayClick?.();
                  setView('landing');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="homm-btn homm-btn-primary"
                onClick={handleLaunchRmg}
              >
                <Swords size={15} />
                Generate &amp; Begin Campaign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
