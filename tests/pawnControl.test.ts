/** 3D-7 (V8.1) : le pion déplacé par son graphe (Add Movement Input) et la Control Rotation, comme le template Third Person. */
import { describe, expect, it } from 'vitest';
import { type ClassBuilder, ProjectBuilder, edit } from '../src/core/lessons/builder';
import { ensurePlayerInput } from '../src/core/lessons/ue5Input';
import { setOrientRotation } from '../src/core/model/characterMovement';
import type { ParentClass } from '../src/core/model/project';
import { T } from '../src/core/types/pins';
import { setInputValueType } from '../src/core/operations/inputOps';
import { setPlayerClass } from '../src/core/operations/projectOps';
import { Simulation } from '../src/core/runtime/simulation';
import { parseProject, serializeProject } from '../src/core/serialization/serialize';

const run = (s: Simulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.step();
};

/**
 * The template's graph: IA_Move (Axis2D, the joystick) → Add Movement Input along Get Right Vector (X) and Get Forward
 * Vector (Y) of the Control Rotation's Yaw; IA_Look (Axis2D, the drag) → Add Controller Yaw Input (X), Pitch Input (Y).
 */
function template(parent: ParentClass, setup?: (b: ClassBuilder) => void, withMove = true) {
  const pb = new ProjectBuilder('t');
  const j = pb.blueprint('BP_Joueur', parent);
  setPlayerClass(pb.project, j.cls.id);
  const ids = ensurePlayerInput(pb.project, ['Gamepad_Left2D', 'Mouse2D']);
  for (const id of ids.values()) setInputValueType(pb.project, id, 'Axis2D');
  if (withMove) {
    const move = j.node('input.action', { action: ids.get('Gamepad_Left2D')! });
    const br = j.node('math.breakVector2D');
    const rot = j.node('pawn.getControlRotation');
    const brr = j.node('math.breakRotator');
    const mk = j.node('math.makeRotator');
    const right = j.node('math.getRightVector');
    const fwd = j.node('math.getForwardVector');
    const addR = j.node('pawn.addMovementInput');
    const addF = j.node('pawn.addMovementInput');
    j.link(move, 'value', br, 'in').link(rot, 'result', brr, 'in').link(brr, 'yaw', mk, 'yaw').link(mk, 'result', right, 'rot').link(mk, 'result', fwd, 'rot');
    j.link(move, 'triggered', addR, 'exec').link(right, 'result', addR, 'direction').link(br, 'x', addR, 'scale');
    j.link(addR, 'then', addF, 'exec').link(fwd, 'result', addF, 'direction').link(br, 'y', addF, 'scale');
  }
  const look = j.node('input.action', { action: ids.get('Mouse2D')! });
  const brl = j.node('math.breakVector2D');
  const yaw = j.node('pawn.addControllerYawInput');
  const pitch = j.node('pawn.addControllerPitchInput');
  j.link(look, 'value', brl, 'in').link(look, 'triggered', yaw, 'exec').link(brl, 'x', yaw, 'val').link(yaw, 'then', pitch, 'exec').link(brl, 'y', pitch, 'val');
  setup?.(j);
  pb.playerStart(0, 0);
  const s = new Simulation(pb.project);
  s.start();
  s.step();
  return { s, pb, j };
}

describe('the pawn moved by its graph (3D-7)', () => {
  it('a Character with the template graph walks forward when the joystick is pushed up (Control Rotation Yaw 0: +X)', () => {
    const { s } = template('Character');
    expect(s.movesByGraph).toBe(true);
    s.move = { x: 0, y: -1 };
    run(s, 0.5);
    expect(s.player.x).toBeGreaterThan(250);
    expect(Math.abs(s.player.y)).toBeLessThan(1);
  });

  it('turned 90° by IA_Look (Add Controller Yaw Input), the same push walks along +Y, and the pawn takes that Yaw', () => {
    const { s } = template('Character');
    // 90° = val 36 × Input Yaw Scale 2,5 = Mouse XY 36 = 514 px × 0,07.
    s.addLook(36 / 0.07, 0);
    s.step();
    expect(s.controlRotation.yaw).toBeCloseTo(90, 3);
    s.move = { x: 0, y: -1 };
    run(s, 0.5);
    expect(s.player.y).toBeGreaterThan(250);
    expect(Math.abs(s.player.x)).toBeLessThan(1);
    expect(s.player.yaw).toBeCloseTo(90, 3);
  });

  it('Add Controller Pitch Input × Input Pitch Scale -2,5: without the template’s Negate Y, a drag up looks down; within ±89,9°', () => {
    const { s } = template('Character');
    s.addLook(0, -100); // the finger goes up: Mouse Y +7, × -2,5 = -17,5
    s.step();
    // Between 0 and 360, as UE's Get Control Rotation (V8.7): 17,5° down is Pitch 342,5.
    expect(s.controlRotation.pitch).toBeCloseTo(342.5, 3);
    for (let i = 0; i < 20; i++) {
      s.addLook(0, 400);
      s.step();
    }
    expect(s.controlRotation.pitch).toBeCloseTo(89.9, 3);
    for (let i = 0; i < 40; i++) {
      s.addLook(0, -400);
      s.step();
    }
    expect(s.controlRotation.pitch).toBeCloseTo(270.1, 3);
  });

  it('with Orient Rotation to Movement and without Use Controller Rotation Yaw, it turns toward where it goes at its Rotation Rate', () => {
    const { s } = template('Character', (j) => {
      j.cls.useControllerRotationYaw = false;
      setOrientRotation(j.cls, true);
    });
    s.move = { x: 0, y: 1 }; // backward: toward -X, yaw 180
    s.step();
    expect(Math.abs(s.player.yaw)).toBeCloseTo(6, 1); // 360 °/s × 1/60 s
    run(s, 1);
    expect(Math.abs(s.player.yaw)).toBeCloseTo(180, 0);
  });

  it('a Pawn with Add Movement Input but no movement component stays, as in UE', () => {
    const { s } = template('Pawn');
    s.move = { x: 0, y: -1 };
    run(s, 0.5);
    expect(s.player.x).toBe(0);
  });

  it('without Add Movement Input nor Add Controller input, the app still moves the pawn (the 158 steps)', () => {
    const pb = new ProjectBuilder('t');
    const j = pb.blueprint('BP_Joueur', 'Character');
    setPlayerClass(pb.project, j.cls.id);
    pb.playerStart(0, 0);
    const s = new Simulation(pb.project);
    s.start();
    s.step();
    expect(s.movesByGraph).toBe(false);
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(Math.hypot(s.player.x, s.player.y)).toBeGreaterThan(250);
  });

  it('a pawn whose graph only turns the view (V8.9, a turret): the app no longer moves it, and it turns with the Control Rotation', () => {
    const { s } = template('Pawn', undefined, false);
    expect(s.movesByGraph).toBe(true);
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(Math.hypot(s.player.x, s.player.y)).toBeLessThan(1);
    s.addLook(514.2857, 0);
    s.step();
    expect(s.player.yaw).toBeCloseTo(90, 2);
  });

  it('format 21 keeps Orient Rotation to Movement, Rotation Rate and Use Controller Rotation Yaw', () => {
    const { pb, j } = template('Character', (b) => {
      b.cls.useControllerRotationYaw = false;
      setOrientRotation(b.cls, true);
      b.cls.characterMovement = { ...b.cls.characterMovement, rotationRateYaw: 500 };
    });
    const back = parseProject(serializeProject(pb.project)).classes.find((c) => c.id === j.cls.id)!;
    expect(back.useControllerRotationYaw).toBe(false);
    expect(back.characterMovement).toEqual({ orientRotationToMovement: true, rotationRateYaw: 500 });
  });
});

/** IA_Move → Add Movement Input (+X × Y) written in `b`, aimed at `target` (a node giving the pawn). */
function moveIn(b: ClassBuilder, action: string, target: (b: ClassBuilder) => [string, string]) {
  const ev = b.node('input.action', { action });
  const br = b.node('math.breakVector2D');
  const add = b.node('pawn.addMovementInput', {}, { direction: { x: 1, y: 0, z: 0 } });
  const [node, pin] = target(b);
  b.link(ev, 'value', br, 'in').link(ev, 'triggered', add, 'exec').link(br, 'y', add, 'scale').link(node, pin, add, 'target');
}

describe('Add Movement Input outside the pawn (V8.7, review of the C step, M1)', () => {
  const setup = () => {
    const pb = new ProjectBuilder('t');
    const j = pb.blueprint('BP_Joueur', 'Character');
    setPlayerClass(pb.project, j.cls.id);
    const ids = ensurePlayerInput(pb.project, ['Gamepad_Left2D']);
    for (const id of ids.values()) setInputValueType(pb.project, id, 'Axis2D');
    return { pb, j, action: ids.get('Gamepad_Left2D')! };
  };
  const play = (pb: ProjectBuilder) => {
    pb.playerStart(0, 0);
    const s = new Simulation(pb.project);
    s.start();
    s.step();
    return s;
  };

  it('in the Player Controller (Target: Get Controlled Pawn), the graph moves the pawn, not the app', () => {
    const { pb, action } = setup();
    const pc = edit(pb.project, 'BP_PlayerController');
    moveIn(pc, action, (b) => {
      const self = b.node('actor.self');
      const pawn = b.node('controller.getControlledPawn');
      b.link(self, 'self', pawn, 'target');
      return [pawn, 'result'];
    });
    const s = play(pb);
    expect(s.movesByGraph).toBe(true);
    s.move = { x: 0, y: -1 };
    run(s, 0.5);
    expect(s.player.x).toBeGreaterThan(250);
    expect(Math.abs(s.player.y)).toBeLessThan(1);
    expect(s.player.pendingInput).toBeUndefined();
  });

  it('in an Actor Component of the pawn, too (Event Tick: it walks on its own, the joystick does nothing)', () => {
    const { pb, j } = setup();
    const comp = pb.blueprint('BP_Marcheur', 'ActorComponent');
    const tick = comp.node('event.tick');
    const pawn = comp.node('actor.getPlayerPawn');
    const add = comp.node('pawn.addMovementInput', {}, { direction: { x: 1, y: 0, z: 0 }, scale: 1 });
    comp.link(tick, 'then', add, 'exec').link(pawn, 'result', add, 'target');
    j.logic(comp);
    const s = play(pb);
    expect(s.movesByGraph).toBe(true);
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(s.player.x).toBeGreaterThan(200);
    expect(Math.abs(s.player.y)).toBeLessThan(1);
  });

  it('aimed at a pawn the app moves (from another actor), it is used up every frame and does not pile up', () => {
    const { pb, action } = setup();
    const other = pb.blueprint('BP_Tapis');
    moveIn(other, action, (b) => [b.node('actor.getPlayerPawn'), 'result']);
    other.cls.autoReceiveInput = true;
    pb.place(other, 500, 500);
    const s = play(pb);
    expect(s.movesByGraph).toBe(false);
    s.move = { x: 0, y: -1 };
    run(s, 0.5);
    expect(s.player.pendingInput).toBeUndefined();
  });
});

describe('the Control Rotation between 0 and 360, as UE (V8.7, review of the C step, R1)', () => {
  it('a quarter turn to the left is Yaw 270, five are 270 too; Get Actor Rotation of the pawn gives -90', () => {
    const { s } = template('Character');
    s.addLook(-514.2857, 0); // -36 × 2,5 = -90
    s.step();
    expect(s.controlRotation.yaw).toBeCloseTo(270, 2);
    for (let i = 0; i < 4; i++) {
      s.addLook(-514.2857, 0);
      s.step();
    }
    expect(s.controlRotation.yaw).toBeCloseTo(270, 1);
    expect(s.controlRotation.yaw).toBeGreaterThanOrEqual(0);
    expect(s.controlRotation.yaw).toBeLessThan(360);
  });

  it('the Rotation Input turns it once per frame, after the input: Get Control Rotation right after Add Controller Yaw Input still gives the old value', () => {
    const pb = new ProjectBuilder('t');
    const j = pb.blueprint('BP_Joueur', 'Character');
    setPlayerClass(pb.project, j.cls.id);
    const yawVar = j.variable('YawLu', T.float, 0);
    const begin = j.node('event.beginPlay');
    const add = j.node('pawn.addControllerYawInput', {}, { val: 10 });
    const rot = j.node('pawn.getControlRotation');
    const brr = j.node('math.breakRotator');
    const set = j.node('var.set', { variable: yawVar });
    j.link(begin, 'then', add, 'exec').link(add, 'then', set, 'exec').link(rot, 'result', brr, 'in').link(brr, 'yaw', set, 'value');
    pb.playerStart(0, 0);
    const s = new Simulation(pb.project);
    s.start();
    s.step();
    expect(s.player.vars[yawVar]).toBe(0);
    expect(s.controlRotation.yaw).toBeCloseTo(25, 6);
  });

  it('Get Actor Rotation gives -180 to 180 even when the actor was turned to 270', () => {
    const pb = new ProjectBuilder('t');
    const j = pb.blueprint('BP_Joueur', 'Character');
    setPlayerClass(pb.project, j.cls.id);
    const yawVar = j.variable('YawLu', T.float, 0);
    const begin = j.node('event.beginPlay');
    const setRot = j.node('actor.setRotation', {}, { rotation: { x: 0, y: 0, z: 270 } });
    const get = j.node('actor.getRotation');
    const brr = j.node('math.breakRotator');
    const set = j.node('var.set', { variable: yawVar });
    j.link(begin, 'then', setRot, 'exec').link(setRot, 'then', set, 'exec').link(get, 'result', brr, 'in').link(brr, 'yaw', set, 'value');
    pb.playerStart(0, 0);
    const s = new Simulation(pb.project);
    s.start();
    s.step();
    expect(s.player.vars[yawVar]).toBe(-90);
  });
});
