/**
 * UE's Floating Pawn Movement (V8.5): the movement component of a Pawn that flies (a drone), without gravity. Each
 * frame, as UFloatingPawnMovement::TickComponent: the pawn's Add Movement Input of the frame (at most 1 long) steers
 * its Velocity (ApplyControlInputToVelocity: Turning Boost turns it, Acceleration speeds it up to Max Speed × the
 * input's length, Deceleration slows it when nothing pushes), the Kill Z pushes it back up (LimitWorldBounds), then it
 * moves, stopped by the meshes that block it; its Velocity becomes what it really moved.
 *
 * Simplified: only the walls stop it sideways; up and down, only the level's Floor (a mesh above or below does not).
 * Pure, no DOM: tested in tests/floatingMovement.test.ts.
 */
import { inheritedView } from '../model/inheritance';
import { type BlueprintClass, componentDefaults, type Project } from '../model/project';
import type { BlockingHit } from './movement';
import { slideTo } from './movement';
import type { ActorRT, FloatingState } from './world';

export interface FloatingWorld {
  actors: ActorRT[];
  /** The level has its Floor (UE's Floor actor, at Z = 0): the pawn does not go through it. */
  floor: boolean;
  killZ: number;
}

/** UE's IsExceedingMaxSpeed: a 1 % tolerance. */
const exceeding = (v: { vx: number; vy: number; vz: number }, max: number) => v.vx * v.vx + v.vy * v.vy + v.vz * v.vz > max * max * 1.01 * 1.01;

/** ApplyControlInputToVelocity, as UE's: `input` is the frame's Add Movement Input, used up. */
export function applyInput(f: FloatingState, input: { x: number; y: number; z: number }, dt: number): void {
  let { x, y, z } = input;
  const len = Math.hypot(x, y, z);
  if (len > 1) {
    x /= len;
    y /= len;
    z /= len;
  }
  const analog = Math.min(1, len);
  const max = f.maxSpeed * analog;
  const over = exceeding(f, max);
  const speed = Math.hypot(f.vx, f.vy, f.vz);
  if (analog > 0 && !over) {
    // Change direction faster than the acceleration alone would, never faster than it goes.
    if (speed > 0) {
      const k = Math.max(0, Math.min(1, dt * f.turningBoost));
      f.vx += (x * speed - f.vx) * k;
      f.vy += (y * speed - f.vy) * k;
      f.vz += (z * speed - f.vz) * k;
    }
  } else if (speed > 0) {
    // Nothing pushes (or too fast): Deceleration slows it, never below the max it started above.
    let s = Math.max(speed - Math.abs(f.deceleration) * dt, 0);
    if (over && s < max) s = max;
    f.vx *= s / speed;
    f.vy *= s / speed;
    f.vz *= s / speed;
  }
  const cap = exceeding(f, max) ? Math.hypot(f.vx, f.vy, f.vz) : max;
  const a = Math.abs(f.acceleration) * dt;
  f.vx += x * a;
  f.vy += y * a;
  f.vz += z * a;
  const now = Math.hypot(f.vx, f.vy, f.vz);
  if (now > cap) {
    const k = cap / now;
    f.vx *= k;
    f.vy *= k;
    f.vz *= k;
  }
}

/** One frame of the pawn `p` with its Floating Pawn Movement: Event Hit's blocking hits. */
export function moveFloating(p: ActorRT, input: { x: number; y: number; z: number }, w: FloatingWorld, dt: number): BlockingHit[] {
  const f = p.floating!;
  applyInput(f, input, dt);
  // LimitWorldBounds: under the Kill Z, it is pushed back up instead of being destroyed.
  let corrected = false;
  if (p.z < w.killZ) {
    f.vz = Math.min(f.maxSpeed, w.killZ - p.z + 2);
    corrected = true;
  }
  const x0 = p.x,
    y0 = p.y,
    z0 = p.z;
  p.z += f.vz * dt;
  if (w.floor && p.z < 0) p.z = 0;
  const hits = slideTo(p, p.x + f.vx * dt, p.y + f.vy * dt, w.actors);
  if (!corrected && dt > 0) {
    // As UE: the velocity is what it really moved (a wall stops it, the floor too).
    f.vx = (p.x - x0) / dt;
    f.vy = (p.y - y0) / dt;
    f.vz = (p.z - z0) / dt;
  }
  return hits;
}

/** The Floating Pawn Movement of a Pawn's class, its own or inherited (V8.5); none for a Character (it has its Character Movement). */
export function floatingOf(p: Project | undefined, cls: BlueprintClass | undefined): FloatingState | undefined {
  if (!cls || cls.parent === 'Character') return undefined;
  const c = inheritedView(cls, p).components.find((k) => k.kind === 'FloatingPawnMovement');
  if (!c) return undefined;
  const d = componentDefaults('FloatingPawnMovement');
  const num = (v: number | undefined, def: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : (def ?? 0));
  return {
    maxSpeed: Math.max(0, num(c.props.maxSpeed, d.maxSpeed)),
    acceleration: num(c.props.acceleration, d.acceleration),
    deceleration: num(c.props.deceleration, d.deceleration),
    turningBoost: Math.max(0, num(c.props.turningBoost, d.turningBoost)),
    vx: 0,
    vy: 0,
    vz: 0,
  };
}
