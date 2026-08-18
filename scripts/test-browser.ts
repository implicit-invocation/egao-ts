import { spawn } from "node:child_process";
import { join } from "node:path";

const child = spawn("bun", ["test", "test/renderer.browser.test.ts"], {
  stdio: "inherit",
  cwd: join(import.meta.dir, ".."),
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});
