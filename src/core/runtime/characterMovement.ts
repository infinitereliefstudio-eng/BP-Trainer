/**
 * A Character's Character Movement (3D-5, V7.95), as UE's UCharacterMovementComponent, in the app's simple world
 * (footprints raised between two heights, nothing tilts):
 * - Walking: the joystick gives the velocity (Max Walk Speed); a ledge up to Max Step Height (45 cm) is walked up,
 *   down to 45 cm walked down; past it, the Character starts Falling, keeping its speed.
 * - Falling: the world's gravity (-980 cm/s² × Gravity Scale), down to the Terminal Velocity (4000 cm/s); the joystick
 *   only steers a little (Air Control × Max Acceleration). It lands on the first floor under it: Event On Landed.
 * - Jump: with Jump Max Count 1 and Jump Max Hold Time 0 (UE's defaults), only from a floor; the velocity's Z becomes
 *   Jump Z Velocity. Launch Character replaces or adds a velocity.
 * - A floor that moves (a lift, a platform) carries the Character standing on it (UE's movement base).
 * The Location Z of a Character is the centre of its capsule (PLAYER_HALF_HEIGHT above its feet).
 * No DOM: tested in tests/characterMovement.test.ts.
 */
import { GRAVITY_Z, MAX_ACCELERATION, MAX_STEP_HEIGHT, TERMINAL_VELOCITY } from '../model/characterMovement';
import { PLAYER_HEIGHT } from '../model/heights';
import { collisionBlocks } from '../types/enums';
import type { BlockingHit } from './movement';
import { componentShape, footprintsOverlap, pushOut, sameHeights, type Shape } from './physics';
import { componentTransform, PLAYER_HALF_HEIGHT, PLAYER_RADIUS, type ActorRT, type CharacterRT, type ComponentRT } from './world';

/** Half the side of the level's Floor (V7.95): the plane drawn in the 3D views, 400 m wide, centred on the origin. */
export const FLOOR_HALF_SIZE = 20000;

/** Is a point on the Floor (when the level has one)? */
export const onFloor = (x: number, y: number): boolean => Math.abs(x) <= FLOOR_HALF_SIZE && Math.abs(y) <= FLOOR_HALF_SIZE;

/** What a Character stands on, or lands on: the top of a mesh, or the level's Floor (no component). */
export interface Support {
  h: number;
  actor: ActorRT;
  comp?: ComponentRT;
}

/** What happened during one move of the Character, for the events the Simulation fires. */
export interface CharacterMoveResult {
  hits: BlockingHit[];
  /** It jumped this frame (Event On Jumped). */
  jumped: boolean;
  /** It landed this frame (Event On Landed): where, on what. */
  landed?: { support: Support; x: number; y: number; z: number };
}

/** Every Static Mesh that blocks the Pawn channel, with its shape. */
function blockingMeshes(actors: ActorRT[], self: ActorRT): { actor: ActorRT; comp: ComponentRT; shape: Shape }[] {
  const out: { actor: ActorRT; comp: ComponentRT; shape: Shape }[] = [];
  for (const a of actors) {
    if (a.destroyed || a === self) continue;
    for (const c of a.components) {
      if (c.kind !== 'StaticMesh' || !c.props.blocks || !collisionBlocks(c.props.collision)) continue;
      const shape = componentShape(a, c);
      if (shape) out.push({ actor: a, comp: c, shape });
    }
  }
  return out;
}

/**
 * The highest floor under the capsule's footprint whose top is at most `maxTop`: the top of a blocking mesh, or the
 * level's Floor (Z = 0) inside its edges.
 */
export function supportUnder(x: number, y: number, maxTop: number, meshes: { actor: ActorRT; comp: ComponentRT; shape: Shape }[], floor?: ActorRT): Support | undefined {
  const foot: Shape = { kind: 'circle', cx: x, cy: y, r: PLAYER_RADIUS };
  let best: Support | undefined;
  for (const m of meshes) {
    const top = m.shape.z1 ?? 0;
    if (top > maxTop + 1e-6 || (best && top <= best.h)) continue;
    if (footprintsOverlap(foot, m.shape)) best = { h: top, actor: m.actor, comp: m.comp };
  }
  if (floor && 0 <= maxTop + 1e-6 && onFloor(x, y) && (!best || best.h < 0)) best = { h: 0, actor: floor };
  return best;
}

/** Where the component a Character stands on is now, to carry it when it moves. */
function baseSpot(actors: ActorRT[], base: NonNullable<CharacterRT['base']>): { x: number; y: number; z: number } | undefined {
  if (!base.comp) return undefined;
  const a = actors.find((k) => k.id === base.actor);
  const c = a && !a.destroyed ? a.components.find((k) => k.id === base.comp) : undefined;
  if (!a || !c) return undefined;
  const t = componentTransform(a, c);
  return { x: t.x, y: t.y, z: t.z };
}

/** Can the Character jump now (UE's CanJump, Jump Max Count 1)? Only from a floor. */
export const canJump = (c: CharacterRT): boolean => !c.falling && c.jumpCount < 1;

/** One frame of the Character's movement. `floor`: the level's Floor, absent when it was deleted. */
/**
 * `faceInput`: the app's movement (a pawn whose graph has no Add Movement Input) turns it toward the joystick at once;
 * a move asked by the graph (3D-7) leaves the rotation to the Simulation (Use Controller Rotation Yaw, Orient Rotation to
 * Movement).
 */
export function moveCharacter(p: ActorRT, input: { x: number; y: number }, actors: ActorRT[], dt: number, floor?: ActorRT, faceInput = true): CharacterMoveResult {
  const c = p.character!;
  const out: CharacterMoveResult = { hits: [], jumped: false };
  const meshes = blockingMeshes(actors, p);
  let feet = p.z - PLAYER_HALF_HEIGHT;

  // The floor it stands on moved (a lift, a platform): it goes with it, as UE's movement base.
  if (!c.falling && c.base) {
    const now = baseSpot(actors, c.base);
    if (now) {
      p.x += now.x - c.base.x;
      p.y += now.y - c.base.y;
      feet += now.z - c.base.z;
    }
  }

  // Launch Character: its velocity replaces (Override) or adds to the Character's, and it is in the air.
  if (c.launch) {
    const l = c.launch;
    c.vx = l.xyOverride ? l.x : c.vx + l.x;
    c.vy = l.xyOverride ? l.y : c.vy + l.y;
    c.vz = l.zOverride ? l.z : c.vz + l.z;
    c.launch = undefined;
    c.falling = true;
    c.base = undefined;
  }

  // The joystick: the speed on a floor, a small push in the air.
  let ix = input.x,
    iy = input.y;
  const len = Math.hypot(ix, iy);
  const pushing = len >= 0.05;
  if (len > 1) {
    ix /= len;
    iy /= len;
  }
  if (!pushing) ix = iy = 0;
  if (!c.falling) {
    c.vx = ix * c.maxWalkSpeed;
    c.vy = iy * c.maxWalkSpeed;
  } else if (pushing) {
    const before = Math.hypot(c.vx, c.vy);
    const a = c.airControl * MAX_ACCELERATION * dt;
    c.vx += ix * a;
    c.vy += iy * a;
    const speed = Math.hypot(c.vx, c.vy);
    const cap = Math.max(c.maxWalkSpeed, before);
    if (speed > cap) {
      c.vx *= cap / speed;
      c.vy *= cap / speed;
    }
  }
  if (pushing && faceInput) p.yaw = (Math.atan2(iy, ix) * 180) / Math.PI;

  // Jump: Jump Z Velocity, from a floor only; the call is used up this frame (Jump Max Hold Time 0).
  if (c.pressedJump) {
    if (canJump(c)) {
      c.vz = c.jumpZVelocity;
      c.falling = true;
      c.jumpCount++;
      c.base = undefined;
      out.jumped = true;
    }
    c.pressedJump = false;
  }

  // Sideways: the meshes at the capsule's heights stop it; on a floor, a ledge up to 45 cm does not (it walks up).
  let nx = p.x + c.vx * dt;
  let ny = p.y + c.vy * dt;
  const span = { z0: feet + (c.falling ? 0.01 : MAX_STEP_HEIGHT), z1: feet + PLAYER_HEIGHT };
  const hits = new Map<string, BlockingHit>();
  for (let iter = 0; iter < 3; iter++) {
    for (const m of meshes) {
      if (!sameHeights(span, m.shape)) continue;
      const [px, py] = pushOut(nx, ny, PLAYER_RADIUS, m.shape);
      const d = Math.hypot(px - nx, py - ny);
      if (d > 1e-6 && !hits.has(m.comp.id + m.actor.id)) {
        const ux = (px - nx) / d,
          uy = (py - ny) / d;
        hits.set(m.comp.id + m.actor.id, { actor: m.actor, comp: m.comp, x: px - ux * PLAYER_RADIUS, y: py - uy * PLAYER_RADIUS, nx: ux, ny: uy, z: feet + PLAYER_HALF_HEIGHT });
      }
      nx = px;
      ny = py;
    }
  }
  out.hits = [...hits.values()];
  p.x = nx;
  p.y = ny;

  // Up and down.
  if (c.falling) {
    // As UE's PhysFalling: the new velocity, then the move by the mean of the old and the new one.
    const before = c.vz;
    c.vz = Math.max(-TERMINAL_VELOCITY, c.vz + GRAVITY_Z * c.gravityScale * dt);
    let next = feet + 0.5 * (before + c.vz) * dt;
    // The head meets the underside of a mesh: it stops rising.
    if (c.vz > 0) {
      for (const m of meshes) {
        const bottom = m.shape.z0 ?? 0;
        if (bottom < feet + PLAYER_HEIGHT - 1e-6 || bottom >= next + PLAYER_HEIGHT) continue;
        if (!footprintsOverlap({ kind: 'circle', cx: p.x, cy: p.y, r: PLAYER_RADIUS }, m.shape)) continue;
        next = bottom - PLAYER_HEIGHT;
        c.vz = 0;
        // UE's falling sweep is blocked by it: Event Hit, as for a wall (V7.97).
        out.hits.push({ actor: m.actor, comp: m.comp, x: p.x, y: p.y, z: bottom, nx: 0, ny: 0, nz: -1 });
      }
    }
    // A floor under it: up to its lower half, so that a capsule sunk in a floor (a teleport) is pushed out of it.
    const s = supportUnder(p.x, p.y, Math.max(feet, next) + PLAYER_HALF_HEIGHT, meshes, floor);
    if (s && next <= s.h && c.vz <= 0) {
      feet = s.h;
      c.vz = 0;
      c.falling = false;
      c.jumpCount = 0;
      out.landed = { support: s, x: p.x, y: p.y, z: s.h };
      // The falling sweep that lands is a blocking hit too: Event Hit with the floor, once (V7.97), as in UE.
      out.hits.push({ actor: s.actor, comp: s.comp, x: p.x, y: p.y, z: s.h, nx: 0, ny: 0, nz: 1 });
      setBase(c, s);
    } else {
      feet = s && s.h > next ? s.h : next;
    }
  } else {
    const s = supportUnder(p.x, p.y, feet + PLAYER_HALF_HEIGHT, meshes, floor);
    if (s && s.h >= feet - MAX_STEP_HEIGHT) {
      feet = s.h;
      c.vz = 0;
      setBase(c, s);
    } else {
      // Walked off a ledge: it falls, keeping its speed (UE: Falling, with the velocity it had).
      c.falling = true;
      c.vz = 0;
      c.base = undefined;
    }
  }
  if (!c.falling) c.groundZ = feet;
  p.z = feet + PLAYER_HALF_HEIGHT;
  return out;
}

function setBase(c: CharacterRT, s: Support): void {
  if (!s.comp) {
    c.base = { actor: s.actor.id, x: 0, y: 0, z: 0 };
    return;
  }
  const t = componentTransform(s.actor, s.comp);
  c.base = { actor: s.actor.id, comp: s.comp.id, x: t.x, y: t.y, z: t.z };
}
