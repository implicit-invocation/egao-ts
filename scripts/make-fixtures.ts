import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { GIFEncoder } from "gifenc";

const ROOT = join(import.meta.dir, "..");
const OUT_DIR = join(ROOT, "fixtures");

function writeGif(
  width: number,
  height: number,
  frames: Array<{ index: Uint8Array; delay: number; dispose?: number; transparent?: boolean }>,
  repeat = 0,
): Uint8Array {
  const gif = GIFEncoder();
  const palette = [
    [0, 0, 0],
    [255, 255, 255],
  ];
  frames.forEach((frame, i) => {
    gif.writeFrame(frame.index, width, height, {
      palette: i === 0 ? palette : undefined,
      delay: frame.delay,
      dispose: frame.dispose ?? 0,
      transparent: frame.transparent ?? false,
      transparentIndex: 0,
      repeat,
    });
  });
  gif.finish();
  return gif.bytes();
}

await mkdir(OUT_DIR, { recursive: true });

{
  const width = 8;
  const height = 8;
  const frames = [0, 1, 2].map((n) => {
    const index = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const on = n === 0 ? x === 0 : n === 1 ? x === 7 : (x + y) % 2 === 0;
        index[y * width + x] = on ? 1 : 0;
      }
    }
    return { index, delay: 100, dispose: 2 };
  });
  await Bun.write(join(OUT_DIR, "tiny-8x8.gif"), writeGif(width, height, frames));
}

{
  const width = 8;
  const height = 8;
  const delays = [40, 80, 160];
  const frames = delays.map((delay, n) => {
    const index = new Uint8Array(width * height);
    index[n] = 1;
    return { index, delay, dispose: 2 };
  });
  await Bun.write(join(OUT_DIR, "variable-delay.gif"), writeGif(width, height, frames));
}

{
  const width = 8;
  const height = 8;
  const first = new Uint8Array(width * height);
  first.fill(1);
  const second = new Uint8Array(width * height);
  for (const [x, y] of [
    [3, 3],
    [4, 3],
    [3, 4],
    [4, 4],
  ] as const) {
    second[y * width + x] = 1;
  }
  await Bun.write(
    join(OUT_DIR, "disposal.gif"),
    writeGif(width, height, [
      { index: first, delay: 100, dispose: 2 },
      { index: second, delay: 120, dispose: 1, transparent: true },
    ]),
  );
}

console.log("wrote fixtures");
