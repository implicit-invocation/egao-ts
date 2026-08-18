import { basename, join } from "node:path";
import { convertGifFileToTypescript } from "../src/converter/index.ts";

const ROOT = join(import.meta.dir, "..");
const SRC_DIR = join(ROOT, "assets/prebuilt-src");
const OUT_DIR = join(ROOT, "src/anims");

const NAMES = [
  "idle",
  "wake",
  "listen",
  "think",
  "speak",
  "sleep",
  "happy",
  "surprised",
] as const;

const LOOP: Record<(typeof NAMES)[number], boolean> = {
  idle: true,
  wake: false,
  listen: true,
  think: true,
  speak: true,
  sleep: true,
  happy: true,
  surprised: false,
};

for (const name of NAMES) {
  const input = join(SRC_DIR, `${name}.gif`);
  const file = Bun.file(input);
  if (!(await file.exists())) {
    throw new Error(`Missing prebuilt source ${basename(input)}. Run the face generator first.`);
  }
  const { source } = convertGifFileToTypescript(await file.arrayBuffer(), {
    name,
    width: 128,
    height: 64,
    fit: "contain",
    threshold: 128,
    invert: false,
    loop: LOOP[name],
    filter: "bilinear",
  });
  const out = join(OUT_DIR, `${name}.ts`);
  await Bun.write(out, source);
  console.log(`generated ${out}`);
}
