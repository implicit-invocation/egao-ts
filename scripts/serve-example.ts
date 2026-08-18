import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const EXAMPLE = join(ROOT, "examples/vanilla");

const server = Bun.serve({
  port: Number(process.env.PORT ?? 5173),
  async fetch(request) {
    const url = new URL(request.url);
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;

    if (pathname === "/main.js" || pathname === "/main.ts") {
      const built = await Bun.build({
        entrypoints: [join(EXAMPLE, "main.ts")],
        target: "browser",
        format: "esm",
        sourcemap: "inline",
      });
      if (!built.success) {
        return new Response(built.logs.map(String).join("\n"), {
          status: 500,
          headers: { "content-type": "text/plain" },
        });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { "content-type": "text/javascript; charset=utf-8" },
      });
    }

    const fromExample = Bun.file(join(EXAMPLE, pathname));
    if (await fromExample.exists()) return new Response(fromExample);
    const fromRoot = Bun.file(join(ROOT, pathname));
    if (await fromRoot.exists()) return new Response(fromRoot);
    return new Response("Not found", { status: 404 });
  },
});

console.log(`example running at ${server.url}`);
