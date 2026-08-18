export type EgaoColor = string | readonly [number, number, number, number];

export type EgaoFitMode = "contain" | "cover" | "stretch";

export interface EgaoAnimation {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly frameCount: number;
  readonly bytesPerRow: number;
  readonly bytesPerFrame: number;
  readonly delays: Uint16Array;
  readonly frames: Uint8Array;
  readonly loop: boolean;
}

export interface EgaoDisplayEffects {
  brightness?: number;
  glow?: number;
  scanlines?: number;
  vignette?: number;
}

export interface EgaoRendererOptions {
  canvas: HTMLCanvasElement;
  foreground?: EgaoColor;
  background?: EgaoColor;
  fit?: EgaoFitMode;
  devicePixelRatio?: number | "auto";
  effects?: EgaoDisplayEffects;
}

export interface EgaoPlayerOptions extends EgaoRendererOptions {
  autoplay?: boolean;
  respectReducedMotion?: boolean;
}

export interface PlayOptions {
  loop?: boolean;
  restart?: boolean;
  onComplete?: () => void;
}

export interface FitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
