/** Line Trace By Channel. */
import { toInt, toVec } from '../values';
import { isRef, type RValue } from '../world';
import type { Behavior } from './types';

/** Seconds a "For Duration" debug line stays, UE's default Draw Time. */
const DRAW_TIME = 5;

export const traceBehaviors: Record<string, Behavior> = {
  'trace.lineByChannel': {
    exec: (cx) => {
      const start = toVec(cx.in('start'));
      const end = toVec(cx.in('end'));
      const ignore = new Set<string>();
      const list = cx.in('ignore');
      if (Array.isArray(list)) for (const r of list) if (isRef(r) && r.ref === 'actor') ignore.add(r.id);
      // UE's bIgnoreSelf: the actor running the graph or, from an Actor Component, the actor that carries it (V7.68).
      if (cx.bool('ignoreSelf')) {
        ignore.add(cx.actor.id);
        if (cx.actor.owner) ignore.add(cx.actor.owner);
      }
      const hit = cx.world.lineTrace(start, end, toInt(cx.num('channel')), ignore);
      const debug = toInt(cx.num('debug'));
      if (debug > 0) {
        const until = debug === 1 ? cx.world.time + cx.world.deltaSeconds : debug === 2 ? cx.world.time + DRAW_TIME : Number.POSITIVE_INFINITY;
        cx.world.debugLine({ x1: start.x, y1: start.y, z1: start.z, x2: end.x, y2: end.y, z2: end.z, hit: hit && { x: hit.x, y: hit.y, z: hit.z }, until });
      }
      const zero: RValue = { x: 0, y: 0, z: 0 };
      cx.out('result', !!hit);
      cx.out('hitActor', hit ? { ref: 'actor', id: hit.actor.id } : null);
      cx.out('hitComponent', hit?.comp ? { ref: 'component', actor: hit.actor.id, id: hit.comp.id } : null);
      // In 3D (V7.94): the hit's height, and a normal that can point up (the top of a mesh, the floor).
      cx.out('location', hit ? { x: hit.x, y: hit.y, z: hit.z } : zero);
      cx.out('normal', hit ? { x: hit.nx, y: hit.ny, z: hit.nz } : zero);
      cx.out('distance', hit ? hit.distance : 0);
      return ['then'];
    },
  },
};
