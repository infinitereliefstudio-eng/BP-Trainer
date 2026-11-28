/**
 * Line Trace By Channel in 3D (V7.94): a ray stopped by the first shape
 * that blocks its channel, at the heights it spans, or by the level's floor.
 *
 * What blocks, following UE's default collision presets: a Static Mesh that
 * blocks (BlockAll) with queries enabled stops both channels; a Box Collision
 * (a trigger, OverlapAll) stops neither; the player's capsule (Pawn preset)
 * ignores Visibility and blocks Camera. Being hidden changes nothing.
 * The floor (UE's Floor of a new level, a Static Mesh) blocks both, once a ray
 * goes below Z = 0; a ray that runs on it, at Z = 0, does not hit it.
 */
import { collisionQueries } from '../types/enums';
import { onFloor } from './characterMovement';
import { componentShape, playerShape, raycast3, type Shape } from './physics';
import type { ActorRT, ComponentRT } from './world';

export const CHANNEL_VISIBILITY = 0;
export const CHANNEL_CAMERA = 1;

export interface TraceHit {
  actor: ActorRT;
  comp?: ComponentRT;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  distance: number;
}

type Vec = { x: number; y: number; z: number };

/** A debug line of a trace: red up to the hit, green after it, as UE draws it. */
export interface DebugLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Heights of its ends and of the hit (V7.94; absent: 0). */
  z1?: number;
  z2?: number;
  hit?: { x: number; y: number; z?: number };
  /** Simulation time until which it stays drawn; Infinity for Persistent. */
  until: number;
}

function blockers(a: ActorRT, channel: number): { comp?: ComponentRT; shape: Shape }[] {
  const out: { comp?: ComponentRT; shape: Shape }[] = [];
  if (a.isPlayer && channel === CHANNEL_CAMERA) out.push({ shape: playerShape(a) });
  for (const c of a.components) {
    if (c.kind !== 'StaticMesh' || !c.props.blocks || !collisionQueries(c.props.collision)) continue;
    const shape = componentShape(a, c);
    if (shape) out.push({ comp: c, shape });
  }
  return out;
}

export function lineTrace(actors: ActorRT[], start: Vec, end: Vec, channel: number, ignore: Set<string>, floor?: ActorRT): TraceHit | undefined {
  const len = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
  if (len < 1e-6) return undefined;
  const d = { x: (end.x - start.x) / len, y: (end.y - start.y) / len, z: (end.z - start.z) / len };
  const at = (t: number) => ({ x: start.x + d.x * t, y: start.y + d.y * t, z: start.z + d.z * t });
  let best: TraceHit | undefined;
  for (const a of actors) {
    if (a.destroyed || ignore.has(a.id)) continue;
    for (const b of blockers(a, channel)) {
      const h = raycast3(b.shape, start, d, len);
      if (!h || (best && h.t >= best.distance)) continue;
      best = { actor: a, comp: b.comp, ...at(h.t), nx: h.nx, ny: h.ny, nz: h.nz, distance: h.t };
    }
  }
  // The floor: crossed from above, from Z >= 0 to below.
  if (floor && !ignore.has(floor.id) && start.z >= 0 && end.z < 0) {
    const t = (start.z / (start.z - end.z)) * len;
    const p = at(t);
    // The Floor is 400 m wide (V7.95): past its edges, the void.
    if ((!best || t < best.distance) && onFloor(p.x, p.y)) best = { actor: floor, ...p, z: 0, nx: 0, ny: 0, nz: 1, distance: t };
  }
  return best;
}
