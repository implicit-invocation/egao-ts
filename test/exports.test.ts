import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { PREBUILT_ANIMATION_NAMES } from "../src/anims/index.ts";

const ROOT = join(import.meta.dir, "..");

describe("package exports", () => {
  test("documents isolated animation subpaths", async () => {
    const pkg = JSON.parse(await Bun.file(join(ROOT, "package.json")).text());
    expect(pkg.sideEffects).toBe(false);
    expect(pkg.packageManager).toStartWith("bun@");
    for (const name of PREBUILT_ANIMATION_NAMES) {
      expect(pkg.exports[`./anims/${name}`].import).toBe(`./dist/esm/anims/${name}.js`);
      expect(pkg.exports[`./anims/${name}`].require).toBe(`./dist/cjs/anims/${name}.cjs`);
    }
    expect(pkg.exports["."].import).toBe("./dist/esm/index.js");
    expect(pkg.exports["./converter"]).toBeUndefined();
    expect(pkg.bin).toBeUndefined();
  });

  test("root source does not import converter or animation payloads", async () => {
    const root = await Bun.file(join(ROOT, "src/index.ts")).text();
    expect(root).not.toContain("converter");
    expect(root).not.toContain("anims/");
    const listing = await Bun.file(join(ROOT, "src/anims/index.ts")).text();
    expect(listing).not.toContain("from \"./idle");
    expect(listing).not.toContain("new Uint8Array");
  });

  test("built modules resolve equivalent named APIs when present", async () => {
    const esmIndex = join(ROOT, "dist/esm/index.js");
    const cjsIndex = join(ROOT, "dist/cjs/index.cjs");
    if (!(await Bun.file(esmIndex).exists())) return;

    const esm = await import(pathToFileURL(esmIndex).href);
    const required = createRequire(join(ROOT, "test/exports.test.ts"));
    const cjs = required(cjsIndex);
    expect(typeof esm.EgaoPlayer).toBe("function");
    expect(typeof cjs.EgaoPlayer).toBe("function");

    const idleEsm = await import(pathToFileURL(join(ROOT, "dist/esm/anims/idle.js")).href);
    const idleCjs = required(join(ROOT, "dist/cjs/anims/idle.cjs"));
    expect(idleEsm.idle.width).toBe(128);
    expect(idleCjs.idle.width).toBe(128);
    expect(idleEsm.idle.frames.length).toBe(idleCjs.idle.frames.length);
  });

  test("generated types export EgaoPlayer as an instance type", async () => {
    const dts = join(ROOT, "dist/types/index.d.ts");
    if (!(await Bun.file(dts).exists())) return;
    const text = await Bun.file(dts).text();
    expect(text).toContain("export declare const EgaoPlayer");
    expect(text).toMatch(/export type EgaoPlayer = InstanceType<typeof Player>/);
  });
});
