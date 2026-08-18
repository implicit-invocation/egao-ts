export function packMonochromeFrame(
  pixels: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  if (width <= 0 || height <= 0) {
    throw new Error("Frame dimensions must be positive.");
  }
  if (pixels.length < width * height) {
    throw new Error(
      `Pixel buffer is too small: expected ${width * height}, got ${pixels.length}.`,
    );
  }

  const bytesPerRow = Math.ceil(width / 8);
  const out = new Uint8Array(bytesPerRow * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!pixels[y * width + x]) continue;
      const i = y * bytesPerRow + (x >> 3);
      out[i]! |= 1 << (7 - (x & 7));
    }
  }

  return out;
}

export function unpackMonochromeFrame(
  packed: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  if (width <= 0 || height <= 0) {
    throw new Error("Frame dimensions must be positive.");
  }
  const bytesPerRow = Math.ceil(width / 8);
  const expected = bytesPerRow * height;
  if (packed.length < expected) {
    throw new Error(`Packed buffer is too small: expected ${expected}, got ${packed.length}.`);
  }

  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const byteIndex = y * bytesPerRow + (x >> 3);
      const bitIndex = 7 - (x & 7);
      pixels[y * width + x] = (packed[byteIndex]! & (1 << bitIndex)) !== 0 ? 1 : 0;
    }
  }
  return pixels;
}

export function packedByteIndex(width: number, x: number, y: number): number {
  return y * Math.ceil(width / 8) + (x >> 3);
}

export function packedBitIndex(x: number): number {
  return 7 - (x & 7);
}
