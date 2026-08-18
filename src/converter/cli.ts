#!/usr/bin/env bun
import { basename, dirname, resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { convertGifFileToTypescript, identifierFromFilename } from "./index.ts";
import { EgaoError } from "../core/utils.ts";
import type { ConvertGifOptions, DitherMode } from "./types.ts";
import type { EgaoFitMode } from "../core/types.ts";

interface CliOptions extends ConvertGifOptions {
  input?: string;
  out?: string;
  help?: boolean;
}

async function main(argv = Bun.argv.slice(2)): Promise<number> {
  try {
    const options = parseArgs(argv);
    if (options.help || argv.length === 0) {
      printHelp();
      return 0;
    }
    if (!options.input) {
      throw new EgaoError("Missing input GIF. Usage: egao convert <input.gif> --out <file>");
    }

    const inputPath = resolve(options.input);
    const file = Bun.file(inputPath);
    if (!(await file.exists())) {
      throw new EgaoError(`Input file not found: ${inputPath}`);
    }

    const name = options.name ?? identifierFromFilename(basename(inputPath));
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) {
      throw new EgaoError(`Invalid export identifier: ${name}`);
    }

    const outPath = resolve(options.out ?? `${name}.ts`);
    if (!outPath.endsWith(".ts") && !outPath.endsWith(".js")) {
      throw new EgaoError(`Output path must be a .ts or .js file: ${outPath}`);
    }

    const buffer = await file.arrayBuffer();
    const { source, animation } = convertGifFileToTypescript(buffer, {
      ...options,
      name,
    });

    await mkdir(dirname(outPath), { recursive: true });
    await Bun.write(outPath, source);
    console.log(
      `Wrote ${outPath} (${animation.width}x${animation.height}, ${animation.frameCount} frames, ${animation.frames.length} bytes)`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`egao: ${message}`);
    return 1;
  }
}

function parseArgs(argv: string[]): CliOptions {
  if (argv[0] === "help" || argv[0] === "--help" || argv[0] === "-h") {
    return { help: true };
  }
  if (argv[0] !== "convert") {
    if (argv.length === 0) return { help: true };
    throw new EgaoError(`Unknown command "${argv[0]}". Try: egao convert <input.gif>`);
  }

  const options: CliOptions = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("-")) {
      if (options.input) throw new EgaoError(`Unexpected argument: ${arg}`);
      options.input = arg;
      continue;
    }
    const [flag, inline] = splitFlag(arg);
    const value = inline ?? argv[++i];
    switch (flag) {
      case "--help":
      case "-h":
        options.help = true;
        if (inline === undefined) i--;
        break;
      case "--name":
        options.name = required(flag, value);
        break;
      case "--out":
        options.out = required(flag, value);
        break;
      case "--width":
        options.width = parsePositiveInt(flag, required(flag, value));
        break;
      case "--height":
        options.height = parsePositiveInt(flag, required(flag, value));
        break;
      case "--fit":
        options.fit = parseFit(required(flag, value));
        break;
      case "--threshold":
        options.threshold = parseThreshold(required(flag, value));
        break;
      case "--invert":
        options.invert = true;
        if (inline === undefined && value === undefined) i--;
        else if (value && value.startsWith("-")) i--;
        break;
      case "--loop":
        options.loop = parseBoolean(flag, required(flag, value));
        break;
      case "--dither":
        options.dither = parseDither(required(flag, value));
        break;
      case "--fps":
        options.fps = parsePositiveNumber(flag, required(flag, value));
        break;
      case "--clamp-delay":
        options.clampDelay = true;
        if (inline === undefined && value === undefined) i--;
        else if (value && value.startsWith("-")) i--;
        break;
      case "--filter":
        options.filter = parseFilter(required(flag, value));
        break;
      default:
        throw new EgaoError(`Unknown option: ${flag}`);
    }
  }
  return options;
}

function splitFlag(arg: string): [string, string | undefined] {
  const eq = arg.indexOf("=");
  if (eq === -1) return [arg, undefined];
  return [arg.slice(0, eq), arg.slice(eq + 1)];
}

function required(flag: string, value: string | undefined): string {
  if (!value || value.startsWith("-")) {
    throw new EgaoError(`Missing value for ${flag}`);
  }
  return value;
}

function parsePositiveInt(flag: string, value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new EgaoError(`${flag} must be a positive integer.`);
  }
  return parsed;
}

function parsePositiveNumber(flag: string, value: string): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new EgaoError(`${flag} must be a positive number.`);
  }
  return parsed;
}

function parseThreshold(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 255) {
    throw new EgaoError("--threshold must be between 0 and 255.");
  }
  return parsed;
}

function parseBoolean(flag: string, value: string): boolean {
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  throw new EgaoError(`${flag} must be true or false.`);
}

function parseFit(value: string): EgaoFitMode {
  if (value === "contain" || value === "cover" || value === "stretch") return value;
  throw new EgaoError("--fit must be contain, cover, or stretch.");
}

function parseDither(value: string): DitherMode {
  if (value === "none" || value === "ordered" || value === "floyd-steinberg") return value;
  throw new EgaoError("--dither must be none, ordered, or floyd-steinberg.");
}

function parseFilter(value: string): "bilinear" | "nearest" {
  if (value === "bilinear" || value === "nearest") return value;
  throw new EgaoError("--filter must be bilinear or nearest.");
}

function printHelp(): void {
  console.log(`egao — convert GIFs to egao-ts animation modules

Usage:
  egao convert <input.gif> [options]

Options:
  --name <identifier>     exported TypeScript identifier
  --out <file>            destination .ts file
  --width <px>            logical output width
  --height <px>           logical output height
  --fit <mode>            contain | cover | stretch
  --threshold <0-255>     monochrome cutoff
  --invert                invert monochrome result
  --loop <true|false>     generated default loop behavior
  --dither <mode>         none | ordered | floyd-steinberg
  --fps <number>          optional fixed FPS override
  --clamp-delay           clamp delays above 65535ms instead of erroring
  --filter <mode>         bilinear | nearest

Example:
  egao convert input.gif --name idle --out src/anims/idle.ts --width 128 --height 64
`);
}

if (import.meta.main) {
  main().then((code) => process.exit(code), (error) => {
    console.error(error);
    process.exit(1);
  });
}

export { main as runCli, parseArgs };
