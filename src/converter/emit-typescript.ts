import type { EgaoAnimation } from "../core/types.ts";
import type { EmitTypescriptOptions } from "./types.ts";

const BYTES_PER_LINE = 16;

export function emitTypescriptModule(
  animation: EgaoAnimation,
  options: EmitTypescriptOptions,
): string {
  const name = options.name;
  const importPath = options.importPath ?? "egao-ts";
  const delays = formatNumberArray(Array.from(animation.delays), 10);
  const frames = formatHexArray(animation.frames, BYTES_PER_LINE);

  return `import type { EgaoAnimation } from "${importPath}";

export const ${name}: EgaoAnimation = {
  name: ${JSON.stringify(animation.name)},
  width: ${animation.width},
  height: ${animation.height},
  frameCount: ${animation.frameCount},
  bytesPerRow: ${animation.bytesPerRow},
  bytesPerFrame: ${animation.bytesPerFrame},
  delays: new Uint16Array([
${delays}
  ]),
  frames: new Uint8Array([
${frames}
  ]),
  loop: ${animation.loop ? "true" : "false"},
};
`;
}

function formatNumberArray(values: number[], perLine: number): string {
  const lines: string[] = [];
  for (let i = 0; i < values.length; i += perLine) {
    const slice = values.slice(i, i + perLine).map((value) => String(value));
    lines.push(`    ${slice.join(", ")},`);
  }
  return lines.join("\n");
}

function formatHexArray(values: Uint8Array, perLine: number): string {
  const lines: string[] = [];
  for (let i = 0; i < values.length; i += perLine) {
    const slice: string[] = [];
    for (let j = 0; j < perLine && i + j < values.length; j++) {
      slice.push(`0x${(values[i + j] ?? 0).toString(16).padStart(2, "0")}`);
    }
    lines.push(`    ${slice.join(", ")},`);
  }
  return lines.join("\n");
}

export function sanitizeIdentifier(input: string): string {
  const trimmed = input.trim();
  const withoutExt = trimmed.replace(/\.[^.]+$/, "");
  const parts = withoutExt.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "animation";

  const [first, ...rest] = parts;
  let ident = camel(first!) + rest.map(pascal).join("");
  if (!/^[A-Za-z_$]/.test(ident)) ident = `anim${ident}`;
  return ident;
}

function camel(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

function pascal(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
