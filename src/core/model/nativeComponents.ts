/**
 * The components a native class gives every Blueprint of it (V7.97), as UE's Components panel lists them, inherited
 * and not removable. Only ACharacter has some here: CapsuleComponent (its root), ArrowComponent and Mesh attached
 * to it, and CharacterMovement, a movement component with no place in the actor.
 */
import { rootParent } from './inheritance';
import type { BlueprintClass, Project } from './project';

export type NativeComponentId = 'capsule' | 'arrow' | 'mesh' | 'movement';

export interface NativeComponent {
  id: NativeComponentId;
  /** The variable name, as UE shows it first (CapsuleComponent). */
  name: string;
  /** The subobject name UE shows after it, in parentheses (CollisionCylinder). */
  subobject: string;
  /** Its class, as the second line of the row (Capsule Component). */
  kind: string;
  /** A scene component (in the tree, under the root) or not (listed under the tree). */
  scene: boolean;
  /** Attached to the root (indented under it). */
  child?: boolean;
}

/** ACharacter's components, in the order of UE's Components panel. */
export const CHARACTER_COMPONENTS: NativeComponent[] = [
  { id: 'capsule', name: 'CapsuleComponent', subobject: 'CollisionCylinder', kind: 'Capsule Component', scene: true },
  { id: 'arrow', name: 'Arrow', subobject: 'Arrow', kind: 'Arrow Component', scene: true, child: true },
  { id: 'mesh', name: 'Mesh', subobject: 'CharacterMesh0', kind: 'Skeletal Mesh Component', scene: true, child: true },
  { id: 'movement', name: 'CharacterMovement', subobject: 'CharMoveComp', kind: 'Character Movement Component', scene: false },
];

/** The capsule of every Character in UE (ACharacter's constructor): its radius and half height, in cm. */
export const CAPSULE_RADIUS = 34;
export const CAPSULE_HALF_HEIGHT = 88;

/** The components this Blueprint inherits from its native class (none but for a Character). */
export function nativeComponentsOf(p: Project | undefined, cls: BlueprintClass): NativeComponent[] {
  return rootParent(p, cls) === 'Character' ? CHARACTER_COMPONENTS : [];
}

export const nativeComponent = (id: string): NativeComponent | undefined => CHARACTER_COMPONENTS.find((c) => c.id === id);

/** How a row names it: « CapsuleComponent (CollisionCylinder) ». */
export const nativeLabel = (c: NativeComponent): string => `${c.name} (${c.subobject})`;
