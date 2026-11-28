/** The end of a step (UI-3, V7.87): what the screen shown after a passed Vérifier says. */
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/core/lessons';
import { finishSummary, helpUsed } from '../src/core/lessons/finish';
import { REDO_UE5_TITLE } from '../src/core/lessons/helpPolicy';
import { milestoneView } from '../src/core/lessons/milestones';
import { runLesson } from '../src/core/lessons/runner';
import type { Lesson } from '../src/core/lessons/types';

const first = (pred: (l: Lesson) => boolean) => LESSONS.find(pred)!;
const build = (level: Lesson['level']) => first((l) => l.level === level && (!l.kind || l.kind === 'build') && !l.chain);
const passed = (l: Lesson) => {
  const p = l.setup();
  l.solve(p);
  return runLesson(l, p);
};

describe('the help used, in words', () => {
  it('Débutant: none, a hint, hint and nodes, the solution', () => {
    const l = build('debutant');
    expect([0, 1, 2, 3].map((n) => helpUsed(l, n))).toEqual(['Sans aide', 'Avec un indice', 'Avec l’indice et la liste des nœuds', 'Après avoir vu la solution']);
  });

  it('Confirmé, without a node list: the hint, then the solution', () => {
    const l = build('confirme');
    expect(helpUsed(l, 1)).toBe('Avec un indice');
    expect(helpUsed(l, 3)).toBe('Après avoir vu la solution');
  });
});

describe('the account of a passed step', () => {
  it('a lesson: its objectives all met, the help, the tries, what to keep', () => {
    const l = build('debutant');
    const run = passed(l);
    expect(run.passed).toBe(true);
    const s = finishSummary({ lesson: l, run, done: true, hints: 0, fails: 0 });
    const n = run.results.filter((r) => !r.check.notion).length;
    expect(s.title).toBe('Leçon réussie');
    expect(s.midway).toBe(false);
    expect(s.objectives).toBe(`${n}/${n} objectif${n > 1 ? 's' : ''}`);
    expect(s.help).toBe('Sans aide');
    expect(s.tries).toBe('Du premier coup');
    expect(s.remember).toBe(l.remember);
    expect(finishSummary({ lesson: l, run, done: true, hints: 1, fails: 2 }).tries).toBe('Après 2 vérifications ratées');
  });

  it('a Débogue is « Réparé ! », only the verdict’s points still to look at are listed', () => {
    const l = first((x) => x.kind === 'debug');
    const run = passed(l);
    const s = finishSummary({
      lesson: l,
      run,
      done: true,
      hints: 0,
      fails: 1,
      verdict: { stars: 2, title: 'Bien', points: [{ ok: true, text: 'a' }, { ok: false, text: 'b' }] },
    });
    expect(s.title).toBe('Réparé !');
    expect(s.toLookAt).toEqual(['b']);
  });

  it('a milestone short of the last: the next one is named, the project is not over', () => {
    const base = first((x) => (x.milestones?.length ?? 0) > 2);
    // Root opens the next milestone on the pass: the view shown is milestone 2's.
    const view = milestoneView(base, 1);
    const run = { compileErrors: [], results: [], passed: true, runtimeErrors: [], notes: [], prints: [] };
    const s = finishSummary({ lesson: view, run, done: false, hints: 0, fails: 0 });
    expect(s.midway).toBe(true);
    expect(s.title).toBe(`Jalon 1/${base.milestones!.length} « ${base.milestones![0].title} » réussi`);
    expect(s.nextMilestone).toContain(`Jalon 2/${base.milestones!.length}`);
    expect(s.remember).toBeUndefined();
    expect(s.redo).toBeUndefined();
  });

  it('an Expert project passed: « Le refaire dans UE5 » is offered', () => {
    const base = first((x) => x.level === 'expert' && x.cards.some((c) => c.title === REDO_UE5_TITLE));
    const run = { compileErrors: [], results: [], passed: true, runtimeErrors: [], notes: [], prints: [] };
    const s = finishSummary({ lesson: base, run, done: true, hints: 0, fails: 0 });
    expect(s.title).toBe('Projet réussi');
    expect(s.redo?.title).toBe(REDO_UE5_TITLE);
    // As Root shows it once passed: the view at its last milestone.
    const last = milestoneView(base, (base.milestones?.length ?? 1) - 1);
    expect(finishSummary({ lesson: last, run, done: true, hints: 0, fails: 0 }).redo?.title).toBe(REDO_UE5_TITLE);
  });
});
