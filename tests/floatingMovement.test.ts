/** V8.5 : le Floating Pawn Movement (un Pawn qui vole), Set Control Rotation, la Camera au bout du Spring Arm dans l'éditeur. */
import { describe, expect, it } from 'vitest';
import { type ClassBuilder, ProjectBuilder } from '../src/core/lessons/builder';
import { ensurePlayerInput } from '../src/core/lessons/ue5Input';
import { isSceneComponent } from '../src/core/model/project';
import { socketOffset } from '../src/core/model/springArm';
import { addComponent } from '../src/core/operations/classOps';
import { setInputValueType } from '../src/core/operations/inputOps';
import { setPlayerClass } from '../src/core/operations/projectOps';
import { applyInput } from '../src/core/runtime/floatingMovement';
import { editorTransform } from '../src/core/runtime/pawnCamera';
import { Simulation } from '../src/core/runtime/simulation';
import type { FloatingState } from '../src/core/runtime/world';
import { parseProject, serializeProject } from '../src/core/serialization/serialize';
import { T } from '../src/core/types/pins';

const run = (s: Simulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.step();
};

/** A drone: a Pawn, its Floating Pawn Movement, IA_Move (the joystick) → Add Movement Input along X (Y) and Y (X). */
function drone(setup?: (b: ClassBuilder, pb: ProjectBuilder) => void, withFloating = true) {
  const pb = new ProjectBuilder('t');
  const d = pb.blueprint('BP_Drone', 'Pawn');
  setPlayerClass(pb.project, d.cls.id);
  if (withFloating) d.component('FloatingPawnMovement', 'FloatingPawnMovement');
  const ids = ensurePlayerInput(pb.project, ['Gamepad_Left2D']);
  const move = ids.get('Gamepad_Left2D')!;
  setInputValueType(pb.project, move, 'Axis2D');
  const ev = d.node('input.action', { action: move });
  const br = d.node('math.breakVector2D');
  const addF = d.node('pawn.addMovementInput', {}, { direction: { x: 1, y: 0, z: 0 } });
  const addR = d.node('pawn.addMovementInput', {}, { direction: { x: 0, y: 1, z: 0 } });
  d.link(ev, 'value', br, 'in').link(ev, 'triggered', addF, 'exec').link(br, 'y', addF, 'scale').link(addF, 'then', addR, 'exec').link(br, 'x', addR, 'scale');
  setup?.(d, pb);
  pb.playerStart(0, 0);
  const s = new Simulation(pb.project);
  s.start();
  s.step();
  return { s, pb, d };
}

/** Event Tick → Add Movement Input (0, 0, `up`): the drone climbs (or comes down). */
const climb = (up: number) => (d: ClassBuilder) => {
  const tick = d.node('event.tick', {}, {}, [64, 600]);
  const add = d.node('pawn.addMovementInput', {}, { direction: { x: 0, y: 0, z: up } }, [400, 600]);
  d.link(tick, 'then', add, 'exec');
};

const speed = (f: FloatingState) => Math.hypot(f.vx, f.vy, f.vz);

describe('Floating Pawn Movement (V8.5)', () => {
  it('a new one has UE’s values and no place in the actor (no parent, not a scene component)', () => {
    const pb = new ProjectBuilder('t');
    const d = pb.blueprint('BP_Drone', 'Pawn');
    const c = addComponent(d.cls, 'FloatingPawnMovement');
    expect(c.parent).toBeUndefined();
    expect(isSceneComponent(c)).toBe(false);
    expect(c.props).toMatchObject({ maxSpeed: 1200, acceleration: 4000, deceleration: 8000, turningBoost: 8 });
  });

  it('the pawn speeds up at Acceleration up to Max Speed when the joystick is pushed, then slows down at Deceleration', () => {
    const { s } = drone();
    expect(s.movesByGraph).toBe(true);
    s.move = { x: 0, y: -1 };
    run(s, 0.1);
    // 4000 cm/s² × 0,1 s = 400 cm/s (one frame of input later, as UE: the input of a frame is used up by the next move).
    expect(speed(s.player.floating!)).toBeGreaterThan(330);
    expect(speed(s.player.floating!)).toBeLessThan(420);
    run(s, 0.5);
    expect(speed(s.player.floating!)).toBeCloseTo(1200, 0);
    expect(s.player.y).toBeCloseTo(0, 3);
    const x = s.player.x;
    s.move = { x: 0, y: 0 };
    run(s, 0.2);
    // 8000 cm/s²: stopped in 0,15 s, about 90 cm further.
    expect(speed(s.player.floating!)).toBe(0);
    expect(s.player.x - x).toBeGreaterThan(60);
    expect(s.player.x - x).toBeLessThan(140);
  });

  it('an input half as long: at most half Max Speed (as UE, Turning Boost holds it a little under: ≈ 500 here)', () => {
    const f: FloatingState = { maxSpeed: 1200, acceleration: 4000, deceleration: 8000, turningBoost: 8, vx: 0, vy: 0, vz: 0 };
    for (let i = 0; i < 120; i++) applyInput(f, { x: 0.5, y: 0, z: 0 }, 1 / 60);
    // Each frame: v × (1 - 0,5 × 8/60) + 0,5 × 4000/60, which settles at 500 cm/s, under the 600 of Max Speed × 0,5.
    expect(speed(f)).toBeCloseTo(500, 0);
  });

  it('Turning Boost turns the velocity quickly, never speeding it up past Max Speed', () => {
    const f: FloatingState = { maxSpeed: 1200, acceleration: 4000, deceleration: 8000, turningBoost: 8, vx: 1200, vy: 0, vz: 0 };
    applyInput(f, { x: 0, y: 1, z: 0 }, 1 / 60);
    // (0, 1200) - (1200, 0), × 8/60: (1040, 160), then + 4000/60 along Y: (1040, 227).
    expect(f.vx).toBeCloseTo(1040, 3);
    expect(f.vy).toBeCloseTo(160 + 4000 / 60, 3);
    for (let i = 0; i < 30; i++) applyInput(f, { x: 0, y: 1, z: 0 }, 1 / 60);
    expect(f.vx).toBeLessThan(5);
    expect(speed(f)).toBeCloseTo(1200, 3);
  });

  it('Add Movement Input with Z: it climbs, without gravity; down, the Floor stops it', () => {
    const up = drone(climb(1));
    run(up.s, 1);
    expect(up.s.player.z).toBeGreaterThan(500);
    const down = drone(climb(-1));
    run(down.s, 1);
    expect(down.s.player.z).toBe(0);
  });

  it('without Floor, it goes down to the Kill Z and is pushed back up, not destroyed (UE’s LimitWorldBounds)', () => {
    const { s } = drone((d, pb) => {
      climb(-1)(d);
      pb.project.levels[0].noFloor = true;
      pb.project.levels[0].killZ = -500;
    });
    run(s, 3);
    expect(s.player.destroyed).toBe(false);
    expect(s.player.z).toBeGreaterThan(-520);
    expect(s.player.z).toBeLessThan(-480);
  });

  it('a wall stops it, and its Velocity is what it really moved', () => {
    const { s } = drone((_d, pb) => {
      const wall = pb.blueprint('BP_Mur');
      wall.component('StaticMesh', 'Mur', { sizeX: 40, sizeY: 600, sizeZ: 300, blocks: true });
      pb.place(wall, 300, 0);
    });
    s.move = { x: 0, y: -1 };
    run(s, 1.5);
    expect(s.player.x).toBeLessThan(300 - 20 - 30);
    expect(Math.abs(s.player.floating!.vx)).toBeLessThan(1);
  });

  it('Get Velocity gives its velocity', () => {
    let v = '';
    const { s } = drone((d) => {
      v = d.variable('V', T.vector);
      const tick = d.node('event.tick', {}, {}, [64, 900]);
      const get = d.node('actor.getVelocity', {}, {}, [64, 1100]);
      const set = d.node('var.set', { variable: v }, {}, [400, 900]);
      d.link(tick, 'then', set, 'exec').link(get, 'result', set, 'value');
    });
    s.move = { x: 0, y: -1 };
    run(s, 1);
    const got = s.player.vars[v] as { x: number; y: number; z: number };
    expect(got.x).toBeCloseTo(1200, 0);
  });

  it('a Pawn without one stays where it is; a Character never gets one', () => {
    const { s } = drone(undefined, false);
    expect(s.player.floating).toBeUndefined();
    s.move = { x: 0, y: -1 };
    run(s, 0.5);
    expect(s.player.x).toBe(0);
  });

  it('without Add Movement Input in its graph, the app still moves it (Floating Pawn Movement or not)', () => {
    const pb = new ProjectBuilder('t');
    const d = pb.blueprint('BP_Drone', 'Pawn');
    setPlayerClass(pb.project, d.cls.id);
    d.component('FloatingPawnMovement', 'FloatingPawnMovement');
    pb.playerStart(0, 0);
    const s = new Simulation(pb.project);
    s.start();
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(s.player.x).toBeGreaterThan(250);
  });

  it('its settings change it: Max Speed 300', () => {
    const { s } = drone((d) => {
      const c = d.cls.components.find((k) => k.kind === 'FloatingPawnMovement')!;
      c.props.maxSpeed = 300;
    });
    s.move = { x: 0, y: -1 };
    run(s, 1);
    expect(speed(s.player.floating!)).toBeCloseTo(300, 0);
  });

  it('a child Blueprint inherits it', () => {
    const pb = new ProjectBuilder('t');
    const base = pb.blueprint('BP_Drone', 'Pawn');
    base.component('FloatingPawnMovement', 'FloatingPawnMovement');
    const child = pb.blueprint('BP_DroneRapide', 'Pawn');
    child.cls.parentClassId = base.cls.id;
    const add = base.node('pawn.addMovementInput', {}, { direction: { x: 1, y: 0, z: 0 } });
    const tick = base.node('event.tick');
    base.link(tick, 'then', add, 'exec');
    setPlayerClass(pb.project, child.cls.id);
    pb.playerStart(0, 0);
    const s = new Simulation(pb.project);
    s.start();
    run(s, 1);
    expect(s.player.x).toBeGreaterThan(500);
  });

  it('format 23 keeps it and its settings', () => {
    const { pb, d } = drone((b) => {
      b.cls.components.find((k) => k.kind === 'FloatingPawnMovement')!.props.maxSpeed = 450;
    });
    const back = parseProject(serializeProject(pb.project)).classes.find((c) => c.id === d.cls.id)!;
    const c = back.components.find((k) => k.kind === 'FloatingPawnMovement')!;
    expect(c.props.maxSpeed).toBe(450);
    expect(c.parent).toBeUndefined();
  });
});

describe('Set Control Rotation (V8.5)', () => {
  it('replaces the Control Rotation; a pawn with Use Controller Rotation Yaw turns with it', () => {
    const { s } = drone((d) => {
      const begin = d.node('event.beginPlay', {}, {}, [64, 900]);
      const pc = d.node('player.getController', {}, {}, [64, 1100]);
      const set = d.node('controller.setControlRotation', {}, { rot: { x: 0, y: -20, z: 90 } }, [400, 900]);
      d.link(begin, 'then', set, 'exec').link(pc, 'result', set, 'target');
    });
    run(s, 0.1);
    expect(s.controlRotation.yaw).toBe(90);
    // The camera manager brings it back between 0 and 360 at the next frame (V8.7): 20° down is Pitch 340, as in UE.
    expect(s.controlRotation.pitch).toBeCloseTo(340, 6);
    expect(s.player.yaw).toBe(90);
  });
});

describe('the Camera at the Spring Arm’s end in the editor (V8.5)', () => {
  it('a Camera on a 300 cm arm is drawn 300 cm behind the arm’s pivot, along the arm’s Yaw; other components where they are', () => {
    const pb = new ProjectBuilder('t');
    const c = pb.blueprint('BP_Perso', 'Character');
    const arm = c.component('SpringArm', 'CameraBoom', { yaw: 90 });
    const cam = c.component('Camera', 'FollowCamera');
    c.cls.components.find((k) => k.id === cam)!.parent = arm;
    const comps = c.cls.components;
    const o = socketOffset(comps, comps.find((k) => k.id === cam)!, () => 90);
    expect(o.x).toBeCloseTo(0, 6);
    expect(o.y).toBeCloseTo(-300, 6);
    expect(socketOffset(comps, comps.find((k) => k.id === arm)!, () => 0)).toEqual({ x: 0, y: 0 });
    // At run time, editorTransform does the same from the actor.
    pb.place(c, 1000, 0);
    const s = new Simulation(pb.project);
    s.start();
    const a = s.actors.find((k) => k.className === 'BP_Perso')!;
    const rc = a.components.find((k) => k.name === 'FollowCamera')!;
    const t = editorTransform(a, rc);
    expect(t.x).toBeCloseTo(1000, 3);
    expect(t.y).toBeCloseTo(-300, 3);
  });
});
