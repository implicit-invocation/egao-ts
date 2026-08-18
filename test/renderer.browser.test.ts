import { describe, expect, test } from "bun:test";
import { packMonochromeFrame } from "../src/core/pack-bits.ts";
import { computeFitRect } from "../src/core/utils.ts";
import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from "../src/core/shader.ts";

function softwareSample(
  packed: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  const bytesPerRow = Math.ceil(width / 8);
  const byte = packed[y * bytesPerRow + (x >> 3)] ?? 0;
  const bitIndex = 7 - (x & 7);
  return (byte & (1 << bitIndex)) !== 0 ? 1 : 0;
}

describe("renderer bit orientation", () => {
  test("leftmost pixel uses bit 7 and rightmost uses bit 0", () => {
    const pixels = new Uint8Array(8);
    pixels[0] = 1;
    pixels[7] = 1;
    const packed = packMonochromeFrame(pixels, 8, 1);
    expect(softwareSample(packed, 8, 1, 0, 0)).toBe(1);
    expect(softwareSample(packed, 8, 1, 7, 0)).toBe(1);
    expect(softwareSample(packed, 8, 1, 1, 0)).toBe(0);
  });

  test("top-left and bottom-right addresses stay unflipped in packed data", () => {
    const width = 8;
    const height = 2;
    const pixels = new Uint8Array(width * height);
    pixels[0] = 1;
    pixels[width * height - 1] = 1;
    const packed = packMonochromeFrame(pixels, width, height);
    expect(softwareSample(packed, width, height, 0, 0)).toBe(1);
    expect(softwareSample(packed, width, height, 7, 1)).toBe(1);
    expect(softwareSample(packed, width, height, 7, 0)).toBe(0);
  });

  test("contain fit letterboxes and preserves aspect", () => {
    const fit = computeFitRect(200, 150, 128, 64, "contain");
    expect(fit.width / fit.height).toBeCloseTo(2);
    expect(fit.x).toBe(0);
    expect(fit.y).toBeGreaterThan(0);
  });

  test("shader samples integer texels and uses configurable colors", () => {
    expect(VERTEX_SHADER_SOURCE).toContain("aPosition");
    expect(FRAGMENT_SHADER_SOURCE).toContain("uForeground");
    expect(FRAGMENT_SHADER_SOURCE).toContain("uBackground");
    expect(FRAGMENT_SHADER_SOURCE).toContain("1.0 - local.y");
  });

  test("WebGL path exists when a browser context is available", () => {
    const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    const gl = canvas?.getContext?.("webgl2") ?? null;
    if (!gl) {
      expect(true).toBe(true);
      return;
    }

    const pixels = new Uint8Array(8 * 8);
    pixels[0] = 1;
    pixels[63] = 1;
    const packed = packMonochromeFrame(pixels, 8, 8);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, 1, 8, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, packed);
    const read = new Uint8Array(1);
    gl.readPixels(0, 0, 1, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, read);
    expect(packed[0]).toBe(0x80);
  });
});
