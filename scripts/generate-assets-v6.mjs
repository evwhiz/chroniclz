#!/usr/bin/env node
// =============================================================================
// Chroniclz — Iteration 6 Additive Gemini HD Fantasy Asset Generator
// =============================================================================
// Strictly ADDITIVE v6 pipeline generating into public/assets/_raw_v6/ without
// touching any of the existing 336 processed PNGs or public/assets/_raw/.
//
// Generates 29 sheets (202 new HD PNGs across Rampart, Tower, Inferno, biomes,
// hero classes, distinct map structures, and faction building icons):
//   - 3 Town Panoramas (16:9 -> 1536x864)
//   - 3 Biome Combat Arenas (16:9 -> 1536x864)
//   - 24 Hero Portraits (3 x 4x2 -> 256x256)
//   - 40 New Creature Portraits + 40 Full-Body Transparent Sprites (10 x 4x2)
//     (preserving existing green_dragon & gold_dragon untouched -> 42 total)
//   - 56 Unique Adventure Map Sprites & Biome Props (7 x 4x2 -> #FF00FF)
//   - 36 Faction Building & Grail Icons (3 sheets -> 128x128)
//
// Usage:
//   node scripts/generate-assets-v6.mjs
//   node scripts/generate-assets-v6.mjs --only=v6_town_rampart_panorama,v6_arena_tower_snow
//   node scripts/generate-assets-v6.mjs --force --concurrency=4
//   node scripts/generate-assets-v6.mjs --model=gemini-2.5-flash-image
// =============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'public', 'assets', '_raw_v6');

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
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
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

const args = process.argv.slice(2);
let onlyFilter = null;
let forceOverwrite = false;
let concurrency = 4;
let forcedModel = null;

for (const arg of args) {
  if (arg.startsWith('--only=')) {
    const list = arg
      .slice('--only='.length)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onlyFilter = new Set([...(onlyFilter || []), ...list]);
  } else if (arg === '--force') {
    forceOverwrite = true;
  } else if (arg.startsWith('--concurrency=')) {
    concurrency = Math.max(1, Math.min(8, Number(arg.slice('--concurrency='.length)) || 4));
  } else if (arg.startsWith('--model=')) {
    forcedModel = arg.slice('--model='.length).trim();
  }
}

function loadInlineImage(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
  const data = fs.readFileSync(filePath).toString('base64');
  return { inlineData: { mimeType, data } };
}

const REF_ORRIN = loadInlineImage(path.join(ROOT, 'public', 'assets', 'portraits', 'orrin.png'));
const REF_CASTLE = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'towns', 'castle_panorama.png')
);
const REF_NECRO = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'towns', 'necropolis_panorama.png')
);
const REF_ARENA_GRASS = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'arenas', 'arena_grass.png')
);
const REF_ARENA_CURSED = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'arenas', 'arena_cursed.png')
);
const REF_TOWN_CASTLE = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'objects', 'town_castle.png')
);
const REF_FOUNTAIN = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'objects', 'fountain_of_youth.png')
);
const REF_HERO_CASTLE = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'objects', 'hero_castle.png')
);
const REF_TERRAIN_GRASS = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'terrain', 'grass.png')
);
const REF_TERRAIN_LAVA = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'terrain', 'lava.png')
);
const REF_TERRAIN_DIRT = loadInlineImage(
  path.join(ROOT, 'public', 'assets', 'terrain', 'dirt.png')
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
    STYLE_CORE,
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
    subjectIntro: `Full-body fantasy RPG tactical combat creature sprites in dynamic 3/4 side combat stance ALL FACING RIGHT. ${factionNote}`,
    cells,
    extraRules:
      'CRITICAL CHROMA-KEY REQUIREMENT: Match ONLY the crisp black ink linework and rich painted shading style of the reference image — DO NOT copy its dark background! Draw every single creature completely isolated on a 100% FLAT, SOLID, UNIFORM PURE NEON MAGENTA (#FF00FF) chroma-key background filling every cell. Leave generous empty #FF00FF margin around the head, feet, wings, and weapon tips so nothing touches any cell edge. ZERO ground shadows, ZERO floor tiles, ZERO magenta-blended fog/smoke, ZERO borders, ZERO grid divider lines, ZERO text or labels! STRICTLY AVOID pink, hot-pink, or magenta hues on the creatures themselves (use crimson-scarlet, molten amber-orange, sapphire-cyan, emerald, steel, or bone instead).',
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
      'CRITICAL CHROMA-KEY REQUIREMENT: Match ONLY the hand-inked dark-fantasy linework and painted detail of the reference artwork — DO NOT copy its dark background! Draw each individual landmark/object completely isolated on a 100% FLAT, SOLID, UNIFORM PURE NEON MAGENTA (#FF00FF) chroma-key background with generous empty #FF00FF margin on all four sides so nothing is clipped by cell edges. ZERO cast ground shadows, ZERO surrounding grass/dirt/snow/lava floor squares, ZERO fog bleeding onto the magenta, ZERO divider lines, ZERO text or numbers! STRICTLY AVOID pink or magenta colors on the structures or heroes.',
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

function buildPanoramaPrompt(desc) {
  return [
    STYLE_CORE,
    'Create a sweeping, richly detailed 16:9 wide-format fantasy town screen panorama matching the exact camera horizon, architectural layering, crisp hand-inked linework, and painterly richness of the reference town panorama.',
    desc,
    'Edge-to-edge full-bleed scenic illustration with distinct landmark structures nestled harmoniously across terraces, cliffs, and plazas. Strictly ZERO UI buttons, ZERO HUD bars, ZERO text or frames.',
  ].join('\n');
}

function buildArenaPrompt(desc) {
  return [
    STYLE_CORE,
    'Create a crisp 16:9 tactical turn-based RPG combat battlefield backdrop matching the exact camera angle and ground-to-horizon proportions of the reference combat arena.',
    desc,
    'CRITICAL COMPOSITION: The lower 68% MUST be a relatively clean, open, gently textured flat tactical combat ground plane (seen from an elevated 3/4 view) so creatures and hex overlays read clearly with ZERO foreground obstructions. Place dramatic distant landscape vistas, atmospheric lighting, and framing silhouettes in the upper 32% sky/horizon. Strictly ZERO grid lines, ZERO characters, ZERO UI.',
  ].join('\n');
}

// =============================================================================
// COMPLETE V6 ADDITIVE SHEET MANIFEST (29 jobs -> 202 new PNGs)
// =============================================================================
const SHEETS = [
  // ---------------------------------------------------------------------------
  // A. 3 TOWN PANORAMAS (16:9 -> 1536x864 in public/assets/towns/)
  // ---------------------------------------------------------------------------
  {
    id: 'v6_town_rampart_panorama',
    aspectRatio: '16:9',
    refs: ['castle_pano', 'orrin'],
    prompt: buildPanoramaPrompt(
      'Rampart Faction Town ("AvLee Woodland Citadel"): sunlit emerald alpine forest valley cradled by giant ancient silver-white trees with gilded elven treehouse spires, cascading turquoise cliffside waterfalls, carved mossy dwarf stone bastions, a sacred unicorn grove, wooden archery terraces, glowing emerald mystic pond, and a majestic dragon cliff spire beneath golden clouds.'
    ),
  },
  {
    id: 'v6_town_tower_panorama',
    aspectRatio: '16:9',
    refs: ['castle_pano', 'orrin'],
    prompt: buildPanoramaPrompt(
      'Tower Faction Town ("Bracada Alpine Citadel"): gleaming white-marble and cobalt-blue domed wizard city built atop jagged snow-capped mountain peaks, featuring hovering glowing sapphire mana crystals, brass astronomical observatories, cloud-draped genie pavilions, gargoyle parapet walls, snow-dusted courtyards, and towering colossal stone Titan statues against crisp winter sunlight.'
    ),
  },
  {
    id: 'v6_town_inferno_panorama',
    aspectRatio: '16:9',
    refs: ['necro', 'orrin'],
    prompt: buildPanoramaPrompt(
      'Inferno Faction Town ("Eofol Volcanic Citadel"): ominous jagged black-obsidian and tarnished-bronze demonic fortress city carved into volcanic basalt cliffs above glowing rivers of molten amber-orange lava, billowing brimstone stormclouds, horned iron cathedrals, blazing Hellhound kennels, sulfur geysers, and a roaring fiery Castle Gate summoning arch.'
    ),
  },

  // ---------------------------------------------------------------------------
  // B. 3 BIOME COMBAT ARENAS (16:9 -> 1536x864 in public/assets/arenas/)
  // ---------------------------------------------------------------------------
  {
    id: 'v6_arena_rampart_forest',
    aspectRatio: '16:9',
    refs: ['arena_grass', 'castle_pano'],
    prompt: buildArenaPrompt(
      'Rampart Emerald Forest Glade Arena: wide sunlit moss-and-clover meadow clearing floor across the lower two-thirds, bordered in the upper distance by giant ancient silverwood trees, mossy elven archways, ferns, floating golden pollen sunbeams, and misty emerald forest canopy.'
    ),
  },
  {
    id: 'v6_arena_tower_snow',
    aspectRatio: '16:9',
    refs: ['arena_grass', 'orrin'],
    prompt: buildArenaPrompt(
      'Tower Alpine Snowfield Arena: wide flat frost-dusted pale slate courtyard and packed snow battlefield floor across the lower two-thirds, framed in the upper distance by jagged snow-clad peaks, glowing sapphire arcane rune pillars, and crisp cerulean mountain sky.'
    ),
  },
  {
    id: 'v6_arena_inferno_lava',
    aspectRatio: '16:9',
    refs: ['arena_cursed', 'necro'],
    prompt: buildArenaPrompt(
      'Inferno Volcanic Basalt Arena: wide flat charred black-basalt stone battlefield floor veined with faint warm ember fissures across the lower two-thirds, framed in the upper distance by cascading molten orange lava rivers, obsidian crags, glowing embers, and smoky volcanic twilight sky.'
    ),
  },

  // ---------------------------------------------------------------------------
  // C. 24 NEW HERO PORTRAITS (3 sheets x 4x2 -> 256x256 in public/assets/portraits/)
  // ---------------------------------------------------------------------------
  {
    id: 'v6_portraits_heroes_rampart',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of 8 Rampart faction heroes (Rangers & Druids) on rich emerald-forest and twilight slate backdrops matching the Orrin reference portrait.',
      cells: [
        'Mephala: determined female elven forest shield-maiden with braided auburn hair, pointed ears, and leaf-engraved bronze-and-emerald armor',
        'Ivor: sharp-eyed wild male wood-elf master archer with long chestnut hair, hunter-green hooded cloak, and gilded leaf clasp',
        'Kyrre: swift silver-haired female elven ranger scout with keen amber eyes and forest-green leather-and-gold brigandine',
        'Ufretin: stalwart veteran mountain dwarf chieftain with thick braided russet beard, horned steel helm, and emerald wool cloak',
        'Gem: serene wise human-elven sorceress with flowing golden hair, emerald druidic hood, and softly glowing silver forest amulet',
        'Elleshar: noble dark-haired male elven archdruid in deep emerald-and-sapphire embroidered robes with faint cyan-gold arcane glow',
        'Coronius: venerable sage bearded forest archdruid crowned with woven oak leaves and mossy gold-trimmed druidic vestments',
        'Uland: stoic ancient dwarf runepriest with long braided white beard, carved granite pauldrons, and glowing emerald runestone staff top',
      ],
      extraRules:
        'Center every face/head squarely in the upper-middle of each cell with shoulders filling the lower half. Strictly ZERO text, ZERO names, ZERO frames.',
    }),
  },
  {
    id: 'v6_portraits_heroes_tower',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of 8 Tower faction heroes (Alchemists & Wizards) on frosty sapphire-slate and arcane night backdrops matching the Orrin reference portrait.',
      cells: [
        'Fafner: stern silver-haired alpine warrior-alchemist in sapphire-trimmed steel breastplate with brass alchemical lenses pushed onto brow',
        'Neela: poised noble dark-haired female alchemist knight in enameled white-and-cobalt plate armor with gold filigree',
        'Josephine: eccentric scholarly inventor-alchemist woman with spectacles, auburn curls, and crimson-and-gold velvet robes',
        'Torosar: grizzled scarred veteran dwarf-human siege engineer in fur-lined arctic sapphire coat and heavy forged iron pauldrons',
        'Solmyr: iconic noble azure-skinned genie archmage wearing an ornate jeweled white-and-gold silk turban with crackling blue lightning eyes',
        'Theodorus: dignified white-bearded grand wizard archmage in starry cobalt-blue and gold trimmed mage hood and glowing sapphire staff crest',
        'Astral: intense pale scholarly astromancer in high-collared midnight-blue and burnished-gold robes with luminous cyan third-eye jewel',
        'Cyra: radiant bronze-skinned sorceress in jeweled white-and-royal-blue silks with golden tiara and swirling windlight aura',
      ],
      extraRules:
        'Center every face/head squarely in each cell. Strictly ZERO text, ZERO names, ZERO frames.',
    }),
  },
  {
    id: 'v6_portraits_heroes_inferno',
    aspectRatio: '16:9',
    refs: ['orrin', 'necro'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of 8 Inferno faction heroes (Demoniacs & Heretics) on smoldering obsidian-charcoal backdrops with fiery molten amber-crimson rim lighting.',
      cells: [
        'Calh: menacing horned crimson-skinned demon commander in jagged spiked black-iron armor and glowing molten amber eyes',
        'Fiona: fierce battle-scarred warrior woman with dark hair, obsidian demon-scale plate, fiery orange eyes, and crimson fur cloak',
        'Marius: cruel horned demon warlady with pale-scarlet skin, sweeping dark curved horns, and gilded black obsidian armor',
        'Rashka: blazing volcanic efreeti warlord with glowing ember-orange eyes, pointed ears, and ornate scorched brass armor',
        'Xarfax: fanatical hooded human fire-heretic zealot in tattered scarlet-and-charcoal vestments lit by flickering orange flames',
        'Zyidar: sinister horned obsidian-skinned infernal warlock with glowing magma vein cracks and blazing golden eyes',
        'Ayden: brooding pale dark sorcerer with sharp goatee, glowing amber eyes, and iron-studded blackened crimson collar',
        'Ash: ruthless fiery-crimson-haired dark sorceress in blackened iron-and-scarlet mantle illuminated by volcanic firelight',
      ],
      extraRules:
        'Center every face/head squarely in each cell. Strictly ZERO text, ZERO names, ZERO frames.',
    }),
  },

  // ---------------------------------------------------------------------------
  // D. 40 NEW CREATURE PORTRAITS (5 sheets x 4x2 -> 256x256 in public/assets/creatures/)
  //    (green_dragon & gold_dragon already exist untouched -> 42 new-faction creatures)
  // ---------------------------------------------------------------------------
  {
    id: 'v6_portraits_creatures_1',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of Rampart forest creatures on dark emerald-moss atmospheric backdrops.',
      cells: [
        'Centaur: rugged muscular half-man warrior with wild dark hair, bronze leather harness, and oak spear',
        'Centaur Captain: veteran armored centaur chieftain in gilded bronze helm and crimson-plumed forest warplate',
        'Dwarf: stout jovial mountain dwarf fighter with thick chestnut beard, round steel cap, and iron warhammer',
        'Battle Dwarf: fierce veteran dwarven berserker in horned iron helm, braided golden-red beard, and rune-etched battleaxe',
        'Wood Elf: agile pointed-ear forest elf archer in hooded emerald tunic with poised yew longbow',
        'Grand Elf: elite royal elven sharpshooter in silver-leaf circlet and gilded emerald cloak holding twin arrows',
        'Pegasus: noble snow-white winged steed head with feathered white wing arch and gentle silver bridle',
        'Silver Pegasus: majestic armored celestial silver-and-ivory winged steed wearing gleaming silver-gold barding and plumed crest',
      ],
      extraRules: 'Center every face/head squarely in each cell. Strictly ZERO text, ZERO borders.',
    }),
  },
  {
    id: 'v6_portraits_creatures_2',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of Rampart treefolk/unicorns and Tower apprentices/constructs on moody dark backdrops.',
      cells: [
        'Dendroid Guard: ancient living oak tree-spirit head with gnarled bark brow, moss beard, and glowing amber eyes',
        'Dendroid Soldier: towering elder ironwood treant war-spirit crowned with golden-green leaves and glowing emerald rune eyes',
        'Unicorn: mythical ivory-white horned forest stallion with spiraling pearl horn and flowing silver mane',
        'War Unicorn: fierce armored battle-unicorn in burnished silver-gold war chamfron with radiant golden-tipped spiral horn',
        'Gremlin: mischievous pointy-eared little snow-tinkerer goblin in fur-trimmed leather cap holding brass wrench',
        'Master Gremlin: clever armored winter artificer gremlin with brass goggles, fur collar, and iron ball-and-chain',
        'Stone Gargoyle: grim carved grey granite winged gargoyle demon head with glowing amber stone eyes',
        'Obsidian Gargoyle: razor-sharp glossy black volcanic obsidian winged gargoyle head with piercing glowing cyan eyes',
      ],
      extraRules: 'Center every face/head squarely in each cell. Strictly ZERO text, ZERO borders.',
    }),
  },
  {
    id: 'v6_portraits_creatures_3',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of Tower faction constructs, mages, genies, and nagas on deep sapphire-obsidian backdrops.',
      cells: [
        'Stone Golem: massive blocky chiseled grey stone construct head with glowing blue arcane rune carved on forehead',
        'Iron Golem: heavy riveted forged dark-steel armored automaton colossus head with glowing furnace-orange eye slits',
        'Mage: noble hooded arcane human wizard in white-and-sapphire gilded robes holding glowing rune staff',
        'Arch Mage: supreme golden-crowned crimson-and-sapphire high archmage crackling with radiant cyan spell sparks',
        'Genie: luminous turquoise-blue immortal air spirit wearing white turban, gold earrings, and mystical smile',
        'Master Genie: grand golden-armored azure arch-genie wearing jeweled royal crown turban radiating swirling lightning mist',
        'Naga: regal four-armed emerald-and-gold scaled serpent warrior maiden with golden headdress and curved scimitars',
        'Naga Queen: terrifying six-armed golden-crowned imperial obsidian-and-sapphire cobra-scaled naga empress with gleaming blades',
      ],
      extraRules: 'Center every face/head squarely in each cell. Strictly ZERO text, ZERO borders.',
    }),
  },
  {
    id: 'v6_portraits_creatures_4',
    aspectRatio: '16:9',
    refs: ['orrin', 'necro'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of Tower Giants/Titans and lower-tier Inferno demons on dramatic dark backdrops.',
      cells: [
        'Giant: towering stern ancient mountain giant face with weathered grey skin, wild beard, and iron headband',
        'Titan: majestic supreme lightning-crowned golden-armored colossus titan with glowing blinding electric-blue eyes and storm aura',
        'Imp: sly scrawny winged orange-crimson minor fiend with sharp bat ears, tiny curved horns, and wicked grin',
        'Familiar: crackling ember-horned crimson arcane devilkin imp wreathed in warm orange magic sparks',
        'Gog: hunchbacked scaly crimson-orange fire-throwing demon archer with glowing yellow eyes and jagged teeth',
        'Magog: savage horned obsidian-and-crimson volcanic pyromancer fiend clutching blazing fireball sparks',
        'Hell Hound: snarling dark-charred spiked demonic war hound head with glowing ember eyes and burning jaws',
        'Cerberus: terrifying three-headed demonic obsidian hellhound snarling with glowing molten-orange eyes and spiked iron collar',
      ],
      extraRules: 'Center every face/head squarely in each cell. Strictly ZERO text, ZERO borders.',
    }),
  },
  {
    id: 'v6_portraits_creatures_5',
    aspectRatio: '16:9',
    refs: ['orrin', 'necro'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        'Close-up head-and-shoulders dark-fantasy bust portraits of elite Inferno demonic warriors, efreets, and archdevils on volcanic obsidian backdrops.',
      cells: [
        'Demon: burly scarred crimson-brown horned abyssal warrior demon with curved ram horns and iron gauntlets',
        'Horned Demon: massive armored obsidian-and-scarlet war demon with colossal jagged bull horns and glowing yellow eyes',
        'Pit Fiend: menacing volcanic abyssal taskmaster demon with dark bronze armor, barbed horns, and crackling whip sparks',
        'Pit Lord: towering spiked obsidian-armored infernal demon commander with crown of horns and blazing fiery rune sword',
        'Efreeti: fierce flame-skinned elemental fire genie with braided beard, brass armlets, and blazing orange hair of fire',
        'Efreet Sultan: supreme golden-turbaned incandescent molten-gold and crimson fire sultan burning with roaring solar flames',
        'Devil: gaunt sinister winged scarlet-and-black abyssal fiend with long curving horns and jagged iron scythe',
        'Arch Devil: terrifying supreme dark-armored dread Arch Devil lord with massive blackened bat wings, golden-red eyes, and flaming scythe',
      ],
      extraRules: 'Center every face/head squarely in each cell. Strictly ZERO text, ZERO borders.',
    }),
  },

  // ---------------------------------------------------------------------------
  // E. 40 FULL-BODY TRANSPARENT CREATURE SPRITES (5 x 4x2, #FF00FF chroma-key)
  // ---------------------------------------------------------------------------
  {
    id: 'v6_sprites_creatures_1',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildSpriteSheetPrompt(
      [
        'Centaur: galloping muscular half-man half-chestnut-horse warrior thrusting a long wooden spear to the right',
        'Centaur Captain: armored bronze-barded chestnut centaur champion charging with raised heavy spear and round shield facing right',
        'Dwarf: stout bearded mountain dwarf fighter in steel cap swinging a heavy iron warhammer facing right',
        'Battle Dwarf: fierce armored dwarven berserker in horned helm swinging a gleaming double-bladed battleaxe facing right',
        'Wood Elf: hooded emerald-cloaked forest elf archer drawing a curved yew longbow aimed to the right',
        'Grand Elf: elite royal silver-and-emerald armored elven marksman firing gleaming arrows from ornate bow to the right',
        'Pegasus: radiant winged snow-white horse soaring slightly above ground with spread feathered wings facing right',
        'Silver Pegasus: armored celestial silver-barded winged steed with golden-plumed elven rider lance-charging to the right',
      ],
      'Rampart woodland warriors and noble winged beasts in crisp forest emerald, bronze, ivory, and burnished gold.'
    ),
  },
  {
    id: 'v6_sprites_creatures_2',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildSpriteSheetPrompt(
      [
        'Dendroid Guard: towering gnarled mossy oak tree-giant creature swinging thick root-like wooden arms facing right',
        'Dendroid Soldier: massive ironwood elder tree-colossus crowned in golden foliage extending heavy thorny branch fists facing right',
        'Unicorn: graceful white unicorn stallion rearing mid-stride with gleaming spiral ivory horn facing right',
        'War Unicorn: armored silver-barded royal battle-unicorn charging with lowered glowing golden horn facing right',
        'Gremlin: small hunched fur-capped winter goblin artificer swinging a heavy brass iron wrench to the right',
        'Master Gremlin: armored snow-tinkerer gremlin spinning a heavy spiked iron ball-and-chain sling facing right',
        'Stone Gargoyle: winged carved grey-granite gargoyle demon crouched mid-flap with stone claws facing right',
        'Obsidian Gargoyle: sleek jagged black volcanic obsidian winged gargoyle lunging with glowing cyan eyes facing right',
      ],
      'Rampart forest guardians and Tower winter constructs in crisp bark-brown, emerald, ivory, grey granite, and obsidian.'
    ),
  },
  {
    id: 'v6_sprites_creatures_3',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildSpriteSheetPrompt(
      [
        'Stone Golem: heavy blocky chiseled grey-stone colossus construct striding forward swinging massive stone fists facing right',
        'Iron Golem: bulky riveted forged dark-steel armored automaton striding forward with glowing orange chest grate facing right',
        'Mage: robed white-and-sapphire human arcane wizard extending an ornate rune staff casting blue magic bolts to the right',
        'Arch Mage: supreme crimson-and-gold trimmed royal archmage levitating slightly while hurling crackling sapphire lightning bolts right',
        'Genie: floating turquoise-blue muscular air genie emerging from wispy cyan-white cloud tail swinging curved golden scimitar right',
        'Master Genie: grand golden-armored azure arch-genie floating on swirling storm cloud casting glowing sapphire-gold magic right',
        'Naga: majestic four-armed emerald-scaled serpent-tail warrior maiden wielding four gleaming curved golden sabers facing right',
        'Naga Queen: regal towering six-armed sapphire-and-gold armored cobra-tail empress brandishing six radiant blades facing right',
      ],
      'Tower arcane constructs, wizards, and nagas in crisp royal sapphire, burnished gold, steel grey, and ivory.'
    ),
  },
  {
    id: 'v6_sprites_creatures_4',
    aspectRatio: '16:9',
    refs: ['orrin', 'necro'],
    prompt: buildSpriteSheetPrompt(
      [
        'Giant: colossal weathered grey-skinned mountain giant in fur loincloth raising a massive stone club facing right',
        'Titan: towering gleaming gold-and-white armored storm colossus hurling blazing blue lightning bolts from raised hand facing right',
        'Imp: scrawny winged orange-crimson devilkin leaping forward with jagged claws and barbed tail facing right',
        'Familiar: horned crimson-and-amber fiery imp hovering with spread bat wings and glowing ember claws facing right',
        'Gog: hunched scaly crimson-orange demon thrower hurling a blazing fireball forward to the right',
        'Magog: horned volcanic obsidian-and-scarlet pyromancer demon lobbing a massive fiery magma orb to the right',
        'Hell Hound: snarling dark-charred black-and-red demonic war hound leaping aggressively to the right',
        'Cerberus: ferocious three-headed obsidian-and-crimson demonic war hound lunging forward with three snarling jaws facing right',
      ],
      'Tower colossi and Inferno hounds/imps in crisp obsidian, scarlet, molten amber-orange, and burnished gold. NO pink/magenta.'
    ),
  },
  {
    id: 'v6_sprites_creatures_5',
    aspectRatio: '16:9',
    refs: ['orrin', 'necro'],
    prompt: buildSpriteSheetPrompt(
      [
        'Demon: broad muscular crimson-brown horned abyssal warrior demon lunging forward swinging spiked gauntlets facing right',
        'Horned Demon: massive dark-iron armored scarlet war demon charging with lowered colossal bull horns and spiked fists facing right',
        'Pit Fiend: towering volcanic dark-bronze demon taskmaster cracking a blazing fiery whip forward to the right',
        'Pit Lord: grand spiked obsidian-armored infernal demon commander raising a flaming runeblade and barbed whip facing right',
        'Efreeti: fierce flame-skinned elemental fire genie emerging from smoke column wielding glowing molten brass scimitar facing right',
        'Efreet Sultan: towering radiant golden-armored blazing solar fire sultan surrounded by roaring amber flame wings facing right',
        'Devil: tall gaunt winged scarlet-and-obsidian devil gripping a long sinister curved iron war scythe facing right',
        'Arch Devil: colossal terrifying black-armored dread Arch Devil lord with wide spiked bat wings raising a flaming abyssal scythe facing right',
      ],
      'Apex Inferno demonic legions in crisp scarlet, charcoal obsidian, molten gold, and roaring orange flames. NO pink/magenta.'
    ),
  },

  // ---------------------------------------------------------------------------
  // F. 56 UNIQUE 2.5D ADVENTURE MAP OBJECTS & HEROES (7 x 4x2, #FF00FF)
  // ---------------------------------------------------------------------------
  {
    id: 'v6_objects_1',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Rampart Town: grand sunlit emerald-and-silverwood elven forest fortress nestled among ancient white trees with gilded spires and waterfalls',
      'Tower Town: gleaming white-marble and cobalt-domed alpine mountain wizard citadel crowned with floating sapphire crystals and snow spires',
      'Inferno Town: jagged black-obsidian and bronze demonic volcano fortress surrounded by glowing amber lava fissures and horned spires',
      'Rampart Dwelling: quaint mossy elven woodland treehouse lodge and stone dwarf forge tower with emerald banner',
      'Tower Dwelling: icy white-marble and sapphire-roofed alpine arcane workshop pavilion with glowing blue crystal lantern',
      'Inferno Dwelling: jagged volcanic basalt demon kennel gatehouse burning with warm amber-orange braziers',
      'Rampart High Dwelling: luminous sacred silverwood sanctuary glade arch crowned with sculpted white unicorn and dragon statues',
      'Tower High Dwelling: soaring gold-and-cobalt floating cloud-temple pagoda sanctuary crowned with storm-lightning brass spires',
    ]),
  },
  {
    id: 'v6_objects_2',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Inferno High Dwelling: towering obsidian-and-brass fiery Lake of Fire demonic temple gate glowing with molten orange magma',
      'Mounted Ranger Hero: hooded emerald-clad elven archer hero riding a swift dappled brown-and-white woodland steed facing right',
      'Mounted Druid Hero: emerald-and-gold robed druid holding gnarled crystal staff riding a proud white forest stallion facing right',
      'Mounted Alchemist Hero: sapphire-and-steel armored alpine knight holding a brass lance riding a barded white mountain charger facing right',
      'Mounted Wizard Hero: cobalt-and-gold robed archmage clutching glowing orb riding a mystical armored snow-white steed facing right',
      'Mounted Demoniac Hero: horned obsidian-and-scarlet demon warlord wielding flaming sword atop a fiery black nightmare steed facing right',
      'Mounted Heretic Hero: crimson-hooded infernal sorcerer clutching blazing staff atop an armored dark volcanic warhorse facing right',
      'Mounted Cleric Hero: sunlit white-and-gold robed Castle bishop wielding consecrated mace atop a white royal palfrey facing right',
    ]),
  },
  {
    id: 'v6_objects_3',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Mounted Necromancer Hero: hooded dark-violet-and-emerald skeletal arch-mage riding a ghostly pale undead steed facing right',
      'Shrine of Magic Incantation (L1): humble mossy carved standing stone rune shrine with tiny softly glowing sky-blue crystal bowl',
      'Shrine of Magic Gesture (L2): ornate twin-pillared marble arcane temple shrine floating a spinning glowing turquoise runic ring',
      'Shrine of Magic Thought (L3): grand towering gilded-gold and obsidian arcane observatory shrine blazing with brilliant sapphire-gold light',
      'Magic Well: quaint circular mossy stone village wishing well glowing softly from shimmering cyan enchanted spring water inside',
      'Temple: serene pillared sunlit white-marble classical sanctuary shrine temple with golden roof pediment and lit incense braziers',
      'Fountain of Youth: ornate tiered ivory-marble carved angel fountain overflowing with sparkling shimmering golden-aqua restorative water',
      'Stables: sturdy medieval timber-and-stone royal cavalry barn stables with open arched doors, horseshoe sign, and hay bales',
    ]),
  },
  {
    id: 'v6_objects_4',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Arena: grand circular Roman-medieval stone gladiator colosseum ring with fluttering crimson-and-gold tournament pennants',
      'Mercenary Camp: rugged fortified timber-palisade sword-guild training camp with weapon racks, canvas tents, and practice dummies',
      'Marletto Tower: stout circular crenellated grey-stone defensive bastion watchtower reinforced with iron bands and battle shield emblem',
      'Star Axis: mystical floating bronze-and-sapphire astronomical armillary sphere monument hovering above a carved stone plinth',
      'Garden of Revelation: tranquil sunlit hedged elven stone gazebo pavilion housing a glowing golden wisdom fountain and roses',
      'Observation Tower: soaring tall white-and-redwood watchtower lighthouse spire crowned with a gleaming brass spyglass dome',
      'Coastal Lighthouse: tall striped white-and-gold stone coastal maritime lighthouse tower beaming warm golden light from lantern dome',
      'Campfire: crackling orange-amber wilderness stone-ring campfire with iron cooking pot, split firewood logs, and warm glowing embers',
    ]),
  },
  {
    id: 'v6_objects_5',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Griffin Conservatory: towering sunlit grey-stone cliffside fortress aviary roost crowned with golden griffin perches',
      'Crypt: ominous weathered dark-granite gothic graveyard tomb crypt with iron gates and pale green lantern glow',
      'Naga Bank: exotic emerald-stone and gilded-copper stepped temple vault guarded by coiled serpent statues',
      'Dwarven Treasury: fortified mountain-stone dwarven guild vault gatehouse framed by bronze dwarven shields and glowing furnace',
      'Buoy: weathered striped red-and-white wooden harbor sea buoy bell floating with brass marine lantern',
      'Flotsam: floating bundle of shipwrecked timber planks, bound wooden barrel, and coiled hemp rope',
      'Sea Chest: barnacle-crusted sunken dark-oak pirate treasure chest spilling gold coins and pearls',
      'Signpost: quaint rustic carved medieval wooden directional crossroads signpost with hanging iron lantern',
    ]),
  },
  {
    id: 'v6_objects_6',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Artifact Weapon Pickup: gleaming enchanted silver-and-gold greatsword planted upright in a mossy stone pedestal with faint blue aura',
      'Artifact Armor Pickup: polished steel-and-gold knightly breastplate and crested helm displayed on a wooden armor stand',
      'Artifact Tome Pickup: ornate leather-and-gold illuminated spellbook resting open atop a carved lectern radiating golden sparks',
      'Artifact Relic Pickup: radiant royal golden dragon-crown and jeweled scepter resting on a velvet-lined stone pedestal',
      'Elven Forest Mine: sunlit carved white-stone and silverwood hillside mine tunnel braced with living timber arches and glowing gems',
      'Snow Alpine Mine: frost-covered stone mountain mine shaft with icicles hanging from timber beams and iron ore rail cart',
      'Volcanic Lava Mine: dark charred basalt forge mine entrance framed by bronze chains and glowing molten amber sulfur-gold vats',
      'Neutral Guard Camp: rugged roadside stony camp banner and wooden barricade post marking wandering monster territory',
    ]),
  },
  {
    id: 'v6_objects_7',
    aspectRatio: '16:9',
    refs: ['orrin'],
    prompt: buildObjectSheetPrompt([
      'Elven Golden-Emerald Oak Tree: majestic ancient broad-canopied golden-green woodland oak tree with thick silver-white bark trunk',
      'Snow-Laden Alpine Pine: tall cluster of frosted evergreen pine trees heavily blanketed in crisp white alpine snowdrifts',
      'Charred Volcanic Deadwood: gnarled blackened obsidian-bark twisted demon deadwood tree with glowing orange ember cracks',
      'Glacial Snow Mountain: dramatic jagged pale-blue and snow-capped alpine glacier mountain peak with crisp inked ridges',
      'Volcanic Obsidian Crag: towering jagged black volcanic peak with a smoking summit caldera glowing with molten orange lava',
      'Molten Lava Crater: rugged ring of cracked black volcanic basalt rocks surrounding a bubbling glowing amber-orange magma crater',
      'Arcane Ice Crystal Spire: radiant cluster of sharp translucent sky-blue glacial ice crystal spires jutting upward',
      'Ocean Sea Reef: jagged dark slate coastal sea rock reef outcrop crested with stylized white splashing ocean foam',
    ]),
  },

  // ---------------------------------------------------------------------------
  // G. 36 BUILDING & GRAIL ICONS FOR RAMPART, TOWER & INFERNO (3 sheets -> 128x128)
  // ---------------------------------------------------------------------------
  {
    id: 'v6_icons_buildings_specials',
    aspectRatio: '1:1',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Medieval fantasy town Grail Monuments and Faction Special Building UI icons for Rampart, Tower, and Inferno in crisp hand-inked graphic-novel style.',
      [
        'Spirit Guardian (Rampart Grail): luminous golden-emerald tree-spirit shrine weeping radiant light over an ancient white oak',
        'Skyship (Tower Grail): magnificent floating gilded white-and-sapphire flying arcane airship anchored above mountain clouds',
        'Deity of Fire (Inferno Grail): towering terrifying blazing molten-gold and obsidian horned fire-idol erupting volcanic flames',
        'Mystic Pond (Rampart): enchanting sunlit forest spring lagoon glowing with shimmering turquoise and gold magic sparkles',
        'Fountain of Fortune (Rampart): whimsical gilded marble forest fountain topped with golden four-leaf clover showering lucky coins',
        'Treasury (Rampart): ornate elven gold-and-ivory banking vault overflowing with stacked minted gold coins and ledger scrolls',
        'Artifact Merchants (Tower): opulent domed sapphire-and-gold wizard bazaar displaying gleaming crowns, rings, and arcane swords',
        'Library (Tower): grand sunlit marble rotunda bookshelves soaring upward lined with illuminated ancient spell tomes',
        'Wall of Knowledge (Tower): imposing runic white-marble inscribed monolith wall glowing with etched sapphire wisdom glyphs',
        'Lookout Tower (Tower): soaring frost-tipped sapphire spire observatory crowned with rotating brass telescope dome',
        'Birthing Pools (Inferno): steaming bubbling subterranean magma breeding vats framed by jagged bronze demonic arches',
        'Brimstone Stormclouds (Inferno): swirling dark-charcoal volcanic thunderhead billowing over glowing sulfur braziers',
        'Castle Gate (Inferno): massive horned obsidian portal archway swirling with blazing molten amber teleportation fire',
        'Order of Fire (Inferno): sinister crimson-and-brass volcanic demon altar crowned by an eternal roaring flame chalice',
        'Cages (Inferno): grim forged black-iron spiked dungeon cages suspended over warm glowing volcanic cavern embers',
        'Decorative Golden-Emerald Arcane Compass Emblem',
      ]
    ),
  },
  {
    id: 'v6_icons_buildings_dwellings_1',
    aspectRatio: '1:1',
    refs: ['orrin'],
    prompt: buildIconSheetPrompt(
      4,
      4,
      'Fantasy RPG Rampart (1-7) & Tower (1-7) Creature Dwelling town building UI icons painted in crisp hand-inked graphic-novel style.',
      [
        'Centaur Stables (Rampart T1): sunlit timber-and-stone woodland cavalry stables with crossed spears',
        'Dwarf Cottage (Rampart T2): cozy turf-roofed hillside stone dwarf cottage beside a glowing smithy chimney',
        'Homestead (Rampart T3): graceful wooden elven treehouse archery platform nestled in emerald forest boughs',
        'Enchanted Spring (Rampart T4): shimmering waterfall rock grotto misted with rainbow light for winged pegasi',
        'Dendroid Arches (Rampart T5): living archway woven from colossal ancient mossy oak trunks glowing warmly',
        'Unicorn Glade (Rampart T6): radiant sunlit silverwood sanctuary clearing ringed by blooming white forest flowers',
        'Dragon Cliffs (Rampart T7): soaring craggy emerald cliff cavern nest gilded with sunlight and golden scale gleam',
        'Workshop (Tower T1): bustling snow-dusted alpine stone-and-brass gremlin mechanical forge with steam vents',
        'Parapet (Tower T2): high frosty white-marble fortress tower battlement perched with dark stone gargoyles',
        'Golem Factory (Tower T3): towering arcane stone foundry housing glowing rune-carved golem anvil frames',
        'Mage Tower (Tower T4): tall elegant white-and-sapphire spire academy glowing with cyan arcane library windows',
        'Altar of Wishes (Tower T5): ornate floating golden-and-cobalt genie oil-lamp shrine suspended over cloud mist',
        'Golden Pavilion (Tower T6): opulent domed gold-and-emerald alpine temple sanctuary guarded by twin blade pillars',
        'Cloud Temple (Tower T7): colossal storm-crowned white-marble temple mount crackling with brilliant sapphire Titan lightning',
        'Decorative Rampart Oak Leaf Shield Emblem',
        'Decorative Tower Sapphire Star Emblem',
      ]
    ),
  },
  {
    id: 'v6_icons_buildings_dwellings_2',
    aspectRatio: '16:9',
    refs: ['orrin', 'necro'],
    prompt: buildIconSheetPrompt(
      4,
      2,
      'Fantasy RPG Inferno (1-7) Creature Dwelling town building UI icons painted in crisp hand-inked graphic-novel style.',
      [
        'Imp Crucible (Inferno T1): bubbling volcanic iron cauldron pit steaming with orange sulfur sparks',
        'Hall of Sins (Inferno T2): horned blackened-stone demon archery keep lit by roaring fire arrows',
        'Kennels (Inferno T3): spiked black-iron demonic hound cages chained beside glowing crimson embers',
        'Demon Gate (Inferno T4): looming horned obsidian cavern gate pulsing with warm molten amber heat',
        'Hell Hole (Inferno T5): deep jagged abyssal volcanic shaft lined with bronze chains and roaring magma glare',
        'Fire Lake (Inferno T6): blazing incandescent golden-orange pool of liquid fire ringed by brass pillars',
        'Forsaken Palace (Inferno T7): colossal spiked obsidian demonic cathedral citadel crowned by fiery wings',
        'Decorative Inferno Horned Obsidian Shield Emblem',
      ]
    ),
  },

  // ---------------------------------------------------------------------------
  // H. OPT-IN V7 VERTICAL SLICE SHEETS (never run by default; use --only=)
  // ---------------------------------------------------------------------------
  {
    id: 'v7_terrains_fix',
    optInOnly: true,
    aspectRatio: '1:1',
    refs: ['terrain_grass', 'terrain_lava', 'terrain_dirt'],
    prompt: [
      'A crisp 2x2 grid of 4 seamless top-down painterly dark-fantasy RPG terrain texture tiles separated by clean thin dark grid lines, matching the exact hand-painted brushwork, texture density, and natural desaturated lighting of the reference terrain tiles. Strictly ZERO text, ZERO labels, ZERO numbers, ZERO vignettes, ZERO borders or frames inside any tile edge.',
      'Top-left tile (cursed): seamless blighted cracked ash-slate earth with subtle weathered stone grit and faint misty muted-teal fissures, even edge-to-edge density with NO dark border or vignette.',
      'Top-right tile (rock): seamless dark highland granite cavern-rock slate floor with natural layered mineral facets, even edge-to-edge texture with NO green frame or border.',
      'Bottom-left tile (road_cobble): seamless weathered medieval limestone flagstones and rounded cobbles nestled in compacted warm earthy mortar with faint dry moss flecks, irregular organic pattern (NO rigid brick grid).',
      'Bottom-right tile (road_dirt): seamless warm compacted ochre-umber frontier dirt road texture with subtle fine pebbles and dusty brush variation (NO vertical stripes or mirroring).',
    ].join('\n\n'),
  },
  {
    id: 'v7_objects_slice',
    optInOnly: true,
    aspectRatio: '16:9',
    refs: ['town_castle', 'fountain_of_youth', 'hero_castle'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        '3/4 top-down isometric medieval dark-fantasy adventure map landmark & pickup sprites matching the exact hand-inked painterly illustration style, warm top-left sunlight, and cool slate-violet shadows of the reference town castle, fountain, and hero sprites.',
      cells: [
        'Observation Watchtower: tall medieval carved-stone watchtower with overhanging timber lookout balcony, steep slate spire roof, fluttering blue pennant, and glowing warm iron signal brazier (clearly NOT a red-and-white striped coastal lighthouse)',
        'Enchanted Weapon Artifact: radiant steel-and-gold greatsword plunged upright into a clean carved octagonal stone pedestal with subtle cyan runes and NO green grass skirt underneath',
        'Knight Armor Artifact: gleaming fluted steel-and-gold plate cuirass, pauldrons, and plumed greathelm mounted on an oak stand atop a matching clean carved octagonal stone pedestal with NO grass skirt',
        'Relic Trinket Pickup: ornate jeweled dagger, sapphire medallion, and ruby signet ring resting on a royal purple velvet cushion atop a matching clean carved octagonal stone pedestal with NO grass skirt',
        'Shrine of Level 1 Magic: ancient rune-carved grey-granite standing monolith glowing softly with etched cyan arcane glyphs on a small octagonal stone base',
        'Shrine of Level 2 Magic: carved granite twin-pillar arcane archway pulsing gently with emerald-green floating rune energy on a clean octagonal stone base',
        'Shrine of Level 3 Magic: gilded marble tri-column sanctuary temple housing a hovering faceted sapphire crystal radiating soft blue light on an octagonal stone base',
        'Ruby Crystal Resource Pile: vibrant cluster of sharp translucent crimson-ruby magic crystal spires growing out of dark slate rock (solid faceted bases with NO white cutout holes)',
      ],
      extraRules:
        'Each sprite MUST be completely isolated on a solid flat pure magenta #FF00FF chroma-key background with crisp closed dark-ink outlines, generous margin around every silhouette, and ZERO ground patches, ZERO grass skirts, ZERO drop shadows, and ZERO text.',
    }),
  },

  // ---------------------------------------------------------------------------
  // I. OPT-IN V8 WORLD SCENERY PROP SHEETS (16 additive sprites; use --only=)
  // ---------------------------------------------------------------------------
  {
    id: 'v8_world_scenery_1',
    optInOnly: true,
    aspectRatio: '16:9',
    refs: ['town_castle', 'fountain_of_youth', 'hero_castle'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        '3/4 top-down isometric medieval dark-fantasy adventure map scenery & bridge sprites matching the exact hand-inked painterly illustration style, warm top-left sunlight, and cool slate-violet shadows of the reference town castle, fountain, and hero sprites.',
      cells: [
        'Ancient Ruined Archway: moss-draped crumbling medieval limestone archway and broken fluted stone pillar with small ivy vines, weathered stonework',
        'Rune Standing Stones: trio of weathered grey granite standing stones arranged in a compact cluster etched with faint glowing turquoise Celtic runes',
        'Mossy Highland Boulders: compact cluster of weathered dark-grey granite boulders and jagged rock outcrops dusted with subtle olive moss',
        'Horizontal Stone Bridge (distinct arched bridge structure, NOT rocks): straight horizontal medieval limestone arched river bridge running left-to-right with low stone parapets, cobbled deck, and central rounded arch opening',
        'Vertical Stone Bridge (distinct arched bridge structure, NOT rocks): straight vertical medieval limestone arched river bridge running top-to-bottom seen almost overhead with low stone parapets and cobbled deck',
        'Bioluminescent Cavern Fungi: compact cluster of giant subterranean glowing teal-and-violet capped mushrooms rising from dark slate rock',
        'Crystal Cavern Stalagmites: jagged cluster of subterranean dark limestone stalagmite spires threaded with glowing warm amber crystal veins',
        'Grim Bone Cairn: weathered dark-fantasy stone cairn mound adorned with ancient rusted shields, bent spear shafts, and bleached skulls',
      ],
      extraRules:
        'Each sprite MUST be completely isolated on a solid flat pure magenta #FF00FF chroma-key background with crisp closed dark-ink outlines, generous margin around every silhouette, and ZERO ground patches, ZERO grass skirts, ZERO water puddles, ZERO drop shadows, and ZERO text.',
    }),
  },
  {
    id: 'v8_world_scenery_2',
    optInOnly: true,
    aspectRatio: '16:9',
    refs: ['town_castle', 'fountain_of_youth', 'hero_castle'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        '3/4 top-down isometric medieval dark-fantasy adventure map ground flora, rustic bridges, and wayside marker sprites matching the exact hand-inked painterly illustration style, warm top-left sunlight, and cool slate-violet shadows of the reference town castle, fountain, and hero sprites.',
      cells: [
        'Horizontal Wooden Bridge: rustic straight horizontal medieval timber plank-and-rope river bridge spanning cleanly left-to-right with weathered wooden posts and side rails',
        'Vertical Wooden Bridge: rustic straight vertical medieval timber plank-and-rope river bridge spanning cleanly top-to-bottom with weathered wooden posts and side rails',
        'Meadow Woodland Flora: low lush painterly cluster of woodland ferns, mossy leaves, and golden-white wildflowers with clean dark-ink contour',
        'Swamp Cattail Reeds: compact tangled marsh clump of tall cattail reeds, gnarled mossy cypress roots, and small pale lily pads',
        'Alpine Snow Scrub: compact snow-dusted evergreen juniper scrub bush beside a small frosted pale-blue icicle rock tuft',
        'Volcanic Magma Vent: low cracked blackened obsidian volcanic vent rock glowing softly inside with molten amber-orange fissures',
        'Desert Oasis Scrub: sunlit arid desert palm-fern tuft nestled beside weathered ochre sandstone rocks and a cracked terracotta amphora',
        'Wayside Lantern Marker: small weathered medieval wooden roadside lantern post glowing warmly beside a carved mossy stone milestone marker',
      ],
      extraRules:
        'Each sprite MUST be completely isolated on a solid flat pure magenta #FF00FF chroma-key background with crisp closed dark-ink outlines, generous margin around every silhouette, and ZERO flat square ground patches, ZERO wide grass skirts, ZERO drop shadows, and ZERO text.',
    }),
  },

  // ---------------------------------------------------------------------------
  // J. OPT-IN V9 STORYTELLING SCENERY SHEETS (16 additive sprites; use --only=)
  // ---------------------------------------------------------------------------
  {
    id: 'v9_story_scenery_1',
    optInOnly: true,
    aspectRatio: '16:9',
    refs: ['town_castle', 'fountain_of_youth', 'hero_castle'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        '3/4 top-down isometric medieval dark-fantasy adventure map pure-storytelling landmarks matching the exact hand-inked painterly illustration style, warm top-left sunlight, and cool slate-violet shadows of the reference town castle, fountain, and hero sprites.',
      cells: [
        'Waterfall Cliff: dramatic craggy alpine granite and mossy mountain cliff face with a sparkling turquoise-white waterfall cascading down into frothy mist spray at its base',
        'Glacial Ice Arch: sculpted translucent glacial sapphire-blue natural ice archway flanked by small frost-covered crystal obelisks and snow tufts',
        'Snow-Covered Ruins: frost-encrusted ancient white-marble watchtower ruin and broken arched colonnade draped in sharp icicles and sculpted snowdrifts',
        'Scenic Woodland Pond: enchanting compact woodland fairy spring pond ringed with mossy boulders, green cattail reeds, floating water lilies, and shimmering clear azure water (irregular organic shoreline silhouette, NOT a square tile)',
        'Fallen Mossy Log: massive ancient moss-and-fern-covered fallen giant oak trunk sprouting layered shelf mushrooms and tiny golden wildflowers',
        'Ancient Knight Statue: weathered moss-draped limestone statue of an ancient winged knight resting a greatsword on a carved medieval stone pedestal',
        'Ruined Castle Wall: crumbling ivy-draped medieval stone curtain wall section ending in a broken crenellated round watch-turret corner',
        'Desert Sandstone Mesa: sun-baked sculpted ochre-and-terracotta sandstone desert rock arch framed cleanly by two graceful arid oasis palm trees',
      ],
      extraRules:
        'Each sprite MUST be completely isolated on a solid flat pure magenta #FF00FF chroma-key background with crisp closed dark-ink outlines, generous margin around every silhouette, and ZERO flat square ground patches, ZERO wide grass skirts, ZERO drop shadows, and ZERO text.',
    }),
  },
  {
    id: 'v9_story_scenery_2',
    optInOnly: true,
    aspectRatio: '16:9',
    refs: ['town_castle', 'fountain_of_youth', 'hero_castle'],
    prompt: buildGridPrompt({
      cols: 4,
      rows: 2,
      subjectIntro:
        '3/4 top-down isometric medieval dark-fantasy adventure map passable ground storytelling micro-props matching the exact hand-inked painterly illustration style, warm top-left sunlight, and cool slate-violet shadows of the reference town castle, fountain, and hero sprites.',
      cells: [
        'Wildflower Meadow Bed: vibrant low painterly cluster of purple, golden-yellow, and crimson meadow wildflowers nestled in lush green leaves',
        'Woodland Hedge Shrub: compact lush green woodland fern and wild berry bramble thicket dotted with delicate white blossoms',
        'Alpine Snow Drift: sculpted wind-carved pale-blue-and-white alpine snowdrift ridge with sparkling frost crystals, frosted pebbles, and small snow-dusted pine twigs',
        'Crystal Outcrop: low shimmering cluster of natural frost-cyan and pale-sapphire arcane crystal shards jutting from frosty dark-slate pebbles',
        'Ancient Carved Stones: weathered low cluster of sunken carved limestone flagstones and mossy rune pebbles peeking naturally from earth',
        'Deadwood Tree Stump: gnarled weathered old mossy hollow tree stump with twisting surface roots, tiny orange toadstools, and fallen autumn leaves',
        'Forgotten Battle Relic: half-buried weathered ancient knight shield, cracked steel helm, and tilted tattered crimson-and-gold war pennant',
        'Alpine Pine Saplings: compact cluster of two young snow-flecked evergreen alpine pine saplings nestled beside tiny mossy rocks',
      ],
      extraRules:
        'Each sprite MUST be completely isolated on a solid flat pure magenta #FF00FF chroma-key background with crisp closed dark-ink outlines, generous margin around every silhouette, and ZERO flat square ground plates, ZERO wide dirt mats, ZERO drop shadows, and ZERO text.',
    }),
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
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
      { headers: { 'x-goog-api-key': API_KEY } }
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
    if (r === 'castle_pano' && REF_CASTLE) parts.push(REF_CASTLE);
    if (r === 'necro' && REF_NECRO) parts.push(REF_NECRO);
    if (r === 'arena_grass' && REF_ARENA_GRASS) parts.push(REF_ARENA_GRASS);
    if (r === 'arena_cursed' && REF_ARENA_CURSED) parts.push(REF_ARENA_CURSED);
    if (r === 'town_castle' && REF_TOWN_CASTLE) parts.push(REF_TOWN_CASTLE);
    if (r === 'fountain_of_youth' && REF_FOUNTAIN) parts.push(REF_FOUNTAIN);
    if (r === 'hero_castle' && REF_HERO_CASTLE) parts.push(REF_HERO_CASTLE);
    if (r === 'terrain_grass' && REF_TERRAIN_GRASS) parts.push(REF_TERRAIN_GRASS);
    if (r === 'terrain_lava' && REF_TERRAIN_LAVA) parts.push(REF_TERRAIN_LAVA);
    if (r === 'terrain_dirt' && REF_TERRAIN_DIRT) parts.push(REF_TERRAIN_DIRT);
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
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': API_KEY,
          },
          body: JSON.stringify(body),
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        if (res.status === 400 && useImageConfig && /imageConfig|aspectRatio|Unknown name/i.test(errText)) {
          useImageConfig = false;
          console.warn(`[warn] ${sheet.id}: model rejected imageConfig, retrying without it`);
          continue;
        }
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
  const targets = onlyFilter
    ? SHEETS.filter((s) => onlyFilter.has(s.id))
    : SHEETS.filter((s) => !s.optInOnly);

  if (targets.length === 0) {
    console.error('No matching v6 sheets found for --only filter.');
    process.exit(1);
  }

  console.log(`[chroniclz-v6] Generating ${targets.length} additive atlas sheets (concurrency=${concurrency}) into ${RAW_DIR}`);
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

  console.log(`\n=== V6 GENERATION SUMMARY ===`);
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
