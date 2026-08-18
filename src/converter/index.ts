import { bytesPerFrame, bytesPerRow, EgaoError } from "../core/utils.ts";
import {
  emitTypescriptModule as emitTypescriptModuleImpl,
  sanitizeIdentifier as sanitizeIdentifierImpl,
} from "./emit-typescript.ts";
import {
  composeGifFrames as composeGifFramesImpl,
  decodeGif as decodeGifImpl,
} from "./gif-decoder.ts";
import {
  convertRgbaFrameToPacked as convertRgbaFrameToPackedImpl,
  resizeRgba as resizeRgbaImpl,
  rgbaToLuminance as rgbaToLuminanceImpl,
  thresholdLuminance as thresholdLuminanceImpl,
} from "./monochrome.ts";
import type { ConvertGifOptions, ConvertGifResult } from "./types.ts";
import type { EgaoAnimation } from "../core/types.ts";

const MAX_DELAY = 65535;

export const emitTypescriptModule = emitTypescriptModuleImpl;
export const sanitizeIdentifier = sanitizeIdentifierImpl;
export const composeGifFrames = composeGifFramesImpl;
export const decodeGif = decodeGifImpl;
export const convertRgbaFrameToPacked = convertRgbaFrameToPackedImpl;
export const resizeRgba = resizeRgbaImpl;
export const rgbaToLuminance = rgbaToLuminanceImpl;
export const thresholdLuminance = thresholdLuminanceImpl;
export type { ConvertGifOptions, ConvertGifResult, DitherMode } from "./types.ts";

export function convertGifToAnimation(
  buffer: ArrayBuffer,
  options: ConvertGifOptions = {},
): ConvertGifResult {
  const decoded = decodeGifImpl(buffer);
  const width = options.width ?? decoded.width;
  const height = options.height ?? decoded.height;
  if (width <= 0 || height <= 0) {
    throw new EgaoError("Converted animation dimensions must be positive.");
  }

  const name = options.name ?? "animation";
  const loop = options.loop ?? true;
  const rowBytes = bytesPerRow(width);
  const frameBytes = bytesPerFrame(width, height);
  const frames = new Uint8Array(frameBytes * decoded.frames.length);
  const delays = new Uint16Array(decoded.frames.length);

  decoded.frames.forEach((frame, index) => {
    const packed = convertRgbaFrameToPackedImpl(
      frame.rgba,
      decoded.width,
      decoded.height,
      width,
      height,
      {
        fit: options.fit ?? "contain",
        filter: options.filter ?? "bilinear",
        threshold: options.threshold ?? 128,
        invert: options.invert ?? false,
        dither: options.dither ?? "none",
      },
    );
    frames.set(packed, index * frameBytes);
    delays[index] = normalizeDelay(frame.delay, options.fps, options.clampDelay ?? false);
  });

  const animation: EgaoAnimation = {
    name,
    width,
    height,
    frameCount: decoded.frames.length,
    bytesPerRow: rowBytes,
    bytesPerFrame: frameBytes,
    delays,
    frames,
    loop,
  };

  return {
    animation,
    sourceWidth: decoded.width,
    sourceHeight: decoded.height,
  };
}

export function convertGifFileToTypescript(
  buffer: ArrayBuffer,
  options: ConvertGifOptions & { name: string; importPath?: string },
): { source: string; animation: EgaoAnimation } {
  const { animation } = convertGifToAnimation(buffer, options);
  return {
    animation,
    source: emitTypescriptModuleImpl(animation, {
      name: options.name,
      importPath: options.importPath,
    }),
  };
}

function normalizeDelay(delay: number, fps: number | undefined, clampDelay: boolean): number {
  let value = fps && fps > 0 ? Math.round(1000 / fps) : delay;
  if (value <= 0) value = 100;
  if (value > MAX_DELAY) {
    if (!clampDelay) {
      throw new EgaoError(
        `Frame delay ${value}ms exceeds Uint16 max (${MAX_DELAY}). Pass --clamp-delay to clamp.`,
      );
    }
    return MAX_DELAY;
  }
  return value;
}

export function identifierFromFilename(filename: string): string {
  return sanitizeIdentifierImpl(filename);
}
