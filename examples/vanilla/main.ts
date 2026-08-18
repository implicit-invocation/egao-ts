import { EgaoPlayer } from "../../src/index.ts";
import { idle } from "../../src/anims/idle.ts";
import { wake } from "../../src/anims/wake.ts";
import { listen } from "../../src/anims/listen.ts";
import { think } from "../../src/anims/think.ts";
import { speak } from "../../src/anims/speak.ts";
import { sleep } from "../../src/anims/sleep.ts";
import { happy } from "../../src/anims/happy.ts";
import { surprised } from "../../src/anims/surprised.ts";

const animations = { idle, wake, listen, think, speak, sleep, happy, surprised } as const;

const canvas = document.querySelector("#face");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("Missing #face canvas");
}

const player = new EgaoPlayer({
  canvas,
  effects: { glow: 1.15, brightness: 1.06 },
});
player.play(idle, { loop: true });

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-face]")) {
  button.addEventListener("click", () => {
    const name = button.dataset.face as keyof typeof animations;
    const animation = animations[name];
    for (const other of document.querySelectorAll("button[data-face]")) {
      other.setAttribute("aria-pressed", String(other === button));
    }
    if (animation.loop) {
      player.play(animation, { loop: true });
      return;
    }
    player.play(animation, {
      loop: false,
      onComplete: () => player.play(idle, { loop: true }),
    });
  });
}
