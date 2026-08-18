import type { EgaoAnimation, EgaoFitMode } from "../core/types.ts";

export type DitherMode = "none" | "ordered" | "floyd-steinberg";
export type ResizeFilter = "bilinear" | "nearest";

export interface ConvertGifOptions {
  name?: string;
  width?: number;
  height?: number;
  fit?: EgaoFitMode;
  threshold?: number;
  invert?: boolean;
  loop?: boolean;
  dither?: DitherMode;
  fps?: number;
  clampDelay?: boolean;
  filter?: ResizeFilter;
  background?: readonly [number, number, number, number];
}

export interface ConvertGifResult {
  animation: EgaoAnimation;
  sourceWidth: number;
  sourceHeight: number;
}

export interface DecodedGifFrame {
  width: number;
  height: number;
  left: number;
  top: number;
  delay: number;
  disposalType: number;
  rgba: Uint8ClampedArray;
}

export interface DecodedGif {
  width: number;
  height: number;
  frames: DecodedGifFrame[];
}

export interface EmitTypescriptOptions {
  name: string;
  importPath?: string;
}
