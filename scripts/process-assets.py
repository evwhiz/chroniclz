#!/usr/bin/env python3
"""
Chroniclz — HD Illustrated Asset Processor & Manifest Generator
=============================================================
Zero-dependency Python 3 + macOS `sips` pipeline that:
1. Auto-detects exact box interiors on white-gutter, black-gutter, dark-slate-
   gutter, and flush edge-to-edge atlas sheets (stripping white/black borders
   and any caption labels below icon boxes cleanly).
2. Runs border-seeded BFS flood-fill + enclosed chroma-hole clearing +
   8-connected component pruning (removing stray divider bars and neighbor-cell
   edge slivers) + 2-ring magenta despill & soft edge feathering on all
   `#FF00FF` chroma-key sprites and 2.5D adventure map landmarks.
3. Auto-generates `src/renderer/assetManifest.ts` from verified PNGs on disk
   (guaranteeing ZERO 404s).

Usage:
  python3 scripts/process-assets.py
  python3 scripts/process-assets.py --only=portraits_castle_2,sprites_creatures_4
  python3 scripts/process-assets.py --cleanup   # deletes public/assets/_raw/ when done
"""

import argparse
import shutil
import struct
import subprocess
import tempfile
import zlib
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "public" / "assets"
RAW_DIR = ASSETS_DIR / "_raw"
MANIFEST_PATH = ROOT / "src" / "renderer" / "assetManifest.ts"

# =============================================================================
# SHEET PROCESSING DEFINITIONS (matches scripts/generate-assets.mjs 1:1)
# =============================================================================
SHEETS = [
    # A. Remaining 24 Creature Portraits (4x2 -> 256x256 opaque PNG)
    {
        "id": "portraits_castle_1",
        "kind": "portrait",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "creatures",
        "ids": [
            "pikeman", "halberdier", "archer", "marksman",
            "griffin", "royal_griffin", "swordsman", "crusader",
        ],
    },
    {
        "id": "portraits_castle_2",
        "kind": "portrait",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "creatures",
        "ids": [
            "monk", "zealot", "cavalier", "champion",
            "angel", "archangel", "green_dragon", "gold_dragon",
        ],
    },
    {
        "id": "portraits_necro_2",
        "kind": "portrait",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "creatures",
        "ids": [
            "lich", "power_lich", "black_knight", "dread_knight",
            "bone_dragon", "ghost_dragon", "red_dragon", "black_dragon",
        ],
    },

    # B. All 32 Full-Body Transparent Monster Sprites (4x2 -> 256x256 RGBA PNG)
    {
        "id": "sprites_creatures_1",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "sprites/creatures",
        "ids": [
            "pikeman", "halberdier", "archer", "marksman",
            "griffin", "royal_griffin", "swordsman", "crusader",
        ],
    },
    {
        "id": "sprites_creatures_2",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "sprites/creatures",
        "ids": [
            "monk", "zealot", "cavalier", "champion",
            "angel", "archangel", "green_dragon", "gold_dragon",
        ],
    },
    {
        "id": "sprites_creatures_3",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "sprites/creatures",
        "ids": [
            "skeleton", "skeleton_warrior", "walking_dead", "zombie",
            "wight", "wraith", "vampire", "vampire_lord",
        ],
    },
    {
        "id": "sprites_creatures_4",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "sprites/creatures",
        "ids": [
            "lich", "power_lich", "black_knight", "dread_knight",
            "bone_dragon", "ghost_dragon", "red_dragon", "black_dragon",
        ],
    },

    # C. 13 Seamless Painted Terrain & Road Textures (1x1 -> 512x512 PNG)
    *[
        {
            "id": f"terrain_{key}",
            "kind": "terrain",
            "size": 512,
            "out_dir": "terrain",
            "out_name": key,
        }
        for key in [
            "grass", "dirt", "cursed", "sand", "snow", "swamp",
            "rough", "lava", "subterranean", "water", "rock",
            "road_dirt", "road_cobble",
        ]
    ],

    # D. 48 Transparent 2.5D Adventure Map Landmarks & Mounted Heroes (6 x 4x2 -> 256x256 RGBA PNG)
    {
        "id": "objects_1",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "objects",
        "ids": [
            "town_castle", "town_necropolis", "mine_wood", "mine_ore",
            "mine_mercury", "mine_sulfur", "mine_crystal", "mine_gems",
        ],
    },
    {
        "id": "objects_2",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "objects",
        "ids": [
            "mine_gold", "dwelling_castle", "dwelling_necropolis", "windmill",
            "water_wheel", "shrine", "witch_hut", "learning_stone",
        ],
    },
    {
        "id": "objects_3",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "objects",
        "ids": [
            "obelisk", "monolith_two_way", "monolith_one_way", "subterranean_gate",
            "shipyard", "dragon_utopia", "creature_bank", "keymaster_tent",
        ],
    },
    {
        "id": "objects_4",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "objects",
        "ids": [
            "border_guard", "garrison", "tavern", "trading_post",
            "treasure_chest", "resource_gold", "resource_wood", "resource_ore",
        ],
    },
    {
        "id": "objects_5",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "objects",
        "ids": [
            "resource_crystal", "artifact_pickup", "tree_pine", "tree_dead",
            "mountain_alpine", "mountain_obsidian", "whirlpool", "boat",
        ],
    },
    {
        "id": "objects_6",
        "kind": "sprite",
        "cols": 4,
        "rows": 2,
        "size": 256,
        "out_dir": "objects",
        "ids": [
            "hero_castle", "hero_necropolis", "hero_boat", "resource_mercury",
            "resource_sulfur", "resource_gems", "resource_pile", "grail_dig",
        ],
    },

    # E. Illustrated UI Icon Atlases (128x128 opaque PNG)
    {
        "id": "icons_resources",
        "kind": "icon",
        "cols": 4,
        "rows": 2,
        "size": 128,
        "out_dir": "icons/resources",
        "ids": [
            "gold", "wood", "ore", "mercury",
            "sulfur", "crystal", "gems", "grail",
        ],
    },
    {
        "id": "icons_buildings_1",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/buildings",
        "ids": [
            "village_hall", "town_hall", "city_hall", "capitol",
            "fort", "citadel", "castle", "tavern",
            "marketplace", "resource_silo", "blacksmith", "shipyard",
            "mage_guild_1", "mage_guild_2", "mage_guild_3", "mage_guild_4",
        ],
    },
    {
        "id": "icons_buildings_2",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/buildings",
        "ids": [
            "mage_guild_5", "grail_building", "lighthouse", "stables",
            "griffin_bastion", "brotherhood_of_the_sword", "cover_of_darkness", "necromancy_amplifier",
            "skeleton_transformer", "unearthed_graves", "castle_dwelling_1", "castle_dwelling_2",
            "castle_dwelling_3", "castle_dwelling_4", "castle_dwelling_5", "castle_dwelling_6",
        ],
    },
    {
        "id": "icons_buildings_3",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/buildings",
        "ids": [
            "castle_dwelling_7", "castle_grail", "necropolis_grail", "necropolis_dwelling_1",
            "necropolis_dwelling_2", "necropolis_dwelling_3", "necropolis_dwelling_4", "necropolis_dwelling_5",
            "necropolis_dwelling_6", "necropolis_dwelling_7", None, None,
            None, None, None, None,
        ],
    },
    {
        "id": "icons_spells_1",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/spells",
        "ids": [
            "haste", "magic_arrow", "view_air", "disguise",
            "disrupting_ray", "fortune", "lightning_bolt", "precision",
            "air_shield", "destroy_undead", "chain_lightning", "counterstrike",
            "dimension_door", "fly", "shield", "slow",
        ],
    },
    {
        "id": "icons_spells_2",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/spells",
        "ids": [
            "stone_skin", "view_earth", "death_ripple", "quicksand",
            "visions", "animate_dead", "anti_magic", "earthquake",
            "force_field", "meteor_shower", "resurrection", "sorrow",
            "town_portal", "implosion", "bloodlust", "curse",
        ],
    },
    {
        "id": "icons_spells_3",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/spells",
        "ids": [
            "blind", "fire_wall", "fireball", "land_mine",
            "misfortune", "armageddon", "berserk", "fire_shield",
            "frenzy", "inferno", "slayer", "bless",
            "cure", "dispel", "summon_boat", "ice_bolt",
        ],
    },
    {
        "id": "icons_spells_4",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/spells",
        "ids": [
            "remove_obstacle", "scuttle_boat", "weakness", "forgetfulness",
            "frost_ring", "mirth", "teleport", "clone",
            "prayer", "water_walk", None, None,
            None, None, None, None,
        ],
    },
    {
        "id": "icons_skills_1",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/skills",
        "ids": [
            "air_magic", "archery", "armorer", "artillery",
            "ballistics", "diplomacy", "eagle_eye", "earth_magic",
            "estates", "fire_magic", "first_aid", "intelligence",
            "leadership", "learning", "logistics", "luck",
        ],
    },
    {
        "id": "icons_skills_2",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/skills",
        "ids": [
            "mysticism", "navigation", "necromancy", "offense",
            "pathfinding", "resistance", "scholar", "scouting",
            "sorcery", "tactics", "water_magic", "wisdom",
            None, None, None, None,
        ],
    },
    {
        "id": "icons_artifacts_1",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/artifacts",
        "ids": [
            "helm_of_the_alabaster_unicorn", "skull_helmet", "helm_of_chaos", "crown_of_dragontooth",
            "spellbinders_hat", "cape_of_conjuring", "vampires_cowl", "surcoat_of_counterpoise",
            "cape_of_velocity", "angel_wings", "amulet_of_the_undertaker", "necklace_of_swiftness",
            "garniture_of_interference", "statesmans_medal", "celestial_necklace_of_bliss", "centaurs_axe",
        ],
    },
    {
        "id": "icons_artifacts_2",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/artifacts",
        "ids": [
            "blackshard_of_the_dead_knight", "ogres_club_of_havoc", "sword_of_hellfire", "titans_gladius",
            "shield_of_the_dwarven_lords", "shield_of_the_yawning_dead", "targ_of_the_rampaging_ogre", "sentinels_shield",
            "breastplate_of_petrified_wood", "rib_cage", "armor_of_wonder", "titans_cuirass",
            "ring_of_vitality", "equestrians_gloves", "ring_of_the_wayfarer", "still_eye_of_the_dragon",
        ],
    },
    {
        "id": "icons_artifacts_3",
        "kind": "icon",
        "cols": 4,
        "rows": 4,
        "size": 128,
        "out_dir": "icons/artifacts",
        "ids": [
            "ring_of_infinite_gems", "boots_of_speed", "dead_mans_boots", "boots_of_polarity",
            "sandals_of_the_saint", "clover_of_fortune", "glyph_of_gallantry", "charm_of_mana",
            "bow_of_elven_cherrywood", "golden_bow", "endless_purse_of_gold", "endless_bag_of_gold",
            "endless_sack_of_gold", "spirit_of_oppression", "shackles_of_war", None,
        ],
    },
    {
        "id": "icons_artifacts_4",
        "kind": "icon",
        "cols": 2,
        "rows": 2,
        "size": 128,
        "out_dir": "icons/artifacts",
        "ids": [
            "tome_of_air_magic", "tome_of_earth_magic",
            "tome_of_fire_magic", "tome_of_water_magic",
        ],
    },
]


# =============================================================================
# PURE-PYTHON BMP READER & RGBA PNG WRITER + SIPS RESAMPLING
# =============================================================================
def run_sips(args):
    res = subprocess.run(
        ["/usr/bin/sips", *args],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )
    if res.returncode != 0:
        raise RuntimeError(f"sips failed ({' '.join(args)}): {res.stderr.strip()}")


def decode_to_rgb(src_path: Path, tmp_dir: Path):
    """Decodes any PNG/JPG to (width, height, bytearray RGB) via macOS sips BMP."""
    bmp_path = tmp_dir / f"{src_path.stem}.bmp"
    run_sips(["-s", "format", "bmp", str(src_path), "--out", str(bmp_path)])
    data = bmp_path.read_bytes()
    bmp_path.unlink(missing_ok=True)

    offset = struct.unpack_from("<I", data, 10)[0]
    w, h = struct.unpack_from("<ii", data, 18)
    bpp = struct.unpack_from("<H", data, 28)[0]
    top_down = h < 0
    h = abs(h)
    step = bpp // 8
    stride = (w * step + 3) & ~3

    rgb = bytearray(w * h * 3)
    for y in range(h):
        ry = y if top_down else (h - 1 - y)
        row_off = offset + ry * stride
        dst_off = y * w * 3
        for x in range(w):
            i = row_off + x * step
            j = dst_off + x * 3
            rgb[j] = data[i + 2]      # R
            rgb[j + 1] = data[i + 1]  # G
            rgb[j + 2] = data[i]      # B
    return w, h, rgb


def write_rgba_png(path: Path, w: int, h: int, rgba: bytearray):
    """Writes a valid 32-bit RGBA PNG using built-in zlib."""
    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    raw_rows = bytearray()
    row_bytes = w * 4
    for y in range(h):
        raw_rows.append(0)  # filter type 0 (None)
        start = y * row_bytes
        raw_rows.extend(rgba[start : start + row_bytes])

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)  # 8-bit RGBA
    idat = zlib.compress(bytes(raw_rows), level=6)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def decode_rgba_png(path: Path):
    """Decodes an 8-bit RGBA/RGB PNG written by sips (handles PNG filters 0-4)."""
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"Not a PNG: {path}"
    pos = 8
    w = h = color_type = 0
    idat_parts = []
    while pos < len(data):
        length = struct.unpack_from(">I", data, pos)[0]
        tag = data[pos + 4 : pos + 8]
        payload = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if tag == b"IHDR":
            w, h, bit_depth, color_type = struct.unpack_from(">IIBB", payload, 0)
            assert bit_depth == 8 and color_type in (2, 6), f"Unsupported PNG mode {bit_depth}/{color_type}"
        elif tag == b"IDAT":
            idat_parts.append(payload)
        elif tag == b"IEND":
            break

    raw = zlib.decompress(b"".join(idat_parts))
    bpp = 4 if color_type == 6 else 3
    stride = w * bpp
    recon = bytearray(h * stride)

    def paeth(a, b, c):
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        return b if pb <= pc else c

    src_i = 0
    for y in range(h):
        ftype = raw[src_i]
        src_i += 1
        row_start = y * stride
        prev_start = (y - 1) * stride
        for x in range(stride):
            val = raw[src_i]
            src_i += 1
            a = recon[row_start + x - bpp] if x >= bpp else 0
            b = recon[prev_start + x] if y > 0 else 0
            c = recon[prev_start + x - bpp] if (y > 0 and x >= bpp) else 0
            if ftype == 0:
                out = val
            elif ftype == 1:
                out = (val + a) & 0xFF
            elif ftype == 2:
                out = (val + b) & 0xFF
            elif ftype == 3:
                out = (val + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                out = (val + paeth(a, b, c)) & 0xFF
            else:
                out = val
            recon[row_start + x] = out

    if bpp == 4:
        return w, h, recon
    rgba = bytearray(w * h * 4)
    for idx in range(w * h):
        rgba[idx * 4] = recon[idx * 3]
        rgba[idx * 4 + 1] = recon[idx * 3 + 1]
        rgba[idx * 4 + 2] = recon[idx * 3 + 2]
        rgba[idx * 4 + 3] = 255
    return w, h, rgba


# =============================================================================
# EXACT GRID & BOX BOUNDARY DETECTION (OPAQUE & CHROMA SHEETS)
# =============================================================================
def find_runs(mask: list[bool], min_len: int):
    runs = []
    start = None
    for i, v in enumerate(mask):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                runs.append((start, i))
            start = None
    if start is not None and len(mask) - start >= min_len:
        runs.append((start, len(mask)))
    return runs


def merge_nearby_runs(runs, max_gap: int):
    if not runs:
        return []
    merged = [runs[0]]
    for a, b in runs[1:]:
        pa, pb = merged[-1]
        if a - pb <= max_gap:
            merged[-1] = (pa, b)
        else:
            merged.append((a, b))
    return merged


def detect_opaque_cells(w: int, h: int, rgb: bytearray, cols: int, rows: int):
    """
    Detects pixel-perfect interior bounds for every cell on an opaque portrait/icon sheet:
      1. White-gutter sheets (e.g. icons_buildings_1 with captions, icons_resources, portraits_castle_2)
      2. Pure-black outer-margin sheets (e.g. icons_skills_1)
      3. Dark-slate gutter sheets with crisp black box outlines (e.g. icons_spells_1)
      4. Flush edge-to-edge sheets (e.g. portraits_castle_1, portraits_necro_2)
    """
    # Sample 4 corners (5x5 average at each corner)
    corner_lumas = []
    for cx, cy in ((3, 3), (w - 4, 3), (3, h - 4), (w - 4, h - 4)):
        i = (cy * w + cx) * 3
        corner_lumas.append((rgb[i] + rgb[i + 1] + rgb[i + 2]) / 3.0)
    corner_luma = sorted(corner_lumas)[2]

    # --- CASE 1: White / Light Gutter Sheet ---
    if corner_luma > 200:
        # Rows inside actual dark boxes have >= 45% non-white pixels (caption text rows have < 25%)
        row_nonwhite = []
        for y in range(h):
            cnt = 0
            row_off = y * w * 3
            for x in range(0, w, 2):
                i = row_off + x * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] < 615:  # luma < 205
                    cnt += 1
            row_nonwhite.append(cnt / (w / 2.0) > 0.45)

        min_box_h = max(24, int(h / rows * 0.35))
        y_bands = merge_nearby_runs(find_runs(row_nonwhite, min_box_h), max_gap=4)
        if len(y_bands) > rows:
            y_bands = sorted(sorted(y_bands, key=lambda t: t[1] - t[0], reverse=True)[:rows])

        if len(y_bands) == rows:
            # Measure column occupancy strictly within detected box rows (ignores captions completely)
            col_nonwhite = []
            sample_ys = []
            for y0, y1 in y_bands:
                sample_ys.extend(range(y0 + 4, max(y0 + 5, y1 - 4), 2))
            total_sy = max(1, len(sample_ys))
            for x in range(w):
                cnt = 0
                for y in sample_ys:
                    i = (y * w + x) * 3
                    if rgb[i] + rgb[i + 1] + rgb[i + 2] < 615:
                        cnt += 1
                col_nonwhite.append(cnt / total_sy > 0.45)

            min_box_w = max(24, int(w / cols * 0.35))
            x_bands = merge_nearby_runs(find_runs(col_nonwhite, min_box_w), max_gap=4)
            if len(x_bands) > cols:
                x_bands = sorted(sorted(x_bands, key=lambda t: t[1] - t[0], reverse=True)[:cols])

            if len(x_bands) == cols:
                inset = 5
                return [
                    (x0 + inset, y0 + inset, x1 - inset, y1 - inset)
                    for (y0, y1) in y_bands
                    for (x0, x1) in x_bands
                ]

    # --- CASE 2: Pure-Black Outer Margin Sheet (e.g. icons_skills_1) ---
    gx0, gy0, gx1, gy1 = 0, 0, w, h
    if corner_luma < 10:
        col_bright = []
        for x in range(w):
            cnt = 0
            for y in range(0, h, 2):
                i = (y * w + x) * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] > 36:  # luma > 12
                    cnt += 1
            col_bright.append(cnt / (h / 2.0) > 0.12)
        row_bright = []
        for y in range(h):
            cnt = 0
            row_off = y * w * 3
            for x in range(0, w, 2):
                i = row_off + x * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] > 36:
                    cnt += 1
            row_bright.append(cnt / (w / 2.0) > 0.12)
        xs = [i for i, v in enumerate(col_bright) if v]
        ys = [i for i, v in enumerate(row_bright) if v]
        if xs and ys and (xs[-1] - xs[0]) > w * 0.5 and (ys[-1] - ys[0]) > h * 0.5:
            gx0, gx1 = xs[0], xs[-1] + 1
            gy0, gy1 = ys[0], ys[-1] + 1

    # --- CASE 3: Dark-Slate Gutter Sheet with Crisp Black Box Outlines (e.g. icons_spells_1) ---
    if 10 <= corner_luma <= 200:
        dark_col = []
        for x in range(w):
            cnt = 0
            for y in range(0, h, 2):
                i = (y * w + x) * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] < 45:  # luma < 15
                    cnt += 1
            dark_col.append(cnt / (h / 2.0) > 0.42)

        dark_row = []
        for y in range(h):
            cnt = 0
            row_off = y * w * 3
            for x in range(0, w, 2):
                i = row_off + x * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] < 45:
                    cnt += 1
            dark_row.append(cnt / (w / 2.0) > 0.42)

        v_lines = merge_nearby_runs(find_runs(dark_col, 1), max_gap=4)
        h_lines = merge_nearby_runs(find_runs(dark_row, 1), max_gap=4)

        def lines_to_boxes(lines, total_dim, count):
            if len(lines) == 2 * count:
                return [(lines[2 * i][1], lines[2 * i + 1][0]) for i in range(count)]
            # Otherwise take gaps between consecutive border lines matching expected box size
            if len(lines) >= count + 1:
                gaps = [(lines[i][1], lines[i + 1][0]) for i in range(len(lines) - 1)]
                min_span = int(total_dim / count * 0.55)
                valid = [g for g in gaps if (g[1] - g[0]) >= min_span]
                if len(valid) == count:
                    return valid
            return None

        xb = lines_to_boxes(v_lines, w, cols)
        yb = lines_to_boxes(h_lines, h, rows)
        if xb and yb:
            inset = 4
            return [
                (x0 + inset, y0 + inset, x1 - inset, y1 - inset)
                for (y0, y1) in yb
                for (x0, x1) in xb
            ]

    # --- CASE 4: Flush Edge-to-Edge Sheet (or Black-Margin Trimmed Grid) ---
    gw = gx1 - gx0
    gh = gy1 - gy0
    x_splits = [gx0]
    for c in range(1, cols):
        ideal = gx0 + round(c * gw / cols)
        best_x = ideal
        best_luma = 999.0
        for x in range(max(gx0 + 2, ideal - 18), min(gx1 - 2, ideal + 19)):
            s = 0
            cnt = 0
            for y in range(gy0 + 10, gy1 - 10, 4):
                i = (y * w + x) * 3
                s += rgb[i] + rgb[i + 1] + rgb[i + 2]
                cnt += 1
            avg = s / (max(1, cnt) * 3.0)
            if avg < best_luma:
                best_luma = avg
                best_x = x
        x_splits.append(best_x if best_luma < 32 else ideal)
    x_splits.append(gx1)

    y_splits = [gy0]
    for r in range(1, rows):
        ideal = gy0 + round(r * gh / rows)
        best_y = ideal
        best_luma = 999.0
        for y in range(max(gy0 + 2, ideal - 18), min(gy1 - 2, ideal + 19)):
            s = 0
            cnt = 0
            for x in range(gx0 + 10, gx1 - 10, 4):
                i = (y * w + x) * 3
                s += rgb[i] + rgb[i + 1] + rgb[i + 2]
                cnt += 1
            avg = s / (max(1, cnt) * 3.0)
            if avg < best_luma:
                best_luma = avg
                best_y = y
        y_splits.append(best_y if best_luma < 32 else ideal)
    y_splits.append(gy1)

    pad = 5
    return [
        (
            x_splits[c] + (pad if c > 0 else 3),
            y_splits[r] + (pad if r > 0 else 3),
            x_splits[c + 1] - (pad if c < cols - 1 else 3),
            y_splits[r + 1] - (pad if r < rows - 1 else 3),
        )
        for r in range(rows)
        for c in range(cols)
    ]


def detect_chroma_cells(w: int, h: int, rgb: bytearray, cols: int, rows: int):
    """Detects clean cell interiors for chroma-key sprite sheets, searching wide for any divider lines."""
    search_x = max(16, int(w / cols * 0.12))
    search_y = max(16, int(h / rows * 0.12))

    x_splits = [0]
    for c in range(1, cols):
        ideal = round(c * w / cols)
        best_x = ideal
        best_luma = 999.0
        for x in range(max(4, ideal - search_x), min(w - 4, ideal + search_x + 1)):
            s = 0
            cnt = 0
            for y in range(12, h - 12, 4):
                i = (y * w + x) * 3
                s += rgb[i] + rgb[i + 1] + rgb[i + 2]
                cnt += 1
            avg = s / (max(1, cnt) * 3.0)
            if avg < best_luma:
                best_luma = avg
                best_x = x
        x_splits.append(best_x if best_luma < 40 else ideal)
    x_splits.append(w)

    y_splits = [0]
    for r in range(1, rows):
        ideal = round(r * h / rows)
        best_y = ideal
        best_luma = 999.0
        for y in range(max(4, ideal - search_y), min(h - 4, ideal + search_y + 1)):
            s = 0
            cnt = 0
            for x in range(12, w - 12, 4):
                i = (y * w + x) * 3
                s += rgb[i] + rgb[i + 1] + rgb[i + 2]
                cnt += 1
            avg = s / (max(1, cnt) * 3.0)
            if avg < best_luma:
                best_luma = avg
                best_y = y
        y_splits.append(best_y if best_luma < 40 else ideal)
    y_splits.append(h)

    pad_x = max(8, int((w / cols) * 0.032))
    pad_y = max(8, int((h / rows) * 0.032))
    return [
        (
            x_splits[c] + (pad_x if c > 0 else 4),
            y_splits[r] + (pad_y if r > 0 else 4),
            x_splits[c + 1] - (pad_x if c < cols - 1 else 4),
            y_splits[r + 1] - (pad_y if r < rows - 1 else 4),
        )
        for r in range(rows)
        for c in range(cols)
    ]


def extract_sub_rgb(w: int, rgb: bytearray, x0: int, y0: int, x1: int, y1: int):
    cw = max(1, x1 - x0)
    ch = max(1, y1 - y0)
    out = bytearray(cw * ch * 3)
    for y in range(ch):
        src_off = ((y0 + y) * w + x0) * 3
        dst_off = y * cw * 3
        out[dst_off : dst_off + cw * 3] = rgb[src_off : src_off + cw * 3]
    return cw, ch, out


def peel_opaque_cell_borders(cw: int, ch: int, rgb: bytearray):
    """Peels any stray uniform white or pure-black frame lines from the outer edges of a sliced opaque cell."""
    x0, y0, x1, y1 = 0, 0, cw, ch
    max_peel_x = max(4, cw // 8)
    max_peel_y = max(4, ch // 8)

    def row_is_frame(y: int) -> bool:
        white_cnt = 0
        black_cnt = 0
        n = max(1, x1 - x0)
        for x in range(x0, x1):
            i = (y * cw + x) * 3
            s = rgb[i] + rgb[i + 1] + rgb[i + 2]
            if s > 645:  # luma > 215
                white_cnt += 1
            elif s < 36:  # luma < 12
                black_cnt += 1
        return (white_cnt / n > 0.78) or (black_cnt / n > 0.85)

    def col_is_frame(x: int) -> bool:
        white_cnt = 0
        black_cnt = 0
        n = max(1, y1 - y0)
        for y in range(y0, y1):
            i = (y * cw + x) * 3
            s = rgb[i] + rgb[i + 1] + rgb[i + 2]
            if s > 645:
                white_cnt += 1
            elif s < 36:
                black_cnt += 1
        return (white_cnt / n > 0.78) or (black_cnt / n > 0.85)

    while y0 < max_peel_y and y1 - y0 > 32 and row_is_frame(y0):
        y0 += 1
    while (ch - y1) < max_peel_y and y1 - y0 > 32 and row_is_frame(y1 - 1):
        y1 -= 1
    while x0 < max_peel_x and x1 - x0 > 32 and col_is_frame(x0):
        x0 += 1
    while (cw - x1) < max_peel_x and x1 - x0 > 32 and col_is_frame(x1 - 1):
        x1 -= 1

    if x0 == 0 and y0 == 0 and x1 == cw and y1 == ch:
        return cw, ch, rgb
    return extract_sub_rgb(cw, rgb, x0, y0, x1, y1)


# =============================================================================
# CHROMA-KEY ALPHA CUTOUT (BFS + HOLE CLEARING + COMPONENT PRUNING + DESPILL)
# =============================================================================
def detect_cell_bg_color(cw: int, ch: int, rgb: bytearray):
    """Samples perimeter pixels to find the dominant chroma background RGB."""
    samples = []
    for x in range(0, cw, 2):
        for y in (1, 2, ch - 3, ch - 2):
            i = (y * cw + x) * 3
            r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
            if r + g + b > 60:
                samples.append((r, g, b))
    for y in range(0, ch, 2):
        for x in (1, 2, cw - 3, cw - 2):
            i = (y * cw + x) * 3
            r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
            if r + g + b > 60:
                samples.append((r, g, b))

    mag = [s for s in samples if min(s[0], s[2]) - s[1] > 40]
    pool = mag if len(mag) >= 20 else (samples if samples else [(255, 0, 255)])
    rs = sorted(p[0] for p in pool)
    gs = sorted(p[1] for p in pool)
    bs = sorted(p[2] for p in pool)
    mid = len(pool) // 2
    return rs[mid], gs[mid], bs[mid], len(mag) >= 20


def prune_stray_components(cw: int, ch: int, bg_mask: bytearray):
    """
    8-connected component analysis on opaque pixels:
    removes stray thin divider bars (width <= 7 or height <= 7), tiny dust specks,
    and small neighbor-cell slivers touching the outer border of the cell.
    """
    n = cw * ch
    visited = bytearray(n)
    components = []  # list of (pixels, min_x, max_x, min_y, max_y, touches_edge)

    for start in range(n):
        if bg_mask[start] or visited[start]:
            continue
        q = deque([start])
        visited[start] = 1
        pixels = []
        min_x = max_x = start % cw
        min_y = max_y = start // cw
        touches_edge = False

        while q:
            idx = q.popleft()
            pixels.append(idx)
            y, x = divmod(idx, cw)
            if x < min_x:
                min_x = x
            if x > max_x:
                max_x = x
            if y < min_y:
                min_y = y
            if y > max_y:
                max_y = y
            if x <= 1 or x >= cw - 2 or y <= 1 or y >= ch - 2:
                touches_edge = True

            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= ch:
                    continue
                nrow = ny * cw
                for dx in (-1, 0, 1):
                    if dx == 0 and dy == 0:
                        continue
                    nx = x + dx
                    if 0 <= nx < cw:
                        ni = nrow + nx
                        if not bg_mask[ni] and not visited[ni]:
                            visited[ni] = 1
                            q.append(ni)

        components.append((pixels, min_x, max_x, min_y, max_y, touches_edge))

    if len(components) <= 1:
        return

    main_area = max(len(c[0]) for c in components)
    for pixels, min_x, max_x, min_y, max_y, touches_edge in components:
        area = len(pixels)
        if area == main_area:
            continue
        comp_w = max_x - min_x + 1
        comp_h = max_y - min_y + 1
        is_thin_bar = comp_w <= 7 or comp_h <= 7
        is_tiny = area < max(35, int(main_area * 0.008))
        is_edge_sliver = touches_edge and area < int(main_area * 0.18)
        if is_thin_bar or is_tiny or is_edge_sliver:
            for idx in pixels:
                bg_mask[idx] = 1


def chroma_cutout_and_fit(cw: int, ch: int, rgb: bytearray, target_size: int, tmp_dir: Path, out_path: Path):
    """
    1. Border-seeded flood-fill removing chroma background + stray dark cell edges.
    2. Interior magenta pocket clearing (between pine trunks, horse reins, dragon ribs, angel halos).
    3. 8-connected component pruning (strips stray vertical/horizontal divider bars & neighbor slivers).
    4. 2-ring soft edge feathering + aggressive magenta despill.
    5. Tight bounding box crop -> Lanczos resize -> bottom-centered on 256x256 RGBA PNG.
    """
    bg_r, bg_g, bg_b, is_magenta_bg = detect_cell_bg_color(cw, ch, rgb)
    n = cw * ch
    bg_mask = bytearray(n)  # 1 = transparent background

    def is_bg_pixel(r: int, g: int, b: int) -> bool:
        dr = r - bg_r
        dg = g - bg_g
        db = b - bg_b
        dist2 = dr * dr + dg * dg + db * db
        if is_magenta_bg:
            mag_ex = (r if r < b else b) - g
            if dist2 < 95 * 95:
                return True
            if mag_ex > 50 and abs(r - b) < 88 and g < 155:
                return True
            return False
        return dist2 < 48 * 48

    def is_border_divider(r: int, g: int, b: int) -> bool:
        return r < 30 and g < 30 and b < 30

    q = deque()
    for x in range(cw):
        for y in (0, 1, ch - 2, ch - 1):
            idx = y * cw + x
            if bg_mask[idx]:
                continue
            i = idx * 3
            r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
            if is_bg_pixel(r, g, b) or (y in (0, ch - 1) and is_border_divider(r, g, b)):
                bg_mask[idx] = 1
                q.append(idx)
    for y in range(ch):
        for x in (0, 1, cw - 2, cw - 1):
            idx = y * cw + x
            if bg_mask[idx]:
                continue
            i = idx * 3
            r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
            if is_bg_pixel(r, g, b) or (x in (0, cw - 1) and is_border_divider(r, g, b)):
                bg_mask[idx] = 1
                q.append(idx)

    # 4-connected BFS flood fill from borders
    while q:
        idx = q.popleft()
        y, x = divmod(idx, cw)
        if x > 0:
            ni = idx - 1
            if not bg_mask[ni]:
                p = ni * 3
                if is_bg_pixel(rgb[p], rgb[p + 1], rgb[p + 2]):
                    bg_mask[ni] = 1
                    q.append(ni)
        if x + 1 < cw:
            ni = idx + 1
            if not bg_mask[ni]:
                p = ni * 3
                if is_bg_pixel(rgb[p], rgb[p + 1], rgb[p + 2]):
                    bg_mask[ni] = 1
                    q.append(ni)
        if y > 0:
            ni = idx - cw
            if not bg_mask[ni]:
                p = ni * 3
                if is_bg_pixel(rgb[p], rgb[p + 1], rgb[p + 2]):
                    bg_mask[ni] = 1
                    q.append(ni)
        if y + 1 < ch:
            ni = idx + cw
            if not bg_mask[ni]:
                p = ni * 3
                if is_bg_pixel(rgb[p], rgb[p + 1], rgb[p + 2]):
                    bg_mask[ni] = 1
                    q.append(ni)

    # Clear enclosed neon-magenta holes (rib gaps, halos, under reins, between pine trunks)
    if is_magenta_bg:
        for idx in range(n):
            if bg_mask[idx]:
                continue
            p = idx * 3
            r, g, b = rgb[p], rgb[p + 1], rgb[p + 2]
            mag_ex = (r if r < b else b) - g
            if mag_ex > 66 and r > 130 and b > 105 and g < 118 and abs(r - b) < 95:
                bg_mask[idx] = 1
                q.append(idx)
        while q:
            idx = q.popleft()
            y, x = divmod(idx, cw)
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < cw and 0 <= ny < ch:
                    ni = ny * cw + nx
                    if not bg_mask[ni]:
                        p = ni * 3
                        r, g, b = rgb[p], rgb[p + 1], rgb[p + 2]
                        if (r if r < b else b) - g > 44 and g < 135 and abs(r - b) < 95:
                            bg_mask[ni] = 1
                            q.append(ni)

    # Prune stray divider bars & neighbor-cell edge slivers before edge feathering & bbox crop
    prune_stray_components(cw, ch, bg_mask)

    # Compute 2-pixel edge ring distance from transparent background
    edge_dist = bytearray(n)
    for y in range(ch):
        row = y * cw
        for x in range(cw):
            idx = row + x
            if bg_mask[idx]:
                continue
            found = False
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= ch:
                    continue
                nrow = ny * cw
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if 0 <= nx < cw and bg_mask[nrow + nx]:
                        found = True
                        break
                if found:
                    break
            if found:
                edge_dist[idx] = 1

    for y in range(ch):
        row = y * cw
        for x in range(cw):
            idx = row + x
            if bg_mask[idx] or edge_dist[idx] == 1:
                continue
            found = False
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= ch:
                    continue
                nrow = ny * cw
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if 0 <= nx < cw and edge_dist[nrow + nx] == 1:
                        found = True
                        break
                if found:
                    break
            if found:
                edge_dist[idx] = 2

    # Build full-res RGBA with soft edge feathering & magenta despill
    rgba = bytearray(n * 4)
    min_x, min_y = cw, ch
    max_x, max_y = -1, -1

    for y in range(ch):
        row = y * cw
        for x in range(cw):
            idx = row + x
            if bg_mask[idx]:
                continue
            p = idx * 3
            r, g, b = rgb[p], rgb[p + 1], rgb[p + 2]
            a = 255
            ed = edge_dist[idx]

            if is_magenta_bg:
                mag_ex = (r if r < b else b) - g
                if ed == 1:
                    if mag_ex > 12:
                        a = max(0, min(255, int(255 * (1.0 - (mag_ex - 8) / 68.0))))
                        cap = min(255, g + 8)
                        r = min(r, cap)
                        b = min(b, cap)
                    else:
                        a = 232
                elif ed == 2 and mag_ex > 20:
                    excess = mag_ex - 14
                    r = max(0, r - int(excess * 0.85))
                    b = max(0, b - int(excess * 0.85))
            elif ed == 1:
                a = 228

            if a > 16:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y

            q4 = idx * 4
            rgba[q4] = r
            rgba[q4 + 1] = g
            rgba[q4 + 2] = b
            rgba[q4 + 3] = a

    if max_x <= min_x or max_y <= min_y:
        min_x, min_y, max_x, max_y = 0, 0, cw - 1, ch - 1

    bw = max_x - min_x + 1
    bh = max_y - min_y + 1
    crop_rgba = bytearray(bw * bh * 4)
    for y in range(bh):
        s_off = ((min_y + y) * cw + min_x) * 4
        d_off = y * bw * 4
        crop_rgba[d_off : d_off + bw * 4] = rgba[s_off : s_off + bw * 4]

    max_inner = int(target_size * 0.90)
    scale = min(max_inner / bw, max_inner / bh)
    rw = max(1, round(bw * scale))
    rh = max(1, round(bh * scale))

    tmp_crop = tmp_dir / "crop_rgba.png"
    tmp_resized = tmp_dir / "resized_rgba.png"
    write_rgba_png(tmp_crop, bw, bh, crop_rgba)
    run_sips(["-z", str(rh), str(rw), str(tmp_crop), "--out", str(tmp_resized)])
    sw, sh, s_rgba = decode_rgba_png(tmp_resized)
    tmp_crop.unlink(missing_ok=True)
    tmp_resized.unlink(missing_ok=True)

    canvas = bytearray(target_size * target_size * 4)
    ox = (target_size - sw) // 2
    oy = max(0, target_size - sh - int(target_size * 0.04))
    for y in range(sh):
        dy = oy + y
        if dy >= target_size:
            break
        s_off = y * sw * 4
        d_off = (dy * target_size + ox) * 4
        copy_w = min(sw, target_size - ox) * 4
        canvas[d_off : d_off + copy_w] = s_rgba[s_off : s_off + copy_w]

    write_rgba_png(out_path, target_size, target_size, canvas)


def opaque_crop_and_resize(cw: int, ch: int, rgb: bytearray, target_size: int, kind: str, tmp_dir: Path, out_path: Path):
    """Peels any stray outer white/black frame, square-crops, and Lanczos-resizes to target_size PNG."""
    cw, ch, rgb = peel_opaque_cell_borders(cw, ch, rgb)
    side = min(cw, ch)
    ox = (cw - side) // 2
    oy = int((ch - side) * (0.22 if kind == "portrait" else 0.5))

    rgba = bytearray(side * side * 4)
    for y in range(side):
        s_row = (oy + y) * cw + ox
        d_row = y * side
        for x in range(side):
            sp = (s_row + x) * 3
            dp = (d_row + x) * 4
            rgba[dp] = rgb[sp]
            rgba[dp + 1] = rgb[sp + 1]
            rgba[dp + 2] = rgb[sp + 2]
            rgba[dp + 3] = 255

    tmp_in = tmp_dir / "opaque_cell.png"
    write_rgba_png(tmp_in, side, side, rgba)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    run_sips(["-s", "format", "png", "-z", str(target_size), str(target_size), str(tmp_in), "--out", str(out_path)])
    tmp_in.unlink(missing_ok=True)


def find_raw_file(sheet_id: str):
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = RAW_DIR / f"{sheet_id}{ext}"
        if p.exists() and p.stat().st_size > 1024:
            return p
    return None


def process_sheet(sheet: dict, tmp_dir: Path):
    raw_path = find_raw_file(sheet["id"])
    if not raw_path:
        print(f"[miss] {sheet['id']} (no raw file in {RAW_DIR})")
        return 0

    kind = sheet["kind"]
    out_dir = ASSETS_DIR / sheet["out_dir"]
    out_dir.mkdir(parents=True, exist_ok=True)

    if kind == "terrain":
        out_path = out_dir / f"{sheet['out_name']}.png"
        run_sips(["-s", "format", "png", "-z", str(sheet["size"]), str(sheet["size"]), str(raw_path), "--out", str(out_path)])
        print(f"[ok] terrain/{sheet['out_name']}.png ({sheet['size']}x{sheet['size']})")
        return 1

    w, h, rgb = decode_to_rgb(raw_path, tmp_dir)
    if kind == "sprite":
        cells = detect_chroma_cells(w, h, rgb, sheet["cols"], sheet["rows"])
    else:
        cells = detect_opaque_cells(w, h, rgb, sheet["cols"], sheet["rows"])

    count = 0
    for idx, item_id in enumerate(sheet["ids"]):
        if not item_id:
            continue
        x0, y0, x1, y1 = cells[idx]
        cw, ch, cell_rgb = extract_sub_rgb(w, rgb, x0, y0, x1, y1)
        out_path = out_dir / f"{item_id}.png"
        if kind == "sprite":
            chroma_cutout_and_fit(cw, ch, cell_rgb, sheet["size"], tmp_dir, out_path)
        else:
            opaque_crop_and_resize(cw, ch, cell_rgb, sheet["size"], kind, tmp_dir, out_path)
        count += 1

    print(f"[ok] {sheet['id']} -> {count} PNGs in public/assets/{sheet['out_dir']}/")
    return count


# =============================================================================
# MANIFEST AUTO-GENERATOR (src/renderer/assetManifest.ts)
# =============================================================================
def scan_ids(rel_dir: str):
    d = ASSETS_DIR / rel_dir
    if not d.exists():
        return []
    return sorted(p.stem for p in d.glob("*.png") if p.stat().st_size > 100)


def format_ts_set(name: str, items: list[str]) -> str:
    body = "\n".join(f"  '{item}'," for item in items)
    return f"export const {name}: ReadonlySet<string> = new Set<string>([\n{body}\n]);"


def generate_manifest():
    hero_portraits = scan_ids("portraits")
    creature_portraits = scan_ids("creatures")
    creature_sprites = scan_ids("sprites/creatures")
    terrain_textures = scan_ids("terrain")
    map_objects = scan_ids("objects")
    resource_icons = scan_ids("icons/resources")
    building_pngs = set(scan_ids("icons/buildings"))
    spell_icons = scan_ids("icons/spells")
    skill_icons = scan_ids("icons/skills")
    artifact_icons = scan_ids("icons/artifacts")

    building_map: dict[str, str] = {}
    for bid in sorted(building_pngs):
        building_map[bid] = f"/assets/icons/buildings/{bid}.png"
    for faction in ("castle", "necropolis"):
        for tier in range(1, 8):
            base = f"{faction}_dwelling_{tier}"
            if base in building_pngs:
                building_map[f"{base}_upg"] = f"/assets/icons/buildings/{base}.png"
        fgrail = f"{faction}_grail"
        if fgrail in building_pngs:
            building_map[f"{faction}_grail_building"] = f"/assets/icons/buildings/{fgrail}.png"
    for tier in range(1, 8):
        if f"castle_dwelling_{tier}" in building_pngs:
            building_map.setdefault(f"dwelling_{tier}", f"/assets/icons/buildings/castle_dwelling_{tier}.png")
            building_map.setdefault(f"dwelling_{tier}_upg", f"/assets/icons/buildings/castle_dwelling_{tier}.png")

    bmap_lines = "\n".join(f"  {k}: '{v}'," for k, v in sorted(building_map.items()))

    ts = f"""// =============================================================================
// Chroniclz — Auto-Generated Illustrated Asset Manifest
// =============================================================================
// Generated by scripts/process-assets.py from verified PNG files under
// public/assets/. Every entry here is guaranteed to exist on disk (ZERO 404s).
// Do not edit manually; rerun `python3 scripts/process-assets.py` to refresh.

{format_ts_set("ILLUSTRATED_HERO_PORTRAITS", hero_portraits)}

{format_ts_set("ILLUSTRATED_CREATURE_PORTRAITS", creature_portraits)}

{format_ts_set("ILLUSTRATED_CREATURE_SPRITES", creature_sprites)}

{format_ts_set("ILLUSTRATED_TERRAIN_TEXTURES", terrain_textures)}

{format_ts_set("ILLUSTRATED_MAP_OBJECTS", map_objects)}

{format_ts_set("ILLUSTRATED_RESOURCE_ICONS", resource_icons)}

export const ILLUSTRATED_BUILDING_ICONS: Readonly<Record<string, string>> = {{
{bmap_lines}
}};

{format_ts_set("ILLUSTRATED_SPELL_ICONS", spell_icons)}

{format_ts_set("ILLUSTRATED_SKILL_ICONS", skill_icons)}

{format_ts_set("ILLUSTRATED_ARTIFACT_ICONS", artifact_icons)}

/** Unified manifest object ready for `configureAssetManifest(ASSET_MANIFEST)`. */
export const ASSET_MANIFEST = {{
  heroPortraits: ILLUSTRATED_HERO_PORTRAITS,
  creaturePortraits: ILLUSTRATED_CREATURE_PORTRAITS,
  creatureSprites: ILLUSTRATED_CREATURE_SPRITES,
  terrainTextures: ILLUSTRATED_TERRAIN_TEXTURES,
  mapObjects: ILLUSTRATED_MAP_OBJECTS,
  resourceIcons: ILLUSTRATED_RESOURCE_ICONS,
  buildingIcons: ILLUSTRATED_BUILDING_ICONS,
  spellIcons: ILLUSTRATED_SPELL_ICONS,
  skillIcons: ILLUSTRATED_SKILL_ICONS,
  artifactIcons: ILLUSTRATED_ARTIFACT_ICONS,
}} as const;
"""
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(ts, encoding="utf-8")

    counts = {
        "heroPortraits": len(hero_portraits),
        "creaturePortraits": len(creature_portraits),
        "creatureSprites": len(creature_sprites),
        "terrainTextures": len(terrain_textures),
        "mapObjects": len(map_objects),
        "resourceIcons": len(resource_icons),
        "buildingIconFiles": len(building_pngs),
        "buildingIconKeys": len(building_map),
        "spellIcons": len(spell_icons),
        "skillIcons": len(skill_icons),
        "artifactIcons": len(artifact_icons),
    }
    print("\n=== ASSET MANIFEST GENERATED ===")
    for k, v in counts.items():
        print(f"  {k}: {v}")
    print(f"Wrote: {MANIFEST_PATH}")
    return counts


def main():
    parser = argparse.ArgumentParser(description="Process Chroniclz raw art sheets and build assetManifest.ts")
    parser.add_argument("--only", type=str, default="", help="Comma-separated sheet IDs to process")
    parser.add_argument("--manifest-only", action="store_true", help="Only regenerate src/renderer/assetManifest.ts")
    parser.add_argument("--cleanup", action="store_true", help="Delete public/assets/_raw/ after processing")
    args = parser.parse_args()

    only_set = {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None

    if not args.manifest_only:
        targets = [s for s in SHEETS if (not only_set or s["id"] in only_set)]
        total_out = 0
        with tempfile.TemporaryDirectory(prefix="chroniclz_proc_") as td:
            tmp_dir = Path(td)
            for sheet in targets:
                total_out += process_sheet(sheet, tmp_dir)
        print(f"\nProcessed {total_out} output PNGs.")

    generate_manifest()

    if args.cleanup and RAW_DIR.exists():
        shutil.rmtree(RAW_DIR)
        print(f"Removed raw directory: {RAW_DIR}")


if __name__ == "__main__":
    main()
