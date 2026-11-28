/**
 * The end of a step (UI-3, V7.87): what the screen shown after a passed
 * Vérifier says, without the DOM. A short account (objectives, help used,
 * the verdict of the build), « Le refaire dans UE5 » when the step has it,
 * and what comes next. The detail stays in the lesson sheet (Objectifs).
 */
import type { LessonRun } from './runner';
import type { Lesson, LessonCard } from './types';
import { helpOffers, REDO_UE5_TITLE, type HelpKind } from './helpPolicy';
import { milestoneName } from './milestones';
import type { Verdict } from '../quality/review';

export interface FinishInput {
  lesson: Lesson;
  /** The passed check. */
  run: LessonRun;
  /** The verdict of the build, when it was looked at. */
  verdict?: Verdict;
  /** The step is passed (a project: all its milestones). */
  done: boolean;
  /** Helps shown so far (Progress.help: 3 = the solution). */
  hints: number;
  /** Failed checks before this one. */
  fails: number;
}

export interface FinishSummary {
  /** « Leçon réussie », « Réparé ! », « Jalon 2/4 « … » réussi »… */
  title: string;
  /** A milestone of a longer project was passed: the project goes on. */
  midway: boolean;
  /** The milestone opened now, for « Lire le jalon suivant ». */
  nextMilestone?: string;
  /** « 4/4 objectifs ». */
  objectives: string;
  /** « Sans aide », « Avec un indice »… */
  help: string;
  /** « Du premier coup », « Après 2 vérifications ratées ». */
  tries: string;
  /** Points of the verdict still to look at (the detail is in the sheet). */
  toLookAt: string[];
  remember?: string;
  challenge?: string;
  /** « Le refaire dans UE5 » (Expert projects), once the project is passed. */
  redo?: LessonCard;
}

const HELP_TEXT: Record<string, string> = {
  '': 'Sans aide',
  hint: 'Avec un indice',
  'hint+nodes': 'Avec l’indice et la liste des nœuds',
};

/** What was opened among the step's helps, in words. */
export function helpUsed(lesson: Lesson, hints: number): string {
  const kinds: HelpKind[] = helpOffers(lesson, { tried: true, fails: 0, done: true })
    .filter((o) => o.index < hints)
    .map((o) => o.kind);
  if (kinds.includes('solution')) return 'Après avoir vu la solution';
  return HELP_TEXT[kinds.join('+')] ?? 'Avec de l’aide';
}

function passedTitle(lesson: Lesson): string {
  if (lesson.kind === 'debug') return 'Réparé !';
  if (lesson.kind === 'complete' || lesson.kind === 'refactor') return 'Exercice réussi';
  if (lesson.kind === 'synthesis') return 'Synthèse réussie';
  if (lesson.milestones) return 'Projet réussi';
  return 'Leçon réussie';
}

export function finishSummary({ lesson, run, verdict, done, hints, fails }: FinishInput): FinishSummary {
  // A milestone short of the last: the view shown now is the next milestone's (Root opens it on the pass).
  const midway = (lesson.milestones?.length ?? 0) > 1 && !done;
  const at = lesson.atMilestone ?? 0;
  const required = run.results.filter((r) => !r.check.notion);
  const redo = done ? lesson.cards.find((c) => c.title === REDO_UE5_TITLE) : undefined;
  return {
    title: midway ? `${milestoneName(lesson, Math.max(0, at - 1))} réussi` : passedTitle(lesson),
    midway,
    nextMilestone: midway ? milestoneName(lesson, at) : undefined,
    objectives: `${required.filter((r) => r.ok).length}/${required.length} objectif${required.length > 1 ? 's' : ''}`,
    help: helpUsed(lesson, hints),
    tries: fails === 0 ? 'Du premier coup' : `Après ${fails} vérification${fails > 1 ? 's' : ''} ratée${fails > 1 ? 's' : ''}`,
    toLookAt: (verdict?.points ?? []).filter((p) => !p.ok).map((p) => p.text),
    remember: midway ? undefined : lesson.remember,
    challenge: midway ? undefined : lesson.challenge,
    ...(redo ? { redo } : {}),
  };
}
