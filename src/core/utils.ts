import type { EgaoAnimation, EgaoColor, EgaoFitMode, FitRect } from "./types.ts";

export class EgaoWebGLUnsupportedError extends Error {
  override readonly name = "EgaoWebGLUnsupportedError";

  constructor(message = "WebGL2 is not available on this canvas.") {
    super(message);
  }
}

export class EgaoError extends Error {
  override readonly name = "EgaoError";
}

const CSS_COLOR_CACHE = new Map<string, readonly [number, number, number, number]>();

export function bytesPerRow(width: number): number {
  return Math.ceil(width / 8);
}

export function bytesPerFrame(width: number, height: number): number {
  return bytesPerRow(width) * height;
}

export function frameOffset(animation: EgaoAnimation, frameIndex: number): number {
  return frameIndex * animation.bytesPerFrame;
}

export function getPackedFrame(
  animation: EgaoAnimation,
  frameIndex: number,
): Uint8Array {
  const offset = frameOffset(animation, frameIndex);
  return animation.frames.subarray(offset, offset + animation.bytesPerFrame);
}

export function unpackBit(byte: number, x: number): boolean {
  const bitIndex = 7 - (x & 7);
  return (byte & (1 << bitIndex)) !== 0;
}

export function parseColor(color: EgaoColor): [number, number, number, number] {
  if (typeof color !== "string") {
    const [r, g, b, a = 1] = color;
    return [
      clamp01(r > 1 ? r / 255 : r),
      clamp01(g > 1 ? g / 255 : g),
      clamp01(b > 1 ? b / 255 : b),
      clamp01(a > 1 ? a / 255 : a),
    ];
  }

  const cached = CSS_COLOR_CACHE.get(color);
  if (cached) return [cached[0], cached[1], cached[2], cached[3]];

  const parsed = parseCssColor(color);
  CSS_COLOR_CACHE.set(color, parsed);
  return [parsed[0], parsed[1], parsed[2], parsed[3]];
}

function parseCssColor(input: string): [number, number, number, number] {
  const value = input.trim().toLowerCase();
  if (value === "transparent") return [0, 0, 0, 0];

  const named = NAMED_COLORS[value];
  if (named) return [...named];

  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      const a = hex.length === 4 ? Number.parseInt(hex[3]! + hex[3]!, 16) / 255 : 1;
      return [r / 255, g / 255, b / 255, a];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return [r / 255, g / 255, b / 255, a];
    }
  }

  const rgb = value.match(
    /^rgba?\(\s*([0-9.]+%?)\s*,\s*([0-9.]+%?)\s*,\s*([0-9.]+%?)(?:\s*,\s*([0-9.]+%?))?\s*\)$/,
  );
  if (rgb) {
    return [
      parseChannel(rgb[1]!),
      parseChannel(rgb[2]!),
      parseChannel(rgb[3]!),
      rgb[4] === undefined ? 1 : parseAlpha(rgb[4]),
    ];
  }

  throw new EgaoError(`Unsupported color value: ${input}`);
}

function parseChannel(raw: string): number {
  if (raw.endsWith("%")) return clamp01(Number.parseFloat(raw) / 100);
  return clamp01(Number.parseFloat(raw) / 255);
}

function parseAlpha(raw: string): number {
  if (raw.endsWith("%")) return clamp01(Number.parseFloat(raw) / 100);
  return clamp01(Number.parseFloat(raw));
}

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function computeFitRect(
  canvasWidth: number,
  canvasHeight: number,
  logicalWidth: number,
  logicalHeight: number,
  fit: EgaoFitMode,
): FitRect {
  if (canvasWidth <= 0 || canvasHeight <= 0 || logicalWidth <= 0 || logicalHeight <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  if (fit === "stretch") {
    return { x: 0, y: 0, width: canvasWidth, height: canvasHeight };
  }

  const canvasAspect = canvasWidth / canvasHeight;
  const logicalAspect = logicalWidth / logicalHeight;
  let width: number;
  let height: number;

  if (fit === "cover") {
    if (canvasAspect > logicalAspect) {
      width = canvasWidth;
      height = canvasWidth / logicalAspect;
    } else {
      height = canvasHeight;
      width = canvasHeight * logicalAspect;
    }
  } else {
    if (canvasAspect > logicalAspect) {
      height = canvasHeight;
      width = canvasHeight * logicalAspect;
    } else {
      width = canvasWidth;
      height = canvasWidth / logicalAspect;
    }
  }

  return {
    x: (canvasWidth - width) / 2,
    y: (canvasHeight - height) / 2,
    width,
    height,
  };
}

export function prefersReducedMotion(
  query: { matches: boolean } | null | undefined = globalThis.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ),
): boolean {
  return Boolean(query?.matches);
}

const NAMED_COLORS: Record<string, [number, number, number, number]> = {
  black: [0, 0, 0, 1],
  white: [1, 1, 1, 1],
  red: [1, 0, 0, 1],
  green: [0, 128 / 255, 0, 1],
  blue: [0, 0, 1, 1],
  yellow: [1, 1, 0, 1],
  cyan: [0, 1, 1, 1],
  magenta: [1, 0, 1, 1],
  orange: [1, 165 / 255, 0, 1],
  gray: [128 / 255, 128 / 255, 128 / 255, 1],
  grey: [128 / 255, 128 / 255, 128 / 255, 1],
};
