// =============================================================================
// Heroes Data — 8 Castle (Knights & Clerics) + 8 Necropolis (Death Knights & Necromancers)
// =============================================================================

import type { FactionId, HeroTemplate } from '../core/types';

export const HEROES: Record<string, HeroTemplate> = {
  // ---------------------------------------------------------------------------
  // CASTLE — Knights (4) & Clerics (4)
  // ---------------------------------------------------------------------------
  orrin: {
    id: 'orrin',
    name: 'Orrin',
    title: 'Knight of the Bow',
    faction: 'castle',
    heroClass: 'knight',
    biography:
      'A master strategist of Erathia’s royal archer corps whose relentless volley drills turn humble bowmen into battlefield terrors.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'archery', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'pikeman', count: 16 },
      { creatureId: 'archer', count: 7 },
      { creatureId: 'griffin', count: 2 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'archery',
      label: 'Archery',
      description: 'Receives a +5% bonus per hero level to the Archery skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#d4af37', '#1d4ed8', '#334155'],
  },
  valeska: {
    id: 'valeska',
    name: 'Valeska',
    title: 'Captain of Marksmen',
    faction: 'castle',
    heroClass: 'knight',
    biography:
      'Disciplined commander of Steadwick’s sharpshooters, famed for breaking enemy cavalry before they ever reach the gates.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'archery', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'archer', count: 8 },
      { creatureId: 'archer', count: 6 },
      { creatureId: 'pikeman', count: 12 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'archer',
      label: 'Archers',
      description: 'Archers and Marksmen gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#e11d48', '#d4af37', '#1e293b'],
  },
  edric: {
    id: 'edric',
    name: 'Edric',
    title: 'Griffin Lord',
    faction: 'castle',
    heroClass: 'knight',
    biography:
      'Born to a noble family of Griffin tamers in the Erathian crags, Edric commands winged charges with unmatched ferocity.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'armorer', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'pikeman', count: 15 },
      { creatureId: 'griffin', count: 4 },
      { creatureId: 'archer', count: 5 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'griffin',
      label: 'Griffins',
      description: 'Griffins and Royal Griffins gain +1 Speed and +5% Attack/Defense per 3 levels.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#f59e0b', '#1e40af', '#475569'],
  },
  sylvia: {
    id: 'sylvia',
    name: 'Sylvia',
    title: 'Sea Captain',
    faction: 'castle',
    heroClass: 'knight',
    biography:
      'Former pirate turned royal admiral of Erathia; no vessel sails faster across treacherous seas than hers.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'navigation', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'pikeman', count: 18 },
      { creatureId: 'archer', count: 6 },
      { creatureId: 'griffin', count: 2 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'navigation',
      label: 'Navigation',
      description: 'Receives a +5% bonus per hero level to the Navigation skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#0284c7', '#fbbf24', '#0f172a'],
  },
  lord_haart: {
    id: 'lord_haart',
    name: 'Lord Haart',
    title: 'Baron of Estates',
    faction: 'castle',
    heroClass: 'knight',
    biography:
      'A shrewd aristocratic landowner whose sprawling fiefdoms pour steady tribute into Erathia’s war chest.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'estates', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'pikeman', count: 18 },
      { creatureId: 'archer', count: 6 },
      { creatureId: 'swordsman', count: 2 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'estates',
      label: 'Estates',
      description: 'Receives a +5% bonus per hero level to daily Estates gold income.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#eab308', '#3b82f6', '#1e293b'],
  },
  sorsha: {
    id: 'sorsha',
    name: 'Sorsha',
    title: 'Blade of Steadwick',
    faction: 'castle',
    heroClass: 'knight',
    biography:
      'Raised in the royal barracks, Sorsha leads Erathia’s elite Crusaders with disciplined swordplay and unwavering resolve.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'offense', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'pikeman', count: 14 },
      { creatureId: 'swordsman', count: 3 },
      { creatureId: 'archer', count: 5 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'swordsman',
      label: 'Swordsmen',
      description: 'Swordsmen and Crusaders gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#dc2626', '#facc15', '#27272a'],
  },
  christian: {
    id: 'christian',
    name: 'Christian',
    title: 'Siege Master',
    faction: 'castle',
    heroClass: 'knight',
    biography:
      'A charismatic knight and master of battlefield engines who marches to war with a deadly Ballista already in tow.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'artillery', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'pikeman', count: 16 },
      { creatureId: 'archer', count: 6 },
      { creatureId: 'griffin', count: 2 },
    ],
    startingWarMachines: { ballista: true },
    specialty: {
      kind: 'skill',
      targetId: 'artillery',
      label: 'Ballista',
      description: 'Starts with a Ballista that gains +5 Attack/Defense scaling with level.',
      flatBonus: 5,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#2563eb', '#f59e0b', '#1e293b'],
  },
  adela: {
    id: 'adela',
    name: 'Adela',
    title: 'Cleric of Blessings',
    faction: 'castle',
    heroClass: 'cleric',
    biography:
      'High priestess of the Cathedral of Light whose sacred Blessings empower even modest levies to strike with divine certainty.',
    startingStats: { attack: 1, defense: 0, power: 2, knowledge: 2 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'diplomacy', level: 'basic' },
    ],
    startingSpells: ['bless', 'cure'],
    startingArmy: [
      { creatureId: 'pikeman', count: 16 },
      { creatureId: 'archer', count: 6 },
      { creatureId: 'monk', count: 2 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'bless',
      label: 'Bless',
      description: 'Casts Bless with +3% extra damage per hero level divided by target tier.',
      perLevelBonus: 0.03,
    },
    portraitPalette: ['#fbbf24', '#38bdf8', '#312e81'],
  },

  // ---------------------------------------------------------------------------
  // NECROPOLIS — Death Knights (4) & Necromancers (4)
  // ---------------------------------------------------------------------------
  straker: {
    id: 'straker',
    name: 'Straker',
    title: 'Grave Warden',
    faction: 'necropolis',
    heroClass: 'death_knight',
    biography:
      'An implacable undead warlord who marches vast walls of rotting flesh to crush the living under sheer attrition.',
    startingStats: { attack: 1, defense: 2, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'necromancy', level: 'basic' },
      { skillId: 'resistance', level: 'basic' },
    ],
    startingSpells: ['haste'],
    startingArmy: [
      { creatureId: 'skeleton', count: 22 },
      { creatureId: 'walking_dead', count: 10 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'walking_dead',
      label: 'Walking Dead',
      description: 'Walking Dead and Zombies gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#4ade80', '#4c1d95', '#0f172a'],
  },
  vokial: {
    id: 'vokial',
    name: 'Vokial',
    title: 'Lord of Vampires',
    faction: 'necropolis',
    heroClass: 'death_knight',
    biography:
      'Ancient crimson aristocrat of Deyja who commands covens of immortal Vampire Lords across moonless battlefields.',
    startingStats: { attack: 1, defense: 2, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'necromancy', level: 'basic' },
      { skillId: 'artillery', level: 'basic' },
    ],
    startingSpells: ['stone_skin'],
    startingArmy: [
      { creatureId: 'skeleton', count: 24 },
      { creatureId: 'walking_dead', count: 6 },
      { creatureId: 'vampire', count: 2 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'vampire',
      label: 'Vampires',
      description: 'Vampires and Vampire Lords gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#991b1b', '#a855f7', '#09090b'],
  },
  moandor: {
    id: 'moandor',
    name: 'Moandor',
    title: 'Arch-Lich Marshal',
    faction: 'necropolis',
    heroClass: 'death_knight',
    biography:
      'A ruthless necromantic tactician who deploys rings of Liches to blanket enemy lines in suffocating death clouds.',
    startingStats: { attack: 1, defense: 2, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'necromancy', level: 'basic' },
      { skillId: 'learning', level: 'basic' },
    ],
    startingSpells: ['slow'],
    startingArmy: [
      { creatureId: 'skeleton', count: 22 },
      { creatureId: 'walking_dead', count: 6 },
      { creatureId: 'wight', count: 3 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'lich',
      label: 'Liches',
      description: 'Liches and Power Liches gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#22c55e', '#7e22ce', '#18181b'],
  },
  charna: {
    id: 'charna',
    name: 'Charna',
    title: 'Mistress of Shades',
    faction: 'necropolis',
    heroClass: 'death_knight',
    biography:
      'Silent commander of Deyja’s spectral legions, draining enemy mages dry before her legions even close to melee.',
    startingStats: { attack: 1, defense: 2, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'necromancy', level: 'basic' },
      { skillId: 'tactics', level: 'basic' },
    ],
    startingSpells: ['magic_arrow'],
    startingArmy: [
      { creatureId: 'skeleton', count: 20 },
      { creatureId: 'wight', count: 5 },
      { creatureId: 'walking_dead', count: 5 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'wight',
      label: 'Wights',
      description: 'Wights and Wraiths gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#34d399', '#312e81', '#09090b'],
  },
  tamika: {
    id: 'tamika',
    name: 'Tamika',
    title: 'Dread Cavalier',
    faction: 'necropolis',
    heroClass: 'death_knight',
    biography:
      'Once a champion of Erathia, Tamika now rides at the head of Deyja’s dreaded Black Knights.',
    startingStats: { attack: 1, defense: 2, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'necromancy', level: 'basic' },
      { skillId: 'offense', level: 'basic' },
    ],
    startingSpells: ['magic_arrow'],
    startingArmy: [
      { creatureId: 'skeleton', count: 24 },
      { creatureId: 'walking_dead', count: 6 },
      { creatureId: 'wight', count: 3 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'black_knight',
      label: 'Black Knights',
      description: 'Black Knights and Dread Knights gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#a855f7', '#dc2626', '#09090b'],
  },
  isra: {
    id: 'isra',
    name: 'Isra',
    title: 'Harvester of Souls',
    faction: 'necropolis',
    heroClass: 'death_knight',
    biography:
      'Feared across Antagarich for the endless skeletal tides that rise in her wake after every single skirmish.',
    startingStats: { attack: 1, defense: 2, power: 2, knowledge: 1 },
    startingSkills: [{ skillId: 'necromancy', level: 'advanced' }],
    startingSpells: ['magic_arrow'],
    startingArmy: [
      { creatureId: 'skeleton', count: 28 },
      { creatureId: 'walking_dead', count: 6 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'necromancy',
      label: 'Necromancy',
      description: 'Receives a +5% bonus per hero level to the Necromancy skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#10b981', '#581c87', '#020617'],
  },
  clavius: {
    id: 'clavius',
    name: 'Clavius',
    title: 'Treasurer of Bones',
    faction: 'necropolis',
    heroClass: 'death_knight',
    biography:
      'A cold-blooded lich-merchant who finances Deyja’s dark citadels through extortion, tolls, and plundered vaults.',
    startingStats: { attack: 1, defense: 2, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'necromancy', level: 'basic' },
      { skillId: 'offense', level: 'basic' },
    ],
    startingSpells: ['magic_arrow'],
    startingArmy: [
      { creatureId: 'skeleton', count: 24 },
      { creatureId: 'walking_dead', count: 6 },
      { creatureId: 'wight', count: 2 },
    ],
    specialty: {
      kind: 'resource',
      targetId: 'gold',
      label: '+350 Gold / Day',
      description: 'Generates an additional 350 gold per day for the kingdom.',
      flatBonus: 350,
    },
    portraitPalette: ['#f59e0b', '#10b981', '#18181b'],
  },
  sandro: {
    id: 'sandro',
    name: 'Sandro',
    title: 'Arch-Necromancer of Deyja',
    faction: 'necropolis',
    heroClass: 'necromancer',
    biography:
      'Mastermind of the Shadow of Death and supreme conjurer of dark sorcery whose spells sear flesh and raise empires.',
    startingStats: { attack: 1, defense: 0, power: 2, knowledge: 2 },
    startingSkills: [
      { skillId: 'necromancy', level: 'basic' },
      { skillId: 'sorcery', level: 'basic' },
    ],
    startingSpells: ['slow', 'animate_dead'],
    startingArmy: [
      { creatureId: 'skeleton', count: 26 },
      { creatureId: 'walking_dead', count: 6 },
      { creatureId: 'wight', count: 3 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'sorcery',
      label: 'Sorcery',
      description: 'Receives a +5% bonus per hero level to the Sorcery spell damage skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#4ade80', '#9333ea', '#030712'],
  },
};

export const HERO_LIST: readonly HeroTemplate[] = Object.values(HEROES);

export function getHeroTemplate(id: string): HeroTemplate | undefined {
  return HEROES[id];
}

export function getFactionHeroes(faction: FactionId): HeroTemplate[] {
  return HERO_LIST.filter((h) => h.faction === faction);
}
