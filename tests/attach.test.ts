/** Attacher un composant à un autre (Components › ⋯ › Attacher à…), comme le glisser-déposer de Components d'UE. */
import { describe, expect, it } from 'vitest';
import { ProjectBuilder, type ClassBuilder } from '../src/core/lessons/builder';
import { getLesson } from '../src/core/lessons';
import { inheritedView } from '../src/core/model/inheritance';
import { attachComponent, attachTargets } from '../src/core/operations/attachOps';
import { addComponent, updateComponentProps } from '../src/core/operations/classOps';
import { setParentClass } from '../src/core/operations/projectOps';
import { componentInActor } from '../src/core/operations/viewportOps';

function actor(setup: (b: ClassBuilder) => void) {
  const pb = new ProjectBuilder('t');
  const b = pb.blueprint('BP_Test');
  setup(b);
  return { pb, b, p: pb.project };
}

const at = (b: ClassBuilder, id: string) => {
  const t = componentInActor(b.cls.components, id);
  return { x: Math.round(t.x * 100) / 100, y: Math.round(t.y * 100) / 100, z: Math.round(t.z * 100) / 100, yaw: Math.round(t.yaw), sx: t.sx };
};
const props = (b: ClassBuilder, id: string) => b.cls.components.find((c) => c.id === id)!.props;
const parentOf = (b: ClassBuilder, id: string) => b.cls.components.find((c) => c.id === id)!.parent;

describe('Attacher un composant (Attach Parent)', () => {
  it('the door hangs from its hinge and keeps its place: its Location becomes X = 100', () => {
    let porte = '',
      gond = '';
    const { b, p } = actor((b) => {
      porte = b.component('StaticMesh', 'Porte', { sizeX: 200, sizeY: 16 });
      gond = b.component('Scene', 'Gond', { x: -100 });
    });
    const before = at(b, porte);
    const r = attachComponent(p, b.cls, porte, gond);
    expect(r.ok).toBe(true);
    expect(parentOf(b, porte)).toBe(gond);
    expect(props(b, porte).x).toBe(100);
    expect(at(b, porte)).toEqual(before);
  });

  it('keeps the place under a turned and scaled parent (Rotation, Scale recomputed)', () => {
    let piece = '',
      bras = '';
    const { b, p } = actor((b) => {
      bras = b.component('Scene', 'Bras', { x: 50, y: 20, z: 30, yaw: 90, scaleX: 2, scaleY: 2, scaleZ: 2 });
      piece = b.component('StaticMesh', 'Piece', { x: 150, y: 20, z: 40, yaw: 30, sizeX: 40, sizeY: 40 });
    });
    const before = at(b, piece);
    expect(attachComponent(p, b.cls, piece, bras).ok).toBe(true);
    expect(at(b, piece)).toEqual(before);
    const q = props(b, piece);
    expect([q.x, q.y, q.z, q.yaw, q.scaleX ?? 1]).toEqual([0, -50, 5, -60, 0.5]);
  });

  it('its children come with it, and it can be attached back to the root', () => {
    let a = '',
      enfant = '',
      bras = '',
      root = '';
    const { b, p } = actor((b) => {
      root = b.cls.components[0].id;
      bras = b.component('Scene', 'Bras', { x: 300 });
      a = b.component('Scene', 'A', { x: 10 });
      enfant = b.component('PointLight', 'Lumiere', { x: 5 });
    });
    b.cls.components.find((c) => c.id === enfant)!.parent = a;
    const before = at(b, enfant);
    expect(attachComponent(p, b.cls, a, bras).ok).toBe(true);
    expect(parentOf(b, enfant)).toBe(a);
    expect(at(b, enfant)).toEqual(before);
    expect(attachComponent(p, b.cls, a, root).ok).toBe(true);
    expect(props(b, a).x).toBe(10);
  });

  it('refuses the root, itself, one of its children, and an Actor Component', () => {
    let a = '',
      enfant = '',
      root = '';
    const { pb, b, p } = actor((b) => {
      root = b.cls.components[0].id;
      a = b.component('Scene', 'A');
      enfant = b.component('Scene', 'Enfant');
    });
    b.cls.components.find((c) => c.id === enfant)!.parent = a;
    expect(attachComponent(p, b.cls, root, a).ok).toBe(false);
    expect(attachComponent(p, b.cls, a, a).ok).toBe(false);
    expect(attachComponent(p, b.cls, a, enfant).ok).toBe(false);
    const logic = pb.blueprint('AC_Logique', 'ActorComponent');
    const lid = b.logic(logic);
    expect(attachComponent(p, b.cls, a, lid).ok).toBe(false);
    expect(attachComponent(p, b.cls, lid, a).ok).toBe(false);
    // The menu offers neither the current parent nor a child.
    expect(attachTargets(p, b.cls, a).map((c) => c.name)).toEqual([]);
    expect(attachTargets(p, b.cls, enfant).map((c) => c.name)).toEqual(['DefaultSceneRoot']);
    expect(attachTargets(p, b.cls, root)).toEqual([]);
  });

  it('in a child Blueprint: an own component attaches to an inherited one; an inherited one stays put', () => {
    const pb = new ProjectBuilder('t');
    const parent = pb.blueprint('BP_Parent');
    const socle = parent.component('Scene', 'Socle', { x: 200 });
    const child = pb.blueprint('BP_Enfant');
    expect(setParentClass(pb.project, child.cls.id, parent.cls.id).ok).toBe(true);
    const mine = addComponent(child.cls, 'StaticMesh');
    updateComponentProps(child.cls, mine.id, { x: 250 });
    expect(attachTargets(pb.project, child.cls, mine.id).map((c) => c.name)).toContain('Socle');
    expect(attachComponent(pb.project, child.cls, mine.id, socle).ok).toBe(true);
    expect(mine.parent).toBe(socle);
    expect(mine.props.x).toBe(50);
    const view = inheritedView(child.cls, pb.project, true).components;
    expect(componentInActor(view, mine.id).x).toBe(250);
    expect(attachComponent(pb.project, child.cls, socle, mine.id).ok).toBe(false);
  });

  it('« La porte sur son gond » is solved through it', () => {
    const lesson = getLesson('l-gond')!;
    const p = lesson.setup();
    lesson.solve(p);
    const door = p.classes.find((c) => c.name === 'BP_Porte')!;
    const porte = door.components.find((c) => c.name === 'Porte')!;
    expect(door.components.find((c) => c.id === porte.parent)?.name).toBe('Gond');
    expect(porte.props.x).toBe(100);
  });
});
