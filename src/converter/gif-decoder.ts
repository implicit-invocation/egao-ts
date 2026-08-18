import { decompressFrames, parseGIF } from "gifuct-js";
import { EgaoError } from "../core/utils.ts";
import type { DecodedGif, DecodedGifFrame } from "./types.ts";

const DISPOSAL_RESTORE_BACKGROUND = 2;
const DISPOSAL_RESTORE_PREVIOUS = 3;

export interface GifPatchFrame {
  left: number;
  top: number;
  width: number;
  height: number;
  delay: number;
  disposalType: number;
  patch: Uint8ClampedArray;
}

export function decodeGif(buffer: ArrayBuffer): DecodedGif {
  const parsed = parseGIF(buffer);
  const width = parsed.lsd.width;
  const height = parsed.lsd.height;
  if (width <= 0 || height <= 0) {
    throw new EgaoError("GIF has invalid dimensions.");
  }

  const rawFrames = decompressFrames(parsed, true);
  if (rawFrames.length === 0) {
    throw new EgaoError("GIF contains no frames.");
  }

  return {
    width,
    height,
    frames: composeGifFrames(
      width,
      height,
      rawFrames.map((frame) => ({
        left: frame.dims.left,
        top: frame.dims.top,
        width: frame.dims.width,
        height: frame.dims.height,
        delay: Math.max(0, frame.delay || 0),
        disposalType: frame.disposalType ?? 0,
        patch: frame.patch,
      })),
    ),
  };
}

export function composeGifFrames(
  width: number,
  height: number,
  frames: readonly GifPatchFrame[],
): DecodedGifFrame[] {
  const canvas = new Uint8ClampedArray(width * height * 4);
  const previous = new Uint8ClampedArray(width * height * 4);
  const composed: DecodedGifFrame[] = [];

  for (const frame of frames) {
    previous.set(canvas);
    blitPatch(canvas, width, height, frame);

    composed.push({
      width,
      height,
      left: frame.left,
      top: frame.top,
      delay: frame.delay,
      disposalType: frame.disposalType,
      rgba: new Uint8ClampedArray(canvas),
    });

    if (frame.disposalType === DISPOSAL_RESTORE_BACKGROUND) {
      clearRect(canvas, width, frame.left, frame.top, frame.width, frame.height);
    } else if (frame.disposalType === DISPOSAL_RESTORE_PREVIOUS) {
      canvas.set(previous);
    }
  }

  return composed;
}

function blitPatch(
  canvas: Uint8ClampedArray,
  canvasWidth: number,
  canvasHeight: number,
  frame: GifPatchFrame,
): void {
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const src = (y * frame.width + x) * 4;
      const alpha = frame.patch[src + 3] ?? 0;
      if (alpha === 0) continue;
      const dx = frame.left + x;
      const dy = frame.top + y;
      if (dx < 0 || dy < 0 || dx >= canvasWidth || dy >= canvasHeight) continue;
      const dst = (dy * canvasWidth + dx) * 4;
      canvas[dst] = frame.patch[src] ?? 0;
      canvas[dst + 1] = frame.patch[src + 1] ?? 0;
      canvas[dst + 2] = frame.patch[src + 2] ?? 0;
      canvas[dst + 3] = alpha;
    }
  }
}

function clearRect(
  canvas: Uint8ClampedArray,
  canvasWidth: number,
  left: number,
  top: number,
  width: number,
  height: number,
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = left + x;
      const dy = top + y;
      const dst = (dy * canvasWidth + dx) * 4;
      canvas[dst] = 0;
      canvas[dst + 1] = 0;
      canvas[dst + 2] = 0;
      canvas[dst + 3] = 0;
    }
  }
}
