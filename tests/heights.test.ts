/** La hauteur dans le modèle (3D-3, V7.92) : Location Z, hauteur des meshes et des boîtes, nœuds qui la lisent et l'écrivent. */
import { describe, expect, it } from 'vitest';
import { type ClassBuilder, ProjectBuilder } from '../src/core/lessons/builder';
import { DOOR_HEIGHT, fillHeights, LIGHT_HEIGHT, locationZ, POST_HEIGHT, sizeZOf, TEXT_HEIGHT, WALL_HEIGHT, ZONE_HEIGHT } from '../src/core/model/heights';
import { levelOf } from '../src/core/model/project';
import { RULES_VERSION } from '../src/core/model/rules';
import { updateActor } from '../src/core/operations/levelOps';
import { Simulation } from '../src/core/runtime/simulation';
import { componentTransform } from '../src/core/runtime/world';

function world(setup: (b: ClassBuilder) => void, z?: number) {
  const pb = new ProjectBuilder('t');
  const b = pb.blueprint('BP_Test');
  setup(b);
  pb.place(b, 0, 0);
  if (z !== undefined) pb.project.levels[0].actors[0].z = z;
  pb.playerStart(2000, 0);
  return { b, pb, p: pb.project };
}

function run(p: ProjectBuilder['project'], frames = 6) {
  const s = new Simulation(p);
  s.start();
  for (let i = 0; i < frames; i++) s.step();
  return s;
}

const prints = (s: Simulation) => s.log.filter((l) => l.message !== undefined).map((l) => l.message);
const comp = (s: Simulation, name: string) => s.actors[0].components.find((c) => c.name === name)!;

/** BeginPlay → `node` … → Print String of a vector. */
function printVector(b: ClassBuilder, from: string, fromPin: string, vector: string, pin = 'result') {
  const conv = b.node('conv.vectorToString');
  const print = b.node('debug.printString');
  b.link(from, fromPin, print, 'exec').link(vector, pin, conv, 'in').link(conv, 'result', print, 'text');
  return print;
}

describe('heights of a project made before V7.92 (no Z written)', () => {
  it('are the ones the 3D view guessed: nothing moves', () => {
    const mesh = (props: object) => ({ kind: 'StaticMesh' as const, props: { shape: 'cube' as const, sizeX: 100, sizeY: 100, blocks: true, ...props } });
    expect(sizeZOf(mesh({ shape: 'door', sizeX: 100, sizeY: 20 }))).toBe(DOOR_HEIGHT);
    expect(sizeZOf(mesh({ sizeX: 400, sizeY: 20 }))).toBe(WALL_HEIGHT);
    expect(sizeZOf({ kind: 'BoxCollision', props: { shape: 'cube', sizeX: 200, sizeY: 200, blocks: false } })).toBe(ZONE_HEIGHT);
    const post = mesh({ shape: 'cylinder', sizeX: 20, sizeY: 20 });
    const light = { kind: 'PointLight' as const, props: { shape: 'cube' as const, sizeX: 0, sizeY: 0, blocks: false } };
    expect(locationZ(light, [post, light])).toBe(POST_HEIGHT + 25);
    expect(locationZ(light, [light])).toBe(LIGHT_HEIGHT);
    // A Box Collision's Location is its centre, as in UE: it stood on the floor.
    expect(locationZ({ kind: 'BoxCollision', props: { shape: 'cube', sizeX: 200, sizeY: 200, blocks: false } }, [])).toBe(ZONE_HEIGHT / 2);
    expect(locationZ({ kind: 'TextRender', props: { shape: 'cube', sizeX: 0, sizeY: 0, blocks: false } }, [])).toBe(TEXT_HEIGHT);
    expect(locationZ(mesh({}), [])).toBe(0);
  });

  it('are written into what the game plays with, and a value set wins', () => {
    type P = { shape: 'cube' | 'cylinder'; sizeX: number; sizeY: number; blocks: boolean; z?: number; sizeZ?: number };
    const list: { kind: 'StaticMesh' | 'PointLight'; props: P }[] = [
      { kind: 'StaticMesh', props: { shape: 'cylinder', sizeX: 20, sizeY: 20, blocks: true, sizeZ: 300 } },
      { kind: 'PointLight', props: { shape: 'cube', sizeX: 0, sizeY: 0, blocks: false } },
    ];
    fillHeights(list);
    expect(list[0].props).toMatchObject({ z: 0, sizeZ: 300 });
    // The light sits on its post, which is 300 high now.
    expect(list[1].props.z).toBe(325);
  });
});

describe('Z in the game (V7.92)', () => {
  it('a placed actor keeps its Z; a component’s world location adds its Location Z, stretched by its parent’s Scale Z', () => {
    const { p } = world((b) => {
      const socle = b.component('StaticMesh', 'Socle', { sizeX: 100, sizeY: 100, z: 50, scaleZ: 2 });
      const lampe = b.component('PointLight', 'Lampe', { z: 30 });
      b.cls.components.find((c) => c.id === lampe)!.parent = socle;
    }, 120);
    const s = run(p);
    const a = s.actors[0];
    expect(a.z).toBe(120);
    // 120 (actor) + 50 (Socle) + 30 × 2 (Socle's Scale Z).
    expect(componentTransform(a, comp(s, 'Lampe')).z).toBe(230);
  });

  it('Get Actor Location and Get World Location give Z; Set Actor Location, Add Actor World Offset and Set Relative Location change it', () => {
    const { p } = world((b) => {
      b.component('PointLight', 'Lampe', { z: 40 });
      const begin = b.node('event.beginPlay');
      const set = b.node('actor.setLocation', {}, { location: { x: 10, y: 20, z: 300 } });
      const add = b.node('actor.addOffset', {}, { delta: { x: 0, y: 0, z: -100 } });
      const rel = b.node('component.setRelativeLocation', {}, { location: { x: 0, y: 0, z: 75 } });
      b.link(begin, 'then', set, 'exec').link(set, 'then', add, 'exec').link(add, 'then', rel, 'exec').target('Lampe', rel);
      const here = b.node('actor.getLocation');
      const p1 = printVector(b, rel, 'then', here);
      const world = b.node('component.getWorldLocation');
      b.target('Lampe', world);
      printVector(b, p1, 'then', world);
    });
    const s = run(p);
    expect(prints(s)).toEqual(['X=10.000 Y=20.000 Z=200.000', 'X=10.000 Y=20.000 Z=275.000']);
  });

  it('Spawn Actor puts the actor at its Location’s Z; Get Distance To counts the height', () => {
    const pb = new ProjectBuilder('t');
    const cible = pb.blueprint('BP_Cible');
    cible.component('StaticMesh', 'Corps', { sizeX: 50, sizeY: 50 });
    const maker = pb.blueprint('BP_Fabrique');
    const begin = maker.node('event.beginPlay');
    const spawn = maker.node('actor.spawn', {}, { class: cible.cls.id, location: { x: 300, y: 0, z: 400 } });
    const dist = maker.node('actor.distanceTo');
    const conv = maker.node('conv.floatToString');
    const print = maker.node('debug.printString');
    maker.link(begin, 'then', spawn, 'exec').link(spawn, 'then', print, 'exec').link(spawn, 'result', dist, 'other').link(dist, 'result', conv, 'in').link(conv, 'result', print, 'text');
    pb.place(maker, 0, 0);
    pb.playerStart(2000, 0);
    const s = run(pb.project);
    const spawned = s.actors.find((a) => a.className === 'BP_Cible')!;
    expect([spawned.x, spawned.z]).toEqual([300, 400]);
    // √(300² + 400²) = 500.
    expect(prints(s)).toEqual(['500.0']);
  });

  it('Get Actor Up Vector and Get Up Vector point up: nothing tilts yet', () => {
    const { p } = world((b) => {
      b.component('StaticMesh', 'Corps', { sizeX: 50, sizeY: 50 });
      const begin = b.node('event.beginPlay');
      const up = b.node('actor.getUp');
      const p1 = printVector(b, begin, 'then', up);
      const cup = b.node('component.getUp');
      b.target('Corps', cup);
      printVector(b, p1, 'then', cup);
    });
    expect(prints(run(p))).toEqual(['X=0.000 Y=0.000 Z=1.000', 'X=0.000 Y=0.000 Z=1.000']);
  });

  it('is a change of the simulation rules: older projects are told', () => {
    expect(RULES_VERSION).toBeGreaterThanOrEqual(8);
  });
});

describe('Location Z of a placed actor (Details, gizmo)', () => {
  it('is written when it is not 0, and left out at 0 (on the floor), as projects made before V7.92', () => {
    const { p } = world((b) => b.component('StaticMesh', 'Corps', { sizeX: 50, sizeY: 50 }));
    const la = levelOf(p).actors[0];
    updateActor(p, la.id, { z: 250 });
    expect(la.z).toBe(250);
    updateActor(p, la.id, { z: 0 });
    expect('z' in la).toBe(false);
  });
});
