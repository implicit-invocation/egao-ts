export interface AnimationClock {
  now(): number;
}

export const defaultClock: AnimationClock = {
  now: () =>
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now(),
};

export interface TimelineState {
  frameIndex: number;
  playing: boolean;
  loop: boolean;
  completed: boolean;
  nextFrameAt: number;
  elapsedInLoop: number;
}

export interface AdvanceResult {
  frameChanged: boolean;
  completed: boolean;
}

export function totalDuration(delays: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < delays.length; i++) {
    sum += Math.max(1, delays[i] ?? 0);
  }
  return sum;
}

export function frameDelay(delays: ArrayLike<number>, index: number): number {
  return Math.max(1, delays[index] ?? 0);
}

export function frameAtElapsed(
  delays: ArrayLike<number>,
  elapsed: number,
  loop: boolean,
): { frameIndex: number; completed: boolean; elapsedInLoop: number } {
  const frameCount = delays.length;
  if (frameCount === 0) {
    return { frameIndex: 0, completed: true, elapsedInLoop: 0 };
  }

  const duration = totalDuration(delays);
  if (duration <= 0) {
    return { frameIndex: 0, completed: !loop, elapsedInLoop: 0 };
  }

  let remaining = elapsed;
  let completed = false;

  if (loop) {
    remaining = ((remaining % duration) + duration) % duration;
  } else if (remaining >= duration) {
    completed = true;
    return { frameIndex: frameCount - 1, completed, elapsedInLoop: duration };
  }

  let acc = 0;
  for (let i = 0; i < frameCount; i++) {
    const delay = frameDelay(delays, i);
    if (remaining < acc + delay) {
      return { frameIndex: i, completed, elapsedInLoop: remaining };
    }
    acc += delay;
  }

  return { frameIndex: frameCount - 1, completed, elapsedInLoop: remaining };
}

export function createTimeline(
  delays: ArrayLike<number>,
  options: { loop: boolean; now: number; frameIndex?: number } = {
    loop: true,
    now: 0,
  },
): TimelineState {
  const frameIndex = Math.max(0, Math.min(options.frameIndex ?? 0, Math.max(0, delays.length - 1)));
  return {
    frameIndex,
    playing: false,
    loop: options.loop,
    completed: false,
    nextFrameAt: options.now + frameDelay(delays, frameIndex),
    elapsedInLoop: prefixDuration(delays, frameIndex),
  };
}

export function prefixDuration(delays: ArrayLike<number>, frameIndex: number): number {
  let sum = 0;
  const end = Math.min(frameIndex, delays.length);
  for (let i = 0; i < end; i++) {
    sum += frameDelay(delays, i);
  }
  return sum;
}

export function advanceTimeline(
  state: TimelineState,
  delays: ArrayLike<number>,
  now: number,
): AdvanceResult {
  if (!state.playing || delays.length === 0 || state.completed) {
    return { frameChanged: false, completed: state.completed };
  }

  const startFrame = state.frameIndex;
  const duration = totalDuration(delays);
  if (now < state.nextFrameAt) {
    return { frameChanged: false, completed: false };
  }

  // For long stalls, jump rather than iterating every missed frame.
  const overdue = now - (state.nextFrameAt - frameDelay(delays, state.frameIndex));
  if (overdue > duration * 2) {
    const jumped = frameAtElapsed(
      delays,
      state.elapsedInLoop + overdue,
      state.loop,
    );
    state.frameIndex = jumped.frameIndex;
    state.elapsedInLoop = jumped.elapsedInLoop;
    state.completed = jumped.completed;
    state.playing = !jumped.completed;
    state.nextFrameAt = now + frameDelay(delays, state.frameIndex);
    return { frameChanged: state.frameIndex !== startFrame, completed: jumped.completed };
  }

  let safety = delays.length * 8;
  while (now >= state.nextFrameAt && safety-- > 0) {
    const nextIndex = state.frameIndex + 1;
    if (nextIndex >= delays.length) {
      if (state.loop) {
        state.frameIndex = 0;
        state.elapsedInLoop = 0;
        state.nextFrameAt += frameDelay(delays, 0);
      } else {
        state.frameIndex = delays.length - 1;
        state.completed = true;
        state.playing = false;
        state.elapsedInLoop = duration;
        return { frameChanged: state.frameIndex !== startFrame, completed: true };
      }
    } else {
      state.frameIndex = nextIndex;
      state.elapsedInLoop = prefixDuration(delays, nextIndex);
      state.nextFrameAt += frameDelay(delays, nextIndex);
    }
  }

  return {
    frameChanged: state.frameIndex !== startFrame,
    completed: state.completed,
  };
}
