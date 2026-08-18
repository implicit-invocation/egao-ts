import { EgaoRenderer } from "./renderer.ts";
import {
  advanceTimeline,
  createTimeline,
  defaultClock,
  type AnimationClock,
  type TimelineState,
} from "./timing.ts";
import type {
  EgaoAnimation,
  EgaoColor,
  EgaoPlayerOptions,
  PlayOptions,
} from "./types.ts";
import { EgaoError, getPackedFrame, prefersReducedMotion } from "./utils.ts";

export interface EgaoFrameSink {
  setAnimationGeometry(width: number, height: number): void;
  drawPackedFrame(frame: Uint8Array, width: number, height: number): void;
  setColors(foreground: EgaoColor, background: EgaoColor): void;
  resize(): void;
  destroy(): void;
}

export interface EgaoPlayerInternalOptions extends Omit<EgaoPlayerOptions, "canvas"> {
  canvas?: HTMLCanvasElement;
  renderer?: EgaoFrameSink;
  clock?: AnimationClock;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (handle: number) => void;
  hidden?: () => boolean;
  reducedMotion?: boolean;
}

export class EgaoPlayer {
  private readonly renderer: EgaoFrameSink;
  private readonly clock: AnimationClock;
  private readonly requestFrame: (callback: FrameRequestCallback) => number;
  private readonly cancelFrame: (handle: number) => void;
  private readonly hidden: () => boolean;
  private readonly autoplay: boolean;
  private readonly respectReducedMotion: boolean;
  private readonly reducedMotionOverride?: boolean;
  private animation: EgaoAnimation | null = null;
  private timeline: TimelineState | null = null;
  private onComplete: (() => void) | null = null;
  private raf = 0;
  private visibilityHandler: (() => void) | null = null;

  constructor(options: EgaoPlayerInternalOptions) {
    if (options.renderer) {
      this.renderer = options.renderer;
    } else if (options.canvas) {
      this.renderer = new EgaoRenderer({
        canvas: options.canvas,
        foreground: options.foreground,
        background: options.background,
        fit: options.fit,
        devicePixelRatio: options.devicePixelRatio,
        effects: options.effects,
      });
    } else {
      throw new EgaoError("EgaoPlayer requires a canvas or renderer.");
    }

    this.clock = options.clock ?? defaultClock;
    this.requestFrame =
      options.requestFrame ??
      ((callback) =>
        typeof requestAnimationFrame === "function"
          ? requestAnimationFrame(callback)
          : (setTimeout(() => callback(this.clock.now()), 16) as unknown as number));
    this.cancelFrame =
      options.cancelFrame ??
      ((handle) => {
        if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
        else clearTimeout(handle);
      });
    this.hidden =
      options.hidden ??
      (() =>
        typeof document !== "undefined" ? document.visibilityState === "hidden" : false);
    this.autoplay = options.autoplay ?? false;
    this.respectReducedMotion = options.respectReducedMotion ?? false;
    this.reducedMotionOverride = options.reducedMotion;

    if (typeof document !== "undefined") {
      this.visibilityHandler = () => {
        if (this.hidden()) {
          this.stopLoop();
        } else if (this.timeline?.playing) {
          this.resynchronize();
          this.startLoop();
        }
      };
      document.addEventListener("visibilitychange", this.visibilityHandler);
    }
  }

  load(animation: EgaoAnimation): void {
    this.validate(animation);
    this.animation = animation;
    this.renderer.setAnimationGeometry(animation.width, animation.height);
    this.timeline = createTimeline(animation.delays, {
      loop: animation.loop,
      now: this.clock.now(),
      frameIndex: 0,
    });
    this.drawCurrent();
    if (this.autoplay && !this.timeline.playing) {
      this.play(undefined, { loop: animation.loop, restart: true });
    }
  }

  play(animation?: EgaoAnimation, options: PlayOptions = {}): void {
    if (animation) this.load(animation);
    if (!this.animation || !this.timeline) {
      throw new EgaoError("No animation loaded.");
    }

    const loop = options.loop ?? this.animation.loop;
    const restart = options.restart ?? true;
    this.onComplete = options.onComplete ?? null;
    this.timeline.loop = loop;
    this.timeline.completed = false;

    const reduced =
      this.respectReducedMotion &&
      (this.reducedMotionOverride ?? prefersReducedMotion()) &&
      loop &&
      !options.onComplete;
    if (reduced) {
      this.timeline.playing = false;
      this.timeline.frameIndex = 0;
      this.drawCurrent();
      this.stopLoop();
      return;
    }

    if (restart) {
      this.timeline.frameIndex = 0;
      this.timeline.elapsedInLoop = 0;
    }
    this.timeline.playing = true;
    this.timeline.nextFrameAt =
      this.clock.now() + Math.max(1, this.animation.delays[this.timeline.frameIndex] ?? 0);
    this.drawCurrent();
    this.startLoop();
  }

  pause(): void {
    if (!this.timeline) return;
    this.timeline.playing = false;
    this.stopLoop();
  }

  resume(): void {
    if (!this.animation || !this.timeline || this.timeline.completed) return;
    this.timeline.playing = true;
    this.resynchronize();
    this.startLoop();
  }

  stop(): void {
    if (this.timeline) {
      this.timeline.playing = false;
      this.timeline.completed = false;
      this.timeline.frameIndex = 0;
      this.timeline.elapsedInLoop = 0;
    }
    this.stopLoop();
    if (this.animation) this.drawCurrent();
  }

  seekFrame(frameIndex: number): void {
    if (!this.animation || !this.timeline) return;
    const max = this.animation.frameCount - 1;
    const next = Math.max(0, Math.min(max, Math.floor(frameIndex)));
    this.timeline.frameIndex = next;
    this.timeline.completed = false;
    this.resynchronize();
    this.drawCurrent();
  }

  get currentAnimation(): EgaoAnimation | null {
    return this.animation;
  }

  get currentFrame(): number {
    return this.timeline?.frameIndex ?? 0;
  }

  get playing(): boolean {
    return Boolean(this.timeline?.playing);
  }

  setColors(foreground: EgaoColor, background: EgaoColor): void {
    this.renderer.setColors(foreground, background);
  }

  resize(): void {
    this.renderer.resize();
  }

  destroy(): void {
    this.stopLoop();
    if (this.visibilityHandler && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
    }
    this.renderer.destroy();
    this.animation = null;
    this.timeline = null;
  }

  private tick = (): void => {
    this.raf = 0;
    if (!this.animation || !this.timeline || !this.timeline.playing) return;
    if (this.hidden()) return;

    const result = advanceTimeline(this.timeline, this.animation.delays, this.clock.now());
    if (result.frameChanged) this.drawCurrent();
    if (result.completed) {
      this.stopLoop();
      this.onComplete?.();
      return;
    }
    this.startLoop();
  };

  private startLoop(): void {
    if (this.raf || !this.timeline?.playing) return;
    this.raf = this.requestFrame(this.tick);
  }

  private stopLoop(): void {
    if (!this.raf) return;
    this.cancelFrame(this.raf);
    this.raf = 0;
  }

  private resynchronize(): void {
    if (!this.animation || !this.timeline) return;
    const delay = Math.max(1, this.animation.delays[this.timeline.frameIndex] ?? 0);
    this.timeline.nextFrameAt = this.clock.now() + delay;
  }

  private drawCurrent(): void {
    if (!this.animation || !this.timeline) return;
    const frame = getPackedFrame(this.animation, this.timeline.frameIndex);
    this.renderer.drawPackedFrame(frame, this.animation.width, this.animation.height);
  }

  private validate(animation: EgaoAnimation): void {
    if (animation.width <= 0 || animation.height <= 0) {
      throw new EgaoError("Animation dimensions must be positive.");
    }
    if (animation.frameCount <= 0) {
      throw new EgaoError("Animation must contain at least one frame.");
    }
    if (animation.delays.length !== animation.frameCount) {
      throw new EgaoError("Animation delays must match frameCount.");
    }
    if (animation.frames.length < animation.bytesPerFrame * animation.frameCount) {
      throw new EgaoError("Animation frame buffer is smaller than expected.");
    }
  }
}
