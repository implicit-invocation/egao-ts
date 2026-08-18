import { packMonochromeFrame } from "../core/pack-bits.ts";
import { EgaoError } from "../core/utils.ts";
import type { DitherMode, ResizeFilter } from "./types.ts";
import type { EgaoFitMode } from "../core/types.ts";

const LUMA_R = 0.2126;
const LUMA_G = 0.7152;
const LUMA_B = 0.0722;

const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

export function resizeRgba(
  source: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  fit: EgaoFitMode,
  filter: ResizeFilter = "bilinear",
  background: readonly [number, number, number, number] = [0, 0, 0, 0],
): Uint8ClampedArray {
  if (targetWidth <= 0 || targetHeight <= 0) {
    throw new EgaoError("Target dimensions must be positive.");
  }

  const dest = new Uint8ClampedArray(targetWidth * targetHeight * 4);
  fillRgba(dest, background);

  let drawWidth = targetWidth;
  let drawHeight = targetHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (fit === "contain") {
    const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
    drawWidth = Math.max(1, Math.round(sourceWidth * scale));
    drawHeight = Math.max(1, Math.round(sourceHeight * scale));
    offsetX = Math.floor((targetWidth - drawWidth) / 2);
    offsetY = Math.floor((targetHeight - drawHeight) / 2);
  } else if (fit === "cover") {
    const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
    drawWidth = Math.max(1, Math.round(sourceWidth * scale));
    drawHeight = Math.max(1, Math.round(sourceHeight * scale));
    offsetX = Math.floor((targetWidth - drawWidth) / 2);
    offsetY = Math.floor((targetHeight - drawHeight) / 2);
  }

  const scaleX = sourceWidth / drawWidth;
  const scaleY = sourceHeight / drawHeight;
  const useArea = filter !== "nearest" && (scaleX > 1.25 || scaleY > 1.25);

  for (let y = 0; y < targetHeight; y++) {
    for (let x = 0; x < targetWidth; x++) {
      if (x < offsetX || y < offsetY || x >= offsetX + drawWidth || y >= offsetY + drawHeight) {
        continue;
      }
      const sample = sampleResized(
        source,
        sourceWidth,
        sourceHeight,
        x - offsetX,
        y - offsetY,
        scaleX,
        scaleY,
        filter,
        useArea,
      );
      dest.set(sample, (y * targetWidth + x) * 4);
    }
  }

  return dest;
}

export function rgbaToLuminance(
  rgba: Uint8ClampedArray,
  background: readonly [number, number, number, number] = [0, 0, 0, 255],
): Float32Array {
  const pixels = rgba.length / 4;
  const out = new Float32Array(pixels);
  const br = background[0];
  const bg = background[1];
  const bb = background[2];
  const ba = (background[3] ?? 255) / 255;

  for (let i = 0; i < pixels; i++) {
    const o = i * 4;
    const sr = rgba[o] ?? 0;
    const sg = rgba[o + 1] ?? 0;
    const sb = rgba[o + 2] ?? 0;
    const sa = (rgba[o + 3] ?? 0) / 255;
    const a = sa + ba * (1 - sa);
    const r = a === 0 ? 0 : (sr * sa + br * ba * (1 - sa)) / a;
    const g = a === 0 ? 0 : (sg * sa + bg * ba * (1 - sa)) / a;
    const b = a === 0 ? 0 : (sb * sa + bb * ba * (1 - sa)) / a;
    out[i] = LUMA_R * r + LUMA_G * g + LUMA_B * b;
  }
  return out;
}

export function thresholdLuminance(
  luminance: Float32Array,
  width: number,
  height: number,
  threshold = 128,
  invert = false,
  dither: DitherMode = "none",
): Uint8Array {
  if (dither === "floyd-steinberg") {
    return floydSteinberg(luminance, width, height, threshold, invert);
  }

  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let value = luminance[i] ?? 0;
      if (dither === "ordered") {
        const bias = ((BAYER_4[y & 3]![x & 3]! + 0.5) / 16 - 0.5) * (255 / 16);
        value += bias;
      }
      let on = value >= threshold;
      if (invert) on = !on;
      out[i] = on ? 1 : 0;
    }
  }
  return out;
}

export function convertRgbaFrameToPacked(
  rgba: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  options: {
    fit?: EgaoFitMode;
    filter?: ResizeFilter;
    threshold?: number;
    invert?: boolean;
    dither?: DitherMode;
    background?: readonly [number, number, number, number];
  } = {},
): Uint8Array {
  const resized = resizeRgba(
    rgba,
    sourceWidth,
    sourceHeight,
    targetWidth,
    targetHeight,
    options.fit ?? "contain",
    options.filter ?? "bilinear",
    options.background ?? [0, 0, 0, 0],
  );
  const luma = rgbaToLuminance(resized, [0, 0, 0, 255]);
  const bits = thresholdLuminance(
    luma,
    targetWidth,
    targetHeight,
    options.threshold ?? 128,
    options.invert ?? false,
    options.dither ?? "none",
  );
  return packMonochromeFrame(bits, targetWidth, targetHeight);
}

function floydSteinberg(
  luminance: Float32Array,
  width: number,
  height: number,
  threshold: number,
  invert: boolean,
): Uint8Array {
  const buffer = Float32Array.from(luminance);
  const out = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const old = buffer[i] ?? 0;
      let on = old >= threshold;
      if (invert) on = !on;
      const next = on ? 255 : 0;
      out[i] = on ? 1 : 0;
      const err = old - next;
      if (x + 1 < width) buffer[i + 1] = (buffer[i + 1] ?? 0) + err * (7 / 16);
      if (y + 1 < height) {
        if (x > 0) buffer[i + width - 1] = (buffer[i + width - 1] ?? 0) + err * (3 / 16);
        buffer[i + width] = (buffer[i + width] ?? 0) + err * (5 / 16);
        if (x + 1 < width) buffer[i + width + 1] = (buffer[i + width + 1] ?? 0) + err * (1 / 16);
      }
    }
  }

  return out;
}

function fillRgba(
  dest: Uint8ClampedArray,
  background: readonly [number, number, number, number],
): void {
  for (let i = 0; i < dest.length; i += 4) {
    dest[i] = background[0];
    dest[i + 1] = background[1];
    dest[i + 2] = background[2];
    dest[i + 3] = background[3] ?? 0;
  }
}

function sampleResized(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  destX: number,
  destY: number,
  scaleX: number,
  scaleY: number,
  filter: ResizeFilter,
  useArea: boolean,
): [number, number, number, number] {
  if (filter === "nearest") {
    return sampleNearest(
      source,
      width,
      height,
      (destX + 0.5) * scaleX - 0.5,
      (destY + 0.5) * scaleY - 0.5,
    );
  }
  if (useArea) {
    return sampleArea(source, width, height, destX * scaleX, destY * scaleY, (destX + 1) * scaleX, (destY + 1) * scaleY);
  }
  return sampleBilinear(
    source,
    width,
    height,
    (destX + 0.5) * scaleX - 0.5,
    (destY + 0.5) * scaleY - 0.5,
  );
}

function sampleArea(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): [number, number, number, number] {
  const left = clamp(Math.min(x0, x1), 0, width);
  const right = clamp(Math.max(x0, x1), 0, width);
  const top = clamp(Math.min(y0, y1), 0, height);
  const bottom = clamp(Math.max(y0, y1), 0, height);
  if (right <= left || bottom <= top) return [0, 0, 0, 0];

  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  let weight = 0;
  const ix0 = Math.floor(left);
  const ix1 = Math.ceil(right) - 1;
  const iy0 = Math.floor(top);
  const iy1 = Math.ceil(bottom) - 1;

  for (let iy = iy0; iy <= iy1; iy++) {
    const yLo = Math.max(top, iy);
    const yHi = Math.min(bottom, iy + 1);
    const wy = yHi - yLo;
    if (wy <= 0) continue;
    for (let ix = ix0; ix <= ix1; ix++) {
      const xLo = Math.max(left, ix);
      const xHi = Math.min(right, ix + 1);
      const w = (xHi - xLo) * wy;
      if (w <= 0) continue;
      const sample = sampleRaw(source, width, height, ix, iy);
      r += sample[0] * w;
      g += sample[1] * w;
      b += sample[2] * w;
      a += sample[3] * w;
      weight += w;
    }
  }

  if (weight <= 0) return [0, 0, 0, 0];
  return [r / weight, g / weight, b / weight, a / weight];
}

function sampleNearest(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
): [number, number, number, number] {
  const sx = clamp(Math.round(x), 0, width - 1);
  const sy = clamp(Math.round(y), 0, height - 1);
  const i = (sy * width + sx) * 4;
  return [source[i] ?? 0, source[i + 1] ?? 0, source[i + 2] ?? 0, source[i + 3] ?? 0];
}

function sampleBilinear(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
): [number, number, number, number] {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const tx = x - x0;
  const ty = y - y0;
  const c00 = sampleRaw(source, width, height, x0, y0);
  const c10 = sampleRaw(source, width, height, x1, y0);
  const c01 = sampleRaw(source, width, height, x0, y1);
  const c11 = sampleRaw(source, width, height, x1, y1);
  return [
    lerp(lerp(c00[0], c10[0], tx), lerp(c01[0], c11[0], tx), ty),
    lerp(lerp(c00[1], c10[1], tx), lerp(c01[1], c11[1], tx), ty),
    lerp(lerp(c00[2], c10[2], tx), lerp(c01[2], c11[2], tx), ty),
    lerp(lerp(c00[3], c10[3], tx), lerp(c01[3], c11[3], tx), ty),
  ];
}

function sampleRaw(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
): [number, number, number, number] {
  if (x < 0 || y < 0 || x >= width || y >= height) return [0, 0, 0, 0];
  const i = (y * width + x) * 4;
  return [source[i] ?? 0, source[i + 1] ?? 0, source[i + 2] ?? 0, source[i + 3] ?? 0];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
