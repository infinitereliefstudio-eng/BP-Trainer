/** 3D-6 (V8.0) : Input Actions en Axis1D et Axis2D, le joystick et le glisser à droite, Negate et Swizzle ; Scalar (V8.8). */
import { describe, expect, it } from 'vitest';
import { ProjectBuilder } from '../src/core/lessons/builder';
import { ensurePlayerInput } from '../src/core/lessons/ue5Input';
import type { InputValueType, KeyName } from '../src/core/model/project';
import { setInputValueType, setMapping } from '../src/core/operations/inputOps';
import { setPlayerClass } from '../src/core/operations/projectOps';
import { Simulation } from '../src/core/runtime/simulation';
import { parseProject, serializeProject } from '../src/core/serialization/serialize';

const prints = (s: Simulation) => s.log.filter((l) => l.message !== undefined).map((l) => l.message);

/** BP_Joueur prints the Action Value of IA_Test (Triggered) as text; IA_Test is mapped to `key`. */
function world(key: KeyName, type: InputValueType, mods?: Parameters<typeof setMapping>[3]['modifiers']) {
  const pb = new ProjectBuilder('t');
  const j = pb.blueprint('BP_Joueur', 'Pawn');
  setPlayerClass(pb.project, j.cls.id);
  const ids = ensurePlayerInput(pb.project, [key], { [key]: 'IA_Test' });
  const action = ids.get(key)!;
  setInputValueType(pb.project, action, type);
  if (mods) {
    const ctx = pb.project.mappingContexts[0];
    setMapping(pb.project, ctx.id, ctx.mappings.findIndex((m) => m.action === action), { modifiers: mods });
  }
  const ev = j.node('input.action', { action });
  const p = j.node('debug.printString');
  j.link(ev, 'triggered', p, 'exec');
  if (type === 'Axis2D') {
    const c = j.node('conv.vectorToString');
    const mk = j.node('math.makeVector');
    const br = j.node('math.breakVector2D');
    j.link(ev, 'value', br, 'in').link(br, 'x', mk, 'x').link(br, 'y', mk, 'y').link(mk, 'result', c, 'in').link(c, 'result', p, 'text');
  } else {
    const c = j.node(type === 'Axis1D' ? 'conv.floatToString' : 'conv.boolToString');
    j.link(ev, 'value', c, 'in').link(c, 'result', p, 'text');
  }
  pb.playerStart(0, 0);
  const s = new Simulation(pb.project);
  s.start();
  s.step();
  return { s, pb };
}

describe('Axis2D actions (3D-6)', () => {
  it('the joystick is Gamepad Left Thumbstick: pushed up gives Y = 1 (forward), every frame while pushed', () => {
    const { s } = world('Gamepad_Left2D', 'Axis2D');
    s.move = { x: 0.5, y: -1 };
    s.step();
    s.step();
    expect(prints(s)).toEqual(['X=0.500 Y=1.000 Z=0.000', 'X=0.500 Y=1.000 Z=0.000']);
    s.move = { x: 0, y: 0 };
    s.step();
    expect(prints(s)).toHaveLength(2);
  });

  it('a finger dragged on the right is Mouse XY: 100 px to the right gives X = 7 (× 0,07), for one frame', () => {
    const { s } = world('Mouse2D', 'Axis2D');
    s.addLook(100, -50);
    s.step();
    s.step();
    expect(prints(s)).toEqual(['X=7.000 Y=3.500 Z=0.000']);
  });

  it('a key on an Axis2D action gives X = 1; Swizzle makes it Y, Negate flips it (W in the template)', () => {
    const { s } = world('E', 'Axis2D', [{ kind: 'Swizzle' }, { kind: 'Negate', x: false, y: true }]);
    s.pressKey('E');
    s.step();
    expect(prints(s)).toEqual(['X=0.000 Y=-1.000 Z=0.000']);
  });

  it('Axis1D gives the X; a Bool action on the joystick is true while it is pushed', () => {
    const a = world('Gamepad_Left2D', 'Axis1D').s;
    a.move = { x: -0.25, y: 0 };
    a.step();
    expect(prints(a)).toEqual(['-0.25']);
    const b = world('Gamepad_Left2D', 'Bool').s;
    b.move = { x: 0, y: 1 };
    b.step();
    expect(prints(b)).toEqual(['true']);
  });

  it('format 21 keeps the Value Type and the modifiers', () => {
    const { pb } = world('E', 'Axis2D', [{ kind: 'Negate', x: true, y: false }]);
    const back = parseProject(serializeProject(pb.project));
    expect(back.inputActions[0].valueType).toBe('Axis2D');
    expect(back.mappingContexts[0].mappings[0].modifiers).toEqual([{ kind: 'Negate', x: true, y: false }]);
  });

  it('Scalar (V8.8) multiplies each axis by its number, as UE: × 2 on X makes the drag turn twice as fast; kept by the format', () => {
    const { s, pb } = world('Mouse2D', 'Axis2D', [{ kind: 'Negate', x: false, y: true }, { kind: 'Scalar', x: 2, y: 0.5 }]);
    s.addLook(100, -50);
    s.step();
    expect(prints(s)).toEqual(['X=14.000 Y=-1.750 Z=0.000']);
    const back = parseProject(serializeProject(pb.project));
    expect(back.mappingContexts[0].mappings[0].modifiers).toEqual([{ kind: 'Negate', x: false, y: true }, { kind: 'Scalar', x: 2, y: 0.5 }]);
  });
});
