const SAMPLE_MS = 1000;
const SUSPENSION_GAP_MS = 5000;

export function createFrameMonitor() {
  let previous = null;
  let elapsedMs = 0;
  let frames = 0;
  let fps = null;
  let lowestFps = Infinity;
  let worstMs = 0;
  let longGaps = 0;

  function pause() {
    previous = null;
    elapsedMs = 0;
    frames = 0;
  }

  function record(time) {
    if (previous === null) {
      previous = time;
      return null;
    }
    if (time <= previous) return null;
    const frameMs = time - previous;
    if (frameMs >= SUSPENSION_GAP_MS) {
      // A gap without a visibility event is ambiguous. Keep it separate in the report.
      longGaps++;
      pause();
      previous = time;
      return fps === null ? null : { fps, lowestFps, worstMs, longGaps };
    }
    previous = time;
    elapsedMs += frameMs;
    frames++;
    worstMs = Math.max(worstMs, frameMs);
    if (elapsedMs < SAMPLE_MS) return null;

    fps = frames * 1000 / elapsedMs;
    lowestFps = Math.min(lowestFps, fps);
    elapsedMs = 0;
    frames = 0;
    return { fps, lowestFps, worstMs, longGaps };
  }

  return { pause, record };
}
