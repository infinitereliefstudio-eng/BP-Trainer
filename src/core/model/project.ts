/**
 * The project model: plain, JSON-serialisable data.
 *
 * Nothing here knows about the screen or the interpreter. Every change goes
 * through `operations` (pure mutators) wrapped by the history, so undo/redo
 * and saving work the same way for every feature.
 */
import type { PinType } from '../types/pins';
import type { Value } from '../types/values';
import { newId } from './ids';
import { RULES_VERSION } from './rules';
import type { WidgetNode } from './widgets';

export interface PinRef {
  node: string;
  pin: string;
}

/** A link always goes from an output pin to an input pin. */
export interface Link {
  id: string;
  from: PinRef;
  to: PinRef;
}

export interface NodeInstance {
  id: string;
  /** Id of the NodeDefinition in the library, e.g. "flow.branch". */
  def: string;
  x: number;
  y: number;
  /** Per-node settings: variable id, custom event name, number of outputs… */
  config: Record<string, Value>;
  /** Literal values typed on unconnected input pins, keyed by pin id. */
  defaults: Record<string, Value>;
  /**
   * Types adopted by the node's wildcard pins, by group ("default" when the
   * node has one group), encoded as in types/wildcard. Internal state, kept
   * apart from the settings the user edits in `config`.
   */
  wild?: Record<string, string>;
}

/**
 * 'construction' is the Construction Script: one per class, run when an
 * instance is placed or changed in the editor and when it spawns, before BeginPlay.
 */
export type GraphKind = 'event' | 'function' | 'construction';

export const CONSTRUCTION_SCRIPT = 'ConstructionScript';

export interface Graph {
  id: string;
  name: string;
  kind: GraphKind;
  nodes: Record<string, NodeInstance>;
  links: Record<string, Link>;
  /** Signature of a function graph. */
  fn?: FunctionSignature;
  /**
   * Set on the function graph that implements an interface function with
   * outputs (UE implements those as functions, not events). Its signature
   * is kept equal to the interface's by operations/interfaceOps.
   */
  iface?: { interface: string; fn: string };
  /**
   * A native function of the parent class that this graph overrides, as UE's
   * My Blueprint › Functions › Override (V7.53: a GameMode's ChoosePlayerStart).
   * Its name and signature are fixed: the engine calls it.
   */
  override?: OverridableFunction;
}

/** The parent-class functions a Blueprint can override (Functions › Override): a GameMode's, so far. */
export type OverridableFunction = 'ChoosePlayerStart' | 'GetDefaultPawnClassForController';

export interface FunctionSignature {
  inputs: Param[];
  outputs: Param[];
  /** Pure functions have no exec pins and run each time a value is read. */
  pure: boolean;
  description: string;
  /** Local Variables: reset to their default value at each call, as in UE. */
  locals?: LocalVariable[];
}

/** A variable that lives only during one call of a function. */
export interface LocalVariable {
  id: string;
  name: string;
  type: PinType;
  defaultValue: Value;
}

export interface Variable {
  id: string;
  name: string;
  type: PinType;
  defaultValue: Value;
  instanceEditable: boolean;
  /** Only this Blueprint may read or set it (UE's Private): other Blueprints get a compile error. */
  private?: boolean;
  /** Becomes an input pin of Spawn Actor, set before the new actor's BeginPlay. Needs Instance Editable, as in UE. */
  exposeOnSpawn?: boolean;
  category: string;
  tooltip: string;
}

/** Variables shown as pins on Spawn Actor for this class. */
export function spawnPins(cls: BlueprintClass): Variable[] {
  return cls.variables.filter((v) => v.exposeOnSpawn && v.instanceEditable);
}

export type ComponentKind =
  | 'Scene'
  /** UE's Spring Arm Component (3D-8, V8.2): holds its child (the Camera) Target Arm Length behind it, pulled in by a wall. */
  | 'SpringArm'
  /** UE's Camera Component (3D-8, V8.2): Play shows what the player's pawn's Camera sees. */
  | 'Camera'
  /**
   * UE's Floating Pawn Movement (V8.5): the movement component of a Pawn that flies, without gravity. It moves the pawn
   * with the Add Movement Input of its graph (Max Speed, Acceleration, Deceleration, Turning Boost). Like an Actor
   * Component, it has no place in the actor.
   */
  | 'FloatingPawnMovement'
  | 'StaticMesh'
  | 'PointLight'
  | 'BoxCollision'
  | 'TextRender'
  /**
   * UE's Widget Component (V7.42): a User Widget carried by the actor, one
   * object per actor. `classId` is its Widget Class (a Widget Blueprint);
   * `props.sizeX` × `props.sizeY` its Draw Size, in screen pixels. Only the
   * Screen space is simulated: drawn over the view, it follows the actor.
   */
  | 'Widget'
  /** A Blueprint of the project whose parent is ActorComponent: logic only, no place in the world. */
  | 'ActorComponent';

export interface Component {
  id: string;
  name: string;
  kind: ComponentKind;
  /** Parent component id; the root has none. An Actor Component is never attached: it has none either. */
  parent?: string;
  /** Initial values of the component's properties (Details panel). */
  props: ComponentProps;
  /** An Actor Component: its Blueprint class (parent ActorComponent). A Widget Component: its Widget Class (a Widget Blueprint), absent for None. */
  classId?: string;
  /**
   * An Actor Component: values of its class's Instance Editable variables for
   * this actor class, by variable id (Details of the component in the actor's Blueprint).
   */
  values?: Record<string, Value>;
}

/**
 * Scene components have a place in the actor (a transform, a parent). An
 * Actor Component made in Blueprint has none: it only carries logic.
 */
export const isSceneComponent = (c: { kind: ComponentKind }): boolean => c.kind !== 'ActorComponent' && c.kind !== 'FloatingPawnMovement';

export type MeshShape = 'cube' | 'cylinder' | 'door';

/**
 * Component properties, in UE units: centimetres and degrees. Each kind
 * uses a subset (a light ignores `shape`, a box ignores `color`…).
 */
export interface ComponentProps {
  /** Relative location and yaw, from the parent component. */
  x: number;
  y: number;
  yaw: number;
  /** Mesh size or box extent (full size). */
  sizeX: number;
  sizeY: number;
  shape: MeshShape;
  /** UE's "Visible" property: the state when the game starts. */
  visible: boolean;
  /** Static meshes block the player when true. */
  blocks: boolean;
  color: string;
  intensity: number;
  /** Point light attenuation radius. */
  radius: number;
  text: string;
  /** UE's Collision Enabled, an ECollisionEnabled index (3 = Query and Physics). */
  collision: number;
  /**
   * UE's Relative Scale 3D (Transform › Scale), relative to the parent; 1 when absent (V7.83, see model/scale.ts).
   * Size × scale is what is drawn and what collides; `sizeX`, `sizeY` stay the mesh's or the box's own size.
   */
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  /**
   * UE's Location Z, relative to the parent, and the height of a Static Mesh or a Box Collision (full size, like
   * `sizeX`); absent in a project made before V7.92: the heights the 3D view guessed then (see model/heights.ts).
   */
  z?: number;
  sizeZ?: number;
  /** Spring Arm (3D-8, format 22): its length, cm (UE: 300). */
  targetArmLength?: number;
  /** Spring Arm or Camera (3D-8): takes the Control Rotation instead of its parent's (UE: off). */
  usePawnControlRotation?: boolean;
  /** Spring Arm (3D-8): pulled in by what blocks the Camera channel between it and its camera (UE: on). */
  doCollisionTest?: boolean;
  /** Camera (3D-8): Field Of View, horizontal, degrees (UE: 90). */
  fieldOfView?: number;
  /** Floating Pawn Movement (V8.5, format 23), UE's defaults: Max Speed 1200 cm/s, Acceleration 4000, Deceleration 8000 cm/s², Turning Boost 8. */
  maxSpeed?: number;
  acceleration?: number;
  deceleration?: number;
  turningBoost?: number;
}

/**
 * The native class at the top of a Blueprint. SaveGame is UE's USaveGame: an
 * object, not an actor (no components, never placed), whose variables are
 * written to a slot by Save Game to Slot. PlayerController is an actor that
 * the game makes by itself for the player (never placed): it sits on the
 * input stack and owns the Enhanced Input Local Player Subsystem.
 * UserWidget is a Widget Blueprint (UMG): an interface drawn over the game,
 * made of a widget tree (its Designer) and a graph; created by Create Widget.
 * GameInstance is UE's UGameInstance: one object for the whole game, made
 * before the first level and kept through Open Level (Game Instance Class
 * in Maps & Modes); never placed, no components, no BeginPlay.
 * GameModeBase is UE's AGameModeBase: the rules of a level. Each world makes
 * one (Default GameMode, or the level's GameMode Override); its Class
 * Defaults say which pawn and Player Controller the game makes for the player.
 */
export type ParentClass = 'Actor' | 'Pawn' | 'Character' | 'PlayerController' | 'SaveGame' | 'ActorComponent' | 'UserWidget' | 'GameInstance' | 'GameModeBase';

/** Native parents a Blueprint can be created from. */
export const NATIVE_PARENTS: ParentClass[] = ['Actor', 'Pawn', 'Character', 'PlayerController', 'SaveGame', 'ActorComponent', 'UserWidget', 'GameInstance', 'GameModeBase'];

/**
 * Is this native parent a Pawn? Character (V7.95) is UE's ACharacter, a Pawn with a capsule and a Character
 * Movement that walks, falls and jumps: wherever a Pawn is wanted, a Character fits.
 */
export const isPawnParent = (parent: ParentClass | string | undefined): boolean => parent === 'Pawn' || parent === 'Character';

/**
 * Six families that never mix: actors (Actor, Pawn, PlayerController),
 * SaveGame objects, Actor Components (added to actors, never placed),
 * Widget Blueprints (on the screen, never in the level), the GameInstance
 * (one object for the whole game) and GameModes (made by each world, never placed).
 */
export type ClassFamily = 'actor' | 'save' | 'component' | 'widget' | 'instance' | 'mode';
export const familyOf = (parent: ParentClass): ClassFamily =>
  parent === 'SaveGame'
    ? 'save'
    : parent === 'ActorComponent'
      ? 'component'
      : parent === 'UserWidget'
        ? 'widget'
        : parent === 'GameInstance'
          ? 'instance'
          : parent === 'GameModeBase'
            ? 'mode'
            : 'actor';

/** Can instances of this native class be placed in the level or spawned? */
export const isPlaceableParent = (parent: ParentClass): boolean => parent === 'Actor' || isPawnParent(parent);

/** A parameter of an Event Dispatcher (and of the events bound to it). */
export interface Param {
  id: string;
  name: string;
  type: PinType;
}

export interface Dispatcher {
  id: string;
  name: string;
  params: Param[];
}

export interface InterfaceFunction {
  id: string;
  name: string;
  /** Inputs, given by the message and received by the implementation. */
  inputs?: Param[];
  /**
   * Outputs, returned to the message. A function with outputs is implemented
   * as a function graph (Graph.iface), one without as an event, like UE.
   */
  outputs?: Param[];
}

/** A Blueprint Interface asset: function signatures only, no implementation. */
export interface BlueprintInterface {
  id: string;
  name: string;
  functions: InterfaceFunction[];
}

export interface BlueprintClass {
  id: string;
  name: string;
  /** The native class at the top: Actor, Pawn, PlayerController or SaveGame (for a child Blueprint, its parent's). */
  parent: ParentClass;
  /** Parent Blueprint, when this class inherits from another Blueprint (see inheritance.ts). */
  parentClassId?: string;
  /** UE's "Auto Receive Input": input events fire only when true. */
  autoReceiveInput: boolean;
  components: Component[];
  variables: Variable[];
  graphs: Graph[];
  dispatchers: Dispatcher[];
  /** Ids of the Blueprint Interfaces this class implements (Class Settings). */
  interfaces: string[];
  /** A Widget Blueprint: its widget tree (Designer), in tree order. */
  widgets?: WidgetNode[];
  /** A GameMode's Class Defaults (unset: inherited from its parent Blueprint, else UE's DefaultPawn and PlayerController). */
  gameMode?: GameModeDefaults;
  /**
   * A child Blueprint's Class Defaults for the variables it inherits (V7.67): variable id → the value it
   * starts with in this class and its own children, and the type it was set for (a value set for another
   * type, after the parent changed the variable, is ignored). Unset: the parent's default.
   */
  inheritedDefaults?: Record<string, InheritedDefault>;
  /** A Character's Character Movement, its Class Defaults (V7.95); unset: inherited from its parent Blueprint, else UE's. */
  characterMovement?: CharacterMovementDefaults;
  /**
   * Class Defaults › Pawn › Use Controller Rotation Yaw (3D-7, format 21): a pawn moved by its graph takes the Yaw of
   * its Control Rotation. Unset: inherited, else UE's default, on.
   */
  useControllerRotationYaw?: boolean;
}

/**
 * The Character Movement settings the app simulates (format 20), each unset = UE's default for a Character:
 * Max Walk Speed 600, Jump Z Velocity 420, Gravity Scale 1, Air Control 0.05.
 */
export interface CharacterMovementDefaults {
  maxWalkSpeed?: number;
  jumpZVelocity?: number;
  gravityScale?: number;
  airControl?: number;
  /** Rotation Rate, its Yaw in °/s (3D-7, format 21): how fast Orient Rotation to Movement turns it. UE: 360. */
  rotationRateYaw?: number;
  /** Orient Rotation to Movement (3D-7, format 21): it turns toward where it accelerates. UE's default: off. */
  orientRotationToMovement?: boolean;
}

/** A child's own default for an inherited variable: the value, and the variable's type when it was set. */
export interface InheritedDefault {
  value: Value;
  type: PinType;
}

/** The Class Defaults of a GameModeBase Blueprint that the app simulates: what the game makes for the player. */
export interface GameModeDefaults {
  /** Default Pawn Class: a Pawn Blueprint (class id). */
  defaultPawnClass?: string;
  /** Player Controller Class: a PlayerController Blueprint (class id). */
  playerControllerClass?: string;
}

/** An instance of a Blueprint class placed in the level. */
export interface LevelActor {
  id: string;
  classId: string;
  name: string;
  x: number;
  y: number;
  /** Location Z (V7.92): the height of the actor's root; absent = 0, on the floor. */
  z?: number;
  yaw: number;
  /**
   * UE's Scale of a placed actor (Details › Transform): its root component's Relative Scale 3D for this actor only.
   * Absent: the Blueprint's own (V7.83).
   */
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  /** Values of Instance Editable variables, keyed by variable id. */
  overrides: Record<string, Value>;
  /** Values of its Actor Components' Instance Editable variables for this actor: component id → variable id → value. */
  componentOverrides?: Record<string, Record<string, Value>>;
}

/**
 * A level (UE's Level asset, a .umap): its placed actors and its Player
 * Start. A project has one or more; Play plays the one open in the editor,
 * as UE's Play In Editor does.
 */
export interface Level {
  id: string;
  /** Its asset name, the one Open Level (by Name) asks for: Lvl_Couloir. */
  name: string;
  actors: LevelActor[];
  /** Its first Player Start (« PlayerStart » in the Outliner), always there. */
  playerStart: PlayerStartSpot;
  /** More Player Starts (format 18): PlayerStart2, PlayerStart3… The GameMode chooses one (Choose Player Start). */
  otherStarts?: PlacedPlayerStart[];
  /** World Settings › GameMode Override: a GameModeBase Blueprint (class id) used in this level instead of the Default GameMode. */
  gameModeOverride?: string;
  /** The level's Floor was deleted (format 20): nothing under the actors but the void. Absent: the Floor is there, as in a new UE level. */
  noFloor?: boolean;
  /** World Settings › Kill Z (format 20): a Character that falls below it is destroyed. Absent: UE's default, -1048575. */
  killZ?: number;
}

/** A Player Start: where the GameMode may make the player appear. */
export interface PlayerStartSpot {
  x: number;
  y: number;
  yaw: number;
  /** Player Start Tag (a Name): what a GameMode's Choose Player Start can look for. */
  tag?: string;
}

/** A Player Start placed after the first one. */
export interface PlacedPlayerStart extends PlayerStartSpot {
  /** Starts with « ps_ » (MAIN_START_ID is the first one's). */
  id: string;
  /** Its label in the Outliner: PlayerStart2… */
  name: string;
}

/** The id of a level's first Player Start, in the Outliner and the runtime. */
export const MAIN_START_ID = 'playerStart';

/** Every Player Start of a level, the first one first, with its id and label. */
export function playerStartsOf(level: Level): PlacedPlayerStart[] {
  return [{ ...level.playerStart, id: MAIN_START_ID, name: 'PlayerStart' }, ...(level.otherStarts ?? [])];
}

/** Is this Outliner or runtime id a Player Start's? */
export const isPlayerStartId = (id: string | undefined): boolean => id === MAIN_START_ID || !!id?.startsWith('ps_');

/** Project Settings › Maps & Modes. */
export interface MapsModes {
  /** Game Default Map: the level the game starts in (a level id). The lessons' checks start there too. */
  gameDefaultMap?: string;
  /** Game Instance Class: a Blueprint of parent GameInstance (a class id). Unset: UE's plain GameInstance, which no Cast To BP_… accepts. */
  gameInstanceClass?: string;
  /** Default GameMode: a GameModeBase Blueprint (a class id), for every level without GameMode Override. Unset: UE's GameModeBase. */
  defaultGameMode?: string;
}

/** A user Enum asset: named entries, stored as their index (Byte in UE). */
export interface UserEnum {
  id: string;
  name: string;
  entries: string[];
}

/** A member of a Structure asset. */
export interface StructMember {
  id: string;
  name: string;
  type: PinType;
  defaultValue: Value;
}

/** A Structure asset (Content Drawer › Structure): named members, no logic. */
export interface UserStruct {
  id: string;
  name: string;
  members: StructMember[];
}

/** A row of a Data Table: its Row Name and a value of the table's structure. */
export interface DataTableRow {
  name: string;
  /** A structure value, indexed by member id (a missing member has its default). */
  value: Record<string, Value>;
}

/**
 * A Data Table asset (Content Drawer › Data Table): rows of one structure,
 * each with a unique Row Name. `struct` names the structure, like a pin type.
 */
export interface DataTable {
  id: string;
  name: string;
  struct: string;
  rows: DataTableRow[];
}

/**
 * What Save Game to Slot wrote: the SaveGame class and its variables, by
 * name (UE serializes properties by name: a renamed variable is not found).
 */
export interface SavedGame {
  classId: string;
  className: string;
  values: Record<string, Value>;
  /** Simulation time of the save, for the slots panel. */
  savedAt?: number;
}

/** Keys the app's Play offers (on-screen buttons). */
export type KeyName = 'E' | 'F' | 'SpaceBar' | 'Gamepad_Left2D' | 'Mouse2D';
/**
 * The keys a mapping can use. 3D-6 (V8.0): two analog keys of UE, the ones a phone has: Gamepad Left Thumbstick
 * 2D-Axis (the joystick) and Mouse XY 2D-Axis (a finger dragged on the right half of the screen, as a mouse moves).
 */
export const KEY_NAMES: KeyName[] = ['E', 'F', 'SpaceBar', 'Gamepad_Left2D', 'Mouse2D'];
/** The analog keys: they give an X and a Y, not just « down ». */
export const AXIS_KEYS: KeyName[] = ['Gamepad_Left2D', 'Mouse2D'];
/** How UE names each key in its key picker. */
export const KEY_LABEL: Record<KeyName, string> = {
  E: 'E',
  F: 'F',
  SpaceBar: 'Space Bar',
  Gamepad_Left2D: 'Gamepad Left Thumbstick 2D-Axis',
  Mouse2D: 'Mouse XY 2D-Axis',
};

/** An Input Action's Value Type (3D-6, V8.0): Digital (bool), Axis1D (float), Axis2D (Vector2D). */
export type InputValueType = 'Bool' | 'Axis1D' | 'Axis2D';
export const INPUT_VALUE_TYPES: { value: InputValueType; label: string }[] = [
  { value: 'Bool', label: 'Digital (bool)' },
  { value: 'Axis1D', label: 'Axis1D (float)' },
  { value: 'Axis2D', label: 'Axis2D (Vector2D)' },
];

/**
 * A modifier of a mapping (3D-6, V8.0), as UE's: Negate flips the axes it names; Swizzle Input Axis Values (order
 * YXZ) swaps X and Y, so that a key that gives X (W, a button) drives Y; Scalar (V8.8) multiplies each axis by its
 * number, as UE's UInputModifierScalar (1, 1 by default: how fast the finger turns the view, for instance).
 */
export type InputModifier = { kind: 'Negate'; x: boolean; y: boolean } | { kind: 'Swizzle' } | { kind: 'Scalar'; x: number; y: number };

/**
 * When a mapped key makes its action fire, as UE's Input Triggers. None
 * (an empty list) is UE's implicit Down: triggered every frame while held.
 */
export type InputTriggerKind = 'Down' | 'Pressed' | 'Released' | 'Hold';

export interface InputTrigger {
  kind: InputTriggerKind;
  /** Hold: seconds the key must be held (Hold Time Threshold). */
  holdTime?: number;
  /** Hold: trigger once, not every frame after the threshold (Is One Shot). */
  oneShot?: boolean;
}

/**
 * An Input Action asset: something the player can do (Interagir, Sauter),
 * whatever the key. The app's actions are digital (Value Type: Digital (bool)).
 */
export interface InputAction {
  id: string;
  name: string;
  valueType: InputValueType;
  /** UE's Trigger when Paused: the action still fires while the game is paused (Set Game Paused). */
  triggerWhenPaused?: boolean;
}

/** A line of a Mapping Context: this key drives this action, with these triggers. */
export interface InputMapping {
  action: string;
  key: KeyName;
  triggers: InputTrigger[];
  /** Its modifiers, applied in order (3D-6, V8.0). */
  modifiers?: InputModifier[];
}

/** An Input Mapping Context asset: which keys drive which actions, active once added (Add Mapping Context). */
export interface MappingContext {
  id: string;
  name: string;
  mappings: InputMapping[];
}

export interface Project {
  /** Format version of the saved file, see serialization/migrate. */
  format: number;
  id: string;
  name: string;
  classes: BlueprintClass[];
  interfaces: BlueprintInterface[];
  enums: UserEnum[];
  structs: UserStruct[];
  dataTables: DataTable[];
  /** Enhanced Input: Input Actions and Input Mapping Contexts. */
  inputActions: InputAction[];
  mappingContexts: MappingContext[];
  /**
   * Save slots, by "slot name|user index". They outlive Play, as files on
   * disk do in UE; a lesson's check starts from its own (Lesson.slots).
   */
  saveSlots?: Record<string, SavedGame>;
  /** Version of the simulation rules the project was last opened under (see rules.ts). */
  rules?: number;
  /** For a lesson's project: the revision of the lesson it was started from (Lesson.revision). */
  lessonRevision?: number;
  /** The levels, never empty (format 14: before, a single `level`). */
  levels: Level[];
  /** The level open in the editor (the first if unset or gone). */
  editorLevelId?: string;
  /** Project Settings › Maps & Modes. */
  mapsModes?: MapsModes;
  createdAt: number;
  updatedAt: number;
}

export const PROJECT_FORMAT = 23;

const DEFAULT_PROPS: Record<ComponentKind, Partial<ComponentProps>> = {
  Scene: {},
  StaticMesh: { sizeX: 100, sizeY: 100, shape: 'cube', blocks: true, color: '#8a8f99' },
  PointLight: { sizeX: 0, sizeY: 0, intensity: 5000, radius: 600, color: '#ffd27a' },
  BoxCollision: { sizeX: 200, sizeY: 200, blocks: false },
  TextRender: { text: 'Text', color: '#ffffff' },
  // UE's default Draw Size: 500 × 500.
  Widget: { sizeX: 500, sizeY: 500 },
  ActorComponent: {},
  // UE's defaults (3D-8): a 300 cm arm that tests collisions; a camera of 90°.
  SpringArm: { targetArmLength: 300, doCollisionTest: true, usePawnControlRotation: false },
  Camera: { fieldOfView: 90, usePawnControlRotation: false },
  // UE's UFloatingPawnMovement defaults (V8.5).
  FloatingPawnMovement: { maxSpeed: 1200, acceleration: 4000, deceleration: 8000, turningBoost: 8 },
};

export function componentDefaults(kind: ComponentKind): ComponentProps {
  return {
    x: 0,
    y: 0,
    yaw: 0,
    sizeX: 0,
    sizeY: 0,
    shape: 'cube',
    visible: true,
    blocks: false,
    color: '#ffffff',
    intensity: 0,
    radius: 0,
    text: '',
    collision: 3,
    ...DEFAULT_PROPS[kind],
  };
}

/** The level every project starts with, and the one an older project's level becomes. */
export const MAIN_LEVEL_ID = 'lvl-principal';
export const MAIN_LEVEL_NAME = 'Lvl_Principal';

export function createLevel(name = MAIN_LEVEL_NAME, id = MAIN_LEVEL_ID): Level {
  return { id, name, actors: [], playerStart: { x: 0, y: 0, yaw: 0 } };
}

/** The level open in the editor: the one the level view, the Outliner and Play work on. */
export function levelOf(p: Project): Level {
  return p.levels.find((l) => l.id === p.editorLevelId) ?? p.levels[0];
}

/** Game Default Map: where the game starts (the lessons' checks too). */
export function defaultLevel(p: Project): Level {
  return p.levels.find((l) => l.id === p.mapsModes?.gameDefaultMap) ?? p.levels[0];
}

export function findLevel(p: Project, id: string): Level | undefined {
  return p.levels.find((l) => l.id === id);
}

/** A level by its asset name, as Open Level (by Name) finds it (case ignored, as UE's names). */
export function findLevelByName(p: Project, name: string): Level | undefined {
  const n = name.trim().toLowerCase();
  return p.levels.find((l) => l.name.toLowerCase() === n);
}

/** Engine class each component kind maps to (used for reference pins). */
export const COMPONENT_CLASS: Record<ComponentKind, string> = {
  Scene: 'SceneComponent',
  StaticMesh: 'StaticMeshComponent',
  PointLight: 'PointLightComponent',
  BoxCollision: 'BoxComponent',
  TextRender: 'TextRenderComponent',
  Widget: 'WidgetComponent',
  ActorComponent: 'ActorComponent',
  SpringArm: 'SpringArmComponent',
  Camera: 'CameraComponent',
  FloatingPawnMovement: 'FloatingPawnMovement',
};

export const COMPONENT_LABEL: Record<ComponentKind, string> = {
  Scene: 'Scene',
  StaticMesh: 'Static Mesh',
  PointLight: 'Point Light',
  BoxCollision: 'Box Collision',
  TextRender: 'Text Render',
  Widget: 'Widget',
  ActorComponent: 'Actor Component',
  SpringArm: 'Spring Arm',
  Camera: 'Camera',
  FloatingPawnMovement: 'Floating Pawn Movement',
};

// ---------------------------------------------------------------- factories

export function createGraph(name: string, kind: GraphKind = 'event'): Graph {
  const g: Graph = { id: newId('g'), name, kind, nodes: {}, links: {} };
  if (kind === 'function') g.fn = { inputs: [], outputs: [], pure: false, description: '' };
  return g;
}

export function createClass(name: string, parent: ParentClass = 'Actor'): BlueprintClass {
  return {
    id: newId('c'),
    name,
    parent,
    autoReceiveInput: false,
    // A SaveGame is an object, an Actor Component and a widget have no place in the world: no components at all.
    components: familyOf(parent) !== 'actor' ? [] : [{ id: newId('cmp'), name: 'DefaultSceneRoot', kind: 'Scene', props: componentDefaults('Scene') }],
    variables: [],
    graphs: [createGraph('EventGraph', 'event')],
    dispatchers: [],
    interfaces: [],
    // As in UE5, a new Widget Blueprint has no root: the first widget placed becomes it.
    ...(parent === 'UserWidget' ? { widgets: [] } : {}),
  };
}

export function createProject(name = 'Mon projet'): Project {
  const now = Date.now();
  return {
    format: PROJECT_FORMAT,
    rules: RULES_VERSION,
    id: newId('p'),
    name,
    classes: [],
    interfaces: [],
    enums: [],
    structs: [],
    dataTables: [],
    inputActions: [],
    mappingContexts: [],
    levels: [createLevel()],
    mapsModes: { gameDefaultMap: MAIN_LEVEL_ID },
    createdAt: now,
    updatedAt: now,
  };
}

// ------------------------------------------------------------------ lookups

export function findClass(p: Project, id: string): BlueprintClass | undefined {
  return p.classes.find((c) => c.id === id);
}

export function findGraph(c: BlueprintClass, id: string): Graph | undefined {
  return c.graphs.find((g) => g.id === id);
}

export function findVariable(c: BlueprintClass, id: string): Variable | undefined {
  return c.variables.find((v) => v.id === id);
}

/** A local variable of one of the class's functions, with its graph. */
export function findLocal(c: BlueprintClass, id: string): { graph: Graph; local: LocalVariable } | undefined {
  for (const graph of c.graphs) {
    const local = graph.fn?.locals?.find((l) => l.id === id);
    if (local) return { graph, local };
  }
  return undefined;
}

export function findDispatcher(c: BlueprintClass, id: string): Dispatcher | undefined {
  return c.dispatchers.find((d) => d.id === id);
}

export function findInterface(p: Project, id: string): BlueprintInterface | undefined {
  return p.interfaces.find((i) => i.id === id);
}

export function findComponent(c: BlueprintClass, id: string): Component | undefined {
  return c.components.find((k) => k.id === id);
}

export function linksOfPin(g: Graph, ref: PinRef): Link[] {
  return Object.values(g.links).filter(
    (l) =>
      (l.from.node === ref.node && l.from.pin === ref.pin) ||
      (l.to.node === ref.node && l.to.pin === ref.pin),
  );
}

export function linksOfNode(g: Graph, nodeId: string): Link[] {
  return Object.values(g.links).filter((l) => l.from.node === nodeId || l.to.node === nodeId);
}

/** UE-style unique naming: "NewVar", "NewVar_0", "NewVar_1"… */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  for (let i = 0; ; i++) {
    const candidate = `${base}_${i}`;
    if (!set.has(candidate)) return candidate;
  }
}

/** Key identifying a parameter list by its types: events bind to dispatchers with the same key. */
export function signatureKey(params: { type: PinType }[]): string {
  return params.map((p) => `${p.type.category}${p.type.subtype ? `:${p.type.subtype}` : ''}${p.type.container ? '[]' : ''}`).join(',');
}
