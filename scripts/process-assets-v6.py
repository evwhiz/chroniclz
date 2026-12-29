#!/usr/bin/env python3
"""
Chroniclz — HD Asset Processor, Toroidal Terrain Tiler & Manifest Generator
============================================================================
Reads sheet definitions from `scripts/asset-sheets.json` (single source of
truth shared with `scripts/generate-assets-v6.mjs`).

Features:
  1. Converts Town Panoramas & Biome Combat Arenas to target WxH PNGs.
  2. Auto-detects box interiors on portrait/icon sheets with border peeling.
  3. Runs border-seeded BFS flood-fill + enclosed chroma-hole clearing +
     8-connected component pruning + 2-ring magenta despill & soft edge
     feathering for `#FF00FF` chroma-key sprites, using fast in-memory Pillow
     RGBA resampling on Linux (with macOS `sips` fallback if Pillow is absent).
  4. Runs real 2-pass separable toroidal seamless crossfade on `kind: "terrain"`
     tiles using `ImageChops.offset` + smooth cosine blend masks (pure Pillow).
  5. Staging & cherry-picking: `--out-dir=<staging>`, `--cells=0,2`,
     `--size=512`, `--blend-ratio=0.18`.
  6. Regenerates `src/renderer/assetManifest.ts` (skipped when `--out-dir` is set).

Usage:
  python3 scripts/process-assets-v6.py
  python3 scripts/process-assets-v6.py --only=hd_v10_terrain_slice --out-dir=public/assets/_qa/staging_v10 --size=512
  python3 scripts/process-assets-v6.py --only=v7_objects_slice --cells=0,1,4 --out-dir=public/assets/_qa/staging
  python3 scripts/process-assets-v6.py --manifest-only
"""

import argparse
import json
import math
import shutil
import struct
import subprocess
import tempfile
import zlib
from collections import deque
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageFilter, ImageStat

    HAS_PIL = True
except ImportError:
    HAS_PIL = False

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "public" / "assets"
RAW_DIR = ASSETS_DIR / "_raw_v6"
MANIFEST_PATH = ROOT / "src" / "renderer" / "assetManifest.ts"
SHEETS_MANIFEST_PATH = Path(__file__).resolve().parent / "asset-sheets.json"

HAS_SIPS = Path("/usr/bin/sips").exists()


def load_sheets() -> list[dict]:
    if not SHEETS_MANIFEST_PATH.exists():
        raise FileNotFoundError(f"Missing sheet manifest: {SHEETS_MANIFEST_PATH}")
    data = json.loads(SHEETS_MANIFEST_PATH.read_text(encoding="utf-8"))
    sheets = []
    for raw in data.get("sheets", []):
        s = dict(raw)
        # Normalize camelCase JSON keys to snake_case used internally
        if "outDir" in s and "out_dir" not in s:
            s["out_dir"] = s["outDir"]
        if "outName" in s and "out_name" not in s:
            s["out_name"] = s["outName"]
        if "optInOnly" in s and "opt_in_only" not in s:
            s["opt_in_only"] = s["optInOnly"]
        if "defaultEnabled" in s and "opt_in_only" not in s:
            s["opt_in_only"] = not bool(s["defaultEnabled"])
        sheets.append(s)
    return sheets


SHEETS = load_sheets()


# =============================================================================
# IMAGE I/O & RESAMPLING (PILLOW FAST PATH + SIPS FALLBACK)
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


def resize_image_file(src_path: Path, out_path: Path, width: int, height: int):
    """Resizes src_path to (width, height) PNG via Pillow or macOS sips."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if HAS_PIL:
        with Image.open(src_path) as im:
            mode = "RGBA" if "A" in im.getbands() else "RGB"
            resized = im.convert(mode).resize((width, height), Image.Resampling.LANCZOS)
            resized.save(out_path, format="PNG")
    elif HAS_SIPS:
        run_sips([
            "-s", "format", "png",
            "-z", str(height), str(width),
            str(src_path), "--out", str(out_path),
        ])
    else:
        raise RuntimeError("Neither Pillow (PIL) nor macOS sips is available.")


def decode_to_rgb(src_path: Path, tmp_dir: Path):
    """Decodes any PNG/JPG to (width, height, bytearray RGB) via Pillow or sips BMP."""
    if HAS_PIL:
        with Image.open(src_path) as im:
            rgb_im = im.convert("RGB")
            w, h = rgb_im.size
            return w, h, bytearray(rgb_im.tobytes())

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
            rgb[j] = data[i + 2]
            rgb[j + 1] = data[i + 1]
            rgb[j + 2] = data[i]
    return w, h, rgb


def write_rgba_png(path: Path, w: int, h: int, rgba: bytearray):
    """Writes a valid 32-bit RGBA PNG using built-in zlib (fallback when Pillow is absent)."""
    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    raw_rows = bytearray()
    row_bytes = w * 4
    for y in range(h):
        raw_rows.append(0)
        start = y * row_bytes
        raw_rows.extend(rgba[start : start + row_bytes])

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=6)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def decode_rgba_png(path: Path):
    """Decodes an 8-bit RGBA/RGB PNG (fallback when Pillow is absent)."""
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
# TOROIDAL SEAMLESS TERRAIN CROSSFADE (PURE PILLOW)
# =============================================================================
def _cosine_edge_weights(length: int, blend_ratio: float) -> list[int]:
    """Returns 0..255 weights: 0 at outer edges (0, length-1), 255 across the interior."""
    ratio = max(0.02, min(0.49, float(blend_ratio)))
    margin = max(2, min(length // 2, int(round(length * ratio))))
    weights = []
    for i in range(length):
        d = min(i, length - 1 - i)
        if d >= margin:
            weights.append(255)
        else:
            t = d / max(1, margin - 1)
            w = 0.5 * (1.0 - math.cos(math.pi * t))
            weights.append(max(0, min(255, int(round(255.0 * w)))))
    return weights


def flatten_terrain_illumination(img: "Image.Image", strength: float = 0.75) -> "Image.Image":
    """
    Flattens low-frequency vignette/corner shading on a terrain tile while
    preserving crisp micro-texture contrast and hue (pure Pillow, no numpy).
    """
    base = img.convert("RGB")
    w, h = base.size
    radius = max(16, min(w, h) // 4)
    luma = base.convert("L")
    blur_luma = luma.filter(ImageFilter.GaussianBlur(radius=radius))
    mean_luma = max(12.0, ImageStat.Stat(luma).mean[0])

    src = base.tobytes()
    bl = blur_luma.tobytes()
    out = bytearray(len(src))
    inv_s = 1.0 - strength
    # Precompute 256-entry gain LUT (clamped so dark noise never blows up)
    lut = [
        inv_s + strength * max(0.55, min(1.80, mean_luma / max(12.0, float(v))))
        for v in range(256)
    ]

    for i in range(w * h):
        g = lut[bl[i]]
        j = i * 3
        r = int(src[j] * g + 0.5)
        gr = int(src[j + 1] * g + 0.5)
        b = int(src[j + 2] * g + 0.5)
        out[j] = 255 if r > 255 else (0 if r < 0 else r)
        out[j + 1] = 255 if gr > 255 else (0 if gr < 0 else gr)
        out[j + 2] = 255 if b > 255 else (0 if b < 0 else b)

    return Image.frombytes("RGB", (w, h), bytes(out))


def toroidal_seamless_tile(img: "Image.Image", blend_ratio: float = 0.22) -> "Image.Image":
    """
    Two-pass separable toroidal crossfade (pure Pillow, no numpy).

    Pass 1 shifts horizontally by w//2 so the original hard left/right border sits
    at the center and blends seamlessly using a smooth cosine edge mask (0 at
    x=0 and x=w-1, 255 in the interior).
    Pass 2 shifts vertically by h//2 and blends identically across y, ensuring
    exact edge-matching along both horizontal and vertical wrap seams.
    """
    base = img.convert("RGB")
    w, h = base.size

    # Pass 1: horizontal seam removal
    wx = bytes(_cosine_edge_weights(w, blend_ratio))
    mask_x = Image.frombytes("L", (w, 1), wx).resize((w, h), Image.Resampling.NEAREST)
    shifted_x = ImageChops.offset(base, w // 2, 0)
    horiz_seamless = Image.composite(base, shifted_x, mask_x)

    # Pass 2: vertical seam removal
    wy = bytes(_cosine_edge_weights(h, blend_ratio))
    mask_y = Image.frombytes("L", (1, h), wy).resize((w, h), Image.Resampling.NEAREST)
    shifted_y = ImageChops.offset(horiz_seamless, 0, h // 2)
    return Image.composite(horiz_seamless, shifted_y, mask_y)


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
    """Detects pixel-perfect interior bounds for every cell on an opaque portrait/icon/terrain sheet."""
    corner_lumas = []
    for cx, cy in ((3, 3), (w - 4, 3), (3, h - 4), (w - 4, h - 4)):
        i = (cy * w + cx) * 3
        corner_lumas.append((rgb[i] + rgb[i + 1] + rgb[i + 2]) / 3.0)
    corner_luma = sorted(corner_lumas)[2]

    if corner_luma > 200:
        row_nonwhite = []
        for y in range(h):
            cnt = 0
            row_off = y * w * 3
            for x in range(0, w, 2):
                i = row_off + x * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] < 615:
                    cnt += 1
            row_nonwhite.append(cnt / (w / 2.0) > 0.45)

        min_box_h = max(24, int(h / rows * 0.35))
        y_bands = merge_nearby_runs(find_runs(row_nonwhite, min_box_h), max_gap=4)
        if len(y_bands) > rows:
            y_bands = sorted(sorted(y_bands, key=lambda t: t[1] - t[0], reverse=True)[:rows])

        if len(y_bands) == rows:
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

    gx0, gy0, gx1, gy1 = 0, 0, w, h
    if corner_luma < 10:
        col_bright = []
        for x in range(w):
            cnt = 0
            for y in range(0, h, 2):
                i = (y * w + x) * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] > 36:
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

    if 10 <= corner_luma <= 200:
        dark_col = []
        for x in range(w):
            cnt = 0
            for y in range(0, h, 2):
                i = (y * w + x) * 3
                if rgb[i] + rgb[i + 1] + rgb[i + 2] < 45:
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
    """Detects clean cell interiors for chroma-key sprite sheets."""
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
    """Peels any stray uniform white or pure-black frame lines from an opaque cell."""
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
            if s > 645:
                white_cnt += 1
            elif s < 36:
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
    """Removes stray divider bars, dust specks, and neighbor-cell border slivers."""
    n = cw * ch
    visited = bytearray(n)
    components = []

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
    """Border-seeded BFS + interior pocket clearing + component pruning + despill + fit."""
    bg_r, bg_g, bg_b, is_magenta_bg = detect_cell_bg_color(cw, ch, rgb)
    n = cw * ch
    bg_mask = bytearray(n)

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

    prune_stray_components(cw, ch, bg_mask)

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
    max_inner = int(target_size * 0.90)
    scale = min(max_inner / bw, max_inner / bh)
    rw = max(1, round(bw * scale))
    rh = max(1, round(bh * scale))
    ox = (target_size - rw) // 2
    oy = max(0, target_size - rh - int(target_size * 0.04))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    if HAS_PIL:
        # Fast in-memory Pillow RGBA path (no temp PNG encode/decode hops)
        full_im = Image.frombytes("RGBA", (cw, ch), bytes(rgba))
        crop_im = full_im.crop((min_x, min_y, max_x + 1, max_y + 1))
        resized = crop_im.resize((rw, rh), Image.Resampling.LANCZOS)
        canvas_im = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
        canvas_im.paste(resized, (ox, oy))
        canvas_im.save(out_path, format="PNG")
        return

    crop_rgba = bytearray(bw * bh * 4)
    for y in range(bh):
        s_off = ((min_y + y) * cw + min_x) * 4
        d_off = y * bw * 4
        crop_rgba[d_off : d_off + bw * 4] = rgba[s_off : s_off + bw * 4]

    tmp_crop = tmp_dir / "crop_rgba.png"
    tmp_resized = tmp_dir / "resized_rgba.png"
    write_rgba_png(tmp_crop, bw, bh, crop_rgba)
    resize_image_file(tmp_crop, tmp_resized, rw, rh)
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


def opaque_crop_and_resize(
    cw: int,
    ch: int,
    rgb: bytearray,
    target_size: int,
    kind: str,
    tmp_dir: Path,
    out_path: Path,
    blend_ratio: float = 0.18,
):
    """Peels stray outer frame lines, square-crops, optionally applies toroidal crossfade for terrain, and saves PNG."""
    cw, ch, rgb = peel_opaque_cell_borders(cw, ch, rgb)
    side = min(cw, ch)
    ox = (cw - side) // 2
    oy = int((ch - side) * (0.22 if kind == "portrait" else 0.5))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    if HAS_PIL:
        src_im = Image.frombytes("RGB", (cw, ch), bytes(rgb))
        sq_im = src_im.crop((ox, oy, ox + side, oy + side))
        if kind == "terrain":
            sq_im = toroidal_seamless_tile(sq_im, blend_ratio=blend_ratio)
        resized = sq_im.resize((target_size, target_size), Image.Resampling.LANCZOS)
        resized.save(out_path, format="PNG")
        return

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
    resize_image_file(tmp_in, out_path, target_size, target_size)
    tmp_in.unlink(missing_ok=True)


def find_raw_file(sheet_id: str):
    candidates = []
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = RAW_DIR / f"{sheet_id}{ext}"
        if p.exists() and p.stat().st_size > 1024:
            candidates.append(p)
    if not candidates:
        return None
    candidates.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return candidates[0]


def process_sheet(
    sheet: dict,
    tmp_dir: Path,
    overwrite_existing: bool,
    out_root: Path,
    cell_filter: set[int] | None,
    size_override: int | None,
    blend_ratio: float,
):
    raw_path = find_raw_file(sheet["id"])
    if not raw_path:
        print(f"[miss] {sheet['id']} (no raw file in {RAW_DIR})")
        return 0

    kind = sheet["kind"]
    out_dir = out_root / sheet["out_dir"]
    out_dir.mkdir(parents=True, exist_ok=True)

    if kind == "scene":
        out_path = out_dir / f"{sheet['out_name']}.png"
        if out_path.exists() and not overwrite_existing:
            print(f"[preserve] {sheet['out_dir']}/{sheet['out_name']}.png already exists")
            return 0
        resize_image_file(raw_path, out_path, sheet["width"], sheet["height"])
        print(f"[ok] {out_path} ({sheet['width']}x{sheet['height']})")
        return 1

    w, h, rgb = decode_to_rgb(raw_path, tmp_dir)
    if kind == "sprite":
        cells = detect_chroma_cells(w, h, rgb, sheet["cols"], sheet["rows"])
    else:
        cells = detect_opaque_cells(w, h, rgb, sheet["cols"], sheet["rows"])

    target_size = size_override if size_override else sheet["size"]
    count = 0
    preserved = 0
    for idx, item_id in enumerate(sheet["ids"]):
        if not item_id:
            continue
        if cell_filter is not None and idx not in cell_filter:
            continue
        out_path = out_dir / f"{item_id}.png"
        if out_path.exists() and not overwrite_existing:
            preserved += 1
            continue
        x0, y0, x1, y1 = cells[idx]
        cw, ch, cell_rgb = extract_sub_rgb(w, rgb, x0, y0, x1, y1)
        if kind == "sprite":
            chroma_cutout_and_fit(cw, ch, cell_rgb, target_size, tmp_dir, out_path)
        else:
            opaque_crop_and_resize(
                cw, ch, cell_rgb, target_size, kind, tmp_dir, out_path, blend_ratio=blend_ratio
            )
        count += 1

    extra = f" (preserved {preserved} existing)" if preserved else ""
    rel_disp = out_dir if out_root != ASSETS_DIR else f"public/assets/{sheet['out_dir']}/"
    print(f"[ok] {sheet['id']} -> {count} new PNGs ({target_size}px) in {rel_disp}{extra}")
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
    hero_battle_sprites = scan_ids("sprites/heroes")
    terrain_textures = scan_ids("terrain")
    map_objects = scan_ids("objects")
    town_panoramas = scan_ids("towns")
    combat_arenas = scan_ids("arenas")
    resource_icons = scan_ids("icons/resources")
    building_pngs = set(scan_ids("icons/buildings"))
    spell_icons = scan_ids("icons/spells")
    skill_icons = scan_ids("icons/skills")
    artifact_icons = scan_ids("icons/artifacts")

    building_map: dict[str, str] = {}
    for bid in sorted(building_pngs):
        building_map[bid] = f"/assets/icons/buildings/{bid}.png"
    for faction in ("castle", "necropolis", "rampart", "tower", "inferno"):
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
// Generated by scripts/process-assets-v6.py from verified PNG files under
// public/assets/. Every entry here is guaranteed to exist on disk (ZERO 404s).
// Do not edit manually; rerun `python3 scripts/process-assets-v6.py --manifest-only` to refresh.

{format_ts_set("ILLUSTRATED_HERO_PORTRAITS", hero_portraits)}

{format_ts_set("ILLUSTRATED_CREATURE_PORTRAITS", creature_portraits)}

{format_ts_set("ILLUSTRATED_CREATURE_SPRITES", creature_sprites)}

{format_ts_set("ILLUSTRATED_HERO_BATTLE_SPRITES", hero_battle_sprites)}

{format_ts_set("ILLUSTRATED_TERRAIN_TEXTURES", terrain_textures)}

{format_ts_set("ILLUSTRATED_MAP_OBJECTS", map_objects)}

{format_ts_set("ILLUSTRATED_TOWN_PANORAMAS", town_panoramas)}

{format_ts_set("ILLUSTRATED_COMBAT_ARENAS", combat_arenas)}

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
  heroBattleSprites: ILLUSTRATED_HERO_BATTLE_SPRITES,
  terrainTextures: ILLUSTRATED_TERRAIN_TEXTURES,
  mapObjects: ILLUSTRATED_MAP_OBJECTS,
  townPanoramas: ILLUSTRATED_TOWN_PANORAMAS,
  combatArenas: ILLUSTRATED_COMBAT_ARENAS,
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
        "heroBattleSprites": len(hero_battle_sprites),
        "terrainTextures": len(terrain_textures),
        "mapObjects": len(map_objects),
        "townPanoramas": len(town_panoramas),
        "combatArenas": len(combat_arenas),
        "resourceIcons": len(resource_icons),
        "buildingIconFiles": len(building_pngs),
        "buildingIconKeys": len(building_map),
        "spellIcons": len(spell_icons),
        "skillIcons": len(skill_icons),
        "artifactIcons": len(artifact_icons),
    }
    print("\n=== V6 ASSET MANIFEST GENERATED ===")
    for k, v in counts.items():
        print(f"  {k}: {v}")
    print(f"Wrote: {MANIFEST_PATH}")
    return counts


def main():
    parser = argparse.ArgumentParser(
        description="Process Chroniclz raw art sheets (from scripts/asset-sheets.json) and rebuild assetManifest.ts"
    )
    parser.add_argument("--only", type=str, default="", help="Comma-separated sheet IDs to process")
    parser.add_argument("--out-dir", type=str, default="", help="Staging output root (skips assetManifest.ts update)")
    parser.add_argument("--cells", type=str, default="", help="Comma-separated 0-based cell indices to process (e.g. 0,2)")
    parser.add_argument("--size", type=int, default=0, help="Override square output size in px (e.g. 512)")
    parser.add_argument("--blend-ratio", type=float, default=0.22, help="Toroidal seamless terrain crossfade ratio (default: 0.22)")
    parser.add_argument("--manifest-only", action="store_true", help="Only regenerate src/renderer/assetManifest.ts")
    parser.add_argument("--overwrite-existing", action="store_true", help="Allow overwriting already-existing PNGs")
    parser.add_argument("--cleanup", action="store_true", help="Delete public/assets/_raw_v6/ after processing")
    args = parser.parse_args()

    only_set = {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None
    cell_filter = None
    if args.cells.strip():
        cell_filter = {int(c.strip()) for c in args.cells.split(",") if c.strip()}
    out_root = Path(args.out_dir).resolve() if args.out_dir.strip() else ASSETS_DIR
    size_override = args.size if args.size > 0 else None

    if not args.manifest_only:
        targets = (
            [s for s in SHEETS if s["id"] in only_set]
            if only_set
            else [s for s in SHEETS if not s.get("opt_in_only")]
        )
        total_out = 0
        with tempfile.TemporaryDirectory(prefix="chroniclz_proc_") as td:
            tmp_dir = Path(td)
            for sheet in targets:
                total_out += process_sheet(
                    sheet,
                    tmp_dir,
                    args.overwrite_existing,
                    out_root=out_root,
                    cell_filter=cell_filter,
                    size_override=size_override,
                    blend_ratio=args.blend_ratio,
                )
        print(f"\nProcessed {total_out} output PNGs -> {out_root}")

    if not args.out_dir.strip() or args.manifest_only:
        generate_manifest()
    else:
        print("[staging] Skipped assetManifest.ts update because --out-dir was specified.")

    if args.cleanup and RAW_DIR.exists():
        shutil.rmtree(RAW_DIR)
        print(f"Removed raw directory: {RAW_DIR}")


if __name__ == "__main__":
    main()
