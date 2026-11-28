/** Les collisions, les overlaps et les Line Trace en 3D, et le sol du niveau (3D-4, V7.94). */
import { describe, expect, it } from 'vitest';
import { type ClassBuilder, ProjectBuilder } from '../src/core/lessons/builder';
import { RULES_VERSION } from '../src/core/model/rules';
import { overlaps, raycast3 } from '../src/core/runtime/physics';
import { Simulation } from '../src/core/runtime/simulation';
import { CHANNEL_VISIBILITY } from '../src/core/runtime/trace';

/** A Blueprint placed at (x, 0, z), the player starting at the origin. */
function world(setup: (b: ClassBuilder) => void, at: { x: number; z?: number }) {
  const pb = new ProjectBuilder('t');
  const b = pb.blueprint('BP_Test');
  setup(b);
  pb.place(b, at.x, 0);
  if (at.z !== undefined) pb.project.levels[0].actors[0].z = at.z;
  pb.playerStart(0, 0);
  const s = new Simulation(pb.project);
  s.start();
  s.step();
  return s;
}

const prints = (s: Simulation) => s.log.filter((l) => l.message !== undefined).map((l) => l.message);

/** BP_Test prints « dedans » on Actor Begin Overlap; its zone is 200 × 200 × 200. */
const zone = (b: ClassBuilder) => {
  b.component('BoxCollision', 'Zone', { sizeX: 200, sizeY: 200 });
  const ev = b.node('event.actorBeginOverlap');
  const print = b.node('debug.printString', {}, { text: 'dedans' });
  b.link(ev, 'then', print, 'exec');
};

describe('overlaps at their heights', () => {
  it('a zone on the floor overlaps the player standing in it; raised above his head, it does not', () => {
    expect(prints(world(zone, { x: 0 }))).toEqual(['dedans']);
    expect(prints(world(zone, { x: 0, z: 300 }))).toEqual([]);
    // Raised by 150: its bottom (50) is under the top of the capsule (180).
    expect(prints(world(zone, { x: 0, z: 150 }))).toEqual(['dedans']);
  });

  it('touching is not overlapping: a box standing on a mesh', () => {
    const mesh = { kind: 'obb' as const, cx: 0, cy: 0, hx: 50, hy: 50, angle: 0, z0: 0, z1: 100 };
    expect(overlaps(mesh, { ...mesh, z0: 100, z1: 200 })).toBe(false);
    expect(overlaps(mesh, { ...mesh, z0: 99, z1: 200 })).toBe(true);
    // A shape without heights (a probe of the top view) meets every height.
    expect(overlaps(mesh, { kind: 'circle', cx: 0, cy: 0, r: 10 })).toBe(true);
  });
});

describe('the player walks under what is high enough', () => {
  const beam = (b: ClassBuilder) => b.component('StaticMesh', 'Poutre', { sizeX: 40, sizeY: 400 });
  it('a wall stops him; the same mesh raised above his head lets him pass', () => {
    for (const [z, passes] of [
      [undefined, false],
      [200, true],
    ] as const) {
      const s = world(beam, { x: 200, z });
      s.move = { x: 1, y: 0 };
      for (let i = 0; i < 60; i++) s.step();
      expect(s.player.x > 260).toBe(passes);
    }
  });
});

describe('Line Trace in 3D', () => {
  const low = (b: ClassBuilder) => b.component('StaticMesh', 'Muret', { sizeX: 40, sizeY: 200, sizeZ: 50 });

  it('passes over a wall lower than itself, and hits it lower down', () => {
    const s = world(low, { x: 100 });
    expect(s.lineTrace({ x: 0, y: 0, z: 80 }, { x: 300, y: 0, z: 80 }, CHANNEL_VISIBILITY, new Set(['player']))).toBeUndefined();
    const h = s.lineTrace({ x: 0, y: 0, z: 20 }, { x: 300, y: 0, z: 20 }, CHANNEL_VISIBILITY, new Set(['player']))!;
    expect([h.actor.label, Math.round(h.x), h.z, h.nx, h.nz]).toEqual(['BP_Test', 80, 20, -1, 0]);
  });

  it('a ray going down meets the top of a mesh, its normal pointing up', () => {
    const s = world(low, { x: 100 });
    const h = s.lineTrace({ x: 100, y: 0, z: 500 }, { x: 100, y: 0, z: -100 }, CHANNEL_VISIBILITY, new Set())!;
    expect([h.actor.label, h.z, h.nz, h.distance]).toEqual(['BP_Test', 50, 1, 450]);
  });

  it('the floor stops a ray that goes below Z = 0 (Hit Actor: Floor), not one that runs on it', () => {
    const s = world(low, { x: 1000 });
    const h = s.lineTrace({ x: 0, y: 300, z: 200 }, { x: 0, y: 300, z: -200 }, CHANNEL_VISIBILITY, new Set())!;
    expect([h.actor.label, h.actor.className, h.z, h.nz, h.distance]).toEqual(['Floor', 'StaticMeshActor', 0, 1, 200]);
    expect(s.objectById(h.actor.id)).toBe(s.floor);
    expect(s.lineTrace({ x: 0, y: 300, z: 0 }, { x: 500, y: 300, z: 0 }, CHANNEL_VISIBILITY, new Set())).toBeUndefined();
    // Actors to Ignore can leave the floor out, as any actor.
    expect(s.lineTrace({ x: 0, y: 300, z: 200 }, { x: 0, y: 300, z: -200 }, CHANNEL_VISIBILITY, new Set(['floor']))).toBeUndefined();
  });

  it('a ray along a face counts as inside it: a trace at Z = 0 hits a mesh standing on the floor', () => {
    const box = { kind: 'obb' as const, cx: 100, cy: 0, hx: 20, hy: 50, angle: 0, z0: 0, z1: 100 };
    expect(raycast3(box, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 500)?.t).toBe(80);
    expect(raycast3(box, { x: 0, y: 0, z: 100.5 }, { x: 1, y: 0, z: 0 }, 500)).toBeUndefined();
  });

  it('is a change of the simulation rules', () => {
    expect(RULES_VERSION).toBeGreaterThanOrEqual(9);
  });
});
