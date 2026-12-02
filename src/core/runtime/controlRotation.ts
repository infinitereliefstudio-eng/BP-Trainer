/**
 * The Control Rotation as UE's Player Controller updates it (V8.7, review of the C step, R1).
 *
 * Add Controller Yaw / Pitch Input do not turn it at once: they add to the controller's Rotation Input, which
 * APlayerController::UpdateRotation applies once per frame, after the input. The camera manager then limits it
 * (APlayerCameraManager::LimitViewPitch / LimitViewYaw / LimitViewRoll): the Pitch is clamped to ±89.9°, then each
 * axis is brought back between 0 and 360 (FRotator::ClampAxis). So Get Control Rotation gives Pitch 350 when the view
 * looks 10° down and Yaw 270 after a quarter turn to the left, while Get Actor Rotation gives -180 to 180.
 */

export interface Rotation {
  pitch: number;
  yaw: number;
  roll: number;
}

/** The Pitch limits of UE's camera manager (View Pitch Min / Max). */
export const VIEW_PITCH_MAX = 89.9;

/** FRotator::ClampAxis: an angle brought between 0 (included) and 360 (excluded). */
export function clampAxis(angle: number): number {
  const a = angle % 360;
  const r = a < 0 ? a + 360 : a;
  return r >= 360 ? 0 : r + 0; // + 0: no -0
}

/** FRotator::NormalizeAxis: an angle brought between -180 (excluded) and 180 (included), as Get Actor Rotation gives it. */
export function normalizeAxis(angle: number): number {
  const r = clampAxis(angle);
  return r > 180 ? r - 360 : r;
}

/** FMath::ClampAngle: the angle clamped between min and max, the short way round. */
export function clampAngle(angle: number, min: number, max: number): number {
  const half = clampAxis(max - min) * 0.5;
  const center = clampAxis(min + half);
  const displacement = normalizeAxis(angle - center);
  if (displacement > half) return normalizeAxis(center + half);
  if (displacement < -half) return normalizeAxis(center - half);
  return normalizeAxis(angle);
}

/** One frame of APlayerController::UpdateRotation: the input added, then the camera manager's limits. */
export function updateControlRotation(control: Rotation, input: Rotation): Rotation {
  const pitch = clampAngle(control.pitch + input.pitch, -VIEW_PITCH_MAX, VIEW_PITCH_MAX);
  return { pitch: clampAxis(pitch), yaw: clampAxis(control.yaw + input.yaw), roll: clampAxis(control.roll + input.roll) };
}
