import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFrameMonitor } from '../src/client/frame-monitor.js';

function second(monitor, start) {
  let report = null;
  for (let index = 0; index <= 72; index++) {
    report = monitor.record(start + index * 1000 / 72) ?? report;
  }
  return report;
}

test('a visibility pause discards the partial interval and preserves prior active samples', () => {
  const monitor = createFrameMonitor();
  assert.equal(second(monitor, 0).fps, 72);
  assert.equal(monitor.record(1400), null);
  monitor.pause();
  const resumed = second(monitor, 58000);
  assert.equal(resumed.fps, 72);
  assert.equal(resumed.lowestFps, 72);
  assert.equal(resumed.worstMs, 400);
  assert.equal(resumed.longGaps, 0);
});

test('a minute-long unclassified gap is reported separately from active frame time', () => {
  const monitor = createFrameMonitor();
  second(monitor, 0);
  assert.equal(monitor.record(57375.7).longGaps, 1);
  const resumed = second(monitor, 57375.7);
  assert.equal(resumed.fps, 72);
  assert.equal(resumed.lowestFps, 72);
  assert.ok(resumed.worstMs < 14);
  assert.equal(resumed.longGaps, 1);
});

test('an active hitch lowers the one-second rate and raises the worst frame', () => {
  const monitor = createFrameMonitor();
  second(monitor, 0);
  assert.equal(monitor.record(1220), null);
  let report;
  for (let time = 1240; time <= 2000; time += 20) report = monitor.record(time);
  assert.equal(report.fps, 40);
  assert.equal(report.lowestFps, 40);
  assert.equal(report.worstMs, 220);
  assert.equal(report.longGaps, 0);
});
