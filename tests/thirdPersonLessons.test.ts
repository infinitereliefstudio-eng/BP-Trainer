/** Les étapes de « Le personnage et la caméra » (3D-10, V8.6) : le template Third Person refait, puis le drone ; A5 « Le canon » (V8.9). */
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/core/lessons';
import { edit } from '../src/core/lessons/builder';
import { CHAPTERS } from '../src/core/lessons/chapters';
import { lessonDrone, lessonForward, lessonLookWalk, lessonShoulder } from '../src/core/lessons/library/thirdPerson';
import { autonomyCannon } from '../src/core/lessons/library/thirdPersonCannon';
import { runLesson } from '../src/core/lessons/runner';
import type { Lesson } from '../src/core/lessons/types';
import type { Graph, Project } from '../src/core/model/project';
import { LESSON_NOTIONS } from '../src/core/notions/lessonNotions';

function play(l: Lesson, change: (p: Project) => void) {
  const p = l.setup();
  change(p);
  return runLesson(l, p);
}
const failing = (r: ReturnType<typeof runLesson>) => r.results.filter((x) => !x.ok && !x.check.notion).map((x) => x.check.id);
const reason = (r: ReturnType<typeof runLesson>, id: string) => String(r.results.find((x) => x.check.id === id)?.reason ?? '');

/** Remove a graph's nodes of these definitions, and their wires. */
function drop(g: Graph, defs: string[]): void {
  for (const n of Object.values(g.nodes)) if (defs.includes(n.def)) delete g.nodes[n.id];
  for (const [id, l] of Object.entries(g.links)) if (!g.nodes[l.from.node] || !g.nodes[l.to.node]) delete g.links[id];
}

describe('« Le personnage et la caméra » (3D-10)', () => {
  it('four steps after « Le vide », in their own chapter of the Avancé, the player a Character', () => {
    const ids = LESSONS.map((l) => l.id);
    const at = ids.indexOf('l-vide');
    expect(ids.slice(at + 1, at + 7)).toEqual(['l-avancer', 'l-camera-epaule', 'l-marcher-regard', 'l-drone', 'a5-canon', 'm5-marche']);
    expect(CHAPTERS.find((c) => c.from === 'l-avancer')?.title).toBe('Le personnage et la caméra');
    expect(LESSON_NOTIONS['l-avancer'].teaches).toEqual(['movement-input']);
    expect(LESSON_NOTIONS['l-camera-epaule'].teaches).toEqual(['camera']);
    expect(LESSON_NOTIONS['l-drone'].teaches).toContain('possess');
    for (const l of [lessonForward, lessonShoulder, lessonLookWalk, lessonDrone]) {
      expect(l.level).toBe('avance');
      expect(l.setup().classes.find((c) => c.name === 'BP_Joueur')?.parent).toBe('Character');
    }
  });

  it('« Avancer par le graphe »: the app moving the pawn does not count; the joystick’s axes swapped send it sideways', () => {
    const none = play(lessonForward, () => undefined);
    expect(failing(none)).toContain('graph');
    expect(reason(none, 'graph')).toContain('Add Movement Input');
    const swapped = play(lessonForward, (p) => {
      lessonForward.solve(p);
      const adds = Object.values(edit(p, 'BP_Joueur').graph.nodes).filter((n) => n.def === 'pawn.addMovementInput');
      adds[0].defaults.direction = { x: 0, y: 1, z: 0 };
      adds[1].defaults.direction = { x: 1, y: 0, z: 0 };
    });
    expect(failing(swapped)).toContain('forward');
    expect(reason(swapped, 'forward')).toContain('côté');
  });

  it('« La caméra à l’épaule »: a Camera not on the arm, an arm without Use Pawn Control Rotation, X and Y swapped', () => {
    const loose = play(lessonShoulder, (p) => {
      lessonShoulder.solve(p);
      const cls = edit(p, 'BP_Joueur').cls;
      const boom = cls.components.find((c) => c.kind === 'SpringArm')!;
      cls.components.find((c) => c.kind === 'Camera')!.parent = boom.parent;
    });
    expect(failing(loose)).toContain('components');
    expect(reason(loose, 'components')).toContain('Attacher à');
    const fixed = play(lessonShoulder, (p) => {
      lessonShoulder.solve(p);
      edit(p, 'BP_Joueur').cls.components.find((c) => c.kind === 'SpringArm')!.props.usePawnControlRotation = false;
    });
    // The pawn takes the Control Rotation's Yaw (Use Controller Rotation Yaw), the arm with it: only looking up shows it.
    expect(failing(fixed)).toEqual(['pitch']);
    expect(reason(fixed, 'pitch')).toContain('Use Pawn Control Rotation');
    const swapped = play(lessonShoulder, (p) => {
      lessonShoulder.solve(p);
      const g = edit(p, 'BP_Joueur').graph;
      for (const l of Object.values(g.links)) {
        const to = g.nodes[l.to.node]?.def;
        if (l.to.pin !== 'val' || g.nodes[l.from.node]?.def !== 'math.breakVector2D') continue;
        if (to === 'pawn.addControllerYawInput') l.from.pin = 'y';
        else if (to === 'pawn.addControllerPitchInput') l.from.pin = 'x';
      }
    });
    expect(failing(swapped)).toContain('yaw');
    expect(reason(swapped, 'yaw')).toContain('Add Controller Yaw Input');
  });

  it('« Marcher où l’on regarde »: the whole Control Rotation slows the walk when looking up; Use Controller Rotation Yaw left on; no jump', () => {
    const pitched = play(lessonLookWalk, (p) => {
      lessonLookWalk.solve(p);
      const b = edit(p, 'BP_Joueur');
      const node = (def: string) => Object.values(b.graph.nodes).find((n) => n.def === def)!.id;
      const rot = node('pawn.getControlRotation');
      b.link(rot, 'result', node('math.getForwardVector'), 'rot').link(rot, 'result', node('math.getRightVector'), 'rot');
    });
    expect(failing(pitched)).toContain('forward');
    expect(reason(pitched, 'forward')).toContain('Yaw');
    const strafe = play(lessonLookWalk, (p) => {
      lessonLookWalk.solve(p);
      delete edit(p, 'BP_Joueur').cls.useControllerRotationYaw;
    });
    expect(failing(strafe)).toEqual(['orient']);
    expect(reason(strafe, 'orient')).toContain('Use Controller Rotation Yaw');
    const fixedAxes = play(lessonLookWalk, () => undefined);
    expect(failing(fixedAxes)).toContain('forward');
    expect(reason(fixedAxes, 'forward')).toContain('Get Forward Vector');
    const noJump = play(lessonLookWalk, (p) => {
      lessonLookWalk.solve(p);
      drop(edit(p, 'BP_Joueur').graph, ['character.jump', 'character.stopJumping']);
    });
    expect(failing(noJump)).toEqual(['jump']);
  });

  it('« Le drone »: without Floating Pawn Movement the drone stays; Triggered instead of Started comes straight back', () => {
    const grounded = play(lessonDrone, (p) => {
      lessonDrone.solve(p);
      const d = edit(p, 'BP_Drone').cls;
      d.components = d.components.filter((c) => c.kind !== 'FloatingPawnMovement');
    });
    expect(failing(grounded)).toContain('flies');
    expect(reason(grounded, 'flies')).toContain('Floating Pawn Movement');
    const triggered = play(lessonDrone, (p) => {
      lessonDrone.solve(p);
      const g = edit(p, 'BP_Drone').graph;
      const use = p.inputActions!.find((a) => a.name === 'IA_Interagir')!.id;
      for (const l of Object.values(g.links)) if (l.from.pin === 'started' && g.nodes[l.from.node].config.action === use) l.from.pin = 'triggered';
    });
    expect(triggered.passed).toBe(false);
    expect(reason(triggered, 'board')).toContain('Started');
  });

  it('« Le drone »: without Is Valid, E far from the drone uses an empty reference (Accessed None)', () => {
    const r = play(lessonDrone, (p) => {
      lessonDrone.solve(p);
      const g = edit(p, 'BP_Joueur').graph;
      const valid = Object.values(g.nodes).find((n) => n.def === 'flow.isValid')!;
      const into = Object.values(g.links).find((l) => l.to.node === valid.id && l.to.pin === 'exec')!;
      const out = Object.values(g.links).find((l) => l.from.node === valid.id && l.from.pin === 'valid')!;
      out.from = { ...into.from };
      drop(g, ['flow.isValid']);
    });
    expect(r.passed).toBe(false);
    expect(failing(r)).toContain('no-errors');
  });
});

describe('A5 « Le canon » (V8.9, review of the C step, P1)', () => {
  const l = autonomyCannon;

  it('an autonomy step of possess two days after « Le drone », a brief only, with its notions', () => {
    expect(l.chain).toEqual({ notion: 'possess', step: 'autonomy', after: { lesson: 'l-drone', days: 2 } });
    expect(l.cards.map((c) => c.title)).toEqual(['Cahier des charges', 'Comment t’y prendre']);
    expect(LESSON_NOTIONS['a5-canon'].teaches).toEqual(['possess', 'camera']);
  });

  it('the starting project fails from the seat on; the reference solution passes', () => {
    expect(failing(play(l, () => undefined))).toContain('seat');
    expect(failing(play(l, (p) => l.solve(p)))).toEqual([]);
  });

  it('a ray along the world’s X, not the view, hits the target ahead but misses the side one', () => {
    const r = play(l, (p) => {
      l.solve(p);
      const c = edit(p, 'BP_Canon');
      const fwd = Object.values(c.graph.nodes).find((n) => n.def === 'math.getForwardVector')!;
      for (const [id, k] of Object.entries(c.graph.links)) if (k.to.node === fwd.id) delete c.graph.links[id];
    });
    expect(failing(r)).toEqual(['fire']);
  });

  it('a cannon that does not turn its view misses the side target', () => {
    const r = play(l, (p) => {
      l.solve(p);
      drop(edit(p, 'BP_Canon').graph, ['pawn.addControllerYawInput']);
    });
    expect(failing(r)).toEqual(expect.arrayContaining(['aim', 'fire']));
  });

  it('without Pilote filled in, E at the cannon does not give the controls back', () => {
    const r = play(l, (p) => {
      l.solve(p);
      const j = edit(p, 'BP_Joueur');
      const set = Object.values(j.graph.nodes).find((n) => n.def === 'var.setExternal')!;
      for (const [id, k] of Object.entries(j.graph.links)) if (k.to.node === set.id && k.to.pin === 'value') delete j.graph.links[id];
    });
    expect(failing(r)).toContain('back');
  });
});
