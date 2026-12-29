// =============================================================================
// Runtime Dynamic Custom Faction Registry
// =============================================================================
// 100% Node-safe (no DOM, React, or PixiJS imports).
// Registers/unregisters CustomFactionBundle entities cleanly into canonical
// tables so core engine, map, combat, town, renderer, and UI share one truth.

import {
  CORE_FACTIONS,
  FACTIONS,
  FACTION_META,
  type BuildingDefinition,
  type BuildingId,
  type CustomFactionBundle,
  type CustomFactionId,
  type FactionId,
} from '../core';
import { ARTIFACTS, syncArtifactList } from './artifacts';
import {
  BUILDINGS,
  BUILDINGS_BY_FACTION,
  createCommonBuildingsForFaction,
} from './buildings';
import { CREATURES, syncCreatureList } from './creatures';
import { HEROES, syncHeroList } from './heroes';
import { SPELLS, syncSpellList } from './spells';

const registeredBundles = new Map<CustomFactionId, CustomFactionBundle>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Keep registry resilient against listener errors
    }
  }
}

function removeBundleEntries(bundle: CustomFactionBundle): void {
  const factionMetaMap = FACTION_META as Record<string, unknown>;
  delete factionMetaMap[bundle.id];

  for (const c of bundle.creatures) {
    if (CREATURES[c.id]?.faction === bundle.id) {
      delete CREATURES[c.id];
    }
  }
  for (const h of bundle.heroes) {
    if (HEROES[h.id]?.faction === bundle.id) {
      delete HEROES[h.id];
    }
  }
  for (const s of bundle.spells) {
    if (s.id.startsWith('custom_spell_') && (!SPELLS[s.id]?.factionAffinity || SPELLS[s.id]?.factionAffinity === bundle.id)) {
      delete SPELLS[s.id];
    }
  }
  for (const a of bundle.artifacts) {
    if (a.id.startsWith('custom_')) {
      delete ARTIFACTS[a.id];
    }
  }
  for (const b of bundle.buildings) {
    if (b.id.startsWith('custom_bldg_') && BUILDINGS[b.id]?.faction === bundle.id) {
      delete BUILDINGS[b.id];
    }
  }
  delete BUILDINGS_BY_FACTION[bundle.id];
}

function syncFactionArray(): void {
  const next: FactionId[] = [...CORE_FACTIONS, ...registeredBundles.keys()];
  FACTIONS.splice(0, FACTIONS.length, ...next);
}

function syncAllLists(): void {
  syncFactionArray();
  syncCreatureList();
  syncHeroList();
  syncSpellList();
  syncArtifactList();
}

export function registerCustomFaction(bundle: CustomFactionBundle): void {
  if (!bundle || !bundle.id || !bundle.id.startsWith('custom_')) {
    return;
  }

  // Clean previous snapshot of this ID so renamed/removed creatures or spells don't linger
  const existing = registeredBundles.get(bundle.id);
  if (existing) {
    removeBundleEntries(existing);
  }

  registeredBundles.set(bundle.id, bundle);

  // Register faction metadata
  FACTION_META[bundle.id] = {
    ...bundle.meta,
    id: bundle.id,
    isCustom: true,
    visualTemplate: bundle.visualTemplate,
    audioTheme: bundle.audioTheme,
    townNames: bundle.townNames,
  };

  // Register creatures
  for (const creature of bundle.creatures) {
    CREATURES[creature.id] = { ...creature, faction: bundle.id };
  }

  // Register heroes
  for (const hero of bundle.heroes) {
    HEROES[hero.id] = { ...hero, faction: bundle.id };
  }

  // Register spells
  for (const spell of bundle.spells) {
    SPELLS[spell.id] = {
      ...spell,
      factionAffinity: spell.factionAffinity ?? bundle.id,
    };
  }

  // Register artifacts
  for (const artifact of bundle.artifacts) {
    ARTIFACTS[artifact.id] = { ...artifact };
  }

  // Register buildings (common core + custom dwellings + custom specials)
  const factionTable: Partial<Record<BuildingId, BuildingDefinition>> = {
    ...createCommonBuildingsForFaction(bundle.id, FACTION_META[bundle.id]),
  };
  for (const bldg of bundle.buildings) {
    const normalized: BuildingDefinition = { ...bldg, faction: bundle.id };
    factionTable[normalized.id] = normalized;
    if (normalized.id.startsWith('custom_bldg_')) {
      BUILDINGS[normalized.id] = normalized;
    }
  }
  BUILDINGS_BY_FACTION[bundle.id] = factionTable;

  syncAllLists();
  notifyListeners();
}

export function unregisterCustomFaction(id: CustomFactionId): void {
  const existing = registeredBundles.get(id);
  if (!existing) return;

  removeBundleEntries(existing);
  registeredBundles.delete(id);
  syncAllLists();
  notifyListeners();
}

export function syncCustomFactions(bundles: CustomFactionBundle[]): void {
  const keepIds = new Set(bundles.map((b) => b.id));
  for (const [id, existing] of Array.from(registeredBundles.entries())) {
    if (!keepIds.has(id)) {
      removeBundleEntries(existing);
      registeredBundles.delete(id);
    }
  }
  for (const bundle of bundles) {
    if (!bundle || !bundle.id || !bundle.id.startsWith('custom_')) continue;
    const prev = registeredBundles.get(bundle.id);
    if (prev) removeBundleEntries(prev);
    registeredBundles.set(bundle.id, bundle);

    FACTION_META[bundle.id] = {
      ...bundle.meta,
      id: bundle.id,
      isCustom: true,
      visualTemplate: bundle.visualTemplate,
      audioTheme: bundle.audioTheme,
      townNames: bundle.townNames,
    };

    for (const creature of bundle.creatures) {
      CREATURES[creature.id] = { ...creature, faction: bundle.id };
    }
    for (const hero of bundle.heroes) {
      HEROES[hero.id] = { ...hero, faction: bundle.id };
    }
    for (const spell of bundle.spells) {
      SPELLS[spell.id] = {
        ...spell,
        factionAffinity: spell.factionAffinity ?? bundle.id,
      };
    }
    for (const artifact of bundle.artifacts) {
      ARTIFACTS[artifact.id] = { ...artifact };
    }
    const factionTable: Partial<Record<BuildingId, BuildingDefinition>> = {
      ...createCommonBuildingsForFaction(bundle.id, FACTION_META[bundle.id]),
    };
    for (const bldg of bundle.buildings) {
      const normalized: BuildingDefinition = { ...bldg, faction: bundle.id };
      factionTable[normalized.id] = normalized;
      if (normalized.id.startsWith('custom_bldg_')) {
        BUILDINGS[normalized.id] = normalized;
      }
    }
    BUILDINGS_BY_FACTION[bundle.id] = factionTable;
  }
  syncAllLists();
  notifyListeners();
}

export function getRegisteredCustomFactions(): CustomFactionBundle[] {
  return Array.from(registeredBundles.values());
}

export function getCustomFactionBundle(id: FactionId | string): CustomFactionBundle | undefined {
  if (!id.startsWith('custom_')) return undefined;
  return registeredBundles.get(id as CustomFactionId);
}

export function subscribeCustomFactions(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
