#!/usr/bin/env node
// =============================================================================
// Chroniclz — Gemini HD Fantasy Asset Sheet Generator
// =============================================================================
// Generates cohesive hand-inked dark-fantasy atlas sheets into public/assets/_raw/
// using the Google Gemini Image API and Orrin / Necropolis style reference images.
//
// Usage:
//   node scripts/generate-assets.mjs
//   node scripts/generate-assets.mjs --only=portraits_castle_1,terrain_grass
//   node scripts/generate-assets.mjs --force --concurrency=4
//   node scripts/generate-assets.mjs --model=gemini-2.5-flash-image
// =============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'public', 'assets', '_raw');

// Load optional .env without ever logging secret values
function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error('ERROR: GEMINI_API_KEY is not set in the environment or .env');
  process.exit(1);
}

// Parse CLI flags
const args = process.argv.slice(2);
let onlyFilter = null;
let forceOverwrite = false;
let concurrency = 4;
let forcedModel = null;

for (const arg of args) {
  if (arg.startsWith('--only=')) {
    const list = arg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean);
    onlyFilter = new Set([...(onlyFilter || []), ...list]);
  } else if (arg === '--force') {
    forceOverwrite = true;
  } else if (arg.startsWith('--concurrency=')) {
    concurrency = Math.max(1, Math.min(8, Number(arg.slice('--concurrency='.length)) || 4));
  } else if (arg.startsWith('--model=')) {
    forcedModel = arg.slice('--model='.length).trim();
  }
}

// Load inline style reference images
function loadInlineImage(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
  const data = fs.readFileSync(filePath).toString('base64');
  return { inlineData: { mimeType, data } };
}

const REF_ORRIN = loadInlineImage(path.join(ROOT, 'public', 'assets', 'portraits', 'orrin.png'));
const REF_NECRO = loadInlineImage(path.join(ROOT, 'public', 'assets', 'towns', 'necropolis_panorama.png'));
const REF_CONCEPT = loadInlineImage(
  '/Users/evansanford/.gemini/antigravity/brain/ae3ad11d-12f8-4bb6-8adc-150ef4bf02ea/.user_uploaded/media_1796617564969_d0f7affd.jpg'
);

const STYLE_CORE =
  'Hand-inked graphic-novel dark-fantasy illustration matching the exact crisp black ink outlines, cel-painted atmospheric shading, and dramatic rim lighting of the reference artwork. Strictly ZERO text, ZERO letters, ZERO numbers, ZERO labels, ZERO watermarks, ZERO UI borders or frames.';

function buildGridPrompt({ cols, rows, subjectIntro, cells, extraRules }) {
  const rowLines = [];
  for (let r = 0; r < rows; r++) {
    const items = cells.slice(r * cols, (r + 1) * cols);
    rowLines.push(`Row ${r + 1} (left to right): ${items.map((c, idx) => `${idx + 1}. ${c}`).join(' | ')}`);
  }
  return [
    `${STYLE_CORE}`,
    `Create an exact ${cols} columns by ${rows} rows uniform grid atlas (${cols * rows} equal-sized cells filling the entire image edge-to-edge with zero outer margins, separated only by a razor-thin 2px black line or flush edge-to-edge alignment).`,
    subjectIntro,
    ...rowLines,
    extraRules,
  ].join('\n');
}

function buildSpriteSheetPrompt(cells, factionNote) {
  return buildGridPrompt({
    cols: 4,
    rows: 2,
    subjectIntro:
      `Full-body fantasy RPG tactical combat creature sprites in dynamic 3/4 side combat stance ALL FACING RIGHT. ${factionNote}`,
    cells,
    extraRules:
      'CRITICAL CHROMA-KEY REQUIREMENT: Match ONLY the crisp black ink linework and rich painted shading style of the reference image — DO NOT copy its dark background! Draw every single creature completely isolated on a 100% FLAT, SOLID, UNIFORM PURE NEON MAGENTA (#FF00FF) chroma-key background filling every cell. Leave generous empty #FF00FF margin around the head, feet, wings, and weapon tips so nothing touches any cell edge. ZERO ground shadows, ZERO floor tiles, ZERO magenta-blended fog/smoke, ZERO borders, ZERO grid divider lines, ZERO text or labels! Avoid magenta/pink colors on the creatures themselves.',
  });
}

function buildObjectSheetPrompt(cells) {
  return buildGridPrompt({
    cols: 4,
    rows: 2,
    subjectIntro:
      'Oversized 2.5D three-quarter isometric dark-fantasy strategy map landmarks, structures, terrain props, and mounted heroes (Heroes of Might and Magic III adventure map scale).',
    cells,
    extraRules:
      'CRITICAL CHROMA-KEY REQUIREMENT: Match ONLY the hand-inked dark-fantasy linework and painted detail of the reference artwork — DO NOT copy its dark background! Draw each individual landmark/object completely isolated on a 100% FLAT, SOLID, UNIFORM PURE NEON MAGENTA (#FF00FF) chroma-key background with generous empty #FF00FF margin on all four sides so nothing is clipped by cell edges. ZERO cast ground shadows, ZERO surrounding grass/dirt floor squares, ZERO fog bleeding onto the magenta, ZERO divider lines, ZERO text or numbers! Avoid magenta/pink on the objects.',
  });
}

function buildIconSheetPrompt(cols, rows, themeIntro, cells) {
  return buildGridPrompt({
    cols,
    rows,
    subjectIntro: `${themeIntro} Each cell is a rich, self-contained square dark-fantasy game icon painted on a dark obsidian-slate vignette backdrop with dramatic rim lighting so it pops cleanly inside a small 48px-96px UI slot.`,
    cells,
    extraRules:
      'Keep each icon subject large, bold, instantly recognizable at small sizes, dead-centered inside its square cell with rich atmospheric dark background. Strictly ZERO text, ZERO letters, ZERO numbers, ZERO ornate outer frames, ZERO labels.',
  });
}

function buildTerrainPrompt(desc) {
  return [
    STYLE_CORE,
    `Create a strictly TOP-DOWN OVERHEAD, 100% SEAMLESS TILEABLE 2D painted strategy-game ground terrain texture (matching the painterly hand-inked aesthetic of the reference art).`,
    `Terrain material: ${desc}`,
    'CRITICAL: Completely flat top-down overhead camera angle, evenly lit with NO perspective horizon, NO big landmarks, NO borders, NO grid lines, NO vignette darkening at the edges so left/right and top/bottom edges tile seamlessly across a large adventure map!',
  ].join('\n');
}

// =============================================================================
// COMPLETE SHEET MANIFEST (40 generation jobs -> 297 final PNGs)
// =============================================================================
const SHEETS = [
  // ---------------------------------------------------------------------------
  // A. REMAINING 24 CREATURE PORTRAITS (3 sheets x 4x2, 16:9)
  // ---------------------------------------------------------------------------
  {
    id: 'portraits_castle_1',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of Castle faction creatures on dark smoky slate-blue atmospheric backdrops matching the Orrin reference portrait.',
      cells: [
        'Pikeman: determined armored human foot soldier in polished steel kettle helmet and royal blue-and-gold tabard holding upright steel pike tip',
        'Halberdier: veteran Castle elite polearm guard in gilded steel visor helm, blue-gold breastplate, and ornate halberd blade behind shoulder',
        'Archer: focused hooded Castle bowman in forest-green and royal-blue leather cloak with feathered arrows in quiver',
        'Marksman: elite Erathian sharpshooter in steel-brimmed cap and sapphire-gold brigandine holding taut composite bow',
        'Griffin: fierce golden-brown feathered eagle-headed winged lion beast with sharp hooked beak and piercing amber eyes',
        'Royal Griffin: majestic snow-white and burnished-gold feathered griffin wearing an ornate golden royal brow crest and sapphire collar',
        'Swordsman: stalwart heavily armored Castle knight in open-faced steel sallet helm, white-and-blue surcoat, and broadsword hilt',
        'Crusader: radiant noble paladin in gleaming gold-trimmed white plate armor, sun-crest haloed helm, and glowing consecrated blade',
      ],
      extraRules:
        'Center every face/head squarely in the upper-middle of each cell with armored shoulders filling the lower half. Strictly ZERO text, ZERO names, ZERO borders.',
    }),
  },
  {
    id: 'portraits_castle_2',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of elite Castle warriors and noble Dragons on dark atmospheric backdrops matching the Orrin reference portrait.',
      cells: [
        'Monk: serene hooded Castle battle-cleric in white-and-gold vestments cradling a softly glowing golden light orb',
        'Zealot: fierce armored golden-hooded high priest with radiant blue-white glowing eyes and gilded holy mantle',
        'Cavalier: noble mounted knight bust in plumed steel helmet, royal sapphire mantle, and embossed silver pauldrons',
        'Champion: supreme tournament lance champion in crowned golden-steel helm, flowing royal blue-and-crimson plumes, and gilded plate',
        'Angel: transcendent winged celestial warrior with luminous golden halo, white feathered wings behind shoulders, and warm radiant armor',
        'Archangel: majestic supreme celestial seraph with blazing golden sword glow, layered radiant white-and-gold wings, and regal golden armor',
        'Green Dragon: noble emerald-scaled horned forest dragon head and neck with golden eyes and shimmering jade scales',
        'Gold Dragon: gleaming metallic burnished-gold horned dragon head and neck radiating warm sunlit aura and wise sapphire eyes',
      ],
      extraRules:
        'Center every face/head squarely in each cell. Strictly ZERO text, ZERO names, ZERO borders.',
    }),
  },
  {
    id: 'portraits_necro_2',
    aspectRatio: '16:9',
    refs: ['orrin', 'necro'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of elite Necropolis undead monsters and dark Dragons on moody dark obsidian backdrops with eerie emerald, cyan, and crimson rim lighting.',
      cells: [
        'Lich: sinister hooded undead skeletal sorcerer in tattered violet-black robes with glowing toxic green eye sockets',
        'Power Lich: terrifying crowned skeletal arch-lich wreathed in swirling luminous emerald soulfire and ornate obsidian necromantic collar',
        'Black Knight: ominous horned black-iron helmeted undead knight with glowing crimson visor eyes and battle-scarred dark plate armor',
        'Dread Knight: supreme cursed obsidian-spiked death warlord in jagged horned crown-helm with blazing violet-crimson eyes and cursed runes',
        'Bone Dragon: terrifying articulated skeletal undead dragon skull and spiked bone neck with hollow glowing pale-cyan eye sockets',
        'Ghost Dragon: translucent spectral glowing cyan-and-emerald ethereal skeletal dragon skull wreathed in ghostly spirit flames',
        'Red Dragon: ferocious crimson-scaled horned volcanic dragon head and neck with fiery orange maw glow and blackened horns',
        'Black Dragon: supreme armored jet-black obsidian dragon head and neck with blazing amber eyes, jagged obsidian horns, and dark violet aura',
      ],
      extraRules:
        'Center every head/skull squarely in each cell. Strictly ZERO text, ZERO names, ZERO borders.',
    }),
  },

  // ---------------------------------------------------------------------------
  // B. ALL 32 FULL-BODY TRANSPARENT MONSTER SPRITES (4 sheets x 4x2, #FF00FF)
  // ---------------------------------------------------------------------------
  {
    id: 'sprites_creatures_1',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildSpriteSheetPrompt(
      [
        'Pikeman: standing Castle foot soldier in steel kettle helm and blue-gold tabard thrusting a long wooden-shafted steel pike to the right',
        'Halberdier: armored elite Castle polearm warrior in gilded steel armor bracing an ornate gleaming steel halberd forward to the right',
        'Archer: hooded Castle ranger in green-and-blue tunic drawing a wooden longbow aimed to the right',
        'Marksman: elite steel-capped Erathian sharpshooter in royal blue-and-gold armor aiming a heavy ornate crossbow/longbow to the right',
        'Griffin: muscular winged golden-brown eagle-lion beast perched mid-pounce with spread feathered wings facing right',
        'Royal Griffin: gleaming white-and-gold armored royal griffin with golden crown-crest and wide regal wings mid-strike facing right',
        'Swordsman: armored Castle foot knight holding kite shield and raised broadsword ready to strike right',
        'Crusader: heroic white-and-gold armored paladin knight holding radiant lion shield and glowing greatsword facing right',
      ],
      'Castle faction living warriors and griffins in crisp royal sapphire, burnished gold, and polished steel.'
    ),
  },
  {
    id: 'sprites_creatures_2',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildSpriteSheetPrompt(
      [
        'Monk: robed white-and-gold Castle cleric extending a wooden staff channeling a golden orb of light to the right',
        'Zealot: armored golden-hooded battle-priest casting a radiant sapphire-gold energy bolt to the right',
        'Cavalier: armored knight in royal blue-and-steel barding riding a charging white warhorse with couched lance facing right',
        'Champion: supreme gilded lance knight on armored golden-barded charger galloping right with royal pennant',
        'Angel: soaring golden-armored winged warrior with large white feathered wings wielding a blazing greatsword facing right',
        'Archangel: towering radiant celestial seraph with massive gilded white wings, glowing halo, and flaming golden sword facing right',
        'Green Dragon: large four-legged emerald-scaled winged dragon rearing proudly with spread jade wings facing right',
        'Gold Dragon: majestic metallic burnished-gold winged dragon rearing with radiant golden wings unfurled facing right',
      ],
      'Elite Castle units and noble Emerald/Gold Dragons in crisp hand-inked dark-fantasy style.'
    ),
  },
  {
    id: 'sprites_creatures_3',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildSpriteSheetPrompt(
      [
        'Skeleton: lean animated bone skeleton warrior in rusted steel helmet wielding a notched short sword and tattered tunic facing right',
        'Skeleton Warrior: armored undead skeleton soldier in horned iron helm and spiked pauldron wielding curved blade and round iron shield facing right',
        'Walking Dead: shambling hunched ragged-shrouded greenish-grey corpse reaching forward with clawed hands facing right',
        'Zombie: burly rotting undead brute draped in heavy rusted iron chains lunging aggressively to the right',
        'Wight: floating tattered dark-emerald hooded skeletal phantom hovering above ground with outstretched bony claws facing right',
        'Wraith: luminous spectral cyan-hooded ghost hovering menacingly with ethereal tattered cloak and icy spectral claws facing right',
        'Vampire: aristocratic pale-skinned vampire in high-collared black-and-crimson cloak lunging forward with fanged snarl facing right',
        'Vampire Lord: noble obsidian-armored crimson-caped vampire lord sweeping wide cape forward with vampiric claws facing right',
      ],
      'Necropolis undead legions in dark iron, pale bone, tarnished crimson, and glowing emerald/cyan accents.'
    ),
  },
  {
    id: 'sprites_creatures_4',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildSpriteSheetPrompt(
      [
        'Lich: tall hooded skeletal undead mage in dark violet robes raising a skull-topped staff with glowing green orb facing right',
        'Power Lich: grand crowned skeletal arch-lich in ornate obsidian vestments casting crackling emerald necrotic lightning to the right',
        'Black Knight: horned black-iron armored undead knight wielding a dark broadsword astride an armored black warhorse facing right',
        'Dread Knight: terrifying spiked obsidian-armored death lord wielding a cursed runeblade astride a skeletal fiery-eyed nightmare charger facing right',
        'Bone Dragon: towering skeletal undead dragon with articulated bone ribcage, bony tail, and tattered skeletal wings facing right',
        'Ghost Dragon: ethereal glowing cyan-and-teal spectral skeletal dragon with luminous bone frame and ghostly translucent wings facing right',
        'Red Dragon: massive fierce crimson-scaled horned dragon with leathery dark-red wings roaring to the right',
        'Black Dragon: colossal jet-black obsidian-armored dragon with glowing amber eyes and huge spiked charcoal wings facing right',
      ],
      'High-tier Necropolis horrors and apex Red/Black Dragons in crisp hand-inked dark-fantasy style.'
    ),
  },

  // ---------------------------------------------------------------------------
  // C. 13 SEAMLESS PAINTED ADVENTURE MAP TERRAIN & ROAD TEXTURES (1:1 -> 512x512)
  // ---------------------------------------------------------------------------
  {
    id: 'terrain_grass',
    aspectRatio: '1:1',
    refs: ['necro'],
    prompt: buildTerrainPrompt(
      'Lush sunlit medieval emerald-and-olive alpine meadow grass with delicate hand-inked grass blades, subtle clover tufts, soft mossy variations, and tiny scattered golden wildflowers.'
    ),
  },
  {
    id: 'terrain_dirt',
    aspectRatio: '1:1',
    refs: ['necro'],
    prompt: buildTerrainPrompt(
      'Rich warm dark-brown loamy forest soil and packed medieval dirt with subtle hand-inked pebbles, fine cracks, dry leaf flecks, and sparse muted grass specks.'
    ),
  },
  {
    id: 'terrain_cursed',
    aspectRatio: '1:1',
    refs: ['necro', 'concept'],
    prompt: buildTerrainPrompt(
      'Dark gothic Necropolis cracked obsidian-slate cursed earth with subtle ashy grey stone texture and faint eerie glowing emerald-teal necrotic veins matching the dark fantasy adventure map.'
    ),
  },
  {
    id: 'terrain_sand',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildTerrainPrompt(
      'Warm golden-ochre sunlit desert sand with soft hand-inked wind-rippled dune ridges, fine grain shading, and tiny scattered sandstone pebbles.'
    ),
  },
  {
    id: 'terrain_snow',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildTerrainPrompt(
      'Crisp alpine pale-ice-blue and white packed snowfield with gentle hand-inked wind-swept snowdrifts, subtle crystalline highlights, and faint frosted stone specks.'
    ),
  },
  {
    id: 'terrain_swamp',
    aspectRatio: '1:1',
    refs: ['necro'],
    prompt: buildTerrainPrompt(
      'Murky dark olive-teal fantasy marshland bog with mossy mud patches, dark shallow stagnant water puddles, and tiny hand-inked reed tufts.'
    ),
  },
  {
    id: 'terrain_rough',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildTerrainPrompt(
      'Rugged arid ochre-and-slate highland wasteland ground with hand-inked cracked dry clay, scattered weathered grey stones, and sparse dry scrub.'
    ),
  },
  {
    id: 'terrain_lava',
    aspectRatio: '1:1',
    refs: ['necro'],
    prompt: buildTerrainPrompt(
      'Charred volcanic black basalt rock crust fractured by glowing molten amber-and-crimson lava veins with warm incandescent fissure glow.'
    ),
  },
  {
    id: 'terrain_subterranean',
    aspectRatio: '1:1',
    refs: ['necro'],
    prompt: buildTerrainPrompt(
      'Deep subterranean dark slate-indigo cavern stone floor with hand-inked rock seams, subtle damp mineral sheen, and tiny faint cyan crystal dust.'
    ),
  },
  {
    id: 'terrain_water',
    aspectRatio: '1:1',
    refs: ['necro'],
    prompt: buildTerrainPrompt(
      'Deep sapphire-and-cerulean fantasy ocean water with painterly hand-inked rolling wave ripples, subtle turquoise depth currents, and delicate white crest highlights.'
    ),
  },
  {
    id: 'terrain_rock',
    aspectRatio: '1:1',
    refs: ['necro'],
    prompt: buildTerrainPrompt(
      'Impassable jagged dark charcoal-slate mountain bedrock and chiseled stone ledges with bold hand-inked crosshatching and rocky crevices.'
    ),
  },
  {
    id: 'terrain_road_dirt',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildTerrainPrompt(
      'Worn warm sandy-ochre medieval dirt trade road surface with subtle hand-inked compacted soil texture, fine gravel pebbles, and gentle cart-track striations.'
    ),
  },
  {
    id: 'terrain_road_cobble',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildTerrainPrompt(
      'Weathered royal medieval fitted grey-and-buff limestone cobblestone road paving with crisp dark ink mortar lines and tiny specks of green moss between stones.'
    ),
  },

  // ---------------------------------------------------------------------------
  // D. 48 OVERSIZED 2.5D TRANSPARENT MAP LANDMARKS & HEROES (6 sheets x 4x2, #FF00FF)
  // ---------------------------------------------------------------------------
  {
    id: 'objects_1',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Castle Town: grand sunlit white marble medieval fortress citadel with soaring sapphire-blue roofs, golden spires, castle gate, and fluttering royal blue-gold banners',
      'Necropolis Town: imposing gothic black-obsidian cathedral citadel with jagged spires, carved skulls, glowing emerald doorway, and eerie cyan braziers',
      'Sawmill (Wood Mine): medieval timber-and-stone sawmill workshop with wooden spinning wheel, sloped shingle roof, and neatly stacked pine logs',
      'Ore Pit (Ore Mine): rugged stone hillside mine tunnel braced with heavy timber beams, iron rail track, and iron ore minecart',
      'Alchemist Lab (Mercury Mine): crooked medieval stone alchemical tower with copper pipes, coiled condenser, and glowing green-silver glass vat',
      'Sulfur Dune (Sulfur Mine): craggy ochre-and-charcoal volcanic mine entrance framed with timber supports and bright glowing yellow sulfur deposits',
      'Crystal Cavern (Crystal Mine): jagged dark rock cavern arch encrusted with towering glowing ruby-red magical crystal formations',
      'Gem Pond (Gems Mine): rocky fantasy quarry grotto pool glittering with giant faceted blue sapphire, emerald, and gold gemstones',
    ]),
  },
  {
    id: 'objects_2',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Gold Mine: fortified medieval stone-and-timber mountain mine entrance with lantern, iron rails, and overflowing cart of gleaming gold nuggets',
      'Castle Dwelling: sunlit medieval stone-and-timber guard barracks tower with blue shingle roof, crenellations, and royal blue banner',
      'Necropolis Dwelling: eerie gothic dark-stone cemetery mausoleum crypt with carved gargoyles and glowing emerald-green arched doorway',
      'Windmill: charming medieval circular stone-and-wood fantasy windmill with tall wooden lattice canvas sails',
      'Water Wheel: quaint medieval wooden riverside millhouse with large mossy timber paddle wheel',
      'Magic Shrine: ancient carved stone arcane altar brazier overflowing with luminous swirling cyan-emerald magical flames',
      'Witch Hut: whimsical dark-fantasy crooked timber witch cottage with mossy pointed roof, glowing amber window, and cauldron outside',
      'Learning Stone: tall ancient mossy standing stone obelisk carved with glowing golden arcane runes and subtle blue aura',
    ]),
  },
  {
    id: 'objects_3',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Obelisk: tall slender chiseled dark-obsidian square obelisk monument inscribed with glowing cyan-and-gold ancient glyphs',
      'Two-Way Monolith Portal: ornate carved stone twin-pillar archway filled with a swirling glowing turquoise-cyan dimensional vortex',
      'One-Way Monolith Portal: ornate jagged dark-stone archway filled with a swirling luminous deep-violet and gold arcane vortex',
      'Subterranean Gate: massive craggy dark basalt cave mouth descending into glowing amber-lit underground depths with stone stairs',
      'Shipyard: medieval wooden naval harbor drydock with timber crane, rope coils, and docked ship hull framework',
      'Dragon Utopia: legendary ancient golden-domed stone dragon temple fortress with winged dragon statues perched atop steep rock',
      'Creature Bank: fortified medieval stone guild treasury vault with heavy iron-banded doors, tall arched windows, and heraldic banners',
      'Keymaster Tent: ornate medieval royal tournament pavilion tent with striped sapphire-and-gold canopy and glowing gilded finial',
    ]),
  },
  {
    id: 'objects_4',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Border Guard: medieval fortified stone archway watchtower checkpoint with lowered iron gate barrier and glowing rune lock',
      'Garrison: stout crenellated medieval fortress gatehouse wall with flanking round towers, iron portcullis, and royal banners',
      'Tavern: cozy medieval half-timbered fantasy inn with steep red-brown roof, warm glowing leaded windows, chimney, and hanging tankard sign',
      'Trading Post: bustling medieval wooden merchant pavilion with striped awning, wooden crates, amphorae, and brass balance scales',
      'Treasure Chest: ornate dark-wood and burnished-gold iron-bound treasure chest popped open overflowing with gold coins and jewels',
      'Gold Pile: gleaming heap of medieval minted gold coins, golden goblets, and gold bullion bars',
      'Wood Pile: neatly stacked bundle of freshly cut medieval pine timber logs bound with rope',
      'Ore Pile: jagged stacked mound of raw dark metallic iron ore rocks with silver glints',
    ]),
  },
  {
    id: 'objects_5',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Crystal Pile: radiant cluster of sharp glowing ruby-red magical crystal spires jutting upward',
      'Artifact Pickup: gleaming golden medieval relic sword and jeweled royal crown resting on a carved stone cushion with soft golden gleam',
      'Alpine Pine Tree: lush dense cluster of 3 hand-inked dark-emerald alpine evergreen conifer pine trees with textured bark trunks',
      'Gnarled Dead Tree: ominous twisted charcoal-black gothic dead tree with claw-like bare branches and knotted roots',
      'Alpine Mountain: dramatic rugged hand-inked grey-and-ochre alpine mountain peak with crisp snow-dusted craggy ridges',
      'Obsidian Mountain: jagged towering dark obsidian volcanic crag spire with sharp chiseled charcoal facets and faint teal sheen',
      'Whirlpool: swirling deep-sapphire and white foaming fantasy ocean maelstrom vortex seen from 3/4 overhead view',
      'Empty Boat: medieval wooden fantasy sailing boat with curved prow, wooden benches, and furled cream sail',
    ]),
  },
  {
    id: 'objects_6',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Mounted Castle Hero: heroic armored Castle knight with royal blue-and-gold plumed helm, kite shield, and fluttering pennant lance riding a barded white warhorse facing right',
      'Mounted Necropolis Hero: sinister obsidian-armored Death Knight in horned helm wielding an emerald-glowing runeblade astride an armored skeletal undead warhorse facing right',
      'Sailing Hero Galleon: grand medieval wooden fantasy war galleon ship with billowing royal sapphire-and-gold crest sail cutting forward facing right',
      'Mercury Vial: ornate brass-stoppered crystal alchemical flask filled with glowing liquid silver-emerald mercury',
      'Sulfur Pile: jagged crystalline mound of vivid glowing yellow volcanic brimstone sulfur',
      'Gems Pile: glittering heap of large cut gleaming sapphire-blue, emerald-green, and amber gemstones',
      'Resource Supply Pile: medieval adventurer supply cache of banded wooden crates, leather gold pouch, and brass lantern',
      'Grail Monument Site: radiant burnished-gold Holy Grail chalice glowing softly atop a cracked ancient carved stone plinth',
    ]),
  },

  // ---------------------------------------------------------------------------
  // E. ILLUSTRATED UI ICON ATLASES (128x128 crisp medallions, ZERO text/numbers)
  // ---------------------------------------------------------------------------
  {
    id: 'icons_resources',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      2,
      'Medieval fantasy strategy resource UI icons painted in rich hand-inked graphic-novel style on dark obsidian vignette squares.',
      [
        'Gold: gleaming stack of embossed medieval gold coins with warm golden specular highlight',
        'Wood: cleanly stacked cut timber logs with hand-inked bark and warm wood grain rings',
        'Ore: chunky faceted dark iron-grey raw metallic ore boulders with steel glints',
        'Mercury: ornate glass alchemical phial glowing with swirling liquid silver-teal quicksilver',
        'Sulfur: jagged glowing bright-yellow crystalline volcanic brimstone chunks',
        'Crystal: radiant cluster of glowing ruby-crimson faceted arcane crystals',
        'Gems: gleaming trio of cut royal sapphire, emerald, and diamond precious gemstones',
        'The Grail: legendary ornate burnished-gold Holy Grail chalice radiating soft golden light',
      ]
    ),
  },
  {
    id: 'icons_buildings_1',
    aspectRatio: '1:1',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Medieval fantasy town architecture UI icons (Civic Halls, Fortifications, Economy, and Mage Guilds) painted in crisp hand-inked graphic-novel style.',
      [
        'Village Hall: humble medieval timber-and-stone village council house with glowing doorway',
        'Town Hall: stately stone medieval town hall with arched windows and blue-gold banner',
        'City Hall: grand pillared marble-and-stone civic hall with clock tower and gilded roof',
        'Capitol: magnificent imperial domed golden-spired capitol palace glowing warmly',
        'Fort: sturdy square medieval stone fortress keep with crenellated parapet walls',
        'Citadel: imposing medieval stone citadel with tall central arrow keep and moat bridge',
        'Castle: grand fortified medieval castle with twin side towers, portcullis, and fluttering flags',
        'Tavern: warm half-timbered medieval inn tavern with glowing golden windows and ale sign',
        'Marketplace: colorful medieval merchant market stall with canvas canopy, crates, and gold scales',
        'Resource Silo: reinforced medieval stone-and-timber granary warehouse tower with timber stacks',
        'Blacksmith: medieval stone forge smithy with glowing orange furnace chimney, anvil, and war-machine wheel',
        'Shipyard: medieval harbor wooden shipyard slipway with sailing vessel hull and wooden crane',
        'Mage Guild Level 1: mystical stone wizard tower with glowing sapphire arcane crystal window',
        'Mage Guild Level 2: taller two-tiered enchanted wizard spire with floating cyan runic rings',
        'Mage Guild Level 3: grand three-tiered arcane academy tower radiating emerald-cyan energy',
        'Mage Guild Level 4: soaring gothic star-crowned archmage spire crackling with violet-gold lightning',
      ]
    ),
  },
  {
    id: 'icons_buildings_2',
    aspectRatio: '1:1',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Medieval fantasy town special structures and Castle creature dwellings UI icons in crisp hand-inked graphic-novel style.',
      [
        'Mage Guild Level 5: supreme obsidian-and-gold astral grand wizard spire crowned by a blazing cosmic orb',
        'Grail Monument: radiant monumental golden obelisk-colossus shrine bathed in beams of light',
        'Lighthouse: tall coastal white-stone medieval lighthouse tower casting a warm golden beacon beam',
        'Stables: sturdy medieval timber-and-stone royal horse stables with arched barn doors and horseshoes',
        'Griffin Bastion: craggy lofty stone aerie tower crowned with sculpted golden griffin wings',
        'Brotherhood of the Sword: noble medieval chivalric guildhall adorned with crossed greatswords and royal shields',
        'Cover of Darkness: ominous obsidian necromantic spire swirling with dark shadow-violet clouds',
        'Necromancy Amplifier: eerie dark-obsidian obelisk resonator pulsing with intense toxic emerald necrotic beams',
        'Skeleton Transformer: sinister gothic bone-altar furnace glowing with eerie green soulfire',
        'Unearthed Graves: moonlit dark cemetery hillock with cracked tombstones and rising pale mist',
        'Guardhouse (Castle T1): fortified sunlit medieval stone pike-guard barrack with royal blue roof',
        'Archers Tower (Castle T2): slender tall medieval stone archery watchtower with arrow slits and sapphire roof',
        'Griffin Tower (Castle T3): steep craggy stone spire nest with arched perches and blue-gold banner',
        'Barracks (Castle T4): broad armored royal medieval stone barracks with crossed swords over arched gate',
        'Monastery (Castle T5): serene sunlit marble cathedral abbey with stained-glass rose window and golden cross',
        'Training Grounds (Castle T6): royal medieval jousting tiltyard pavilion with striped canopies and lances',
      ]
    ),
  },
  {
    id: 'icons_buildings_3',
    aspectRatio: '1:1',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Medieval fantasy Castle Portal of Glory, Faction Grail Monuments, and Necropolis creature dwellings UI icons in crisp hand-inked graphic-novel style.',
      [
        'Portal of Glory (Castle T7): radiant golden-winged marble celestial archway glowing with divine light',
        'Colossus (Castle Grail): towering sunlit burnished-gold angelic colossus monument radiating warm aura',
        'Soul Prison (Necropolis Grail): towering gothic obsidian lantern cage trapping swirling luminous emerald-cyan spirits',
        'Cursed Temple (Necro T1): dark gothic crumbling stone temple with skull lintel and eerie green doorway',
        'Graveyard (Necro T2): moonlit wrought-iron fenced cemetery with crooked stone graves and pale emerald mist',
        'Tomb of Souls (Necro T3): haunting obsidian hillside tomb doorway leaking swirling spectral cyan wisps',
        'Estate (Necro T4): grand decaying gothic vampire manor mansion with tall dark spires and crimson-lit windows',
        'Mausoleum (Necro T5): imposing pillared black-marble necromancer mausoleum glowing with toxic green runes',
        'Hall of Darkness (Necro T6): forbidding spiked black-iron gothic fortress hall with glowing crimson braziers',
        'Dragon Vault (Necro T7): colossal cliffside bone-ribbed obsidian cavern vault with glowing cyan dragon skull arch',
        'Decorative Heraldic Castle Shield Emblem (royal sapphire and gold crest)',
        'Decorative Heraldic Necropolis Skull Crest (obsidian and emerald emblem)',
        'Decorative Medieval Stone Watchtower Crest',
        'Decorative Gothic Iron Lantern Crest',
        'Decorative Arcane Runestone Crest',
        'Decorative Gilded Crown Crest',
      ]
    ),
  },
  {
    id: 'icons_spells_1',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG magic spell medallion icons (14 Air Magic spells in radiant sky-blue/cyan/gold lightning & wind motif, plus 2 Earth Magic spells in amber-brown/emerald motif).',
      [
        'Haste: winged golden boot streaking forward with crackling cyan wind trails',
        'Magic Arrow: glowing radiant sapphire-and-gold arcane energy arrow flying diagonally',
        'View Air: glowing mystical sky-blue eye framed by swirling wind clouds and stars',
        'Disguise: enigmatic theatrical golden-and-shadow arcane mask dissolving into mist',
        'Disrupting Ray: piercing crackling cyan-white beam shattering a dark steel armor plate',
        'Fortune: gleaming golden four-leaf clover and shining star medallion with sky-blue sparks',
        'Lightning Bolt: jagged blinding electric cyan-white lightning bolt striking downward',
        'Precision: glowing golden-cyan crosshair target bullseye pierced cleanly by a luminous arrow',
        'Air Shield: translucent swirling cyclone dome of glowing sky-blue wind deflecting arrows',
        'Destroy Undead: radiant golden-white purifying sunbeam shockwave disintegrating a dark skull',
        'Chain Lightning: branching web of electric blue-white lightning arcs leaping across multiple nodes',
        'Counterstrike: twin crossed glowing silver-and-cyan swords sparking with retaliatory lightning',
        'Dimension Door: glowing swirling sapphire-and-gold rift doorway opening through starry space',
        'Fly: pair of luminous outstretched white-and-cyan ethereal feathered wings',
        'Shield (Earth): heavy glowing amber-stone runic kite shield radiating protective earthen aura',
        'Slow (Earth): heavy cracked stone shackles and creeping earth vines weighing down a boot',
      ]
    ),
  },
  {
    id: 'icons_spells_2',
    aspectRatio: '1:1',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG magic spell medallion icons (14 Earth Magic spells in rich amber-stone/emerald/obsidian motif, plus 2 Fire Magic spells in blazing crimson-orange motif).',
      [
        'Stone Skin: clenched armored gauntlet turning into rugged glowing granite rock',
        'View Earth: mystical glowing amber-gold eye embedded within crystal-veined mountains',
        'Death Ripple: expanding concentric ring of toxic emerald-violet necrotic waves',
        'Quicksand: swirling golden-brown vortex pit of sinking desert sand',
        'Visions: luminous prophetic emerald-gold crystal ball revealing ghostly silhouettes',
        'Animate Dead: skeletal hand bursting upward through dark earth wreathed in glowing emerald necromancy',
        'Anti-Magic: gleaming hexagonal emerald-and-gold arcane rune barrier shattering incoming magic sparks',
        'Earthquake: dramatic jagged chasm splitting open a stone fortress wall with glowing amber cracks',
        'Force Field: towering translucent shimmering emerald-cyan hexagonal energy wall',
        'Meteor Shower: cluster of blazing rocky meteors trailing orange fire raining from a dark sky',
        'Resurrection: radiant golden-emerald beam descending from heaven lifting a fallen warrior spirit',
        'Sorrow: weeping cracked marble mask draped in gloomy dark-violet rain mist',
        'Town Portal: ornate glowing emerald-and-gold stone archway framing a distant sunlit castle silhouette',
        'Implosion: terrifying swirling dark-violet and gold gravitational singularity vortex collapsing inward',
        'Bloodlust (Fire): blazing crimson war-axe dripping with fiery red battle fury aura',
        'Curse (Fire): wicked blackened skull hex-doll pierced by crackling crimson-orange cursed flames',
      ]
    ),
  },
  {
    id: 'icons_spells_3',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG magic spell medallion icons (11 Fire Magic spells in blazing flame-orange/crimson/gold motif, plus 5 Water Magic spells in luminous sapphire/aqua/frost motif).',
      [
        'Blind: dazzling burst of blinding golden-white fire sparks flashing across stylized eyes',
        'Fire Wall: roaring curtain of towering orange-and-gold flames rising from charred ground',
        'Fireball: explosive blazing molten sphere of orange-yellow fire hurtling through smoke',
        'Land Mine: glowing crimson-orange arcane rune trap detonating from beneath cracked earth',
        'Misfortune: shattered dark mirror and cracked obsidian horseshoe wreathed in dim red embers',
        'Armageddon: apocalyptic volcanic sky raining rivers of molten lava and firestorm pillars',
        'Berserk: snarling fiery crimson-eyed horned battle-mask erupting with wild red flames',
        'Fire Shield: ornate iron shield completely engulfed in roaring golden-orange protective fire',
        'Frenzy: blazing twin gauntlets crackling with reckless incandescent white-red flame fury',
        'Inferno: towering swirling tornado pillar of volcanic fire and glowing embers',
        'Slayer: fiery golden-crimson greatsword cleaving straight through a dark dragon silhouette',
        'Bless (Water): radiant golden-and-aqua consecrated sword bathed in heavenly water-light droplets',
        'Cure (Water): luminous sapphire-cyan healing chalice pouring sparkling restorative light',
        'Dispel (Water): swirling clear silver-aqua wave washing away dark shadowy runes',
        'Summon Boat (Water): glowing ghostly blue-white sailing ship emerging from magical ocean mist',
        'Ice Bolt (Water): razor-sharp faceted crystalline cyan icicle spear streaking forward in frost',
      ]
    ),
  },
  {
    id: 'icons_spells_4',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG Water Magic spell medallion icons in luminous sapphire, frost-cyan, and shimmering pearl-gold motifs.',
      [
        'Remove Obstacle: surging aqua-blue magical wave dissolving a heavy mossy boulder into mist',
        'Scuttle Boat: swirling dark-sapphire whirlpool pulling a splintering wooden ship beneath waves',
        'Weakness: drooping cracked steel sword dripping with pale icy-blue draining mist',
        'Forgetfulness: swirling misty aqua-blue cloud obscuring a snapped wooden bow and arrow',
        'Frost Ring: circular blooming ring of sharp glowing cyan ice spikes radiating frost mist',
        'Mirth: radiant joyous gilded golden sun-harp shimmering with sparkling aqua musical motes',
        'Teleport: twin glowing sapphire-cyan arcane portals connected by a luminous warping arc',
        'Clone: twin mirrored translucent glowing aqua-blue armored knight silhouettes side by side',
        'Prayer: clasped golden gauntlets beneath a radiant descending beam of sapphire-gold grace',
        'Water Walk: armored boot stepping across frozen shimmering crystalline blue ripples on ocean water',
        'Decorative Air Magic Rune Medallion',
        'Decorative Earth Magic Rune Medallion',
        'Decorative Fire Magic Rune Medallion',
        'Decorative Water Magic Rune Medallion',
        'Decorative Arcane Spellbook Emblem',
        'Decorative Astral Star Emblem',
      ]
    ),
  },
  {
    id: 'icons_skills_1',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Classic Heroes of Might & Magic fantasy hero Secondary Skill emblems painted in rich hand-inked graphic-novel style.',
      [
        'Air Magic: swirling glowing sky-blue storm whirlwind around an arcane silver staff',
        'Archery: taut recurve wooden bow drawn with a gleaming steel-tipped feathered arrow',
        'Armorer: gleaming forged steel breastplate and pauldrons resting beside a smith hammer',
        'Artillery: detailed medieval heavy wooden-and-iron siege ballista loaded with iron bolt',
        'Ballistics: medieval wooden siege catapult arm hurling a blazing stone boulder',
        'Diplomacy: gilded royal wax-sealed peace scroll beside a friendly golden handshake crest',
        'Eagle Eye: fierce golden eagle head in profile with piercing luminous arcane eye',
        'Earth Magic: glowing emerald-amber runic crystals erupting from rugged mountain stone',
        'Estates: overflowing royal treasure coffer surrounded by gleaming gold coins and castle deed',
        'Fire Magic: roaring stylized golden-crimson flame chalice radiating volcanic embers',
        'First Aid: medieval cream-and-gold healer field tent with glowing red-gold healing cross',
        'Intelligence: radiant open illuminated spellbook crowned by a glowing sapphire crystal orb',
        'Leadership: heroic royal blue-and-gold battle standard banner flying beside a golden crown',
        'Learning: ancient illuminated parchment tome, feather quill, and gleaming brass hourglass',
        'Logistics: sturdy winged leather adventurer travel boots striding over a rolled road map',
        'Luck: gleaming burnished-gold four-leaf clover nestled on a silver horseshoe with sparkles',
      ]
    ),
  },
  {
    id: 'icons_skills_2',
    aspectRatio: '1:1',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Classic Heroes of Might & Magic fantasy hero Secondary Skill emblems painted in rich hand-inked graphic-novel style.',
      [
        'Mysticism: glowing violet-cyan crystal sphere suspended above a crescent silver moon',
        'Navigation: ornate medieval brass mariner compass rose and wooden ship helm wheel',
        'Necromancy: sinister hooded skull rising above glowing emerald soulfire and dark grimoire',
        'Offense: mighty crossed steel broadsword and heavy battleaxe gleaming with crimson sparks',
        'Pathfinding: rugged scout compass and curved trail machete cutting through dense forest vines',
        'Resistance: shimmering silver-and-sapphire runic buckler deflecting purple magic lightning',
        'Scholar: medieval sage mortarboard scroll bundle tied with crimson ribbon beside glowing inkwell',
        'Scouting: gleaming brass spyglass telescope overlooking distant misty mountain peaks',
        'Sorcery: crackling twin arcane lightning orbs channeling raw magenta-gold spell energy from a wizard staff',
        'Tactics: medieval carved wooden war-table chess knight and battle formation arrows on parchment',
        'Water Magic: cresting luminous sapphire-cyan ocean wave curling around a gleaming pearl',
        'Wisdom: ancient glowing white-bearded owl perched atop a gilded arcane tome under stars',
        'Decorative Knight Crest Emblem',
        'Decorative Cleric Crest Emblem',
        'Decorative Death Knight Crest Emblem',
        'Decorative Necromancer Crest Emblem',
      ]
    ),
  },
  {
    id: 'icons_artifacts_1',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG equippable Artifact item icons (5 Helms, 5 Capes, 5 Necklaces/Amulets, and 1 Battle Axe) painted in crisp hand-inked graphic-novel style on dark obsidian backdrops.',
      [
        'Helm of the Alabaster Unicorn: gleaming ivory-white steel helm adorned with a spiraling golden unicorn horn',
        'Skull Helmet: menacing bone-and-dark-iron helmet shaped like a grinning ancient skull',
        'Helm of Chaos: jagged obsidian-and-crimson spiked war helm pulsing with dark amber runes',
        'Crown of Dragontooth: regal burnished-gold crown studded with curved ivory dragon fangs and gems',
        'Spellbinders Hat: ornate pointed midnight-blue archmage wizard hat embroidered with glowing gold constellations',
        'Cape of Conjuring: flowing deep-indigo velvet sorcerer cloak clasped with a glowing cyan arcane brooch',
        'Vampires Cowl: sinister high-collared black-and-blood-crimson gothic vampire cloak',
        'Surcoat of Counterpoise: regal silver-and-sapphire embroidered protective knight mantle with runic trim',
        'Cape of Velocity: sweeping golden-trimmed wind-billowed azure cape trailing light streaks',
        'Angel Wings: magnificent pair of radiant pure-white and burnished-gold feathered angelic wings',
        'Amulet of the Undertaker: eerie silver-and-obsidian skull pendant glowing with pale emerald mist',
        'Necklace of Swiftness: delicate golden winged-feather pendant necklace gleaming with cyan light',
        'Garniture of Interference: ornate linked platinum-and-emerald arcane ward collar necklace',
        'Statesmans Medal: prestigious burnished-gold royal medallion hanging from a deep crimson silk ribbon',
        'Celestial Necklace of Bliss: radiant jeweled golden starburst collar set with glowing sapphire and diamond',
        'Centaurs Axe: heavy curved bronze-and-steel double-bladed fantasy battle axe with wrapped leather grip',
      ]
    ),
  },
  {
    id: 'icons_artifacts_2',
    aspectRatio: '1:1',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG equippable Artifact item icons (4 Weapons, 4 Shields, 4 Torso Armors, and 4 Rings/Gloves) painted in crisp hand-inked graphic-novel style.',
      [
        'Blackshard of the Dead Knight: wicked jagged black-obsidian cursed broadsword with eerie green rune fuller',
        'Ogres Club of Havoc: massive iron-banded gnarled bone-and-timber spiked ogre war club',
        'Sword of Hellfire: blazing volcanic greatsword with molten orange-crimson flaming blade and demon hilt',
        'Titans Gladius: legendary gleaming platinum-and-gold colossal broadsword crackling with sapphire lightning',
        'Shield of the Dwarven Lords: stout round riveted bronze-and-steel dwarven shield embossed with geometric runes',
        'Shield of the Yawning Dead: grim gothic dark-iron heater shield sculpted with a screaming skull relief',
        'Targ of the Rampaging Ogre: heavy curved iron-spiked hide-and-bronze brutal war targe shield',
        'Sentinels Shield: majestic towering burnished-gold and white-steel angelic tower shield with sun crest',
        'Breastplate of Petrified Wood: carved ancient dark-oak-turned-stone forest cuirass with mossy bronze trim',
        'Rib Cage: macabre undead bone ribcage torso armor bound with tarnished iron straps and green glow',
        'Armor of Wonder: gleaming silver-and-gold enchanted filigree plate cuirass shimmering with arcane azure light',
        'Titans Cuirass: supreme colossal gleaming platinum-and-gold thunderbolt breastplate radiating electric blue',
        'Ring of Vitality: ornate burnished-gold signet ring set with a glowing radiant emerald heart gem',
        'Equestrians Gloves: finely stitched brown leather and gilded-cuff cavalry riding gauntlets',
        'Ring of the Wayfarer: sleek silver traveler band inscribed with tiny winged wind-spiral runes',
        'Still Eye of the Dragon: ornate golden dragon-claw ring cradling a mesmerizing slit-pupil amber dragon eye',
      ]
    ),
  },
  {
    id: 'icons_artifacts_3',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG equippable Artifact item icons (1 Gem Ring, 4 Boots, and 10 Misc Relics/Charms/Bows/Gold Pouches) painted in crisp hand-inked graphic-novel style.',
      [
        'Ring of Infinite Gems: gleaming gold filigree ring overflowing with tiny sparkling multicolored crystal gems',
        'Boots of Speed: sleek winged burnished-leather adventurer boots with glowing golden heel wings',
        'Dead Mans Boots: grim dark-iron-plated skeletal gothic war boots emitting faint emerald grave mist',
        'Boots of Polarity: gleaming silver-and-sapphire magnetic rune-etched enchanted greaves',
        'Sandals of the Saint: radiant ivory-and-gold ornate angelic sandals bathed in warm celestial light',
        'Clover of Fortune: gleaming enchanted emerald four-leaf clover charm framed in delicate gold wire',
        'Glyph of Gallantry: radiant golden lion-crest chivalric medallion badge on royal blue enamel',
        'Charm of Mana: glowing faceted sky-blue sapphire mana crystal pendant suspended on a silver chain',
        'Bow of Elven Cherrywood: gracefully curved polished crimson-cherrywood elven recurve bow with gold tips',
        'Golden Bow: legendary ornate pure-burnished-gold sun-carved composite longbow gleaming brightly',
        'Endless Purse of Gold: plump crimson-velvet drawstring coin purse spilling gleaming gold coins',
        'Endless Bag of Gold: generous leather-and-gold merchant satchel overflowing with gold pieces',
        'Endless Sack of Gold: massive bursting royal cloth treasure sack pouring a cascade of gold coins',
        'Spirit of Oppression: brooding dark-obsidian weeping gargoyle idol statuette with gloomy grey aura',
        'Shackles of War: heavy forged black-iron spiked manacles and broken chain links glowing faintly red',
        'Decorative Relic Chalice Icon (burnished gold)',
      ]
    ),
  },
  {
    id: 'icons_artifacts_4',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      2,
      2,
      'Four legendary elemental RPG Relic Spell Tomes painted in rich hand-inked dark-fantasy graphic-novel style on dark obsidian backdrops.',
      [
        'Tome of Air Magic: ornate sky-blue and silver-clasped leather grimoire embossed with a glowing cyclone lightning emblem',
        'Tome of Earth Magic: heavy mossy amber-brown and bronze-bound stone-carved grimoire embossed with glowing emerald mountain crystal emblem',
        'Tome of Fire Magic: scorched crimson-and-gold dragon-hide grimoire embossed with a blazing molten flame emblem',
        'Tome of Water Magic: deep sapphire-and-pearl-trimmed grimoire embossed with a glowing swirling ocean wave and frost emblem',
      ]
    ),
  },
];

// =============================================================================
// GEMINI IMAGE API CALLER WITH MODEL PROBING & EXPONENTIAL BACKOFF
// =============================================================================
const CANDIDATE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image-preview',
  'gemini-2.5-flash-image-preview',
  'gemini-2.0-flash-exp-image-generation',
];

let resolvedModel = forcedModel || null;

async function discoverModel() {
  if (resolvedModel) return resolvedModel;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${API_KEY}&pageSize=200`
    );
    if (res.ok) {
      const data = await res.json();
      const names = new Set((data.models || []).map((m) => m.name.replace(/^models\//, '')));
      for (const candidate of CANDIDATE_MODELS) {
        if (names.has(candidate)) {
          resolvedModel = candidate;
          console.log(`[gemini] Selected available image model: ${resolvedModel}`);
          return resolvedModel;
        }
      }
      // Fallback: find any model with "image" in name supporting generateContent
      const anyImage = (data.models || []).find(
        (m) =>
          /gemini.*image/i.test(m.name) &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      );
      if (anyImage) {
        resolvedModel = anyImage.name.replace(/^models\//, '');
        console.log(`[gemini] Discovered image model: ${resolvedModel}`);
        return resolvedModel;
      }
    }
  } catch (err) {
    console.warn(`[gemini] Model listing failed (${err.message}), using default candidate.`);
  }
  resolvedModel = CANDIDATE_MODELS[0];
  console.log(`[gemini] Using default candidate model: ${resolvedModel}`);
  return resolvedModel;
}

function existingRawFile(sheetId) {
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    const p = path.join(RAW_DIR, `${sheetId}${ext}`);
    if (fs.existsSync(p) && fs.statSync(p).size > 4096) return p;
  }
  return null;
}

function getRefParts(refNames = []) {
  const parts = [];
  for (const r of refNames) {
    if (r === 'orrin' && REF_ORRIN) parts.push(REF_ORRIN);
    if (r === 'necro' && REF_NECRO) parts.push(REF_NECRO);
    if (r === 'concept' && REF_CONCEPT) parts.push(REF_CONCEPT);
  }
  return parts;
}

async function generateSheet(sheet) {
  if (!forceOverwrite) {
    const existing = existingRawFile(sheet.id);
    if (existing) {
      console.log(`[skip] ${sheet.id} already exists (${path.basename(existing)})`);
      return { id: sheet.id, status: 'skipped', file: existing };
    }
  }

  const model = await discoverModel();
  const parts = [...getRefParts(sheet.refs), { text: sheet.prompt }];

  let useImageConfig = true;
  let lastError = null;

  for (let attempt = 1; attempt <= 5; attempt++) {
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: useImageConfig
        ? {
            responseModalities: ['IMAGE', 'TEXT'],
            imageConfig: { aspectRatio: sheet.aspectRatio || '1:1' },
          }
        : {
            responseModalities: ['IMAGE', 'TEXT'],
          },
    };

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        // If imageConfig rejected, disable it and retry immediately
        if (res.status === 400 && useImageConfig && /imageConfig|aspectRatio|Unknown name/i.test(errText)) {
          useImageConfig = false;
          console.warn(`[warn] ${sheet.id}: model rejected imageConfig, retrying without it`);
          continue;
        }
        // If 429 or 5xx, backoff and retry
        if (res.status === 429 || res.status >= 500) {
          const waitMs = Math.min(30000, 2000 * Math.pow(2, attempt - 1)) + Math.floor(Math.random() * 800);
          console.warn(`[retry ${attempt}/5] ${sheet.id}: HTTP ${res.status}, waiting ${waitMs}ms`);
          await new Promise((r) => setTimeout(r, waitMs));
          lastError = `HTTP ${res.status}: ${errText.slice(0, 220)}`;
          continue;
        }
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
      }

      const json = await res.json();
      const candidates = json.candidates || [];
      let imgPart = null;
      for (const c of candidates) {
        for (const p of c.content?.parts || []) {
          const idata = p.inlineData || p.inline_data;
          if (idata?.data) {
            imgPart = idata;
            break;
          }
        }
        if (imgPart) break;
      }

      if (!imgPart) {
        const reason = candidates[0]?.finishReason || 'no_image_part';
        const waitMs = 1500 * attempt;
        console.warn(`[retry ${attempt}/5] ${sheet.id}: no image returned (${reason}), waiting ${waitMs}ms`);
        await new Promise((r) => setTimeout(r, waitMs));
        lastError = `No image returned (${reason})`;
        continue;
      }

      const mime = imgPart.mimeType || imgPart.mime_type || 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? '.jpg' : '.png';
      const outPath = path.join(RAW_DIR, `${sheet.id}${ext}`);
      const buf = Buffer.from(imgPart.data, 'base64');
      fs.writeFileSync(outPath, buf);
      console.log(`[ok] ${sheet.id} -> ${path.basename(outPath)} (${Math.round(buf.length / 1024)} KB)`);
      return { id: sheet.id, status: 'generated', file: outPath };
    } catch (err) {
      lastError = err.message;
      const waitMs = 2000 * attempt;
      console.warn(`[retry ${attempt}/5] ${sheet.id}: ${err.message}`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }

  console.error(`[FAIL] ${sheet.id}: ${lastError}`);
  return { id: sheet.id, status: 'failed', error: lastError };
}

async function main() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const targets = onlyFilter ? SHEETS.filter((s) => onlyFilter.has(s.id)) : SHEETS;

  if (targets.length === 0) {
    console.error('No matching sheets found for --only filter.');
    process.exit(1);
  }

  console.log(`[chroniclz] Generating ${targets.length} atlas sheets (concurrency=${concurrency}) into ${RAW_DIR}`);
  await discoverModel();

  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor++;
      const sheet = targets[idx];
      const r = await generateSheet(sheet);
      results.push(r);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));

  const generated = results.filter((r) => r.status === 'generated').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  const failed = results.filter((r) => r.status === 'failed');

  console.log(`\n=== GENERATION SUMMARY ===`);
  console.log(`Generated: ${generated} | Skipped: ${skipped} | Failed: ${failed.length}`);
  if (failed.length > 0) {
    for (const f of failed) console.error(`  FAILED ${f.id}: ${f.error}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
