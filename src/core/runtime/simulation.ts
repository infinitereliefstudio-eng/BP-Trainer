/**
 * A play session ("Play In Editor"): spawns the level, then advances time in
 * fixed 1/60 s steps made of resumable phases (move and overlaps, Tick,
 * latent actions and timers, cleanup). It has no rendering: the UI draws its
 * state, the lesson runner checks it.
 *
 * The work itself lives beside it: actorFactory (instances), movement and
 * overlaps (physics events), timers, journal (Output Log and screen). This
 * class orders them and answers the interpreter (WorldApi).
 */
import { explainRuntime } from '../explain/runtime';
import { inheritedView, isA, lineage, rootParent } from '../model/inheritance';
import { COMPONENT_CLASS, findClass, isPawnParent, isPlaceableParent, type BlueprintClass, type Graph, type NodeInstance, type Level, type OverridableFunction, type Project, type SavedGame, levelOf, playerStartsOf } from '../model/project';
import { BUILTIN_HIERARCHY, makeHierarchy } from '../types/pins';
import type { Value } from '../types/values';
import { copyValue } from './values';
import type { PrintOptions } from './behaviors/types';
import { playerClassesFor } from '../model/gameMode';
import { levelActorScale, rootComponent, writeScale } from '../model/scale';
import { blank, createActor, createController, createGameInstance, createGameMode, createInputSubsystem, createPlayer } from './actorFactory';
import { Interpreter, type InterpreterHost, type NodeSite, type PauseInfo, type PinWatch } from './interpreter';
import { EnhancedInput } from './enhancedInput';
import { buildInputStack, keyKept, sendAction, sendKey } from './inputStack';
import { Journal, nextId, type ScreenMessage, type SimLogEntry } from './journal';
import { RunRecord, type NoteCode } from './runRecord';
import { blockedAt, movePlayer, type BlockingHit } from './movement';
import { moveCharacter, supportUnder, type CharacterMoveResult } from './characterMovement';
import { updateControlRotation } from './controlRotation';
import { floatingOf, moveFloating } from './floatingMovement';
import { characterMovementOf, orientRotationOf, UE_KILL_Z, useControllerYawOf } from '../model/characterMovement';
import { PLAYER_HEIGHT } from '../model/heights';
import { endOverlapsWith, updateOverlaps, type Broadcast, type Fire } from './overlaps';
import { TimerSet } from './timers';
import { lineTrace, type DebugLine, type TraceHit } from './trace';
import { componentShape } from './physics';
import { collisionBlocks } from '../types/enums';
import { Umg, type UmgEvent } from '../umg/runtime';
import { type InputMode, TouchInput, type TouchOutcome } from '../umg/touchInput';
import { CHAR_MOVE_ID, isRef, PLAYER_HALF_HEIGHT, type ActorRT, type ComponentRT, type ObjRef, type RValue, type TimerRT } from './world';

export type { ScreenMessage, SimLogEntry, SimLogLevel } from './journal';

export const STEP = 1 / 60;

/** The blocking meshes of these actors, as the Character Movement sees them. */
function meshesOf(actors: ActorRT[]): Parameters<typeof supportUnder>[3] {
  const out: Parameters<typeof supportUnder>[3] = [];
  for (const a of actors) {
    for (const c of a.components) {
      if (c.kind !== 'StaticMesh' || !c.props.blocks || !collisionBlocks(c.props.collision)) continue;
      const shape = componentShape(a, c);
      if (shape) out.push({ actor: a, comp: c, shape });
    }
  }
  return out;
}

export type InputKey = 'E' | 'F' | 'SpaceBar';

export type { InputMode, TouchOutcome } from '../umg/touchInput';

/**
 * The order actors run their events in (BeginPlay, Tick, input). UE does not
 * guarantee it, so Play shuffles it; lesson checks run 'level' then
 * 'reversed' to catch solutions that only work by luck.
 */
export type ActorOrder = 'level' | 'reversed' | 'shuffled';

/** One node run, for the Execution Trace and the animated wires. */
export interface TraceEntry {
  id: number;
  time: number;
  frame: number;
  actorId: string;
  actorLabel: string;
  classId: string;
  className: string;
  graphId: string;
  nodeId: string;
  nodeTitle: string;
  via?: string;
}

const TRACE_MAX = 400;

/** EEndPlayReason (the order of the enum in core/types/enums.ts). */
const LEVEL_TRANSITION = 1;
const END_PLAY_IN_EDITOR = 2;

export interface SimulationOptions {
  seed?: number;
  breakpoints?: Set<string>;
  order?: ActorOrder;
  slots?: Record<string, SavedGame>;
  /** Told each time a node writes or deletes a slot, so that it can be kept at once. */
  onSlotsChanged?: () => void;
  /** The level to play (a level id): the one open in the editor if unset, as UE's Play In Editor. */
  levelId?: string;
  /** The Output Log and on-screen messages: a Game passes its own, kept from one level to the next. */
  journal?: Journal;
  /** The GameInstance, kept from one level to the next by the Game. Unset: UE's plain GameInstance, of this world alone. */
  gameInstance?: ActorRT;
  /** The first world of a game: Event Init of the GameInstance runs before the first BeginPlay. */
  initGameInstance?: boolean;
  /** What the game did (« Pourquoi ? », « Montre-moi »): a Game passes its own, kept over every level. */
  record?: RunRecord;
  /** The Execution Trace: a Game passes its own, kept over every level. */
  trace?: TraceEntry[];
  /** The timers: a Game passes its own, as UE's Timer Manager belongs to the GameInstance. */
  timers?: TimerSet;
  /** Keep every text Set Text writes (Umg.textLog): only the checks of a lesson read it (V7.64). */
  logTexts?: boolean;
}

/** What Open Level asked for: done by the Game at the start of the next frame (core/runtime/game.ts). */
export interface TravelRequest {
  level: string;
  absolute: boolean;
  options: string;
}


/** UE's Sensitivity of the mouse axes (Input settings, Mouse X and Mouse Y): a pixel gives 0,07. */
export const MOUSE_SENSITIVITY = 0.07;
/** The nodes by which a graph drives the possessed pawn as in UE: then the app no longer moves it (3D-7, V8.9). */
const DRIVES_PAWN = new Set(['pawn.addMovementInput', 'pawn.addControllerYawInput', 'pawn.addControllerPitchInput']);

export class Simulation implements InterpreterHost {
  time = 0;
  frame = 0;
  actors: ActorRT[] = [];
  /**
   * The player's pawn: the one the Player Controller possesses (3D-9: Possess changes it; the pawn let go goes back
   * among `actors`, it stays in the level), or after Unpossess the one it let go, until the next Possess.
   */
  player: ActorRT;
  /** The Player Controller possesses `player` (3D-9): false after Unpossess. */
  possessed = true;
  /** The level being played. */
  readonly level: Level;
  /** The player's PlayerController (a Blueprint when Player Controller Class is set), and its Enhanced Input subsystem. */
  readonly controller: ActorRT;
  /** The world's GameMode (Get Game Mode): an instance of the level's GameMode Blueprint, or UE's GameModeBase. */
  readonly gameMode: ActorRT;
  private readonly subsystem = createInputSubsystem();
  /** Last nodes run, oldest first (bounded). */
  trace: TraceEntry[];
  /** Joystick direction, each axis in [-1, 1]. */
  move = { x: 0, y: 0 };
  /** The Player Controller's Control Rotation, in degrees (3D-7): Add Controller Yaw / Pitch Input, Get Control Rotation. */
  controlRotation = { pitch: 0, yaw: 0, roll: 0 };
  /** Add Controller Yaw / Pitch Input of this frame, applied after the input (V8.7, as APlayerController::UpdateRotation). */
  rotationInput = { pitch: 0, yaw: 0, roll: 0 };
  /** The player's pawn calls Add Movement Input somewhere: its graph moves it, not the app (3D-7). */
  movesByGraph = false;
  private useControllerYaw = true;
  private orientRotation = false;
  /** The finger dragged on the right half of the screen since the last frame, in pixels (3D-6): Mouse XY 2D-Axis. */
  look = { x: 0, y: 0 };

  /** Play's look pad: add a drag of the finger (screen pixels, Y down). */
  addLook(dx: number, dy: number): void {
    this.look = { x: this.look.x + dx, y: this.look.y + dy };
  }
  /** Duration of the frame being played. */
  deltaSeconds = STEP;
  /** Debug lines of Line Traces still on screen. */
  debugLines: DebugLine[] = [];
  /** Running timers (Set Timer by Event). */
  readonly timers: TimerSet;
  /** Everything that ran, for "why did this node not run?". */
  readonly record: RunRecord;
  /** Objects that are not actors (SaveGame): never in the level, found by reference only. */
  readonly objects: ActorRT[] = [];
  /**
   * Save slots, by "slot|user index": written by Save Game to Slot, kept
   * after the game. Play passes the project's own, so they outlive Stop.
   */
  readonly slots: Record<string, SavedGame>;
  /** Did a node write or delete a slot during this game? */
  slotsChanged = false;
  /** Enhanced Input: active Mapping Contexts and the state of each action. */
  readonly enhancedInput = new EnhancedInput();
  /**
   * Set Game Paused: game time stops (no Tick, latent actions, timers or
   * movement), input only reaches the actions marked Trigger when Paused.
   * Not the debugger's pause (`paused`), which stops everything.
   */
  gamePaused = false;
  /** UMG: the widget objects, the viewport, their life cycle and Bindings. */
  readonly umg: Umg;
  /**
   * Set Input Mode: Game Only (UE's start: touches on widgets are not
   * theirs), UI Only (the game gets nothing: no key, no action, no
   * joystick), Game and UI (both).
   */
  inputMode: InputMode = 'GameOnly';
  /** The Player Controller's Show Mouse Cursor. */
  showMouseCursor = false;
  /** Touches on the widgets' buttons (core/umg/touchInput). */
  private readonly touch: TouchInput;
  private readonly onSlotsChanged?: () => void;

  private readonly journal: Journal;
  /** Open Level was called: the level asked for (the last call wins, as UE's SetClientTravel). */
  travel?: TravelRequest;
  /** The world is ending for Open Level (Destruct, End Play): no new frame, no new travel. */
  private ending = false;
  /** End Play has run everywhere: the Game can make the next world. */
  ended = false;
  /** Quit Game was called: the Game closes at the start of the next frame. */
  quit = false;
  /** The level's Player Starts, as actors of the native class PlayerStart (V7.53). */
  private readonly starts: ActorRT[];
  /**
   * The level's floor (V7.94), as the Floor of a new level in UE: a Static Mesh actor at Z = 0 that Line Traces hit
   * once they go below it (Hit Actor = Floor). Not among the level's actors: it is always there, under every level.
   */
  readonly floor: ActorRT = { ...blank('floor', 'Floor', 'Floor', 'StaticMeshActor') };
  /** The level's Floor, unless it was deleted (Level.noFloor, V7.95): nothing under the actors but the void. */
  get levelFloor(): ActorRT | undefined {
    return this.level.noFloor ? undefined : this.floor;
  }
  /** World Settings › Kill Z (V7.95): a Character below it is destroyed (UE's FellOutOfWorld). */
  get killZ(): number {
    return this.level.killZ ?? UE_KILL_Z;
  }
  /** The destroyed pawn's overlaps and timers were let go (removeDestroyed). */
  private playerGone = false;
  /** Event Init is running: no GameMode, Player Controller nor pawn yet, as in UE. */
  beforePlayers = false;
  /** Actors (and components) that already got Event End Play: never twice. */
  private endPlayed = new Set<string>();
  /** The GameInstance (Get Game Instance): the same object in every world of a game. */
  readonly gameInstance: ActorRT;
  private readonly initGameInstance: boolean;
  private interp: Interpreter;
  private site: NodeSite | undefined;
  private rng: number;
  /** Position of each starting actor in the event order (spawned ones run after, in spawn order). */
  private readonly rank = new Map<string, number>();
  private readonly order: ActorOrder;
  private accumulator = 0;
  private started = false;
  private muted = false;
  /** Remaining parts of the current frame, kept when a breakpoint stops it. */
  private phases: (() => void)[] = [];
  /** Instances made so far per class, for UE-style names (BP_Lampe_C_2). */
  private counters = new Map<string, number>();
  private readonly fire: Fire = (actor, match, pin, outputs) => this.interp.fire(actor, match, pin, outputs);
  /**
   * An actor's own Event Dispatchers (On Actor Begin Overlap…), after its
   * matching event, as UE broadcasts them: the events bound to it run, with
   * Overlapped Actor and Other Actor.
   */
  private readonly broadcast: Broadcast = (actor, dispatcher, otherId) => {
    for (const b of [...(actor.bindings[dispatcher] ?? [])]) {
      const listener = this.findActor(b.actor);
      if (listener && !listener.destroyed) {
        this.interp.fire(listener, (n) => n.id === b.node, 'then', { overlapped: { ref: 'actor', id: actor.id }, other: { ref: 'actor', id: otherId } });
      }
    }
  };

  constructor(
    readonly project: Project,
    opts: SimulationOptions = {},
  ) {
    this.journal = opts.journal ?? new Journal();
    this.record = opts.record ?? new RunRecord();
    this.trace = opts.trace ?? [];
    this.timers = opts.timers ?? new TimerSet();
    this.gameInstance = opts.gameInstance ?? createGameInstance(undefined);
    this.initGameInstance = !!opts.initGameInstance;
    this.level = project.levels.find((l) => l.id === opts.levelId) ?? levelOf(project);
    this.rng = opts.seed ?? 12345;
    this.slots = opts.slots ?? {};
    this.onSlotsChanged = opts.onSlotsChanged;
    this.interp = new Interpreter(project, this, opts.breakpoints);
    this.umg = new Umg({
      project,
      logTexts: !!opts.logTexts,
      objects: this.objects,
      objectById: (id) => this.findActor(id),
      newObjectName: (cls) => this.objectName(cls).name,
      warning: (text) => this.journal.warning(this.time, text),
      evaluate: (obj, graphId) => this.interp.evaluate(obj, graphId),
      classOf: (obj) => (obj.classId ? findClass(project, obj.classId) : undefined),
      carrier: (ref) => {
        const a = this.findActor(ref.actor);
        const alive = !!a && !a.destroyed;
        const c = alive ? a.components.find((k) => k.id === ref.id) : undefined;
        return { alive, visible: alive && !a.hidden && !!c?.props.visible };
      },
      drawSize: (ref) => {
        const c = this.findActor(ref.actor)?.components.find((k) => k.id === ref.id);
        return { w: Math.max(1, c?.props.sizeX ?? 500), h: Math.max(1, c?.props.sizeY ?? 500) };
      },
    });
    this.touch = new TouchInput({
      umg: this.umg,
      inputMode: () => this.inputMode,
      stopped: () => !!this.paused,
      ensureStarted: () => {
        if (!this.started) this.start();
      },
      record: this.record,
      findActor: (id) => this.findActor(id),
      fireButton: (obj, id, event) => this.fire(obj, (n) => n.def === 'event.widgetButton' && n.config.widget === id && n.config.event === event, 'then'),
      run: () => this.runPhases(),
      step: () => this.step(),
    });
    // The Player Starts: actors without collision nor graph, PlayerStart_0, PlayerStart_1…
    this.starts = playerStartsOf(this.level).map((s, i) => ({
      ...blank(s.id, s.name, `PlayerStart_${i}`, 'PlayerStart'),
      x: s.x,
      y: s.y,
      yaw: s.yaw,
      playerStartTag: s.tag ?? '',
    }));
    // The pawn is made at the first one; the GameMode's Choose Player Start places it before BeginPlay (start()).
    const ps = this.level.playerStart;
    // The level's GameMode (GameMode Override, else Default GameMode) says which pawn and Player Controller to make.
    const { gameMode, pawn, controller: pcClass } = playerClassesFor(project, this.level);
    this.gameMode = createGameMode(gameMode && inheritedView(gameMode, project, true));
    if (this.gameMode.classId) this.counters.set(this.gameMode.classId, 1);
    this.player = createPlayer(pawn && inheritedView(pawn, project, true));
    this.player.x = ps.x;
    this.player.y = ps.y;
    this.player.yaw = ps.yaw;
    this.makeCharacter(this.player);
    if (this.player.classId) this.counters.set(this.player.classId, 1);
    this.controller = createController(pcClass && inheritedView(pcClass, project, true));
    if (this.controller.classId) this.counters.set(this.controller.classId, 1);
    this.spawnLevel();
    this.attachComponents(this.player);
    this.attachComponents(this.controller);
    this.order = opts.order ?? 'level';
    this.rankActors(this.order);
    this.construct();
  }

  /**
   * Construction Scripts run as soon as the level exists, before any
   * BeginPlay: this is also what the editor's level view shows.
   */
  private construct(): void {
    // The pawn is not there yet: the GameMode makes it after Event Init (placePlayer), its Construction Script then.
    for (const a of this.scripted()) if (a !== this.player) this.interp.construct(a);
    this.interp.drain(true);
  }

  // ------------------------------------------------------------- journal

  get log(): SimLogEntry[] {
    return this.journal.log;
  }

  get screen(): ScreenMessage[] {
    return this.journal.screen;
  }

  get runtimeErrors(): number {
    return this.journal.runtimeErrors;
  }

  // --------------------------------------------------------------- level

  /** The next UE-style object name for a class: BP_Lampe_C_0, _C_1… */
  private objectName(cls: BlueprintClass): { n: number; name: string } {
    const n = this.counters.get(cls.id) ?? 0;
    this.counters.set(cls.id, n + 1);
    return { n, name: `${cls.name}_C_${n}` };
  }

  private spawnLevel(): void {
    for (const la of this.level.actors) {
      const cls = findClass(this.project, la.classId);
      // A SaveGame is not an actor, a PlayerController is made by the game: neither is placed.
      if (!cls || !isPlaceableParent(cls.parent)) continue;
      const a = createActor(la.id, la.name, this.objectName(cls).name, inheritedView(cls, this.project, true), la.overrides);
      a.x = la.x;
      a.y = la.y;
      a.z = la.z ?? 0;
      a.yaw = la.yaw;
      // Its Scale in the level is its root component's, for this actor only (V7.83).
      const root = rootComponent(a.components);
      if (root && (la.scaleX ?? la.scaleY ?? la.scaleZ) !== undefined) writeScale(root.props, levelActorScale(la, root.props));
      this.actors.push(a);
      this.markClass(cls.id);
      this.attachComponents(a, la.componentOverrides);
    }
    if (this.player.classId) this.markClass(this.player.classId);
    if (this.controller.classId) this.markClass(this.controller.classId);
  }

  /**
   * The actor's Actor Components made in Blueprint: one object each, which
   * runs the component's graphs with its own variables (Self is the
   * component, Get Owner the actor). Its Instance Editable variables take the
   * values set in the actor's Blueprint, then those set on this placed actor.
   */
  private attachComponents(a: ActorRT, overrides: Record<string, Record<string, Value>> = {}): void {
    const cls = this.classOf(a);
    for (const c of cls?.components ?? []) {
      if (c.kind !== 'ActorComponent' || !c.classId) continue;
      const ccls = findClass(this.project, c.classId);
      if (ccls?.parent !== 'ActorComponent') continue;
      const values = { ...(c.values ?? {}), ...(overrides[c.id] ?? {}) };
      const obj = createActor(`cmp_${nextId()}`, `${c.name} (${a.label})`, `${a.objectName}.${c.name}`, inheritedView(ccls, this.project, true), values);
      obj.owner = a.id;
      obj.componentId = c.id;
      this.objects.push(obj);
      a.logic ??= {};
      a.logic[c.id] = obj.id;
      this.markClass(ccls.id);
    }
  }

  /**
   * The actor's Widget Components make their widget (V7.42), as UE's
   * UWidgetComponent::BeginPlay calls InitWidget: one object per actor,
   * owned by the player. Returns the events On Initialized to run. The
   * widget comes on the screen at the next frame.
   */
  initWidgetComponents(a: ActorRT): UmgEvent[] {
    const events: UmgEvent[] = [];
    for (const c of a.components) {
      if (c.kind !== 'Widget' || !c.classId || c.widget) continue;
      const made = this.umg.attach(c.classId, this.controller.id, { actor: a.id, id: c.id });
      if (!made) continue;
      c.widget = made.obj.id;
      events.push(...made.events);
    }
    return events;
  }

  /** The objects of the actor's Actor Components, still alive, in the order of its Components panel. */
  componentsOf(actor: ActorRT): ActorRT[] {
    const out: ActorRT[] = [];
    for (const id of Object.values(actor.logic ?? {})) {
      const o = this.objects.find((x) => x.id === id);
      if (o && !o.destroyed) out.push(o);
    }
    return out;
  }

  /** An actor of this class exists: so does one of each class it inherits from (diagnostics). */
  private markClass(classId: string): void {
    const cls = findClass(this.project, classId);
    for (const c of cls ? lineage(this.project, cls) : []) this.record.classes.add(c.id);
  }

  /** Fix the event order of the starting actors (the level, then the controller and the player). */
  private rankActors(order: ActorOrder): void {
    // As in UE's actor list: the placed actors, then the GameMode, the Player Controller and the pawn the game spawns.
    const ids = [...this.actors.map((a) => a.id), ...(this.gameMode.classId ? [this.gameMode.id] : []), this.controller.id, this.player.id];
    if (order === 'reversed') ids.reverse();
    if (order === 'shuffled') {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    }
    for (const [i, id] of ids.entries()) this.rank.set(id, i);
  }

  /**
   * Objects that run Blueprint logic, in event order: each actor (the
   * controller and the player only if they are Blueprints), its Actor
   * Components just before it. UE begins play the same way: an actor's
   * components first, then the actor's own Event BeginPlay.
   */
  private scripted(): ActorRT[] {
    const list = [...this.actors.filter((a) => !a.destroyed), ...[this.gameMode, this.controller, this.player].filter((a) => a.classId && !a.destroyed)];
    const rank = (a: ActorRT) => this.rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    return list.sort((a, b) => rank(a) - rank(b)).flatMap((a) => [...this.componentsOf(a), a]);
  }

  private fireAll(match: (n: NodeInstance) => boolean, pin: string, outputs?: Record<string, RValue>): void {
    for (const a of this.scripted()) this.fire(a, match, pin, outputs);
  }

  // -------------------------------------------------------- player start

  /** The level's Player Starts (Get All Actors Of Class › PlayerStart). */
  playerStarts(): ActorRT[] {
    return this.starts;
  }

  /**
   * UE's AGameModeBase::ChoosePlayerStart: a Blueprint override if the
   * GameMode has one (Functions › Override › Choose Player Start), called
   * with the Player Controller; else UE's own choice, a Player Start not
   * blocked by a mesh, at random when there are several (the first world of
   * a lesson's check is seeded, so it is the same every time).
   */
  private placePlayer(): void {
    // As UE's RestartPlayer: the Player Start first (FindPlayerStart), then the pawn's class (SpawnDefaultPawnFor).
    const spot = this.choosePlayerStart();
    this.choosePawnClass();
    if (spot) {
      this.player.x = spot.x;
      this.player.y = spot.y;
      this.player.yaw = spot.yaw;
    }
    this.standCharacter(this.player);
    // Possess: the Player Controller takes the pawn's rotation as its Control Rotation (3D-7).
    this.takeRotationOf(this.player);
    this.adoptPawnClass();
    // The pawn is spawned now: its Construction Script runs, before every BeginPlay.
    this.interp.construct(this.player);
    // Then the Player Controller possesses it (3D-9): UE's Event Possessed comes before the pawn's Event BeginPlay.
    this.fire(this.player, (n) => n.def === 'event.possessed', 'then', { newController: { ref: 'actor', id: this.controller.id } });
  }

  /**
   * Possess: the Player Controller takes the pawn's rotation as its Control Rotation (UE's OnPossess), and drops what
   * the frame's Add Controller input had added.
   */
  private takeRotationOf(pawn: ActorRT): void {
    this.rotationInput = { pitch: 0, yaw: 0, roll: 0 };
    this.controlRotation = updateControlRotation({ pitch: 0, yaw: pawn.yaw, roll: 0 }, this.rotationInput);
  }

  /** One frame of UE's APlayerController::UpdateRotation (V8.7): the Rotation Input added, then the camera manager's limits. */
  private updateRotation(): void {
    this.controlRotation = updateControlRotation(this.controlRotation, this.rotationInput);
    this.rotationInput = { pitch: 0, yaw: 0, roll: 0 };
  }

  /**
   * The possessed pawn's class decides who moves it (3D-7): its graph if it drives it the UE way, else the app.
   * V8.7 (review of the C step, M1): the graphs that count are those of the pawn's class and its parents, of its Actor
   * Components, and of the Player Controller's class (Target: Get Controlled Pawn), where UE projects often put it.
   * V8.9: driving it the UE way is Add Movement Input, or Add Controller Yaw / Pitch Input (a turret that only turns):
   * then nothing but its graph moves it, as in UE, and Use Controller Rotation Yaw turns it.
   */
  private adoptPawnClass(): void {
    const cls = this.player.classId ? findClass(this.project, this.player.classId) : undefined;
    this.movesByGraph = this.movementClasses(cls).some((c) => c.graphs.some((g) => Object.values(g.nodes).some((n) => DRIVES_PAWN.has(n.def))));
    this.useControllerYaw = useControllerYawOf(this.project, cls);
    this.orientRotation = orientRotationOf(this.project, cls);
    // A Pawn with a Floating Pawn Movement (V8.5): it keeps its Velocity from one possession to the next.
    if (!this.player.floating) this.player.floating = floatingOf(this.project, cls);
  }

  /** The classes whose graphs may move the possessed pawn: its lineage, its Actor Components', the Player Controller's. */
  private movementClasses(cls: BlueprintClass | undefined): BlueprintClass[] {
    const out: BlueprintClass[] = [];
    const add = (c: BlueprintClass | undefined) => {
      if (c) for (const k of lineage(this.project, c)) if (!out.includes(k)) out.push(k);
    };
    if (cls) {
      add(cls);
      for (const c of inheritedView(cls, this.project).components) if (c.kind === 'ActorComponent' && c.classId) add(findClass(this.project, c.classId));
    }
    add(this.controller.classId ? findClass(this.project, this.controller.classId) : undefined);
    return out;
  }

  // ---------------------------------------------------------- possession

  /** The pawn the Player Controller possesses now (3D-9), or null (after Unpossess, or destroyed). */
  controlledPawn(): ActorRT | null {
    return this.possessed && !this.player.destroyed ? this.player : null;
  }

  /**
   * Possess (3D-9), as UE's APlayerController::OnPossess: the pawn it has goes (UnPossess), the new one comes
   * (PossessedBy), the Control Rotation takes its rotation, the view and the input follow it. The pawn let go stays in
   * the level, still: no controller moves it (UE's bRunPhysicsWithNoController is off, a Character in the air stays).
   * Returns whose Event Unpossessed and Event Possessed the node calls.
   */
  possess(pawn: ActorRT | null): { unpossessed?: ActorRT; possessed?: ActorRT } {
    if (!pawn || pawn.destroyed) {
      this.journal.warning(this.time, 'Possess : In Pawn est None, le Player Controller garde ce qu’il avait (comme dans UE).');
      return {};
    }
    if (!isPawnParent(pawn.native)) {
      this.runtimeError(`Possess : ${pawn.label} n’est pas un Pawn (sa classe parente est ${pawn.native}) : seul un Pawn, ou un Character, se possède.`);
      return {};
    }
    if (pawn === this.player) {
      // Its own pawn again: no event (UE's PossessedBy with the same controller); after Unpossess, Event Possessed.
      const again = !this.possessed;
      this.possessed = true;
      pawn.receivesInput = true;
      this.takeRotationOf(pawn);
      return again ? { possessed: pawn } : {};
    }
    const i = this.actors.indexOf(pawn);
    if (i < 0) return {};
    const old = this.controlledPawn() ?? undefined;
    this.releasePawn();
    this.actors.splice(i, 1);
    this.player = pawn;
    this.possessed = true;
    this.playerGone = false;
    pawn.receivesInput = true;
    pawn.pendingInput = undefined;
    // A Character gets its Character Movement now, standing on what is under it (the app gives it only to the pawn).
    if (!pawn.character) this.makeCharacter(pawn);
    this.takeRotationOf(pawn);
    this.adoptPawnClass();
    return { unpossessed: old, possessed: pawn };
  }

  /** Unpossess (3D-9): the Player Controller keeps no pawn; the pawn stays where it is, deaf. */
  unpossess(): ActorRT | undefined {
    const p = this.controlledPawn();
    if (!p) return undefined;
    this.possessed = false;
    p.pendingInput = undefined;
    p.receivesInput = this.autoReceives(p);
    return p;
  }

  /** The pawn let go goes back among the level's actors: it hears input only if its class says Auto Receive Input. */
  private releasePawn(): void {
    const old = this.player;
    if (old.destroyed) return;
    old.receivesInput = this.autoReceives(old);
    old.pendingInput = undefined;
    this.actors.push(old);
  }

  /** A pawn no controller has hears input only with its class's Auto Receive Input. */
  private autoReceives(a: ActorRT): boolean {
    return !!(a.classId && findClass(this.project, a.classId)?.autoReceiveInput);
  }

  /** The GameMode's override of a native function (Functions › Override), its own or inherited. */
  private gameModeOverride(which: OverridableFunction): { gm: BlueprintClass; graph: Graph } | undefined {
    const gm = this.gameMode.classId ? findClass(this.project, this.gameMode.classId) : undefined;
    const graph = gm ? lineage(this.project, gm).flatMap((c) => c.graphs).find((g) => g.override === which) : undefined;
    return gm && graph?.fn ? { gm, graph } : undefined;
  }

  /**
   * UE's AGameModeBase::GetDefaultPawnClassForController: with a Blueprint
   * override, the class it returns replaces the Default Pawn Class. The pawn
   * object was prepared with the Default Pawn Class; it is made again here,
   * before its Construction Script and BeginPlay run (V7.55), so the game
   * has one pawn only, of the class chosen.
   */
  private choosePawnClass(): void {
    const o = this.gameModeOverride('GetDefaultPawnClassForController');
    if (!o) return;
    const input = o.graph.fn!.inputs[0];
    const out = this.interp.evaluate(this.gameMode, o.graph.id, input ? { [input.id]: { ref: 'actor', id: this.controller.id } } : {});
    const ret = o.graph.fn!.outputs[0];
    const id = ret ? out[ret.id] : undefined;
    const cls = typeof id === 'string' && id ? findClass(this.project, id) : undefined;
    if (!cls || !isPawnParent(rootParent(this.project, cls))) {
      this.journal.warning(
        this.time,
        `SpawnDefaultPawnFor: Get Default Pawn Class For Controller de ${o.gm.name} a rendu ${cls ? `${cls.name}, qui n’est pas un Pawn` : 'None'} : dans UE, le joueur n’aurait aucun pion. Ici il garde la Default Pawn Class.`,
      );
      return;
    }
    if (cls.id === this.player.classId) return;
    // The pawn of the Default Pawn Class goes, without an event: in UE it was never made.
    for (let i = this.objects.length - 1; i >= 0; i--) if (this.objects[i].owner === this.player.id) this.objects.splice(i, 1);
    const fresh = { ...createPlayer(inheritedView(cls, this.project, true)), x: this.player.x, y: this.player.y, yaw: this.player.yaw };
    for (const k of Object.keys(this.player) as (keyof ActorRT)[]) if (!(k in fresh)) delete this.player[k];
    Object.assign(this.player, fresh);
    this.makeCharacter(this.player);
    this.counters.set(cls.id, Math.max(this.counters.get(cls.id) ?? 0, 1));
    this.markClass(cls.id);
    this.attachComponents(this.player);
  }

  private choosePlayerStart(): ActorRT | undefined {
    const o = this.gameModeOverride('ChoosePlayerStart');
    const gm = o?.gm;
    const override = o?.graph;
    if (override?.fn) {
      const player = override.fn.inputs[0];
      const out = this.interp.evaluate(this.gameMode, override.id, player ? { [player.id]: { ref: 'actor', id: this.controller.id } } : {});
      const ret = override.fn.outputs[0];
      const chosen = ret ? this.tryActor(out[ret.id]) : undefined;
      if (chosen && !chosen.destroyed) return chosen;
      this.journal.warning(
        this.time,
        `RestartPlayer: Player start not found. Choose Player Start de ${gm!.name} a rendu None : dans UE, le joueur n’apparaîtrait pas. Ici il reste au premier Player Start.`,
      );
      return undefined;
    }
    if (this.starts.length < 2) return this.starts[0];
    const free = this.starts.filter((s) => !blockedAt(s.x, s.y, this.actors));
    const pool = free.length ? free : this.starts;
    return pool[Math.floor(this.random() * pool.length) % pool.length];
  }

  // ---------------------------------------------------------------- time

  /** Fire BeginPlay on every actor, in event order. */
  start(): void {
    if (this.started) return;
    this.started = true;
    const isBeginPlay = (n: NodeInstance) => n.def === 'event.beginPlay';
    const first = this.scripted().filter((a) => this.interp.hasEvent(a, isBeginPlay));
    if (this.order === 'shuffled' && first.length > 1) {
      this.journal.info(
        this.time,
        `Ordre des BeginPlay pour cette partie : ${first.map((a) => a.label).join(', ')}. Il change à chaque Play : UE ne garantit pas l'ordre entre acteurs.`,
      );
    }
    // Event Init: once, at the launch of the game, before the GameMode, the Player Controller and the pawn
    // exist (UE: UGameInstance::Init, then SetGameMode and the login), so before any BeginPlay.
    if (this.initGameInstance) {
      this.beforePlayers = true;
      this.fire(this.gameInstance, (n) => n.def === 'event.gameInit', 'then');
    }
    this.phases.push(() => {
      this.beforePlayers = false;
      // The login: the GameMode chooses where the player appears (UE: RestartPlayer → FindPlayerStart → ChoosePlayerStart).
      this.placePlayer();
      for (const a of this.scripted()) this.interp.autoPlayTimelines(a);
      for (const a of this.scripted()) {
        // An actor's Widget Components make their widget as they begin play, before the actor's own Event BeginPlay.
        if (!a.owner) for (const e of this.initWidgetComponents(a)) this.fire(e.obj, (n) => n.def === e.def, 'then', e.outputs);
        this.fire(a, isBeginPlay, 'then');
      }
    });
    this.runPhases();
  }

  /** Advance by real elapsed time, in fixed steps (at most 0.25 s at once). */
  advance(seconds: number): void {
    if (this.paused) return;
    this.accumulator += Math.min(seconds, 0.25);
    // After Open Level or Quit Game, no more frame of this world: the Game travels (or closes) first.
    while (this.accumulator >= STEP && !this.paused && !this.travel && !this.quit && !this.ending) {
      this.accumulator -= STEP;
      this.step();
    }
  }

  /** One frame: move, overlaps, Tick, latent actions and timers, cleanup. */
  step(dt = STEP): void {
    if (!this.started) this.start();
    if (this.paused || this.ending) return;
    this.deltaSeconds = dt;
    if (this.gamePaused) {
      // UE's paused world: only input is processed, game time stands still.
      this.phases.push(
        () => this.fireActions(dt),
        // Widgets keep ticking while the game is paused (a pause menu must answer).
        ...this.widgetPhases(dt),
        () => {
          this.frame++;
          this.removeDestroyed();
        },
      );
      this.runPhases();
      return;
    }
    this.phases.push(
      // The player's input first, as UE's PlayerController ticks before the pawn moves.
      () => this.fireActions(dt),
      () => {
        // The Control Rotation takes this frame's Add Controller input (UE's UpdateRotation, after the input).
        this.updateRotation();
        // UI Only: the joystick is input too, and the game gets none.
        const move = this.inputMode === 'UIOnly' ? { x: 0, y: 0 } : this.move;
        // After Unpossess (3D-9), nothing moves the pawn: it has no controller.
        if (this.player.destroyed || !this.possessed) return;
        if (this.movesByGraph) this.moveByGraph(dt);
        else {
          // Moved by the app: an Add Movement Input aimed at it from elsewhere (another actor) is used up unused, as UE's
          // movement component consumes its input every frame; it does not pile up (V8.7).
          this.player.pendingInput = undefined;
          if (this.player.character) this.characterMoved(moveCharacter(this.player, move, this.actors, dt, this.levelFloor));
          else for (const h of movePlayer(this.player, move, this.actors, dt)) this.fireHit(h);
        }
      },
      () => {
        updateOverlaps([...(this.player.destroyed ? [] : [this.player]), ...this.actors.filter((a) => !a.destroyed)], this.fire, this.broadcast);
      },
      () => this.fireAll((n) => n.def === 'event.tick', 'then', { delta: dt }),
      () => {
        for (const a of this.scripted()) {
          this.interp.tickLatents(a, dt);
          this.interp.tickTimelines(a, dt);
        }
        // A widget's Delay runs on the world's time too: it waits while the game is paused.
        for (const o of this.umg.widgetObjects()) this.interp.tickLatents(o, dt);
        // The GameInstance's Delays too (it is in no level: scripted() leaves it out).
        this.interp.tickLatents(this.gameInstance, dt);
        this.timers.tick(dt, (t) => {
          const owner = this.findActor(t.actor);
          if (owner && !owner.destroyed) this.fire(owner, (n) => n.id === t.node, 'then');
        });
      },
      ...this.widgetPhases(dt),
      () => {
        this.time += dt;
        this.record.time = this.time;
        this.frame++;
        this.journal.expire(this.time);
        this.debugLines = this.debugLines.filter((l) => l.until > this.time + 1e-9);
        this.removeDestroyed();
      },
    );
    this.runPhases();
  }

  /**
   * UMG after the world: the Event Tick of each widget painted on the
   * screen, then the Bindings, polled when Slate paints the frame.
   */
  private widgetPhases(dt: number): (() => void)[] {
    return [
      // Widget Components: the widget of an actor that began play comes on the screen; the one of a destroyed actor leaves it.
      () => {
        for (const e of this.umg.syncComponents()) this.fire(e.obj, (n) => n.def === e.def, 'then', e.outputs);
      },
      () => {
        // Only painted widgets tick: a Collapsed or Hidden one stops, as in UE.
        for (const o of this.umg.ticking()) this.fire(o, (n) => n.def === 'event.widgetTick', 'then', { delta: dt });
      },
      () => this.umg.pollBindings(),
      () => this.umg.markSeen(),
    ];
  }

  /**
   * The Designer's preview of a Widget Blueprint: a widget object made as
   * UE's Designer makes one (no On Initialized, no Construct), then its Event
   * Pre Construct with Is Design Time true, inner widgets first.
   */
  designTime(classId: string): ActorRT | null {
    const made = this.umg.create(classId, null);
    if (!made) return null;
    for (const o of this.umg.subtree(made.obj).reverse()) this.fire(o, (n) => n.def === 'event.preConstruct', 'then', { designTime: true });
    this.interp.drain(true);
    return made.obj;
  }

  /** Run queued Blueprint work, then the rest of the frame, unless a breakpoint stops it. */
  private runPhases(): void {
    for (;;) {
      if (!this.interp.drain()) return;
      const next = this.phases.shift();
      if (!next) return;
      next();
    }
  }

  /**
   * The player is blocked by a mesh: both actors get Event Hit, every frame
   * the contact lasts. The one that moved gets the surface normal, the other
   * its opposite (the direction it is pushed in), as UE's ReceiveHit.
   */
  private fireHit(h: BlockingHit): void {
    const isHit = (n: NodeInstance) => n.def === 'event.hit';
    const at: RValue = { x: h.x, y: h.y, z: h.z ?? 0 };
    const comp: RValue = h.comp ? { ref: 'component', actor: h.actor.id, id: h.comp.id } : null;
    this.fire(h.actor, isHit, 'then', {
      myComp: comp,
      other: { ref: 'actor', id: this.player.id },
      otherComp: null,
      location: at,
      normal: { x: -h.nx, y: -h.ny, z: -(h.nz ?? 0) },
    });
    if (this.player.classId) {
      this.fire(this.player, isHit, 'then', {
        myComp: null,
        other: { ref: 'actor', id: h.actor.id },
        otherComp: comp,
        location: at,
        normal: { x: h.nx, y: h.ny, z: h.nz ?? 0 },
      });
    }
  }

  private removeDestroyed(): void {
    const gone = this.actors.filter((a) => a.destroyed);
    // A destroyed pawn (V7.95) stays the Simulation's player, gone from the world: its overlaps end, its timers stop.
    if (this.player.destroyed && !this.playerGone) {
      this.playerGone = true;
      gone.push(this.player);
    }
    if (!gone.length) return;
    this.actors = this.actors.filter((a) => !a.destroyed);
    // An actor's Actor Components go with it.
    const goneObjects = this.objects.filter((o) => o.destroyed && o.owner);
    for (let i = this.objects.length - 1; i >= 0; i--) if (this.objects[i].destroyed && this.objects[i].owner) this.objects.splice(i, 1);
    const goneIds = new Set([...gone, ...goneObjects].map((g) => g.id));
    const remaining = [...(this.player.destroyed ? [] : [this.player]), ...this.actors];
    for (const a of [...remaining, this.controller, ...this.objects]) {
      for (const key of Object.keys(a.bindings)) a.bindings[key] = a.bindings[key].filter((b) => !goneIds.has(b.actor));
    }
    for (const o of goneObjects) this.timers.dropOwner(o.id);
    for (const g of gone) {
      this.timers.dropOwner(g.id);
      endOverlapsWith(g, remaining, this.fire, this.broadcast);
    }
  }

  // -------------------------------------------------------------- travel

  /** Open Level (by Name): remembered until the next frame, when the Game travels. */
  openLevel(level: string, absolute: boolean, options: string): void {
    if (this.ending) return;
    this.travel = { level, absolute, options };
  }

  /** Quit Game: remembered until the next frame, when the Game closes (core/runtime/game.ts). */
  quitGame(): void {
    if (this.ending) return;
    this.quit = true;
  }

  /** Get Current Level Name. */
  currentLevelName(): string {
    return this.level.name;
  }

  /** No level of that name: the travel fails, as UE logs it, and the game goes on in this level. */
  travelFailed(name: string): void {
    this.travel = undefined;
    this.journal.error(
      this.time,
      `Travel Failure: PackageMissing, Failed to load package '/Game/${name}'. Open Level : aucun niveau ne s’appelle « ${name} » dans ce projet (Content Drawer). La partie reste dans ${this.level.name}.`,
    );
  }

  /**
   * The world ends for Open Level: the widgets leave the screen (Event
   * Destruct), then each actor gets Event End Play with Level Transition,
   * then its Actor Components, the Player Controller and the player
   * included. A breakpoint may stop it: `ended` is set once all has run.
   * Timers, Delays and Timelines go with the world.
   */
  endForTravel(): void {
    if (this.ending) return;
    this.ending = true;
    this.phases.push(
      () => this.fireDestructAll(),
      () => this.fireEndPlayAll(LEVEL_TRANSITION),
      () => {
        this.ended = true;
      },
    );
    this.runPhases();
  }

  /**
   * The game closes (Stop, or Quit Game): at once, breakpoints ignored, as
   * UE's Stop aborts the paused script. The widgets' Destruct, Event End Play
   * (End Play In Editor) on every actor and its components, then Event
   * Shutdown of the GameInstance.
   */
  endGame(): void {
    if (this.ended) return;
    this.interp.abandon();
    this.phases.length = 0;
    this.ending = true;
    this.travel = undefined;
    this.fireDestructAll();
    this.fireEndPlayAll(END_PLAY_IN_EDITOR);
    this.fire(this.gameInstance, (n) => n.def === 'event.gameShutdown', 'then');
    this.interp.drain(true);
    this.ended = true;
  }

  private fireDestructAll(): void {
    for (const e of this.umg.tearDown()) this.fire(e.obj, (n) => n.def === e.def, 'then', e.outputs);
  }

  /** Event End Play on each actor, then its Actor Components (the Player Controller and the player included). */
  private fireEndPlayAll(reason: number): void {
    const isEndPlay = (n: NodeInstance) => n.def === 'event.endPlay';
    for (const a of this.scripted().filter((o) => !o.owner)) {
      for (const o of [a, ...this.componentsOf(a)]) {
        // Stop during an End Play of Open Level: those already ended do not end a second time.
        if (this.endPlayed.has(o.id)) continue;
        this.endPlayed.add(o.id);
        this.fire(o, isEndPlay, 'then', { reason });
      }
    }
  }

  /** A line of the engine in the Output Log (LoadMap…). */
  engineLog(text: string): void {
    this.journal.engine(this.time, text);
  }

  // ------------------------------------------------------------- debugger

  get paused(): PauseInfo | null {
    return this.interp.paused;
  }

  get breakpoints(): Set<string> {
    return this.interp.breakpoints;
  }

  /** Resume after a breakpoint. */
  resume(): void {
    this.interp.continue();
    this.runPhases();
  }

  /** Run the node we are stopped on, and stop before the next one. */
  stepNode(): void {
    this.interp.step();
    this.runPhases();
  }

  watch(): PinWatch[] {
    return this.interp.watchPaused();
  }

  /** Last values of a node's pins for one actor. */
  watchNode(actorId: string, graphId: string, nodeId: string) {
    const a = this.findActor(actorId);
    return a ? this.interp.watchNode(a, graphId, nodeId) : [];
  }

  // ---------------------------------------------------------------- input

  pressKey(key: InputKey): void {
    this.enhancedInput.press(key);
    this.dispatchKey(key, 'pressed');
  }

  releaseKey(key: InputKey): void {
    this.enhancedInput.release(key);
    this.dispatchKey(key, 'released');
  }

  /**
   * Enhanced Input events of this frame, each sent to every actor of the
   * input stack that binds the action, from the top: an action event has no
   * Consume Input in UE.
   */
  private fireActions(dt: number): void {
    // The analog keys (3D-6, V8.0): the joystick as UE's Gamepad Left Thumbstick (Y forward, up on the screen), the
    // finger dragged on the right as Mouse XY (Y up), its pixels × UE's mouse Sensitivity (0,07); a drag lasts a frame.
    this.enhancedInput.setAxis('Gamepad_Left2D', this.move.x, -this.move.y);
    this.enhancedInput.setAxis('Mouse2D', this.look.x * MOUSE_SENSITIVITY, -this.look.y * MOUSE_SENSITIVITY);
    this.look = { x: 0, y: 0 };
    for (const f of this.enhancedInput.process(this.project, dt)) {
      // In UI Only, the Player Controller gets no input at all: the widgets have it.
      if (this.inputMode === 'UIOnly') {
        this.record.uiOnlyBlocked.add(f.action);
        continue;
      }
      // While paused, only the actions marked Trigger when Paused reach the graphs (UE's bTriggerWhenPaused).
      if (this.gamePaused && !this.project.inputActions?.find((a) => a.id === f.action)?.triggerWhenPaused) {
        this.record.pausedActions.add(f.action);
        continue;
      }
      sendAction(this.inputStack(), this.interp, f.action, f.event, { value: f.value, elapsed: f.elapsed, triggeredSeconds: f.triggeredSeconds });
    }
  }

  /** Does an active Mapping Context map this key (3D-6: the look pad shows only if Mouse XY is mapped)? */
  mapsKey(key: string): boolean {
    return this.enhancedInput.activeContexts.some((id) => this.project.mappingContexts?.find((c) => c.id === id)?.mappings.some((m) => m.key === key));
  }

  addMappingContext(id: string, priority: number, ignorePressed = true): void {
    this.enhancedInput.addContext(id, priority, this.project, ignorePressed);
  }

  removeMappingContext(id: string, ignorePressed = true): void {
    this.enhancedInput.removeContext(id, this.project, ignorePressed);
  }

  private dispatchKey(key: InputKey, pin: 'pressed' | 'released'): void {
    if (!this.started) this.start();
    if (this.paused) return;
    this.record.keys.add(key);
    // Key events do not execute while the game is paused (their Execute when Paused is off, UE's default).
    if (this.gamePaused) return;
    if (this.inputMode === 'UIOnly') {
      this.record.uiOnlyBlocked.add(key);
      return;
    }
    sendKey(this.inputStack(), this.interp, key, pin);
    this.runPhases();
  }

  /** UE's input stack, from the top (see inputStack.ts). */
  inputStack(): ActorRT[] {
    const pawn = this.controlledPawn();
    // A pawn let go by Unpossess (3D-9) still hears input if its class has Auto Receive Input (UE's EnableInput).
    const loose = !pawn && !this.player.destroyed && this.player.receivesInput ? [this.player] : [];
    return buildInputStack([...this.actors, ...loose], this.controller, pawn);
  }

  /** When an actor keeps a key (Consume Input), the actors below it that bind it too. */
  keyKeptFrom(key: InputKey): { by: ActorRT; missed: ActorRT[] } | undefined {
    return keyKept(this.inputStack(), this.interp, key);
  }

  /** Actors with an input event that will not fire because input is off. */
  deafActors(key?: InputKey): ActorRT[] {
    return this.scripted().filter(
      (a) =>
        !a.receivesInput &&
        this.interp.hasEvent(a, (n) => (n.def === 'event.inputKey' && (!key || n.config.key === key)) || (!key && n.def === 'input.action')),
    );
  }

  click(actorId: string): void {
    const a = this.actors.find((x) => x.id === actorId);
    if (!a || this.paused) return;
    this.record.clicked.add(a.id);
    this.fire(a, (n) => n.def === 'event.actorOnClicked', 'then');
    this.runPhases();
  }

  // ------------------------------------------------------------- widgets

  /** Set Input Mode …; Flush Input releases every key. */
  setInputMode(mode: InputMode, flush = false): void {
    this.inputMode = mode;
    if (flush) this.enhancedInput.flush();
  }

  /** A finger goes down on the widgets (x, y on a screen `width` wide and 720 high): see core/umg/touchInput. */
  touchDown(x: number, y: number, width: number): TouchOutcome {
    return this.touch.down({ x, y, width });
  }

  /** The finger goes up: On Released, then On Clicked if it is still on the same Button. */
  touchUp(x: number, y: number, width: number): void {
    this.touch.up({ x, y, width });
  }

  /** A finger goes down inside a Widget Component's widget (its object id; x, y on its Draw Size). */
  touchDownOn(component: string, x: number, y: number): TouchOutcome {
    return this.touch.down({ x, y, component });
  }

  touchUpOn(component: string, x: number, y: number): void {
    this.touch.up({ x, y, component });
  }

  /** A lesson's scenario taps a Button by name (the nth of that name, top to bottom, with `nth`; the one of the widget that shows `row`). */
  tapButton(widgetClass: string, button: string, nth?: number, row?: string): TouchOutcome {
    return this.touch.tap(widgetClass, button, nth, row);
  }

  /**
   * The lesson runner moves the player there (a scenario's teleport). A Character is set down on what is under it
   * (or at Location Z `z`, then it falls or lands), and stops.
   */
  teleportPlayer(x: number, y: number, z?: number): void {
    this.player.x = x;
    this.player.y = y;
    const c = this.player.character;
    if (!c) {
      if (z !== undefined) this.player.z = z;
      return;
    }
    c.vx = c.vy = c.vz = 0;
    c.base = undefined;
    if (z !== undefined) {
      this.player.z = z;
      c.falling = true;
    } else this.standCharacter(this.player);
  }

  /** A Character pawn gets its Character Movement, from its class (Class Defaults, inherited, else UE's). */
  private makeCharacter(a: ActorRT): void {
    if (a.native !== 'Character' || !a.classId) {
      delete a.character;
      return;
    }
    const m = characterMovementOf(this.project, findClass(this.project, a.classId));
    a.character = { ...m, vx: 0, vy: 0, vz: 0, falling: false, pressedJump: false, jumpCount: 0, groundZ: 0 };
    this.standCharacter(a);
  }

  /**
   * A Character appears standing on what is under its Player Start (the app's Player Starts have no height): the top
   * of what stands there from the ground up (a platform, however high; not a beam hung above), else the level's
   * Floor; with neither, it starts falling.
   */
  private standCharacter(a: ActorRT): void {
    const c = a.character;
    if (!c) return;
    const meshes = meshesOf(this.actors.filter((k) => !k.destroyed)).filter((m) => (m.shape.z0 ?? 0) < PLAYER_HEIGHT);
    const s = supportUnder(a.x, a.y, Number.POSITIVE_INFINITY, meshes, this.levelFloor);
    a.z = (s?.h ?? 0) + PLAYER_HALF_HEIGHT;
    c.groundZ = s?.h ?? 0;
    c.falling = !s;
    c.base = undefined;
  }

  /**
   * The pawn moved by its graph (3D-7), as UE: the sum of this frame's Add Movement Input is used up. A Character walks
   * with it (at most 1 long, on the ground); a Pawn with a Floating Pawn Movement (V8.5) flies with it, Z included; a
   * Pawn without movement component stays, as in UE. Then its rotation: the Control Rotation's Yaw (Use Controller
   * Rotation Yaw), else toward where it goes at its Rotation Rate (Orient Rotation to Movement), else unchanged.
   */
  private moveByGraph(dt: number): void {
    const p = this.player;
    const pending = p.pendingInput ?? { x: 0, y: 0, z: 0 };
    p.pendingInput = undefined;
    let { x, y } = pending;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    if (p.character) this.characterMoved(moveCharacter(p, { x, y }, this.actors, dt, this.levelFloor, false));
    else if (p.floating) for (const h of moveFloating(p, pending, { actors: this.actors, floor: !!this.levelFloor, killZ: this.killZ }, dt)) this.fireHit(h);
    if (this.useControllerYaw) p.yaw = this.controlRotation.yaw;
    else if (this.orientRotation && p.character && Math.hypot(x, y) > 1e-6) {
      const want = (Math.atan2(y, x) * 180) / Math.PI;
      const diff = ((want - p.yaw + 540) % 360) - 180;
      const stepMax = p.character.rotationRateYaw * dt;
      p.yaw += Math.max(-stepMax, Math.min(stepMax, diff));
    }
  }

  /** After a Character's move: Event Hit, Event On Jumped, Event On Landed, then the Kill Z. */
  private characterMoved(r: CharacterMoveResult): void {
    for (const h of r.hits) this.fireHit(h);
    if (!this.player.classId) return;
    if (r.jumped) this.fire(this.player, (n) => n.def === 'event.jumped', 'then');
    if (r.landed) {
      const l = r.landed;
      this.fire(this.player, (n) => n.def === 'event.landed', 'then', {
        hitActor: { ref: 'actor', id: l.support.actor.id },
        hitComponent: l.support.comp ? { ref: 'component', actor: l.support.actor.id, id: l.support.comp.id } : null,
        // As UE's FHitResult: Location is where the capsule stops (its centre), Impact Point where it touches.
        location: { x: l.x, y: l.y, z: l.z + PLAYER_HALF_HEIGHT },
        impactPoint: { x: l.x, y: l.y, z: l.z },
        normal: { x: 0, y: 0, z: 1 },
      });
    }
    if (this.player.z < this.killZ) this.fellOutOfWorld();
  }

  /**
   * The Character went below the level's Kill Z: UE's FellOutOfWorld hides it and destroys it (Event End Play with
   * Destroyed, Event Destroyed). Nothing makes a new pawn: the game goes on without one, as in UE.
   */
  private fellOutOfWorld(): void {
    const p = this.player;
    this.journal.info(this.time, `${p.objectName} est passé sous la Kill Z du niveau (${this.killZ}) : il est détruit (FellOutOfWorld), comme dans UE.`);
    p.hidden = true;
    this.destroyWithEvents(p);
  }

  /** Destroy Actor from the engine (not a node): Event End Play (Destroyed), then Event Destroyed, then it goes. */
  private destroyWithEvents(a: ActorRT): void {
    const endPlay = (n: NodeInstance) => n.def === 'event.endPlay';
    this.fire(a, endPlay, 'then', { reason: 0 });
    for (const c of this.componentsOf(a)) this.fire(c, endPlay, 'then', { reason: 0 });
    this.fire(a, (n) => n.def === 'event.destroyed', 'then');
    this.phases.unshift(() => this.destroy(a));
  }

  // ------------------------------------------------------------ WorldApi

  setGamePaused(paused: boolean): void {
    this.gamePaused = paused;
  }

  random(): number {
    // Mulberry32: deterministic, so lesson checks are reproducible.
    this.rng += 0x6d2b79f5;
    let t = this.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  print(actor: ActorRT, text: string, opts: PrintOptions): void {
    this.journal.print(this.time, actor.id, actor.objectName, text, opts);
  }

  /** An actor, a component's object or a SaveGame by id (destroyed ones included). */
  objectById(id: string): ActorRT | undefined {
    return this.findActor(id);
  }

  /**
   * What the debugger can watch for a class: its placed and spawned actors,
   * the controller and the player, the objects of its Actor Components and its widget objects.
   */
  instancesOf(classId: string): ActorRT[] {
    const all = [
      ...this.actors,
      this.player,
      ...(this.controller.classId ? [this.controller] : []),
      ...(this.gameMode.classId ? [this.gameMode] : []),
      ...this.objects.filter((o) => o.owner || o.widget),
      ...(this.gameInstance.classId ? [this.gameInstance] : []),
    ];
    return all.filter((a) => !a.destroyed && this.isA(a, classId));
  }

  private findActor(id: string): ActorRT | undefined {
    if (id === this.gameInstance.id) return this.gameInstance;
    if (id === this.floor.id) return this.floor;
    const start = this.starts.find((s) => s.id === id);
    if (start) return start;
    if (id === this.gameMode.id) return this.gameMode;
    if (id === this.player.id) return this.player;
    if (id === this.controller.id) return this.controller;
    if (id === this.subsystem.id) return this.subsystem;
    return this.actors.find((a) => a.id === id) ?? this.objects.find((o) => o.id === id);
  }

  // ---------------------------------------------------------- save games

  createSaveGame(classId: string): ActorRT | null {
    const cls = findClass(this.project, classId);
    if (cls?.parent !== 'SaveGame') return null;
    const obj = createActor(`obj_${nextId()}`, '', this.objectName(cls).name, inheritedView(cls, this.project, true), {});
    obj.label = obj.objectName;
    this.objects.push(obj);
    return obj;
  }

  private static slotKey(slot: string, user: number): string {
    return `${slot}|${user}`;
  }

  saveGame(obj: ActorRT, slot: string, user: number): boolean {
    const cls = this.classOf(obj);
    if (!slot || !cls || cls.parent !== 'SaveGame') return false;
    const values: Record<string, Value> = {};
    for (const v of cls.variables) values[v.name] = copyValue(obj.vars[v.id]) as Value;
    this.slots[Simulation.slotKey(slot, user)] = { classId: cls.id, className: cls.name, values, savedAt: Math.round(this.time * 100) / 100 };
    this.slotsChanged = true;
    this.onSlotsChanged?.();
    return true;
  }

  loadGame(slot: string, user: number): ActorRT | null {
    const saved = this.slots[Simulation.slotKey(slot, user)];
    if (!saved) return null;
    const cls = findClass(this.project, saved.classId) ?? this.project.classes.find((c) => c.name === saved.className);
    const obj = cls ? this.createSaveGame(cls.id) : null;
    if (!obj) return null;
    // Properties are matched by name, as UE's serializer does: a renamed or removed variable is not restored.
    for (const v of this.classOf(obj)?.variables ?? []) if (v.name in saved.values) obj.vars[v.id] = copyValue(saved.values[v.name] as RValue);
    return obj;
  }

  saveExists(slot: string, user: number): boolean {
    return !!this.slots[Simulation.slotKey(slot, user)];
  }

  deleteSave(slot: string, user: number): boolean {
    const key = Simulation.slotKey(slot, user);
    if (!this.slots[key]) return false;
    delete this.slots[key];
    this.slotsChanged = true;
    this.onSlotsChanged?.();
    return true;
  }

  component(ref: RValue, pinName: string): ComponentRT | null {
    if (!isRef(ref) || ref.ref !== 'component') {
      this.runtimeError(`Accessed None trying to read property ${pinName}`);
      return null;
    }
    const a = this.findActor(ref.actor);
    const c = a && !a.destroyed ? a.components.find((k) => k.id === ref.id) : undefined;
    if (!c) {
      this.runtimeError(`Accessed None trying to read property ${pinName} (le composant n'existe plus)`);
      return null;
    }
    return c;
  }

  actor(ref: RValue, pinName: string): ActorRT | null {
    if (!isRef(ref) || ref.ref !== 'actor') {
      this.runtimeError(`Accessed None trying to read property ${pinName}`);
      return null;
    }
    const a = this.findActor(ref.id);
    if (!a || a.destroyed) {
      this.runtimeError(`Accessed None trying to read property ${pinName} (l'acteur a été détruit)`);
      return null;
    }
    return a;
  }

  tryActor(ref: RValue): ActorRT | null {
    if (!isRef(ref) || ref.ref !== 'actor') return null;
    const a = this.findActor(ref.id);
    return a && !a.destroyed ? a : null;
  }

  isValid(ref: RValue): boolean {
    if (!isRef(ref)) return false;
    if (ref.ref === 'actor') return !!this.tryActor(ref);
    if (ref.ref === 'timer') return this.timers.has(ref.id);
    const a = this.findActor(ref.actor);
    return !!a && !a.destroyed && (ref.ref === 'delegate' || a.components.some((c) => c.id === ref.id) || (ref.id === CHAR_MOVE_ID && !!a.character));
  }

  /** The actor's class with everything it inherits. */
  classOf(actor: ActorRT): BlueprintClass | undefined {
    const cls = actor.classId ? findClass(this.project, actor.classId) : undefined;
    return cls && inheritedView(cls, this.project, true);
  }

  /** Is the actor of class `classId`, or of a child of it? `classId` may be a native class (Cast To PlayerController). */
  isA(actor: ActorRT, classId: unknown): boolean {
    if (typeof classId === 'string' && classId in BUILTIN_HIERARCHY) return makeHierarchy().isA(actor.native, classId);
    return isA(this.project, actor.classId, classId);
  }

  playerController(): ActorRT {
    return this.controller;
  }

  inputSubsystem(): ActorRT {
    return this.subsystem;
  }

  ownerOf(c: ComponentRT): ActorRT | undefined {
    return [this.player, this.controller, ...this.actors].find((a) => a.components.includes(c));
  }

  /** The actor carrying an Actor Component's object (Get Owner), or null. */
  ownerActor(obj: ActorRT): ActorRT | null {
    const a = obj.owner ? this.findActor(obj.owner) : undefined;
    return a && !a.destroyed ? a : null;
  }

  /**
   * The actor's components of a class (Get Components by Class): its scene
   * components when the class is a native one (StaticMeshComponent…), then
   * its Actor Components made in Blueprint of that class or a child of it.
   */
  componentsByClass(actor: ActorRT, classId: unknown): RValue[] {
    if (typeof classId !== 'string' || !classId) return [];
    const out: RValue[] = [];
    if (classId in BUILTIN_HIERARCHY) {
      const h = makeHierarchy();
      for (const c of actor.components) if (h.isA(COMPONENT_CLASS[c.kind], classId)) out.push({ ref: 'component', actor: actor.id, id: c.id });
    }
    for (const o of this.componentsOf(actor)) if (this.isA(o, classId)) out.push({ ref: 'actor', id: o.id });
    return out;
  }

  allActors(): ActorRT[] {
    return [...this.actors.filter((a) => !a.destroyed), ...(this.player.destroyed ? [] : [this.player])];
  }

  spawn(classId: string, x: number, y: number, yaw: number, z = 0): ActorRT | null {
    if (classId === 'PlayerStart') {
      this.runtimeError('SpawnActor : un Player Start se pose dans le niveau (Place Actors), avant le lancement : le GameMode les cherche pour faire apparaître le joueur.');
      return null;
    }
    const cls = findClass(this.project, classId);
    if (!cls) return null;
    if (cls.parent === 'SaveGame') {
      this.runtimeError(`SpawnActor failed : ${cls.name} est un SaveGame, pas un acteur. Utilise Create Save Game Object.`);
      return null;
    }
    if (cls.parent === 'ActorComponent') {
      this.runtimeError(`SpawnActor : ${cls.name} est un Actor Component, pas un acteur. On l’ajoute dans les Components d’un acteur.`);
      return null;
    }
    if (cls.parent === 'GameInstance') {
      this.runtimeError(`SpawnActor : ${cls.name} est un GameInstance, pas un acteur. Le jeu en crée un seul (Game Instance Class) : Get Game Instance le donne.`);
      return null;
    }
    if (cls.parent === 'GameModeBase') {
      this.runtimeError(`SpawnActor : ${cls.name} est un GameMode. Chaque niveau crée le sien (Default GameMode, ou GameMode Override) : Get Game Mode le donne.`);
      return null;
    }
    if (!isPlaceableParent(cls.parent)) {
      this.runtimeError(`SpawnActor : ${cls.name} est un Player Controller. Le jeu le crée lui-même (Player Controller Class) : on ne le fait pas apparaître.`);
      return null;
    }
    const { n, name } = this.objectName(cls);
    const a = createActor(`spawn_${nextId()}`, `${cls.name}${n + 1}`, name, inheritedView(cls, this.project, true), {});
    a.x = x;
    a.y = y;
    a.z = z;
    a.yaw = yaw;
    a.spawnedAt = this.time;
    this.actors.push(a);
    this.record.spawns.push(a);
    this.markClass(cls.id);
    this.attachComponents(a);
    return a;
  }

  lineTrace(start: { x: number; y: number; z: number }, end: { x: number; y: number; z: number }, channel: number, ignore: Set<string>): TraceHit | undefined {
    return lineTrace(this.allActors(), start, end, channel, ignore, this.levelFloor);
  }

  debugLine(line: DebugLine): void {
    this.debugLines.push(line);
    if (this.debugLines.length > 200) this.debugLines.shift();
  }

  setTimer(event: ObjRef, time: number, looping: boolean): RValue {
    return event.ref === 'delegate' ? this.timers.set(event, time, looping) : null;
  }

  timer(handle: RValue): TimerRT | undefined {
    return this.timers.get(handle);
  }

  clearTimer(handle: RValue): void {
    this.timers.clear(handle);
  }

  destroy(actor: ActorRT): void {
    if (actor.isPlayer && !actor.character) {
      this.runtimeError('Destroy Actor : dans l’appli, seul un pion Character peut être détruit (le pion par défaut et un Pawn ne le peuvent pas encore).');
      return;
    }
    if (actor.id === this.controller.id) {
      this.runtimeError('Destroy Actor : le Player Controller ne peut pas être détruit dans cette version.');
      return;
    }
    if (actor.id === this.gameMode.id) {
      this.runtimeError('Destroy Actor : le GameMode ne peut pas être détruit dans cette version. Il va avec le niveau.');
      return;
    }
    // Its Actor Components go with it, in the same chain of execution.
    if (!actor.destroyed) actor.destroyedAt = this.time;
    for (const o of [actor, ...this.componentsOf(actor)]) {
      o.destroyed = true;
      o.destroyedInRun = this.interp.run;
      o.latent = {};
    }
    this.record.destroyed.add(actor.id);
  }

  displayName(ref: RValue): string {
    if (!isRef(ref)) return ref === null ? 'None' : String(ref);
    if (ref.ref === 'actor') return this.findActor(ref.id)?.label ?? 'None';
    if (ref.ref === 'timer') return this.timers.has(ref.id) ? `Timer Handle ${ref.id}` : 'Timer Handle (invalide)';
    const a = this.findActor(ref.actor);
    if (ref.ref === 'delegate') return a ? `${a.label} (événement)` : 'None';
    if (ref.id === CHAR_MOVE_ID && a?.character) return 'CharMoveComp';
    return a?.components.find((c) => c.id === ref.id)?.name ?? 'None';
  }

  enterNode(site: NodeSite): void {
    this.site = site;
    this.record.ran(site.graphId, site.nodeId);
    this.trace.push({
      id: nextId(),
      time: this.time,
      frame: this.frame,
      actorId: site.actor.id,
      actorLabel: site.actor.label,
      classId: site.classId,
      className: site.className,
      graphId: site.graphId,
      nodeId: site.nodeId,
      nodeTitle: site.nodeTitle,
      via: site.via,
    });
    if (this.trace.length > TRACE_MAX) this.trace.splice(0, this.trace.length - TRACE_MAX);
  }

  mute(on: boolean): void {
    this.muted = on;
    this.record.muted = on;
  }

  note(code: NoteCode, detail?: string): void {
    if (this.site) this.record.note(this.site.graphId, this.site.nodeId, code, detail);
  }

  varRead(actor: ActorRT, variable: string): void {
    this.record.read(actor.id, variable);
  }

  varWritten(actor: ActorRT, variable: string): void {
    if (this.site) this.record.wrote(this.site.graphId, this.site.nodeId, actor.id, variable);
  }

  runtimeError(message: string): void {
    if (this.muted) return;
    const s = this.site;
    const where = s ? ` Node: ${s.nodeTitle} Graph: ${s.graphName} Blueprint: ${s.className}` : '';
    const explain = explainRuntime(message, s && { project: this.project, graphId: s.graphId, nodeId: s.nodeId });
    this.journal.error(this.time, `Blueprint Runtime Error: "${message}".${where}`, explain, s && { graphId: s.graphId, nodeId: s.nodeId });
  }
}
