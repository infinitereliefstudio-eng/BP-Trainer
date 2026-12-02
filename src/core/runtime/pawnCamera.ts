/**
 * What the player's pawn's Camera sees (3D-8, V8.2), as UE's camera manager computes it from the view target's
 * Camera Component: the first Camera of the pawn; if it hangs on a Spring Arm, the arm's end, Target Arm Length behind
 * its pivot, along the Control Rotation (Use Pawn Control Rotation) or the arm's own rotation, pulled in toward the pivot
 * when something blocks the Camera channel (Do Collision Test, UE's Probe Size 12). No Camera: undefined, and Play keeps
 * the app's follow camera (docs/PLAN_MARCHE_C.md, question 2).
 *
 * Pure, no DOM, no three.js: tested in tests/pawnCamera.test.ts; drawn by editor/world3d/World3DCanvas.tsx.
 */
import { normalizeAxis } from './controlRotation';
import { CHANNEL_CAMERA, lineTrace } from './trace';
import { socketOffset } from '../model/springArm';
import { componentTransform, type ActorRT, type ComponentRT, type Transform2D } from './world';

export interface PawnView {
  /** Where the camera is, in cm (Z up). */
  x: number;
  y: number;
  z: number;
  /** Where it looks, in degrees. */
  yaw: number;
  pitch: number;
  /** Field Of View, horizontal, in degrees (UE's). */
  fov: number;
}

/** UE's Spring Arm Probe Size: how far from what it hits the camera stops. */
export const PROBE_SIZE = 12;
const DEG = Math.PI / 180;

const forward = (yaw: number, pitch: number) => ({
  x: Math.cos(pitch * DEG) * Math.cos(yaw * DEG),
  y: Math.cos(pitch * DEG) * Math.sin(yaw * DEG),
  z: Math.sin(pitch * DEG),
});

export interface CameraWorld {
  player: ActorRT;
  /** The Player Controller possesses `player` (3D-9): after Unpossess, no pawn's Camera is the view. */
  possessed?: boolean;
  controlRotation: { pitch: number; yaw: number };
  allActors(): ActorRT[];
  levelFloor?: ActorRT;
}

export function pawnView(w: CameraWorld): PawnView | undefined {
  const p = w.player;
  if (p.destroyed || w.possessed === false) return undefined;
  const cam = p.components.find((c) => c.kind === 'Camera');
  if (!cam) return undefined;
  // The view's world rotation, as a component's in UE: -180 to 180 (the Control Rotation is 0 to 360, V8.7).
  const control = { yaw: normalizeAxis(w.controlRotation.yaw), pitch: normalizeAxis(w.controlRotation.pitch) };
  const arm = cam.parent ? p.components.find((c) => c.id === cam.parent && c.kind === 'SpringArm') : undefined;
  const fov = cam.props.fieldOfView ?? 90;
  const camRot = (own: { yaw: number; pitch: number }) => (cam.props.usePawnControlRotation ? { yaw: control.yaw, pitch: control.pitch } : own);
  if (!arm) {
    const t = componentTransform(p, cam);
    return { x: t.x, y: t.y, z: t.z, ...camRot({ yaw: t.yaw, pitch: 0 }), fov };
  }
  const pivot = componentTransform(p, arm);
  const rot = arm.props.usePawnControlRotation ? { yaw: control.yaw, pitch: control.pitch } : { yaw: pivot.yaw, pitch: 0 };
  const f = forward(rot.yaw, rot.pitch);
  let length = Math.max(0, arm.props.targetArmLength ?? 300);
  const end = { x: pivot.x - f.x * length, y: pivot.y - f.y * length, z: pivot.z - f.z * length };
  if (arm.props.doCollisionTest !== false && length > 0) {
    const hit = lineTrace(w.allActors(), { x: pivot.x, y: pivot.y, z: pivot.z }, end, CHANNEL_CAMERA, new Set([p.id]), w.levelFloor);
    if (hit) length = Math.max(0, Math.hypot(hit.x - pivot.x, hit.y - pivot.y, hit.z - pivot.z) - PROBE_SIZE);
  }
  return {
    x: pivot.x - f.x * length,
    y: pivot.y - f.y * length,
    z: pivot.z - f.z * length,
    ...camRot(rot),
    fov,
  };
}

/**
 * Where the editor shows a component (V8.5): a Camera on a Spring Arm at the arm's end, as UE's viewport shows it
 * (model/springArm.ts); any other component where it is.
 */
export function editorTransform(a: ActorRT, c: ComponentRT): Transform2D {
  const t = componentTransform(a, c);
  const o = socketOffset(a.components, c, (arm) => componentTransform(a, arm).yaw);
  return { ...t, x: t.x + o.x, y: t.y + o.y };
}
