/**
 * The 3D view's camera during Play (3D-0, V7.77): high and behind, at a fixed angle, following the player, like a
 * game made from UE's Top Down template. It never turns: the joystick keeps pushing the way the screen shows, as in
 * the top view, so no lesson changes direction. Two fingers pinch to come closer or go further.
 *
 * Axes: the level's X and Y (cm, Y down the screen in the top view) are three.js's X and Z; three.js's Y is up.
 * The camera stands on the side of +Y (the bottom of the top view) and looks towards -Y.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import type { Point } from '../camera';

export const MIN_DISTANCE = 600;
export const MAX_DISTANCE = 4200;
/** Angle under the horizon, in degrees: steep enough to see over the walls, low enough to see heights. */
const PITCH = 55;
const DEG = Math.PI / 180;

export class FollowCamera {
  /** A narrow field of view: a phone in landscape is wide, and a wide angle would bend the edges of the level. */
  readonly three = new PerspectiveCamera(34, 1, 10, 40000);
  /** It shows a pawn's Camera (3D-8), not its own follow view. */
  private viewing = false;
  /** Distance from the point looked at, in cm. */
  distance = 1700;
  /** The point looked at (level X, level Y), and its height: the player's feet (V7.95: a Character climbs and falls). */
  readonly target = { x: 0, y: 0 };
  h = 0;
  private width = 1;
  private height = 1;
  private placed = false;
  private readonly v = new Vector3();

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.three.aspect = this.width / this.height;
    this.three.updateProjectionMatrix();
  }

  zoomBy(factor: number): void {
    this.distance = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, this.distance / factor));
  }

  /** Follow (x, y) at height `h` smoothly; the first call jumps there. `dt` in seconds. Heights follow slower: a jump barely moves the view. */
  follow(x: number, y: number, dt: number, h = 0): void {
    if (!this.placed) {
      this.target.x = x;
      this.target.y = y;
      this.h = h;
      this.placed = true;
    } else {
      const k = 1 - Math.exp(-Math.max(0, dt) * 8);
      this.target.x += (x - this.target.x) * k;
      this.target.y += (y - this.target.y) * k;
      this.h += (h - this.h) * (1 - Math.exp(-Math.max(0, dt) * 3));
    }
    this.place();
  }

  /** Look at (x, y) at once, without following there: a new level (Open Level), a new Player Start (V7.81). */
  jumpTo(x: number, y: number, h = 0): void {
    this.target.x = x;
    this.target.y = y;
    this.h = h;
    this.placed = true;
    this.place();
  }

  /**
   * Show what the pawn's Camera sees (3D-8): its place and rotation, its horizontal Field Of View (UE's) turned into
   * three.js's vertical one. The next follow() starts from there again, smoothly.
   */
  view(v: { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }): void {
    const vfov = 2 * Math.atan(Math.tan((v.fov * DEG) / 2) / this.three.aspect);
    if (Math.abs(this.three.fov - vfov / DEG) > 1e-3) {
      this.three.fov = vfov / DEG;
      this.three.updateProjectionMatrix();
    }
    const cp = Math.cos(v.pitch * DEG);
    this.three.position.set(v.x, v.z, v.y);
    this.three.lookAt(v.x + cp * Math.cos(v.yaw * DEG), v.z + Math.sin(v.pitch * DEG), v.y + cp * Math.sin(v.yaw * DEG));
    this.three.updateMatrixWorld();
    this.target.x = v.x;
    this.target.y = v.y;
    this.h = v.z;
    this.viewing = true;
  }

  /** Put the three.js camera where `target` and `distance` say. */
  place(): void {
    // Back from a pawn's Camera: the follow camera's own Field Of View again.
    if (this.viewing) {
      this.viewing = false;
      this.three.fov = 34;
      this.three.updateProjectionMatrix();
    }
    const p = PITCH * DEG;
    // Look a little ahead of the player (towards the top of the screen), where he is going more often than not.
    const ahead = this.distance * 0.06;
    const tx = this.target.x,
      tz = this.target.y - ahead;
    this.three.position.set(tx, this.h + Math.sin(p) * this.distance, tz + Math.cos(p) * this.distance);
    this.three.lookAt(tx, this.h, tz);
    this.three.updateMatrixWorld();
  }

  /** Where a point of the level at height `h` (cm) is on the screen, in CSS px. */
  toScreen(wx: number, wy: number, h = 0): Point {
    this.v.set(wx, h, wy).project(this.three);
    return { x: ((this.v.x + 1) / 2) * this.width, y: ((1 - this.v.y) / 2) * this.height };
  }

  /** Normalised device coordinates of a screen point, for the Raycaster. */
  ndc(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx / this.width) * 2 - 1, y: 1 - (sy / this.height) * 2 };
  }
}
