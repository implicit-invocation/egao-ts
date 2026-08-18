export const PREBUILT_ANIMATION_NAMES = [
  "idle",
  "wake",
  "listen",
  "think",
  "speak",
  "sleep",
  "happy",
  "surprised",
] as const;

export type PrebuiltAnimationName = (typeof PREBUILT_ANIMATION_NAMES)[number];

export interface PrebuiltAnimationMeta {
  readonly name: PrebuiltAnimationName;
  readonly subpath: `egao-ts/anims/${PrebuiltAnimationName}`;
  readonly loop: boolean;
}

export const PREBUILT_ANIMATIONS: readonly PrebuiltAnimationMeta[] = [
  { name: "idle", subpath: "egao-ts/anims/idle", loop: true },
  { name: "wake", subpath: "egao-ts/anims/wake", loop: false },
  { name: "listen", subpath: "egao-ts/anims/listen", loop: true },
  { name: "think", subpath: "egao-ts/anims/think", loop: true },
  { name: "speak", subpath: "egao-ts/anims/speak", loop: true },
  { name: "sleep", subpath: "egao-ts/anims/sleep", loop: true },
  { name: "happy", subpath: "egao-ts/anims/happy", loop: true },
  { name: "surprised", subpath: "egao-ts/anims/surprised", loop: false },
];
