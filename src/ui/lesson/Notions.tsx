/** The notions of a step, as chips in the lesson sheet. */
import { useState } from 'preact/hooks';
import { lessonLabel, type Lesson } from '@core/lessons/types';
import { firstSeen, notionHelp } from '@core/reference/glossary';

export /** The lesson's notions as chips: touch one for what it is, when to use it and its trap. */
function Notions({ lesson }: { lesson: Lesson }) {
  const [open, setOpen] = useState<string | null>(null);
  const help = open ? notionHelp(open) : undefined;
  const seen = open ? firstSeen(open, lesson) : undefined;
  return (
    <section class="notions">
      <p class="eyebrow">Notions à connaître · touche pour une explication</p>
      <div class="notion-chips">
        {lesson.notions.map((n) => (
          <button key={n} class={`notion-chip${open === n ? ' active' : ''}${firstSeen(n, lesson) ? '' : ' new'}`} onClick={() => setOpen(open === n ? null : n)}>
            {n}
            {!firstSeen(n, lesson) && <span class="chip-new">nouveau</span>}
          </button>
        ))}
      </div>
      {open && help && (
        <article class="card notion-card">
          <h4>{help.title}</h4>
          <p>{help.what}</p>
          {help.when && (
            <p>
              <strong>Quand s’en servir.</strong> {help.when}
            </p>
          )}
          {help.trap && (
            <p>
              <strong>Piège.</strong> {help.trap}
            </p>
          )}
          {help.pattern && (
            <p class="pattern">
              {help.pattern.split(' → ').map((step, i) => (
                <>
                  {i > 0 && <span class="arrow">→</span>}
                  <span class="node-pill">{step}</span>
                </>
              ))}
            </p>
          )}
          {seen && (
            <p class="muted small">
              Déjà rencontrée dans {lessonLabel(seen)} · {seen.title} : {seen.remember}
            </p>
          )}
        </article>
      )}
    </section>
  );
}
