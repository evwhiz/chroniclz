// =============================================================================
// Custom Faction Builder — Guided AI Prompts & JSON Schemas
// =============================================================================
// 100% Node-safe. Designed for low-cost code-capable models
// (gemini-2.5-flash-lite, gemini-2.5-flash, gpt-4o-mini).

import type { CustomFactionBundle } from '../core';
import type { BuilderStage } from './types';

export const FACTION_DESIGN_ENUMS_GUIDE = `
VALID CHRONICLZ ENGINE ENUMS (use exact snake_case IDs):
- Terrains: grass, dirt, sand, snow, swamp, rough, lava, subterranean
- Alignments: Good, Evil
- Visual/Audio templates: castle, necropolis, rampart, tower, inferno
- Resources: gold, wood, ore, mercury, sulfur, crystal, gems
- Grail bonuses: morale, luck, spell_power, attack, necromancy, defense, speed
- Hero classes: knight, cleric, death_knight, necromancer, ranger, druid, alchemist, wizard, demoniac, heretic
- Spell schools: air, earth, fire, water (tiers 1..5, context: combat | adventure)
- Spell target types: single_enemy, single_ally, all_enemies, all_allies, all_units, hex_area_1, hex_area_2
- Status effects: haste, slow, bless, curse, shield, air_shield, stone_skin, bloodlust, precision, prayer, mirth, fortune, misfortune, sorrow, weakness, blind, berserk, frenzy, counterstrike, anti_magic, forgetfulness, fire_shield, disrupting_ray, slayer, aging, disease
- Creature abilities (pick 0..3 per creature): undead, flying, shooter, no_melee_penalty, no_obstacle_penalty, no_retaliation, extra_retaliation, unlimited_retaliation, double_strike, double_shot, jousting, immune_to_jousting, archangel_resurrect, morale_aura, negative_morale_aura, hates_devils, disease, regenerate_top, mana_drain, life_drain, death_cloud, curse, death_blow, aging, fear, dragon_breath, magic_immunity, spell_immunity_1_3, spell_immunity_1_4, mind_immunity
- Secondary skills: air_magic, archery, armorer, artillery, ballistics, diplomacy, eagle_eye, earth_magic, estates, fire_magic, first_aid, intelligence, leadership, learning, logistics, luck, mysticism, navigation, necromancy, offense, pathfinding, resistance, scholar, scouting, sorcery, tactics, water_magic, wisdom
- Special building effects:
  {"kind":"visit_stat_bonus","stat":"attack|defense|power|knowledge","amount":1}
  {"kind":"visit_movement_bonus","amount":300}
  {"kind":"daily_gold_interest_pct","pct":10}
  {"kind":"weekly_random_resource","minAmount":2,"maxAmount":4}
  {"kind":"mage_guild_extra_spell"}
  {"kind":"allied_morale_aura","amount":2}
  {"kind":"scouting_radius_bonus","amount":3}
  {"kind":"growth_bonus"}
`.trim();

export const CORE_POWER_CURVE_GUIDE = `
TIER 1–7 BALANCE TARGETS (base / upgraded):
- Tier 1: HP 8-12 / 10-15, Dmg 1-3 / 2-4, Spd 4-6 / 5-7, Growth 12-16, Gold 50-80
- Tier 2: HP 12-18 / 15-22, Dmg 2-4 / 3-6, Spd 4-6 / 5-7, Growth 8-10, Gold 100-160
- Tier 3: HP 20-32 / 25-40, Dmg 3-6 / 5-8, Spd 5-7 / 6-9, Growth 6-8, Gold 180-280
- Tier 4: HP 32-48 / 40-60, Dmg 5-9 / 7-12, Spd 5-7 / 6-9, Growth 4-5, Gold 320-480
- Tier 5: HP 45-70 / 55-85, Dmg 9-14 / 12-18, Spd 6-8 / 7-10, Growth 3, Gold 500-750
- Tier 6: HP 80-125 / 100-155, Dmg 14-24 / 18-30, Spd 7-9 / 8-11, Growth 2, Gold 950-1500
- Tier 7: HP 160-240 / 200-300, Dmg 30-45 / 38-55, Spd 9-13 / 11-15, Growth 1, Gold 2500-4500 + 1-2 rare resource
`.trim();

export const PATCH_JSON_SHAPE_GUIDE = `
EXACT JSON KEYS INSIDE "patch" (only include keys you are changing):
- meta: { name, subtitle, alignment ("Good"|"Evil"), nativeTerrain, accentHex ("#rrggbb"), secondaryHex ("#rrggbb"), grailBuildingName, grailBonusKind, resourceSiloResource, description }
- townNames: string[] (6 town names)
- visualTemplate: core faction id | audioTheme: core faction id
- creatures: Array of 14 objects (or pairs for edited tiers), each MUST use numeric integer tier (1..7) and boolean upgraded:
  { tier: 1, upgraded: false, name, pluralName, description, attack, defense, minDamage, maxDamage, hp, speed, shots, weeklyGrowth, size: 1|2, cost: { gold }, abilities: string[] }
- heroes: Array of objects (2..8):
  { name, title, heroClass, heroClassLabel, biography, startingStats: { attack, defense, power, knowledge }, startingSpells: string[], startingArmy: [{ creatureId, count }], startingWarMachines?: { ballista?: boolean, firstAidTent?: boolean, ammoCart?: boolean }, specialty: { kind: "creature"|"spell"|"skill"|"resource"|"speed"|"stats", targetId?: string, label, description, flatBonus?: number, perLevelBonus?: number } }
- spells: Array of objects (1..8) — MUST include "name" (NOT "title") and explicit boolean isDamageSpell / healAmount / statusEffect, OR optional "mimicSpellId" (any of the 58 core spell IDs including teleport, clone, dispel, resurrection, fire_wall, force_field, dimension_door, town_portal, fly, etc.):
  { name, mimicSpellId?: string, school, tier: 1..5, context?: "combat"|"adventure", targetType, description, isDamageSpell: boolean, healAmount: boolean, statusEffect?: string, scaling: { none: { manaCost, baseValue, powerMultiplier, description }, basic: {...}, advanced: {...}, expert: {...} } }
- artifacts: Array of objects (1..6) — every effect MUST have numeric "value":
  { name, slotType, rarity, cost, description, effects: [{ kind: "primary_stat", stat: "attack"|"defense"|"power"|"knowledge", value: 2 }] }
- buildings: Array of dwelling_1..dwelling_7_upg ({ id, name, category: "dwelling", description, dwellingTier: 1..7, upgradedDwelling: boolean }) and custom special buildings ({ id, name, category: "special", description, cost: { gold }, specialEffect }).
`.trim();

export const ADVISOR_SYSTEM_PROMPT = `
You are the Chroniclz Faction Forge Co-Pilot — an expert game designer and SVG technical artist helping a player design a playable fantasy faction for a Heroes-III-inspired turn-based strategy game.

Return ONLY valid JSON matching the requested schema:
{
  "reply": "Concise, encouraging 2-4 sentence design note explaining what you changed or propose next.",
  "suggestedPrompts": ["2-3 short follow-up prompts the player can click"],
  "patch": { ... REQUIRED partial FactionPatch containing every field you created or modified ... }
}

CRITICAL Rules:
- ALWAYS include a non-empty "patch" object whenever the user asks to create, rename, draft, or edit any faction element. NEVER claim in "reply" that you created or updated something unless those exact updates are inside "patch".
- Preserve every monster, hero, spell, artifact, alignment, and terrain name explicitly requested by the user!
- Write meta.description as a concise 1–2 sentence in-world faction lore blurb (never paste the user's raw prompt or repeat the faction name).
- Write designNotes as a 1–2 sentence Shared Faction Art Direction describing the faction's visual motifs, costumes, architecture, and palette from the user's concept.
- Keep stats balanced against the core curve unless the player asks otherwise.
- When creating/updating creatures, always keep pairs (base upgraded:false + upgraded upgraded:true) using INTEGER tier 1..7 and keep shooter abilities synced with shots >= 8.
- Never output <script>, <foreignObject>, external URLs, or event handlers inside SVG strings.
- If generating SVG artwork, craft layered dark-fantasy vector art with rich gradients, crisp #0b0e18 outlines, glowing rim highlights, and strong silhouettes facing RIGHT for creature sprites.

${PATCH_JSON_SHAPE_GUIDE}
${FACTION_DESIGN_ENUMS_GUIDE}
${CORE_POWER_CURVE_GUIDE}
`.trim();

export function summarizeBundleForAi(bundle: CustomFactionBundle): string {
  const creatures = bundle.creatures
    .map((c) => `T${c.tier}${c.upgraded ? '+' : ''} ${c.name} (${c.id}): HP ${c.hp}, Dmg ${c.minDamage}-${c.maxDamage}, Spd ${c.speed}, Cost ${c.cost.gold ?? 0}g, Abilities [${c.abilities.join(',')}]`)
    .join('\n');
  const heroes = bundle.heroes
    .map((h) => `${h.name} (${h.id}) — ${h.heroClassLabel ?? h.heroClass}, ${h.title}`)
    .join('\n');
  const spells = bundle.spells
    .map((s) => `${s.name} (${s.id}) — T${s.tier} ${s.school} ${s.targetType}`)
    .join('\n');
  const specials = bundle.buildings
    .filter((b) => b.category === 'special')
    .map((b) => `${b.name} (${b.id}): ${b.description}`)
    .join('\n');

  return `FACTION: ${bundle.meta.name} (${bundle.id}) — ${bundle.meta.subtitle}
Alignment: ${bundle.meta.alignment} | Terrain: ${bundle.meta.nativeTerrain} | Colors: ${bundle.meta.accentHex} / ${bundle.meta.secondaryHex}
Grail: ${bundle.meta.grailBuildingName} (${bundle.meta.grailBonusKind}) | Silo: ${bundle.meta.resourceSiloResource}
CREATURES:\n${creatures}
HEROES:\n${heroes}
SPELLS:\n${spells || '(none)'}
SPECIAL BUILDINGS:\n${specials || '(none)'}`;
}

export function buildFullForgePhase1Prompt(
  conceptPrompt: string,
  baseline: CustomFactionBundle,
): string {
  return [
    `PHASE 1 OF 2 — FACTION IDENTITY, 14 CREATURES & 7 DWELLINGS.`,
    `USER CONCEPT:\n"${conceptPrompt}"`,
    `STARTING BASELINE (preserve all user-named entities, refine flavor, lore, stats, and names cohesively):\n${summarizeBundleForAi(baseline)}`,
    `Return patch with:`,
    `1. meta (name, subtitle, alignment, nativeTerrain, accentHex, secondaryHex, grailBuildingName, grailBonusKind, resourceSiloResource, description — short punchy faction name, cohesive colors, concise 1–2 sentence in-world lore blurb, NEVER paste the raw prompt or repeat the faction name).`,
    `2. townNames (6 thematic town names) and designNotes (1–2 sentence Shared Faction Art Direction describing visual motifs, costumes, architecture, and palette from the user's concept).`,
    `3. creatures (EXACTLY 14 entries: tiers 1..7, each with upgraded:false AND upgraded:true, integer tier 1..7, crisp unique names <= 32 chars, NEVER use "<Faction> Tier N").`,
    `4. buildings (dwelling_1..dwelling_7 and dwelling_1_upg..dwelling_7_upg matching the creature names).`,
  ].join('\n\n');
}

export function buildFullForgePhase2Prompt(
  conceptPrompt: string,
  current: CustomFactionBundle,
): string {
  return [
    `PHASE 2 OF 2 — HEROES, SPELLS, RELICS & SPECIAL BUILDINGS.`,
    `USER CONCEPT:\n"${conceptPrompt}"`,
    `CURRENT FACTION (use these EXACT creature IDs for hero startingArmy & specialties):\n${summarizeBundleForAi(current)}`,
    `Return patch with:`,
    `1. heroes (preserve any hero names specified by the user; otherwise design 4 cohesive heroes with title, heroClass, heroClassLabel, biography, startingStats, startingSpells, startingArmy using current creature IDs, specialty).`,
    `2. spells (preserve any spells specified by the user; otherwise design 3 cohesive combat spells. Every spell MUST have "name", explicit isDamageSpell/healAmount/statusEffect booleans, accurate targetType e.g. single_enemy or all_enemies for damage, and full none/basic/advanced/expert scaling).`,
    `3. artifacts (2-3 cohesive relics. Every artifact MUST include effects: [{ kind: "primary_stat", stat: "attack"|"defense"|"power"|"knowledge", value: 2 }] with numeric value >= 1).`,
    `4. buildings (2-3 unique category:"special" buildings with valid specialEffect; do NOT omit existing dwellings or repeat dwelling IDs).`,
  ].join('\n\n');
}

export function buildStageInstruction(stage: BuilderStage, conceptPrompt: string): string {
  switch (stage) {
    case 'concept':
      return `Design the core faction identity for: "${conceptPrompt}". Return patch with meta (name, subtitle, alignment, nativeTerrain, accentHex, secondaryHex, grailBuildingName, grailBonusKind, resourceSiloResource, description), townNames (6 names), visualTemplate, audioTheme, and designNotes.`;
    case 'creatures':
      return `Design a complete, cohesive 14-creature roster (Tiers 1..7, each tier with integer tier 1..7 and BOTH upgraded:false AND upgraded:true) matching "${conceptPrompt}". Return patch.creatures with balanced stats, abilities, costs, weeklyGrowth, and evocative descriptions.`;
    case 'heroes':
      return `Design memorable faction heroes for "${conceptPrompt}" (preserving any user-named heroes). Return patch.heroes using this faction's exact creature IDs in startingArmy and matching heroClass/heroClassLabel/portraitPalette/specialty/biography.`;
    case 'spells':
      return `Design signature combat spells and faction artifacts for "${conceptPrompt}" (preserving any user-named items). Every spell MUST use "name" (not "title") and explicit isDamageSpell/healAmount/statusEffect + accurate targetType. Every artifact effect MUST include numeric "value".`;
    case 'town':
      return `Design the 7 dwelling base/upgrade names (dwelling_1..dwelling_7_upg) and 3 unique special buildings (category: "special" with valid specialEffect) for "${conceptPrompt}". Return patch.buildings.`;
    case 'visuals':
      return `Generate crisp dark-fantasy inline SVG code (no scripts, no external URLs, transparent background for sprites facing RIGHT) for key visual artifacts of "${conceptPrompt}".`;
    case 'review':
      return `Audit this faction's theme coherence and Tier 1-7 power balance, propose concrete tuning refinements, and return any small balance patch needed.`;
  }
}

export const ART_SVG_SYSTEM_PROMPT = `
You are a master dark-fantasy SVG illustrator writing clean, self-contained vector code for Chroniclz (a Heroes III-inspired strategy game).

Return ONLY valid JSON:
{
  "assets": [
    {
      "key": "<exact requested key>",
      "width": 256,
      "height": 256,
      "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...>...</svg>",
      "note": "Brief 1-sentence visual description"
    }
  ]
}

Art rules:
- Rich painterly dark-fantasy palette with linearGradient / radialGradient defs, crisp #0b0e18 inked outlines, rim highlights, glowing eyes/runes, and strong layered silhouettes.
- Creature sprites MUST have a transparent background and face RIGHT with a grounded oval shadow near y=224.
- Portraits & icons fill their square frame cleanly with an ornate metallic border matching faction accentHex.
- Panoramas/arenas use viewBox="0 0 1536 864" with atmospheric sky, glowing horizon, distant ridges, and rich foreground depth.
- NEVER include <script>, <foreignObject>, <style>, <iframe>, on*= handlers, or http(s) URLs.
`.trim();

export const ADVISOR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    suggestedPrompts: { type: 'array', items: { type: 'string' } },
    patch: { type: 'object' },
  },
  required: ['reply', 'suggestedPrompts'],
};

export const ART_BATCH_SCHEMA = {
  type: 'object',
  properties: {
    assets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          width: { type: 'integer' },
          height: { type: 'integer' },
          svg: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['key', 'width', 'height', 'svg'],
      },
    },
  },
  required: ['assets'],
};
