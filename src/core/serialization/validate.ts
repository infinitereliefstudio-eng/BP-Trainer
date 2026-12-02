/**
 * Checks a project read from a file or from storage before anything uses it.
 *
 * What would stop the editor or the simulation from opening it is refused,
 * with a reason for the learner (ProjectFileError). Loose ends that the app
 * can safely drop are repaired in place, as UE does when it loads an asset
 * whose references are gone: a wire to a node that no longer exists, an actor
 * of a deleted class, a pawn class that is not there any more.
 */
import { pruneGameModes } from '../model/gameMode';
import { NATIVE_PARENTS, type Project } from '../model/project';
import { slotDefaults, widgetPropsDefaults, WIDGET_KINDS, type WidgetKind } from '../model/widgets';

export class ProjectFileError extends Error {
  /** 'newer': written by a newer version of the app; 'invalid': not a readable project. */
  constructor(
    message: string,
    readonly kind: 'invalid' | 'newer' = 'invalid',
  ) {
    super(message);
  }
}

const GRAPH_KINDS = ['event', 'function', 'construction'];
const COMPONENT_KINDS = ['Scene', 'StaticMesh', 'PointLight', 'BoxCollision', 'TextRender', 'Widget', 'ActorComponent', 'SpringArm', 'Camera', 'FloatingPawnMovement'];
const KEYS = ['E', 'F', 'SpaceBar', 'Gamepad_Left2D', 'Mouse2D'];
const VALUE_TYPES = ['Bool', 'Axis1D', 'Axis2D'];
const TRIGGERS = ['Down', 'Pressed', 'Released', 'Hold'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function fail(message: string): never {
  throw new ProjectFileError(message);
}

function need(ok: boolean, message: string): void {
  if (!ok) fail(message);
}

/** A number, or `fallback` when it is missing; anything else is refused. */
function numberOr(o: Obj, key: string, fallback: number, where: string): void {
  if (o[key] === undefined) o[key] = fallback;
  else need(isNum(o[key]), `${where} : « ${key} » n’est pas un nombre.`);
}

function named(v: unknown, what: string): Obj {
  need(isObj(v) && isStr(v.id) && isStr(v.name), `${what} sans identifiant ni nom.`);
  return v as Obj;
}

function list(o: Obj, key: string, where: string): unknown[] {
  const v = o[key];
  need(Array.isArray(v), `${where} : « ${key} » manque ou n’est pas une liste.`);
  return v as unknown[];
}

function record(o: Obj, key: string, where: string): Obj {
  const v = o[key];
  need(isObj(v), `${where} : « ${key} » manque ou est mal formé.`);
  return v as Obj;
}

const OVERRIDABLE = ['ChoosePlayerStart', 'GetDefaultPawnClassForController'];

function checkGraph(g: unknown, owner: string): void {
  const graph = named(g, `Un graphe de « ${owner} »`);
  const where = `Graphe « ${graph.name} » de « ${owner} »`;
  need(GRAPH_KINDS.includes(graph.kind as string), `${where} : type de graphe inconnu.`);
  const nodes = record(graph, 'nodes', where);
  const links = record(graph, 'links', where);
  // Format 18: a function overriding the parent's (a GameMode's ChoosePlayerStart). Unknown: an ordinary function.
  if (graph.override !== undefined && !(graph.kind === 'function' && OVERRIDABLE.includes(graph.override as string))) delete graph.override;
  for (const [id, n] of Object.entries(nodes)) {
    need(isObj(n) && isStr(n.id) && isStr(n.def), `${where} : un nœud est incomplet.`);
    const node = n as Obj;
    need(node.id === id, `${where} : le nœud ${id} est mal rangé.`);
    numberOr(node, 'x', 0, where);
    numberOr(node, 'y', 0, where);
    node.config ??= {};
    node.defaults ??= {};
    need(isObj(node.config) && isObj(node.defaults), `${where} : réglages d’un nœud mal formés.`);
  }
  // A wire whose end is gone cannot be drawn nor followed: dropped.
  const end = (r: unknown) => isObj(r) && isStr(r.node) && isStr(r.pin) && r.node in nodes;
  for (const [id, l] of Object.entries(links)) {
    if (!isObj(l) || !end(l.from) || !end(l.to)) delete links[id];
    else if (!isStr(l.id)) l.id = id;
  }
}

function checkClass(c: unknown): void {
  const cls = named(c, 'Un Blueprint');
  const where = `Blueprint « ${cls.name} »`;
  need(NATIVE_PARENTS.includes(cls.parent as never), `${where} : classe parente inconnue.`);
  cls.autoReceiveInput ??= false;
  for (const k of list(cls, 'components', where)) {
    const cmp = named(k, `Un composant de « ${cls.name} »`);
    need(COMPONENT_KINDS.includes(cmp.kind as string), `${where} : composant « ${cmp.name} » d’un type inconnu.`);
    need(isObj(cmp.props), `${where} : propriétés du composant « ${cmp.name} » manquantes.`);
    if (cmp.kind === 'ActorComponent') {
      cmp.values ??= {};
      need(isObj(cmp.values), `${where} : valeurs du composant « ${cmp.name} » mal formées.`);
    }
  }
  for (const v of list(cls, 'variables', where)) {
    need(isObj(named(v, `Une variable de « ${cls.name} »`).type), `${where} : une variable n’a pas de type.`);
  }
  // A child's Class Defaults for inherited variables (V7.67): a malformed entry is dropped, the rest kept.
  if (cls.inheritedDefaults !== undefined) {
    if (!isObj(cls.inheritedDefaults)) delete cls.inheritedDefaults;
    else for (const [k, d] of Object.entries(cls.inheritedDefaults)) if (!isObj(d) || !isObj(d.type) || !('value' in d)) delete (cls.inheritedDefaults as Obj)[k];
  }
  // A Character's Character Movement settings (format 20): a value that is not a number is forgotten (UE's default).
  if (cls.characterMovement !== undefined) {
    if (!isObj(cls.characterMovement) || cls.parent !== 'Character') delete cls.characterMovement;
    else
      for (const [k, v] of Object.entries(cls.characterMovement))
        if (k === 'orientRotationToMovement' ? typeof v !== 'boolean' : typeof v !== 'number' || !Number.isFinite(v)) delete (cls.characterMovement as Obj)[k];
  }
  if (cls.useControllerRotationYaw !== undefined && typeof cls.useControllerRotationYaw !== 'boolean') delete cls.useControllerRotationYaw;
  const graphs = list(cls, 'graphs', where);
  need(graphs.length > 0, `${where} : aucun graphe (il faut au moins l’Event Graph).`);
  for (const g of graphs) checkGraph(g, String(cls.name));
  for (const d of list(cls, 'dispatchers', where)) named(d, `Un Event Dispatcher de « ${cls.name} »`);
  need(list(cls, 'interfaces', where).every(isStr), `${where} : liste d’interfaces mal formée.`);
  if (cls.parent === 'UserWidget') checkWidgets(cls, where);
  else delete cls.widgets;
}

/**
 * The widget tree of a Widget Blueprint. A widget of an unknown kind is
 * refused; one whose parent is gone, or a second root, is dropped with what
 * hangs under it; missing properties take their default.
 */
function checkWidgets(cls: Obj, where: string): void {
  cls.widgets ??= [];
  const widgets = list(cls, 'widgets', where) as Obj[];
  for (const w of widgets) {
    named(w, `Un widget de « ${cls.name} »`);
    need(WIDGET_KINDS.includes(w.kind as WidgetKind), `${where} : widget « ${w.name} » d’un type inconnu.`);
    w.isVariable = w.isVariable === true;
    w.props = { ...widgetPropsDefaults(w.kind as WidgetKind), ...(isObj(w.props) ? w.props : {}) };
    w.slot = { ...slotDefaults(), ...(isObj(w.slot) ? w.slot : {}) };
    // Bindings name a function graph of the class: one that is gone is forgotten.
    if (w.bindings !== undefined) {
      const graphs = new Set((Array.isArray(cls.graphs) ? (cls.graphs as Obj[]) : []).map((g) => g.id));
      const kept = Object.entries(isObj(w.bindings) ? w.bindings : {}).filter(([, g]) => isStr(g) && graphs.has(g));
      if (kept.length) w.bindings = Object.fromEntries(kept);
      else delete w.bindings;
    }
  }
  const ids = new Set<string>();
  let root = false;
  cls.widgets = widgets.filter((w) => {
    const keep = w.parent === undefined ? !root : ids.has(w.parent as string);
    if (keep) {
      if (w.parent === undefined) root = true;
      ids.add(w.id as string);
    }
    return keep;
  });
}

function checkAssets(p: Obj): void {
  for (const i of list(p, 'interfaces', 'Projet')) list(named(i, 'Une interface'), 'functions', 'Interface');
  for (const e of list(p, 'enums', 'Projet')) need(list(named(e, 'Une Enum'), 'entries', 'Enum').every(isStr), 'Enum mal formée.');
  for (const s of list(p, 'structs', 'Projet')) list(named(s, 'Une Structure'), 'members', 'Structure');
  for (const a of list(p, 'inputActions', 'Projet')) {
    const action = named(a, 'Une Input Action');
    // An unknown Value Type (a newer app's Axis3D…) becomes Digital (bool), as before 3D-6.
    if (!VALUE_TYPES.includes(action.valueType as string)) action.valueType = 'Bool';
  }
  for (const c of list(p, 'mappingContexts', 'Projet')) {
    const imc = named(c, 'Un Input Mapping Context');
    for (const m of list(imc, 'mappings', `Mapping Context « ${imc.name} »`)) {
      need(isObj(m) && isStr(m.action) && KEYS.includes(m.key as string), `Mapping Context « ${imc.name} » : une ligne est mal formée.`);
      const line = m as Obj;
      line.triggers ??= [];
      need(
        Array.isArray(line.triggers) && (line.triggers as unknown[]).every((t) => isObj(t) && TRIGGERS.includes(t.kind as string)),
        `Mapping Context « ${imc.name} » : un déclencheur est inconnu.`,
      );
      // Modifiers (3D-6): an unknown one is dropped.
      if (line.modifiers !== undefined) {
        const mods = Array.isArray(line.modifiers) ? (line.modifiers as unknown[]) : [];
        const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
        line.modifiers = mods.filter(
          (x) => isObj(x) && (x.kind === 'Swizzle' || (x.kind === 'Negate' && typeof x.x === 'boolean' && typeof x.y === 'boolean') || (x.kind === 'Scalar' && finite(x.x) && finite(x.y))),
        );
      }
    }
  }
  for (const t of list(p, 'dataTables', 'Projet')) {
    const table = named(t, 'Une Data Table');
    need(isStr(table.struct), `Data Table « ${table.name} » sans structure.`);
    for (const row of list(table, 'rows', `Data Table « ${table.name} »`)) {
      need(isObj(row) && isStr(row.name) && isObj(row.value), `Data Table « ${table.name} » : une ligne est mal formée.`);
    }
  }
}

/** The levels (format 14): at least one, unique ids and names; Maps & Modes and the editor's level point to one of them. */
function checkLevels(p: Obj, classIds: Set<string>): void {
  const levels = list(p, 'levels', 'Projet');
  need(levels.length > 0, 'Projet incomplet : aucun niveau.');
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const l of levels) {
    const level = named(l, 'Un niveau');
    need(!ids.has(level.id as string), 'Deux niveaux ont le même identifiant.');
    need(!names.has((level.name as string).toLowerCase()), `Deux niveaux s’appellent « ${level.name} ».`);
    ids.add(level.id as string);
    names.add((level.name as string).toLowerCase());
    checkLevel(level, classIds);
  }
  if (p.editorLevelId !== undefined && !ids.has(p.editorLevelId as string)) delete p.editorLevelId;
  p.mapsModes ??= {};
  need(isObj(p.mapsModes), 'Maps & Modes mal formé.');
  const mm = p.mapsModes as Obj;
  if (!ids.has(mm.gameDefaultMap as string)) mm.gameDefaultMap = (levels[0] as Obj).id;
  // A Game Instance Class that is gone, or no longer a GameInstance: back to UE's plain GameInstance.
  if (mm.gameInstanceClass !== undefined && !(p.classes as Obj[]).some((c) => c.id === mm.gameInstanceClass && c.parent === 'GameInstance')) delete mm.gameInstanceClass;
}

function checkLevel(level: Obj, classIds: Set<string>): void {
  const actors = list(level, 'actors', `Niveau « ${level.name} »`);
  // An actor of a class that no longer exists cannot be placed: dropped.
  level.actors = actors.filter((a) => isObj(a) && isStr(a.classId) && classIds.has(a.classId));
  for (const a of level.actors as Obj[]) {
    const actor = named(a, 'Un acteur du niveau');
    const where = `Acteur « ${actor.name} »`;
    numberOr(actor, 'x', 0, where);
    numberOr(actor, 'y', 0, where);
    numberOr(actor, 'yaw', 0, where);
    actor.overrides ??= {};
    need(isObj(actor.overrides), `${where} : valeurs modifiées mal formées.`);
    if (actor.componentOverrides !== undefined) {
      need(isObj(actor.componentOverrides) && Object.values(actor.componentOverrides).every(isObj), `${where} : valeurs de ses composants mal formées.`);
    }
  }
  // Format 20: a deleted Floor and World Settings › Kill Z.
  if (level.noFloor !== undefined && level.noFloor !== true) delete level.noFloor;
  if (level.killZ !== undefined && (typeof level.killZ !== 'number' || !Number.isFinite(level.killZ))) delete level.killZ;
  level.playerStart ??= { x: 0, y: 0, yaw: 0 };
  const start = level.playerStart;
  need(isObj(start), 'Player Start mal formé.');
  for (const k of ['x', 'y', 'yaw']) numberOr(start as Obj, k, 0, 'Player Start');
  if ((start as Obj).tag !== undefined && !isStr((start as Obj).tag)) delete (start as Obj).tag;
  // Format 18: more Player Starts. A malformed one is dropped, as an actor of a lost class.
  if (level.otherStarts !== undefined) {
    need(Array.isArray(level.otherStarts), 'Player Starts mal formés.');
    const seen = new Set<string>();
    level.otherStarts = (level.otherStarts as unknown[]).filter((s): s is Obj => {
      if (!isObj(s) || !isStr(s.id) || !(s.id as string).startsWith('ps_') || seen.has(s.id as string)) return false;
      seen.add(s.id as string);
      if (!isStr(s.name)) s.name = 'PlayerStart';
      for (const k of ['x', 'y', 'yaw']) numberOr(s, k, 0, 'Player Start');
      if (s.tag !== undefined && !isStr(s.tag)) delete s.tag;
      return true;
    });
    if (!(level.otherStarts as unknown[]).length) delete level.otherStarts;
  }
}

/** Refuses what cannot be opened, repairs what can safely be dropped. */
export function validateProject(value: unknown): asserts value is Project {
  need(isObj(value), 'Projet vide ou mal formé.');
  const p = value as Obj;
  if (!isStr(p.id)) p.id = `p-${Date.now().toString(36)}`;
  if (!isStr(p.name)) p.name = 'Mon projet';
  const classes = list(p, 'classes', 'Projet');
  need(classes.length > 0, 'Projet incomplet : aucun Blueprint.');
  for (const c of classes) checkClass(c);
  const classIds = new Set((classes as Obj[]).map((c) => c.id as string));
  need(classIds.size === classes.length, 'Deux Blueprints ont le même identifiant.');
  for (const c of classes as Obj[]) {
    need(c.parentClassId === undefined || classIds.has(c.parentClassId as string), `Blueprint « ${c.name} » : son Blueprint parent est introuvable.`);
  }
  // An Actor Component whose Blueprint is gone (or is not an Actor Component) cannot run: dropped, as UE drops a missing component class.
  const componentClasses = new Set((classes as Obj[]).filter((c) => c.parent === 'ActorComponent').map((c) => c.id as string));
  for (const c of classes as Obj[]) {
    c.components = (c.components as Obj[]).filter((k) => k.kind !== 'ActorComponent' || componentClasses.has(k.classId as string));
  }
  // A User Widget whose Widget Blueprint is gone: dropped from the tree.
  const widgetClasses = new Set((classes as Obj[]).filter((c) => c.parent === 'UserWidget').map((c) => c.id as string));
  // A Widget Component whose Widget Class is gone keeps its place, with None, as in UE.
  for (const c of classes as Obj[]) {
    for (const k of c.components as Obj[]) if (k.kind === 'Widget' && k.classId !== undefined && !widgetClasses.has(k.classId as string)) delete k.classId;
  }
  for (const c of classes as Obj[]) {
    if (!Array.isArray(c.widgets)) continue;
    const gone = new Set((c.widgets as Obj[]).filter((w) => w.kind === 'UserWidget' && !widgetClasses.has(w.classId as string)).map((w) => w.id as string));
    c.widgets = (c.widgets as Obj[]).filter((w) => {
      if (gone.has(w.id as string)) return false;
      if (w.parent !== undefined && gone.has(w.parent as string)) {
        gone.add(w.id as string);
        return false;
      }
      return true;
    });
  }
  checkAssets(p);
  checkLevels(p, classIds);
  // Before format 17 these were on the project; they now live in a GameMode (serialize.ts, migrate).
  delete p.playerClassId;
  delete p.playerControllerClassId;
  if (p.mapsModes && isObj(p.mapsModes) && p.mapsModes.defaultGameMode !== undefined && !isStr(p.mapsModes.defaultGameMode)) delete p.mapsModes.defaultGameMode;
  for (const l of p.levels as Obj[]) if (l.gameModeOverride !== undefined && !isStr(l.gameModeOverride)) delete l.gameModeOverride;
  for (const c of p.classes as Obj[]) {
    if (c.gameMode === undefined) continue;
    if (!isObj(c.gameMode)) delete c.gameMode;
    else for (const k of Object.keys(c.gameMode)) if (!isStr((c.gameMode as Obj)[k])) delete (c.gameMode as Obj)[k];
  }
  // A GameMode setting that points at a class gone or of another kind is forgotten.
  pruneGameModes(p as unknown as Project);
  if (p.saveSlots !== undefined) {
    need(isObj(p.saveSlots), 'Slots de sauvegarde mal formés.');
    const slots = p.saveSlots as Obj;
    for (const [k, s] of Object.entries(slots)) if (!isObj(s) || !isObj(s.values) || !isStr(s.classId)) delete slots[k];
  }
  numberOr(p, 'createdAt', Date.now(), 'Projet');
  numberOr(p, 'updatedAt', Date.now(), 'Projet');
}
