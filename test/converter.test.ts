import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  composeGifFrames,
  convertGifFileToTypescript,
  convertGifToAnimation,
  identifierFromFilename,
  resizeRgba,
  rgbaToLuminance,
} from "../src/converter/index.ts";
import { unpackMonochromeFrame } from "../src/core/pack-bits.ts";
import { runCli } from "../src/converter/cli.ts";

const FIXTURES = join(import.meta.dir, "../fixtures");

async function load(name: string): Promise<ArrayBuffer> {
  return Bun.file(join(FIXTURES, name)).arrayBuffer();
}

describe("converter", () => {
  test("preserves variable GIF delays", async () => {
    const { animation } = convertGifToAnimation(await load("variable-delay.gif"), {
      name: "variable",
    });
    expect([...animation.delays]).toEqual([40, 80, 160]);
    expect(animation.frameCount).toBe(3);
    expect(animation.width).toBe(8);
    expect(animation.height).toBe(8);
    expect(animation.bytesPerRow).toBe(1);
    expect(animation.bytesPerFrame).toBe(8);
    expect(animation.frames.length).toBe(24);
  });

  test("overrides delays with --fps", async () => {
    const { animation } = convertGifToAnimation(await load("variable-delay.gif"), {
      fps: 10,
    });
    expect([...animation.delays]).toEqual([100, 100, 100]);
  });

  test("composes disposal frames to full canvases", async () => {
    const white = (w: number, h: number) => {
      const patch = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        patch.set([255, 255, 255, 255], i * 4);
      }
      return patch;
    };

    const composed = composeGifFrames(8, 8, [
      {
        left: 0,
        top: 0,
        width: 8,
        height: 8,
        delay: 100,
        disposalType: 2,
        patch: white(8, 8),
      },
      {
        left: 3,
        top: 3,
        width: 2,
        height: 2,
        delay: 120,
        disposalType: 1,
        patch: white(2, 2),
      },
    ]);

    expect(composed).toHaveLength(2);
    expect([...composed[0]!.rgba].every((value, i) => (i % 4 === 3 ? value === 255 : value === 255))).toBe(
      true,
    );

    const secondOn: number[] = [];
    for (let i = 0; i < 64; i++) {
      if ((composed[1]!.rgba[i * 4 + 3] ?? 0) > 0) secondOn.push(i);
    }
    expect(secondOn).toEqual([27, 28, 35, 36]);

    const { animation } = convertGifToAnimation(await load("disposal.gif"), {
      name: "disposal",
      filter: "nearest",
      threshold: 128,
    });
    expect(animation.frameCount).toBe(2);
    const first = unpackMonochromeFrame(animation.frames.subarray(0, 8), 8, 8);
    expect(first.every((bit) => bit === 1)).toBe(true);
    const second = unpackMonochromeFrame(animation.frames.subarray(8, 16), 8, 8);
    expect([...second].flatMap((bit, i) => (bit ? [i] : []))).toEqual([27, 28, 35, 36]);
  });

  test("packs the Huy Khoong left-bit-first convention", async () => {
    const { animation } = convertGifToAnimation(await load("tiny-8x8.gif"), {
      filter: "nearest",
      threshold: 1,
    });
    const frame0 = animation.frames.subarray(0, 8);
    expect(frame0[0]).toBe(0x80);
    const frame1 = animation.frames.subarray(8, 16);
    expect(frame1[0]).toBe(0x01);
  });

  test("emits a deterministic TypeScript module", async () => {
    const buffer = await load("tiny-8x8.gif");
    const a = convertGifFileToTypescript(buffer, { name: "tiny" });
    const b = convertGifFileToTypescript(buffer, { name: "tiny" });
    expect(a.source).toBe(b.source);
    expect(a.source).toContain("export const tiny: EgaoAnimation");
    expect(a.source).toContain("new Uint16Array([");
    expect(a.source).toContain("new Uint8Array([");
    expect(a.animation.frameCount).toBe(3);
    expect(a.animation.bytesPerRow).toBe(1);
    expect(a.animation.bytesPerFrame).toBe(8);
    expect(a.animation.frames.length).toBe(24);
  });

  test("area-averages when shrinking with bilinear", () => {
    const source = new Uint8ClampedArray([
      255, 255, 255, 255, 0, 0, 0, 255,
      0, 0, 0, 255, 255, 255, 255, 255,
    ]);
    const nearest = resizeRgba(source, 2, 2, 1, 1, "stretch", "nearest");
    const area = resizeRgba(source, 2, 2, 1, 1, "stretch", "bilinear");
    const nearestLuma = rgbaToLuminance(nearest)[0] ?? 0;
    const areaLuma = rgbaToLuminance(area)[0] ?? 0;
    expect(nearestLuma === 0 || nearestLuma === 255).toBe(true);
    expect(areaLuma).toBeGreaterThan(100);
    expect(areaLuma).toBeLessThan(155);
  });

  test("sanitizes identifiers from filenames", () => {
    expect(identifierFromFilename("sleep-face.gif")).toBe("sleepFace");
  });

  test("CLI writes an animation module", async () => {
    const out = join(import.meta.dir, "../.tmp-cli-idle.ts");
    const code = await runCli([
      "convert",
      join(FIXTURES, "tiny-8x8.gif"),
      "--name",
      "tiny",
      "--out",
      out,
      "--width",
      "8",
      "--height",
      "8",
    ]);
    expect(code).toBe(0);
    const text = await Bun.file(out).text();
    expect(text).toContain("export const tiny");
    await Bun.file(out).unlink();
  });
});
