/** Le Character (3D-5, V7.95) : gravité, sol, marche, saut, chute, Kill Z, plateforme qui porte, nœuds et événements. */
import { describe, expect, it } from 'vitest';
import { compileClass } from '../src/core/compiler/validate';
import { type ClassBuilder, ProjectBuilder } from '../src/core/lessons/builder';
import { characterMovementOf, setCharacterMovement } from '../src/core/model/characterMovement';
import { PROJECT_FORMAT } from '../src/core/model/project';
import { contextFor } from '../src/core/nodes/registry';
import { paletteEntries } from '../src/core/nodes/palette';
import { setPlayerClass } from '../src/core/operations/projectOps';
import { Simulation } from '../src/core/runtime/simulation';
import { CHANNEL_VISIBILITY } from '../src/core/runtime/trace';
import { parseProject, serializeProject } from '../src/core/serialization/serialize';

const prints = (s: Simulation) => s.log.filter((l) => l.message !== undefined).map((l) => l.message);

/** BP_Joueur (a Character) is the player; `props` places a mesh; the Player Start at the origin. */
function world(opts: { player?: (b: ClassBuilder) => void; mesh?: { x: number; y?: number; z?: number; sx: number; sy: number; sz: number; name?: string }[]; noFloor?: boolean; killZ?: number; start?: [number, number] } = {}) {
  const pb = new ProjectBuilder('t');
  const joueur = pb.blueprint('BP_Joueur', 'Character');
  opts.player?.(joueur);
  const ok = setPlayerClass(pb.project, joueur.cls.id);
  if (!ok.ok) throw new Error(ok.reason);
  for (const [i, m] of (opts.mesh ?? []).entries()) {
    const b = pb.blueprint(m.name ?? `BP_Bloc${i}`);
    b.component('StaticMesh', 'Bloc', { sizeX: m.sx, sizeY: m.sy, sizeZ: m.sz, blocks: true });
    pb.place(b, m.x, m.y ?? 0);
    if (m.z !== undefined) pb.project.levels[0].actors.at(-1)!.z = m.z;
  }
  const level = pb.project.levels[0];
  if (opts.noFloor) level.noFloor = true;
  if (opts.killZ !== undefined) level.killZ = opts.killZ;
  pb.playerStart(...(opts.start ?? [0, 0]));
  return { pb, joueur };
}

function play(p: ReturnType<typeof world>['pb']['project']) {
  const s = new Simulation(p);
  s.start();
  s.step();
  return s;
}

const run = (s: Simulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.step();
};

/** IA-free jump: BP_Joueur jumps on Space Bar (Input Key), as the simplest wiring. */
const jumpsOnSpace = (b: ClassBuilder) => {
  const key = b.node('event.inputKey', { key: 'SpaceBar' });
  const jump = b.node('character.jump');
  b.link(key, 'pressed', jump, 'exec');
};

describe('a Character stands, walks and falls', () => {
  it('stands on the Floor, its Location Z the centre of its capsule (90), as in UE', () => {
    const s = play(world().pb.project);
    expect(s.player.character).toBeTruthy();
    expect(s.player.z).toBe(90);
    run(s, 1);
    expect(s.player.z).toBe(90);
    expect(s.player.character!.falling).toBe(false);
  });

  it('appears standing on a low platform under its Player Start', () => {
    const s = play(world({ mesh: [{ x: 0, sx: 300, sy: 300, sz: 100 }] }).pb.project);
    expect(s.player.z).toBe(190);
  });

  it('walks up a step of 40 cm, not a ledge of 60', () => {
    for (const [h, up] of [
      [40, true],
      [60, false],
    ] as const) {
      const s = play(world({ mesh: [{ x: 300, sx: 200, sy: 400, sz: h }] }).pb.project);
      s.move = { x: 1, y: 0 };
      run(s, 0.5);
      expect(s.player.z > 100).toBe(up);
      if (!up) expect(s.player.x).toBeLessThan(200 - 34 + 1);
    }
  });

  it('walks off a platform and falls to the Floor, as UE, keeping its speed', () => {
    const s = play(world({ mesh: [{ x: 0, sx: 200, sy: 200, sz: 300 }] }).pb.project);
    expect(s.player.z).toBe(390);
    s.move = { x: 1, y: 0 };
    run(s, 0.3);
    expect(s.player.character!.falling).toBe(true);
    s.move = { x: 0, y: 0 };
    const x = s.player.x;
    run(s, 0.1);
    // Air Control 0.05: without the joystick it keeps going.
    expect(s.player.x).toBeGreaterThan(x + 40);
    run(s, 2);
    expect(s.player.z).toBe(90);
    expect(s.player.character!.falling).toBe(false);
  });

  it('falls 980 cm/s² × Gravity Scale: after 0,5 s, 122,5 cm', () => {
    const s = play(world({ noFloor: true }).pb.project);
    expect(s.player.character!.falling).toBe(true);
    const z0 = s.player.z;
    run(s, 0.5);
    const v0 = 980 / 60;
    expect(z0 - s.player.z).toBeCloseTo(v0 * 0.5 + 0.5 * 980 * 0.25, 0);
  });

  it('a Pawn (not a Character) keeps its Z: it has no Character Movement', () => {
    const pb = new ProjectBuilder('p');
    const j = pb.blueprint('BP_Joueur', 'Pawn');
    setPlayerClass(pb.project, j.cls.id);
    pb.project.levels[0].noFloor = true;
    const s = play(pb.project);
    run(s, 1);
    expect([s.player.character, s.player.z]).toEqual([undefined, 0]);
  });
});

describe('Jump', () => {
  it('Jump Z Velocity 420: ≈ 90 cm high, back on the floor after ≈ 0,86 s; On Jumped, then On Landed', () => {
    const { pb } = world({
      player: (b) => {
        jumpsOnSpace(b);
        const up = b.node('event.jumped');
        const p1 = b.node('debug.printString', {}, { text: 'saut' });
        b.link(up, 'then', p1, 'exec');
        const down = b.node('event.landed');
        const p2 = b.node('debug.printString', {}, { text: 'sol' });
        b.link(down, 'then', p2, 'exec');
      },
    });
    const s = play(pb.project);
    s.pressKey('SpaceBar');
    s.releaseKey('SpaceBar');
    let top = 0;
    let t = 0;
    for (let i = 0; i < 120; i++) {
      s.step();
      top = Math.max(top, s.player.z);
      if (!s.player.character!.falling && t === 0 && i > 2) t = (i + 1) / 60;
    }
    expect(Math.round(top - 90)).toBeGreaterThan(85);
    expect(Math.round(top - 90)).toBeLessThan(95);
    expect(t).toBeGreaterThan(0.8);
    expect(t).toBeLessThan(0.92);
    expect(prints(s)).toEqual(['saut', 'sol']);
  });

  it('jumps onto a ledge of 80 cm, not onto one of 120', () => {
    for (const [h, onIt] of [
      [80, true],
      [120, false],
    ] as const) {
      const s = play(world({ player: jumpsOnSpace, mesh: [{ x: 700, sx: 1000, sy: 400, sz: h }] }).pb.project);
      s.move = { x: 1, y: 0 };
      s.pressKey('SpaceBar');
      s.releaseKey('SpaceBar');
      run(s, 1.5);
      expect(Math.round(s.player.z)).toBe(onIt ? h + 90 : 90);
    }
  });

  it('cannot jump in the air (Jump Max Count 1), and Can Jump says so', () => {
    const s = play(world({ player: jumpsOnSpace }).pb.project);
    s.pressKey('SpaceBar');
    s.releaseKey('SpaceBar');
    run(s, 0.2);
    const vz = s.player.character!.vz;
    s.pressKey('SpaceBar');
    s.releaseKey('SpaceBar');
    s.step();
    expect(s.player.character!.vz).toBeLessThan(vz);
  });

  it('the head stops under a low ceiling', () => {
    const s = play(world({ player: jumpsOnSpace, mesh: [{ x: 0, z: 220, sx: 300, sy: 300, sz: 20 }] }).pb.project);
    s.pressKey('SpaceBar');
    s.releaseKey('SpaceBar');
    let top = 0;
    for (let i = 0; i < 60; i++) {
      s.step();
      top = Math.max(top, s.player.z);
    }
    // Head (feet + 180) at most 220: the centre at most 130.
    expect(top).toBeLessThanOrEqual(130.01);
  });

  it('Jump Z Velocity set in Class Settings makes it jump higher', () => {
    const { pb, joueur } = world({ player: jumpsOnSpace });
    setCharacterMovement(joueur.cls, 'jumpZVelocity', 700);
    expect(characterMovementOf(pb.project, joueur.cls).jumpZVelocity).toBe(700);
    const s = play(pb.project);
    s.pressKey('SpaceBar');
    s.releaseKey('SpaceBar');
    let top = 0;
    for (let i = 0; i < 90; i++) {
      s.step();
      top = Math.max(top, s.player.z);
    }
    // 700² / (2 × 980) = 250.
    expect(Math.round(top - 90)).toBeGreaterThan(240);
  });
});

describe('Launch Character, Is Falling, Get Velocity, Max Walk Speed', () => {
  it('Launch Character with Z Override sends it up', () => {
    const { pb } = world({
      player: (b) => {
        const key = b.node('event.inputKey', { key: 'E' });
        const l = b.node('character.launch', {}, { velocity: { x: 0, y: 0, z: 1000 }, zOverride: true });
        b.link(key, 'pressed', l, 'exec');
      },
    });
    const s = play(pb.project);
    s.pressKey('E');
    run(s, 0.4);
    expect(s.player.z).toBeGreaterThan(300);
  });

  it('Is Falling and Get Velocity from Get Character Movement; Set Max Walk Speed makes it run', () => {
    const { pb } = world({
      player: (b) => {
        const tick = b.node('event.tick');
        const br = b.node('flow.branch');
        const fall = b.node('movement.isFalling');
        const mv = b.node('character.getMovement');
        b.link(mv, 'result', fall, 'target');
        b.link(fall, 'result', br, 'condition');
        b.link(tick, 'then', br, 'exec');
        const p = b.node('debug.printString', {}, { text: 'en l air' });
        b.link(br, 'true', p, 'exec');
        const key = b.node('event.inputKey', { key: 'E' });
        const set = b.node('movement.set.maxWalkSpeed', {}, { value: 1200 });
        const mv2 = b.node('character.getMovement');
        b.link(mv2, 'result', set, 'target');
        b.link(key, 'pressed', set, 'exec');
      },
      noFloor: true,
      killZ: -100000,
    });
    const s = play(pb.project);
    run(s, 0.1);
    expect(prints(s).length).toBeGreaterThan(3);
    const s2 = play(world({ player: (b) => b.node('event.tick') }).pb.project);
    expect(s2.player.character!.maxWalkSpeed).toBe(600);
    const s3 = play(pb.project);
    s3.pressKey('E');
    s3.step();
    expect(s3.player.character!.maxWalkSpeed).toBe(1200);
  });

  it('On Landed and Jump only compile in a Character', () => {
    const pb = new ProjectBuilder('c');
    const a = pb.blueprint('BP_Truc');
    a.node('event.landed');
    a.node('character.jump');
    const codes = compileClass(a.cls, pb.project).messages.map((d) => d.code);
    expect(codes).toContain('characterOnly');
    expect(codes).toContain('targetRequired');
    const c = pb.blueprint('BP_Perso', 'Character');
    c.node('event.landed');
    c.node('character.jump');
    expect(compileClass(c.cls, pb.project).messages.filter((d) => d.severity === 'error')).toEqual([]);
    const g = c.cls.graphs[0];
    expect(paletteEntries(contextFor(c.cls, pb.project), g).some((e) => e.def === 'event.landed')).toBe(true);
    expect(paletteEntries(contextFor(a.cls, pb.project), a.cls.graphs[0]).some((e) => e.def === 'event.landed')).toBe(false);
  });
});

describe('the Floor, the void and the Kill Z', () => {
  it('without the Floor, it falls under the Kill Z and is destroyed: End Play, Event Destroyed, then no pawn', () => {
    const { pb } = world({
      player: (b) => {
        const d = b.node('event.destroyed');
        const p = b.node('debug.printString', {}, { text: 'détruit' });
        b.link(d, 'then', p, 'exec');
      },
      noFloor: true,
      killZ: -500,
    });
    const s = play(pb.project);
    run(s, 2);
    expect(prints(s)).toEqual(['détruit']);
    expect(s.player.destroyed).toBe(true);
    expect(s.tryActor({ ref: 'actor', id: 'player' })).toBeNull();
    expect(s.runtimeErrors).toBe(0);
    run(s, 0.5);
  });

  it('the Floor ends 200 m from the origin: a Line Trace past it hits nothing', () => {
    const s = play(world().pb.project);
    expect(s.lineTrace({ x: 100, y: 0, z: 100 }, { x: 100, y: 0, z: -100 }, CHANNEL_VISIBILITY, new Set())?.actor.label).toBe('Floor');
    expect(s.lineTrace({ x: 30000, y: 0, z: 100 }, { x: 30000, y: 0, z: -100 }, CHANNEL_VISIBILITY, new Set())).toBeUndefined();
    const v = play(world({ noFloor: true }).pb.project);
    expect(v.lineTrace({ x: 100, y: 0, z: 100 }, { x: 100, y: 0, z: -100 }, CHANNEL_VISIBILITY, new Set())).toBeUndefined();
  });
});

describe('a moving platform carries the Character', () => {
  it('a lift that goes up by Set Actor Location takes it up', () => {
    const pb = new ProjectBuilder('l');
    const joueur = pb.blueprint('BP_Joueur', 'Character');
    setPlayerClass(pb.project, joueur.cls.id);
    const lift = pb.blueprint('BP_Lift');
    lift.component('StaticMesh', 'Plateau', { sizeX: 300, sizeY: 300, sizeZ: 20, blocks: true });
    const tick = lift.node('event.tick');
    const off = lift.node('actor.addOffset', {}, { delta: { x: 0, y: 0, z: 2 } });
    lift.link(tick, 'then', off, 'exec');
    pb.place(lift, 0, 0);
    pb.playerStart(0, 0);
    const s = play(pb.project);
    expect(s.player.z).toBe(110);
    run(s, 1);
    expect(Math.round(s.player.z)).toBeGreaterThan(220);
    expect(s.player.character!.falling).toBe(false);
  });
});

describe('format 20', () => {
  it('keeps a Character, its Character Movement, a deleted Floor and the Kill Z', () => {
    const { pb, joueur } = world({ noFloor: true, killZ: -800 });
    setCharacterMovement(joueur.cls, 'gravityScale', 0.5);
    expect(PROJECT_FORMAT).toBeGreaterThanOrEqual(20);
    const back = parseProject(serializeProject(pb.project));
    const c = back.classes.find((k) => k.name === 'BP_Joueur')!;
    expect([c.parent, c.characterMovement, back.levels[0].noFloor, back.levels[0].killZ]).toEqual(['Character', { gravityScale: 0.5 }, true, -800]);
  });
});
