/**
 * Just enough geometry: footprints on the floor (oriented boxes and circles), each raised between two heights since
 * 3D-4 (V7.94), as nothing tilts yet: overlap tests (separating axis, and the heights), pushing the player out of
 * walls, and rays in 3D for Line Trace.
 */
import { PLAYER_HEIGHT, sizeZOf } from '../model/heights';
import { collisionQueries } from '../types/enums';
import { componentTransform, feetZ, PLAYER_RADIUS, type ActorRT, type ComponentRT } from './world';

/** The heights a shape spans (absent: all of them, as a probe of the editor's top view). */
interface Span {
  z0?: number;
  z1?: number;
}

export type Shape =
  | ({ kind: 'obb'; cx: number; cy: number; hx: number; hy: number; angle: number } & Span)
  | ({ kind: 'circle'; cx: number; cy: number; r: number } & Span);

/** Do two shapes share some height? Touching (a box on the floor, a mesh on a mesh) is not overlapping. */
export function sameHeights(a: Span, b: Span): boolean {
  return (a.z0 ?? -Infinity) < (b.z1 ?? Infinity) && (b.z0 ?? -Infinity) < (a.z1 ?? Infinity);
}

const DEG = Math.PI / 180;

/** Footprint of a component in world space, or undefined if it has none. */
export function componentShape(actor: ActorRT, c: ComponentRT): Shape | undefined {
  const t = componentTransform(actor, c);
  const a = t.yaw * DEG;
  // Size × world scale (V7.83): what is drawn and what collides, as UE scales a mesh or a box by its Scale.
  const w = c.props.sizeX * Math.abs(t.sx),
    d = c.props.sizeY * Math.abs(t.sy);
  // Its heights (V7.94): a box around its Location Z, a mesh up from its base (model/heights.ts), stretched by Scale Z.
  const h = (sizeZOf(c) ?? 0) * Math.abs(t.sz);
  if (c.kind === 'BoxCollision') {
    return { kind: 'obb', cx: t.x, cy: t.y, hx: w / 2, hy: d / 2, angle: a, z0: t.z - h / 2, z1: t.z + h / 2 };
  }
  if (c.kind === 'StaticMesh') {
    const span = { z0: t.z, z1: t.z + h };
    if (c.props.shape === 'cylinder') return { kind: 'circle', cx: t.x, cy: t.y, r: Math.max(w, c.props.sizeX * Math.abs(t.sy)) / 2, ...span };
    if (c.props.shape === 'door') {
      // A door pivots on its hinge: the mesh spans 0..sizeX along its local X.
      const half = w / 2;
      return { kind: 'obb', cx: t.x + Math.cos(a) * half, cy: t.y + Math.sin(a) * half, hx: half, hy: d / 2, angle: a, ...span };
    }
    return { kind: 'obb', cx: t.x, cy: t.y, hx: w / 2, hy: d / 2, angle: a, ...span };
  }
  return undefined;
}

/** The player's capsule, as a cylinder standing on its feet (a Character's Z is the capsule's centre, V7.95). */
export function playerShape(p: ActorRT): Shape {
  const f = feetZ(p);
  return { kind: 'circle', cx: p.x, cy: p.y, r: PLAYER_RADIUS, z0: f, z1: f + PLAYER_HEIGHT };
}

/**
 * Shapes that generate overlap events for an actor: its Box Collisions, plus
 * the capsule for the player. A Blueprint player's own zones count too, as
 * every component of a Pawn does in UE.
 */
export function overlapShapes(actor: ActorRT): { comp?: ComponentRT; shape: Shape }[] {
  const out: { comp?: ComponentRT; shape: Shape }[] = actor.isPlayer ? [{ shape: playerShape(actor) }] : [];
  for (const c of actor.components) {
    if (c.kind !== 'BoxCollision' || !collisionQueries(c.props.collision)) continue;
    const s = componentShape(actor, c);
    if (s) out.push({ comp: c, shape: s });
  }
  return out;
}

function corners(b: Extract<Shape, { kind: 'obb' }>): [number, number][] {
  const c = Math.cos(b.angle),
    s = Math.sin(b.angle);
  const pts: [number, number][] = [];
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    const lx = sx * b.hx,
      ly = sy * b.hy;
    pts.push([b.cx + lx * c - ly * s, b.cy + lx * s + ly * c]);
  }
  return pts;
}

/** Closest point of a box to a point, in world space. */
function closestOnObb(b: Extract<Shape, { kind: 'obb' }>, px: number, py: number): [number, number] {
  const c = Math.cos(b.angle),
    s = Math.sin(b.angle);
  const dx = px - b.cx,
    dy = py - b.cy;
  const lx = Math.max(-b.hx, Math.min(b.hx, dx * c + dy * s));
  const ly = Math.max(-b.hy, Math.min(b.hy, -dx * s + dy * c));
  return [b.cx + lx * c - ly * s, b.cy + lx * s + ly * c];
}

export function overlaps(a: Shape, b: Shape): boolean {
  if (!sameHeights(a, b)) return false;
  if (a.kind === 'circle' && b.kind === 'circle') return Math.hypot(a.cx - b.cx, a.cy - b.cy) < a.r + b.r;
  if (a.kind === 'circle' && b.kind === 'obb') {
    const [qx, qy] = closestOnObb(b, a.cx, a.cy);
    return Math.hypot(a.cx - qx, a.cy - qy) < a.r;
  }
  if (a.kind === 'obb' && b.kind === 'circle') return overlaps(b, a);
  // Two boxes: separating axis theorem on the four edge normals.
  const A = a as Extract<Shape, { kind: 'obb' }>;
  const B = b as Extract<Shape, { kind: 'obb' }>;
  const ca = corners(A),
    cb = corners(B);
  for (const angle of [A.angle, A.angle + Math.PI / 2, B.angle, B.angle + Math.PI / 2]) {
    const ax = Math.cos(angle),
      ay = Math.sin(angle);
    const pa = ca.map(([x, y]) => x * ax + y * ay);
    const pb = cb.map(([x, y]) => x * ax + y * ay);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}

/** Do two footprints overlap on the floor, whatever their heights (what a Character stands on, V7.95)? */
export function footprintsOverlap(a: Shape, b: Shape): boolean {
  return overlaps({ ...a, z0: undefined, z1: undefined }, { ...b, z0: undefined, z1: undefined });
}

/** Move a circle out of a blocking shape; returns the corrected centre. */
export function pushOut(px: number, py: number, r: number, wall: Shape): [number, number] {
  if (wall.kind === 'circle') {
    const dx = px - wall.cx,
      dy = py - wall.cy;
    const d = Math.hypot(dx, dy);
    const min = r + wall.r;
    if (d >= min || d === 0) return [px, py];
    return [wall.cx + (dx / d) * min, wall.cy + (dy / d) * min];
  }
  const [qx, qy] = closestOnObb(wall, px, py);
  const dx = px - qx,
    dy = py - qy;
  const d = Math.hypot(dx, dy);
  if (d >= r) return [px, py];
  if (d > 1e-6) return [qx + (dx / d) * r, qy + (dy / d) * r];
  // Centre inside the box: leave along the shortest local axis.
  const c = Math.cos(wall.angle),
    s = Math.sin(wall.angle);
  const lx = (px - wall.cx) * c + (py - wall.cy) * s;
  const ly = -(px - wall.cx) * s + (py - wall.cy) * c;
  const outX = wall.hx - Math.abs(lx);
  const outY = wall.hy - Math.abs(ly);
  let nx = lx,
    ny = ly;
  if (outX < outY) nx = Math.sign(lx || 1) * (wall.hx + r);
  else ny = Math.sign(ly || 1) * (wall.hy + r);
  return [wall.cx + nx * c - ny * s, wall.cy + nx * s + ny * c];
}

/** Where a ray meets a shape: distance from its start, and the surface normal there. */
export interface RayHit {
  t: number;
  nx: number;
  ny: number;
}

/**
 * First intersection of the ray from (ox, oy) along the unit direction
 * (dx, dy), within `len`. A ray that starts inside the shape hits at once
 * (distance 0), as a UE trace that starts penetrating does.
 */
export function raycast(shape: Shape, ox: number, oy: number, dx: number, dy: number, len: number): RayHit | undefined {
  if (shape.kind === 'circle') {
    const mx = ox - shape.cx,
      my = oy - shape.cy;
    const c = mx * mx + my * my - shape.r * shape.r;
    if (c <= 0) return { t: 0, nx: -dx, ny: -dy };
    const b = mx * dx + my * dy;
    const disc = b * b - c;
    if (b > 0 || disc < 0) return undefined;
    const t = -b - Math.sqrt(disc);
    if (t > len) return undefined;
    const px = ox + dx * t - shape.cx,
      py = oy + dy * t - shape.cy;
    const d = Math.hypot(px, py) || 1;
    return { t, nx: px / d, ny: py / d };
  }
  // Box: slab test in the box's own axes.
  const c = Math.cos(shape.angle),
    s = Math.sin(shape.angle);
  const lox = (ox - shape.cx) * c + (oy - shape.cy) * s;
  const loy = -(ox - shape.cx) * s + (oy - shape.cy) * c;
  const ldx = dx * c + dy * s;
  const ldy = -dx * s + dy * c;
  if (Math.abs(lox) <= shape.hx && Math.abs(loy) <= shape.hy) return { t: 0, nx: -dx, ny: -dy };
  let tMin = -Infinity,
    tMax = Infinity;
  let nx = 0,
    ny = 0;
  for (const [o, d, h, ax, ay] of [
    [lox, ldx, shape.hx, 1, 0],
    [loy, ldy, shape.hy, 0, 1],
  ]) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(o) > h) return undefined;
      continue;
    }
    let t1 = (-h - o) / d,
      t2 = (h - o) / d;
    let sign = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = ax * sign;
      ny = ay * sign;
    }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return undefined;
  }
  if (tMin < 0 || tMin > len) return undefined;
  return { t: tMin, nx: nx * c - ny * s, ny: nx * s + ny * c };
}

/** Where a ray meets a shape in 3D: distance from its start, and the surface normal there. */
export interface RayHit3 {
  t: number;
  nx: number;
  ny: number;
  nz: number;
}

/** The part of the line o + d·t (d not unit, horizontal part only) inside a footprint, and the side it enters by. */
function footprintSpan(shape: Shape, ox: number, oy: number, dx: number, dy: number): { t0: number; t1: number; nx: number; ny: number } | undefined {
  if (shape.kind === 'circle') {
    const mx = ox - shape.cx,
      my = oy - shape.cy;
    const a = dx * dx + dy * dy;
    const c = mx * mx + my * my - shape.r * shape.r;
    if (a < 1e-12) return c <= 0 ? { t0: -Infinity, t1: Infinity, nx: 0, ny: 0 } : undefined;
    const b = mx * dx + my * dy;
    const disc = b * b - a * c;
    if (disc < 0) return undefined;
    const r = Math.sqrt(disc);
    const t0 = (-b - r) / a,
      t1 = (-b + r) / a;
    const px = mx + dx * t0,
      py = my + dy * t0;
    const n = Math.hypot(px, py) || 1;
    return { t0, t1, nx: px / n, ny: py / n };
  }
  const c = Math.cos(shape.angle),
    s = Math.sin(shape.angle);
  const lox = (ox - shape.cx) * c + (oy - shape.cy) * s;
  const loy = -(ox - shape.cx) * s + (oy - shape.cy) * c;
  const ldx = dx * c + dy * s;
  const ldy = -dx * s + dy * c;
  let t0 = -Infinity,
    t1 = Infinity;
  let nx = 0,
    ny = 0;
  for (const [o, d, h, ax, ay] of [
    [lox, ldx, shape.hx, 1, 0],
    [loy, ldy, shape.hy, 0, 1],
  ]) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(o) > h) return undefined;
      continue;
    }
    let a1 = (-h - o) / d,
      a2 = (h - o) / d;
    let sign = -1;
    if (a1 > a2) {
      [a1, a2] = [a2, a1];
      sign = 1;
    }
    if (a1 > t0) {
      t0 = a1;
      nx = ax * sign;
      ny = ay * sign;
    }
    t1 = Math.min(t1, a2);
    if (t0 > t1) return undefined;
  }
  return { t0, t1, nx: nx * c - ny * s, ny: nx * s + ny * c };
}

/**
 * First intersection of the ray from `o` along the unit direction `d` (3D), within `len`, with a footprint raised
 * between its heights (V7.94). A ray that starts inside hits at once (distance 0), as a UE trace that starts
 * penetrating does. A ray along a face (a trace at Z = 0 against a mesh standing on the floor) counts as inside.
 */
export function raycast3(shape: Shape, o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, len: number): RayHit3 | undefined {
  const f = footprintSpan(shape, o.x, o.y, d.x, d.y);
  if (!f) return undefined;
  let t0 = f.t0,
    t1 = f.t1;
  let n = { nx: f.nx, ny: f.ny, nz: 0 };
  const z0 = shape.z0 ?? -Infinity,
    z1 = shape.z1 ?? Infinity;
  if (Math.abs(d.z) < 1e-12) {
    if (o.z < z0 || o.z > z1) return undefined;
  } else {
    let a = (z0 - o.z) / d.z,
      b = (z1 - o.z) / d.z;
    // Going up, it enters by the bottom face; going down, by the top.
    const nz = d.z > 0 ? -1 : 1;
    if (a > b) [a, b] = [b, a];
    if (a > t0) {
      t0 = a;
      n = { nx: 0, ny: 0, nz };
    }
    t1 = Math.min(t1, b);
  }
  if (t0 > t1 || t1 < 0) return undefined;
  if (t0 <= 0) return { t: 0, nx: -d.x, ny: -d.y, nz: -d.z };
  if (t0 > len) return undefined;
  return { t: t0, ...n };
}
