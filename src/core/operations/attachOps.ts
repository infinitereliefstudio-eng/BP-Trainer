/**
 * Attach a component to another one, as UE's Components panel does when a component is dragged onto another
 * (Attach). As in UE, the component keeps its place in the Viewport: its Location, Rotation and Scale are recomputed
 * relative to its new parent (UE: « maintain its preview world position »). Its own children come with it.
 *
 * Rules, as in UE: the root cannot be moved; an inherited component is changed in the parent Blueprint, but an own
 * component can be attached to an inherited one; Actor Components have no place in the actor and are never attached;
 * a component cannot be attached to itself or under one of its children.
 *
 * Pure, no DOM: tested in tests/attach.test.ts.
 */
import { fillHeights } from '../model/heights';
import { inheritedView } from '../model/inheritance';
import { isSceneComponent, type BlueprintClass, type Component, type Project } from '../model/project';
import { chainOf, compose, rootComponent, scaleOf, writeScale, type FrameTransform } from '../model/scale';
import type { OpResult } from './graphOps';

const DEG = Math.PI / 180;

/** Rounded to a hundredth of a unit, without -0 (99.99999 → 100). */
const tidy = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
};

/** The components as the Blueprint shows them (inherited first), copied, with their heights written (model/heights.ts). */
function placedView(p: Project | undefined, cls: BlueprintClass): Component[] {
  const list = structuredClone(inheritedView(cls, p, true).components);
  fillHeights(list);
  return list;
}

/** A component's transform in the actor's space (the Viewport's), as the game composes it (model/scale.ts). */
function inActor(list: Component[], c: Component): FrameTransform {
  return compose(chainOf(list, c), { x: 0, y: 0, z: 0, yaw: 0 }, rootComponent(list));
}

/** Is `id` under `ancestor` (or `ancestor` itself)? */
function isUnder(list: readonly Component[], id: string, ancestor: string): boolean {
  let cur: string | undefined = id;
  for (let guard = 0; cur && guard < 64; guard++) {
    if (cur === ancestor) return true;
    cur = list.find((c) => c.id === cur)?.parent;
  }
  return false;
}

/** The components `id` can be attached to, in the Components panel's order (empty: it cannot be moved). */
export function attachTargets(p: Project | undefined, cls: BlueprintClass, id: string): Component[] {
  const own = cls.components.find((c) => c.id === id);
  if (!own || !isSceneComponent(own)) return [];
  const list = inheritedView(cls, p, true).components;
  const me = list.find((c) => c.id === id);
  if (!me?.parent) return [];
  return list.filter((c) => isSceneComponent(c) && c.id !== me.parent && !isUnder(list, c.id, id));
}

/** Attach the component `id` of `cls` to `parentId` (a scene component of the Blueprint, inherited or not). */
export function attachComponent(p: Project | undefined, cls: BlueprintClass, id: string, parentId: string): OpResult {
  const own = cls.components.find((c) => c.id === id);
  const view = inheritedView(cls, p, true).components;
  const me = view.find((c) => c.id === id);
  const target = view.find((c) => c.id === parentId);
  if (!me) return { ok: false, reason: 'Composant introuvable.' };
  if (!own) return { ok: false, reason: `${me.name} est hérité : on l’attache dans le Blueprint parent.` };
  if (!isSceneComponent(own)) return { ok: false, reason: `${own.name} est un Actor Component : il n’a pas de place dans l’acteur, il ne s’attache à rien.` };
  if (!me.parent) return { ok: false, reason: `${own.name} est la racine de l’acteur : on attache les autres composants à elle, pas l’inverse.` };
  if (!target) return { ok: false, reason: 'Parent introuvable.' };
  if (!isSceneComponent(target)) return { ok: false, reason: `${target.name} est un Actor Component : on ne peut rien lui attacher.` };
  if (isUnder(view, parentId, id)) {
    return { ok: false, reason: parentId === id ? `${own.name} ne peut pas s’attacher à lui-même.` : `${target.name} est attaché sous ${own.name} : ${own.name} ne peut pas pendre à lui.` };
  }
  if (me.parent === parentId) return { ok: true, value: undefined };

  // Where it is now, and where its new parent is, in the actor's space.
  const before = placedView(p, cls);
  const now = inActor(before, before.find((c) => c.id === id)!);
  const pt = inActor(before, before.find((c) => c.id === parentId)!);

  // The Location relative to the new parent: compose() in reverse. A Widget Component's never turns with its parent.
  const r = own.kind === 'Widget' ? 0 : -pt.yaw * DEG;
  const dx = now.x - pt.x,
    dy = now.y - pt.y;
  const lx = dx * Math.cos(r) - dy * Math.sin(r),
    ly = dx * Math.sin(r) + dy * Math.cos(r);
  const own3 = scaleOf(own.props);
  const world = { x: now.sx, y: now.sy, z: now.sz };
  own.parent = parentId;
  own.props.x = tidy(lx / pt.sx);
  own.props.y = tidy(ly / pt.sy);
  own.props.z = tidy((now.z - pt.z) / pt.sz);
  own.props.yaw = tidy((((now.yaw - pt.yaw) % 360) + 540) % 360 - 180);
  // Keep its size in the world: its new Relative Scale is its world scale over the new parent's.
  writeScale(own.props, { x: tidy(world.x / pt.sx) || own3.x, y: tidy(world.y / pt.sy) || own3.y, z: tidy(world.z / pt.sz) || own3.z });
  return { ok: true, value: undefined };
}
