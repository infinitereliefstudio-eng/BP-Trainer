/** The result of a Vérifier in the lesson sheet: each check, the notions aimed at, where it stopped (« Montre-moi »). */
import { useMemo } from 'preact/hooks';
import { whereItStopped } from '@core/explain/stops';
import type { LessonRun } from '@core/lessons/runner';
import { Icon } from '../widgets/icons';

export function RunResult({ run, onShow }: { run: LessonRun; onShow: (s: { graphId: string; nodeId: string; classId: string }) => void }) {
  const stops = useMemo(() => (!run.passed && run.sim ? whereItStopped(run.sim.project, run.sim) : []), [run]);
  if (run.compileErrors.length) {
    return (
      <div class="results">
        <p class="error-text">La compilation a échoué : corrige ces erreurs d’abord.</p>
        {run.compileErrors.map((m, i) => (
          <div key={i} class="result ko">
            <span class="r-icon">
              <Icon name="close" />
            </span>
            <span>{m.text}</span>
          </div>
        ))}
      </div>
    );
  }
  const required = run.results.filter((r) => !r.check.notion);
  const notions = run.results.filter((r) => r.check.notion);
  return (
    <div class="results">
      {required.map((r) => (
        <div key={r.check.id} class={`result ${r.ok ? 'ok' : 'ko'}`}>
          <span class="r-icon">
            <Icon name={r.ok ? 'check' : 'close'} />
          </span>
          <span>
            {r.check.label}
            {!r.ok && r.reason && <span class="r-why">{r.reason}</span>}
          </span>
        </div>
      ))}
      {notions.length > 0 && (
        <>
          <p class="eyebrow results-head">Notion visée · ne bloque pas la réussite</p>
          {notions.map((r) => (
            <div key={r.check.id} class={`result notion ${r.ok ? 'ok' : 'skipped'}`}>
              <span class="r-icon">{r.ok ? '✓' : '○'}</span>
              <span>
                {r.check.label}
                {!r.ok && r.reason && <span class="r-why">{r.reason}</span>}
              </span>
            </div>
          ))}
        </>
      )}
      {run.notes.map((n) => (
        <p key={n} class="note">
          {n}
        </p>
      ))}
      {stops.length > 0 && (
        <div class="stops">
          <p class="eyebrow results-head">Où ça coince</p>
          {stops.map((st) => (
            <div key={`${st.graphId}:${st.nodeId}`} class={`stop ${st.kind}`}>
              <span class="stop-text">{st.text}</span>
              <button class="btn small-btn" onClick={() => onShow(st)}>
                Montre-moi
              </button>
            </div>
          ))}
        </div>
      )}
      {!run.passed && run.results.some((r) => !r.ok) && (
        <p class="muted small">
          Pour aller plus loin, touche le nœud qui aurait dû agir, puis Details › « Pourquoi ce nœud ne s’est pas exécuté ? » : la réponse s’appuie sur
          cette vérification.
        </p>
      )}
    </div>
  );
}

