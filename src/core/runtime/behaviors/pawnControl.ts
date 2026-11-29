/** Add Movement Input and the Control Rotation (3D-7, V8.1): nodes of nodes/library/pawnControl.ts. */
import { toVec } from '../values';
import type { Behavior } from './types';

const DEG = Math.PI / 180;
/** UE's legacy input scales of the Player Controller (Input Yaw Scale 2,5, Input Pitch Scale -2,5). */
export const INPUT_YAW_SCALE = 2.5;
export const INPUT_PITCH_SCALE = -2.5;
/** The Pitch limits of UE's camera manager (View Pitch Min / Max). */
const PITCH_MAX = 89.9;

/** UE's rotator, as the app keeps it: X Roll, Y Pitch, Z Yaw. */
const rotator = (r: { pitch: number; yaw: number; roll: number }) => ({ x: r.roll, y: r.pitch, z: r.yaw });

export const pawnControlBehaviors: Record<string, Behavior> = {
  'pawn.addMovementInput': {
    exec: (cx) => {
      const a = cx.world.actor(cx.in('target'), 'Target');
      // Only a controlled pawn moves (UE: no controller, the input is dropped unless Force).
      if (a && a === cx.world.controlledPawn()) {
        const d = toVec(cx.in('direction'));
        const k = cx.num('scale');
        const p = a.pendingInput ?? { x: 0, y: 0, z: 0 };
        a.pendingInput = { x: p.x + d.x * k, y: p.y + d.y * k, z: p.z + d.z * k };
      }
      return ['then'];
    },
  },
  'pawn.addControllerYawInput': {
    exec: (cx) => {
      const a = cx.world.actor(cx.in('target'), 'Target');
      if (a && a === cx.world.controlledPawn()) cx.world.controlRotation.yaw += cx.num('val') * INPUT_YAW_SCALE;
      return ['then'];
    },
  },
  'pawn.addControllerPitchInput': {
    exec: (cx) => {
      const a = cx.world.actor(cx.in('target'), 'Target');
      if (a && a === cx.world.controlledPawn()) {
        const r = cx.world.controlRotation;
        r.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, r.pitch + cx.num('val') * INPUT_PITCH_SCALE));
      }
      return ['then'];
    },
  },
  'pawn.getControlRotation': {
    pure: (cx) => {
      const a = cx.world.actor(cx.in('target'), 'Target');
      // A pawn with no controller has none: zero, as UE's GetControlRotation.
      return { result: a && a === cx.world.controlledPawn() ? rotator(cx.world.controlRotation) : { x: 0, y: 0, z: 0 } };
    },
  },
  'math.getForwardVector': {
    pure: (cx) => {
      const r = toVec(cx.in('rot'));
      const p = r.y * DEG,
        y = r.z * DEG;
      return { result: { x: Math.cos(p) * Math.cos(y), y: Math.cos(p) * Math.sin(y), z: Math.sin(p) } };
    },
  },
  'math.getRightVector': {
    pure: (cx) => {
      const r = toVec(cx.in('rot'));
      const y = r.z * DEG;
      // Roll ignored: the app's rotations have no Roll (Pitch and Roll are in the BACKLOG).
      return { result: { x: -Math.sin(y), y: Math.cos(y), z: 0 } };
    },
  },
};
