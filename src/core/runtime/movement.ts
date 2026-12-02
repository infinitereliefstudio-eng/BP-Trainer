/** The player's walk: joystick direction, UE's default speed, pushed out of blocking meshes. */
import { collisionBlocks } from '../types/enums';
import { PLAYER_HEIGHT } from '../model/heights';
import { componentShape, pushOut, sameHeights } from './physics';
import { feetZ, PLAYER_RADIUS, PLAYER_SPEED, type ActorRT, type ComponentRT } from './world';

/** The player was stopped by a mesh this frame: where, and the surface normal (towards the player). */
export interface BlockingHit {
  actor: ActorRT;
  /** The component hit; none for the level's Floor (V7.97: a Character lands on it). */
  comp?: ComponentRT;
  x: number;
  y: number;
  nx: number;
  ny: number;
  /** The height of the hit (V7.97): a Character's capsule centre against a wall, its feet on a floor. Absent: 0. */
  z?: number;
  /** The normal's Z (V7.97): 1 for a floor it lands on, -1 for a ceiling it bumps into. Absent: 0. */
  nz?: number;
}

export function movePlayer(player: ActorRT, move: { x: number; y: number }, actors: ActorRT[], dt: number): BlockingHit[] {
  let { x: mx, y: my } = move;
  const len = Math.hypot(mx, my);
  if (len < 0.05) return [];
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  player.yaw = (Math.atan2(my, mx) * 180) / Math.PI;
  return slideTo(player, player.x + mx * PLAYER_SPEED * dt, player.y + my * PLAYER_SPEED * dt, actors);
}

/**
 * Move the pawn to (nx, ny), pushed out of the meshes that block it at its capsule's heights: what stands at those
 * heights blocks it (V7.94), it passes under a raised mesh. The app's walk and the Floating Pawn Movement (V8.5) use it.
 */
export function slideTo(player: ActorRT, nx: number, ny: number, actors: ActorRT[]): BlockingHit[] {
  const hits = new Map<string, BlockingHit>();
  const capsule = { z0: feetZ(player), z1: feetZ(player) + PLAYER_HEIGHT };
  for (let iter = 0; iter < 3; iter++) {
    for (const a of actors) {
      if (a.destroyed) continue;
      for (const c of a.components) {
        if (c.kind !== 'StaticMesh' || !c.props.blocks || !collisionBlocks(c.props.collision)) continue;
        const s = componentShape(a, c);
        if (!s || !sameHeights(capsule, s)) continue;
        const [px, py] = pushOut(nx, ny, PLAYER_RADIUS, s);
        const d = Math.hypot(px - nx, py - ny);
        if (d > 1e-6 && !hits.has(c.id + a.id)) {
          const ux = (px - nx) / d,
            uy = (py - ny) / d;
          hits.set(c.id + a.id, { actor: a, comp: c, x: px - ux * PLAYER_RADIUS, y: py - uy * PLAYER_RADIUS, nx: ux, ny: uy });
        }
        nx = px;
        ny = py;
      }
    }
  }
  player.x = nx;
  player.y = ny;
  return [...hits.values()];
}

/** Would the pawn, standing at this spot, be inside a mesh that blocks it (UE: an occupied Player Start)? */
export function blockedAt(x: number, y: number, actors: ActorRT[], z = 0): boolean {
  const capsule = { z0: z, z1: z + PLAYER_HEIGHT };
  for (const a of actors) {
    if (a.destroyed) continue;
    for (const c of a.components) {
      if (c.kind !== 'StaticMesh' || !c.props.blocks || !collisionBlocks(c.props.collision)) continue;
      const s = componentShape(a, c);
      if (!s || !sameHeights(capsule, s)) continue;
      const [px, py] = pushOut(x, y, PLAYER_RADIUS, s);
      if (Math.hypot(px - x, py - y) > 1e-6) return true;
    }
  }
  return false;
}
