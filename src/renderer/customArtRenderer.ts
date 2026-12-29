// =============================================================================
// Custom Art Asset Renderer — SVG/Recipe/Image Data URL -> PixiJS Texture Cache
// =============================================================================

import { Texture } from 'pixi.js';
import type { CustomArtAsset } from '../core';
import {
  createSvgDataUrl,
  isValidImageDataUrl,
  renderRecipeToSvg,
  sanitizeSvgMarkup,
} from '../factionBuilder/proceduralArt';

const customTextureCache = new Map<string, Texture>();
const customTexturePending = new Map<string, Promise<Texture>>();

export function customArtToDataUrl(asset: CustomArtAsset | undefined | null): string | null {
  if (!asset) return null;
  if (asset.format === 'image_data_url' && isValidImageDataUrl(asset.dataUrl)) {
    return asset.dataUrl;
  }
  if (asset.format === 'canvas_recipe' && asset.recipe?.layers?.length) {
    const svg = sanitizeSvgMarkup(
      renderRecipeToSvg(asset.recipe, asset.width || 256, asset.height || 256),
      asset.width || 256,
      asset.height || 256,
    );
    if (svg) return createSvgDataUrl(svg);
  }
  if (asset.svg) {
    const svg = sanitizeSvgMarkup(asset.svg, asset.width || 256, asset.height || 256);
    if (svg) return createSvgDataUrl(svg);
  }
  return null;
}

export function getCachedCustomArtTexture(cacheKey: string): Texture | undefined {
  return customTextureCache.get(cacheKey);
}

export async function loadCustomArtTexture(
  cacheKey: string,
  assetOrUrl: CustomArtAsset | string,
  targetW = 256,
  targetH = 256,
): Promise<Texture> {
  const cached = customTextureCache.get(cacheKey);
  if (cached) return cached;

  const inflight = customTexturePending.get(cacheKey);
  if (inflight) return inflight;

  const dataUrl =
    typeof assetOrUrl === 'string' ? assetOrUrl : customArtToDataUrl(assetOrUrl);
  if (!dataUrl || typeof Image === 'undefined' || typeof document === 'undefined') {
    return Texture.EMPTY;
  }

  const wRaw = typeof assetOrUrl === 'string' ? targetW : assetOrUrl.width || targetW;
  const hRaw = typeof assetOrUrl === 'string' ? targetH : assetOrUrl.height || targetH;
  const scale = Math.min(1, 1536 / Math.max(1, wRaw, hRaw));
  const w = Math.max(1, Math.round(wRaw * scale));
  const h = Math.max(1, Math.round(hRaw * scale));

  const promise = new Promise<Texture>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(Texture.EMPTY);
        ctx.drawImage(img, 0, 0, w, h);
        const tex = Texture.from(canvas);
        customTextureCache.set(cacheKey, tex);
        resolve(tex);
      } catch {
        resolve(Texture.EMPTY);
      }
    };
    img.onerror = () => resolve(Texture.EMPTY);
    img.src = dataUrl;
  });

  customTexturePending.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    customTexturePending.delete(cacheKey);
  }
}

export function clearCustomArtTextures(prefix?: string): void {
  for (const [key, tex] of Array.from(customTextureCache.entries())) {
    if (!prefix || key.startsWith(prefix)) {
      try {
        tex.destroy(true);
      } catch {
        // Ignore already-destroyed textures
      }
      customTextureCache.delete(key);
    }
  }
}
