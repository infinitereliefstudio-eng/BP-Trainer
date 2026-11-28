/**
 * The end of a step (UI-3, V7.87): after a passed Vérifier, a moment of its
 * own instead of the list of the Objectifs tab. A short account (objectives,
 * help used, what is left to look at in the build), « À retenir »,
 * « Le refaire dans UE5 » when the step has it, and two ways on: the next
 * step, or back to one's own graph. The detail stays in the sheet.
 */
import type { FinishSummary } from '@core/lessons/finish';
import { lessonLabel, type Lesson } from '@core/lessons/types';
import type { Verdict } from '@core/quality/review';
import { Icon } from '../widgets/icons';
import { useOwnTap } from '../widgets/useOwnTap';
import { RichText } from './RichText';

interface Props {
  summary: FinishSummary;
  verdict?: Verdict;
  /** The next step of the path; none in a practice or at the end of the path. */
  next?: Lesson;
  /** A practice of the « À retravailler » queue: it ends back at the queue. */
  practice: boolean;
  onNext: () => void;
  /** Back to the editor, on one's own graph. */
  onReview: () => void;
  /** The lesson sheet on Objectifs: every check, the full account of the build, other ways. */
  onDetails: () => void;
  /** A milestone passed: the sheet on the next milestone's brief. */
  onNextMilestone: () => void;
  onQueue: () => void;
  onHome: () => void;
}

export function FinishScreen({ summary, verdict, next, practice, onNext, onReview, onDetails, onNextMilestone, onQueue, onHome }: Props) {
  const tap = useOwnTap();
  const s = summary;
  return (
    <div class="sheet-backdrop finish-backdrop" {...tap.root}>
      <div class="dialog finish" data-origin="app" role="dialog" aria-label={s.title}>
        <div class="finish-head">
          <span class="finish-badge">
            <Icon name="check" />
          </span>
          <h2>{s.title}</h2>
        </div>
        <div class="finish-body">
        <div class="finish-sum">
        <ul class="finish-facts">
          <li>
            <Icon name="check" /> {s.objectives}
          </li>
          <li>
            <Icon name="cap" /> {s.help}
          </li>
          <li>
            <Icon name="step" /> {s.tries}
          </li>
        </ul>
        {verdict && !s.midway && (
          <div class={`verdict stars-${verdict.stars}`}>
            <span class="stars" role="img" aria-label={`${verdict.stars} sur 3`}>
              {'★'.repeat(verdict.stars)}
              <span class="off">{'★'.repeat(3 - verdict.stars)}</span>
            </span>
            <strong>{verdict.title}</strong>
          </div>
        )}
        {s.toLookAt.length > 0 && !s.midway && (
          <div class="finish-look">
            <p class="eyebrow finish-look-head">À regarder dans le bilan</p>
            {s.toLookAt.map((t) => (
              <div key={t} class="result warn">
                <span class="r-icon">!</span>
                <span>{t}</span>
              </div>
            ))}
          </div>
        )}
        </div>
        <div class="finish-keep">
        {s.midway ? (
          <div class="success">
            <p>
              La suite du projet s’ouvre : <strong>{s.nextMilestone}</strong>. Son cahier est dans la fiche, à construire sur ce que tu as déjà fait.
            </p>
          </div>
        ) : (
          s.remember && (
            <div class="success">
              <p>
                <span class="eyebrow">À retenir</span> {s.remember}
              </p>
              {s.challenge && (
                <p>
                  <span class="eyebrow">Défi</span> {s.challenge}
                </p>
              )}
            </div>
          )
        )}
        {s.redo && (
          <details class="finish-redo">
            <summary>{s.redo.title}</summary>
            <RichText text={s.redo.body} />
          </details>
        )}
        </div>
        </div>
        <div class="finish-actions">
          <button class="btn" onClick={tap.guard(onReview)}>
            Revoir ma solution
          </button>
          {!s.midway && (
            <button class="btn" onClick={tap.guard(onDetails)}>
              Bilan détaillé
            </button>
          )}
          <span class="tb-spacer" />
          </div>
        <div class="finish-keep">
        {s.midway ? (
            <button class="btn primary" onClick={tap.guard(onNextMilestone)}>
              Lire le jalon suivant
            </button>
          ) : practice ? (
            <button class="btn primary" onClick={tap.guard(onQueue)}>
              Retour à la file
            </button>
          ) : next ? (
            <button class="btn primary finish-next" onClick={tap.guard(onNext)}>
              Étape suivante : {lessonLabel(next)} · {next.title}
            </button>
          ) : (
            <button class="btn primary" onClick={tap.guard(onHome)}>
              Retour à l’accueil
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
