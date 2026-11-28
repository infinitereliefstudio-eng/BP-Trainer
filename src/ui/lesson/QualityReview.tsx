/** The account of a passed step's build (« Bilan de ta solution »), in the lesson sheet. */
import type { Lesson } from '@core/lessons/types';
import type { QualityParts, Verdict } from '@core/quality/review';

/** What is looked at once the lesson works: never blocking. */
export interface Quality extends QualityParts {
  verdict: Verdict;
}

/** After success: does it hold elsewhere, is it well built, how else could it be done. */
export function QualityReview({
  lesson,
  quality,
  onFocus,
  onOpenAlternative,
  onOpenSolution,
}: {
  lesson: Lesson;
  quality: Quality;
  onFocus: (a: { graphId: string; nodeId: string; classId: string }) => void;
  onOpenAlternative: (index: number) => void;
  onOpenSolution: () => void;
}) {
  const { robustness, advice, size, avoided, verdict } = quality;
  const alternatives = lesson.alternatives ?? [];
  // Sizes leave out what the lesson gave, when the solution only adds to it.
  const given = size && size.reference > size.given && size.mine > size.given ? size.given : 0;
  return (
    <div class="quality">
      <h4>Bilan de ta solution</h4>
      <div class={`verdict stars-${verdict.stars}`}>
        <span class="stars" role="img" aria-label={`${verdict.stars} sur 3`}>
          {'★'.repeat(verdict.stars)}
          <span class="off">{'★'.repeat(3 - verdict.stars)}</span>
        </span>
        <strong>{verdict.title}</strong>
      </div>
      <div class="points">
        {verdict.points.map((pt) => (
          <div key={pt.text} class={`result ${pt.ok ? 'ok' : 'warn'}`}>
            <span class="r-icon">{pt.ok ? '✓' : '!'}</span>
            <span>{pt.text}</span>
          </div>
        ))}
      </div>
      <p class="muted small">La leçon est réussie quoi qu’il arrive. Ce bilan compare ta solution aux solutions connues et regarde comment elle est construite : le détail est ci-dessous.</p>
      {size && (
        <section class="q-section">
          <p class="eyebrow">Taille du graphe</p>
          <div class="size-bars">
            <SizeBar label="Ta solution" value={size.mine - given} max={Math.max(size.mine, size.reference) - given} heavy={size.verdict === 'heavy'} />
            <SizeBar label={size.closest === 'la solution de référence' ? 'Référence' : size.closest} value={size.reference - given} max={Math.max(size.mine, size.reference) - given} />
          </div>
          <p class="muted small">
            {given > 0 ? 'Nœuds ajoutés au projet de départ. ' : 'Nombre de nœuds. '}
            {size.mine < size.smallest
              ? 'Tu fais plus court que toutes les solutions connues : vérifie surtout « Et si… », la plus courte n’est pas toujours la plus solide.'
              : size.verdict === 'compact'
                ? 'Rien de trop.'
                : size.verdict === 'close'
                  ? 'Un peu plus que nécessaire, sans gravité.'
                  : 'Nettement plus que nécessaire : il existe une construction plus directe.'}
          </p>
          {size.extra.length > 0 && (
            <p class="small">
              En plus chez toi : {size.extra.map((e) => `${e.count} × ${e.title}`).join(', ')}.
            </p>
          )}
          {size.verdict !== 'compact' && (
            <button class="btn" onClick={onOpenSolution}>
              Comparer avec la solution de référence
            </button>
          )}
        </section>
      )}
      {avoided.length > 0 && (
        <section class="q-section">
          <p class="eyebrow">Pas le meilleur outil ici</p>
          {avoided.map((h) => (
            <article key={h.avoid.label} class="card advice-card">
              <h4>{h.avoid.label}</h4>
              <p>{h.avoid.why}</p>
              <button class="btn" onClick={() => onFocus(h)}>
                Voir le nœud
              </button>
            </article>
          ))}
        </section>
      )}
      {robustness.length > 0 && (
        <section class="q-section">
          <p class="eyebrow">Et si…</p>
          {robustness.map((r) => (
            <div key={r.case.id} class={`result ${r.ok ? 'ok' : 'warn'}`}>
              <span class="r-icon">{r.ok ? '✓' : '!'}</span>
              <span>
                {r.ok ? 'Marche aussi si ' : 'Ne marche pas si '}
                {r.case.label}
                {!r.ok && (
                  <span class="r-why">
                    {r.reason} {r.case.advice}
                  </span>
                )}
              </span>
            </div>
          ))}
        </section>
      )}
      {advice.length > 0 && (
        <section class="q-section">
          <p class="eyebrow">Conseils de construction</p>
          {advice.map((a, i) => (
            <article key={i} class="card advice-card">
              <h4>
                {a.title} <span class="muted small">· {a.className}</span>
              </h4>
              <p>{a.text}</p>
              <button class="btn" onClick={() => onFocus(a)}>
                Voir le nœud
              </button>
            </article>
          ))}
        </section>
      )}
      {alternatives.length > 0 && (
        <section class="q-section">
          <p class="eyebrow">Une autre façon de faire</p>
          {alternatives.map((alt, i) => (
            <article key={alt.title} class="card alt-card">
              <h4>{alt.title}</h4>
              <p>
                <strong>Ce qu’elle gagne.</strong> {alt.gains}
              </p>
              <p>
                <strong>Ce qu’elle perd.</strong> {alt.loses}
              </p>
              <button class="btn" onClick={() => onOpenAlternative(i)}>
                Ouvrir ce graphe
              </button>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

function SizeBar({ label, value, max, heavy }: { label: string; value: number; max: number; heavy?: boolean }) {
  return (
    <div class="size-row">
      <span class="size-label">{label}</span>
      <span class="size-track">
        <span class={`size-fill${heavy ? ' heavy' : ''}`} style={{ width: `${max > 0 ? Math.max(4, (value / max) * 100) : 4}%` }} />
      </span>
      <span class="size-num">{value}</span>
    </div>
  );
}

