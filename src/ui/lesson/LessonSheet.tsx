/**
 * The lesson sheet: explanations, objectives with the automatic check, and
 * three levels of help. Since UI-3 (V7.86) a panel at the right of the
 * editor, as UE's Details, over a third of the screen: the graph stays in
 * view and in reach on the left. It can be widened to the whole editor for
 * a long text; in portrait (a tablet) it rises from the bottom.
 */
import { useState } from 'preact/hooks';
import { lessonLabel, type Lesson, type Prediction } from '@core/lessons/types';
import { asksHypothesis, type HypothesisChoice } from '@core/explain/hypothesis';
import { cardsFor, helpOffers, type HelpKind } from '@core/lessons/helpPolicy';
import { durationLabel, milestoneMinutes } from '@core/lessons/duration';
import { milestoneName } from '@core/lessons/milestones';
import type { HypothesisNote } from '@core/progress/progress';
import { HypothesisAsk, HypothesisCard } from './HypothesisAsk';
import { LEVELS } from '@core/lessons/levels';
import type { LessonRun } from '@core/lessons/runner';
import { haptic } from '@editor/haptics';
import type { OpenOverlay } from '../overlayTypes';
import { useOwnTap } from '../widgets/useOwnTap';
import { RichText, richInline } from './RichText';
import { Icon } from '../widgets/icons';
import { Notions } from './Notions';
import { QualityReview, type Quality } from './QualityReview';
import { RunResult } from './RunResult';

export type { Quality } from './QualityReview';

interface Props {
  lesson: Lesson;
  next?: Lesson;
  done: boolean;
  onClose: () => void;
  /** Widened to the whole editor (a long text), or at the right of the graph. */
  wide: boolean;
  onWide: (wide: boolean) => void;
  onPassed: () => void;
  /** Hints shown so far (kept in the progress: 3 = the solution). */
  hints: number;
  /** Vérifier was pressed at least once: from Confirmé, and in transfer and autonomy, hints open only then. */
  tried: boolean;
  /** Failed checks: from Confirmé, the solution opens after some (lessons/helpPolicy.ts). */
  fails: number;
  onHint: (shown: number) => void;
  /** The last check and what it found, kept by the editor so the goal strip shows it too. */
  check: LessonCheck | null;
  onVerify: () => void;
  /** The tab to show first (the goal strip opens the sheet on its results). */
  initialTab?: LessonTab;
  /** Open the reference solution as a graph, in a scratch workspace. */
  onOpenSolution: () => void;
  onNext: () => void;
  onReset: () => void;
  openOverlay: OpenOverlay;
  /** Show a node of the learner's project (from « Montre-moi » or a piece of advice), beside the panel. */
  onFocusNode: (graphId: string, nodeId: string, classId?: string) => void;
  /** Open another way to solve the lesson, in a scratch workspace. */
  onOpenAlternative: (index: number) => void;
  /** In a Débogue: the hypothesis given before the first hint, if any. */
  hypothesis?: HypothesisNote;
  /** The learner chose a hypothesis: the editor diagnoses the project, then the first hint opens. */
  onHypothesis?: (choice: HypothesisChoice) => void;
}

const HELP_TITLE: Record<HelpKind, string> = { hint: 'Indice', nodes: 'Les nœuds à utiliser', solution: 'La solution' };
const HELP_SUBJECT: Record<HelpKind, string> = { hint: 'L’indice', nodes: 'La liste des nœuds', solution: 'La solution' };
const HELP_BUTTON: Record<HelpKind, string> = { hint: 'Afficher un indice', nodes: 'Quels nœuds utiliser ?', solution: 'Voir la solution' };

export type LessonTab = 'learn' | 'goals' | 'help';
type Tab = LessonTab;

/** A run of the lesson's checks on the learner's project. */
export interface LessonCheck {
  run: LessonRun;
  quality: Quality | null;
}

export function LessonSheet({
  lesson,
  next,
  done,
  onClose,
  wide,
  onWide,
  onPassed,
  hints,
  tried,
  fails,
  onHint,
  check,
  onVerify,
  initialTab,
  onOpenSolution,
  onNext,
  onReset,
  openOverlay,
  onFocusNode,
  onOpenAlternative,
  hypothesis,
  onHypothesis,
}: Props) {
  const tap = useOwnTap();
  const [tab, setTab] = useState<Tab>(initialTab ?? 'learn');
  const offers = helpOffers(lesson, { tried, fails, done });
  const cards = cardsFor(lesson, done);
  // A project in milestones, not finished: a passed check opened the next milestone (V7.65).
  // A project of one milestone reads as a plain project.
  const midway = (lesson.milestones?.length ?? 0) > 1 && !done;
  const shown = offers.filter((o) => o.index < hints);
  const nextOffer = offers.find((o) => o.index >= hints);
  const levelHelp = LEVELS.find((l) => l.id === lesson.level)?.help;
  const run = check?.run ?? null;
  const quality = check?.quality ?? null;
  const verify = onVerify;

  return (
    <aside class={`lesson-panel${wide ? ' wide' : ''}`} data-origin="app" aria-label="Fiche de la leçon" {...tap.root}>
        <div class="palette-head">
          <div class="lesson-title">
            <span class="eyebrow">
              {lessonLabel(lesson)} · {lesson.module}
            </span>
            <strong>{lesson.title}</strong>
          </div>
          {done && <span class="pill ok">réussie</span>}
          <span class="tb-spacer" />
          <button class="btn lesson-wide" aria-label={wide ? 'Réduire la fiche' : 'Agrandir la fiche'} title={wide ? 'Réduire : le graphe reste visible à gauche' : 'Agrandir à tout l’éditeur'} onClick={() => onWide(!wide)}>
            <Icon name={wide ? 'drawer' : 'size'} />
          </button>
          <button class="btn" onClick={tap.guard(onClose)}>
            Fermer
          </button>
        </div>
        <div class="lesson-tabs" role="tablist">
          <button class={tab === 'learn' ? 'active' : ''} onClick={() => setTab('learn')}>
            Comprendre
          </button>
          <button class={tab === 'goals' ? 'active' : ''} onClick={() => setTab('goals')}>
            {lesson.kind === 'predict' ? 'Prédis' : 'Objectifs'}
          </button>
          <button class={tab === 'help' ? 'active' : ''} onClick={() => setTab('help')}>
            Aide
          </button>
        </div>
        <div class="lesson-body">
          {tab === 'learn' && (
            <>
              <p class="situation">{lesson.situation}</p>
              {cards.shown.map((c) => (
                <article key={c.title} class="card">
                  <h4>{c.title}</h4>
                  <RichText text={c.body} />
                </article>
              ))}
              {cards.held > 0 && (
                <p class="muted small held-cards">
                  {cards.held === 1 ? 'Une fiche s’ouvrira' : `${cards.held} fiches s’ouvriront`} après la réussite : la méthode, pour comparer avec ta façon de faire, ou une piste pour aller plus loin.
                </p>
              )}
              <Notions lesson={lesson} />
              <button class="btn primary" onClick={() => setTab('goals')}>
                {lesson.kind === 'predict' ? 'Répondre' : 'Voir les objectifs'}
              </button>
            </>
          )}

          {tab === 'goals' && lesson.predict && <PredictPanel p={lesson.predict} remember={lesson.remember} next={next} onPassed={onPassed} onNext={onNext} onClose={onClose} />}

          {tab === 'goals' && !lesson.predict && (
            <>
              <p class="situation">{lesson.situation}</p>
              {midway && (
                <p class="eyebrow">
                  En cours : {milestoneName(lesson, lesson.atMilestone ?? 0)}, {durationLabel(milestoneMinutes(lesson)[lesson.atMilestone ?? 0] ?? 0)}
                </p>
              )}
              <ol class="objectives">
                {lesson.objectives.map((o) => (
                  <li key={o}>{richInline(o)}</li>
                ))}
              </ol>
              <button class="btn primary big" onClick={verify}>
                Vérifier
              </button>
              {run && (
                <RunResult run={run} onShow={(s) => onFocusNode(s.graphId, s.nodeId, s.classId)} />
              )}
              {run?.passed && midway && (
                <div class="success">
                  <strong>Jalon réussi.</strong>
                  <p>Le cahier du {milestoneName(lesson, lesson.atMilestone ?? 0)} est ouvert dans la fiche : c’est la suite du projet, à construire sur ce que tu as déjà fait.</p>
                </div>
              )}
              {run?.passed && !midway && (
                <div class="success">
                  <strong>{lesson.kind === 'debug' ? 'Réparé !' : lesson.kind === 'complete' || lesson.kind === 'refactor' ? 'Exercice réussi.' : lesson.milestones ? 'Projet réussi.' : 'Leçon réussie.'}</strong>
                  <p>
                    <span class="eyebrow">À retenir</span> {lesson.remember}
                  </p>
                  {lesson.challenge && (
                    <p>
                      <span class="eyebrow">Défi</span> {lesson.challenge}
                    </p>
                  )}
                  {next && (
                    <button class="btn primary" onClick={onNext}>
                      Suivant : {lessonLabel(next)} · {next.title}
                    </button>
                  )}
                </div>
              )}
              {run?.passed && quality && (
                <QualityReview
                  lesson={lesson}
                  quality={quality}
                  onFocus={(a) => onFocusNode(a.graphId, a.nodeId, a.classId)}
                  onOpenSolution={onOpenSolution}
                  onOpenAlternative={onOpenAlternative}
                />
              )}
            </>
          )}

          {tab === 'help' && (
            <>
              {levelHelp && lesson.kind !== 'predict' && <p class="muted small help-rule">{levelHelp}</p>}
              {hypothesis && <HypothesisCard note={hypothesis} />}
              {shown.map((o) => (
                <article key={o.kind} class="card hint-card">
                  <h4>{HELP_TITLE[o.kind]}</h4>
                  <p>{lesson.hints[o.index]}</p>
                </article>
              ))}
              {hints >= 3 && lesson.kind !== 'predict' && (
                <button class="btn primary" onClick={onOpenSolution}>
                  Ouvrir la solution dans l’éditeur
                </button>
              )}
              {nextOffer && !nextOffer.available && (
                <p class="note">
                  {HELP_SUBJECT[nextOffer.kind]} s’ouvre {nextOffer.locked}. Le résultat de Vérifier dit ce qui manque, et « Montre-moi » où ça coince.
                </p>
              )}
              {nextOffer?.available &&
                (nextOffer.kind === 'hint' && asksHypothesis(lesson) && !hypothesis && onHypothesis ? (
                  <HypothesisAsk onChoose={onHypothesis} />
                ) : (
                  <button class="btn" onClick={() => onHint(nextOffer.index + 1)}>
                    {HELP_BUTTON[nextOffer.kind]}
                  </button>
                ))}
              {!nextOffer && offers.length === 0 && <p class="note">Pas d’aide à ce niveau : le cahier des charges et Vérifier suffisent.</p>}
              <div class="reset-zone">
                <button
                  class="btn danger"
                  onClick={() =>
                    openOverlay({
                      kind: 'confirm',
                      title: 'Recommencer la leçon ?',
                      text: 'Ton travail sur cette leçon sera remplacé par le projet de départ.',
                      confirmLabel: 'Recommencer',
                      onConfirm: onReset,
                    })
                  }
                >
                  Recommencer la leçon
                </button>
              </div>
            </>
          )}
        </div>
    </aside>
  );
}

/** "Prédis" exercises: choose an answer, then see the explanation. */
function PredictPanel({
  p,
  remember,
  next,
  onPassed,
  onNext,
  onClose,
}: { p: Prediction; remember: string; next?: Lesson; onPassed: () => void; onNext: () => void; onClose: () => void }) {
  const [choice, setChoice] = useState<number | null>(null);
  const right = choice === p.answer;
  return (
    <>
      <p class="situation">{p.question}</p>
      <div class="options">
        {p.options.map((o, i) => (
          <button
            key={o}
            class={`option${choice === i ? (right ? ' ok' : ' ko') : ''}${choice !== null && i === p.answer ? ' answer' : ''}`}
            disabled={right}
            onClick={() => {
              setChoice(i);
              haptic(i === p.answer ? 'success' : 'fail');
              if (i === p.answer) onPassed();
            }}
          >
            {o}
          </button>
        ))}
      </div>
      {choice !== null && !right && <p class="error-text">Pas tout à fait. Relis le graphe, ou ouvre l’onglet Aide, et réessaie.</p>}
      {right && (
        <div class="success">
          <strong>Bien vu.</strong>
          <p>{p.explanation}</p>
          <p>
            <span class="eyebrow">À retenir</span> {remember}
          </p>
          <p class="muted small">Ferme ce panneau et lance ▶ Play : l’Output Log montre l’ordre réel.</p>
          <div class="row-buttons flush">
            <button class="btn" onClick={onClose}>
              Fermer et lancer Play
            </button>
            {next && (
              <button class="btn primary" onClick={onNext}>
                Suivant : {lessonLabel(next)} · {next.title}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

