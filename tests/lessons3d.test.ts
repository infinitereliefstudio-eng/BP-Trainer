/**
 * Every lesson in 3D (V7.99): in its starting level and once solved, no mesh hidden inside another actor's mesh, no
 * player inside a blocking mesh, no Text Render inside a mesh; and every height of lessons/meshHeights.ts is used.
 */
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/core/lessons';
import { LESSON_MESH_HEIGHTS } from '../src/core/lessons/meshHeights';
import { componentShape, footprintsOverlap, playerShape } from '../src/core/runtime/physics';
import { Simulation } from '../src/core/runtime/simulation';
import { type ActorRT, type ComponentRT, componentTransform } from '../src/core/runtime/world';

/** Wanted on purpose: a machine stands on its plot, a guard starts on its first point. */
const ALLOWED = [/BP_Plot\d*\.Marque inside BP_(Pompe|Ventilo|Generateur)\./, /Repere_[PS]1\.Marque inside BP_(Patrouilleur|Sentinelle)\.Corps/];

type Sh = NonNullable<ReturnType<typeof componentShape>>;
const zov = (a: Sh, b: Sh) => Math.max(0, Math.min(a.z1!, b.z1!) - Math.max(a.z0!, b.z0!));
const area = (s: Sh) => (s.kind === 'circle' ? Math.PI * s.r * s.r : 4 * s.hx * s.hy);
function inside(px: number, py: number, s: Sh): boolean {
  if (s.kind === 'circle') return Math.hypot(px - s.cx, py - s.cy) < s.r;
  const o = s;
  const c = Math.cos(-o.angle), sn = Math.sin(-o.angle);
  const dx = px - o.cx, dy = py - o.cy; const lx = dx * c - dy * sn, ly = dx * sn + dy * c;
  return Math.abs(lx) < o.hx - 1 && Math.abs(ly) < o.hy - 1;
}
describe('the lessons in 3D (V7.99)', () => {
  it('nothing hidden in a mesh, no player in a wall, no text in a mesh', () => {
    const out: string[] = [];
    for (const [i, lesson] of LESSONS.entries()) {
      for (const which of ['start', 'solution'] as const) {
        const p = lesson.setup();
        if (which === 'solution') lesson.solve(p);
        const s = new Simulation(p);
        s.start();
        s.step();
        const items: { a: ActorRT; c: ComponentRT; sh: Sh; vis: boolean; blocks: boolean }[] = [];
        for (const a of s.allActors()) {
          if (a === s.player || a.hidden) continue;
          for (const c of a.components) {
            if (c.kind !== 'StaticMesh') continue;
            const sh = componentShape(a, c);
            if (sh) items.push({ a, c, sh, vis: c.props.visible !== false, blocks: !!c.props.blocks && (c.props.collision ?? 3) !== 0 });
          }
        }
        const tag = `${i + 1}. ${lesson.title} (${which})`;
        for (const x of items)
          for (const y of items) {
            if (x === y || x.a === y.a || !x.vis || !y.vis || !footprintsOverlap(x.sh, y.sh)) continue;
            const h = x.sh.z1! - x.sh.z0!;
            if (h > 0 && zov(x.sh, y.sh) >= h * 0.9 && inside(x.sh.cx, x.sh.cy, y.sh) && area(x.sh) <= area(y.sh)) {
              const what = `${x.a.label}.${x.c.name} inside ${y.a.label}.${y.c.name}`;
              if (!ALLOWED.some((r) => r.test(what))) out.push(`${tag}: ${what}`);
            }
          }
        const ps = playerShape(s.player);
        for (const y of items) if (y.blocks && zov(ps, y.sh) > 50 && inside(ps.cx, ps.cy, y.sh)) out.push(`${tag}: player inside ${y.a.label}.${y.c.name}`);
        for (const a of s.allActors())
          for (const c of a.components) {
            if (c.kind !== 'TextRender' || a.hidden || c.props.visible === false) continue;
            const t = componentTransform(a, c);
            for (const y of items) if (y.vis && inside(t.x, t.y, y.sh) && t.z > y.sh.z0! + 2 && t.z < y.sh.z1! - 2) out.push(`${tag}: text ${a.label}.${c.name} inside ${y.a.label}.${y.c.name}`);
          }
      }
    }
    expect([...new Set(out)]).toEqual([]);
  });

  it('every height of lessons/meshHeights.ts is used by a lesson', () => {
    const used = new Set<string>();
    for (const lesson of LESSONS) {
      const p = lesson.setup();
      lesson.solve(p);
      for (const cls of p.classes) for (const c of cls.components) used.add(`${cls.name}.${c.name}`);
    }
    expect(Object.keys(LESSON_MESH_HEIGHTS).filter((k) => !used.has(k))).toEqual([]);
  });
});
