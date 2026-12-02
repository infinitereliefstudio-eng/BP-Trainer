/** Les trois étapes du Character (3D-5, V7.96) : « Le saut », « L’étage », « Le vide ». */
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/core/lessons';
import { edit } from '../src/core/lessons/builder';
import { CHAPTERS } from '../src/core/lessons/chapters';
import { lessonJump, lessonUpperFloor, lessonVoid, wireJump } from '../src/core/lessons/library/jumping';
import { runLesson } from '../src/core/lessons/runner';
import type { Lesson } from '../src/core/lessons/types';
import type { Project } from '../src/core/model/project';
import { LESSON_NOTIONS } from '../src/core/notions/lessonNotions';

function play(l: Lesson, change: (p: Project) => void) {
  const p = l.setup();
  change(p);
  return runLesson(l, p);
}
const failing = (r: ReturnType<typeof runLesson>) => r.results.filter((x) => !x.ok && !x.check.notion).map((x) => x.check.id);
const reason = (r: ReturnType<typeof runLesson>, id: string) => String(r.results.find((x) => x.check.id === id)?.reason ?? '');

describe('the Character steps (V7.96)', () => {
  it('sit in the Avancé after A4, in their own chapter, before M5', () => {
    const ids = LESSONS.map((l) => l.id);
    const at = ids.indexOf('a4-reprendre');
    // V8.6: the four steps of « Le personnage et la caméra » come between « Le vide » and M5 (then A5, V8.9).
    expect(ids.slice(at + 1, at + 9)).toEqual(['l-saut', 'l-etage', 'l-vide', 'l-avancer', 'l-camera-epaule', 'l-marcher-regard', 'l-drone', 'a5-canon']);
    expect(CHAPTERS.find((c) => c.from === 'l-saut')?.title).toBe('Sauter et tomber');
    for (const id of ['l-saut', 'l-etage', 'l-vide']) expect(LESSON_NOTIONS[id].teaches).toContain('character');
    // The player is a Character in each one.
    for (const l of [lessonJump, lessonUpperFloor, lessonVoid]) expect(l.setup().classes.find((c) => c.name === 'BP_Joueur')?.parent).toBe('Character');
  });

  it('« Le saut »: without Jump the player stays on the floor; without On Landed, no « Atterri »', () => {
    const none = play(lessonJump, () => undefined);
    expect(failing(none)).toContain('deck');
    expect(reason(none, 'deck')).toContain('Jump');
    const noLanding = play(lessonJump, (p) => wireJump(edit(p, 'BP_Joueur')));
    expect(failing(noLanding)).toEqual(['landed']);
  });

  it('« L’étage »: a Timeline of 1 s rises too fast; moving the plateau alone leaves the lift where it was', () => {
    const fast = play(lessonUpperFloor, (p) => {
      lessonUpperFloor.solve(p);
      const g = edit(p, 'BP_MonteCharge').graph;
      const tl = Object.values(g.nodes).find((n) => n.def === 'timeline.node')!;
      const tracks = tl.config.tracks as { keys: { t: number; v: number }[] }[];
      tl.config.length = 1;
      tracks[0].keys = [
        { t: 0, v: 0 },
        { t: 1, v: 1 },
      ];
    });
    expect(failing(fast)).toContain('rise');
    expect(reason(fast, 'rise')).toContain('3 s');
  });

  it('« Le vide »: UE’s Kill Z is too low to reach; a Kill Z above the slabs destroys him at once; no Open Level, no restart', () => {
    const ueKillZ = play(lessonVoid, (p) => {
      lessonVoid.solve(p);
      delete p.levels[0].killZ;
    });
    expect(failing(ueKillZ)).toContain('killz');
    expect(reason(ueKillZ, 'killz')).toContain('1 048 575');
    const high = play(lessonVoid, (p) => {
      lessonVoid.solve(p);
      p.levels[0].killZ = 400;
    });
    expect(failing(high)).toContain('start');
    const noRestart = play(lessonVoid, (p) => {
      p.levels[0].killZ = -500;
    });
    expect(failing(noRestart)).toContain('again');
    expect(reason(noRestart, 'again')).toContain('Event Destroyed');
  });
});
