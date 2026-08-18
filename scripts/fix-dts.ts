import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const TYPES_OUT = join(ROOT, "dist/types");

async function rewrite(dir = TYPES_OUT): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await rewrite(path);
      continue;
    }
    if (!entry.name.endsWith(".d.ts")) continue;
    const text = await Bun.file(path).text();
    const next = text.replaceAll(/from "(\.[^"]+)\.ts"/g, 'from "$1.js"');
    if (next !== text) await Bun.write(path, next);
  }
}

await rewrite();
await mkdir(join(TYPES_OUT, "converter"), { recursive: true });
await Bun.write(join(TYPES_OUT, "converter/cli.d.ts"), await Bun.file(join(ROOT, "src/converter/cli.d.ts")).text());
