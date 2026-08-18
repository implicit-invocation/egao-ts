import { describe, expect, test } from "bun:test";
import { packMonochromeFrame, unpackMonochromeFrame } from "../src/core/pack-bits.ts";

function bits(values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

describe("packMonochromeFrame", () => {
  test("packs known 8-pixel patterns", () => {
    expect([...packMonochromeFrame(bits([1, 0, 0, 0, 0, 0, 0, 0]), 8, 1)]).toEqual([0x80]);
    expect([...packMonochromeFrame(bits([0, 0, 0, 0, 0, 0, 0, 1]), 8, 1)]).toEqual([0x01]);
    expect([...packMonochromeFrame(bits([1, 1, 1, 1, 1, 1, 1, 1]), 8, 1)]).toEqual([0xff]);
    expect([...packMonochromeFrame(bits([1, 0, 1, 0, 1, 0, 1, 0]), 8, 1)]).toEqual([0xaa]);
    expect([...packMonochromeFrame(bits([0, 1, 0, 1, 0, 1, 0, 1]), 8, 1)]).toEqual([0x55]);
  });

  test("packs multi-row data", () => {
    const pixels = bits([
      1, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 1,
    ]);
    expect([...packMonochromeFrame(pixels, 8, 2)]).toEqual([0x80, 0x01]);
  });

  test("zeroes unused trailing bits for non-multiple-of-eight widths", () => {
    const pixels = bits([1, 1, 1, 1, 1]);
    expect([...packMonochromeFrame(pixels, 5, 1)]).toEqual([0xf8]);
  });

  test("round-trips random bitmaps", () => {
    for (let n = 0; n < 40; n++) {
      const width = 1 + (n % 17);
      const height = 1 + (n % 9);
      const pixels = new Uint8Array(width * height);
      for (let i = 0; i < pixels.length; i++) {
        pixels[i] = (i * 17 + n * 3) % 2;
      }
      const packed = packMonochromeFrame(pixels, width, height);
      expect([...unpackMonochromeFrame(packed, width, height)]).toEqual([...pixels]);
    }
  });
});
