import { EgaoPlayer as Player } from "./core/player.ts";
import { EgaoRenderer as Renderer } from "./core/renderer.ts";
import {
  EgaoError as ErrorBase,
  EgaoWebGLUnsupportedError as WebGLError,
  bytesPerFrame as frameBytes,
  bytesPerRow as rowBytes,
  computeFitRect as fitRect,
  getPackedFrame as packedFrame,
  parseColor as color,
} from "./core/utils.ts";
import {
  packMonochromeFrame as packFrame,
  unpackMonochromeFrame as unpackFrame,
} from "./core/pack-bits.ts";
import {
  advanceTimeline as advance,
  createTimeline as timeline,
  frameAtElapsed as frameAt,
} from "./core/timing.ts";

export const EgaoPlayer = Player;
export type EgaoPlayer = InstanceType<typeof Player>;
export const EgaoRenderer = Renderer;
export type EgaoRenderer = InstanceType<typeof Renderer>;
export const EgaoError = ErrorBase;
export type EgaoError = InstanceType<typeof ErrorBase>;
export const EgaoWebGLUnsupportedError = WebGLError;
export type EgaoWebGLUnsupportedError = InstanceType<typeof WebGLError>;
export const bytesPerFrame = frameBytes;
export const bytesPerRow = rowBytes;
export const computeFitRect = fitRect;
export const getPackedFrame = packedFrame;
export const parseColor = color;
export const packMonochromeFrame = packFrame;
export const unpackMonochromeFrame = unpackFrame;
export const advanceTimeline = advance;
export const createTimeline = timeline;
export const frameAtElapsed = frameAt;

export type {
  EgaoAnimation,
  EgaoColor,
  EgaoDisplayEffects,
  EgaoFitMode,
  EgaoPlayerOptions,
  EgaoRendererOptions,
  PlayOptions,
} from "./core/types.ts";
