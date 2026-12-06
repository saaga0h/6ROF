// Chase-camera smoothing: the camera's direction eases toward the nose's
// direction (exponential, CAMERA_LAG time constant), the short way round.
// Exact exponential easing, so the result is the same at any frame rate.
import { wrapAngle } from '../sim/flight';

export const CAMERA_LAG = 0.12; // seconds

export interface CameraAim {
  yaw: number;
  pitch: number;
}

export function followCamera(cam: CameraAim, target: CameraAim, dt: number): CameraAim {
  const k = 1 - Math.exp(-dt / CAMERA_LAG);
  return {
    yaw: wrapAngle(cam.yaw + wrapAngle(target.yaw - cam.yaw) * k),
    pitch: cam.pitch + (target.pitch - cam.pitch) * k,
  };
}
