import { describe, expect, test } from "bun:test";
import { EgaoPlayer, type EgaoFrameSink } from "../src/core/player.ts";
import { advanceTimeline, createTimeline, frameAtElapsed } from "../src/core/timing.ts";
import type { EgaoAnimation } from "../src/core/types.ts";

function animation(delays: number[], loop = true): EgaoAnimation {
  return {
    name: "test",
    width: 8,
    height: 1,
    frameCount: delays.length,
    bytesPerRow: 1,
    bytesPerFrame: 1,
    delays: Uint16Array.from(delays),
    frames: Uint8Array.from(delays.map((_, i) => i + 1)),
    loop,
  };
}

class FakeClock {
  nowValue = 0;
  now = () => this.nowValue;
}

class RecordingSink implements EgaoFrameSink {
  frames: number[] = [];
  setAnimationGeometry(): void {}
  drawPackedFrame(frame: Uint8Array): void {
    this.frames.push(frame[0] ?? -1);
  }
  setColors(): void {}
  resize(): void {}
  destroy(): void {}
}

describe("timeline math", () => {
  test("advances across variable delays", () => {
    const delays = [40, 80, 160];
    const state = createTimeline(delays, { loop: true, now: 0 });
    state.playing = true;
    expect(advanceTimeline(state, delays, 39).frameChanged).toBe(false);
    expect(state.frameIndex).toBe(0);
    expect(advanceTimeline(state, delays, 40).frameChanged).toBe(true);
    expect(state.frameIndex).toBe(1);
    expect(advanceTimeline(state, delays, 119).frameChanged).toBe(false);
    expect(advanceTimeline(state, delays, 120).frameChanged).toBe(true);
    expect(state.frameIndex).toBe(2);
  });

  test("loops and completes one-shots", () => {
    const delays = [10, 10];
    const looping = createTimeline(delays, { loop: true, now: 0 });
    looping.playing = true;
    advanceTimeline(looping, delays, 20);
    expect(looping.frameIndex).toBe(0);
    expect(looping.completed).toBe(false);

    const once = createTimeline(delays, { loop: false, now: 0 });
    once.playing = true;
    const result = advanceTimeline(once, delays, 20);
    expect(result.completed).toBe(true);
    expect(once.frameIndex).toBe(1);
    expect(once.playing).toBe(false);
  });

  test("jumps after a long stall instead of replaying every frame", () => {
    const delays = [10, 10, 10, 10];
    const at = frameAtElapsed(delays, 25, true);
    expect(at.frameIndex).toBe(2);
    const state = createTimeline(delays, { loop: true, now: 0 });
    state.playing = true;
    advanceTimeline(state, delays, 10_000);
    expect(state.frameIndex).toBeGreaterThanOrEqual(0);
    expect(state.frameIndex).toBeLessThan(4);
    expect(state.playing).toBe(true);
  });
});

describe("EgaoPlayer timing", () => {
  test("plays, pauses, resumes, seeks, and completes", () => {
    const clock = new FakeClock();
    const sink = new RecordingSink();
    const callbacks: FrameRequestCallback[] = [];
    const player = new EgaoPlayer({
      renderer: sink,
      clock,
      hidden: () => false,
      requestFrame: (cb) => {
        callbacks.push(cb);
        return callbacks.length;
      },
      cancelFrame: () => {
        callbacks.length = 0;
      },
    });

    const anim = animation([50, 50, 50], false);
    let completed = false;
    player.play(anim, {
      loop: false,
      onComplete: () => {
        completed = true;
      },
    });
    expect(player.currentFrame).toBe(0);
    expect(player.playing).toBe(true);

    clock.nowValue = 50;
    callbacks.pop()?.(50);
    expect(player.currentFrame).toBe(1);

    player.pause();
    expect(player.playing).toBe(false);
    player.resume();
    expect(player.playing).toBe(true);

    player.seekFrame(0);
    expect(player.currentFrame).toBe(0);

    clock.nowValue = 200;
    callbacks.pop()?.(200);
    expect(completed).toBe(true);
    expect(player.playing).toBe(false);

    player.stop();
    expect(player.currentFrame).toBe(0);
    player.destroy();
  });

  test("respects reduced motion for looping decorative playback", () => {
    const sink = new RecordingSink();
    const player = new EgaoPlayer({
      renderer: sink,
      respectReducedMotion: true,
      reducedMotion: true,
      hidden: () => false,
      requestFrame: () => 1,
      cancelFrame: () => {},
    });
    player.play(animation([100, 100], true));
    expect(player.playing).toBe(false);
    expect(player.currentFrame).toBe(0);
    player.destroy();
  });
});
