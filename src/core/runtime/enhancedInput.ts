/**
 * Enhanced Input, as UE evaluates it once per frame:
 *
 * 1. The active Mapping Contexts (added by Add Mapping Context), highest
 *    Priority first. A key used by a mapping is consumed for the contexts
 *    below (UE's Input Actions consume their input by default).
 * 2. Each mapping gives a trigger state from its key and its triggers:
 *    None, Ongoing (a Hold below its threshold) or Triggered. No trigger is
 *    UE's implicit Down. An action's state is the highest of its mappings.
 * 3. The change of an action's state since the last frame gives its events,
 *    with UE's table: None→Ongoing Started; None→Triggered Started then
 *    Triggered; Ongoing→Ongoing Ongoing; Ongoing→Triggered Triggered;
 *    Ongoing→None Canceled; Triggered→Triggered Triggered; Triggered→Ongoing
 *    Ongoing; Triggered→None Completed.
 *
 * 4. Ignore All Pressed Keys Until Release (Add / Remove Mapping Context
 *    options, on by default in UE): a mapping that becomes active while its
 *    key is already down ignores that key until it is released. It still
 *    keeps the key from the contexts below. Without it, the E that opens a
 *    dialogue would, one frame later, also be « next line » in the
 *    dialogue's context.
 *
 * 5. Analog keys (3D-6, V8.0): the joystick (Gamepad_Left2D) and the finger
 *    dragged on the right of the screen (Mouse2D) give an X and a Y, set each
 *    frame by setAxis. A digital key gives X = 1 while down. The modifiers of
 *    the mapping (Negate, Swizzle, Scalar) apply, then the action keeps, axis by axis,
 *    the value of largest size among its mappings (UE's Take Highest Absolute
 *    Value), and its Value Type decides what Action Value is: a bool (any
 *    mapping actuated), a float (X) or a Vector 2D. An analog key is actuated
 *    when its value is not zero: with no trigger, the action is Triggered
 *    every frame while the stick is pushed or the finger moves.
 *
 * Simplifications: triggers on the mappings only (not on the Input Action
 * asset), Negate, Swizzle and Scalar only, no chorded actions.
 */
import { AXIS_KEYS, type InputModifier, type InputTrigger, type InputValueType, type KeyName, type MappingContext, type Project } from '../model/project';
import type { RValue } from './world';

export type TriggerState = 'None' | 'Ongoing' | 'Triggered';
export type ActionEvent = 'started' | 'ongoing' | 'triggered' | 'canceled' | 'completed';

const RANK: Record<TriggerState, number> = { None: 0, Ongoing: 1, Triggered: 2 };

export function transitionEvents(from: TriggerState, to: TriggerState): ActionEvent[] {
  if (from === 'None') return to === 'Ongoing' ? ['started'] : to === 'Triggered' ? ['started', 'triggered'] : [];
  if (from === 'Ongoing') return to === 'Ongoing' ? ['ongoing'] : to === 'Triggered' ? ['triggered'] : ['canceled'];
  return to === 'Triggered' ? ['triggered'] : to === 'Ongoing' ? ['ongoing'] : ['completed'];
}

/** What fires this frame for one action, with the values of the event's output pins. */
export interface ActionFiring {
  action: string;
  event: ActionEvent;
  /** Action Value, of the action's Value Type: a bool, a float or a Vector 2D ({ x, y }). */
  value: RValue;
  elapsed: number;
  triggeredSeconds: number;
}

interface MappingMemory {
  wasActuated: boolean;
  heldFor: number;
  /** Hold with One Shot: it has triggered since the key went down. */
  fired: boolean;
}

interface ActionMemory {
  state: TriggerState;
  elapsed: number;
  triggeredSeconds: number;
}

/** The state one trigger gives this frame. */
function triggerState(t: InputTrigger | undefined, actuated: boolean, m: MappingMemory): TriggerState {
  switch (t?.kind ?? 'Down') {
    case 'Down':
      return actuated ? 'Triggered' : 'None';
    case 'Pressed':
      return actuated && !m.wasActuated ? 'Triggered' : 'None';
    case 'Released':
      if (actuated) return 'Ongoing';
      return m.wasActuated ? 'Triggered' : 'None';
    case 'Hold': {
      if (!actuated) return 'None';
      if (m.heldFor + 1e-9 < (t?.holdTime ?? 0.5)) return 'Ongoing';
      if (t?.oneShot && m.fired) return 'None';
      m.fired = true;
      return 'Triggered';
    }
  }
}

type Vec2 = { x: number; y: number };

/** A mapping's value after its modifiers, in order. */
function modified(v: Vec2, mods: readonly InputModifier[] | undefined): Vec2 {
  let out = v;
  for (const m of mods ?? []) {
    if (m.kind === 'Negate') out = { x: m.x ? -out.x : out.x, y: m.y ? -out.y : out.y };
    else if (m.kind === 'Scalar') out = { x: out.x * m.x, y: out.y * m.y };
    else out = { x: out.y, y: out.x };
  }
  return out;
}

/** The action's value, from what its mappings gave, by its Value Type. */
function actionValue(type: InputValueType | undefined, actuated: boolean, v: Vec2): RValue {
  if (type === 'Axis1D') return v.x;
  if (type === 'Axis2D') return { x: v.x, y: v.y };
  return actuated;
}

const isAxis = (key: string) => AXIS_KEYS.includes(key as KeyName);

export class EnhancedInput {
  /** The analog keys' values this frame (3D-6): the joystick, the look drag. */
  private axes = new Map<string, Vec2>();
  /** Active contexts, in the order they were added. */
  private contexts: { id: string; priority: number }[] = [];
  private held = new Set<string>();
  /** Keys pressed since the last frame: a tap shorter than a frame still counts. */
  private tapped = new Set<string>();
  private mappings = new Map<string, MappingMemory>();
  private actions = new Map<string, ActionMemory>();
  /** Mappings (`context:index`) that ignore their key until it is released. */
  private ignored = new Set<string>();

  press(key: string): void {
    this.held.add(key);
    this.tapped.add(key);
  }

  /** An analog key's X and Y for the next frame (zero: released). */
  setAxis(key: string, x: number, y: number): void {
    this.axes.set(key, { x, y });
  }

  release(key: string): void {
    this.held.delete(key);
  }

  /** Flush Input (Set Input Mode): every key counts as released. */
  flush(): void {
    this.held.clear();
    this.tapped.clear();
  }

  /**
   * Add Mapping Context: added again, it only takes its new priority. With
   * `ignorePressed` (UE's default), its mappings whose key is already down
   * wait for that key to be released.
   */
  addContext(id: string, priority: number, project?: Project, ignorePressed = true): void {
    this.change(project, ignorePressed, () => {
      this.contexts = this.contexts.filter((c) => c.id !== id);
      this.contexts.push({ id, priority });
    });
  }

  /** Remove Mapping Context: the mappings it hid become active, and wait for held keys to be released (UE's default). */
  removeContext(id: string, project?: Project, ignorePressed = true): void {
    this.change(project, ignorePressed, () => {
      this.contexts = this.contexts.filter((c) => c.id !== id);
    });
  }

  get activeContexts(): readonly string[] {
    return this.contexts.map((c) => c.id);
  }

  /** Apply a change of the active contexts; with `ignorePressed`, the mappings it makes active on a held key are ignored. */
  private change(project: Project | undefined, ignorePressed: boolean, apply: () => void): void {
    const before = project && ignorePressed ? this.liveMappings(project) : undefined;
    apply();
    if (!project || !before) return;
    for (const [mapping, key] of this.liveMappings(project)) {
      if (!before.has(mapping) && this.held.has(key)) this.ignored.add(mapping);
    }
  }

  /** The active contexts that exist, highest priority first (the earliest added first on a tie). */
  private ordered(project: Project) {
    return this.contexts
      .map((c, i) => ({ ...c, i, ctx: project.mappingContexts?.find((x) => x.id === c.id) }))
      .filter((c): c is { id: string; priority: number; i: number; ctx: MappingContext } => !!c.ctx)
      .sort((a, b) => b.priority - a.priority || a.i - b.i);
  }

  /** Mappings a key can reach now (`context:index` → key): those not hidden by a context of higher priority. */
  private liveMappings(project: Project): Map<string, string> {
    const live = new Map<string, string>();
    const taken = new Set<string>();
    for (const { id, ctx } of this.ordered(project)) {
      const here = new Set<string>();
      ctx.mappings.forEach((m, index) => {
        if (taken.has(m.key) || !project.inputActions?.some((a) => a.id === m.action)) return;
        live.set(`${id}:${index}`, m.key);
        here.add(m.key);
      });
      for (const k of here) taken.add(k);
    }
    return live;
  }

  /** One frame of evaluation: the events to fire, action by action, in UE's order. */
  process(project: Project, dt: number): ActionFiring[] {
    const states = new Map<string, { state: TriggerState; actuated: boolean; v: Vec2 }>();
    const consumed = new Set<string>();
    for (const { id, ctx } of this.ordered(project)) {
      const usedHere = new Set<string>();
      ctx.mappings.forEach((m, index) => {
        if (consumed.has(m.key) || !project.inputActions?.some((a) => a.id === m.action)) return;
        const key = `${id}:${index}`;
        const mem = this.mappings.get(key) ?? { wasActuated: false, heldFor: 0, fired: false };
        if (this.ignored.has(key)) {
          if (this.held.has(m.key)) {
            // Ignored until released, but the key stays taken from the contexts below.
            usedHere.add(m.key);
            return;
          }
          this.ignored.delete(key);
          mem.wasActuated = false;
          mem.heldFor = 0;
          mem.fired = false;
        }
        const axis = isAxis(m.key) ? (this.axes.get(m.key) ?? { x: 0, y: 0 }) : undefined;
        const actuated = axis ? Math.hypot(axis.x, axis.y) > 1e-6 : this.held.has(m.key) || this.tapped.has(m.key);
        const raw = modified(axis ?? { x: actuated ? 1 : 0, y: 0 }, m.modifiers);
        if (actuated) mem.heldFor += dt;
        const triggers = m.triggers.length ? m.triggers : [undefined];
        let state: TriggerState = 'None';
        for (const t of triggers) {
          const s = triggerState(t, actuated, mem);
          if (RANK[s] > RANK[state]) state = s;
        }
        if (!actuated) {
          mem.heldFor = 0;
          mem.fired = false;
        }
        mem.wasActuated = actuated;
        this.mappings.set(key, mem);
        if (actuated) usedHere.add(m.key);
        const prev = states.get(m.action) ?? { state: 'None' as TriggerState, actuated: false, v: { x: 0, y: 0 } };
        if (RANK[state] > RANK[prev.state]) prev.state = state;
        prev.actuated ||= actuated;
        // Take Highest Absolute Value, axis by axis, among the mappings that count (actuated).
        if (actuated) {
          if (Math.abs(raw.x) > Math.abs(prev.v.x)) prev.v.x = raw.x;
          if (Math.abs(raw.y) > Math.abs(prev.v.y)) prev.v.y = raw.y;
        }
        states.set(m.action, prev);
      });
      for (const k of usedHere) consumed.add(k);
    }
    this.tapped.clear();

    const out: ActionFiring[] = [];
    const seen = new Set([...states.keys(), ...this.actions.keys()]);
    for (const action of seen) {
      const now = states.get(action) ?? { state: 'None' as TriggerState, actuated: false, v: { x: 0, y: 0 } };
      const value = actionValue(project.inputActions?.find((a) => a.id === action)?.valueType, now.actuated, now.v);
      const mem = this.actions.get(action) ?? { state: 'None', elapsed: 0, triggeredSeconds: 0 };
      const events = transitionEvents(mem.state, now.state);
      if (now.state !== 'None') mem.elapsed += dt;
      mem.triggeredSeconds = now.state === 'Triggered' ? mem.triggeredSeconds + dt : 0;
      for (const event of events) out.push({ action, event, value, elapsed: mem.elapsed, triggeredSeconds: mem.triggeredSeconds });
      mem.state = now.state;
      if (now.state === 'None') mem.elapsed = 0;
      this.actions.set(action, mem);
    }
    return out;
  }
}
