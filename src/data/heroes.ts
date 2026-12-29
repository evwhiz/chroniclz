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

  // ---------------------------------------------------------------------------
  // RAMPART — Rangers (5) & Druids (4)
  // ---------------------------------------------------------------------------
  mephala: {
    id: 'mephala',
    name: 'Mephala',
    title: 'Defender of the Glades',
    faction: 'rampart',
    heroClass: 'ranger',
    biography:
      'A steadfast AvLee warden whose iron resolve shields woodland armies against even the fiercest siege.',
    startingStats: { attack: 1, defense: 3, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'armorer', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'centaur', count: 16 },
      { creatureId: 'dwarf', count: 6 },
      { creatureId: 'wood_elf', count: 3 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'armorer',
      label: 'Armorer',
      description: 'Receives a +5% bonus per hero level to the Armorer damage-reduction skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#22c55e', '#eab308', '#14532d'],
  },
  ivor: {
    id: 'ivor',
    name: 'Ivor',
    title: 'Master of Elven Bowmen',
    faction: 'rampart',
    heroClass: 'ranger',
    biography:
      'Half-elven marksman captain who trains Rampart archers to loose volleys faster than the eye can follow.',
    startingStats: { attack: 1, defense: 3, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'archery', level: 'basic' },
      { skillId: 'offense', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'centaur', count: 14 },
      { creatureId: 'wood_elf', count: 6 },
      { creatureId: 'wood_elf', count: 4 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'wood_elf',
      label: 'Elves',
      description: 'Wood Elves and Grand Elves gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#16a34a', '#d4af37', '#1e293b'],
  },
  kyrre: {
    id: 'kyrre',
    name: 'Kyrre',
    title: 'Wind-Walker of AvLee',
    faction: 'rampart',
    heroClass: 'ranger',
    biography:
      'Tireless outrider of the Emerald Borders who crosses wild forests and mountain trails in half the time of rival scouts.',
    startingStats: { attack: 1, defense: 3, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'archery', level: 'basic' },
      { skillId: 'logistics', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'centaur', count: 18 },
      { creatureId: 'dwarf', count: 5 },
      { creatureId: 'wood_elf', count: 3 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'logistics',
      label: 'Logistics',
      description: 'Receives a +5% bonus per hero level to the Logistics land movement skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#4ade80', '#0ea5e9', '#1e293b'],
  },
  ufretin: {
    id: 'ufretin',
    name: 'Ufretin',
    title: 'Dwarven Runeguard',
    faction: 'rampart',
    heroClass: 'ranger',
    biography:
      'Beloved dwarf veteran whose uncanny luck and ironbark shields have turned certain ambushes into famous victories.',
    startingStats: { attack: 1, defense: 3, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'resistance', level: 'basic' },
      { skillId: 'luck', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'dwarf', count: 8 },
      { creatureId: 'dwarf', count: 6 },
      { creatureId: 'centaur', count: 12 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'dwarf',
      label: 'Dwarves',
      description: 'Dwarves and Battle Dwarves gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#ca8a04', '#22c55e', '#292524'],
  },
  ryland: {
    id: 'ryland',
    name: 'Ryland',
    title: 'Friend of the Elder Dendroids',
    faction: 'rampart',
    heroClass: 'ranger',
    biography:
      'The first human ever accepted by the Circle of Elder Dendroids as a Ranger of AvLee. Some joke that he was once an elf reincarnated into a human body.',
    startingStats: { attack: 1, defense: 3, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'leadership', level: 'basic' },
      { skillId: 'diplomacy', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'centaur', count: 16 },
      { creatureId: 'dwarf', count: 6 },
      { creatureId: 'wood_elf', count: 3 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'dendroid_guard',
      label: 'Dendroids',
      description: 'Dendroid Guards and Dendroid Soldiers gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#3f6212', '#d97706', '#1c1917'],
  },
  gem: {
    id: 'gem',
    name: 'Gem',
    title: 'Arch-Druidess of Enroth',
    faction: 'rampart',
    heroClass: 'druid',
    biography:
      'Renowned healer and veteran of the Succession Wars who tends wounded warriors with restorative forest magic.',
    startingStats: { attack: 0, defense: 2, power: 1, knowledge: 2 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'first_aid', level: 'basic' },
    ],
    startingSpells: ['bless', 'cure'],
    startingArmy: [
      { creatureId: 'centaur', count: 14 },
      { creatureId: 'dwarf', count: 4 },
      { creatureId: 'wood_elf', count: 4 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'first_aid',
      label: 'First Aid',
      description: 'Receives a +5% bonus per hero level to First Aid Tent healing.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#10b981', '#fde047', '#064e3b'],
  },
  elleshar: {
    id: 'elleshar',
    name: 'Elleshar',
    title: 'Keeper of the Leylines',
    faction: 'rampart',
    heroClass: 'druid',
    biography:
      'Elven sage who draws boundless arcane clarity from ancient oak groves, sustaining prolonged magical campaigns.',
    startingStats: { attack: 0, defense: 2, power: 1, knowledge: 2 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'intelligence', level: 'basic' },
    ],
    startingSpells: ['curse', 'magic_arrow'],
    startingArmy: [
      { creatureId: 'centaur', count: 15 },
      { creatureId: 'dwarf', count: 5 },
      { creatureId: 'wood_elf', count: 3 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'intelligence',
      label: 'Intelligence',
      description: 'Receives a +5% bonus per hero level to maximum Spell Points via Intelligence.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#34d399', '#38bdf8', '#0f172a'],
  },
  coronius: {
    id: 'coronius',
    name: 'Coronius',
    title: 'Slayer of Beasts',
    faction: 'rampart',
    heroClass: 'druid',
    biography:
      'Scholar of draconic lore whose empowering incantations turn humble defenders into giant-slayers.',
    startingStats: { attack: 0, defense: 2, power: 1, knowledge: 2 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'scholar', level: 'basic' },
    ],
    startingSpells: ['slayer'],
    startingArmy: [
      { creatureId: 'centaur', count: 14 },
      { creatureId: 'dwarf', count: 5 },
      { creatureId: 'wood_elf', count: 3 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'slayer',
      label: 'Slayer',
      description: 'Casts Slayer with enhanced Attack bonuses against tier-7 colossi.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#f59e0b', '#16a34a', '#1c1917'],
  },
  uland: {
    id: 'uland',
    name: 'Uland',
    title: 'Elder of the Sacred Grove',
    faction: 'rampart',
    heroClass: 'druid',
    biography:
      'Venerable druidic mystic whose soothing hymns mend shattered ranks and restore vitality mid-battle.',
    startingStats: { attack: 0, defense: 2, power: 1, knowledge: 2 },
    startingSkills: [
      { skillId: 'wisdom', level: 'advanced' },
      { skillId: 'ballistics', level: 'basic' },
    ],
    startingSpells: ['cure', 'shield'],
    startingArmy: [
      { creatureId: 'centaur', count: 12 },
      { creatureId: 'dwarf', count: 6 },
      { creatureId: 'wood_elf', count: 4 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'cure',
      label: 'Cure',
      description: 'Casts Cure with stronger healing per hero level.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#84cc16', '#eab308', '#1a2e05'],
  },

  // ---------------------------------------------------------------------------
  // TOWER — Alchemists (4) & Wizards (4)
  // ---------------------------------------------------------------------------
  fafner: {
    id: 'fafner',
    name: 'Fafner',
    title: 'Naga-Blade Alchemist',
    faction: 'tower',
    heroClass: 'alchemist',
    biography:
      'Genius transmuter of Bracada who commands royal Naga guards with cold mathematical precision.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 2 },
    startingSkills: [
      { skillId: 'scholar', level: 'basic' },
      { skillId: 'resistance', level: 'basic' },
    ],
    startingSpells: ['haste'],
    startingArmy: [
      { creatureId: 'gremlin', count: 24 },
      { creatureId: 'stone_gargoyle', count: 6 },
      { creatureId: 'stone_golem', count: 2 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'naga',
      label: 'Nagas',
      description: 'Nagas and Naga Queens gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#38bdf8', '#94a3b8', '#0f172a'],
  },
  neela: {
    id: 'neela',
    name: 'Neela',
    title: 'Warden of Obsidian Citadels',
    faction: 'tower',
    heroClass: 'alchemist',
    biography:
      'Stoic Bracadan armor-smith whose enchanted wards turn fragile constructs into impenetrable bulwarks.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 2 },
    startingSkills: [
      { skillId: 'scholar', level: 'basic' },
      { skillId: 'armorer', level: 'basic' },
    ],
    startingSpells: ['shield'],
    startingArmy: [
      { creatureId: 'gremlin', count: 22 },
      { creatureId: 'stone_gargoyle', count: 6 },
      { creatureId: 'stone_golem', count: 3 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'armorer',
      label: 'Armorer',
      description: 'Receives a +5% bonus per hero level to the Armorer damage-reduction skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#7dd3fc', '#cbd5e1', '#1e293b'],
  },
  josephine: {
    id: 'josephine',
    name: 'Josephine',
    title: 'Mistress of Golems',
    faction: 'tower',
    heroClass: 'alchemist',
    biography:
      'Master artificer of the frozen peaks whose runes animate tireless ranks of stone and iron golems.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 2 },
    startingSkills: [
      { skillId: 'mysticism', level: 'basic' },
      { skillId: 'sorcery', level: 'basic' },
    ],
    startingSpells: ['haste'],
    startingArmy: [
      { creatureId: 'gremlin', count: 20 },
      { creatureId: 'stone_golem', count: 4 },
      { creatureId: 'stone_golem', count: 3 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'stone_golem',
      label: 'Golems',
      description: 'Stone Golems and Iron Golems gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#60a5fa', '#e2e8f0', '#1e1b4b'],
  },
  torosar: {
    id: 'torosar',
    name: 'Torosar',
    title: 'Siege Artificer',
    faction: 'tower',
    heroClass: 'alchemist',
    biography:
      'Calculating engineer of Bracada’s siege batteries whose heavy ballistas shatter gatehouses from afar.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 2 },
    startingSkills: [
      { skillId: 'mysticism', level: 'basic' },
      { skillId: 'tactics', level: 'basic' },
    ],
    startingSpells: ['magic_arrow'],
    startingWarMachines: { ballista: true },
    startingArmy: [
      { creatureId: 'gremlin', count: 24 },
      { creatureId: 'stone_gargoyle', count: 5 },
      { creatureId: 'stone_golem', count: 2 },
    ],
    specialty: {
      kind: 'stats',
      label: 'Artificer Ballista',
      description: 'Starts with a Ballista and leads Tower siege assaults with precision.',
      flatBonus: 1,
    },
    portraitPalette: ['#94a3b8', '#38bdf8', '#0f172a'],
  },
  solmyr: {
    id: 'solmyr',
    name: 'Solmyr',
    title: 'Djinn of Chain Lightning',
    faction: 'tower',
    heroClass: 'wizard',
    biography:
      'Ancient genie bound in service to King Gavin Magnus, feared across Antagarich for devastating arcing bolts.',
    startingStats: { attack: 0, defense: 0, power: 2, knowledge: 3 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'sorcery', level: 'basic' },
    ],
    startingSpells: ['chain_lightning', 'magic_arrow'],
    startingArmy: [
      { creatureId: 'gremlin', count: 20 },
      { creatureId: 'stone_gargoyle', count: 6 },
      { creatureId: 'stone_golem', count: 2 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'chain_lightning',
      label: 'Chain Lightning',
      description: 'Casts Chain Lightning with +5% bonus spell damage per hero level.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#38bdf8', '#818cf8', '#090d16'],
  },
  theodorus: {
    id: 'theodorus',
    name: 'Theodorus',
    title: 'Dean of Arcane Mages',
    faction: 'tower',
    heroClass: 'wizard',
    biography:
      'High preceptor of the Sapphire Academy who personally drills Bracada’s elite Arch Mages in battle.',
    startingStats: { attack: 0, defense: 0, power: 2, knowledge: 3 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'ballistics', level: 'basic' },
    ],
    startingSpells: ['shield', 'ice_bolt'],
    startingArmy: [
      { creatureId: 'gremlin', count: 18 },
      { creatureId: 'mage', count: 3 },
      { creatureId: 'stone_gargoyle', count: 5 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'mage',
      label: 'Mages',
      description: 'Mages and Arch Mages gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#a78bfa', '#38bdf8', '#1e1b4b'],
  },
  astral: {
    id: 'astral',
    name: 'Astral',
    title: 'Sovereign of Hypnosis',
    faction: 'tower',
    heroClass: 'wizard',
    biography:
      'Master of illusion and mental domination who turns enemy legions against their own commanders.',
    startingStats: { attack: 0, defense: 0, power: 2, knowledge: 3 },
    startingSkills: [
      { skillId: 'wisdom', level: 'advanced' },
    ],
    startingSpells: ['berserk', 'slow'],
    startingArmy: [
      { creatureId: 'gremlin', count: 22 },
      { creatureId: 'stone_gargoyle', count: 6 },
      { creatureId: 'stone_golem', count: 2 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'berserk',
      label: 'Arcane Mastery',
      description: 'Starts with Advanced Wisdom and specializes in high-tier mind control magic.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#c084fc', '#38bdf8', '#0f172a'],
  },
  cyra: {
    id: 'cyra',
    name: 'Cyra',
    title: 'Herald of Swiftness',
    faction: 'tower',
    heroClass: 'wizard',
    biography:
      'Diplomatic archmage whose gale-force Haste enchantments turn lumbering golems into relentless chargers.',
    startingStats: { attack: 0, defense: 0, power: 2, knowledge: 3 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'diplomacy', level: 'basic' },
    ],
    startingSpells: ['haste', 'magic_arrow'],
    startingArmy: [
      { creatureId: 'gremlin', count: 22 },
      { creatureId: 'stone_gargoyle', count: 5 },
      { creatureId: 'stone_golem', count: 2 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'haste',
      label: 'Haste',
      description: 'Casts Haste with enhanced speed effectiveness.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#67e8f9', '#f472b6', '#1e293b'],
  },

  // ---------------------------------------------------------------------------
  // INFERNO — Demoniacs (4) & Heretics (4)
  // ---------------------------------------------------------------------------
  calh: {
    id: 'calh',
    name: 'Calh',
    title: 'Commander of Gogs',
    faction: 'inferno',
    heroClass: 'demoniac',
    biography:
      'Ruthless pyromancer captain who rallies swarming gogs and magogs to rain brimstone across the front.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'archery', level: 'basic' },
      { skillId: 'scouting', level: 'basic' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'imp', count: 16 },
      { creatureId: 'gog', count: 6 },
      { creatureId: 'gog', count: 4 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'gog',
      label: 'Gogs',
      description: 'Gogs and Magogs gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#f97316', '#dc2626', '#18181b'],
  },
  fiona: {
    id: 'fiona',
    name: 'Fiona',
    title: 'Mistress of Cerberi',
    faction: 'inferno',
    heroClass: 'demoniac',
    biography:
      'Fierce beast-tamer of Eeofol whose packs of Hell Hounds tear apart enemy archers before they can loose a shaft.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'scouting', level: 'advanced' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'imp', count: 14 },
      { creatureId: 'hell_hound', count: 5 },
      { creatureId: 'gog', count: 4 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'hell_hound',
      label: 'Hell Hounds',
      description: 'Hell Hounds and Cerberi gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#ef4444', '#fb923c', '#1c1917'],
  },
  marius: {
    id: 'marius',
    name: 'Marius',
    title: 'Warchief of the Pit',
    faction: 'inferno',
    heroClass: 'demoniac',
    biography:
      'Horned legionnaire who leads frontline Demon phalanxes straight into the teeth of Erathian steel.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'armorer', level: 'advanced' },
    ],
    startingSpells: [],
    startingArmy: [
      { creatureId: 'imp', count: 16 },
      { creatureId: 'gog', count: 5 },
      { creatureId: 'demon', count: 3 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'demon',
      label: 'Demons',
      description: 'Demons and Horned Demons gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#b91c1c', '#f59e0b', '#09090b'],
  },
  rashka: {
    id: 'rashka',
    name: 'Rashka',
    title: 'Prince of Efreet',
    faction: 'inferno',
    heroClass: 'demoniac',
    biography:
      'Volcanic warlord allied with the blazing Efreeti lords, striking with overwhelming flame and fury.',
    startingStats: { attack: 2, defense: 2, power: 1, knowledge: 1 },
    startingSkills: [
      { skillId: 'scholar', level: 'basic' },
      { skillId: 'wisdom', level: 'basic' },
    ],
    startingSpells: ['bloodlust'],
    startingArmy: [
      { creatureId: 'imp', count: 18 },
      { creatureId: 'gog', count: 6 },
      { creatureId: 'hell_hound', count: 3 },
    ],
    specialty: {
      kind: 'creature',
      targetId: 'efreeti',
      label: 'Efreeti',
      description: 'Efreeti and Efreet Sultans gain +1 Speed and bonus Attack/Defense scaling with level.',
      flatBonus: 1,
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#fb923c', '#facc15', '#27100c'],
  },
  xarfax: {
    id: 'xarfax',
    name: 'Xarfax',
    title: 'Lord of Fireballs',
    faction: 'inferno',
    heroClass: 'heretic',
    biography:
      'Kreegan battle-mage who delights in incinerating tightly packed infantry beneath roaring Fireballs.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'fire_magic', level: 'basic' },
    ],
    startingSpells: ['fireball', 'bloodlust'],
    startingArmy: [
      { creatureId: 'imp', count: 18 },
      { creatureId: 'gog', count: 6 },
      { creatureId: 'hell_hound', count: 2 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'fireball',
      label: 'Fireball',
      description: 'Casts Fireball with +5% bonus spell damage per hero level.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#f97316', '#ef4444', '#18181b'],
  },
  zyidar: {
    id: 'zyidar',
    name: 'Zydar',
    title: 'Arch-Heretic of Sorcery',
    faction: 'inferno',
    heroClass: 'heretic',
    biography:
      'Master occultist of Eeofol’s volcanic spires whose destructive spells burn hotter with every campaign.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'sorcery', level: 'basic' },
    ],
    startingSpells: ['magic_arrow', 'curse'],
    startingArmy: [
      { creatureId: 'imp', count: 16 },
      { creatureId: 'gog', count: 6 },
      { creatureId: 'hell_hound', count: 2 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'sorcery',
      label: 'Sorcery',
      description: 'Receives a +5% bonus per hero level to the Sorcery spell damage skill.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#dc2626', '#c084fc', '#09090b'],
  },
  ayden: {
    id: 'ayden',
    name: 'Ayden',
    title: 'Seeker of Dark Lore',
    faction: 'inferno',
    heroClass: 'heretic',
    biography:
      'Scholar of forbidden Kreegan grimoires possessing an extraordinary reservoir of arcane Spell Points.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'intelligence', level: 'basic' },
    ],
    startingSpells: ['view_earth', 'magic_arrow'],
    startingArmy: [
      { creatureId: 'imp', count: 16 },
      { creatureId: 'gog', count: 5 },
      { creatureId: 'hell_hound', count: 3 },
    ],
    specialty: {
      kind: 'skill',
      targetId: 'intelligence',
      label: 'Intelligence',
      description: 'Receives a +5% bonus per hero level to maximum Spell Points via Intelligence.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#f59e0b', '#7c2d12', '#0f172a'],
  },
  ash: {
    id: 'ash',
    name: 'Ash',
    title: 'Acolyte of Bloodlust',
    faction: 'inferno',
    heroClass: 'heretic',
    biography:
      'Zealous war-priestess whose maddening Bloodlust chants drive demonic warbands into unstoppable frenzies.',
    startingStats: { attack: 1, defense: 1, power: 2, knowledge: 1 },
    startingSkills: [
      { skillId: 'wisdom', level: 'basic' },
      { skillId: 'eagle_eye', level: 'basic' },
    ],
    startingSpells: ['bloodlust', 'curse'],
    startingArmy: [
      { creatureId: 'imp', count: 18 },
      { creatureId: 'gog', count: 6 },
      { creatureId: 'hell_hound', count: 2 },
    ],
    specialty: {
      kind: 'spell',
      targetId: 'bloodlust',
      label: 'Bloodlust',
      description: 'Casts Bloodlust with enhanced Attack bonus per hero level.',
      perLevelBonus: 0.05,
    },
    portraitPalette: ['#ef4444', '#fde047', '#18181b'],
  },
};

export const HERO_LIST: HeroTemplate[] = Object.values(HEROES);

export function syncHeroList(): void {
  HERO_LIST.splice(0, HERO_LIST.length, ...Object.values(HEROES));
}

export function getHeroTemplate(id: string): HeroTemplate | undefined {
  return HEROES[id];
}

export function getFactionHeroes(faction: FactionId): HeroTemplate[] {
  return HERO_LIST.filter((h) => h.faction === faction);
}
