/**
 * The graph tabs of the Blueprint editor, on their own row under the toolbar
 * as in UE 5.8 (UI-5, V7.88, Tristan's choice of 28 November 2026): Viewport
 * (a Widget Blueprint: Designer), Construction Script, the event graphs, and
 * each function or macro graph opened, which keeps its tab, with its cross,
 * until it is closed.
 *
 * At the finger (V7.90, T1): each tab takes the row's whole height; the cross is on the tab shown only, and wider,
 * so that a tab is not closed while opening it; a long press on a function tab (UE: a right click) offers to close
 * it, or the others.
 */
import { familyOf } from '@core/model/project';
import { ensureConstructionScript } from '@core/operations/constructionOps';
import { useStore } from '../hooks';
import { Icon, type IconName } from '../widgets/icons';

interface Props {
  playing: boolean;
  viewport: boolean;
  onViewport: () => void;
  onGraph: () => void;
  /** Function and macro graphs opened in this Blueprint, in the order they were opened. */
  opened: string[];
  onClose: (graphId: string) => void;
  /** A long press (or a right click) on a function tab: its menu, at the screen point. */
  onTabMenu?: (graphId: string, x: number, y: number) => void;
}

export function GraphTabs({ playing, viewport, onViewport, onGraph, opened, onClose, onTabMenu }: Props) {
  const store = useStore();
  const cls = store.cls;
  const family = familyOf(cls.parent);
  const construction = cls.graphs.find((g) => g.kind === 'construction');
  const events = cls.graphs.filter((g) => g.kind === 'event');
  const current = store.graph;
  // The graph open now always has its tab, even before it is recorded among the opened ones.
  const ids = current.kind === 'function' && !opened.includes(current.id) ? [...opened, current.id] : opened;
  const others = ids.map((id) => cls.graphs.find((g) => g.id === id)).filter((g) => g && g.kind !== 'event' && g.kind !== 'construction');
  const tab = (key: string, label: string, icon: IconName, active: boolean, onClick: () => void, close?: () => void, disabled?: boolean) => (
    <div key={key} class={`tab gtab${active ? ' active' : ''}`}>
      <button
        role="tab"
        class="gtab-main"
        aria-selected={active}
        disabled={disabled}
        onClick={onClick}
        onContextMenu={
          close && onTabMenu
            ? (e) => {
                e.preventDefault();
                onTabMenu(key, e.clientX, e.clientY);
              }
            : undefined
        }
      >
        <Icon name={icon} size="1.05em" />
        {label}
      </button>
      {close && active && (
        <button class="gtab-close" aria-label={`Fermer ${label}`} onClick={close}>
          <Icon name="close" size="0.95em" />
        </button>
      )}
    </div>
  );
  return (
    <div class="tabs graph-tabs" role="tablist">
      {family === 'widget' && tab('designer', 'Designer', 'grid', viewport, onViewport, undefined, playing)}
      {family === 'actor' && tab('viewport', 'Viewport', 'cube', viewport, onViewport, undefined, playing)}
      {family === 'actor' &&
        tab('construction', 'Construction Script', 'function', current.kind === 'construction' && !viewport, () => {
          onGraph();
          // Every Blueprint has one in UE; here it is created the first time it is opened.
          const g = construction ?? store.apply('Ouvrir le Construction Script', (c) => ensureConstructionScript(c));
          store.openGraph(g.id);
        })}
      {events.map((g) =>
        tab(g.id, g.name === 'EventGraph' ? 'Event Graph' : g.name, 'graph', current.id === g.id && !viewport, () => {
          onGraph();
          if (current.id !== g.id) store.openGraph(g.id);
        }),
      )}
      {others.map(
        (g) =>
          g &&
          tab(
            g.id,
            g.name,
            'function',
            current.id === g.id && !viewport,
            () => {
              onGraph();
              if (current.id !== g.id) store.openGraph(g.id);
            },
            () => onClose(g.id),
          ),
      )}
    </div>
  );
}
