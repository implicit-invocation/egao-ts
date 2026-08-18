import { mkdir, rm } from "node:fs/promises";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dir, "..");
const SRC = join(ROOT, "src");
const ESM_OUT = join(ROOT, "dist/esm");
const CJS_OUT = join(ROOT, "dist/cjs");

const ANIMATIONS = [
  "idle",
  "wake",
  "listen",
  "think",
  "speak",
  "sleep",
  "happy",
  "surprised",
] as const;

const entries = [
  { file: join(SRC, "index.ts"), target: "browser" as const },
  { file: join(SRC, "anims/index.ts"), target: "browser" as const },
  ...ANIMATIONS.map((name) => ({
    file: join(SRC, `anims/${name}.ts`),
    target: "browser" as const,
  })),
  { file: join(SRC, "converter/index.ts"), target: "bun" as const },
  { file: join(SRC, "converter/cli.ts"), target: "bun" as const },
];

await rm(join(ROOT, "dist"), { recursive: true, force: true });
await mkdir(ESM_OUT, { recursive: true });
await mkdir(CJS_OUT, { recursive: true });

async function buildOne(
  entry: string,
  outdir: string,
  format: "esm" | "cjs",
  target: "browser" | "bun" | "node",
  extension: "js" | "cjs",
): Promise<void> {
  const rel = relative(SRC, entry).replace(/\\/g, "/").replace(/\.ts$/, "");
  const result = await Bun.build({
    entrypoints: [entry],
    outdir,
    root: SRC,
    target: format === "cjs" ? "node" : target,
    format,
    splitting: false,
    sourcemap: "external",
    minify: false,
    naming: `${rel}.${extension}`,
    packages: "external",
  });
  if (!result.success) {
    console.error(result.logs);
    throw new Error(`Failed to build ${rel} as ${format}.`);
  }
}

for (const entry of entries) {
  await buildOne(entry.file, ESM_OUT, "esm", entry.target, "js");
  await buildOne(entry.file, CJS_OUT, "cjs", "node", "cjs");
}

const cliPath = join(ESM_OUT, "converter/cli.js");
const cliFile = Bun.file(cliPath);
if (await cliFile.exists()) {
  const source = await cliFile.text();
  if (!source.startsWith("#!/usr/bin/env bun")) {
    await Bun.write(cliPath, `#!/usr/bin/env bun\n${source}`);
  }
}

console.log(`Built ${entries.length} public entrypoints as ESM and CJS.`);
