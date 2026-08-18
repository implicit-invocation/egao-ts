import { describe, expect, test } from "bun:test";
import { packedBitIndex, packedByteIndex } from "../src/core/pack-bits.ts";
import { bytesPerFrame, bytesPerRow } from "../src/core/utils.ts";
import { FRAGMENT_SHADER_SOURCE } from "../src/core/shader.ts";

describe("shader layout", () => {
  test("matches Huy Khoong horizontal-byte addressing", () => {
    const width = 128;
    const height = 64;
    expect(bytesPerRow(width)).toBe(16);
    expect(bytesPerFrame(width, height)).toBe(1024);

    const x = 10;
    const y = 3;
    const byteIndex = packedByteIndex(width, x, y);
    const bitIndex = packedBitIndex(x);
    expect(byteIndex).toBe(y * 16 + (x >> 3));
    expect(bitIndex).toBe(7 - (x & 7));
    expect(byteIndex).toBe(3 * 16 + 1);
    expect(bitIndex).toBe(5);
  });

  test("fragment shader unpacks the same bit formula", () => {
    expect(FRAGMENT_SHADER_SOURCE).toContain("int byteX = p.x / 8;");
    expect(FRAGMENT_SHADER_SOURCE).toContain("int bitIndex = 7 - (p.x % 8);");
    expect(FRAGMENT_SHADER_SOURCE).toContain("texelFetch(uFrame");
    expect(FRAGMENT_SHADER_SOURCE).toContain("usampler2D");
    expect(FRAGMENT_SHADER_SOURCE).toContain("float bitAt(ivec2 p)");
  });
});
