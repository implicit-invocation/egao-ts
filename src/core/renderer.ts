import { createProgram, FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from "./shader.ts";
import type { EgaoColor, EgaoDisplayEffects, EgaoFitMode, EgaoRendererOptions } from "./types.ts";
import {
  bytesPerRow,
  computeFitRect,
  EgaoError,
  EgaoWebGLUnsupportedError,
  parseColor,
} from "./utils.ts";

const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
const DEFAULT_DPR_CAP = 2;

interface ProgramLocations {
  uFrame: WebGLUniformLocation;
  uLogicalSize: WebGLUniformLocation;
  uForeground: WebGLUniformLocation;
  uBackground: WebGLUniformLocation;
  uViewport: WebGLUniformLocation;
  uBrightness: WebGLUniformLocation;
  uScanlines: WebGLUniformLocation;
  uVignette: WebGLUniformLocation;
  uGlow: WebGLUniformLocation;
  uCanvasSize: WebGLUniformLocation;
}

export class EgaoRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private locations: ProgramLocations | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffer: WebGLBuffer | null = null;
  private texture: WebGLTexture | null = null;
  private textureWidth = 0;
  private textureHeight = 0;
  private logicalWidth = 0;
  private logicalHeight = 0;
  private lastFrame: Uint8Array | null = null;
  private foreground: [number, number, number, number];
  private background: [number, number, number, number];
  private fit: EgaoFitMode;
  private dprOption: number | "auto";
  private effects: Required<Pick<EgaoDisplayEffects, "brightness" | "scanlines" | "vignette">> & {
    glow: number;
  };
  private observer: ResizeObserver | null = null;
  private lostHandler: ((event: Event) => void) | null = null;
  private restoredHandler: ((event: Event) => void) | null = null;
  private destroyed = false;
  private contextLost = false;

  constructor(options: EgaoRendererOptions) {
    this.canvas = options.canvas;
    this.foreground = parseColor(options.foreground ?? "white");
    this.background = parseColor(options.background ?? "black");
    this.fit = options.fit ?? "contain";
    this.dprOption = options.devicePixelRatio ?? "auto";
    this.effects = {
      brightness: options.effects?.brightness ?? 1,
      glow: options.effects?.glow ?? 0,
      scanlines: options.effects?.scanlines ?? 0,
      vignette: options.effects?.vignette ?? 0,
    };

    this.initContext();
    this.attachLifecycle();
    this.resize();
  }

  setAnimationGeometry(width: number, height: number): void {
    if (width <= 0 || height <= 0) {
      throw new EgaoError("Animation geometry must be positive.");
    }
    this.logicalWidth = width;
    this.logicalHeight = height;
    this.ensureTexture(bytesPerRow(width), height);
    this.resize();
  }

  drawPackedFrame(frame: Uint8Array, width: number, height: number): void {
    if (this.destroyed || this.contextLost) return;
    const gl = this.requireGl();
    if (width !== this.logicalWidth || height !== this.logicalHeight) {
      this.setAnimationGeometry(width, height);
    }
    const expected = this.textureWidth * this.textureHeight;
    if (frame.length < expected) {
      throw new EgaoError(
        `Packed frame is too small: expected at least ${expected} bytes, got ${frame.length}.`,
      );
    }

    this.lastFrame = frame;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      this.textureWidth,
      this.textureHeight,
      gl.RED_INTEGER,
      gl.UNSIGNED_BYTE,
      frame.subarray(0, expected),
    );
    this.draw();
  }

  resize(): void {
    if (this.destroyed || this.contextLost) return;
    const gl = this.requireGl();
    const dpr = this.resolveDpr();
    const cssWidth = Math.max(1, this.canvas.clientWidth || this.canvas.width || 1);
    const cssHeight = Math.max(1, this.canvas.clientHeight || this.canvas.height || 1);
    const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    if (this.lastFrame && this.logicalWidth > 0) {
      this.draw();
    } else {
      this.clear();
    }
  }

  setColors(foreground: EgaoColor, background: EgaoColor): void {
    this.foreground = parseColor(foreground);
    this.background = parseColor(background);
    if (this.lastFrame) this.draw();
  }

  setFit(fit: EgaoFitMode): void {
    this.fit = fit;
    if (this.lastFrame) this.draw();
  }

  setEffects(effects: EgaoDisplayEffects): void {
    this.effects = {
      brightness: effects.brightness ?? this.effects.brightness,
      glow: effects.glow ?? this.effects.glow,
      scanlines: effects.scanlines ?? this.effects.scanlines,
      vignette: effects.vignette ?? this.effects.vignette,
    };
    if (this.lastFrame) this.draw();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.detachLifecycle();
    const gl = this.gl;
    if (gl) {
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.buffer) gl.deleteBuffer(this.buffer);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
      const ext = gl.getExtension("WEBGL_lose_context");
      ext?.loseContext();
    }
    this.gl = null;
    this.program = null;
    this.locations = null;
    this.vao = null;
    this.buffer = null;
    this.texture = null;
    this.lastFrame = null;
  }

  private initContext(): void {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      throw new EgaoWebGLUnsupportedError();
    }
    this.gl = gl;
    this.program = createProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);
    this.locations = this.lookupLocations(gl, this.program);
    this.vao = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    if (!this.vao || !this.buffer) {
      throw new EgaoError("Failed to allocate WebGL geometry.");
    }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
  }

  private lookupLocations(
    gl: WebGL2RenderingContext,
    program: WebGLProgram,
  ): ProgramLocations {
    const required = (name: string): WebGLUniformLocation => {
      const location = gl.getUniformLocation(program, name);
      if (!location) throw new EgaoError(`Missing uniform ${name}.`);
      return location;
    };
    return {
      uFrame: required("uFrame"),
      uLogicalSize: required("uLogicalSize"),
      uForeground: required("uForeground"),
      uBackground: required("uBackground"),
      uViewport: required("uViewport"),
      uBrightness: required("uBrightness"),
      uScanlines: required("uScanlines"),
      uVignette: required("uVignette"),
      uGlow: required("uGlow"),
      uCanvasSize: required("uCanvasSize"),
    };
  }

  private ensureTexture(width: number, height: number): void {
    const gl = this.requireGl();
    if (this.texture && this.textureWidth === width && this.textureHeight === height) {
      return;
    }
    if (this.texture) gl.deleteTexture(this.texture);
    const texture = gl.createTexture();
    if (!texture) throw new EgaoError("Failed to allocate frame texture.");
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8UI,
      width,
      height,
      0,
      gl.RED_INTEGER,
      gl.UNSIGNED_BYTE,
      new Uint8Array(width * height),
    );
    this.texture = texture;
    this.textureWidth = width;
    this.textureHeight = height;
  }

  private draw(): void {
    const gl = this.requireGl();
    const locations = this.locations;
    if (!locations || !this.program || !this.vao || this.logicalWidth === 0) return;

    const fit = computeFitRect(
      gl.drawingBufferWidth,
      gl.drawingBufferHeight,
      this.logicalWidth,
      this.logicalHeight,
      this.fit,
    );

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(locations.uFrame, 0);
    gl.uniform2i(locations.uLogicalSize, this.logicalWidth, this.logicalHeight);
    gl.uniform4f(
      locations.uForeground,
      this.foreground[0],
      this.foreground[1],
      this.foreground[2],
      this.foreground[3],
    );
    gl.uniform4f(
      locations.uBackground,
      this.background[0],
      this.background[1],
      this.background[2],
      this.background[3],
    );
    gl.uniform4f(locations.uViewport, fit.x, fit.y, fit.width, fit.height);
    gl.uniform1f(locations.uBrightness, this.effects.brightness);
    gl.uniform1f(locations.uScanlines, this.effects.scanlines);
    gl.uniform1f(locations.uVignette, this.effects.vignette);
    gl.uniform1f(locations.uGlow, this.effects.glow);
    gl.uniform2f(locations.uCanvasSize, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(
      this.background[0],
      this.background[1],
      this.background[2],
      this.background[3],
    );
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private clear(): void {
    const gl = this.gl;
    if (!gl) return;
    gl.clearColor(
      this.background[0],
      this.background[1],
      this.background[2],
      this.background[3],
    );
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  private resolveDpr(): number {
    if (this.dprOption !== "auto") return Math.max(1, this.dprOption);
    const raw = typeof globalThis.devicePixelRatio === "number" ? globalThis.devicePixelRatio : 1;
    return Math.min(DEFAULT_DPR_CAP, Math.max(1, raw));
  }

  private attachLifecycle(): void {
    this.lostHandler = (event) => {
      event.preventDefault();
      this.contextLost = true;
    };
    this.restoredHandler = () => {
      this.contextLost = false;
      this.restore();
    };
    this.canvas.addEventListener("webglcontextlost", this.lostHandler);
    this.canvas.addEventListener("webglcontextrestored", this.restoredHandler);
    if (typeof ResizeObserver === "function") {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(this.canvas);
    }
  }

  private detachLifecycle(): void {
    if (this.lostHandler) {
      this.canvas.removeEventListener("webglcontextlost", this.lostHandler);
    }
    if (this.restoredHandler) {
      this.canvas.removeEventListener("webglcontextrestored", this.restoredHandler);
    }
    this.observer?.disconnect();
    this.observer = null;
  }

  private restore(): void {
    this.initContext();
    if (this.logicalWidth > 0 && this.logicalHeight > 0) {
      this.ensureTexture(bytesPerRow(this.logicalWidth), this.logicalHeight);
    }
    this.resize();
    if (this.lastFrame && this.logicalWidth > 0) {
      this.drawPackedFrame(this.lastFrame, this.logicalWidth, this.logicalHeight);
    }
  }

  private requireGl(): WebGL2RenderingContext {
    if (!this.gl) throw new EgaoWebGLUnsupportedError();
    return this.gl;
  }
}
