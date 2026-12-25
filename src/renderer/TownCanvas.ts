// =============================================================================
// Heroes of Might & Magic (Chroniclz) — Living Illustrated Town Diorama Controller
// =============================================================================
// Renders full-bleed painted HD town panoramas (`/assets/towns/castle_panorama.png`
// & `/assets/towns/necropolis_panorama.png`) with graceful procedural fallback,
// layered with living PixiJS animations (drifting alpine clouds / aurora ribbons,
// cascading waterfall / cyan spectral river shimmer, flickering brazier point
// lights & GPU bloom), integrated gilded/spectral interactive hotspots for
// constructed buildings, AND a glowing holographic cyan/gold architectural
// blueprint scaffolding overlay (`setPreviewBuilding`) for unbuilt structures!

import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import type { BuildingId, FactionId, TownState } from '../core/types';
import {
  SpriteFactory,
  loadIllustratedTexture,
  spriteFactory as defaultSpriteFactory,
} from './spriteFactory';
import { EffectsManager, type DynamicLightSpec } from './effects';
import {
  getGraphicsQualityProfile,
  loadGraphicsQuality,
  type GraphicsQuality,
} from './graphicsQuality';

const TOWN_W = 1280;
const TOWN_H = 520;

export interface TownCanvasCallbacks {
  onBuildingClick?: (buildingId: BuildingId) => void;
  onBuildingHover?: (buildingId: BuildingId | null) => void;
}

interface BuildingSlotLayout {
  chain: BuildingId[];
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  labelMap: Partial<Record<BuildingId, string>>;
  emissiveColor?: number;
}

const CASTLE_LAYOUT: BuildingSlotLayout[] = [
  {
    chain: ['castle', 'citadel', 'fort'],
    x: 640,
    y: 226,
    w: 230,
    h: 112,
    zIndex: 10,
    labelMap: { fort: 'Fort', citadel: 'Citadel', castle: 'Castle' },
    emissiveColor: 0xfde047,
  },
  {
    chain: ['grail_building'],
    x: 640,
    y: 120,
    w: 104,
    h: 114,
    zIndex: 14,
    labelMap: { grail_building: 'Colossus (Grail)' },
    emissiveColor: 0xfde047,
  },
  {
    chain: ['dwelling_7_upg', 'dwelling_7'],
    x: 912,
    y: 158,
    w: 132,
    h: 108,
    zIndex: 15,
    labelMap: { dwelling_7: 'Portal of Glory', dwelling_7_upg: 'Upg. Portal of Glory' },
    emissiveColor: 0xbae6fd,
  },
  {
    chain: ['mage_guild_5', 'mage_guild_4', 'mage_guild_3', 'mage_guild_2', 'mage_guild_1'],
    x: 1086,
    y: 214,
    w: 98,
    h: 136,
    zIndex: 18,
    labelMap: {
      mage_guild_1: 'Mage Guild L1',
      mage_guild_2: 'Mage Guild L2',
      mage_guild_3: 'Mage Guild L3',
      mage_guild_4: 'Mage Guild L4',
      mage_guild_5: 'Mage Guild L5',
    },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['capitol', 'city_hall', 'town_hall', 'village_hall'],
    x: 346,
    y: 250,
    w: 162,
    h: 110,
    zIndex: 20,
    labelMap: {
      village_hall: 'Village Hall',
      town_hall: 'Town Hall',
      city_hall: 'City Hall',
      capitol: 'Capitol',
    },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['dwelling_3_upg', 'dwelling_3'],
    x: 168,
    y: 204,
    w: 108,
    h: 112,
    zIndex: 16,
    labelMap: { dwelling_3: 'Griffin Tower', dwelling_3_upg: 'Upg. Griffin Tower' },
  },
  {
    chain: ['griffin_bastion'],
    x: 78,
    y: 256,
    w: 84,
    h: 72,
    zIndex: 17,
    labelMap: { griffin_bastion: 'Griffin Bastion' },
  },
  {
    chain: ['dwelling_5_upg', 'dwelling_5'],
    x: 822,
    y: 288,
    w: 126,
    h: 96,
    zIndex: 24,
    labelMap: { dwelling_5: 'Monastery', dwelling_5_upg: 'Upg. Monastery' },
  },
  {
    chain: ['dwelling_6_upg', 'dwelling_6'],
    x: 506,
    y: 340,
    w: 146,
    h: 84,
    zIndex: 28,
    labelMap: { dwelling_6: 'Training Grounds', dwelling_6_upg: 'Upg. Training Grounds' },
  },
  {
    chain: ['stables'],
    x: 690,
    y: 352,
    w: 116,
    h: 72,
    zIndex: 29,
    labelMap: { stables: 'Stables' },
  },
  {
    chain: ['dwelling_4_upg', 'dwelling_4'],
    x: 208,
    y: 332,
    w: 122,
    h: 84,
    zIndex: 26,
    labelMap: { dwelling_4: 'Barracks', dwelling_4_upg: 'Upg. Barracks' },
  },
  {
    chain: ['brotherhood_of_the_sword'],
    x: 96,
    y: 358,
    w: 92,
    h: 70,
    zIndex: 27,
    labelMap: { brotherhood_of_the_sword: 'Brotherhood of the Sword' },
  },
  {
    chain: ['dwelling_1_upg', 'dwelling_1'],
    x: 158,
    y: 428,
    w: 112,
    h: 74,
    zIndex: 35,
    labelMap: { dwelling_1: 'Guardhouse', dwelling_1_upg: 'Upg. Guardhouse' },
  },
  {
    chain: ['dwelling_2_upg', 'dwelling_2'],
    x: 318,
    y: 420,
    w: 100,
    h: 86,
    zIndex: 34,
    labelMap: { dwelling_2: "Archers' Tower", dwelling_2_upg: "Upg. Archers' Tower" },
  },
  {
    chain: ['tavern'],
    x: 472,
    y: 432,
    w: 118,
    h: 74,
    zIndex: 36,
    labelMap: { tavern: 'Tavern' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['marketplace'],
    x: 642,
    y: 438,
    w: 126,
    h: 72,
    zIndex: 37,
    labelMap: { marketplace: 'Marketplace' },
  },
  {
    chain: ['resource_silo'],
    x: 782,
    y: 440,
    w: 94,
    h: 68,
    zIndex: 38,
    labelMap: { resource_silo: 'Resource Silo' },
  },
  {
    chain: ['blacksmith'],
    x: 928,
    y: 418,
    w: 112,
    h: 74,
    zIndex: 36,
    labelMap: { blacksmith: 'Blacksmith' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['shipyard'],
    x: 1118,
    y: 434,
    w: 140,
    h: 78,
    zIndex: 40,
    labelMap: { shipyard: 'Shipyard' },
  },
  {
    chain: ['lighthouse'],
    x: 1192,
    y: 332,
    w: 68,
    h: 116,
    zIndex: 30,
    labelMap: { lighthouse: 'Lighthouse' },
    emissiveColor: 0xfef08a,
  },
];

const NECROPOLIS_LAYOUT: BuildingSlotLayout[] = [
  {
    chain: ['castle', 'citadel', 'fort'],
    x: 640,
    y: 224,
    w: 240,
    h: 118,
    zIndex: 10,
    labelMap: { fort: 'Fort', citadel: 'Citadel', castle: 'Castle' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['grail_building'],
    x: 640,
    y: 120,
    w: 106,
    h: 118,
    zIndex: 14,
    labelMap: { grail_building: 'Soul Prison (Grail)' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_7_upg', 'dwelling_7'],
    x: 918,
    y: 158,
    w: 140,
    h: 112,
    zIndex: 15,
    labelMap: { dwelling_7: 'Dragon Vault', dwelling_7_upg: 'Upg. Dragon Vault' },
    emissiveColor: 0x22d3ee,
  },
  {
    chain: ['mage_guild_5', 'mage_guild_4', 'mage_guild_3', 'mage_guild_2', 'mage_guild_1'],
    x: 1088,
    y: 214,
    w: 98,
    h: 144,
    zIndex: 18,
    labelMap: {
      mage_guild_1: 'Mage Guild L1',
      mage_guild_2: 'Mage Guild L2',
      mage_guild_3: 'Mage Guild L3',
      mage_guild_4: 'Mage Guild L4',
      mage_guild_5: 'Mage Guild L5',
    },
    emissiveColor: 0xa855f7,
  },
  {
    chain: ['capitol', 'city_hall', 'town_hall', 'village_hall'],
    x: 348,
    y: 248,
    w: 162,
    h: 112,
    zIndex: 20,
    labelMap: {
      village_hall: 'Village Hall',
      town_hall: 'Town Hall',
      city_hall: 'City Hall',
      capitol: 'Capitol',
    },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_5_upg', 'dwelling_5'],
    x: 166,
    y: 210,
    w: 114,
    h: 114,
    zIndex: 16,
    labelMap: { dwelling_5: 'Mausoleum', dwelling_5_upg: 'Upg. Mausoleum' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['necromancy_amplifier'],
    x: 82,
    y: 274,
    w: 88,
    h: 92,
    zIndex: 18,
    labelMap: { necromancy_amplifier: 'Necromancy Amplifier' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_4_upg', 'dwelling_4'],
    x: 822,
    y: 288,
    w: 128,
    h: 100,
    zIndex: 24,
    labelMap: { dwelling_4: 'Estate', dwelling_4_upg: 'Upg. Estate' },
    emissiveColor: 0xef4444,
  },
  {
    chain: ['dwelling_6_upg', 'dwelling_6'],
    x: 508,
    y: 338,
    w: 146,
    h: 88,
    zIndex: 28,
    labelMap: { dwelling_6: 'Hall of Darkness', dwelling_6_upg: 'Upg. Hall of Darkness' },
    emissiveColor: 0xef4444,
  },
  {
    chain: ['skeleton_transformer'],
    x: 694,
    y: 350,
    w: 116,
    h: 78,
    zIndex: 29,
    labelMap: { skeleton_transformer: 'Skeleton Transformer' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_3_upg', 'dwelling_3'],
    x: 206,
    y: 332,
    w: 122,
    h: 84,
    zIndex: 26,
    labelMap: { dwelling_3: 'Tomb of Souls', dwelling_3_upg: 'Upg. Tomb of Souls' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['cover_of_darkness'],
    x: 96,
    y: 364,
    w: 92,
    h: 76,
    zIndex: 27,
    labelMap: { cover_of_darkness: 'Cover of Darkness' },
    emissiveColor: 0x9333ea,
  },
  {
    chain: ['dwelling_1_upg', 'dwelling_1'],
    x: 158,
    y: 428,
    w: 112,
    h: 76,
    zIndex: 35,
    labelMap: { dwelling_1: 'Cursed Temple', dwelling_1_upg: 'Upg. Cursed Temple' },
  },
  {
    chain: ['unearthed_graves'],
    x: 58,
    y: 440,
    w: 84,
    h: 64,
    zIndex: 36,
    labelMap: { unearthed_graves: 'Unearthed Graves' },
  },
  {
    chain: ['dwelling_2_upg', 'dwelling_2'],
    x: 316,
    y: 422,
    w: 114,
    h: 80,
    zIndex: 34,
    labelMap: { dwelling_2: 'Graveyard', dwelling_2_upg: 'Upg. Graveyard' },
  },
  {
    chain: ['tavern'],
    x: 472,
    y: 432,
    w: 118,
    h: 74,
    zIndex: 36,
    labelMap: { tavern: 'Tavern' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['marketplace'],
    x: 642,
    y: 438,
    w: 126,
    h: 72,
    zIndex: 37,
    labelMap: { marketplace: 'Marketplace' },
  },
  {
    chain: ['resource_silo'],
    x: 782,
    y: 440,
    w: 94,
    h: 68,
    zIndex: 38,
    labelMap: { resource_silo: 'Resource Silo' },
  },
  {
    chain: ['blacksmith'],
    x: 928,
    y: 418,
    w: 112,
    h: 74,
    zIndex: 36,
    labelMap: { blacksmith: 'Blacksmith' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['shipyard'],
    x: 1118,
    y: 434,
    w: 140,
    h: 78,
    zIndex: 40,
    labelMap: { shipyard: 'Shipyard' },
  },
];

const RAMPART_LAYOUT: BuildingSlotLayout[] = [
  {
    chain: ['castle', 'citadel', 'fort'],
    x: 640,
    y: 224,
    w: 234,
    h: 112,
    zIndex: 10,
    labelMap: { fort: 'Fort', citadel: 'Citadel', castle: 'Castle' },
    emissiveColor: 0xfde047,
  },
  {
    chain: ['grail_building'],
    x: 640,
    y: 118,
    w: 108,
    h: 116,
    zIndex: 14,
    labelMap: { grail_building: 'Spirit Guardian (Grail)' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_7_upg', 'dwelling_7'],
    x: 932,
    y: 158,
    w: 138,
    h: 110,
    zIndex: 15,
    labelMap: { dwelling_7: 'Dragon Cliffs', dwelling_7_upg: 'Upg. Dragon Cliffs' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['mage_guild_5', 'mage_guild_4', 'mage_guild_3', 'mage_guild_2', 'mage_guild_1'],
    x: 1094,
    y: 214,
    w: 98,
    h: 138,
    zIndex: 18,
    labelMap: {
      mage_guild_1: 'Mage Guild L1',
      mage_guild_2: 'Mage Guild L2',
      mage_guild_3: 'Mage Guild L3',
      mage_guild_4: 'Mage Guild L4',
      mage_guild_5: 'Mage Guild L5',
    },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['capitol', 'city_hall', 'town_hall', 'village_hall'],
    x: 344,
    y: 248,
    w: 162,
    h: 110,
    zIndex: 20,
    labelMap: {
      village_hall: 'Village Hall',
      town_hall: 'Town Hall',
      city_hall: 'City Hall',
      capitol: 'Capitol',
    },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['dwelling_3_upg', 'dwelling_3'],
    x: 166,
    y: 204,
    w: 110,
    h: 112,
    zIndex: 16,
    labelMap: { dwelling_3: 'Homestead', dwelling_3_upg: 'Upg. Homestead' },
  },
  {
    chain: ['mystic_pond'],
    x: 78,
    y: 266,
    w: 92,
    h: 76,
    zIndex: 17,
    labelMap: { mystic_pond: 'Mystic Pond' },
    emissiveColor: 0x22d3ee,
  },
  {
    chain: ['dwelling_5_upg', 'dwelling_5'],
    x: 822,
    y: 288,
    w: 126,
    h: 98,
    zIndex: 24,
    labelMap: { dwelling_5: 'Dendroid Arches', dwelling_5_upg: 'Upg. Dendroid Arches' },
    emissiveColor: 0x4ade80,
  },
  {
    chain: ['dwelling_6_upg', 'dwelling_6'],
    x: 506,
    y: 340,
    w: 146,
    h: 86,
    zIndex: 28,
    labelMap: { dwelling_6: 'Unicorn Glade', dwelling_6_upg: 'Upg. Unicorn Glade' },
    emissiveColor: 0xfef08a,
  },
  {
    chain: ['fountain_of_fortune'],
    x: 694,
    y: 350,
    w: 112,
    h: 74,
    zIndex: 29,
    labelMap: { fountain_of_fortune: 'Fountain of Fortune' },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['dwelling_4_upg', 'dwelling_4'],
    x: 206,
    y: 332,
    w: 122,
    h: 84,
    zIndex: 26,
    labelMap: { dwelling_4: 'Enchanted Spring', dwelling_4_upg: 'Upg. Enchanted Spring' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['treasury'],
    x: 92,
    y: 360,
    w: 94,
    h: 72,
    zIndex: 27,
    labelMap: { treasury: 'Treasury' },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['dwelling_1_upg', 'dwelling_1'],
    x: 158,
    y: 428,
    w: 112,
    h: 74,
    zIndex: 35,
    labelMap: { dwelling_1: 'Centaur Stables', dwelling_1_upg: 'Upg. Centaur Stables' },
  },
  {
    chain: ['dwelling_2_upg', 'dwelling_2'],
    x: 318,
    y: 420,
    w: 106,
    h: 84,
    zIndex: 34,
    labelMap: { dwelling_2: 'Dwarf Cottage', dwelling_2_upg: 'Upg. Dwarf Cottage' },
  },
  {
    chain: ['tavern'],
    x: 472,
    y: 432,
    w: 118,
    h: 74,
    zIndex: 36,
    labelMap: { tavern: 'Tavern' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['marketplace'],
    x: 642,
    y: 438,
    w: 126,
    h: 72,
    zIndex: 37,
    labelMap: { marketplace: 'Marketplace' },
  },
  {
    chain: ['resource_silo'],
    x: 782,
    y: 440,
    w: 94,
    h: 68,
    zIndex: 38,
    labelMap: { resource_silo: 'Resource Silo' },
  },
  {
    chain: ['blacksmith'],
    x: 928,
    y: 418,
    w: 112,
    h: 74,
    zIndex: 36,
    labelMap: { blacksmith: 'Blacksmith' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['shipyard'],
    x: 1118,
    y: 434,
    w: 140,
    h: 78,
    zIndex: 40,
    labelMap: { shipyard: 'Shipyard' },
  },
];

const TOWER_LAYOUT: BuildingSlotLayout[] = [
  {
    chain: ['castle', 'citadel', 'fort'],
    x: 640,
    y: 224,
    w: 236,
    h: 114,
    zIndex: 10,
    labelMap: { fort: 'Fort', citadel: 'Citadel', castle: 'Castle' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['grail_building'],
    x: 640,
    y: 116,
    w: 114,
    h: 116,
    zIndex: 14,
    labelMap: { grail_building: 'Skyship (Grail)' },
    emissiveColor: 0x7dd3fc,
  },
  {
    chain: ['dwelling_7_upg', 'dwelling_7'],
    x: 922,
    y: 154,
    w: 138,
    h: 112,
    zIndex: 15,
    labelMap: { dwelling_7: 'Cloud Temple', dwelling_7_upg: 'Upg. Cloud Temple' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['mage_guild_5', 'mage_guild_4', 'mage_guild_3', 'mage_guild_2', 'mage_guild_1'],
    x: 1088,
    y: 212,
    w: 98,
    h: 144,
    zIndex: 18,
    labelMap: {
      mage_guild_1: 'Mage Guild L1',
      mage_guild_2: 'Mage Guild L2',
      mage_guild_3: 'Mage Guild L3',
      mage_guild_4: 'Mage Guild L4',
      mage_guild_5: 'Mage Guild L5',
    },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['library'],
    x: 1192,
    y: 288,
    w: 84,
    h: 106,
    zIndex: 20,
    labelMap: { library: 'Library' },
    emissiveColor: 0x67e8f9,
  },
  {
    chain: ['capitol', 'city_hall', 'town_hall', 'village_hall'],
    x: 348,
    y: 248,
    w: 162,
    h: 112,
    zIndex: 20,
    labelMap: {
      village_hall: 'Village Hall',
      town_hall: 'Town Hall',
      city_hall: 'City Hall',
      capitol: 'Capitol',
    },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['dwelling_4_upg', 'dwelling_4'],
    x: 166,
    y: 206,
    w: 112,
    h: 114,
    zIndex: 16,
    labelMap: { dwelling_4: 'Mage Tower', dwelling_4_upg: 'Upg. Mage Tower' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['lookout_tower'],
    x: 74,
    y: 224,
    w: 80,
    h: 108,
    zIndex: 17,
    labelMap: { lookout_tower: 'Lookout Tower' },
    emissiveColor: 0x7dd3fc,
  },
  {
    chain: ['dwelling_5_upg', 'dwelling_5'],
    x: 822,
    y: 288,
    w: 126,
    h: 98,
    zIndex: 24,
    labelMap: { dwelling_5: 'Altar of Wishes', dwelling_5_upg: 'Upg. Altar of Wishes' },
    emissiveColor: 0xfde047,
  },
  {
    chain: ['dwelling_6_upg', 'dwelling_6'],
    x: 508,
    y: 340,
    w: 146,
    h: 86,
    zIndex: 28,
    labelMap: { dwelling_6: 'Golden Pavilion', dwelling_6_upg: 'Upg. Golden Pavilion' },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['wall_of_knowledge'],
    x: 694,
    y: 350,
    w: 116,
    h: 74,
    zIndex: 29,
    labelMap: { wall_of_knowledge: 'Wall of Knowledge' },
    emissiveColor: 0x38bdf8,
  },
  {
    chain: ['dwelling_3_upg', 'dwelling_3'],
    x: 206,
    y: 332,
    w: 122,
    h: 84,
    zIndex: 26,
    labelMap: { dwelling_3: 'Golem Factory', dwelling_3_upg: 'Upg. Golem Factory' },
  },
  {
    chain: ['artifact_merchants'],
    x: 92,
    y: 360,
    w: 96,
    h: 74,
    zIndex: 27,
    labelMap: { artifact_merchants: 'Artifact Merchants' },
    emissiveColor: 0xfde047,
  },
  {
    chain: ['dwelling_1_upg', 'dwelling_1'],
    x: 158,
    y: 428,
    w: 112,
    h: 76,
    zIndex: 35,
    labelMap: { dwelling_1: 'Workshop', dwelling_1_upg: 'Upg. Workshop' },
  },
  {
    chain: ['dwelling_2_upg', 'dwelling_2'],
    x: 318,
    y: 420,
    w: 108,
    h: 84,
    zIndex: 34,
    labelMap: { dwelling_2: 'Parapet', dwelling_2_upg: 'Upg. Parapet' },
  },
  {
    chain: ['tavern'],
    x: 472,
    y: 432,
    w: 118,
    h: 74,
    zIndex: 36,
    labelMap: { tavern: 'Tavern' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['marketplace'],
    x: 642,
    y: 438,
    w: 126,
    h: 72,
    zIndex: 37,
    labelMap: { marketplace: 'Marketplace' },
  },
  {
    chain: ['resource_silo'],
    x: 782,
    y: 440,
    w: 94,
    h: 68,
    zIndex: 38,
    labelMap: { resource_silo: 'Resource Silo' },
  },
  {
    chain: ['blacksmith'],
    x: 928,
    y: 418,
    w: 112,
    h: 74,
    zIndex: 36,
    labelMap: { blacksmith: 'Blacksmith' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['shipyard'],
    x: 1118,
    y: 434,
    w: 140,
    h: 78,
    zIndex: 40,
    labelMap: { shipyard: 'Shipyard' },
  },
];

const INFERNO_LAYOUT: BuildingSlotLayout[] = [
  {
    chain: ['castle', 'citadel', 'fort'],
    x: 640,
    y: 224,
    w: 240,
    h: 118,
    zIndex: 10,
    labelMap: { fort: 'Fort', citadel: 'Citadel', castle: 'Castle' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['grail_building'],
    x: 640,
    y: 118,
    w: 108,
    h: 118,
    zIndex: 14,
    labelMap: { grail_building: 'Deity of Fire (Grail)' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['dwelling_7_upg', 'dwelling_7'],
    x: 920,
    y: 158,
    w: 138,
    h: 112,
    zIndex: 15,
    labelMap: { dwelling_7: 'Forsaken Palace', dwelling_7_upg: 'Upg. Forsaken Palace' },
    emissiveColor: 0xef4444,
  },
  {
    chain: ['mage_guild_5', 'mage_guild_4', 'mage_guild_3', 'mage_guild_2', 'mage_guild_1'],
    x: 1088,
    y: 214,
    w: 98,
    h: 142,
    zIndex: 18,
    labelMap: {
      mage_guild_1: 'Mage Guild L1',
      mage_guild_2: 'Mage Guild L2',
      mage_guild_3: 'Mage Guild L3',
      mage_guild_4: 'Mage Guild L4',
      mage_guild_5: 'Mage Guild L5',
    },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['brimstone_stormclouds'],
    x: 1192,
    y: 294,
    w: 88,
    h: 96,
    zIndex: 20,
    labelMap: { brimstone_stormclouds: 'Brimstone Stormclouds' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['capitol', 'city_hall', 'town_hall', 'village_hall'],
    x: 348,
    y: 248,
    w: 162,
    h: 112,
    zIndex: 20,
    labelMap: {
      village_hall: 'Village Hall',
      town_hall: 'Town Hall',
      city_hall: 'City Hall',
      capitol: 'Capitol',
    },
    emissiveColor: 0xfacc15,
  },
  {
    chain: ['dwelling_5_upg', 'dwelling_5'],
    x: 166,
    y: 210,
    w: 114,
    h: 112,
    zIndex: 16,
    labelMap: { dwelling_5: 'Hell Hole', dwelling_5_upg: 'Upg. Hell Hole' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['castle_gate'],
    x: 82,
    y: 274,
    w: 90,
    h: 92,
    zIndex: 18,
    labelMap: { castle_gate: 'Castle Gate' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['dwelling_4_upg', 'dwelling_4'],
    x: 822,
    y: 288,
    w: 128,
    h: 100,
    zIndex: 24,
    labelMap: { dwelling_4: 'Demon Gate', dwelling_4_upg: 'Upg. Demon Gate' },
    emissiveColor: 0xef4444,
  },
  {
    chain: ['dwelling_6_upg', 'dwelling_6'],
    x: 508,
    y: 338,
    w: 146,
    h: 88,
    zIndex: 28,
    labelMap: { dwelling_6: 'Fire Lake', dwelling_6_upg: 'Upg. Fire Lake' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['birthing_pools'],
    x: 694,
    y: 350,
    w: 114,
    h: 76,
    zIndex: 29,
    labelMap: { birthing_pools: 'Birthing Pools' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['dwelling_3_upg', 'dwelling_3'],
    x: 206,
    y: 332,
    w: 122,
    h: 84,
    zIndex: 26,
    labelMap: { dwelling_3: 'Kennels', dwelling_3_upg: 'Upg. Kennels' },
  },
  {
    chain: ['order_of_fire'],
    x: 94,
    y: 364,
    w: 92,
    h: 74,
    zIndex: 27,
    labelMap: { order_of_fire: 'Order of Fire' },
    emissiveColor: 0xef4444,
  },
  {
    chain: ['dwelling_1_upg', 'dwelling_1'],
    x: 158,
    y: 428,
    w: 112,
    h: 76,
    zIndex: 35,
    labelMap: { dwelling_1: 'Imp Crucible', dwelling_1_upg: 'Upg. Imp Crucible' },
  },
  {
    chain: ['cages'],
    x: 58,
    y: 440,
    w: 84,
    h: 64,
    zIndex: 36,
    labelMap: { cages: 'Cages' },
  },
  {
    chain: ['dwelling_2_upg', 'dwelling_2'],
    x: 316,
    y: 422,
    w: 114,
    h: 80,
    zIndex: 34,
    labelMap: { dwelling_2: 'Hall of Sins', dwelling_2_upg: 'Upg. Hall of Sins' },
  },
  {
    chain: ['tavern'],
    x: 472,
    y: 432,
    w: 118,
    h: 74,
    zIndex: 36,
    labelMap: { tavern: 'Tavern' },
    emissiveColor: 0xfb923c,
  },
  {
    chain: ['marketplace'],
    x: 642,
    y: 438,
    w: 126,
    h: 72,
    zIndex: 37,
    labelMap: { marketplace: 'Marketplace' },
  },
  {
    chain: ['resource_silo'],
    x: 782,
    y: 440,
    w: 94,
    h: 68,
    zIndex: 38,
    labelMap: { resource_silo: 'Resource Silo' },
  },
  {
    chain: ['blacksmith'],
    x: 928,
    y: 418,
    w: 112,
    h: 74,
    zIndex: 36,
    labelMap: { blacksmith: 'Blacksmith' },
    emissiveColor: 0xf97316,
  },
  {
    chain: ['shipyard'],
    x: 1118,
    y: 434,
    w: 140,
    h: 78,
    zIndex: 40,
    labelMap: { shipyard: 'Shipyard' },
  },
];

function getFactionLayout(faction: FactionId): BuildingSlotLayout[] {
  switch (faction) {
    case 'necropolis':
      return NECROPOLIS_LAYOUT;
    case 'rampart':
      return RAMPART_LAYOUT;
    case 'tower':
      return TOWER_LAYOUT;
    case 'inferno':
      return INFERNO_LAYOUT;
    default:
      return CASTLE_LAYOUT;
  }
}

function getFactionAccentNum(faction: FactionId): number {
  switch (faction) {
    case 'necropolis':
      return 0x34d399;
    case 'rampart':
      return 0x4ade80;
    case 'tower':
      return 0x38bdf8;
    case 'inferno':
      return 0xfb923c;
    default:
      return 0xfacc15;
  }
}

// -----------------------------------------------------------------------------
// Procedural Fallback Panorama Generator (used while/if PNG streams in)
// -----------------------------------------------------------------------------

const townPanoramaCache = new Map<FactionId, Texture>();

function getProceduralTownPanoramaTexture(faction: FactionId): Texture {
  const existing = townPanoramaCache.get(faction);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = TOWN_W;
  canvas.height = TOWN_H;
  const ctx = canvas.getContext('2d')!;

  if (faction === 'castle' || faction === 'rampart') {
    const isRampart = faction === 'rampart';
    const sky = ctx.createLinearGradient(0, 0, 0, 260);
    sky.addColorStop(0, isRampart ? '#134e4a' : '#173b73');
    sky.addColorStop(0.5, isRampart ? '#3b8c6e' : '#4c88c4');
    sky.addColorStop(1, isRampart ? '#d8f3dc' : '#dcebf7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, TOWN_W, 270);

    const sun = ctx.createRadialGradient(230, 86, 12, 230, 86, 260);
    sun.addColorStop(0, 'rgba(255, 250, 224, 0.95)');
    sun.addColorStop(0.4, 'rgba(253, 224, 130, 0.35)');
    sun.addColorStop(1, 'rgba(253, 224, 130, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 560, 320);

    const mGrad = ctx.createLinearGradient(0, 40, 0, 250);
    mGrad.addColorStop(0, isRampart ? '#dcfce7' : '#eef6ff');
    mGrad.addColorStop(0.4, isRampart ? '#4d7c66' : '#6e89ad');
    mGrad.addColorStop(1, isRampart ? '#1e3a2f' : '#374c6b');
    ctx.fillStyle = mGrad;
    ctx.beginPath();
    ctx.moveTo(0, 220);
    ctx.lineTo(150, 74);
    ctx.lineTo(310, 175);
    ctx.lineTo(520, 42);
    ctx.lineTo(740, 162);
    ctx.lineTo(950, 56);
    ctx.lineTo(1140, 152);
    ctx.lineTo(1280, 92);
    ctx.lineTo(1280, 260);
    ctx.lineTo(0, 260);
    ctx.closePath();
    ctx.fill();

    const hill1 = ctx.createLinearGradient(0, 180, 0, 420);
    hill1.addColorStop(0, isRampart ? '#2d7a46' : '#4d8c45');
    hill1.addColorStop(1, isRampart ? '#133820' : '#264d29');
    ctx.fillStyle = hill1;
    ctx.beginPath();
    ctx.moveTo(0, 235);
    ctx.quadraticCurveTo(340, 170, 680, 225);
    ctx.quadraticCurveTo(1000, 275, 1280, 195);
    ctx.lineTo(1280, TOWN_H);
    ctx.lineTo(0, TOWN_H);
    ctx.closePath();
    ctx.fill();
  } else if (faction === 'tower') {
    const sky = ctx.createLinearGradient(0, 0, 0, 260);
    sky.addColorStop(0, '#0f274d');
    sky.addColorStop(0.55, '#2b588f');
    sky.addColorStop(1, '#dbeafe');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, TOWN_W, 270);

    const mGrad = ctx.createLinearGradient(0, 40, 0, 260);
    mGrad.addColorStop(0, '#f8fafc');
    mGrad.addColorStop(0.45, '#93c5fd');
    mGrad.addColorStop(1, '#334155');
    ctx.fillStyle = mGrad;
    ctx.beginPath();
    ctx.moveTo(0, 230);
    ctx.lineTo(160, 62);
    ctx.lineTo(350, 170);
    ctx.lineTo(540, 38);
    ctx.lineTo(760, 158);
    ctx.lineTo(980, 52);
    ctx.lineTo(1280, 108);
    ctx.lineTo(1280, 265);
    ctx.lineTo(0, 265);
    ctx.closePath();
    ctx.fill();

    const snowGround = ctx.createLinearGradient(0, 200, 0, TOWN_H);
    snowGround.addColorStop(0, '#dbeafe');
    snowGround.addColorStop(0.5, '#94a3b8');
    snowGround.addColorStop(1, '#334155');
    ctx.fillStyle = snowGround;
    ctx.fillRect(0, 210, TOWN_W, TOWN_H - 210);
  } else if (faction === 'inferno') {
    const sky = ctx.createLinearGradient(0, 0, 0, 270);
    sky.addColorStop(0, '#140507');
    sky.addColorStop(0.55, '#450a0a');
    sky.addColorStop(1, '#7c2d12');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, TOWN_W, 270);

    ctx.fillStyle = '#1c0f12';
    ctx.beginPath();
    ctx.moveTo(0, 230);
    ctx.lineTo(170, 78);
    ctx.lineTo(340, 182);
    ctx.lineTo(560, 48);
    ctx.lineTo(780, 165);
    ctx.lineTo(1020, 66);
    ctx.lineTo(1280, 114);
    ctx.lineTo(1280, 270);
    ctx.lineTo(0, 270);
    ctx.closePath();
    ctx.fill();

    const basalt = ctx.createLinearGradient(0, 205, 0, TOWN_H);
    basalt.addColorStop(0, '#361614');
    basalt.addColorStop(0.6, '#221012');
    basalt.addColorStop(1, '#0e0709');
    ctx.fillStyle = basalt;
    ctx.fillRect(0, 210, TOWN_W, TOWN_H - 210);
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, 270);
    sky.addColorStop(0, '#070412');
    sky.addColorStop(0.55, '#1f1038');
    sky.addColorStop(1, '#3c1b4a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, TOWN_W, 270);

    const moonGlow = ctx.createRadialGradient(970, 86, 26, 970, 86, 195);
    moonGlow.addColorStop(0, 'rgba(241, 245, 255, 0.96)');
    moonGlow.addColorStop(0.24, 'rgba(192, 132, 252, 0.42)');
    moonGlow.addColorStop(0.6, 'rgba(56, 189, 248, 0.14)');
    moonGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(740, 0, 460, 290);

    ctx.fillStyle = '#140c21';
    ctx.beginPath();
    ctx.moveTo(0, 230);
    ctx.lineTo(130, 88);
    ctx.lineTo(270, 178);
    ctx.lineTo(480, 58);
    ctx.lineTo(660, 154);
    ctx.lineTo(840, 74);
    ctx.lineTo(1060, 168);
    ctx.lineTo(1280, 96);
    ctx.lineTo(1280, 270);
    ctx.lineTo(0, 270);
    ctx.closePath();
    ctx.fill();

    const ground = ctx.createLinearGradient(0, 200, 0, TOWN_H);
    ground.addColorStop(0, '#2c2238');
    ground.addColorStop(0.55, '#1d1626');
    ground.addColorStop(1, '#100c17');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 210, TOWN_W, TOWN_H - 210);
  }

  const tex = Texture.from(canvas);
  townPanoramaCache.set(faction, tex);
  return tex;
}

// -----------------------------------------------------------------------------
// Integrated Architectural Hotspots & Holographic Blueprint Scaffolding
// -----------------------------------------------------------------------------

function drawBuiltHotspotGraphic(
  g: Graphics,
  buildingId: BuildingId,
  faction: FactionId,
  w: number,
  h: number,
  hovered: boolean,
): void {
  g.clear();
  const isNecro = faction === 'necropolis';
  const accent = getFactionAccentNum(faction);
  const secondary = isNecro || faction === 'inferno' ? 0xfde047 : 0x60a5fa;
  const hw = w / 2;
  const hh = h / 2;

  // Transparent hit area covering the architectural zone
  g.roundRect(-hw, -hh, w, h, 10).fill({
    color: hovered ? accent : 0x000000,
    alpha: hovered ? 0.14 : 0.001,
  });

  if (hovered) {
    // Illuminated Royal Obsidian & Burnished Gold filigree corner brackets
    const arm = 16;
    g.moveTo(-hw, -hh + arm)
      .lineTo(-hw, -hh)
      .lineTo(-hw + arm, -hh)
      .moveTo(hw - arm, -hh)
      .lineTo(hw, -hh)
      .lineTo(hw, -hh + arm)
      .moveTo(hw, hh - arm)
      .lineTo(hw, hh)
      .lineTo(hw - arm, hh)
      .moveTo(-hw + arm, hh)
      .lineTo(-hw, hh)
      .lineTo(-hw, hh - arm)
      .stroke({ width: 2.6, color: accent, alpha: 0.95 });
  }

  // Subtle integrated glowing lantern/banner medallion marking constructed buildings
  const medY = hh - 10;
  const isGrail = buildingId === 'grail_building';
  const isUpgraded = buildingId.endsWith('_upg') || buildingId === 'castle' || buildingId === 'capitol';
  const r = isGrail ? 9 : hovered ? 8 : 6;

  // Glowing runic diamond plinth
  g.poly([0, medY - r - 2, r + 2, medY, 0, medY + r + 2, -r - 2, medY])
    .fill({ color: 0x0b0e18, alpha: 0.85 })
    .stroke({ width: hovered ? 2.2 : 1.5, color: isUpgraded || isGrail ? accent : secondary, alpha: 0.92 });
  g.circle(0, medY, r * 0.45).fill({
    color: isGrail ? 0xffffff : accent,
    alpha: hovered ? 1 : 0.85,
  });
}

/**
 * Renders the concept-art glowing cyan/gold holographic blueprint scaffolding
 * when previewing an unbuilt building from the Build Tree!
 */
function drawHolographicBlueprint(
  g: Graphics,
  faction: FactionId,
  w: number,
  h: number,
  pulse: number,
): void {
  g.clear();
  const isNecro = faction === 'necropolis';
  const holo = isNecro ? 0x38bdf8 : 0x67e8f9;
  const gold = isNecro ? 0x4ade80 : 0xfde047;
  const hw = w * 0.48;
  const hh = h * 0.48;

  // Soft holographic ground projection ellipse
  g.ellipse(0, hh, hw * 1.15, 16)
    .fill({ color: holo, alpha: 0.16 + pulse * 0.08 })
    .stroke({ width: 1.8, color: holo, alpha: 0.65 });

  // Translucent isometric blueprint volume (front + angled side + pitched roof)
  const frontL = -hw * 0.72;
  const frontR = hw * 0.25;
  const sideR = hw * 0.82;
  const eaveY = -hh * 0.12;
  const baseY = hh * 0.88;
  const roofPeakY = -hh * 0.95;

  // Holographic glass fill
  g.poly([frontL, baseY, frontL, eaveY, (frontL + frontR) / 2, roofPeakY, frontR, eaveY, frontR, baseY])
    .fill({ color: holo, alpha: 0.14 + pulse * 0.06 })
    .stroke({ width: 2, color: holo, alpha: 0.9 });

  g.poly([frontR, baseY, frontR, eaveY, sideR, eaveY - 12, sideR, baseY - 12])
    .fill({ color: holo, alpha: 0.1 })
    .stroke({ width: 1.8, color: holo, alpha: 0.8 });

  g.poly([
    (frontL + frontR) / 2,
    roofPeakY,
    (frontR + sideR) / 2 - 4,
    roofPeakY - 12,
    sideR,
    eaveY - 12,
    frontR,
    eaveY,
  ])
    .fill({ color: holo, alpha: 0.18 })
    .stroke({ width: 2, color: 0xe0f2fe, alpha: 0.92 });

  // Timber & arcane construction scaffolding beams + cross-bracing
  const scaffColor = 0xcbd5e1;
  g.moveTo(frontL - 10, baseY + 4)
    .lineTo(frontL - 10, eaveY - 10)
    .moveTo(frontR + 6, baseY + 4)
    .lineTo(frontR + 6, eaveY - 10)
    .moveTo(frontL - 14, eaveY + 18)
    .lineTo(frontR + 12, eaveY + 18)
    .moveTo(frontL - 10, baseY)
    .lineTo(frontR + 6, eaveY + 18)
    .moveTo(frontR + 6, baseY)
    .lineTo(frontL - 10, eaveY + 18)
    .stroke({ width: 1.6, color: scaffColor, alpha: 0.72 });

  // Glowing holographic arched doorway & ethereal builder figure silhouette
  const doorCx = (frontL + frontR) / 2;
  g.roundRect(doorCx - 11, baseY - 28, 22, 28, 8)
    .fill({ color: holo, alpha: 0.25 })
    .stroke({ width: 1.8, color: gold, alpha: 0.9 });
  g.circle(doorCx, baseY - 18, 3.5).fill({ color: 0xffffff, alpha: 0.9 });
  g.roundRect(doorCx - 3.5, baseY - 14, 7, 12, 2).fill({ color: 0xe0f2fe, alpha: 0.85 });
}

// -----------------------------------------------------------------------------
// TownCanvasController
// -----------------------------------------------------------------------------

interface RenderedBuildingSlot {
  buildingId: BuildingId;
  label: string;
  slot: BuildingSlotLayout;
  graphics: Graphics;
}

export class TownCanvasController {
  private readonly sprites: SpriteFactory;
  private readonly callbacks: TownCanvasCallbacks;
  private readonly effects: EffectsManager;

  private app: Application | null = null;
  private hostEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;
  private mounted = false;
  private mounting = false;

  private readonly sceneRoot = new Container();
  private readonly backdropSprite = new Sprite();
  private readonly atmosphereLayer = new Container();
  private readonly waterShimmerLayer = new Container();
  private readonly buildingLayer = new Container();
  private readonly previewContainer = new Container();
  private readonly previewGraphic = new Graphics();
  private readonly previewLabelBg = new Graphics();
  private readonly previewLabelText: Text;
  private readonly overlayLayer = new Container();
  private readonly tooltipContainer = new Container();
  private readonly tooltipBg = new Graphics();
  private readonly tooltipText: Text;

  private readonly clouds: Array<{ sprite: Graphics; speed: number; baseY: number; phase: number }> = [];
  private readonly shimmerDrops: Array<{ sprite: Graphics; speed: number; minY: number; maxY: number }> = [];
  private readonly renderedBuildings: RenderedBuildingSlot[] = [];

  private town: TownState | null = null;
  private hoveredBuildingId: BuildingId | null = null;
  private previewBuildingId: BuildingId | null = null;
  private previewSlot: BuildingSlotLayout | null = null;
  private loadedFactionBackdrop: FactionId | null = null;
  private viewW = TOWN_W;
  private viewH = TOWN_H;
  private sceneScale = 1;
  private sceneOffsetX = 0;
  private sceneOffsetY = 0;
  private animTime = 0;
  private graphicsQuality: GraphicsQuality;
  private inspectMode = false;
  private longPressTimer: number | null = null;
  private longPressTriggered = false;

  private readonly boundTicker: (ticker: { deltaMS: number }) => void;

  constructor(
    callbacks: TownCanvasCallbacks = {},
    sprites: SpriteFactory = defaultSpriteFactory,
    graphicsQuality: GraphicsQuality = loadGraphicsQuality(),
  ) {
    this.callbacks = callbacks;
    this.sprites = sprites;
    this.graphicsQuality = graphicsQuality;
    this.effects = new EffectsManager(this.sprites, graphicsQuality);

    this.tooltipText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: 15,
        fontWeight: '700',
        fill: '#fef9c3',
      }),
    });
    this.tooltipText.anchor.set(0.5);
    this.tooltipContainer.addChild(this.tooltipBg);
    this.tooltipContainer.addChild(this.tooltipText);
    this.tooltipContainer.visible = false;
    this.tooltipContainer.eventMode = 'none';

    this.previewLabelText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: 13,
        fontWeight: '700',
        fill: '#e0f2fe',
      }),
    });
    this.previewLabelText.anchor.set(0.5);
    this.previewContainer.addChild(this.previewGraphic);
    this.previewContainer.addChild(this.previewLabelBg);
    this.previewContainer.addChild(this.previewLabelText);
    this.previewContainer.visible = false;
    this.previewContainer.eventMode = 'none';

    this.boundTicker = (ticker) => this.tick(ticker.deltaMS / 1000);
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  public setInspectMode(enabled: boolean): void {
    this.inspectMode = enabled;
    if (!enabled) this.clearLongPress();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.effects.setGraphicsQuality(quality);
    if (this.app && !this.destroyed) {
      const profile = getGraphicsQualityProfile(quality);
      this.app.renderer.resolution = Math.min(window.devicePixelRatio || 1, profile.maxDpr);
      this.handleResize();
    }
  }

  public async mount(container: HTMLElement): Promise<void> {
    if (this.destroyed || this.mounted || this.mounting) return;
    this.mounting = true;
    this.hostEl = container;
    const w = Math.max(1, container.clientWidth || TOWN_W);
    const h = Math.max(1, container.clientHeight || TOWN_H);

    const profile = getGraphicsQualityProfile(this.graphicsQuality);
    const app = new Application();
    await app.init({
      width: w,
      height: h,
      background: 0x080a12,
      antialias: profile.antialias,
      resolution: Math.min(window.devicePixelRatio || 1, profile.maxDpr),
      autoDensity: true,
    });

    this.mounting = false;

    if (this.destroyed) {
      this.effects.destroy();
      app.destroy({ removeView: true }, { children: true });
      return;
    }

    this.app = app;
    this.mounted = true;

    const canvas = app.canvas;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    this.backdropSprite.anchor.set(0.5);
    this.buildingLayer.sortableChildren = true;
    this.sceneRoot.addChild(this.atmosphereLayer);
    this.sceneRoot.addChild(this.waterShimmerLayer);
    this.sceneRoot.addChild(this.buildingLayer);
    this.sceneRoot.addChild(this.previewContainer);
    this.effects.attachTo(this.sceneRoot, this.overlayLayer);
    this.sceneRoot.addChild(this.overlayLayer);
    this.sceneRoot.addChild(this.tooltipContainer);

    app.stage.addChild(this.backdropSprite);
    app.stage.addChild(this.sceneRoot);
    this.updateSceneFit(w, h);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }

    app.ticker.add(this.boundTicker);
    if (this.town) {
      this.syncTownScene();
    }
  }

  private handleResize(): void {
    if (!this.app || !this.hostEl || this.destroyed) return;
    const w = Math.max(1, this.hostEl.clientWidth);
    const h = Math.max(1, this.hostEl.clientHeight);
    this.app.renderer.resize(w, h);
    this.updateSceneFit(w, h);
  }

  private updateSceneFit(viewW: number, viewH: number): void {
    this.viewW = Math.max(1, viewW);
    this.viewH = Math.max(1, viewH);

    // Full-bleed edge-to-edge illustrated panorama (zero black letterbox strips)
    const texW = Math.max(1, this.backdropSprite.texture?.width || TOWN_W);
    const texH = Math.max(1, this.backdropSprite.texture?.height || TOWN_H);
    const coverScale = Math.max(this.viewW / texW, this.viewH / texH);
    this.backdropSprite.width = texW * coverScale;
    this.backdropSprite.height = texH * coverScale;
    this.backdropSprite.position.set(this.viewW / 2, this.viewH / 2);

    // Interactive town hotspots, holographic blueprints & tooltips cleanly contained
    const scale = Math.min(this.viewW / TOWN_W, this.viewH / TOWN_H);
    this.sceneScale = Math.max(0.25, scale);
    this.sceneOffsetX = (this.viewW - TOWN_W * this.sceneScale) / 2;
    this.sceneOffsetY = (this.viewH - TOWN_H * this.sceneScale) / 2;
    this.sceneRoot.scale.set(this.sceneScale);
    this.sceneRoot.position.set(this.sceneOffsetX, this.sceneOffsetY);
  }

  public updateTown(town: TownState): void {
    this.town = town;
    if (this.mounted) {
      this.syncTownScene();
    }
  }

  /**
   * Displays a glowing holographic cyan/gold blueprint construction scaffold on
   * the Town Panorama when hovering or previewing an unbuilt building.
   */
  public setPreviewBuilding(buildingId: BuildingId | null): void {
    this.previewBuildingId = buildingId;
    if (!this.town || !buildingId) {
      this.previewSlot = null;
      this.previewContainer.visible = false;
      this.refreshTownLights();
      return;
    }

    const builtSet = new Set<BuildingId>(this.town.buildings);
    if (builtSet.has(buildingId)) {
      this.previewSlot = null;
      this.previewContainer.visible = false;
      this.refreshTownLights();
      return;
    }

    const layout = getFactionLayout(this.town.faction);
    const slot = layout.find((s) => s.chain.includes(buildingId)) ?? null;
    this.previewSlot = slot;
    if (!slot) {
      this.previewContainer.visible = false;
      this.refreshTownLights();
      return;
    }

    const label = `Blueprint: ${slot.labelMap[buildingId] ?? buildingId.replace(/_/g, ' ')}`;
    this.previewLabelText.text = label;
    const pw = Math.max(120, this.previewLabelText.width + 24);
    const ph = 26;
    this.previewLabelBg.clear();
    this.previewLabelBg
      .roundRect(-pw / 2, -slot.h / 2 - 28, pw, ph, 6)
      .fill({ color: 0x07121e, alpha: 0.9 })
      .stroke({ width: 1.6, color: 0x38bdf8, alpha: 0.95 });
    this.previewLabelText.position.set(0, -slot.h / 2 - 15);

    this.previewContainer.position.set(slot.x, slot.y);
    drawHolographicBlueprint(this.previewGraphic, this.town.faction, slot.w, slot.h, 0.5);
    this.previewContainer.visible = true;
    this.refreshTownLights();
  }

  public playBuildCelebration(buildingId: BuildingId): void {
    const entry = this.renderedBuildings.find((b) => b.buildingId === buildingId);
    const x = entry ? entry.slot.x : TOWN_W / 2;
    const y = entry ? entry.slot.y : TOWN_H / 2;
    const fac = this.town?.faction ?? 'castle';
    if (fac === 'necropolis') {
      this.effects.spawnDeathCloud(x, y);
      this.effects.spawnBuffAura(x, y, 0x38bdf8);
    } else if (fac === 'inferno') {
      this.effects.spawnFireball(x, y, 54);
      this.effects.spawnTreasureBurst(x, y);
    } else if (fac === 'tower') {
      this.effects.spawnIceBurst(x, y);
      this.effects.spawnBuffAura(x, y, 0x38bdf8);
    } else if (fac === 'rampart') {
      this.effects.spawnHealingSparkles(x, y);
      this.effects.spawnTreasureBurst(x, y);
    } else {
      this.effects.spawnResurrectionBeam(x, y);
      this.effects.spawnTreasureBurst(x, y);
    }
  }

  private loadFactionBackdrop(faction: FactionId): void {
    if (this.loadedFactionBackdrop !== faction) {
      this.loadedFactionBackdrop = faction;
      this.backdropSprite.texture = getProceduralTownPanoramaTexture(faction);
      this.updateSceneFit(this.viewW, this.viewH);
    }
    const url = this.sprites.getTownPanoramaUrl(faction);
    if (!url) return;
    void loadIllustratedTexture(url, () => getProceduralTownPanoramaTexture(faction)).then(
      (tex) => {
        if (this.destroyed || !this.mounted || this.town?.faction !== faction) return;
        this.backdropSprite.texture = tex;
        this.updateSceneFit(this.viewW, this.viewH);
      },
    );
  }

  private rebuildAtmosphere(faction: FactionId): void {
    this.atmosphereLayer.removeChildren().forEach((c) => c.destroy());
    this.waterShimmerLayer.removeChildren().forEach((c) => c.destroy());
    this.clouds.length = 0;
    this.shimmerDrops.length = 0;

    const isNecro = faction === 'necropolis';
    const isInferno = faction === 'inferno';
    const isTower = faction === 'tower';

    // Drifting clouds / aurora ribbons / ash clouds
    for (let i = 0; i < 6; i++) {
      const g = new Graphics();
      if (isNecro) {
        const col = i % 2 === 0 ? 0x34d399 : 0xa855f7;
        g.ellipse(0, 0, 120 + i * 24, 18 + (i % 3) * 6).fill({ color: col, alpha: 0.14 });
        g.blendMode = 'add';
      } else if (isInferno) {
        const col = i % 2 === 0 ? 0xf97316 : 0x7f1d1d;
        g.ellipse(0, 0, 110 + i * 22, 20 + (i % 3) * 6).fill({ color: col, alpha: 0.15 });
        g.blendMode = 'add';
      } else {
        g.ellipse(0, 0, 78 + i * 16, 18 + (i % 3) * 5).fill({
          color: isTower ? 0xe0f2fe : 0xffffff,
          alpha: 0.24,
        });
        g.ellipse(42, -5, 50, 14).fill({ color: 0xfffbeb, alpha: 0.2 });
      }
      const baseY = isNecro || isInferno ? 48 + (i % 3) * 34 : 42 + (i % 3) * 28;
      g.position.set((i * 230) % TOWN_W, baseY);
      this.atmosphereLayer.addChild(g);
      this.clouds.push({
        sprite: g,
        speed: (isNecro || isInferno ? 12 : 9) + i * 2.2,
        baseY,
        phase: i * 1.15,
      });
    }

    // Animated waterfall mist / spectral river / falling frost / rising lava embers
    for (let i = 0; i < 14; i++) {
      const g = new Graphics();
      if (isNecro) {
        g.ellipse(0, 0, 14 + (i % 3) * 6, 3).fill({ color: 0x38bdf8, alpha: 0.34 });
        g.blendMode = 'add';
        g.position.set(440 + ((i * 34) % 380), 260 + ((i * 21) % 210));
        this.waterShimmerLayer.addChild(g);
        this.shimmerDrops.push({ sprite: g, speed: 24 + (i % 4) * 8, minY: 255, maxY: 485 });
      } else if (isInferno) {
        g.circle(0, 0, 2.5 + (i % 3) * 1.1).fill({
          color: i % 2 === 0 ? 0xfb923c : 0xfef08a,
          alpha: 0.42,
        });
        g.blendMode = 'add';
        g.position.set(160 + ((i * 78) % 960), 160 + ((i * 29) % 320));
        this.waterShimmerLayer.addChild(g);
        this.shimmerDrops.push({ sprite: g, speed: -(32 + (i % 4) * 10), minY: 110, maxY: 495 });
      } else if (isTower) {
        g.circle(0, 0, 2.2 + (i % 2) * 1.1).fill({ color: 0xe0f2fe, alpha: 0.38 });
        g.blendMode = 'add';
        g.position.set(120 + ((i * 88) % 1040), 40 + ((i * 33) % 360));
        this.waterShimmerLayer.addChild(g);
        this.shimmerDrops.push({ sprite: g, speed: 26 + (i % 4) * 9, minY: 20, maxY: 480 });
      } else {
        g.roundRect(-2, -10, 4, 20, 2).fill({ color: 0xe0f2fe, alpha: 0.32 });
        g.blendMode = 'add';
        g.position.set(956 + ((i * 9) % 52), 200 + ((i * 23) % 200));
        this.waterShimmerLayer.addChild(g);
        this.shimmerDrops.push({ sprite: g, speed: 68 + (i % 4) * 18, minY: 196, maxY: 416 });
      }
    }
  }

  private syncTownScene(): void {
    if (!this.town) return;
    const town = this.town;
    const fac = town.faction;

    this.loadFactionBackdrop(fac);
    this.rebuildAtmosphere(fac);
    this.effects.setAmbientEnvironment(`town_${fac}`, TOWN_W, TOWN_H);

    this.buildingLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.renderedBuildings.length = 0;
    this.hoveredBuildingId = null;
    this.tooltipContainer.visible = false;

    const builtSet = new Set<BuildingId>(town.buildings);
    const layout = getFactionLayout(fac);

    for (const slot of layout) {
      const activeId = slot.chain.find((id) => builtSet.has(id));
      if (!activeId) continue;

      const label = slot.labelMap[activeId] ?? activeId.replace(/_/g, ' ');
      const g = new Graphics();
      g.position.set(slot.x, slot.y);
      g.zIndex = slot.zIndex;
      g.eventMode = 'static';
      g.cursor = 'pointer';

      drawBuiltHotspotGraphic(g, activeId, fac, slot.w, slot.h, false);

      let pressStartX = 0;
      let pressStartY = 0;

      g.on('pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        this.hoveredBuildingId = activeId;
        drawBuiltHotspotGraphic(g, activeId, fac, slot.w, slot.h, true);
        this.showTooltip(slot.x, slot.y - slot.h / 2 - 14, label, fac);
        this.callbacks.onBuildingHover?.(activeId);
      });

      g.on('pointerout', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (this.hoveredBuildingId === activeId) {
          this.hoveredBuildingId = null;
          this.tooltipContainer.visible = false;
          this.callbacks.onBuildingHover?.(null);
        }
        drawBuiltHotspotGraphic(g, activeId, fac, slot.w, slot.h, false);
      });

      g.on('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        pressStartX = e.global.x;
        pressStartY = e.global.y;
        this.longPressTriggered = false;
        this.clearLongPress();
        this.longPressTimer = window.setTimeout(() => {
          this.longPressTimer = null;
          this.longPressTriggered = true;
          this.hoveredBuildingId = activeId;
          drawBuiltHotspotGraphic(g, activeId, fac, slot.w, slot.h, true);
          this.showTooltip(slot.x, slot.y - slot.h / 2 - 14, label, fac);
          this.callbacks.onBuildingHover?.(activeId);
        }, 350);
      });

      g.on('pointermove', (e) => {
        if (e.pointerType === 'mouse' || this.longPressTimer === null) return;
        if (Math.hypot(e.global.x - pressStartX, e.global.y - pressStartY) > 10) {
          this.clearLongPress();
        }
      });

      g.on('pointerupoutside', () => {
        this.clearLongPress();
      });

      g.on('pointertap', () => {
        this.clearLongPress();
        if (this.longPressTriggered) {
          this.longPressTriggered = false;
          return;
        }
        if (this.inspectMode) {
          this.hoveredBuildingId = activeId;
          drawBuiltHotspotGraphic(g, activeId, fac, slot.w, slot.h, true);
          this.showTooltip(slot.x, slot.y - slot.h / 2 - 14, label, fac);
          this.callbacks.onBuildingHover?.(activeId);
          return;
        }
        this.callbacks.onBuildingClick?.(activeId);
      });

      this.buildingLayer.addChild(g);
      this.renderedBuildings.push({ buildingId: activeId, label, slot, graphics: g });
    }

    // Re-evaluate active blueprint preview if one was armed
    if (this.previewBuildingId) {
      this.setPreviewBuilding(this.previewBuildingId);
    } else {
      this.refreshTownLights();
    }
  }

  private refreshTownLights(): void {
    const lights: DynamicLightSpec[] = [];
    for (const b of this.renderedBuildings) {
      if (b.slot.emissiveColor !== undefined) {
        lights.push({
          id: `town_bldg_${b.buildingId}`,
          x: b.slot.x,
          y: b.slot.y - b.slot.h * 0.15,
          radius: b.buildingId === 'grail_building' ? 165 : 96,
          color: b.slot.emissiveColor,
          intensity: b.buildingId === 'grail_building' ? 0.54 : 0.28,
          flicker: 0.16,
          bloom: true,
        });
      }
    }
    if (this.previewSlot) {
      lights.push({
        id: 'town_blueprint_preview',
        x: this.previewSlot.x,
        y: this.previewSlot.y,
        radius: 130,
        color: 0x38bdf8,
        intensity: 0.45,
        flicker: 0.12,
        bloom: true,
      });
    }
    this.effects.setDynamicLights(lights);
  }

  private showTooltip(x: number, y: number, label: string, faction: FactionId): void {
    this.tooltipText.text = label;
    const padX = 16;
    const padY = 8;
    const tw = Math.max(100, this.tooltipText.width + padX * 2);
    const th = 30 + padY * 0.4;
    const clampedX = Math.max(tw / 2 + 12, Math.min(TOWN_W - tw / 2 - 12, x));
    const clampedY = Math.max(th / 2 + 10, y);

    this.tooltipBg.clear();
    this.tooltipBg
      .roundRect(-tw / 2, -th / 2, tw, th, 8)
      .fill({ color: 0x0b0e18, alpha: 0.92 })
      .stroke({ width: 1.8, color: getFactionAccentNum(faction), alpha: 0.95 });

    this.tooltipContainer.position.set(clampedX, clampedY);
    this.tooltipContainer.visible = true;
  }

  private tick(dt: number): void {
    if (this.destroyed) return;
    this.animTime += dt;

    const sideMargin = Math.max(0, this.sceneOffsetX / this.sceneScale);
    const minX = -sideMargin - 160;
    const maxX = TOWN_W + sideMargin + 160;
    for (const c of this.clouds) {
      c.sprite.x += c.speed * dt;
      c.sprite.y = c.baseY + Math.sin(this.animTime * 0.8 + c.phase) * 5;
      if (c.sprite.x > maxX) c.sprite.x = minX;
    }

    for (const d of this.shimmerDrops) {
      d.sprite.y += d.speed * dt;
      if (d.speed >= 0 && d.sprite.y > d.maxY) d.sprite.y = d.minY;
      if (d.speed < 0 && d.sprite.y < d.minY) d.sprite.y = d.maxY;
    }

    if (this.previewSlot && this.town && this.previewContainer.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 4.5);
      drawHolographicBlueprint(
        this.previewGraphic,
        this.town.faction,
        this.previewSlot.w,
        this.previewSlot.h,
        pulse,
      );
    }

    this.effects.update(dt);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearLongPress();

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.app) {
      this.app.ticker.remove(this.boundTicker);
      this.effects.destroy();
      this.app.destroy({ removeView: true }, { children: true });
      this.app = null;
    }

    this.clouds.length = 0;
    this.shimmerDrops.length = 0;
    this.renderedBuildings.length = 0;
    this.mounted = false;
  }
}
