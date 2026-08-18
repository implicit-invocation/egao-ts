# `egao-ts` Implementation Specification

**Status:** Implementation-ready specification  
**Scope:** Face display library + animation conversion tool only  
**Language:** TypeScript  
**Renderer:** WebGL2  
**Animation format:** 1-bit packed monochrome frames with per-frame delays  
**Package name:** `egao-ts`
**Package manager / script runner / JS build tool:** Bun
**Published module formats:** ESM + CommonJS

---

## 1. Objective

Build `egao-ts`, a small TypeScript package for displaying low-resolution monochrome animated faces in the browser.

The package must reproduce the rendering model used by Huy Khoong's `gif2cpp` / ESP32 examples:

1. Animated GIF frames are converted to monochrome.
2. Each frame is packed into a 1-bit bitmap, eight horizontal pixels per byte.
3. Frame durations are preserved.
4. At runtime, the packed frame data is uploaded directly to WebGL2 as an integer texture.
5. A fragment shader unpacks the bit corresponding to each logical pixel and renders the result at arbitrary display size with hard pixel edges.

`egao-ts` must include:

- a browser-safe WebGL2 animation player;
- a small animation/state playback API;
- a build-time/CLI conversion tool that converts GIFs to `egao-ts` TypeScript animation modules;
- a set of prebuilt animations;
- tree-shakable subpath exports so applications only bundle animations they explicitly import;
- tests for conversion correctness, playback timing, frame addressing, and package exports.

The future chatbot, wake word, audio, VAD, Gemini integration, memory, and agent logic are explicitly **out of scope**.

---

## 2. Reference implementations to inspect first

Before implementing, clone these repositories locally and inspect their current source.

```bash
git clone https://github.com/huykhoong/gif2cpp.git

git clone https://github.com/huykhoong/esp32_dasai_mochi_clone_and_how_to.git
```

Use them as behavioral/reference material, especially:

- `gif2cpp/README.md`
- `gif2cpp/src/main.cpp`
- generated `.h` files under `gif2cpp/src/`
- `esp32_dasai_mochi_clone_and_how_to/README.md`
- `esp32_dasai_mochi_clone_and_how_to/250frames.gif`
- `esp32_dasai_mochi_clone_and_how_to/250frames.h`
- `esp32_dasai_mochi_clone_and_how_to/example platform IO (with gundam & intro)/main.cpp`

The key reference formula is the packed horizontal-bit layout:

```ts
const bytesPerRow = Math.ceil(width / 8);
const byteIndex = y * bytesPerRow + (x >> 3);
const bitIndex = 7 - (x & 7);
const on = (frame[byteIndex] & (1 << bitIndex)) !== 0;
```

For a `128 x 64` image:

```text
bytesPerRow = 16
bytesPerFrame = 16 * 64 = 1024
```

Do **not** port Arduino/U8g2 display code literally. Port the data model and frame semantics.

### Third-party asset handling

The Huy Khoong Dasai clone repository states that the original face imagery belongs to the original creator. Treat those images/GIFs as reference material unless the project owner has separately confirmed distribution rights.

Implementation requirements:

- it is fine to clone and inspect the repositories locally;
- do not copy third-party visual assets into the published `egao-ts` package unless rights are explicitly cleared;
- the repository must still ship with prebuilt animations, so create original/simple monochrome sample faces if third-party assets are not cleared;
- keep the converter able to ingest locally supplied GIFs so authorized assets can be converted without changing library code.

---

## 3. Non-goals

Do not implement any of the following in this package:

- Gemini or any LLM API integration;
- microphone capture;
- wake-word detection;
- VAD;
- speech synthesis or lip-sync from audio;
- IndexedDB memory;
- chat session management;
- React/Vue/Svelte bindings in v1;
- SVG/vector facial rigs;
- DOM-based animation;
- raw GIF playback at runtime;
- Canvas2D as the primary renderer;
- Three.js/PixiJS unless a concrete blocker requires it.

The first version should use direct WebGL2 with a very small abstraction layer.

---

## 4. Toolchain contract: Bun only

This repository must use **Bun as the package manager, script runner, test runner, CLI runtime, and JavaScript/TypeScript build tool**. This is a hard project requirement, not a suggestion.

### Required commands and conventions

Use Bun commands throughout development, CI, documentation, examples, and publishing:

```bash
bun install
bun add <package>
bun add -d <package>
bun run <script>
bun test
bunx <tool>
bun publish
```

Do **not** instruct contributors or CI to invoke `node`, `npm`, `npx`, `yarn`, `pnpm`, or other package/script runners directly. Do not add npm-oriented commands to README examples.

`package.json` must declare the Bun toolchain using a pinned `packageManager` field, for example:

```json
{
  "packageManager": "bun@<project-pinned-version>"
}
```

Commit `bun.lock` and treat it as the canonical lockfile. Do not commit `package-lock.json`, `yarn.lock`, or `pnpm-lock.yaml`.

### Build implementation

Use **`Bun.build()`** as the JavaScript build pipeline. Build JavaScript twice from the same source/entrypoint list:

1. ESM output under `dist/esm/`;
2. CommonJS output under `dist/cjs/`.

Preserve public subpath boundaries rather than collapsing the entire package into one bundle. In particular, each prebuilt animation must remain independently importable/require-able so explicit animation imports stay tree-shakable and do not drag in unrelated frame payloads.

A recommended build entry script is:

```text
scripts/build.ts
```

run as:

```bash
bun run scripts/build.ts
```

The build script should call `Bun.build()` directly. Do not shell out to another JavaScript bundler unless a concrete Bun limitation blocks a required feature and the deviation is documented.

Bun transpiles TypeScript but does not replace declaration generation/type checking. It is acceptable to invoke the TypeScript compiler **through Bun** solely for declarations/type checks, for example:

```bash
bunx tsc --emitDeclarationOnly
```

This does not change the requirement that Bun is the project package manager, runner, and JS build tool. Do not invoke `node` or `npm` to run TypeScript tooling.

### Runtime/tooling separation

The browser runtime must remain browser-safe. The converter/CLI is a **Bun build-time tool** and may use Bun APIs such as `Bun.file()`, `Bun.write()`, and `Bun.argv`. Prefer Bun-native APIs over direct Node built-ins. Any third-party converter dependency must be verified to run correctly under Bun.

The published browser library may still be consumed from ESM or CommonJS environments; “Bun only” applies to this repository's package management, scripts, build, CLI/tooling workflow, and publish workflow—not to requiring Bun in the end user's browser runtime.

---

## 5. Repository layout

Use a single package repository unless there is a compelling tooling reason for a workspace.

Recommended layout:

```text
egao-ts/
  package.json
  bun.lock
  tsconfig.json
  tsconfig.build.json
  README.md
  LICENSE

  src/
    index.ts

    core/
      types.ts
      player.ts
      renderer.ts
      shader.ts
      timing.ts
      utils.ts

    anims/
      idle.ts
      wake.ts
      listen.ts
      think.ts
      speak.ts
      sleep.ts
      happy.ts
      surprised.ts
      index.ts              # metadata/listing only; must not eagerly import all frame data

    converter/
      index.ts
      cli.ts
      gif-decoder.ts
      monochrome.ts
      pack-bits.ts
      emit-typescript.ts
      types.ts

  scripts/
    build.ts
    build-prebuilt.ts
    validate-exports.ts

  fixtures/
    tiny-8x8.gif
    variable-delay.gif

  test/
    pack-bits.test.ts
    shader-layout.test.ts
    converter.test.ts
    timing.test.ts
    exports.test.ts
    renderer.browser.test.ts

  examples/
    vanilla/
      index.html
      main.ts
```

If a workspace is preferred, keep browser runtime and converter in the same published package but make Bun-only converter entrypoints separate subpaths.

---

## 6. Package surface

The root import must be browser-safe and contain only the runtime/core APIs.

```ts
import {
  EgaoPlayer,
  type EgaoAnimation,
  type EgaoPlayerOptions,
} from "egao-ts";
```

Animations must be imported explicitly by subpath:

```ts
import { idle } from "egao-ts/anims/idle";
import { wake } from "egao-ts/anims/wake";
import { listen } from "egao-ts/anims/listen";
```

Converter APIs must be Bun/build-time-only:

```ts
import { convertGifToAnimation } from "egao-ts/converter";
```

CLI from the published package:

```bash
bunx --package egao-ts egao convert input.gif --name idle --out src/anims/idle.ts
```

Use the binary name `egao` while the registry package remains `egao-ts`. The package is published to the npm registry (or another npm-compatible registry) using `bun publish`.

---

## 7. Tree-shaking and export-map requirements

This is a hard requirement.

### Rules

1. Each prebuilt animation must live in its own generated TypeScript module.
2. Importing `egao-ts/anims/idle` must not pull in any other animation frame arrays.
3. The root `egao-ts` entry must not import prebuilt animation modules.
4. `package.json` must set:

```json
{
  "sideEffects": false
}
```

5. Use subpath exports for core, converter, and each shipped animation.
6. Do not create a barrel that eagerly imports/re-exports all animation constants from one module.
7. If `egao-ts/anims` exists, it may export metadata, names, or lazy loaders, but must not force all animation byte arrays into the bundle.
8. The same isolation requirement applies to CommonJS: `require("egao-ts/anims/idle")` must load only the idle module/payload, not a CJS barrel containing every animation.
9. ESM and CJS builds must expose equivalent named APIs for every public subpath.

Example package export map:

```json
{
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.js",
      "require": "./dist/cjs/index.cjs"
    },
    "./converter": {
      "types": "./dist/types/converter/index.d.ts",
      "import": "./dist/esm/converter/index.js",
      "require": "./dist/cjs/converter/index.cjs"
    },
    "./anims/idle": {
      "types": "./dist/types/anims/idle.d.ts",
      "import": "./dist/esm/anims/idle.js",
      "require": "./dist/cjs/anims/idle.cjs"
    },
    "./anims/wake": {
      "types": "./dist/types/anims/wake.d.ts",
      "import": "./dist/esm/anims/wake.js",
      "require": "./dist/cjs/anims/wake.cjs"
    },
    "./anims/listen": {
      "types": "./dist/types/anims/listen.d.ts",
      "import": "./dist/esm/anims/listen.js",
      "require": "./dist/cjs/anims/listen.cjs"
    },
    "./anims/think": {
      "types": "./dist/types/anims/think.d.ts",
      "import": "./dist/esm/anims/think.js",
      "require": "./dist/cjs/anims/think.cjs"
    },
    "./anims/speak": {
      "types": "./dist/types/anims/speak.d.ts",
      "import": "./dist/esm/anims/speak.js",
      "require": "./dist/cjs/anims/speak.cjs"
    },
    "./anims/sleep": {
      "types": "./dist/types/anims/sleep.d.ts",
      "import": "./dist/esm/anims/sleep.js",
      "require": "./dist/cjs/anims/sleep.cjs"
    },
    "./anims/happy": {
      "types": "./dist/types/anims/happy.d.ts",
      "import": "./dist/esm/anims/happy.js",
      "require": "./dist/cjs/anims/happy.cjs"
    },
    "./anims/surprised": {
      "types": "./dist/types/anims/surprised.d.ts",
      "import": "./dist/esm/anims/surprised.js",
      "require": "./dist/cjs/anims/surprised.cjs"
    }
  }
}
```
The implementation may generate this map during build if desired, but the published package must expose stable explicit subpaths.

### Bundle verification

Add an automated test/build check that bundles a file importing only:

```ts
import { idle } from "egao-ts/anims/idle";
```

and verifies that recognizable byte payloads/symbols from `wake`, `listen`, etc. do not appear in the resulting bundle.

Repeat the isolation check for a CommonJS consumer using `require("egao-ts/anims/idle")`.

---

## 8. Runtime animation data format

Use a compact immutable structure.

```ts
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
```

### Frame layout

Frames are concatenated into one flat `Uint8Array`:

```text
frames = frame0 bytes + frame1 bytes + ... + frameN bytes
```

Frame `i` begins at:

```ts
const offset = i * animation.bytesPerFrame;
```

The runtime should use `subarray()` to obtain a frame view without copying:

```ts
const frame = animation.frames.subarray(
  offset,
  offset + animation.bytesPerFrame,
);
```

### Bit order

Use the same horizontal-byte convention as Huy Khoong's generated arrays:

```text
byte bit 7 -> left-most pixel in the 8-pixel group
byte bit 0 -> right-most pixel in the 8-pixel group
```

For non-multiple-of-eight widths, unused trailing bits in each row must be zero.

### Delay range

Use `Uint16Array` delays in milliseconds. GIF delays beyond `65535 ms` should be clamped or rejected with a documented converter error. Prefer rejection unless a `--clamp-delay` option is explicitly provided.

---

## 9. Generated TypeScript animation module format

The converter must emit an ordinary static TypeScript module.

Example:

```ts
import type { EgaoAnimation } from "egao-ts";

export const idle: EgaoAnimation = {
  name: "idle",
  width: 128,
  height: 64,
  frameCount: 15,
  bytesPerRow: 16,
  bytesPerFrame: 1024,
  delays: new Uint16Array([
    100, 100, 100, 100, 100,
    100, 100, 100, 100, 100,
    100, 100, 100, 100, 100,
  ]),
  frames: new Uint8Array([
    0x00, 0x00, 0x00,
    // ... generated packed bytes ...
  ]),
  loop: true,
};
```

Requirements:

- no Base64 decoding at runtime;
- no fetch required;
- no JSON sidecar required;
- no Blob construction;
- no GIF decoder in the browser runtime;
- data is statically embedded in generated TypeScript/JavaScript;
- output must be deterministic for a given input and options;
- generated code should be formatted consistently;
- generated modules must have no side effects.

The converter may optionally support a `--compact` mode later, but v1 should optimize for deterministic readable generated output.

---

## 10. WebGL2 rendering design

### Logical display

The animation's own `width x height` is the logical monochrome display resolution.

Typical prebuilt target:

```text
128 x 64
```

The HTML canvas may be any CSS size.

The rendered face must scale to fill/fit the canvas while keeping pixels crisp and preserving aspect ratio by default.

### Do not CPU-expand pixels each frame

The main runtime path must upload the packed 1-bit frame bytes directly to WebGL2.

For width `128`, each row is only `16` bytes. Therefore upload the current frame as a `16 x 64` single-channel integer texture.

### Texture format

Use WebGL2 integer texture support:

```text
internal format: R8UI
format: RED_INTEGER
type: UNSIGNED_BYTE
```

Texture dimensions:

```ts
textureWidth = bytesPerRow;
textureHeight = animation.height;
```

Set nearest sampling and no mipmaps.

The renderer should allocate the texture once for a given animation size and update its contents per frame via `texSubImage2D`.

### Fragment shader semantics

The fragment shader must:

1. map fragment UV to logical pixel `(x, y)`;
2. calculate `byteX = x / 8`;
3. calculate `bit = 7 - (x % 8)`;
4. read the byte with `texelFetch()` from the integer texture;
5. test the bit;
6. output foreground or background color.

Illustrative shader logic:

```glsl
#version 300 es
precision highp float;
precision highp usampler2D;

uniform usampler2D uFrame;
uniform ivec2 uLogicalSize;
uniform vec4 uForeground;
uniform vec4 uBackground;

in vec2 vUv;
out vec4 outColor;

void main() {
  ivec2 p = ivec2(floor(vUv * vec2(uLogicalSize)));
  p = clamp(p, ivec2(0), uLogicalSize - ivec2(1));

  int byteX = p.x / 8;
  int bitIndex = 7 - (p.x % 8);

  uint packed = texelFetch(uFrame, ivec2(byteX, p.y), 0).r;
  bool on = (packed & (1u << uint(bitIndex))) != 0u;

  outColor = on ? uForeground : uBackground;
}
```

The exact UV orientation must be tested so generated images are not vertically flipped.

### Vertex path

Render one fullscreen quad/triangle pair. Do not generate one quad per pixel.

### Pixel-perfect scaling

Default behavior:

- nearest-neighbor appearance;
- no blur;
- preserve aspect ratio;
- integer scaling when possible;
- center inside the canvas;
- letterbox unused canvas area with background color.

Offer a fit mode:

```ts
export type EgaoFitMode = "contain" | "cover" | "stretch";
```

Default: `contain`.

### Colors

The source is 1-bit, but renderer colors are configurable:

```ts
foreground?: string | [number, number, number, number];
background?: string | [number, number, number, number];
```

Default:

```text
foreground = white
background = black
```

Keep the data monochrome; colorization is presentation-only.

---

## 11. Optional display effects

The core renderer should be architected so simple display effects can be added without changing animation assets.

V1 may include these as optional shader uniforms if they remain lightweight:

```ts
interface EgaoDisplayEffects {
  brightness?: number;    // default 1
  glow?: number;          // default 0; implementation may require second pass
  scanlines?: number;     // default 0
  vignette?: number;      // default 0
}
```

However:

- effects must be disabled by default;
- the exact 1-bit frame must remain the source of truth;
- effects must never alter timing;
- do not delay v1 core functionality for a sophisticated bloom pipeline.

A simple single-pass brightness/scanline/vignette implementation is acceptable. Full bloom can wait.

---

## 12. `EgaoRenderer` API

Low-level renderer:

```ts
export interface EgaoRendererOptions {
  canvas: HTMLCanvasElement;
  foreground?: string | readonly [number, number, number, number];
  background?: string | readonly [number, number, number, number];
  fit?: "contain" | "cover" | "stretch";
  devicePixelRatio?: number | "auto";
}

export class EgaoRenderer {
  constructor(options: EgaoRendererOptions);

  setAnimationGeometry(width: number, height: number): void;
  drawPackedFrame(frame: Uint8Array, width: number, height: number): void;
  resize(): void;
  setColors(foreground: EgaoColor, background: EgaoColor): void;
  destroy(): void;
}
```

The renderer must:

- fail clearly if WebGL2 is unavailable;
- release shaders, buffers, textures, and context resources on `destroy()`;
- avoid per-frame WebGL object allocation;
- avoid per-frame typed-array copies when possible.

---

## 13. `EgaoPlayer` API

High-level animation playback:

```ts
export interface EgaoPlayerOptions extends EgaoRendererOptions {
  autoplay?: boolean;
  respectReducedMotion?: boolean;
}

export interface PlayOptions {
  loop?: boolean;
  restart?: boolean;
  onComplete?: () => void;
}

export class EgaoPlayer {
  constructor(options: EgaoPlayerOptions);

  load(animation: EgaoAnimation): void;
  play(animation?: EgaoAnimation, options?: PlayOptions): void;
  pause(): void;
  resume(): void;
  stop(): void;

  seekFrame(frameIndex: number): void;

  get currentAnimation(): EgaoAnimation | null;
  get currentFrame(): number;
  get playing(): boolean;

  setColors(foreground: EgaoColor, background: EgaoColor): void;
  resize(): void;
  destroy(): void;
}
```

Expected usage:

```ts
import { EgaoPlayer } from "egao-ts";
import { idle } from "egao-ts/anims/idle";
import { wake } from "egao-ts/anims/wake";

const player = new EgaoPlayer({
  canvas: document.querySelector("#face")!,
});

player.play(idle, { loop: true });

button.addEventListener("click", () => {
  player.play(wake, {
    loop: false,
    onComplete: () => player.play(idle, { loop: true }),
  });
});
```

---

## 14. Playback timing

Do not use one `setTimeout(delay)` per frame as the primary clock.

Use `requestAnimationFrame()` and compare against an accumulated animation timeline so frame durations remain stable despite delayed browser ticks.

Requirements:

- preserve per-frame GIF delay values;
- correctly skip forward if the tab/frame callback stalls;
- do not permanently slow the animation after one late frame;
- support loops;
- support one-shot playback and completion callbacks;
- do not spin when the document is hidden;
- on visibility restore, resynchronize cleanly rather than rapidly replaying every missed frame.

Suggested internal logic:

```ts
nextFrameAt += currentDelay;

while (now >= nextFrameAt) {
  advanceFrame();
  nextFrameAt += delayForNewFrame;
}
```

Cap catch-up iterations to avoid pathological loops after long suspension; for long gaps, jump directly to the appropriate timeline position.

### Reduced motion

If `respectReducedMotion` is true and `prefers-reduced-motion: reduce` is active:

- default to the first frame for looping decorative animations;
- explicit calls may still request playback if the consuming app decides to override this behavior.

Keep behavior documented and simple.

---

## 15. Animation converter

Implement a Bun/build-time converter that turns GIF animations into generated TypeScript modules matching `EgaoAnimation`.

### Input

Minimum v1 input:

```text
.gif
```

Other formats are out of scope unless the chosen decoder makes them nearly free.

### Conversion pipeline

```text
GIF file
  -> decode all frames with disposal semantics respected
  -> composite each frame to a full RGBA logical frame
  -> transform/resize
  -> calculate luminance
  -> optional dithering
  -> threshold to 1 bit
  -> pack 8 horizontal pixels per byte
  -> preserve frame delay
  -> emit TypeScript module
```

### Important GIF behavior

The decoder must correctly handle:

- local frame rectangles;
- transparency;
- GIF disposal methods;
- variable frame durations;
- frames that update only part of the canvas.

Do not simply threshold raw frame subrectangles independently.

Each exported monochrome frame must represent the complete composed visual frame.

---

## 16. Converter CLI

Required command:

```bash
egao convert <input.gif> [options]
```

Required options:

```text
--name <identifier>       exported TypeScript identifier
--out <file>              destination .ts file
--width <px>              logical output width
--height <px>             logical output height
--fit <mode>              contain | cover | stretch
--threshold <0-255>       monochrome cutoff
--invert                  invert monochrome result
--loop <true|false>       generated default loop behavior
--dither <mode>           none | ordered | floyd-steinberg
--fps <number>            optional fixed FPS override
```

Defaults:

```text
width      source GIF width
height     source GIF height
fit        contain
threshold  128
invert     false
loop       true
dither     none
fps        preserve source delays
```

For the face-display use case, documentation examples should use:

```bash
egao convert input.gif \
  --name idle \
  --out src/anims/idle.ts \
  --width 128 \
  --height 64 \
  --fit contain \
  --threshold 128
```

### Identifier sanitization

If `--name` is omitted, derive it from the filename and sanitize to a valid JavaScript identifier.

Example:

```text
sleep-face.gif -> sleepFace
```

The CLI must print clear errors for invalid output paths, empty GIFs, decode errors, impossible dimensions, and unsupported settings.

---

## 17. Resize semantics

Implement deterministic resize behavior before thresholding.

### `contain`

- preserve aspect ratio;
- fit entire source within target size;
- center it;
- fill unused area with transparent/black background before thresholding.

### `cover`

- preserve aspect ratio;
- fill target size entirely;
- center crop overflow.

### `stretch`

- resize directly to target width/height without aspect preservation.

The exact interpolation algorithm should be deterministic. For pixel-art sources, nearest-neighbor is preferred. For ordinary video/GIF sources, bilinear resize before thresholding may produce better shapes.

Provide an internal option or documented choice, but do not overcomplicate the v1 CLI.

Recommended default: bilinear resize followed by thresholding.

---

## 18. Monochrome conversion

Use a standard luminance calculation, for example:

```ts
const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
```

Alpha-composite transparent pixels against the selected background before thresholding.

Default output:

```ts
on = luminance >= threshold;
```

If `invert` is true, reverse the result.

### Dithering

Implement:

- `none` first;
- ordered dithering if straightforward;
- Floyd-Steinberg only if deterministic and covered by tests.

If implementation time is constrained, `none` is mandatory and the other modes may be delivered immediately after core acceptance.

---

## 19. Bit packing

Implement a pure function with strong tests:

```ts
export function packMonochromeFrame(
  pixels: Uint8Array,
  width: number,
  height: number,
): Uint8Array;
```

Assume `pixels` contains one byte per logical pixel (`0` or `1`).

Packing:

```ts
const bytesPerRow = Math.ceil(width / 8);
const out = new Uint8Array(bytesPerRow * height);

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    if (!pixels[y * width + x]) continue;

    const i = y * bytesPerRow + (x >> 3);
    out[i] |= 1 << (7 - (x & 7));
  }
}
```

Also provide an unpack helper used only for testing/debugging:

```ts
export function unpackMonochromeFrame(...): Uint8Array;
```

`unpack(pack(frame))` must equal the original logical pixels.

---

## 20. Prebuilt animations

Ship a small, coherent face set intended for application state mapping.

Required stable subpaths:

```text
egao-ts/anims/idle
egao-ts/anims/wake
egao-ts/anims/listen
egao-ts/anims/think
egao-ts/anims/speak
egao-ts/anims/sleep
egao-ts/anims/happy
egao-ts/anims/surprised
```

Target all v1 prebuilt animations at:

```text
128 x 64
1-bit monochrome
```

Recommended behavior:

### `idle`

- looped;
- subtle blinking/movement;
- calm neutral face.

### `wake`

- one-shot;
- 0.3-1.0 s;
- visually obvious transition from sleep/idle to attentive.

### `listen`

- looped;
- attentive face;
- restrained motion so it can loop for long periods.

### `think`

- looped;
- clear "processing/thinking" expression.

### `speak`

- looped;
- animated mouth/expression suitable for future audio playback state;
- no actual audio coupling in this package.

### `sleep`

- looped;
- eyes closed or sleepy expression;
- very low motion.

### `happy`

- short loop or one-shot reaction.

### `surprised`

- short one-shot reaction.

### Source policy

If authorized assets are available, run them through the converter and commit only the generated TypeScript frame modules plus any source files the project owner has permission to redistribute.

If rights are not explicitly cleared, generate original monochrome sample faces for the package. Do not silently vendor Dasai-extracted GIFs from the reference repository.

---

## 21. Prebuilt build workflow

Add a script to regenerate all bundled animation modules from a local source directory.

Suggested convention:

```text
assets/prebuilt-src/
  idle.gif
  wake.gif
  listen.gif
  think.gif
  speak.gif
  sleep.gif
  happy.gif
  surprised.gif
```

`assets/prebuilt-src/` may be gitignored if it contains licensed/private source assets.

Build script:

```bash
bun run build:anims
```

should execute deterministic conversions equivalent to:

```bash
egao convert assets/prebuilt-src/idle.gif \
  --name idle \
  --out src/anims/idle.ts \
  --width 128 \
  --height 64 \
  --threshold 128
```

Generated `.ts` modules are source-controlled so consumers do not need converter dependencies.

---

## 22. Browser/runtime dependency rules

The runtime package should ideally have **zero runtime dependencies**.

Hard requirements:

- no GIF decoder in the root/browser bundle;
- no Bun/Node/server-only APIs in root/browser imports;
- no filesystem APIs in runtime modules;
- no heavyweight rendering framework;
- no framework peer dependency.

Converter-only dependencies are acceptable because they are isolated behind `egao-ts/converter` and the `egao` binary; they must run correctly under Bun and must not leak into browser-facing entrypoints.

Choose a maintained GIF decoder with correct disposal/compositing semantics. Keep it out of browser-facing entrypoints.

---

## 23. WebGL fallback behavior

V1 is explicitly WebGL2-first.

If `canvas.getContext("webgl2")` fails:

```ts
throw new EgaoWebGLUnsupportedError(...)
```

Do not silently fall back to Canvas2D in v1 unless it is trivial and isolated.

The error must be easy for consuming applications to catch.

---

## 24. Resize and device-pixel-ratio handling

The player should support responsive canvases.

Recommended approach:

1. observe CSS size with `ResizeObserver`;
2. choose backing dimensions using device pixel ratio;
3. cap DPR if necessary to avoid pointless huge framebuffers for low-resolution pixel art;
4. update viewport and aspect-fit uniforms;
5. do not mutate the animation's logical resolution.

A sensible default DPR cap is `2`, but expose `devicePixelRatio: "auto" | number` and document the behavior.

---

## 25. Context loss

Handle browser WebGL context loss/recovery.

Requirements:

- prevent default on `webglcontextlost`;
- pause rendering;
- rebuild program, buffers, texture, and current frame on `webglcontextrestored`;
- resume playback from a sane timeline position.

Add at least one manual/example test path for this behavior.

---

## 26. Performance targets

For `128 x 64` animations at `15-30 FPS`:

- no significant main-thread load from pixel unpacking;
- one small `texSubImage2D` upload per changed frame;
- no per-frame shader compilation;
- no per-frame buffer allocation;
- no per-frame texture creation;
- stable playback on current desktop and mobile Chromium/Safari/Firefox implementations that support WebGL2.

The frame upload for a 128x64 asset is only 1024 bytes, so keep the implementation correspondingly simple.

---

## 27. Tests

### Unit tests

#### Bit packing

Test known patterns:

```text
10000000 -> 0x80
00000001 -> 0x01
11111111 -> 0xFF
10101010 -> 0xAA
01010101 -> 0x55
```

Test multi-row data and widths that are not divisible by 8.

#### Round trip

```ts
unpack(pack(input)) === input
```

for randomized dimensions and bitmaps.

#### Converter delays

Verify that variable GIF frame delays are preserved exactly unless `--fps` override is used.

#### Composition

Use a fixture GIF whose frames update only subrectangles and rely on GIF disposal. Verify exported full frames against expected snapshots.

#### Generated module

Generate a module, import it, and assert:

- width;
- height;
- frame count;
- bytes per row;
- bytes per frame;
- delays;
- total `frames.length`.

### Renderer tests

Use a real browser test runner where possible.

Render a known packed test texture and verify pixel output via `readPixels()`.

At minimum test:

- left/right bit orientation;
- top/bottom orientation;
- first and last pixel;
- aspect fit;
- foreground/background colors.

### Timing tests

Use a fake clock for player timeline logic.

Verify:

- varying frame delays;
- looping;
- one-shot completion;
- late-frame catch-up;
- pause/resume;
- stop/restart.

### Export-map tests

Verify all documented subpaths resolve.

Verify root import does not import Bun/server-only converter modules.

Verify importing one animation does not bundle the others.

---

## 28. Example application

Ship a minimal vanilla example.

```html
<canvas id="face"></canvas>
<nav>
  <button data-face="idle">Idle</button>
  <button data-face="wake">Wake</button>
  <button data-face="listen">Listen</button>
  <button data-face="think">Think</button>
  <button data-face="speak">Speak</button>
  <button data-face="sleep">Sleep</button>
</nav>
```

The example should demonstrate explicit imports:

```ts
import { EgaoPlayer } from "egao-ts";
import { idle } from "egao-ts/anims/idle";
import { wake } from "egao-ts/anims/wake";
import { listen } from "egao-ts/anims/listen";
```

Do not import every animation merely for convenience in the library documentation; demonstrate the intended tree-shakable usage.

The example may import all animations because it is a gallery, but production examples should emphasize selective imports.

---

## 29. Documentation requirements

README must explain:

1. what `egao-ts` is;
2. the 1-bit animation model;
3. installation;
4. minimal WebGL player usage;
5. importing prebuilt animations;
6. converting a GIF;
7. 128x64 bit-packed format;
8. tree-shaking/subpath imports;
9. browser support/WebGL2 requirement;
10. asset licensing responsibility.

Include this conceptual diagram:

```text
GIF / animation source
        |
        v
   egao converter
        |
        v
TypeScript module
Uint16Array delays
Uint8Array packed frames
        |
        v
 EgaoPlayer / WebGL2
        |
        v
R8UI packed texture
        |
        v
fragment shader bit unpack
        |
        v
crisp monochrome face
```

---

## 30. Build and publish requirements

Publish **dual ESM + CommonJS** JavaScript builds from the same TypeScript sources. Bun is the required build and publish tool.

Required package qualities:

- TypeScript declarations;
- ESM build under `dist/esm/`;
- CommonJS build under `dist/cjs/`;
- declaration files under `dist/types/`;
- `sideEffects: false`;
- explicit conditional export map with both `import` and `require` targets;
- browser-safe root entry in both module formats;
- Bun-only converter/CLI tooling entrypoints;
- executable `egao` CLI whose script uses Bun as its runtime;
- generated animation modules included in both ESM and CJS builds;
- source maps recommended;
- no source GIFs required in the published registry package.

The source package should set:

```json
{
  "type": "module",
  "sideEffects": false,
  "packageManager": "bun@<project-pinned-version>"
}
```

Use an executable CLI entry with a Bun shebang:

```ts
#!/usr/bin/env bun
```

Recommended scripts:

```json
{
  "scripts": {
    "build": "bun run scripts/build.ts && bun run build:types",
    "build:types": "bunx tsc --emitDeclarationOnly",
    "build:anims": "bun run scripts/build-prebuilt.ts",
    "test": "bun test",
    "test:browser": "bun run scripts/test-browser.ts",
    "check:exports": "bun run scripts/validate-exports.ts",
    "prepublishOnly": "bun run build && bun run test && bun run check:exports"
  }
}
```

Publishing must be performed with:

```bash
bun publish
```

Do not use `npm publish`, and do not invoke `node`, `npm`, or `npx` anywhere in the normal repository workflow.

### Dual-module output requirements

Every public subpath must provide the same API in ESM and CommonJS. For example:

```json
{
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.js",
      "require": "./dist/cjs/index.cjs"
    },
    "./converter": {
      "types": "./dist/types/converter/index.d.ts",
      "import": "./dist/esm/converter/index.js",
      "require": "./dist/cjs/converter/index.cjs"
    },
    "./anims/idle": {
      "types": "./dist/types/anims/idle.d.ts",
      "import": "./dist/esm/anims/idle.js",
      "require": "./dist/cjs/anims/idle.cjs"
    }
  }
}
```

Apply that pattern to **every** shipped animation subpath and any other public entrypoint. Do not use one CommonJS barrel that eagerly loads all animations.

The build/check pipeline must test both resolution modes:

```ts
import { EgaoPlayer } from "egao-ts";
import { idle } from "egao-ts/anims/idle";
```

and:

```js
const { EgaoPlayer } = require("egao-ts");
const { idle } = require("egao-ts/anims/idle");
```

Both must resolve to equivalent APIs without loading unrelated prebuilt animation payloads.

---

## 31. Public types

At minimum export these browser types from the root package:

```ts
export type EgaoColor =
  | string
  | readonly [number, number, number, number];

export type EgaoFitMode =
  | "contain"
  | "cover"
  | "stretch";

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

export interface EgaoRendererOptions {
  canvas: HTMLCanvasElement;
  foreground?: EgaoColor;
  background?: EgaoColor;
  fit?: EgaoFitMode;
  devicePixelRatio?: number | "auto";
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
```

Keep v1 APIs small. Avoid speculative abstractions for the future chatbot.

---

## 32. Future-compatible but not implemented now

The design should not block these later additions, but **do not implement them in this task**:

- named animation registry;
- animation transitions/queues;
- async dynamic imports for animation packs;
- multiple color palettes;
- shader effects packs;
- audio-level-driven brightness or frame selection;
- state-machine adapters;
- React component;
- Canvas2D fallback;
- WebGPU backend;
- compressed binary asset modules;
- delta-compressed frames.

The only future-bot-facing assumption allowed in v1 is that another package will eventually call methods like:

```ts
player.play(idle);
player.play(wake, { loop: false });
player.play(listen);
player.play(think);
player.play(speak);
player.play(sleep);
```

---

## 33. Acceptance criteria

The task is complete when all of the following are true.

### Runtime

- [ ] `EgaoPlayer` renders packed 1-bit frames using WebGL2.
- [ ] The runtime uploads packed bytes directly as an integer texture.
- [ ] Fragment shader performs bit unpacking.
- [ ] Frame timing respects per-frame delays.
- [ ] Loop, pause, resume, stop, seek, and one-shot completion work.
- [ ] Rendering is pixel-crisp and responsive.
- [ ] No GIF decoder is included in the root/browser runtime.
- [ ] Runtime does not allocate WebGL resources per frame.

### Converter

- [ ] `egao convert input.gif ...` works.
- [ ] GIF disposal/compositing is correct.
- [ ] Resize, threshold, invert, loop, and delay preservation work.
- [ ] Packed bytes match the Huy Khoong horizontal-byte convention.
- [ ] Generated output is a deterministic TypeScript module.
- [ ] Generated module uses `Uint16Array` delays and `Uint8Array` frames.

### Prebuilt animations

- [ ] Stable modules exist for `idle`, `wake`, `listen`, `think`, `speak`, `sleep`, `happy`, and `surprised`.
- [ ] Each prebuilt animation is 128x64 monochrome.
- [ ] Each animation is independently importable.
- [ ] Third-party assets are not redistributed without explicit rights clearance.

### Packaging

- [ ] Package name is `egao-ts`.
- [ ] Repository uses Bun exclusively for package management, script execution, tests, JS builds, CLI execution, and publishing.
- [ ] `bun.lock` is committed and `packageManager` pins the project Bun version.
- [ ] No normal workflow or documentation command directly invokes `node`, `npm`, `npx`, `yarn`, or `pnpm`.
- [ ] CLI binary is `egao` and runs with Bun.
- [ ] `Bun.build()` produces both ESM and CommonJS outputs.
- [ ] Every public export subpath has equivalent conditional `import` and `require` entries.
- [ ] Both ESM `import` and CommonJS `require` consumers pass resolution/runtime smoke tests.
- [ ] Root import is browser-safe.
- [ ] Converter is isolated to `egao-ts/converter`.
- [ ] `sideEffects` is `false`.
- [ ] Explicit animation subpath exports are present.
- [ ] Importing one animation does not bundle the others.
- [ ] TypeScript declaration files are published.

### Quality

- [ ] Unit tests cover bit packing and converter behavior.
- [ ] Browser tests verify bit orientation and WebGL output.
- [ ] Timing tests cover variable delays and late frames.
- [ ] README documents usage and converter workflow.
- [ ] Vanilla example runs locally.

---

## 34. Implementation order for the coding agent

Follow this order unless a blocker is discovered:

1. Establish the Bun-only repository toolchain: pin `packageManager`, create/commit `bun.lock`, and create `scripts/build.ts` around `Bun.build()`.
2. Clone and inspect both Huy Khoong reference repositories.
3. Implement and test pure 1-bit pack/unpack helpers.
4. Define `EgaoAnimation` and the generated module shape.
5. Implement GIF decode/composition pipeline running under Bun.
6. Implement resize + threshold + bit packing.
7. Implement TypeScript emitter and Bun-powered `egao convert` CLI.
8. Convert a tiny fixture and compare packed layout against the Huy Khoong convention.
9. Implement WebGL2 renderer using `R8UI` + `texelFetch` bit unpacking.
10. Implement timeline/player logic.
11. Add responsive sizing and context-loss handling.
12. Build prebuilt animation modules.
13. Add dual ESM/CommonJS Bun builds, conditional export map, and `sideEffects: false`.
14. Verify ESM and CJS subpath isolation/tree-shaking using Bun-driven build/check scripts.
15. Build the vanilla example.
16. Complete README and acceptance tests.
17. Run a Bun-based prepublish/package-content validation and confirm the registry artifact contains both module formats, declarations, CLI, and all documented subpaths before `bun publish`.

Do not begin voice-assistant integration in this repository/task.

---

## 35. Design principle

The defining rule of `egao-ts` is:

> **The animation is the face.**

Do not decompose expressions into eyes, mouths, SVG paths, or facial bones. Preserve the low-resolution animation as a sequence of exact monochrome frames, store it compactly as 1-bit data, and let WebGL provide efficient scaling and display effects.

That is the architectural idea to retain from Huy Khoong's `gif2cpp` approach.
