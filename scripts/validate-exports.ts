import { mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(import.meta.dir, "..");
const PKG = join(ROOT, "package.json");
const pkg = JSON.parse(await Bun.file(PKG).text()) as {
  exports: Record<string, { import?: string; require?: string; types?: string } | string>;
};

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

const requiredSubpaths = [
  ".",
  "./converter",
  "./anims",
  ...ANIMATIONS.map((name) => `./anims/${name}`),
];

const missing: string[] = [];
for (const subpath of requiredSubpaths) {
  const entry = pkg.exports[subpath];
  if (!entry || typeof entry === "string") {
    missing.push(`${subpath} (missing conditional export)`);
    continue;
  }
  for (const key of ["types", "import", "require"] as const) {
    const rel = entry[key];
    if (!rel) {
      missing.push(`${subpath} missing ${key}`);
      continue;
    }
    const abs = join(ROOT, rel);
    if (!(await Bun.file(abs).exists())) {
      missing.push(`${subpath} ${key} -> ${rel} does not exist`);
    }
  }
}

if (missing.length) {
  throw new Error(`Export map validation failed:\n- ${missing.join("\n- ")}`);
}

const tmp = join(ROOT, ".tmp-export-check");
await rm(tmp, { recursive: true, force: true });
await mkdir(tmp, { recursive: true });

const idleImport = join(ROOT, String((pkg.exports["./anims/idle"] as { import: string }).import));
const wakeImport = join(ROOT, String((pkg.exports["./anims/wake"] as { import: string }).import));
const listenImport = join(ROOT, String((pkg.exports["./anims/listen"] as { import: string }).import));
const converterImport = join(ROOT, String((pkg.exports["./converter"] as { import: string }).import));
const rootImport = join(ROOT, String((pkg.exports["."] as { import: string }).import));

const esmEntry = join(tmp, "idle-only.mjs");
await Bun.write(esmEntry, `import { idle } from ${JSON.stringify(pathToFileURL(idleImport).href)};\nexport { idle };\n`);

const esmBundle = await Bun.build({
  entrypoints: [esmEntry],
  outdir: join(tmp, "esm"),
  target: "browser",
  format: "esm",
  minify: false,
});
if (!esmBundle.success) {
  throw new Error(`ESM isolation bundle failed: ${esmBundle.logs.map(String).join("\n")}`);
}

const bundledEsm = await Bun.file(join(tmp, "esm/idle-only.js")).text();
assertIsolated(bundledEsm, "ESM");

const cjsEntry = join(tmp, "idle-only.cjs");
const idleRequire = join(ROOT, String((pkg.exports["./anims/idle"] as { require: string }).require));
await Bun.write(
  cjsEntry,
  `const { idle } = require(${JSON.stringify(idleRequire)});\nmodule.exports = { idle };\n`,
);

const cjsBundle = await Bun.build({
  entrypoints: [cjsEntry],
  outdir: join(tmp, "cjs"),
  target: "node",
  format: "cjs",
  minify: false,
});
if (!cjsBundle.success) {
  throw new Error(`CJS isolation bundle failed: ${cjsBundle.logs.map(String).join("\n")}`);
}
const bundledCjs = await Bun.file(join(tmp, "cjs/idle-only.js")).text();
assertIsolated(bundledCjs, "CJS");

const rootSource = await Bun.file(rootImport).text();
if (rootSource.includes("gifuct") || rootSource.includes("convertGifToAnimation")) {
  throw new Error("Root browser bundle appears to include converter/GIF decoder code.");
}

const converterSource = await Bun.file(converterImport).text();
if (!converterSource.includes("convertGifToAnimation") && !converterSource.includes("gifuct")) {
  throw new Error("Converter build does not look like the converter entry.");
}

const require = createRequire(join(tmp, "consumer.cjs"));
const requiredRoot = require(join(ROOT, String((pkg.exports["."] as { require: string }).require)));
const requiredIdle = require(idleRequire);
if (typeof requiredRoot.EgaoPlayer !== "function") {
  throw new Error("CJS require(\"egao-ts\") did not expose EgaoPlayer.");
}
if (!requiredIdle.idle || requiredIdle.idle.name !== "idle") {
  throw new Error("CJS require(\"egao-ts/anims/idle\") did not expose idle.");
}

const wakeSource = await Bun.file(wakeImport).text();
const listenSource = await Bun.file(listenImport).text();
const idleSource = await Bun.file(idleImport).text();
if (idleSource === wakeSource || idleSource === listenSource) {
  throw new Error("Prebuilt animation modules are unexpectedly identical.");
}

await rm(tmp, { recursive: true, force: true });
console.log("export map and isolation checks passed");

function assertIsolated(bundle: string, label: string): void {
  const foreign = ["wake", "listen", "think", "speak", "sleep", "happy", "surprised"].filter((name) => {
    const symbol = `name: "${name}"`;
    const alt = `name: '${name}'`;
    return bundle.includes(symbol) || bundle.includes(alt);
  });
  if (foreign.length) {
    throw new Error(`${label} idle-only bundle contains other animations: ${foreign.join(", ")}`);
  }
  if (!bundle.includes("idle")) {
    throw new Error(`${label} idle-only bundle is missing idle.`);
  }
  void dirname;
}
