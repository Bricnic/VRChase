import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'src/client/hunter-view.js'), 'utf8');

function loadPitchHelper() {
  const speedMatch = source.match(/export const DESKTOP_PITCH_SPEED = ([^;]+);/);
  const limitMatch = source.match(/export const DESKTOP_PITCH_LIMIT = ([^;]+);/);
  const fnMatch = source.match(/export function stepDesktopPitch\(pitch, up, down, dt\) \{([\s\S]*?)\n\}/);
  assert.ok(speedMatch, 'missing DESKTOP_PITCH_SPEED export');
  assert.ok(limitMatch, 'missing DESKTOP_PITCH_LIMIT export');
  assert.ok(fnMatch, 'missing stepDesktopPitch export');
  const factory = new Function(`
    const DESKTOP_PITCH_SPEED = (${speedMatch[1]});
    const DESKTOP_PITCH_LIMIT = (${limitMatch[1]});
    function stepDesktopPitch(pitch, up, down, dt) {${fnMatch[1]}
    }
    return { DESKTOP_PITCH_SPEED, DESKTOP_PITCH_LIMIT, stepDesktopPitch };
  `);
  return factory();
}

const { DESKTOP_PITCH_SPEED, DESKTOP_PITCH_LIMIT, stepDesktopPitch } = loadPitchHelper();

describe('desktop preview pitch', () => {
  it('uses sensible dt-based speed and clamp', () => {
    assert.ok(Number.isFinite(DESKTOP_PITCH_SPEED) && DESKTOP_PITCH_SPEED > 0);
    assert.ok(Number.isFinite(DESKTOP_PITCH_LIMIT) && DESKTOP_PITCH_LIMIT > 0);
    assert.ok(DESKTOP_PITCH_LIMIT < Math.PI / 2, 'clamp must stay below vertical flip');
  });

  it('moves pitch up and down proportional to dt', () => {
    const up = stepDesktopPitch(0, true, false, 0.2);
    const down = stepDesktopPitch(0, false, true, 0.2);
    assert.ok(up > 0 && down < 0);
    assert.ok(Math.abs(up - DESKTOP_PITCH_SPEED * 0.2) < 1e-9);
    assert.ok(Math.abs(down + DESKTOP_PITCH_SPEED * 0.2) < 1e-9);
    const double = stepDesktopPitch(0, true, false, 0.4);
    assert.ok(Math.abs(double - up * 2) < 1e-9);
  });

  it('clamps at the limit and ignores neutral input', () => {
    assert.equal(stepDesktopPitch(DESKTOP_PITCH_LIMIT, true, false, 1), DESKTOP_PITCH_LIMIT);
    assert.equal(stepDesktopPitch(-DESKTOP_PITCH_LIMIT, false, true, 1), -DESKTOP_PITCH_LIMIT);
    assert.equal(stepDesktopPitch(0.2, false, false, 0.5), 0.2);
    assert.equal(stepDesktopPitch(0.2, true, true, 0.5), 0.2);
    assert.equal(stepDesktopPitch(0.2, true, false, 0), 0.2);
  });

  it('wires ArrowUp/ArrowDown without changing locomotion shape', () => {
    assert.match(source, /ArrowUp/);
    assert.match(source, /ArrowDown/);
    assert.match(source, /controlKeys = new Set\(\[[^\]]*ArrowUp[^\]]*ArrowDown[^\]]*\]\)/);
    assert.match(source, /stepDesktopPitch\(pitch, keys\.has\('ArrowUp'\), keys\.has\('ArrowDown'\), dt\)/);
    assert.match(source, /Number\(keys\.has\('ArrowLeft'\)\) - Number\(keys\.has\('ArrowRight'\)\)/);
    const controls = source.slice(source.indexOf('function controls('), source.indexOf('function trackFrame('));
    assert.match(controls, /strafe: Number\(keys\.has\('KeyD'\)\) - Number\(keys\.has\('KeyA'\)\)/);
    assert.match(controls, /forward: Number\(keys\.has\('KeyW'\)\) - Number\(keys\.has\('KeyS'\)\)/);
    const returns = [...controls.matchAll(/return \{([\s\S]*?)\};/g)];
    assert.ok(returns.length >= 2, 'expected desktop and XR input returns');
    for (const [, body] of returns) {
      assert.ok(!body.includes('pitch'), 'pitch must stay view-only, not networked');
    }
  });

  it('keeps XR head pose intact and resets pitch on transitions', () => {
    assert.match(source, /if \(!session\) \{\s*camera\.rotation\.x = pitch;/);
    const xrBranch = source.slice(source.indexOf('if (session) {'), source.indexOf('yaw = wrapYaw'));
    assert.ok(!xrBranch.includes('pitch'), 'XR branch must not touch desktop pitch');
    assert.match(source, /pitch = 0;\s*camera\.rotation\.x = 0;\s*try \{\s*await renderer\.xr\.setSession/);
    assert.match(source, /session = null;\s*pitch = 0;/);
    assert.match(source, /camera\.quaternion\.identity\(\)/);
  });
});
