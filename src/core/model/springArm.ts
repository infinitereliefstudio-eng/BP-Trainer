/**
 * The Spring Arm's socket in the editor (V8.5): in UE's viewports, what hangs on a Spring Arm (its Camera) is at the
 * end of the arm, Target Arm Length behind its pivot, along the arm's own rotation (in the editor, no collision and no
 * Control Rotation). The arm's length is in centimetres, never stretched by a scale, as in UE. Only a direct child of
 * a Spring Arm is moved this way.
 */
import type { Component } from './project';

const DEG = Math.PI / 180;

/** Target Arm Length of a Spring Arm (UE: 300). */
export const armLength = (arm: Pick<Component, 'props'>): number => Math.max(0, arm.props.targetArmLength ?? 300);

/** From a Spring Arm's pivot to its end, given its world Yaw. */
export function armVector(arm: Pick<Component, 'props'>, yaw: number): { x: number; y: number } {
  const l = armLength(arm);
  return { x: -Math.cos(yaw * DEG) * l, y: -Math.sin(yaw * DEG) * l };
}

/** How far a component is moved to its Spring Arm's end, given the world Yaw of a component; (0, 0) if it is not on an arm. */
export function socketOffset<C extends Pick<Component, 'id' | 'kind' | 'parent' | 'props'>>(list: readonly C[], c: C, yawOf: (arm: C) => number): { x: number; y: number } {
  const arm = c.parent ? list.find((k) => k.id === c.parent && k.kind === 'SpringArm') : undefined;
  return arm ? armVector(arm, yawOf(arm)) : { x: 0, y: 0 };
}
