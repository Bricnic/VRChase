export function createFlailDetector(onFlail) {
  const previous = new Map();
  let next = 0;
  return {
    sample(time, frame, session, space) {
      if (!frame || !space || session.visibilityState !== 'visible') return;
      let swung = false;
      const hands = [...session.inputSources].filter(source => source.gripSpace);
      for (const source of previous.keys()) if (!hands.includes(source)) previous.delete(source);
      for (const source of hands) {
        const point = frame.getPose(source.gripSpace, space)?.transform.position;
        if (!point) {
          previous.delete(source);
          continue;
        }
        const last = previous.get(source);
        previous.set(source, { x: point.x, y: point.y, z: point.z, time });
        const elapsed = time - (last?.time ?? time);
        if (last && elapsed > 0 && elapsed < 120 &&
            Math.hypot(point.x - last.x, point.y - last.y, point.z - last.z) > 0.0017 * elapsed) swung = true;
      }
      if (swung && time >= next) {
        onFlail();
        next = time + 390;
      }
    },
    reset() { previous.clear(); next = 0; },
  };
}
