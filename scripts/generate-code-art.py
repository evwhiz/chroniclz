#!/usr/bin/env python3
"""
Chroniclz — Deterministic Code-Based Adventure Map Art Generator
================================================================
Renders 62 cohesive, modern 2.5D isometric painterly assets (4 seamless
terrains + 58 adventure map objects/obstacles/pickups/mines/shrines/landmarks)
100% with code via Playwright + headless Chromium (/usr/bin/google-chrome).
No nano banana / no external image APIs / no chroma-key / zero pink halos.

Outputs 512x512 supersampled renders downsampled with Lanczos to crisp
256x256 PNGs directly into public/assets/terrain/ and public/assets/objects/.

Usage:
  python3 scripts/generate-code-art.py
  python3 scripts/generate-code-art.py --only=resource_mercury,garrison,tavern
"""
import argparse
from io import BytesIO
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "scripts" / "code-art-template.html"
TERRAIN_DIR = ROOT / "public" / "assets" / "terrain"
OBJECTS_DIR = ROOT / "public" / "assets" / "objects"

# Optional category-tuned visual fill ratios so pickups, shrines, mines, trees
# and mountains share cohesive footprint proportions before AdventureCanvas scaling.
FILL_PCT = {
    "resource_": 0.80,
    "artifact_": 0.86,
    "treasure_chest": 0.80,
    "sea_chest": 0.80,
    "campfire": 0.82,
    "flotsam": 0.78,
    "buoy": 0.84,
    "signpost": 0.86,
    "shrine": 0.88,
    "obelisk": 0.90,
    "learning_stone": 0.86,
    "monolith_": 0.88,
    "subterranean_gate": 0.90,
    "star_axis": 0.88,
    "mine_": 0.90,
    "tree_": 0.90,
    "mountain_": 0.92,
    "lava_crater": 0.86,
    "snow_crystal": 0.88,
    "reef": 0.88,
}


def get_fill_pct(name: str) -> float:
    for prefix, val in FILL_PCT.items():
        if name.startswith(prefix):
            return val
    return 0.88


def fit_object_baseline(img: Image.Image, size: int = 256, fill_pct: float = 0.88, pad_bottom_pct: float = 0.05) -> Image.Image:
    rgba = img.convert("RGBA")
    bbox = rgba.getbbox()
    if not bbox:
        return Image.new("RGBA", (size, size), (0, 0, 0, 0))
    crop = rgba.crop(bbox)
    cw, ch = crop.size
    max_dim = int(size * fill_pct)
    scale = min(max_dim / max(cw, 1), max_dim / max(ch, 1))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = (size - nw) // 2
    oy = size - nh - int(size * pad_bottom_pct)
    out.paste(resized, (ox, max(0, oy)), resized)
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", type=str, default="", help="Comma-separated asset names to regenerate")
    args = parser.parse_args()
    only = {s.strip() for s in args.only.split(",") if s.strip()}

    TERRAIN_DIR.mkdir(parents=True, exist_ok=True)
    OBJECTS_DIR.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            args=["--no-sandbox", "--disable-gpu"],
        )
        page = browser.new_page(viewport={"width": 512, "height": 512}, device_scale_factor=1)
        page.goto(TEMPLATE.as_uri(), wait_until="load")

        all_names: list[str] = page.evaluate("() => window.__LIST_ASSETS__()")
        targets = [n for n in all_names if not only or n in only]
        print(f"Rendering {len(targets)} code-generated assets...")

        for name in targets:
            page.evaluate("(n) => window.__RENDER_ASSET__(n)", name)
            is_terrain = name.startswith("terrain_")
            raw = page.screenshot(omit_background=not is_terrain)
            im = Image.open(BytesIO(raw))

            if is_terrain:
                tname = name.removeprefix("terrain_")
                out_path = TERRAIN_DIR / f"{tname}.png"
                im.convert("RGB").resize((256, 256), Image.Resampling.LANCZOS).save(out_path, "PNG")
                print(f"  [terrain] {out_path.name}")
            else:
                out_path = OBJECTS_DIR / f"{name}.png"
                fit = fit_object_baseline(im, size=256, fill_pct=get_fill_pct(name), pad_bottom_pct=0.05)
                fit.save(out_path, "PNG")
                print(f"  [object]  {out_path.name}")

        browser.close()
    print(f"Done! Rendered {len(targets)} assets with code.")


if __name__ == "__main__":
    main()
