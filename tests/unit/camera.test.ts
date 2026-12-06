// Chase camera smoothing: the camera's direction follows the nose with a
// 0.12 s lag (exponential), always the short way round, and the result does
// not depend on frame rate. Expected values: 1 − e^(−t/0.12).
import { describe, expect, it } from 'vitest';
import { followCamera } from '../../src/render/camera';
import { near } from './helpers';

const frames = (from: { yaw: number; pitch: number }, to: { yaw: number; pitch: number }, n: number, dt: number) => {
  let c = from;
  for (let i = 0; i < n; i++) c = followCamera(c, to, dt);
  return c;
};

describe('chase camera follows the nose smoothly', () => {
  it('after 0.12 s it has covered 63% of a sudden 1 rad turn', () => {
    near(frames({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0 }, 1, 0.12).yaw, 1 - Math.exp(-1), 1e-9);
  });
  it('after 0.5 s it is within 2% of the target', () => {
    expect(frames({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0 }, 30, 1 / 60).yaw).toBeGreaterThan(0.98);
  });
  it('same result at 30, 60 or 144 fps', () => {
    const at30 = frames({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0.5 }, 15, 1 / 30);
    const at144 = frames({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0.5 }, 72, 1 / 144);
    near(at30.yaw, at144.yaw, 1e-9);
    near(at30.pitch, at144.pitch, 1e-9);
  });
  it('turns the short way across ±180°', () => {
    const c = followCamera({ yaw: 3.1, pitch: 0 }, { yaw: -3.1, pitch: 0 }, 0.12);
    expect(c.yaw > 3.1 || c.yaw < -3.1).toBe(true); // went through 180°, not back through 0°
  });
  it('a camera already on target stays put', () => {
    expect(followCamera({ yaw: 0.4, pitch: -0.2 }, { yaw: 0.4, pitch: -0.2 }, 1 / 60)).toEqual({ yaw: 0.4, pitch: -0.2 });
  });
});
