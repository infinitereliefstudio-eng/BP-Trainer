/**
 * Heights, as in UE (3D-3, V7.92): every scene component has a Location Z, relative to its parent, and a Static Mesh
 * or a Box Collision has a height (`sizeZ`). Both are optional in a project: a project made before V7.92 gets the
 * heights the 3D view used to guess (3D-0), so that nothing it shows moves. A value set in Details or by a node is
 * written and kept.
 *
 * Where the Z of a component stands on it:
 * - a Static Mesh: its base (its pivot sits on the floor, like the walls and the door of UE's Starter Content; UE's
 *   Basic Shapes Cube and Cylinder have theirs in the centre);
 * - a Box Collision: its centre, as in UE (Box Extent around the Location). A new one (V7.98) is UE's: Location Z 0,
 *   Box Extent 32; a lesson's zone is written 200 cm high on the floor (lessons/builder.ts); only a project's box
 *   saved without heights gets the guessed ones below;
 * - a Point Light, a Text Render, a Widget Component: the point itself.
 *
 * Pure functions, no DOM: tested in tests/heights.test.ts.
 */
import type { ComponentKind, ComponentProps } from './project';

/** Height of UE's default character capsule (2 × 88 cm half-height, rounded). */
export const PLAYER_HEIGHT = 180;
/** A door, as in UE's starter content (SM_Door: 210 cm). */
export const DOOR_HEIGHT = 210;
/** A wall: high enough to read as a wall, low enough that the follow camera sees over it. */
export const WALL_HEIGHT = 250;
/** A lamp's post (a thin cylinder): its light sits on top. */
export const POST_HEIGHT = 150;
/** Default height of a Box Collision: the player's capsule fits in. */
export const ZONE_HEIGHT = 200;
/** A Point Light hangs this high when its actor has no post. */
export const LIGHT_HEIGHT = 200;
/** Text Render components float this high. */
export const TEXT_HEIGHT = 120;
/** Widget Components are drawn on the screen where this height of their actor is. */
export const WIDGET_HEIGHT = 160;

type Props = Pick<ComponentProps, 'shape' | 'sizeX' | 'sizeY' | 'blocks'> & Partial<Pick<ComponentProps, 'z' | 'sizeZ'>>;
interface Comp {
  kind: ComponentKind;
  props: Props;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The height a Static Mesh was given before V7.92, from its shape and footprint (`sizeZ` wins when set). */
export function meshHeight(c: { props: Props }): number {
  if (typeof c.props.sizeZ === 'number') return c.props.sizeZ;
  const { shape, sizeX, sizeY, blocks } = c.props;
  if (shape === 'door') return DOOR_HEIGHT;
  const small = Math.min(sizeX, sizeY),
    big = Math.max(sizeX, sizeY);
  if (shape === 'cylinder') return small <= 50 ? POST_HEIGHT : clamp(Math.round(small * 1.1), 40, 160);
  // Thin and long: a wall.
  if (small <= 50 && big >= 120 && big >= small * 3) return WALL_HEIGHT;
  // Large and walked over (blocks off): a pad on the floor (pressure plate, rug, landing zone).
  if (!blocks && small >= 150) return 6;
  return clamp(Math.round(small * 0.9), 20, 140);
}

/** Whether a sibling is a lamp's post: a thin cylinder. */
function isPost(s: Comp): boolean {
  return s.kind === 'StaticMesh' && s.props.shape === 'cylinder' && Math.min(s.props.sizeX, s.props.sizeY) <= 50;
}

/** Height of a Point Light: on top of its actor's post if it has one, otherwise hung at LIGHT_HEIGHT. */
export function lightHeight(siblings: readonly Comp[]): number {
  const post = siblings.find(isPost);
  return post ? meshHeight(post) + 25 : LIGHT_HEIGHT;
}

/** The height of a component that has one (Static Mesh, Box Collision), in cm, before its scale. */
export function sizeZOf(c: Comp): number | undefined {
  if (c.kind === 'StaticMesh') return meshHeight(c);
  if (c.kind === 'BoxCollision') return typeof c.props.sizeZ === 'number' ? c.props.sizeZ : ZONE_HEIGHT;
  return undefined;
}

/** A component's Location Z, relative to its parent: its own, or the one it was drawn at before V7.92. */
export function locationZ(c: Comp, siblings: readonly Comp[]): number {
  if (typeof c.props.z === 'number') return c.props.z;
  switch (c.kind) {
    case 'BoxCollision':
      return (sizeZOf(c) ?? ZONE_HEIGHT) / 2;
    case 'PointLight':
      return lightHeight(siblings);
    case 'TextRender':
      return TEXT_HEIGHT;
    case 'Widget':
      return WIDGET_HEIGHT;
    default:
      return 0;
  }
}

/**
 * Write each component's Location Z and height where it is missing (a project made before V7.92), from the same
 * guesses: done on the copy an actor plays with (createActor), so that the game reads true values.
 */
export function fillHeights<C extends Comp>(components: readonly C[]): void {
  // Read every default first: a light's depends on its siblings as they were.
  const zs = components.map((c) => locationZ(c, components));
  const hs = components.map((c) => sizeZOf(c));
  components.forEach((c, i) => {
    c.props.z = zs[i];
    if (hs[i] !== undefined) c.props.sizeZ = hs[i];
  });
}
