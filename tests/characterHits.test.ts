/** V7.97 (revue de la marche B) : les Hit d'un Character, ses composants hérités, un Character qui n'est pas le pion. */
import { describe, expect, it } from 'vitest';
import { compileClass } from '../src/core/compiler/validate';
import { type ClassBuilder, ProjectBuilder } from '../src/core/lessons/builder';
import { nativeComponentsOf } from '../src/core/model/nativeComponents';
import { setParentClass, setPlayerClass } from '../src/core/operations/projectOps';
import { Simulation } from '../src/core/runtime/simulation';

const prints = (s: Simulation) => s.log.filter((l) => l.message !== undefined).map((l) => l.message);
const run = (s: Simulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.step();
};

/** BP_Joueur (a Character) prints « hit <Other> <Location> <Normal> » on Event Hit, and On Landed's pins. */
function world(meshes: { x: number; z?: number; sx: number; sy: number; sz: number }[]) {
  const pb = new ProjectBuilder('t');
  const j = pb.blueprint('BP_Joueur', 'Character');
  const hit = j.node('event.hit');
  const p = j.node('debug.printString');
  j.link(hit, 'then', p, 'exec');
  const loc = j.node('conv.vectorToString');
  j.link(hit, 'location', loc, 'in');
  const nrm = j.node('conv.vectorToString');
  j.link(hit, 'normal', nrm, 'in');
  const cat = j.node('string.append');
  j.link(loc, 'result', cat, 'in0');
  j.link(nrm, 'result', cat, 'in1');
  j.link(cat, 'result', p, 'text');
  const landed = j.node('event.landed');
  const p2 = j.node('debug.printString');
  j.link(landed, 'then', p2, 'exec');
  const l1 = j.node('conv.vectorToString');
  const l2 = j.node('conv.vectorToString');
  j.link(landed, 'location', l1, 'in');
  j.link(landed, 'impactPoint', l2, 'in');
  const cat2 = j.node('string.append');
  j.link(l1, 'result', cat2, 'in0');
  j.link(l2, 'result', cat2, 'in1');
  j.link(cat2, 'result', p2, 'text');
  setPlayerClass(pb.project, j.cls.id);
  for (const [i, m] of meshes.entries()) {
    const b = pb.blueprint(`BP_Bloc${i}`);
    b.component('StaticMesh', 'Bloc', { sizeX: m.sx, sizeY: m.sy, sizeZ: m.sz, blocks: true });
    pb.place(b, m.x, 0);
    if (m.z !== undefined) pb.project.levels[0].actors.at(-1)!.z = m.z;
  }
  pb.playerStart(0, 0);
  const s = new Simulation(pb.project);
  s.start();
  s.step();
  return s;
}

describe('the Hits of a Character (V7.97)', () => {
  it('against a wall: Hit Location at the height of its capsule centre (90), not 0', () => {
    const s = world([{ x: 200, sx: 40, sy: 400, sz: 250 }]);
    s.move = { x: 1, y: 0 };
    run(s, 0.5);
    expect(prints(s).at(-1)).toMatch(/^X=180\.000 Y=0\.000 Z=90\.000X=-1\.000 Y=0\.000 Z=0\.000$/);
  });

  it('landing: Event Hit once with the floor (Normal Z 1); On Landed: Location the capsule centre, Impact Point the feet', () => {
    const s = world([]);
    s.pressKey('SpaceBar');
    const ch = s.player.character!;
    ch.pressedJump = true;
    run(s, 1.2);
    const out = prints(s);
    const hits = out.filter((t) => t?.endsWith('Z=1.000'));
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatch(/Z=0\.000X=0\.000 Y=0\.000 Z=1\.000$/);
    expect(out.find((t) => t?.startsWith('X=0.000 Y=0.000 Z=90.000X=0.000'))).toBe('X=0.000 Y=0.000 Z=90.000X=0.000 Y=0.000 Z=0.000');
  });

  it('the head under a ceiling: Event Hit with it, Normal Z -1', () => {
    const s = world([{ x: 0, z: 220, sx: 400, sy: 400, sz: 20 }]);
    s.player.character!.pressedJump = true;
    run(s, 0.5);
    expect(prints(s).some((t) => t?.endsWith('Z=220.000X=0.000 Y=0.000 Z=-1.000'))).toBe(true);
  });
});

describe('a Character that is not the player pawn (V7.97)', () => {
  function npc(build: (b: ClassBuilder) => void) {
    const pb = new ProjectBuilder('t');
    const j = pb.blueprint('BP_Joueur', 'Character');
    setPlayerClass(pb.project, j.cls.id);
    const n = pb.blueprint('BP_PNJ', 'Character');
    build(n);
    pb.place(n, 300, 0);
    pb.playerStart(0, 0);
    return { pb, n };
  }

  it('Jump on it says why, without saying it is not a Character', () => {
    const { pb } = npc((b) => b.link(b.node('event.beginPlay'), 'then', b.node('character.jump'), 'exec'));
    const s = new Simulation(pb.project);
    s.start();
    s.step();
    const err = s.log.find((l) => l.level === 'error')?.text ?? '';
    expect(err).toMatch(/BP_PNJ.*est un Character, mais dans l’appli seul le pion du joueur/);
    expect(err).not.toMatch(/n’est pas un Character/);
  });

  it('On Landed in it compiles with a warning; none once it is the pawn', () => {
    const { pb, n } = npc((b) => b.node('event.landed'));
    const msgs = compileClass(n.cls, pb.project).messages;
    expect(msgs.map((m) => m.code)).toContain('characterNotPawn');
    expect(msgs.filter((m) => m.severity === 'error')).toEqual([]);
    setPlayerClass(pb.project, n.cls.id);
    expect(compileClass(n.cls, pb.project).messages.map((m) => m.code)).not.toContain('characterNotPawn');
  });
});

describe('the components a Character inherits (V7.97)', () => {
  it('CapsuleComponent, Arrow, Mesh, CharacterMovement for a Character and its children; none for a Pawn', () => {
    const pb = new ProjectBuilder('t');
    const c = pb.blueprint('BP_Perso', 'Character');
    const child = pb.blueprint('BP_Enfant', 'Actor');
    expect(setParentClass(pb.project, child.cls.id, c.cls.id).ok).toBe(true);
    const pawn = pb.blueprint('BP_Pion', 'Pawn');
    expect(nativeComponentsOf(pb.project, c.cls).map((x) => x.name)).toEqual(['CapsuleComponent', 'Arrow', 'Mesh', 'CharacterMovement']);
    expect(nativeComponentsOf(pb.project, child.cls)).toHaveLength(4);
    expect(nativeComponentsOf(pb.project, pawn.cls)).toEqual([]);
  });
});
