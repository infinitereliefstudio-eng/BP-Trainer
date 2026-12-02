/**
 * Runtime state of a simulation: actors spawned from the level, their
 * components, variables and per-node memory. Units are UE's: centimetres
 * and degrees, X to the right and Y downwards on screen (top view).
 */
import type { ComponentKind, ComponentProps } from '../model/project';
import { chainOf, compose, rootComponent } from '../model/scale';
import type { WidgetProps } from '../model/widgets';
import type { Value } from '../types/values';

/**
 * A reference to an actor, one of its components, or one of its events
 * (the red "delegate" pin of a Custom Event). `null` is None.
 */
export type ObjRef =
  | { ref: 'actor'; id: string }
  | { ref: 'component'; actor: string; id: string }
  | { ref: 'delegate'; actor: string; node: string }
  | { ref: 'timer'; id: number };

export type RValue = Exclude<Value, Value[]> | ObjRef | RValue[];

export function isRef(v: unknown): v is ObjRef {
  return typeof v === 'object' && v !== null && 'ref' in (v as object);
}

export interface ComponentRT {
  id: string;
  name: string;
  kind: ComponentKind;
  parent?: string;
  /** Live properties; start as a copy of the class defaults. */
  props: ComponentProps;
  /** A Widget Component: its Widget Class (absent: None). */
  classId?: string;
  /** A Widget Component: the id of the widget object it made (Get User Widget Object), once the game began. */
  widget?: string;
}

/** An event bound to an Event Dispatcher: which actor, which event node. */
export interface Binding {
  actor: string;
  node: string;
}

export interface LatentAction {
  graphId: string;
  remaining: number;
  outPin: string;
}

/** Playback of one Timeline node on one actor. */
export interface TimelineRT {
  graphId: string;
  /** Position in seconds, from 0 to the timeline's length. */
  pos: number;
  playing: boolean;
  reverse: boolean;
}

/** A Floating Pawn Movement at run time (V8.5): UE's settings, and its Velocity. */
export interface FloatingState {
  maxSpeed: number;
  acceleration: number;
  deceleration: number;
  turningBoost: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface ActorRT {
  id: string;
  /** Level label, e.g. "BP_Lampe2". */
  label: string;
  /** UE-style object name used in logs, e.g. "BP_Lampe_C_1". */
  objectName: string;
  classId?: string;
  className: string;
  /** The native class at the top (Actor, Pawn, PlayerController, SaveGame…), for Cast To a native class. */
  native: string;
  /** Add Movement Input of this frame, summed (3D-7): UE's ControlInputVector, used up by the pawn's move. */
  pendingInput?: { x: number; y: number; z: number };
  /** A pawn with a Floating Pawn Movement (V8.5): its settings and Velocity (cm/s), kept while it is not possessed. */
  floating?: FloatingState;
  isPlayer: boolean;
  x: number;
  y: number;
  /**
   * Location Z (V7.92): the actor's height. A Character's is the centre of its capsule, as in UE (V7.95): 90 above
   * what it stands on. The app's other pawns keep theirs at their feet, on the floor (feetZ).
   */
  z: number;
  yaw: number;
  components: ComponentRT[];
  vars: Record<string, RValue>;
  /** Last values written by impure/event nodes, per node then pin. */
  outputs: Record<string, Record<string, RValue>>;
  /** Memory of stateful nodes (DoOnce, FlipFlop, Gate, loops…). */
  nodeState: Record<string, unknown>;
  latent: Record<string, LatentAction>;
  /** Timeline node id → its playback state (created on first use). */
  timelines: Record<string, TimelineRT>;
  /** Other actors currently overlapping, and component-level pairs. */
  overlaps: Set<string>;
  compOverlaps: Set<string>;
  /** Event Dispatcher id → events bound to it, in binding order. */
  bindings: Record<string, Binding[]>;
  receivesInput: boolean;
  /** Set Actor Hidden In Game: not drawn, still colliding (as in UE). */
  hidden: boolean;
  destroyed: boolean;
  /** Simulation time of its Spawn Actor (V7.67; unset for actors of the level): what lesson checks time things by. */
  spawnedAt?: number;
  /** Simulation time of its Destroy Actor (V7.67). */
  destroyedAt?: number;
  /**
   * An actor's Actor Components made in Blueprint: component id (in its
   * class) → id of the object that runs its logic.
   */
  logic?: Record<string, string>;
  /** A Player Start of the level (native PlayerStart): its Player Start Tag. */
  playerStartTag?: string;
  /** A widget object (UMG): its widgets ticked Is Variable, by widget id → their reference on the screen. */
  widgetRefs?: Record<string, RValue>;
  /** A widget object (an instance of a Widget Blueprint, made by Create Widget): its state on the screen. */
  widget?: WidgetRT;
  /**
   * A widget of a Designer ticked Is Variable (a Text Block, a Progress
   * Bar…): the widget object it belongs to and its id there. Its properties
   * live in that object's `widget.state`.
   */
  widgetEl?: { host: string; id: string };
  /** For the object of an Actor Component: the actor that carries it (Get Owner), and its component id there. */
  owner?: string;
  componentId?: string;
  /**
   * The chain of execution (Interpreter.run) in which Destroy Actor hit it.
   * As in UE, where the actor really goes at the end of the frame, the rest
   * of that chain still runs; its latent actions and later events do not.
   */
  destroyedInRun?: number;
  /** A Character (V7.95): its Character Movement, walking, falling and jumping (runtime/characterMovement.ts). */
  character?: CharacterRT;
}

/** The state of a Character's Character Movement during a game. */
export interface CharacterRT {
  /** Its settings (Class Defaults › Character Movement), changed by Set nodes during the game. */
  maxWalkSpeed: number;
  jumpZVelocity: number;
  gravityScale: number;
  airControl: number;
  /** Rotation Rate (Yaw), °/s (3D-7): how fast Orient Rotation to Movement turns it. */
  rotationRateYaw: number;
  /** Velocity in cm/s (Get Velocity). */
  vx: number;
  vy: number;
  vz: number;
  /** Movement Mode: Falling (in the air) or Walking (on a floor). */
  falling: boolean;
  /** Jump was called and not yet done (UE's bPressedJump): it jumps at its next move, if it can. */
  pressedJump: boolean;
  /** The height of the last floor it stood on (its feet there): how high it is in the air, for the top view. */
  groundZ: number;
  /** Jumps since it left the floor (Jump Max Count 1, as UE's default). */
  jumpCount: number;
  /** What it stands on (UE's movement base), and where that component was: a moving platform carries it. */
  base?: { actor: string; comp?: string; x: number; y: number; z: number };
  /** Launch Character was called: this velocity replaces (or adds to) its own at its next move. */
  launch?: { x: number; y: number; z: number; xyOverride: boolean; zOverride: boolean };
}

/**
 * The running state of a widget object (UMG). Properties changed by the
 * game (Set Text…) or by Bindings are kept by widget id over the Designer's
 * values; '' is the object itself (Set Visibility on a whole widget).
 */
export interface WidgetRT {
  /** Owning Player given to Create Widget (the controller's id), or null. */
  owner: string | null;
  state: Record<string, Partial<WidgetProps> & { removed?: boolean }>;
  /** User Widgets placed in its Designer: widget id → the widget object made for it. */
  nested: Record<string, string>;
  /** Children added by Add Child to …: panel widget id → widget objects, in order. */
  children: Record<string, string[]>;
  /** Where it is shown: added to the viewport, or the panel of another widget it was added to. */
  inViewport: boolean;
  zOrder: number;
  /** Order of the Add to Viewport, for widgets of the same Z-Order. */
  addedAt: number;
  parent?: { obj: string; panel: string };
  /** For a User Widget placed in another's Designer: that widget object and its widget id there. */
  placedIn?: { obj: string; id: string };
  /** For the widget of a Widget Component (V7.42): the actor that carries it and the component's id. Shown in Screen space, over the view. */
  component?: { actor: string; id: string };
  /** On the screen now (Construct ran, Destruct not yet). */
  onScreen: boolean;
  /** Bindings stopped by a Set on the same property: "widgetId:prop". */
  broken: Record<string, true>;
}

/** A timer set by Set Timer by Event: an event to call after Time seconds. */
export interface TimerRT {
  id: number;
  actor: string;
  node: string;
  time: number;
  remaining: number;
  looping: boolean;
  paused: boolean;
}

export interface Transform2D {
  x: number;
  y: number;
  /** Height (V7.92). */
  z: number;
  yaw: number;
  /** World scale (UE's GetComponentScale): the chain's Relative Scale 3D multiplied (V7.83). */
  sx: number;
  sy: number;
  sz: number;
}

/** World transform of a component: actor transform composed with the parent chain. */
export function componentTransform(actor: ActorRT, comp: ComponentRT): Transform2D {
  // A Widget Component (Space Screen) stands where its parent is, offset on the screen: its Location never turns
  // with the actor, as UE's Location Z stays up whatever the yaw (V7.44: Location Y negative = above). A parent's
  // scale stretches its children's Location and size (V7.83, model/scale.ts).
  return compose(chainOf(actor.components, comp), actor, rootComponent(actor.components));
}

/** Player capsule radius and speed: UE's default Character values. */
export const PLAYER_RADIUS = 34;
export const PLAYER_SPEED = 600;
/** Half the capsule's height: a Character standing on the floor has its Location Z there (UE: 88 + the floor distance). */
export const PLAYER_HALF_HEIGHT = 90;

/** The id of a Character's Character Movement in a component reference (Get Character Movement, V7.95). */
export const CHAR_MOVE_ID = 'CharMoveComp';

/** Where an actor's feet are: a Character's capsule bottom, any other actor's own Z (V7.95). */
export function feetZ(a: ActorRT): number {
  return a.character ? a.z - PLAYER_HALF_HEIGHT : a.z;
}
