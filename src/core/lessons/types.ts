/** Lesson format: explanations, a starting project, a scenario and checks. */
import type { NodeInstance, Project, SavedGame } from '../model/project';
import type { Level } from './levels';
import type { InputKey, Simulation } from '../runtime/simulation';
import type { ActorRT, ComponentRT, RValue } from '../runtime/world';

export interface LessonCard {
  title: string;
  /** Paragraphs separated by blank lines; **bold** and `code` are rendered. */
  body: string;
}

/** What the automatic test does, step by step, like a player would. */
export type ScenarioStep =
  | { wait: number }
  /** Move the player there; a Character is set down on what is under it, or put at Location Z (the third number), and falls. */
  | { teleport: [number, number] | [number, number, number] }
  | { walk: [number, number]; seconds: number }
  /** Push the joystick and keep it pushed for the steps that follow (V7.95: run, then jump while running); [0, 0] lets go. */
  | { move: [number, number] }
  | { press: InputKey }
  | { release: InputKey }
  | { checkpoint: string }
  /**
   * A tap on a Button of a widget on the screen, "WBP_Pause/Btn_Reprendre" (a press, a frame, a release, at its centre).
   * With `nth`, the nth such button from the top of the screen (0 first): the « Lire » of a row in a list.
   * With `row`, the one whose widget shows that text (case and accents ignored): the button of the « Pompe » row,
   * wherever that row is in the list.
   */
  | { click: string; nth?: number; row?: string }
  /** Turn the player to face this yaw, in degrees (0 = +X, 90 = +Y, towards the bottom of the screen). */
  | { look: number }
  /**
   * The finger dragged on the right half of the screen (3D-10, V8.6): Mouse XY 2D-Axis, in screen pixels (Y down), during
   * one frame. 514 px to the right turn the Control Rotation 90° through Add Controller Yaw Input (× 0,07 × 2,5).
   */
  | { drag: [number, number] }
  /** Frames per second from here on (60 by default): Delta Seconds changes with it, as on a slower device. */
  | { fps: number }
  /**
   * Stop the game and press Play again: a new game on the same project, whose
   * save slots are kept (Save Game). Checks after it see the new game.
   */
  /** Stop, then Play again; `level`: in that level (by name) rather than the Game Default Map, as Play from a level open in the editor. */
  | { restart: true; level?: string };

export interface CheckContext {
  /** The world being played: the latest one after a restart step, the new level's after an Open Level. */
  sim: Simulation;
  project: Project;
  /** The name of the level being played. */
  level(): string;
  /** The levels played in this game, in order (the first, then one per Open Level). A restart starts the list again. */
  levels(): string[];
  /** A variable of the GameInstance, by name (undefined if it has none of that name). A restart makes a new GameInstance. */
  gameInstance(name: string): RValue | undefined;
  /** Did Quit Game close the game? */
  quitted(): boolean;
  actor(label: string): ActorRT | undefined;
  component(actorLabel: string, componentName: string): ComponentRT | undefined;
  /** Texts printed with Print String so far (every game of the scenario, after a restart too). */
  prints(): string[];
  /** Texts Set Text wrote on widgets so far (every game of the scenario) that reached the screen: their widget was painted (V7.59, V7.64). */
  shown(): string[];
  /** Runtime errors so far, every game of the scenario. */
  errors(): string[];
  /** A variable of an actor (level label, or "Joueur" for the player), by name. */
  variable(actorLabel: string, name: string): RValue | undefined;
  nodes(className: string): NodeInstance[];
  /**
   * The level as the editor shows it before Play: Construction Scripts have
   * run, no BeginPlay has. Built on first use.
   */
  preview(): Simulation;
}

export interface Check {
  id: string;
  /** Shown in the checklist: what is verified, in plain words. */
  label: string;
  /** Checkpoint at which to evaluate; the end of the scenario if absent. */
  at?: string;
  /** true when satisfied, otherwise the reason shown to the learner. */
  test(cx: CheckContext): true | string;
  /**
   * The notion the lesson is about (a Branch, no Tick…), checked on the graph.
   * Shown apart and never blocking: another working solution still passes.
   */
  notion?: boolean;
}

/**
 * Played after the lesson is passed: the same solution in a situation the
 * lesson did not ask for (two instances, another actor in the zone, quick
 * back and forth). Never blocking: "works too when…" or "does not when…".
 */
export interface RobustnessCase {
  id: string;
  /** The situation, completing "Et si… ?" : « un autre acteur entre dans la zone ». */
  label: string;
  /** Changes to the learner's project before playing (more instances…). */
  mutate?(p: Project): void;
  scenario: ScenarioStep[];
  checks: Check[];
  /** What to change when it fails, shown under the reason. */
  advice: string;
}

/** Another way to solve the lesson, opened read-only once it is passed. */
export interface Alternative {
  title: string;
  /** What this way does better, and what it costs. */
  gains: string;
  loses: string;
  /** Builds it on the lesson's setup project. It must pass the lesson's checks (tested). */
  build(p: Project): void;
}

/**
 * Nodes that work but are a poor fit for this lesson's situation: found in
 * the learner's solution, they are pointed out once the lesson is passed.
 */
export interface Avoid {
  /** Node definitions concerned. */
  defs: string[];
  /** Only in this Blueprint (any when absent). */
  in?: string;
  /** What was found, in a few words: « Event Tick pour surveiller ». */
  label: string;
  /** Why it is not the best here, and what to use instead. */
  why: string;
}

/**
 * build: make something work. predict: read a Blueprint and choose what it
 * will print, then check with Play. debug: a broken Blueprint to repair.
 * complete: a graph with gaps, the nodes to place are named. refactor: a
 * working but clumsy graph to rewrite, same behaviour plus a constraint.
 */
/**
 * `synthesis`: the project that ends a level, mixing its notions with a
 * brief only (advised before the next level, never required).
 */
export type LessonKind = 'build' | 'predict' | 'debug' | 'complete' | 'refactor' | 'synthesis';

export interface Prediction {
  question: string;
  options: string[];
  /** Index of the right option. */
  answer: number;
  explanation: string;
  /** True when what the scenario printed confirms the answer (used by tests). */
  verify(prints: string[]): boolean;
}

/** A stage of a long project (Lesson.milestones). */
export interface Milestone {
  id: string;
  title: string;
  /** Its brief (cahier des charges, scénario de test), shown once the milestone is open. */
  cards: LessonCard[];
  objectives: string[];
  scenario: ScenarioStep[];
  checks: Check[];
  /** This milestone's part of the reference solution, built on the previous ones' (used by tests). */
  solve(p: Project): void;
}

export interface Lesson {
  id: string;
  kind?: LessonKind;
  /** Short label for exercises ("P1", "D1"); lessons show their number. */
  code?: string;
  /** The theme, shown beside the label ("Premiers pas"). */
  module: string;
  level: Level;
  /** Position among the lessons of the path, set by core/lessons/index.ts. */
  number: number;
  title: string;
  situation: string;
  notions: string[];
  /** The one line to keep, shown once the lesson is passed. */
  remember: string;
  cards: LessonCard[];
  objectives: string[];
  /** Three levels of help: a hint, the nodes to use, the solution. */
  hints: [string, string, string];
  challenge?: string;
  setup(): Project;
  scenario: ScenarioStep[];
  checks: Check[];
  /** Builds a correct answer on the setup project (used by tests). */
  solve(p: Project): void;
  /** For "predict" exercises. */
  predict?: Prediction;
  robustness?: RobustnessCase[];
  alternatives?: Alternative[];
  avoid?: Avoid[];
  /** Its place in a chain guided → transfer → autonomy on one notion (see LessonChain). */
  chain?: LessonChain;
  /**
   * Notions taught earlier that this step makes the learner write again, in
   * a small part of it (one or two nodes): spaced practice, so nothing is
   * forgotten. Ids of core/notions; tests/spacing.test.ts checks that the
   * reference solution really writes them.
   */
  recalls?: string[];
  /**
   * Revision of the starting project and of the checks (1 when absent). Raise
   * it when a change would leave work already started out of step: the
   * learner is then told the lesson changed and can start it again.
   */
  revision?: number;
  /**
   * Save slots the lesson starts with (a game saved "before"). A check run
   * starts from these, not from the slots the learner's own Play left.
   */
  slots?: () => Record<string, SavedGame>;
  /**
   * Set on a short drill with variants (core/drills), offered by the
   * « À retravailler en Blueprint » queue: never on a step of the path.
   */
  drill?: { family: string; seed: number; format: 'complete' | 'repair' | 'rebuild'; situation: string };
  /**
   * A long project checked in stages (V7.65, chantier n° 5): each milestone
   * has its brief, its scenario and its checks. Vérifier replays them in
   * order up to the one open; the next brief opens when it is passed. The
   * lesson's own scenario and checks are unused (core/lessons/milestones.ts).
   */
  milestones?: Milestone[];
  /** Set on a view of the lesson at one milestone (milestoneView): its index, from 0. */
  atMilestone?: number;
}

/**
 * Learning one notion in three steps: guided (every explanation and hint),
 * transfer (the same notion in another situation, no list of nodes, hints
 * only after a first check), autonomy (a brief only, offered a few days
 * later: coming back to it after a while is what makes it stick).
 */
/**
 * The rungs of a notion's ladder, from the most help to none: discover
 * (predict, read and run), guided (step by step), modify (complete or
 * rework a graph), transfer (another situation, hints after a try),
 * autonomy (a brief only, a few days later).
 */
export type ChainStep = 'discover' | 'guided' | 'modify' | 'transfer' | 'autonomy';

export const LADDER: ChainStep[] = ['discover', 'guided', 'modify', 'transfer', 'autonomy'];

export interface LessonChain {
  /** The notion the chain works on (an id of core/notions). */
  notion: string;
  step: ChainStep;
  /** A delayed step: offered `days` days after `lesson` is passed (still open before, if the learner insists). */
  after?: { lesson: string; days: number };
}

/** Transfer and autonomy exercises have a code (T1, A1) and no lesson number; so has a synthesis (S1). */
export const isChainExercise = (l: Lesson) => l.chain?.step === 'transfer' || l.chain?.step === 'autonomy';

/**
 * A build step with a code of its own is not a numbered lesson: the mixed
 * trainings of Avancé (M1, M2) and the projects of Expert (X1, X2).
 */
export const isNumbered = (l: Lesson) => (!l.kind || l.kind === 'build') && !isChainExercise(l) && !l.code;

/** "Leçon 4", "Prédis P1", "Débogue D1", "Complète C1", "Refactor R1", "Entraînement M1", "Projet X1". */
export function lessonLabel(l: Lesson): string {
  if (l.drill) return 'Mini-exercice';
  if (l.kind === 'predict') return `Prédis ${l.code ?? ''}`.trim();
  if (l.kind === 'debug') return `Débogue ${l.code ?? ''}`.trim();
  if (l.kind === 'complete') return `Complète ${l.code ?? ''}`.trim();
  if (l.kind === 'refactor') return `Refactor ${l.code ?? ''}`.trim();
  if (l.kind === 'synthesis') return `Synthèse ${l.code ?? ''}`.trim();
  if (l.chain?.step === 'transfer') return `Transfert ${l.code ?? ''}`.trim();
  if (l.chain?.step === 'autonomy') return `Autonomie ${l.code ?? ''}`.trim();
  if (l.code?.startsWith('M')) return `Entraînement ${l.code}`;
  if (l.code?.startsWith('X')) return `Projet ${l.code}`;
  return `Leçon ${l.number}`;
}
