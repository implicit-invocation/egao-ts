import { mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const OUT_DIR = join(ROOT, "assets/prebuilt-src");
const REF_DIR = join(
  "/tmp/egao-refs/esp32_dasai_mochi_clone_and_how_to/some gif (not enough)",
);

/**
 * Huy Khoong extracted these GIFs from the Dasai Mochi emote video.
 * Map the closest named emote onto each egao-ts face state.
 */
const SOURCES = {
  idle: "content.gif",
  wake: "intro.gif",
  listen: "proud.gif",
  think: "confused_2.gif",
  speak: "music.gif",
  sleep: "sleepy.gif",
  happy: "happy.gif",
  surprised: "laugh.gif",
} as const;

await mkdir(OUT_DIR, { recursive: true });

for (const [name, file] of Object.entries(SOURCES)) {
  const from = join(REF_DIR, file);
  const to = join(OUT_DIR, `${name}.gif`);
  if (!(await Bun.file(from).exists())) {
    throw new Error(`Missing Huy Khoong source GIF: ${from}`);
  }
  await copyFile(from, to);
  const bytes = (await Bun.file(to).arrayBuffer()).byteLength;
  console.log(`copied ${file} -> ${to} (${bytes} bytes)`);
}
