#!/usr/bin/env python3
"""
Chroniclz — Zero-Credit Automated Asset QA & Contact-Sheet Tool

Pure Python 3.12 stdlib + Pillow (no numpy required). Strictly non-destructive:
reads images from --dir (default: public/assets) and writes reports / contact
sheets to --out (default: /tmp/chroniclz-asset-qa).

Usage:
  python3 scripts/qa-assets.py --summary
  python3 scripts/qa-assets.py --contact-sheet=objects
  python3 scripts/qa-assets.py --contact-sheet=all --summary
  python3 scripts/qa-assets.py --dir=staging --out=/tmp/qa-staging --summary
"""

from __future__ import annotations

import argparse
import collections
import json
import math
import re
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ASSETS_DIR = REPO_ROOT / "public" / "assets"
DEFAULT_OUT_DIR = Path("/tmp/chroniclz-asset-qa")
DEFAULT_MANIFEST_PATH = REPO_ROOT / "src" / "renderer" / "assetManifest.ts"

# Immutable style anchors placed on the top row of every contact sheet.
STYLE_ANCHORS: tuple[str, ...] = (
    "objects/town_castle.png",
    "objects/fountain_of_youth.png",
    "objects/hero_castle.png",
    "portraits/orrin.png",
)

# Categories expected to use RGBA (per pipeline audit).
RGBA_EXPECTED_PREFIXES: tuple[str, ...] = (
    "creatures",
    "portraits",
    "objects",
    "sprites",
    "icons",
)

# Categories where grounded bottom-anchor ratio (~0.90 / 4-5% bottom pad) applies.
ANCHOR_CHECK_PREFIXES: tuple[str, ...] = (
    "objects",
    "sprites",
)

# Contact-sheet split background colors (docs/art-direction.md).
BG_DARK_A = (0x14, 0x18, 0x24)  # #141824
BG_DARK_B = (0x1C, 0x22, 0x33)
BG_SNOW_A = (0xE5, 0xE6, 0xDF)  # #e5e6df
BG_SNOW_B = (0xD6, 0xD8, 0xCF)

DEFAULT_SIZE_LIMIT_MB = 1.5
DEFAULT_HASH_THRESHOLD = 4  # 8x8 dHash Hamming distance (0..64)

# Manifest export -> subdirectory under public/assets/
MANIFEST_SET_DIRS: dict[str, str] = {
    "ILLUSTRATED_HERO_PORTRAITS": "portraits",
    "ILLUSTRATED_CREATURE_PORTRAITS": "creatures",
    "ILLUSTRATED_CREATURE_SPRITES": "sprites/creatures",
    "ILLUSTRATED_HERO_BATTLE_SPRITES": "sprites/heroes",
    "ILLUSTRATED_TERRAIN_TEXTURES": "terrain",
    "ILLUSTRATED_MAP_OBJECTS": "objects",
    "ILLUSTRATED_TOWN_PANORAMAS": "towns",
    "ILLUSTRATED_COMBAT_ARENAS": "arenas",
    "ILLUSTRATED_RESOURCE_ICONS": "icons/resources",
    "ILLUSTRATED_SPELL_ICONS": "icons/spells",
    "ILLUSTRATED_SKILL_ICONS": "icons/skills",
    "ILLUSTRATED_ARTIFACT_ICONS": "icons/artifacts",
}
MANIFEST_BUILDING_DIR = "icons/buildings"
KNOWN_MANIFEST_DIRS: frozenset[str] = frozenset(
    list(MANIFEST_SET_DIRS.values()) + [MANIFEST_BUILDING_DIR]
)


# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------

@dataclass
class AssetResult:
    rel_path: str
    category: str
    width: int
    height: int
    mode: str
    file_size_bytes: int
    has_transparency: bool
    magenta_edge_px: int = 0
    edge_px_total: int = 0
    magenta_edge_pct: float = 0.0
    stray_border_edges: list[str] = field(default_factory=list)
    alpha_bbox: list[int] | None = None
    coverage_w: float | None = None
    coverage_h: float | None = None
    coverage_area: float | None = None
    bottom_anchor_y: float | None = None
    bottom_pad_pct: float | None = None
    dhash: str = ""
    flags: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Pure-Pillow check helpers (fast C-level paths)
# ---------------------------------------------------------------------------

def detect_magenta_fringe(rgba: Image.Image) -> tuple[int, int, float]:
    """
    Count near-#FF00FF magenta pixels along the alpha cutout edge and in
    semi-transparent regions using pure-Pillow C channel ops.
    """
    r, g, b, a = rgba.split()

    # Alpha masks:
    # - opaque_mask: pixels visible enough to matter (a >= 24)
    # - trans_mask: background pixels (a < 32)
    # - semi_mask: semi-transparent pixels (16 <= a < 220)
    opaque_mask = a.point(lambda v: 255 if v >= 24 else 0)
    trans_mask = a.point(lambda v: 255 if v < 32 else 0)
    dilated_trans = trans_mask.filter(ImageFilter.MaxFilter(3))
    border_mask = ImageChops.multiply(opaque_mask, dilated_trans)
    semi_mask = a.point(lambda v: 255 if 16 <= v < 220 else 0)
    edge_mask = ImageChops.lighter(border_mask, semi_mask)

    edge_px_total = int(edge_mask.histogram()[255])
    if edge_px_total == 0:
        return 0, 0, 0.0

    # Near-#FF00FF chroma-key test: high R & B, low G, strong R/B-over-G dominance.
    r_hi = r.point(lambda v: 255 if v >= 170 else 0)
    b_hi = b.point(lambda v: 255 if v >= 170 else 0)
    g_lo = g.point(lambda v: 255 if v <= 115 else 0)
    rb_min = ImageChops.darker(r, b)
    rb_minus_g = ImageChops.subtract(rb_min, g)
    sat_hi = rb_minus_g.point(lambda v: 255 if v >= 70 else 0)

    magenta_mask = ImageChops.multiply(r_hi, b_hi)
    magenta_mask = ImageChops.multiply(magenta_mask, g_lo)
    magenta_mask = ImageChops.multiply(magenta_mask, sat_hi)
    magenta_edge = ImageChops.multiply(magenta_mask, edge_mask)

    magenta_px = int(magenta_edge.histogram()[255])
    pct = (magenta_px / edge_px_total) * 100.0
    return magenta_px, edge_px_total, round(pct, 3)


def detect_stray_borders(alpha: Image.Image) -> list[str]:
    """
    Detect stray 1-2px opaque grid/border lines hugging the outer canvas edges
    on transparent RGBA cutouts.
    """
    w, h = alpha.size
    if w < 16 or h < 16:
        return []

    def _is_stray_strip(outer_ratios: list[float], inner_ratios: list[float]) -> bool:
        outer_max = max(outer_ratios)
        inner_min = min(inner_ratios)
        # Full-length opaque border line with clearly sparser interior right behind it.
        if outer_max >= 0.70 and inner_min <= 0.50 and (outer_max - inner_min) >= 0.30:
            return True
        # Partial stray grid line hugging the edge over empty margin.
        if outer_max >= 0.35 and inner_min <= 0.12 and (outer_max - inner_min) >= 0.28:
            return True
        return False

    def _row_ratio(row_bytes: bytes) -> float:
        return sum(1 for v in row_bytes if v >= 128) / len(row_bytes)

    raw_band_h = 5
    raw_band_w = 5

    triggered: list[str] = []

    top_bytes = alpha.crop((0, 0, w, raw_band_h)).tobytes()
    top_r = [_row_ratio(top_bytes[y * w : (y + 1) * w]) for y in range(raw_band_h)]
    if _is_stray_strip(top_r[:2], top_r[3:]):
        triggered.append("top")

    bot_bytes = alpha.crop((0, h - raw_band_h, w, h)).tobytes()
    bot_r = [_row_ratio(bot_bytes[y * w : (y + 1) * w]) for y in range(raw_band_h)]
    # Reverse so index 0 is outermost row.
    bot_r.reverse()
    if _is_stray_strip(bot_r[:2], bot_r[3:]):
        triggered.append("bottom")

    left_bytes = alpha.crop((0, 0, raw_band_w, h)).tobytes()
    left_r = [
        sum(1 for y in range(h) if left_bytes[y * raw_band_w + x] >= 128) / h
        for x in range(raw_band_w)
    ]
    if _is_stray_strip(left_r[:2], left_r[3:]):
        triggered.append("left")

    right_bytes = alpha.crop((w - raw_band_w, 0, w, h)).tobytes()
    right_r = [
        sum(1 for y in range(h) if right_bytes[y * raw_band_w + x] >= 128) / h
        for x in range(raw_band_w)
    ]
    right_r.reverse()
    if _is_stray_strip(right_r[:2], right_r[3:]):
        triggered.append("right")

    return triggered


def compute_dhash(img: Image.Image) -> int:
    """
    Compute 64-bit 8x8 difference hash (dHash) in pure Pillow.
    Composites RGBA onto mid-gray so transparent shapes hash cleanly.
    """
    if img.mode in ("RGBA", "LA", "PA"):
        rgba = img.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (128, 128, 128, 255))
        gray = Image.alpha_composite(bg, rgba).convert("L")
    else:
        gray = img.convert("L")

    small = gray.resize((9, 8), Image.Resampling.BILINEAR)
    px = small.tobytes()
    bits = 0
    for y in range(8):
        row = y * 9
        for x in range(8):
            bits = (bits << 1) | (1 if px[row + x + 1] > px[row + x] else 0)
    return bits


def hamming_distance(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def category_of(rel_path: str) -> str:
    parent = str(Path(rel_path).parent).replace("\\", "/")
    return "." if parent == "." else parent


def top_prefix(category: str) -> str:
    return category.split("/", 1)[0]


# ---------------------------------------------------------------------------
# Manifest parsing & sync
# ---------------------------------------------------------------------------

def parse_manifest(manifest_path: Path) -> tuple[set[str], dict[str, int]]:
    """
    Extract expected relative PNG paths (relative to public/assets/) from
    src/renderer/assetManifest.ts.
    """
    if not manifest_path.is_file():
        return set(), {}

    text = manifest_path.read_text(encoding="utf-8")
    expected: set[str] = set()
    bucket_counts: dict[str, int] = {}

    for export_name, subdir in MANIFEST_SET_DIRS.items():
        pattern = re.compile(
            rf"export\s+const\s+{re.escape(export_name)}\b.*?=\s*new\s+Set<string>\(\[(.*?)\]\);",
            re.DOTALL,
        )
        m = pattern.search(text)
        if not m:
            continue
        ids = re.findall(r"'([^']+)'", m.group(1))
        bucket_counts[subdir] = len(ids)
        for item_id in ids:
            expected.add(f"{subdir}/{item_id}.png")

    b_pattern = re.compile(
        r"export\s+const\s+ILLUSTRATED_BUILDING_ICONS\b.*?=\s*\{(.*?)\};",
        re.DOTALL,
    )
    bm = b_pattern.search(text)
    if bm:
        paths = re.findall(r":\s*'(/assets/[^']+)'", bm.group(1))
        unique_b: set[str] = set()
        for p in paths:
            rel = p[len("/assets/") :]
            unique_b.add(rel)
            expected.add(rel)
        bucket_counts[MANIFEST_BUILDING_DIR] = len(unique_b)

    return expected, bucket_counts


# ---------------------------------------------------------------------------
# Contact-sheet rendering
# ---------------------------------------------------------------------------

def _make_split_checkerboard(size: int, tile: int = 8) -> Image.Image:
    """Create a square split dark (#141824) / snow (#e5e6df) checkerboard."""
    half = size // 2
    img = Image.new("RGB", (size, size))
    draw = ImageDraw.Draw(img)
    for y in range(0, size, tile):
        for x in range(0, size, tile):
            is_dark_half = x < half
            even = ((x // tile) + (y // tile)) % 2 == 0
            if is_dark_half:
                color = BG_DARK_A if even else BG_DARK_B
            else:
                color = BG_SNOW_A if even else BG_SNOW_B
            draw.rectangle((x, y, x + tile - 1, y + tile - 1), fill=color)
    # Crisp 1px center divider
    draw.line([(half, 0), (half, size - 1)], fill=(120, 125, 138), width=1)
    return img


def _load_font(size: int = 11) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _shorten(text: str, max_chars: int) -> str:
    return text if len(text) <= max_chars else text[: max(1, max_chars - 3)] + "..."


def _flag_short(flag: str) -> tuple[str, tuple[int, int, int]]:
    mapping = {
        "MODE_NOT_RGBA": ("RGB", (245, 158, 11)),
        "MAGENTA_FRINGE": ("MAG", (236, 72, 153)),
        "STRAY_BORDER": ("BRD", (239, 68, 68)),
        "ANCHOR_DRIFT": ("ANC", (56, 189, 248)),
        "EMPTY_IMAGE": ("EMP", (239, 68, 68)),
        "DUP_PAIR": ("DUP", (168, 85, 247)),
        "OVER_SIZE_BUDGET": ("SZ", (251, 146, 60)),
        "DIM_OUTLIER": ("DIM", (234, 179, 8)),
    }
    return mapping.get(flag, (flag[:3], (200, 200, 200)))


def render_contact_sheet(
    title: str,
    assets_dir: Path,
    items: list[AssetResult],
    out_path: Path,
    anchors: list[str] | None = None,
    anchors_dir: Path | None = None,
) -> Path:
    """
    Render a split dark/snow checkerboard contact sheet with immutable style
    anchors along the top row and each asset labeled with filename, dims, flags.
    """
    anchor_list = anchors if anchors is not None else list(STYLE_ANCHORS)
    resolved_anchors_dir = anchors_dir if anchors_dir is not None else DEFAULT_ASSETS_DIR
    thumb_size = 128
    cell_w = 148
    cell_h = 178
    pad = 10
    cols = max(4, min(8, math.ceil(math.sqrt(max(1, len(items))) * 1.25)))
    if len(anchor_list) > cols:
        cols = len(anchor_list)

    header_h = 44
    anchor_row_h = cell_h + 24
    item_rows = max(1, math.ceil(len(items) / cols)) if items else 0
    sheet_w = pad + cols * (cell_w + pad)
    sheet_h = header_h + anchor_row_h + item_rows * (cell_h + pad) + pad

    sheet = Image.new("RGB", (sheet_w, sheet_h), (24, 28, 38))
    draw = ImageDraw.Draw(sheet)
    font_title = _load_font(16)
    font_label = _load_font(11)
    font_small = _load_font(10)
    checker = _make_split_checkerboard(thumb_size, tile=8)

    # Header bar
    flagged_count = sum(1 for it in items if it.flags)
    draw.rectangle((0, 0, sheet_w, header_h - 1), fill=(16, 20, 29))
    draw.text(
        (pad, 12),
        f"Chroniclz Asset QA - {title}  ({len(items)} assets, {flagged_count} flagged)",
        fill=(235, 238, 244),
        font=font_title,
    )

    def _draw_cell(cx: int, cy: int, img_path: Path, label: str, sublabel: str, flags: list[str], is_anchor: bool = False) -> None:
        border_col = (212, 175, 55) if is_anchor else ((239, 68, 68) if flags else (55, 65, 81))
        draw.rectangle((cx, cy, cx + cell_w - 1, cy + cell_h - 1), fill=(32, 37, 49), outline=border_col, width=2 if (is_anchor or flags) else 1)

        tx = cx + (cell_w - thumb_size) // 2
        ty = cy + 6
        sheet.paste(checker, (tx, ty))

        if img_path.is_file():
            try:
                with Image.open(img_path) as raw:
                    im = raw.convert("RGBA")
                    im.thumbnail((thumb_size, thumb_size), Image.Resampling.LANCZOS)
                    ox = tx + (thumb_size - im.width) // 2
                    oy = ty + (thumb_size - im.height) // 2
                    sheet.paste(im, (ox, oy), im)
            except Exception as exc:
                draw.text((tx + 6, ty + 52), f"ERR: {exc}", fill=(255, 100, 100), font=font_small)
        else:
            draw.text((tx + 28, ty + 56), "MISSING", fill=(239, 68, 68), font=font_label)

        draw.text((cx + 6, cy + thumb_size + 10), _shorten(label, 21), fill=(250, 204, 21) if is_anchor else (230, 234, 240), font=font_label)
        draw.text((cx + 6, cy + thumb_size + 24), _shorten(sublabel, 23), fill=(156, 163, 175), font=font_small)

        # Flag badges on bottom row
        bx = cx + 6
        by = cy + thumb_size + 37
        for fl in flags[:5]:
            short, col = _flag_short(fl)
            bw = 26
            draw.rectangle((bx, by, bx + bw, by + 13), fill=col)
            draw.text((bx + 3, by + 1), short, fill=(15, 17, 22), font=font_small)
            bx += bw + 3

    # Top row: Immutable Style Anchors
    ay = header_h + 6
    for idx, anchor_rel in enumerate(anchor_list):
        ax = pad + idx * (cell_w + pad)
        ap = resolved_anchors_dir / anchor_rel
        sub = "STYLE ANCHOR"
        if ap.is_file():
            try:
                with Image.open(ap) as aim:
                    sub = f"ANCHOR {aim.width}x{aim.height} {aim.mode}"
            except Exception:
                pass
        _draw_cell(ax, ay, ap, Path(anchor_rel).name, sub, [], is_anchor=True)

    # Gold divider below anchors
    div_y = header_h + anchor_row_h - 10
    draw.line([(pad, div_y), (sheet_w - pad, div_y)], fill=(180, 148, 56), width=2)

    # Grid of category items
    start_y = header_h + anchor_row_h
    for i, item in enumerate(items):
        r = i // cols
        c = i % cols
        cx = pad + c * (cell_w + pad)
        cy = start_y + r * (cell_h + pad)
        sub = f"{item.width}x{item.height} {item.mode}"
        if item.bottom_anchor_y is not None and top_prefix(item.category) in ANCHOR_CHECK_PREFIXES:
            sub += f" y={item.bottom_anchor_y:.2f}"
        _draw_cell(cx, cy, assets_dir / item.rel_path, Path(item.rel_path).name, sub, item.flags)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG", optimize=False)
    return out_path


# ---------------------------------------------------------------------------
# Main scan pipeline
# ---------------------------------------------------------------------------

def scan_assets(
    assets_dir: Path,
    manifest_path: Path,
    size_limit_mb: float = DEFAULT_SIZE_LIMIT_MB,
    hash_threshold: int = DEFAULT_HASH_THRESHOLD,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    size_limit_bytes = int(size_limit_mb * 1024 * 1024)

    png_files = sorted(assets_dir.rglob("*.png"))
    results: list[AssetResult] = []
    dhash_ints: dict[str, int] = {}
    errors: list[dict[str, str]] = []

    for png_path in png_files:
        rel_path = str(png_path.relative_to(assets_dir)).replace("\\", "/")
        cat = category_of(rel_path)
        prefix = top_prefix(cat)
        file_size = png_path.stat().st_size

        try:
            with Image.open(png_path) as img:
                w, h = img.size
                mode = img.mode
                has_alpha_channel = mode in ("RGBA", "LA", "PA")
                has_transparency = False

                res = AssetResult(
                    rel_path=rel_path,
                    category=cat,
                    width=w,
                    height=h,
                    mode=mode,
                    file_size_bytes=file_size,
                    has_transparency=False,
                )

                # 1. Mode consistency check
                if prefix in RGBA_EXPECTED_PREFIXES and mode != "RGBA":
                    res.flags.append("MODE_NOT_RGBA")

                # 7. Size budget check
                if file_size > size_limit_bytes:
                    res.flags.append("OVER_SIZE_BUDGET")

                # Transparency-based checks (2, 3, 4)
                if has_alpha_channel:
                    rgba = img if mode == "RGBA" else img.convert("RGBA")
                    alpha = rgba.getchannel("A")
                    alpha_min, _alpha_max = alpha.getextrema()
                    has_transparency = alpha_min < 240
                    res.has_transparency = has_transparency

                    if has_transparency:
                        # 2. Magenta fringe
                        mag_px, edge_total, mag_pct = detect_magenta_fringe(rgba)
                        res.magenta_edge_px = mag_px
                        res.edge_px_total = edge_total
                        res.magenta_edge_pct = mag_pct
                        if mag_px >= 5 or mag_pct >= 0.5:
                            res.flags.append("MAGENTA_FRINGE")

                        # 3. Stray outer 1-2px border/grid line
                        if prefix in ("objects", "sprites", "icons"):
                            borders = detect_stray_borders(alpha)
                            res.stray_border_edges = borders
                            if borders:
                                res.flags.append("STRAY_BORDER")

                        # 4. Alpha bbox coverage & bottom-anchor Y ratio
                        mask = alpha.point(lambda v: 255 if v >= 24 else 0)
                        bbox = mask.getbbox()
                        if bbox is None:
                            res.flags.append("EMPTY_IMAGE")
                        else:
                            x0, y0, x1, y1 = bbox
                            res.alpha_bbox = [x0, y0, x1, y1]
                            res.coverage_w = round((x1 - x0) / w, 4)
                            res.coverage_h = round((y1 - y0) / h, 4)
                            res.coverage_area = round(((x1 - x0) * (y1 - y0)) / (w * h), 4)
                            res.bottom_anchor_y = round(y1 / h, 4)
                            res.bottom_pad_pct = round(((h - y1) / h) * 100.0, 2)
                            if prefix in ANCHOR_CHECK_PREFIXES:
                                if res.bottom_anchor_y < 0.80 or res.bottom_anchor_y >= 0.996:
                                    res.flags.append("ANCHOR_DRIFT")

                # 5. Perceptual hash (8x8 dHash)
                hval = compute_dhash(img)
                dhash_ints[rel_path] = hval
                res.dhash = f"{hval:016x}"
                results.append(res)
        except Exception as exc:
            errors.append({"file": rel_path, "error": str(exc)})

    # Per-category dimension outlier detection
    by_cat: dict[str, list[AssetResult]] = collections.defaultdict(list)
    for r in results:
        by_cat[r.category].append(r)

    category_stats: dict[str, dict[str, Any]] = {}
    dup_pairs: list[dict[str, Any]] = []

    for cat, items in sorted(by_cat.items()):
        dim_counts = collections.Counter((it.width, it.height) for it in items)
        mode_counts = collections.Counter(it.mode for it in items)
        modal_dim = dim_counts.most_common(1)[0][0]
        if len(dim_counts) > 1:
            for it in items:
                if (it.width, it.height) != modal_dim:
                    it.flags.append("DIM_OUTLIER")

        # Duplicate-cell dHash comparison within category
        n = len(items)
        cat_dup_count = 0
        for i in range(n):
            hi = dhash_ints[items[i].rel_path]
            for j in range(i + 1, n):
                hj = dhash_ints[items[j].rel_path]
                dist = hamming_distance(hi, hj)
                if dist <= hash_threshold:
                    cat_dup_count += 1
                    dup_pairs.append({
                        "category": cat,
                        "a": items[i].rel_path,
                        "b": items[j].rel_path,
                        "hamming": dist,
                    })
                    if "DUP_PAIR" not in items[i].flags:
                        items[i].flags.append("DUP_PAIR")
                    if "DUP_PAIR" not in items[j].flags:
                        items[j].flags.append("DUP_PAIR")

        anchor_vals = [it.bottom_anchor_y for it in items if it.bottom_anchor_y is not None]
        category_stats[cat] = {
            "count": len(items),
            "total_bytes": sum(it.file_size_bytes for it in items),
            "modes": dict(mode_counts),
            "dims": {f"{dw}x{dh}": cnt for (dw, dh), cnt in sorted(dim_counts.items())},
            "modal_dim": f"{modal_dim[0]}x{modal_dim[1]}",
            "mode_not_rgba": sum(1 for it in items if "MODE_NOT_RGBA" in it.flags),
            "magenta_fringe": sum(1 for it in items if "MAGENTA_FRINGE" in it.flags),
            "stray_border": sum(1 for it in items if "STRAY_BORDER" in it.flags),
            "anchor_drift": sum(1 for it in items if "ANCHOR_DRIFT" in it.flags),
            "over_size": sum(1 for it in items if "OVER_SIZE_BUDGET" in it.flags),
            "dup_pairs": cat_dup_count,
            "avg_bottom_anchor_y": round(sum(anchor_vals) / len(anchor_vals), 4) if anchor_vals else None,
        }

    # 6. Manifest & disk sync check
    expected_manifest, manifest_bucket_counts = parse_manifest(manifest_path)
    disk_set = {r.rel_path for r in results}
    missing_on_disk = sorted(expected_manifest - disk_set)
    orphaned_all = sorted(disk_set - expected_manifest)
    orphaned_in_manifest_dirs = [p for p in orphaned_all if category_of(p) in KNOWN_MANIFEST_DIRS]
    orphaned_outside_manifest_dirs = [p for p in orphaned_all if category_of(p) not in KNOWN_MANIFEST_DIRS]

    elapsed = time.perf_counter() - t0
    flag_totals = collections.Counter(fl for r in results for fl in r.flags)

    report = {
        "assets_dir": str(assets_dir),
        "manifest_path": str(manifest_path),
        "elapsed_sec": round(elapsed, 3),
        "total_pngs": len(results),
        "total_bytes": sum(r.file_size_bytes for r in results),
        "size_limit_mb": size_limit_mb,
        "hash_threshold": hash_threshold,
        "flag_totals": dict(sorted(flag_totals.items())),
        "errors": errors,
        "manifest_sync": {
            "expected_count": len(expected_manifest),
            "bucket_counts": manifest_bucket_counts,
            "missing_on_disk": missing_on_disk,
            "orphaned_in_manifest_dirs": orphaned_in_manifest_dirs,
            "orphaned_outside_manifest_dirs": orphaned_outside_manifest_dirs,
        },
        "duplicate_pairs": sorted(dup_pairs, key=lambda d: (d["hamming"], d["category"], d["a"])),
        "categories": category_stats,
        "assets": [asdict(r) for r in results],
    }
    return report


def print_summary(report: dict[str, Any], report_path: Path | None) -> None:
    total_mb = report["total_bytes"] / (1024 * 1024)
    print(f"Chroniclz Asset QA Summary  ({report['total_pngs']} PNGs, {total_mb:.2f} MB, {report['elapsed_sec']:.2f}s)")
    print(f"Source: {report['assets_dir']}")
    if report_path:
        print(f"JSON:   {report_path}")
    print("-" * 108)
    print(
        f"{'Category':<20} {'Cnt':>4} {'MB':>6} {'Modes':<16} {'RGB':>3} {'Mag':>3} {'Brd':>3} {'Anc':>3} {'Dup':>3} {'Sz':>3} {'AnchorY':>8}"
    )
    print("-" * 108)
    for cat, st in report["categories"].items():
        mb = st["total_bytes"] / (1024 * 1024)
        modes_str = ",".join(f"{m}:{c}" for m, c in sorted(st["modes"].items()))
        anc_str = f"{st['avg_bottom_anchor_y']:.3f}" if st["avg_bottom_anchor_y"] is not None else "   -"
        print(
            f"{cat:<20} {st['count']:>4} {mb:>6.2f} {modes_str:<16} "
            f"{st['mode_not_rgba']:>3} {st['magenta_fringe']:>3} {st['stray_border']:>3} "
            f"{st['anchor_drift']:>3} {st['dup_pairs']:>3} {st['over_size']:>3} {anc_str:>8}"
        )
    print("-" * 108)

    flags = report["flag_totals"]
    print("Flag totals:", ", ".join(f"{k}={v}" for k, v in flags.items()) if flags else "none")

    sync = report["manifest_sync"]
    print(
        f"Manifest sync: expected={sync['expected_count']}, "
        f"missing={len(sync['missing_on_disk'])}, "
        f"orphans(manifest_dirs)={len(sync['orphaned_in_manifest_dirs'])}, "
        f"orphans(extra_dirs)={len(sync['orphaned_outside_manifest_dirs'])}"
    )
    if sync["missing_on_disk"]:
        print("  Missing:", ", ".join(sync["missing_on_disk"][:10]))
    if sync["orphaned_in_manifest_dirs"]:
        print("  Orphans (manifest dirs):", ", ".join(sync["orphaned_in_manifest_dirs"][:10]))
    if sync["orphaned_outside_manifest_dirs"]:
        print("  Extra (non-manifest dirs):", ", ".join(sync["orphaned_outside_manifest_dirs"][:10]))

    if report["duplicate_pairs"]:
        print(f"Near-duplicate pairs (dHash <= {report['hash_threshold']}): {len(report['duplicate_pairs'])}")
        for dp in report["duplicate_pairs"][:15]:
            print(f"  [d={dp['hamming']}] {dp['a']}  <->  {dp['b']}")
        if len(report["duplicate_pairs"]) > 15:
            print(f"  ... ({len(report['duplicate_pairs']) - 15} more in qa-report.json)")

    if report["errors"]:
        print(f"Errors: {len(report['errors'])}")
        for err in report["errors"][:5]:
            print(f"  {err['file']}: {err['error']}")


def _select_contact_categories(spec: str, all_cats: list[str]) -> list[tuple[str, list[str]]]:
    """
    Resolve --contact-sheet=<category|all> into [(sheet_slug, [exact_categories])].
    Matches exact category ('sprites/creatures'), top-level prefix ('sprites'), or 'all'.
    """
    if spec == "all":
        return [(cat.replace("/", "_"), [cat]) for cat in all_cats]

    normalized = spec.strip("/").replace("\\", "/")
    if normalized in all_cats:
        return [(normalized.replace("/", "_"), [normalized])]

    prefix_matches = [c for c in all_cats if c.startswith(normalized + "/")]
    if prefix_matches:
        return [(normalized.replace("/", "_"), prefix_matches)]

    return []


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Zero-credit automated asset QA & split dark/snow contact-sheet tool for Chroniclz."
    )
    parser.add_argument("--dir", type=Path, default=DEFAULT_ASSETS_DIR, help="Asset directory to scan (default: public/assets)")
    parser.add_argument("--anchors-dir", type=Path, default=DEFAULT_ASSETS_DIR, help="Directory holding style anchor PNGs for contact sheets (default: public/assets)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR, help="Output directory for JSON/contact sheets (default: /tmp/chroniclz-asset-qa)")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST_PATH, help="Path to assetManifest.ts")
    parser.add_argument("--summary", action="store_true", help="Print concise stdout summary table and write qa-report.json")
    parser.add_argument("--contact-sheet", type=str, default=None, help="Render split dark/snow contact sheet PNG(s): <category|all>")
    parser.add_argument("--size-limit-mb", type=float, default=DEFAULT_SIZE_LIMIT_MB, help="Flag PNGs larger than this size in MB (default: 1.5)")
    parser.add_argument("--hash-threshold", type=int, default=DEFAULT_HASH_THRESHOLD, help="Max dHash Hamming distance for near-duplicate pairs (default: 4)")
    args = parser.parse_args(argv)

    assets_dir = args.dir.resolve()
    anchors_dir = args.anchors_dir.resolve()
    out_dir = args.out.resolve()
    manifest_path = args.manifest.resolve()

    if not assets_dir.is_dir():
        print(f"ERROR: assets directory does not exist: {assets_dir}", file=sys.stderr)
        return 1

    # Default to --summary if no action flag was supplied.
    do_summary = args.summary or (args.contact_sheet is None)

    report = scan_assets(
        assets_dir=assets_dir,
        manifest_path=manifest_path,
        size_limit_mb=args.size_limit_mb,
        hash_threshold=args.hash_threshold,
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    report_path = out_dir / "qa-report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    if do_summary:
        print_summary(report, report_path)

    if args.contact_sheet:
        all_cats = sorted(report["categories"].keys())
        groups = _select_contact_categories(args.contact_sheet, all_cats)
        if not groups:
            print(
                f"ERROR: unknown category '{args.contact_sheet}'. Available: {', '.join(all_cats)}",
                file=sys.stderr,
            )
            return 2

        by_cat: dict[str, list[AssetResult]] = collections.defaultdict(list)
        for raw in report["assets"]:
            by_cat[raw["category"]].append(AssetResult(**raw))

        for slug, cats in groups:
            items: list[AssetResult] = []
            for c in cats:
                items.extend(by_cat[c])
            out_png = out_dir / f"contact-sheet-{slug}.png"
            render_contact_sheet(
                title=", ".join(cats),
                assets_dir=assets_dir,
                items=items,
                out_path=out_png,
                anchors_dir=anchors_dir,
            )
            print(f"Contact sheet written: {out_png} ({len(items)} items)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
