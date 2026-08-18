export function runCli(argv?: string[]): Promise<number>;
export function parseArgs(argv: string[]): {
  input?: string;
  out?: string;
  help?: boolean;
  name?: string;
  width?: number;
  height?: number;
  fit?: "contain" | "cover" | "stretch";
  threshold?: number;
  invert?: boolean;
  loop?: boolean;
  dither?: "none" | "ordered" | "floyd-steinberg";
  fps?: number;
  clampDelay?: boolean;
  filter?: "bilinear" | "nearest";
};
