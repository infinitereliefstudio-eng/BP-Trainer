/**
 * Créer › Mes projets: the free-play projects (V7.41), each saved apart. Open, create, import, and per project:
 * rename, copy, export, delete (for good, after a confirmation that names it). A dialog until V7.83, a page of the
 * home screen since UI-2 (V7.84).
 */
import { useEffect, useState } from 'preact/hooks';
import { checkProjectName, projectFileName } from '@core/projects/list';
import { saveFile } from '@storage/shareFile';
import { pickProjectFile } from '@storage/persistence';
import {
  createProject,
  deleteProject,
  duplicateProject,
  importProject,
  listProjects,
  nextProjectName,
  type ProjectEntry,
  renameProject,
} from '@storage/projects';
import { ConfirmDialog, PromptDialog } from '../overlays/Dialogs';
import { Icon } from '../widgets/icons';

interface Props {
  /** The project opened last, shown first. */
  lastId?: string;
  onOpen: (id: string) => void;
}

/** « Third Person », or « Third Person 2 »… if taken. */
const uniqueThirdPerson = (list: { name: string }[]) => {
  let n = 'Third Person';
  for (let i = 2; list.some((e) => e.name === n); i++) n = `Third Person ${i}`;
  return n;
};

type Ask = { kind: 'new'; initial: string; template?: 'starter' | 'thirdPerson' } | { kind: 'rename'; entry: ProjectEntry } | { kind: 'delete'; entry: ProjectEntry };

const when = (t: number) =>
  t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', ' à') : 'date inconnue';

export function ProjectsPage({ lastId, onOpen }: Props) {
  const [list, setList] = useState<ProjectEntry[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [actions, setActions] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);

  const refresh = () =>
    listProjects().then(
      (l) => {
        setList(l);
        setFailed(null);
      },
      (e: Error) => setFailed(e.message),
    );
  useEffect(() => {
    refresh();
  }, []);

  const report = (e: Error) => setMessage({ text: e.message, error: true });
  const ordered = list ? [...list.filter((e) => e.id === lastId), ...list.filter((e) => e.id !== lastId)] : [];

  const importOne = () =>
    pickProjectFile()
      .then(async (p) => {
        // Saved as the file has it: opening it will say if the simulation rules changed since (V7.44).
        if (!p || !list) return;
        const { name } = await importProject(p, list);
        setMessage({ text: `Projet « ${name} » ajouté à la liste.` });
        await refresh();
      })
      .catch(report);

  const copy = (entry: ProjectEntry) =>
    list &&
    duplicateProject(entry, list)
      .then(async ({ name }) => {
        setMessage({ text: `Copie créée : « ${name} ».` });
        setActions(null);
        await refresh();
      })
      .catch(report);

  const exportOne = (entry: ProjectEntry) =>
    saveFile(projectFileName(entry.name), entry.text).then(
      (how) => setMessage({ text: how === 'shared' ? 'Fichier prêt : choisis où l’enregistrer.' : `Fichier téléchargé : ${projectFileName(entry.name)}.` }),
      report,
    );

  return (
    <main class="home-path projects-page">
      <p class="muted small">La simulation libre : tes projets à toi, chacun enregistré à part sur cet appareil.</p>
      <div class="projects-actions">
        <button class="btn primary projects-btn" disabled={!list} onClick={() => list && setAsk({ kind: 'new', initial: nextProjectName(list) })}>
          Nouveau projet
        </button>
        <button
          class="btn projects-btn"
          disabled={!list}
          title="Comme New Project › Games › Third Person dans UE : un Character avec Spring Arm et Camera, bouger, regarder, sauter"
          onClick={() => list && setAsk({ kind: 'new', initial: uniqueThirdPerson(list), template: 'thirdPerson' })}
        >
          Third Person
        </button>
        <button class="btn projects-btn" disabled={!list} onClick={importOne}>
          Importer un fichier
        </button>
      </div>
      {failed && <p class="error-text">Liste illisible : {failed}</p>}
      {list && list.length === 0 && <p class="muted">Aucun projet pour l’instant : crée le premier.</p>}
      <ul class="projects-list">
        {ordered.map((entry) => (
          <li key={entry.id} class={`project-item${entry.damaged ? ' damaged' : ''}`}>
            <div class="project-row">
              <button class="project-open" onClick={() => onOpen(entry.id)}>
                <span class="project-name">{entry.name}</span>
                <span class="project-meta">
                  {entry.damaged
                    ? `Illisible (${entry.damaged})`
                    : `${entry.blueprints} Blueprint${entry.blueprints > 1 ? 's' : ''} · modifié ${when(entry.updatedAt)}`}
                  {entry.id === lastId && ' · ouvert en dernier'}
                </span>
              </button>
              <button
                class="btn project-more"
                aria-label={`Actions sur ${entry.name}`}
                aria-expanded={actions === entry.id}
                onClick={() => setActions(actions === entry.id ? null : entry.id)}
              >
                <Icon name="more" />
              </button>
            </div>
            {actions === entry.id && (
              <div class="project-tools">
                <button class="btn project-tool" disabled={!!entry.damaged} onClick={() => setAsk({ kind: 'rename', entry })}>
                  Renommer
                </button>
                <button class="btn project-tool" disabled={!!entry.damaged} onClick={() => copy(entry)}>
                  Dupliquer
                </button>
                <button class="btn project-tool" onClick={() => exportOne(entry)}>
                  Exporter
                </button>
                <button class="btn danger project-tool" onClick={() => setAsk({ kind: 'delete', entry })}>
                  Supprimer
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {message && <p class={message.error ? 'error-text' : 'note'}>{message.text}</p>}
      {ask?.kind === 'new' && list && (
        <PromptDialog
          title="Nouveau projet"
          initial={ask.initial}
          confirmLabel="Créer"
          onSubmit={(v) => {
            const checked = checkProjectName(
              v,
              list.map((e) => e.name),
            );
            if ('error' in checked) return checked.error;
            createProject(checked.name, ask.template).then(onOpen, report);
            return null;
          }}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'rename' && list && (
        <PromptDialog
          title="Renommer le projet"
          initial={ask.entry.name}
          confirmLabel="Renommer"
          onSubmit={(v) => {
            const checked = checkProjectName(
              v,
              list.filter((e) => e.id !== ask.entry.id).map((e) => e.name),
            );
            if ('error' in checked) return checked.error;
            renameProject(ask.entry, checked.name, list)
              .then((error) => {
                if (error) return setMessage({ text: error, error: true });
                setActions(null);
                return refresh();
              })
              .catch(report);
            return null;
          }}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'delete' && (
        <ConfirmDialog
          title={`Supprimer « ${ask.entry.name} » ?`}
          text="Le projet sera effacé de cet appareil, sans retour possible. Exporte-le d’abord si tu veux en garder une copie."
          confirmLabel="Supprimer"
          onConfirm={() =>
            deleteProject(ask.entry)
              .then(() => {
                setMessage({ text: `Projet « ${ask.entry.name} » supprimé.` });
                setActions(null);
                return refresh();
              })
              .catch(report)
          }
          onClose={() => setAsk(null)}
        />
      )}
    </main>
  );
}
