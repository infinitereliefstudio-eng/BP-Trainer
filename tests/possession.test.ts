/** 3D-9 (V8.3) : Possess, Unpossess, Get Controlled Pawn, Event Possessed / Unpossessed, comme dans UE. */
import { describe, expect, it } from 'vitest';
import { compileClass } from '../src/core/compiler/validate';
import { type ClassBuilder, ProjectBuilder } from '../src/core/lessons/builder';
import type { ParentClass } from '../src/core/model/project';
import { setPlayerClass } from '../src/core/operations/projectOps';
import { pawnView } from '../src/core/runtime/pawnCamera';
import { Simulation } from '../src/core/runtime/simulation';
import { T } from '../src/core/types/pins';

const run = (s: Simulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.step();
};
const prints = (s: Simulation) => s.log.filter((l) => l.message !== undefined).map((l) => l.message);
const print = (b: ClassBuilder, text: string) => b.node('debug.printString', {}, { text });

/**
 * BP_Joueur (the Default Pawn Class) and BP_Drone, a pawn placed at (500, 0) with a mesh, Auto Receive Input: E in the
 * drone possesses it (after keeping the pawn it takes over in Ancien), F possesses Ancien again, Space Bar unpossesses.
 */
function scene(droneParent: ParentClass = 'Pawn', joueurParent: ParentClass = 'Pawn') {
  const pb = new ProjectBuilder('possess');
  const j = pb.blueprint('BP_Joueur', joueurParent);
  setPlayerClass(pb.project, j.cls.id);
  const d = pb.blueprint('BP_Drone', droneParent);
  d.component('StaticMesh', 'Corps', { sizeX: 80, sizeY: 80 });
  d.cls.autoReceiveInput = true;
  const ancien = d.variable('Ancien', T.object('Pawn'));
  const e = d.node('event.inputKey', { key: 'E' });
  const set = d.node('var.set', { variable: ancien });
  const possess = d.node('controller.possess');
  const after = print(d, 'après Possess');
  d.link(e, 'pressed', set, 'exec').link(d.node('actor.getPlayerPawn'), 'result', set, 'value');
  d.link(set, 'then', possess, 'exec').link(d.node('player.getController'), 'result', possess, 'target').link(d.node('actor.self'), 'self', possess, 'pawn');
  d.link(possess, 'then', after, 'exec');
  const f = d.node('event.inputKey', { key: 'F' });
  const back = d.node('controller.possess');
  d.link(f, 'pressed', back, 'exec').link(d.node('player.getController'), 'result', back, 'target').link(d.node('var.get', { variable: ancien }), 'value', back, 'pawn');
  const space = d.node('event.inputKey', { key: 'SpaceBar' });
  const un = d.node('controller.unpossess');
  d.link(space, 'pressed', un, 'exec').link(d.node('player.getController'), 'result', un, 'target');
  for (const b of [j, d]) {
    b.link(b.node('event.possessed'), 'then', print(b, `${b.cls.name} possédé`), 'exec');
    b.link(b.node('event.unpossessed'), 'then', print(b, `${b.cls.name} lâché`), 'exec');
  }
  const droneId = pb.place(d, 500, 0, 90);
  pb.playerStart(0, 0);
  return { pb, j, d, droneId };
}

function start(pb: ProjectBuilder) {
  const s = new Simulation(pb.project);
  s.start();
  s.step();
  return s;
}

const press = (s: Simulation, key: 'E' | 'F' | 'SpaceBar') => {
  s.pressKey(key);
  s.step();
  s.releaseKey(key);
  s.step();
};

describe('Possess and Unpossess (3D-9)', () => {
  it('the player’s pawn gets Event Possessed at the start, before its BeginPlay, as in UE', () => {
    const { pb, j } = scene();
    j.link(j.node('event.beginPlay'), 'then', print(j, 'BeginPlay'), 'exec');
    const s = start(pb);
    expect(prints(s)).toEqual(['BP_Joueur possédé', 'BeginPlay']);
  });

  it('Possess: Event Unpossessed of the old pawn, Event Possessed of the new one, then the node’s Then', () => {
    const { pb } = scene();
    const s = start(pb);
    press(s, 'E');
    expect(prints(s)).toEqual(['BP_Joueur possédé', 'BP_Joueur lâché', 'BP_Drone possédé', 'après Possess']);
    expect(s.player.label).toBe('BP_Drone');
    expect(s.possessed).toBe(true);
  });

  it('the old pawn stays in the level, where it was; the joystick now moves the new one', () => {
    const { pb } = scene();
    const s = start(pb);
    press(s, 'E');
    const old = s.actors.find((a) => a.isPlayer)!;
    expect(old).toBeDefined();
    expect(s.allActors()).toContain(old);
    s.move = { x: 0, y: 1 };
    run(s, 0.5);
    expect(s.player.y).toBeGreaterThan(250);
    expect(old.x).toBe(0);
    expect(old.y).toBe(0);
  });

  it('the Control Rotation takes the new pawn’s rotation (SetControlRotation in OnPossess)', () => {
    const { pb } = scene();
    const s = start(pb);
    expect(s.controlRotation.yaw).toBe(0);
    press(s, 'E');
    expect(s.controlRotation.yaw).toBe(90);
  });

  it('Get Player Pawn, Get Controlled Pawn and Get Controller follow the possession', () => {
    const { pb, d } = scene();
    // Each frame, the drone asks whether it is the player's pawn (Get Player Pawn == Self) and whether it has a controller.
    const tick = d.node('event.tick');
    const pawnIsMe = d.node('logic.equalObject');
    d.link(d.node('actor.getPlayerPawn'), 'result', pawnIsMe, 'a').link(d.node('actor.self'), 'self', pawnIsMe, 'b');
    const branch = d.node('flow.branch');
    d.link(tick, 'then', branch, 'exec').link(pawnIsMe, 'result', branch, 'condition');
    const hasController = d.node('flow.isValid');
    d.link(branch, 'true', hasController, 'exec').link(d.node('pawn.getController'), 'result', hasController, 'object');
    d.link(hasController, 'valid', print(d, 'le drone est le pion'), 'exec');
    const s = start(pb);
    expect(prints(s)).not.toContain('le drone est le pion');
    expect(s.controlledPawn()?.isPlayer).toBe(true);
    press(s, 'E');
    expect(prints(s)).toContain('le drone est le pion');
    expect(s.controlledPawn()?.label).toBe('BP_Drone');
    const old = s.actors.find((a) => a.isPlayer)!;
    expect(s.controlledPawn()).not.toBe(old);
  });

  it('Possess back the old pawn: the drone stays where it was flown, the first pawn moves again', () => {
    const { pb } = scene();
    const s = start(pb);
    press(s, 'E');
    s.move = { x: 0, y: 1 };
    run(s, 0.5);
    s.move = { x: 0, y: 0 };
    const drone = s.player;
    const flownTo = drone.y;
    press(s, 'F');
    expect(s.player.isPlayer).toBe(true);
    expect(s.actors).toContain(drone);
    expect(prints(s).slice(-2)).toEqual(['BP_Drone lâché', 'BP_Joueur possédé']);
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(s.player.x).toBeGreaterThan(250);
    expect(drone.y).toBe(flownTo);
  });

  it('Unpossess: Event Unpossessed, no pawn any more (Get Player Pawn None), the joystick moves nothing, input is deaf', () => {
    const { pb, j } = scene();
    j.cls.autoReceiveInput = false;
    const k = j.node('event.inputKey', { key: 'F' });
    j.link(k, 'pressed', print(j, 'F du joueur'), 'exec');
    const s = start(pb);
    press(s, 'E');
    press(s, 'SpaceBar');
    expect(prints(s).at(-1)).toBe('BP_Drone lâché');
    expect(s.possessed).toBe(false);
    expect(s.controlledPawn()).toBeNull();
    const drone = s.player;
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(drone.x).toBe(500);
    // The old pawn no longer hears its keys: it is not on the input stack, not possessed.
    expect(s.inputStack().map((a) => a.label)).not.toContain('Joueur');
  });

  it('after Unpossess, Possess of the same pawn gives Event Possessed again; possessing the pawn it has gives none', () => {
    const { pb } = scene();
    const s = start(pb);
    press(s, 'E');
    const n = prints(s).length;
    press(s, 'E'); // the drone already: no event
    expect(prints(s).slice(n)).toEqual(['après Possess']);
    press(s, 'SpaceBar');
    press(s, 'E'); // its own Auto Receive Input still hears E
    expect(prints(s).slice(-2)).toEqual(['BP_Drone possédé', 'après Possess']);
    expect(s.possessed).toBe(true);
  });

  it('Possess with None changes nothing (no Accessed None), and says so in the log', () => {
    const { pb, d } = scene();
    const p = d.node('controller.possess');
    d.link(d.node('event.beginPlay'), 'then', p, 'exec').link(d.node('player.getController'), 'result', p, 'target');
    const s = start(pb);
    expect(s.runtimeErrors).toBe(0);
    expect(s.player.isPlayer).toBe(true);
    expect(s.log.some((l) => l.text?.includes('In Pawn est None'))).toBe(true);
  });

  it('a Character placed in the level gets its Character Movement when possessed: it falls on the floor and walks', () => {
    const { pb } = scene('Character');
    const s = start(pb);
    const drone = s.actors.find((a) => a.label === 'BP_Drone')!;
    expect(drone.character).toBeUndefined();
    press(s, 'E');
    expect(s.player.character).toBeDefined();
    expect(s.player.z).toBeCloseTo(90, 3);
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(s.player.x).toBeGreaterThan(700);
  });

  it('the view follows the possessed pawn’s Camera; after Unpossess, no pawn’s Camera is the view', () => {
    const { pb, d } = scene();
    d.component('Camera', 'Vue');
    const s = start(pb);
    expect(pawnView(s)).toBeUndefined();
    press(s, 'E');
    const v = pawnView(s)!;
    expect(v.x).toBeCloseTo(500, 3);
    press(s, 'SpaceBar');
    expect(pawnView(s)).toBeUndefined();
  });

  it('Add Movement Input only acts on the possessed pawn', () => {
    const { pb, d } = scene('Character');
    const t = d.node('event.tick');
    const add = d.node('pawn.addMovementInput', {}, { direction: { x: 1, y: 0, z: 0 } });
    d.link(t, 'then', add, 'exec');
    const s = start(pb);
    const drone = s.actors.find((a) => a.label === 'BP_Drone')!;
    run(s, 0.3);
    expect(drone.x).toBe(500);
    press(s, 'E');
    expect(s.movesByGraph).toBe(true);
    run(s, 0.5);
    expect(s.player.x).toBeGreaterThan(600);
  });

  it('Event Possessed exists only in a Pawn Blueprint', () => {
    const pb = new ProjectBuilder('x');
    const a = pb.blueprint('BP_Lampe', 'Actor');
    a.node('event.possessed');
    const msgs = compileClass(a.cls, pb.project).messages;
    expect(msgs.some((m) => m.code === 'pawnOnly')).toBe(true);
  });
});
