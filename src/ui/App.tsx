/**
 * Editor shell for one workspace, laid out like UE: tabs for the level and
 * each open Blueprint, the toolbar of the editor shown, the graph or the
 * level, drawers named and placed as UE's panels (Components and My
 * Blueprint on the left, Details on the right), the bottom bar (Content
 * Drawer, Compiler Results, Output Log), Play and the lesson panel.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { compileClass } from '@core/compiler/validate';
import { diagnose } from '@core/explain/hypothesis';
import { checkOutcome } from '@core/lessons/outcome';
import type { CheckOutcome } from '@core/progress/attempts';
import { runLesson, runRobustness } from '@core/lessons/runner';
import { newAdvice } from '@core/quality/lessonAdvice';
import { avoidHits, sizeReport, verdict } from '@core/quality/review';
import { lessonLabel, type Lesson } from '@core/lessons/types';
import { familyOf, levelOf, MAIN_START_ID } from '@core/model/project';
import { addNode } from '@core/operations/graphOps';
import { placeActor } from '@core/operations/levelOps';
import type { Simulation } from '@core/runtime/simulation';
import type { Value } from '@core/types/values';
import { GraphCanvas, type CanvasRequests, type GraphCanvasHandle } from '@editor/GraphCanvas';
import { haptic } from '@editor/haptics';
import { PlaySession } from '@editor/world/playSession';
import type { WorldRequests } from '@editor/world/WorldCanvas';
import { LevelView } from './play/LevelView';
import { ViewportBar } from './editor/ViewportBar';
import { BlueprintViewport } from './editor/BlueprintViewport';
import { viewType } from './viewportSettings';
import type { ViewportHandle, ViewportRequests } from '@editor/viewport/ViewportCanvas';
import { StoreContext, useStore } from './hooks';
import { GoalStrip } from './lesson/GoalStrip';
import { LessonSheet, type LessonCheck, type LessonTab } from './lesson/LessonSheet';
import { FinishScreen } from './lesson/FinishScreen';
import { finishSummary } from '@core/lessons/finish';
import { actorMenu, linkMenu, moreMenu, nodeMenu, pinMenu, placeMenu } from './menus';
import type { Overlay } from './overlayTypes';
import { ContentDrawer } from './content/ContentDrawer';
import { DesignerPanel } from './designer/DesignerPanel';
import { DesignerView, type DesignerHandle } from './designer/DesignerView';
import { ContextMenu } from './overlays/ContextMenu';
import { AdviceDialog } from './overlays/AdviceDialog';
import { ProjectSettings } from './overlays/ProjectSettings';
import { AboutDialog, ConfirmDialog, PromptDialog, ValueDialog } from './overlays/Dialogs';
import { Palette } from './overlays/Palette';
import { TimelineEditor } from './overlays/TimelineEditor';
import { BottomPanel, type BottomTab } from './panels/BottomPanel';
import { DebugPanel } from './panels/DebugPanel';
import { Details } from './panels/Details';
import { MyBlueprint } from './panels/MyBlueprint';
import { DebugBar } from './play/DebugBar';
import { LiveOutliner } from './play/LiveOutliner';
import { LevelOutliner } from './panels/LevelOutliner';
import { PlayControls, PlayOverlay } from './play/PlayOverlay';
import { playOrder, setView3d, view3d } from './playSettings';
import { DocumentTabs } from './editor/DocumentTabs';
import { BottomBar } from './editor/BottomBar';
import { BlueprintToolbar, EdgeHandle, LevelToolbar } from './editor/EditorToolbars';
import { GraphTabs } from './editor/GraphTabs';
import { ONE_SIDE_PANEL, useMedia } from './widgets/useMedia';
import { Icon, SelectionIcon } from './widgets/icons';
import { Toasts } from './widgets/Toasts';
import { type LessonHelp, resetLesson, type Workspace, type WorkspaceRef } from './workspace';
import { origin } from './origins';
import { onUiSettings, pureUe, setPureUe } from './uiSettings';
import { useUeHints } from './ueHints';

interface Props {
  workspace: Workspace & { fresh: boolean };
  lesson?: Lesson;
  /** Set when the workspace shows another way to solve `lesson`: nothing is saved. */
  alternative?: { lesson: Lesson; title: string };
  /** Set when the workspace shows the reference solution of this lesson: nothing is saved. */
  solution?: Lesson;
  lessonDone: boolean;
  /** « Étape suivante »: the next step of the path, or the one to go on with when that one is passed (V7.91). */
  nextLesson?: Lesson;
  onHome: () => void;
  onLessonPassed: () => void;
  onOpen: (ref: WorkspaceRef) => void;
  /** Help used on the lesson so far (hints, solution, first check), kept in the progress. */
  help?: LessonHelp;
  onHelp?: (change: (h: LessonHelp) => LessonHelp) => void;
  /** The lesson was started over: so is its help. */
  onHelpReset?: () => void;
  /** The lesson is redone from scratch (« À retravailler en Blueprint »), apart from its own project. */
  practice?: boolean;
  /** Vérifier was pressed: what it found, for the attempt log. */
  onChecked?: (outcome: CheckOutcome) => void;
  /** Free play: back home, to the list of projects. */
  onProjects?: () => void;
}

export function App(props: Props) {
  return (
    <StoreContext.Provider value={props.workspace.store}>
      <Shell {...props} />
    </StoreContext.Provider>
  );
}

function Shell({ workspace, lesson, alternative, solution, lessonDone, nextLesson, onHome, onLessonPassed, onOpen, help, onHelp, onHelpReset, onChecked, practice, onProjects }: Props) {
  const store = useStore();
  const canvas = useRef<GraphCanvasHandle>(null);
  const [view, setView] = useState<'graph' | 'level'>(lesson && !alternative && !solution ? 'level' : 'graph');
  // The Blueprint editor shows its Viewport (components) instead of a graph, as UE's Viewport tab;
  // a Widget Blueprint shows its Designer there instead.
  const [viewport, setViewport] = useState(familyOf(store.cls.parent) === 'widget');
  const isWidget = familyOf(store.cls.parent) === 'widget';
  const [designerTab, setDesignerTab] = useState<'palette' | 'hierarchy'>('palette');
  /** Set when a node of another Blueprint is shown: it opens on that graph, even a Widget Blueprint. */
  const wantGraph = useRef(false);
  /** The Blueprint editor on a graph (leaving the Viewport). */
  const showGraph = () => {
    setView('graph');
    setViewport(false);
  };
  // Another Blueprint opens on its graph; a Widget Blueprint on its Designer, as in UE.
  useEffect(() => {
    setViewport(familyOf(store.cls.parent) === 'widget' && !wantGraph.current);
    wantGraph.current = false;
  }, [store.classId]);
  // UI-4 (V7.76): a long press on a touch control says what to do in UE; « Vue UE pure » keeps a way out.
  const ueHint = useMemo(() => (text: string) => store.info(text), [store]);
  useUeHints(ueHint);
  const [pure, setPure] = useState(pureUe());
  useEffect(() => onUiSettings(() => setPure(pureUe())), []);
  const [left, setLeft] = useState(false);
  // Blueprint editors open in tabs, as in UE; the one being edited is always among them.
  const [tabs, setTabs] = useState<string[]>(() => [store.classId]);
  useEffect(() => {
    setTabs((t) => (t.includes(store.classId) ? t : [...t, store.classId]));
  }, [store.classId]);
  const openTabs = tabs.filter((id) => store.project.classes.some((c) => c.id === id));
  const [details, setDetails] = useState(false);
  // UI-5 (V7.88): the function graphs opened in each Blueprint keep their tab until it is closed, as in UE.
  const [graphTabs, setGraphTabs] = useState<Record<string, string[]>>({});
  useEffect(() => {
    const g = store.graph;
    if (g.kind !== 'function') return;
    setGraphTabs((t) => ((t[store.classId] ?? []).includes(g.id) ? t : { ...t, [store.classId]: [...(t[store.classId] ?? []), g.id] }));
  }, [store.classId, store.graphId]);
  const closeGraphTab = (graphId: string) => {
    const rest = (graphTabs[store.classId] ?? []).filter((id) => id !== graphId);
    setGraphTabs((t) => ({ ...t, [store.classId]: rest }));
    if (store.graphId !== graphId) return;
    // The tab shown is closed: the last opened one, else the Event Graph.
    const back = rest.at(-1) ?? store.cls.graphs.find((g) => g.kind === 'event')?.id;
    if (back) store.openGraph(back);
  };
  /** Close Other Tabs (V7.90): the function tabs but this one; the graph shown becomes this one. */
  const closeOtherGraphTabs = (graphId: string) => {
    setGraphTabs((t) => ({ ...t, [store.classId]: [graphId] }));
    if (store.graphId !== graphId) store.openGraph(graphId);
  };
  // The level editor's right drawer: UE's Outliner and Details, one tab each on a phone.
  const [levelPanel, setLevelPanel] = useState<'outliner' | 'details'>('outliner');
  const [centerOn, setCenterOn] = useState<{ id: string; n: number } | undefined>(undefined);
  const [bottom, setBottom] = useState<false | BottomTab>(false);
  // Find References: the search Find Results opens with (a new one remounts the tab).
  const [find, setFind] = useState<{ query?: string; n: number }>({ n: 0 });
  const openFind = (query?: string) => {
    setFind((f) => ({ query, n: f.n + 1 }));
    setBottom('find');
  };
  const [selectionMode, setSelectionMode] = useState(false);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [session, setSession] = useState<PlaySession | null>(null);
  const [lastRun, setLastRun] = useState<Simulation | undefined>(undefined);
  const [check, setCheck] = useState<LessonCheck | null>(null);
  const scratch = !!alternative || !!solution;
  // UI-3 (V7.86): the lesson sheet is a panel at the right of the editor, apart from the modal layers, so the
  // palette, a menu or a dialog open over it without closing it. `n` remounts it on the tab asked for.
  const [sheet, setSheet] = useState<{ tab?: LessonTab; n: number } | null>(null);
  const [sheetWide, setSheetWide] = useState(false);
  // V7.90 (F1): on a phone, one side panel at a time. My Blueprint open puts the sheet aside (hidden, not closed:
  // its tab and scroll are kept), and it comes back when My Blueprint closes; opening the sheet closes My Blueprint.
  const oneSide = useMedia(ONE_SIDE_PANEL);
  const sheetParked = !!sheet && left && oneSide;
  const openSheet = (tab?: LessonTab) => {
    setDetails(false);
    if (oneSide) setLeft(false);
    setSheet((s) => ({ tab, n: (s?.n ?? 0) + 1 }));
  };
  const closeSheet = () => {
    setSheet(null);
    setSheetWide(false);
  };

  useEffect(() => {
    if (lesson && workspace.fresh && !scratch) openSheet();
  }, []);
  useEffect(() => () => session?.dispose(), [session]);

  // Keep the screen on while a game runs (the phone would sleep during a long Play).
  useEffect(() => {
    if (!session) return;
    type Lock = { release(): Promise<void> };
    const wl = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<Lock> } }).wakeLock;
    if (!wl) return;
    let lock: Lock | undefined;
    let over = false;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      wl.request('screen')
        .then((l) => {
          if (over) l.release().catch(() => undefined);
          else lock = l;
        })
        .catch(() => undefined);
    };
    take();
    // The lock is dropped when the app goes to the background: take it again on return.
    document.addEventListener('visibilitychange', take);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', take);
      lock?.release().catch(() => undefined);
    };
  }, [session]);

  /** Run the lesson's checks on the project as it is; returns whether it passed. */
  const verify = (): boolean => {
    if (!lesson) return false;
    store.commit();
    const project = structuredClone(store.project);
    const run = runLesson(lesson, project);
    let quality: LessonCheck['quality'] = null;
    if (run.passed) {
      const parts = { robustness: runRobustness(lesson, project), advice: newAdvice(lesson, project), size: sizeReport(lesson, project), avoided: avoidHits(lesson, project) };
      quality = { ...parts, verdict: verdict(run, parts) };
    }
    setCheck({ run, quality });
    onChecked?.(checkOutcome(run));
    onHelp?.((h) => ({ ...h, tried: true, fails: run.passed ? h.fails : (h.fails ?? 0) + 1 }));
    if (run.sim) setLastRun(run.sim);
    haptic(run.passed ? 'success' : 'fail');
    if (run.passed) {
      onLessonPassed();
      // UI-3 (V7.87): a passed step gets its end screen; the sheet, if open, shows the results under it.
      setOverlay({ kind: 'finish', verdict: quality?.verdict, run, hints: help?.hints ?? 0, fails: help?.fails ?? 0 });
      if (sheet) setSheet((s) => ({ tab: 'goals', n: (s?.n ?? 0) + 1 }));
    }
    return run.passed;
  };

  const openDetails = () => {
    setLevelPanel('details');
    setDetails(true);
    setLeft(false);
    // Details and the lesson sheet share the right of the editor, as one panel at a time.
    setSheet(null);
  };

  const openClass = (classId: string) => {
    store.openClass(classId);
    showGraph();
  };

  const graphRequests: CanvasRequests = useMemo(
    () => ({
      openPalette: (req) => setOverlay({ kind: 'palette', req }),
      openNodeMenu: (nodeId, sx, sy) => setOverlay({ kind: 'menu', sx, sy, items: nodeMenu(store, nodeId, openDetails, openFind) }),
      openPinMenu: (ref, spec, sx, sy) => setOverlay({ kind: 'menu', sx, sy, title: spec.name || 'Pin', items: pinMenu(store, ref, spec) }),
      openLinkMenu: (linkId, sx, sy) => setOverlay({ kind: 'menu', sx, sy, items: linkMenu(store, linkId) }),
      editValue: (nodeId, spec) => setOverlay({ kind: 'value', nodeId, spec }),
      openDetails,
      openTimeline: (nodeId) => setOverlay({ kind: 'timeline', nodeId }),
    }),
    [store],
  );

  const viewportCanvas = useRef<ViewportHandle>(null);
  const designerView = useRef<DesignerHandle>(null);
  const viewportRequests: ViewportRequests = useMemo(
    () => ({
      openDetails,
      inherited: (name, owner) => store.info(`${name} vient de ${owner} : ouvre ${owner} pour le modifier.`),
    }),
    [store],
  );

  const worldRequests: WorldRequests = useMemo(
    () => ({
      openActorMenu: (id, sx, sy) => setOverlay({ kind: 'menu', sx, sy, items: actorMenu(store, id, openClass) }),
      openPlaceMenu: (world, sx, sy) => setOverlay({ kind: 'menu', sx, sy, title: 'Placer dans le niveau', items: placeMenu(store, world) }),
      openDetails,
    }),
    [store],
  );

  /** Content Drawer › Place in level: next to the Player Start, then shown in the level with its Details. */
  const placeFromDrawer = (classId: string) => {
    const start = levelOf(store.project).playerStart;
    const res = store.applyProject('Placer un acteur', (p) => placeActor(p, classId, Math.round((start.x + 200) / 10) * 10, Math.round(start.y / 10) * 10));
    if (!res.ok) {
      store.warn(res.reason);
      return;
    }
    setView('level');
    store.setFocus({ kind: 'actor', id: res.value.id });
    openDetails();
  };

  /** Drop a node at the centre of the graph view (from My Blueprint). */
  const placeNode = (def: string, config: Record<string, Value>) => {
    showGraph();
    const c = canvas.current?.viewCenter() ?? { x: 0, y: 0 };
    const res = store.apply('Ajouter un nœud', (_cl, g) => addNode(g, def, c.x - 60, c.y - 20, config));
    if (res.ok) store.selectNodes([res.value.id]);
    else store.warn(res.reason);
    setLeft(false);
  };

  const focusNode = (graphId: string, nodeId: string, classId?: string, inset?: { top?: number; right?: number; bottom?: number }) => {
    showGraph();
    if (classId && classId !== store.classId) {
      wantGraph.current = true;
      store.openClass(classId);
    }
    store.openGraph(graphId);
    requestAnimationFrame(() => canvas.current?.focusNode(nodeId, inset));
  };

  /** « Montre-moi » and « Voir le nœud » from the lesson sheet: the node is centred in the part of the graph left visible. */
  const focusBesideSheet = (graphId: string, nodeId: string, classId?: string) => {
    // Widened, the sheet goes back to its side first; it is measured once drawn so.
    setSheetWide(false);
    requestAnimationFrame(() => {
      const panel = document.querySelector('.lesson-panel');
      const portrait = window.matchMedia('(orientation: portrait)').matches;
      // At the right in landscape; risen from the bottom in portrait (V7.90, P1): the node goes above it.
      const box = panel?.getBoundingClientRect();
      const graph = document.querySelector('.graph-canvas')?.getBoundingClientRect();
      const inset = !box?.width ? undefined : portrait ? { bottom: Math.max(0, (graph?.bottom ?? box.bottom) - box.top) } : { right: box.width };
      focusNode(graphId, nodeId, classId, inset);
    });
  };

  // A breakpoint shows the node where execution stopped, like UE does,
  // with the Debug drawer open beside it.
  const [debugOpen, setDebugOpen] = useState(false);
  const [outliner, setOutliner] = useState(false);
  const showPaused = () => {
    const p = session?.sim.paused;
    if (!p) return;
    haptic('stop');
    setBottom(false);
    setDebugOpen(true);
    focusNode(p.graphId, p.nodeId, p.classId, { top: 60, right: Math.min(300, window.innerWidth * 0.8) });
  };
  useEffect(() => session?.onBreak(showPaused), [session]);
  const debugDrawer = !!session && view === 'graph' && debugOpen;

  // ------------------------------------------------------------------ play

  const play = () => {
    store.commit();
    for (const cls of store.project.classes) {
      if (compileClass(cls, store.project).status === 'error') {
        store.openClass(cls.id);
        store.compile();
        showGraph();
        setBottom('compiler');
        haptic('fail');
        store.error(`Play impossible : ${cls.name} contient des erreurs de compilation.`);
        return;
      }
    }
    store.compile(true);
    const s = new PlaySession(store.project, store.breakpoints, playOrder(), () => store.slotsWritten());
    // In 3D when the trial is on, or when the level is being edited in a 3D view (3D-1).
    s.view3d = view3d() || viewType() !== 'Top';
    for (const a of s.sim.deafActors()) {
      store.warn(`${a.label} a un événement de touche, mais Auto Receive Input est sur Disabled : il ne recevra pas les touches.`);
    }
    setLeft(false);
    setDetails(false);
    setBottom(false);
    setLastRun(undefined);
    setSession(s);
    setView('level');
  };

  const stop = () => {
    if (!session) return;
    // As UE's Stop: the widgets' Destruct, End Play (End Play In Editor), then the GameInstance's Event Shutdown.
    session.game.shutdown();
    setLastRun(session.sim);
    session.dispose();
    if (session.game.slotsChanged) store.saveSlotsChanged();
    setSession(null);
    if (session.game.quitted) store.info('Quit Game : la partie s’est fermée, comme avec Stop.');
    if (session.sim.runtimeErrors) {
      store.warn(`Session terminée avec ${session.sim.runtimeErrors} erreur(s) d’exécution : voir l’Output Log.`);
    }
  };
  // Quit Game closes Play as Stop does.
  useEffect(() => session?.onQuit(() => stop()), [session]);

  const close = () => setOverlay(null);
  /** The Designer of a Widget Blueprint is shown (in place of the Viewport). */
  const designer = isWidget && view === 'graph' && viewport && !session;
  const leftTitle = designer ? 'Palette · Hierarchy' : familyOf(store.cls.parent) === 'actor' ? 'Components · My Blueprint' : 'My Blueprint';
  const playing = !!session;

  return (
    <div class={`app${playing ? ' playing' : ''}`}>
      <DocumentTabs
        view={view}
        tabs={openTabs}
        onLevel={() => setView('level')}
        onOpenTab={(id) => {
          // The Blueprint shown already: back to it as it was (Viewport or graph).
          if (id !== store.classId) store.openClass(id);
          setView('graph');
        }}
        onCloseTab={(id) => {
          const rest = openTabs.filter((t) => t !== id);
          setTabs(rest);
          if (id === store.classId && view === 'graph') {
            if (rest.length) store.openClass(rest[rest.length - 1]);
            else setView('level');
          }
        }}
        onHome={() => {
          stop();
          onHome();
        }}
        lessonLabel={lesson ? lessonLabel(lesson) : undefined}
        onLesson={lesson ? () => (sheet && !sheetParked ? closeSheet() : sheetParked ? setLeft(false) : openSheet()) : undefined}
        onMoreMenu={(sx, sy) =>
          setOverlay({
            kind: 'menu',
            sx,
            sy,
            items: moreMenu(store, setOverlay, {
              sandboxKey: workspace.ref.kind === 'sandbox' ? workspace.key : undefined,
              onOpenProject: (id) => {
                stop();
                onOpen({ kind: 'sandbox', projectId: id });
              },
              onProjects: () => {
                stop();
                onProjects?.();
              },
              onClassSettings: () => {
                store.setFocus({ kind: 'class' });
                openDetails();
              },
            }),
          })
        }
      />
      {view === 'graph' ? (
        <>
          <BlueprintToolbar
            playing={playing}
            saveKey={workspace.key}
            onPlay={play}
            onStop={stop}
            onClassSettings={() => {
              store.setFocus({ kind: 'class' });
              openDetails();
            }}
            onClassDefaults={() => {
              store.setFocus({ kind: 'classDefaults' });
              openDetails();
            }}
            onFind={() => openFind()}
            onBrowse={() => setOverlay({ kind: 'content' })}
            session={session ?? undefined}
          />
          <GraphTabs
            playing={playing}
            viewport={viewport && !playing}
            onViewport={() => {
              setView('graph');
              setViewport(true);
            }}
            onGraph={() => setViewport(false)}
            opened={graphTabs[store.classId] ?? []}
            onClose={closeGraphTab}
            onTabMenu={(graphId, sx, sy) =>
              setOverlay({
                kind: 'menu',
                sx,
                sy,
                title: store.cls.graphs.find((g) => g.id === graphId)?.name,
                items: [
                  { label: 'Close Tab', hint: 'Fermer cet onglet', action: () => closeGraphTab(graphId) },
                  { label: 'Close Other Tabs', hint: 'Garder seulement celui-ci parmi les fonctions', action: () => closeOtherGraphTabs(graphId) },
                ],
              })
            }
          />
        </>
      ) : (
        <LevelToolbar
          playing={playing}
          saveKey={workspace.key}
          onPlay={play}
          onStop={stop}
          onPlaceActors={(sx, sy) => setOverlay({ kind: 'menu', sx, sy, title: 'Place Actors', items: placeMenu(store, { x: 0, y: 0 }) })}
          menu={(sx, sy, title, items) => setOverlay({ kind: 'menu', sx, sy, title, items })}
          onNewBlueprint={() => setOverlay({ kind: 'content' })}
          onProjectSettings={() => setOverlay({ kind: 'projectSettings' })}
          onWorldSettings={() => {
            store.setFocus({ kind: 'worldSettings' });
            openDetails();
          }}
          view3d={view3d()}
          onView3d={(on) => {
            setView3d(on);
            store.info(on ? 'Vue 3D (essai) activée : Play dessine le niveau en 3D.' : 'Vue 3D (essai) désactivée : Play reste en vue de dessus (sauf si tu édites le niveau en 3D).');
          }}
        >
          {playing && session && <PlayControls session={session} onShowLog={() => setBottom('log')} onOutliner={() => setOutliner((v) => !v)} />}
        </LevelToolbar>
      )}
      {solution && (
        <div class="scratch-bar">
          <span>
            <strong>Solution de référence</strong> — une façon de faire parmi d’autres. Lis-la, lance Play ; rien n’est enregistré ici.
          </span>
          <button
            class="btn"
            onClick={() => {
              stop();
              onOpen({ kind: 'lesson', lessonId: solution.id });
            }}
          >
            Revenir à mon travail
          </button>
        </div>
      )}
      {practice && lesson && (
        <div class="scratch-bar practice-bar">
          <span>
            {lesson.drill ? (
              <>
                <strong>Mini-exercice</strong> — quelques minutes, de mémoire. Les indices s’ouvrent après un premier Vérifier.
              </>
            ) : (
              <>
                <strong>Reprise de zéro</strong> — refais l’étape sans regarder ta solution. Ton projet de la leçon n’est pas touché.
              </>
            )}
          </span>
          <button
            class="btn"
            onClick={() => {
              stop();
              onHome();
            }}
          >
            Retour à la file
          </button>
        </div>
      )}
      {lesson && !scratch && !playing && lesson.kind !== 'predict' && (
        <GoalStrip
          lesson={lesson}
          check={check}
          done={lessonDone}
          onVerify={verify}
          onDetails={() => openSheet('goals')}
        />
      )}
      {alternative && (
        <div class="scratch-bar">
          <span>
            <strong>Autre façon de faire · {alternative.title}</strong> — rien n’est enregistré ici.
          </span>
          <button
            class="btn"
            onClick={() => {
              stop();
              onOpen({ kind: 'lesson', lessonId: alternative.lesson.id });
            }}
          >
            Revenir à ma solution
          </button>
        </div>
      )}
      <div class="editor-body">
      <EdgeHandle side="left" hint="leftPanel" label={leftTitle} aria={designer ? "Ouvrir la Palette et la Hierarchy" : "Ouvrir My Blueprint"} hidden={playing || view !== 'graph'} onClick={() => setLeft((v) => !v)} />
      <main class={`workspace${bottom ? ' bottom-open' : ''}${sheet && lesson && !playing && !sheetWide && !sheetParked ? ' with-sheet' : ''}`}>
        {designer ? (
          <DesignerView
            ref={designerView}
            onOpenDetails={openDetails}
            onOpenPalette={() => {
              setDesignerTab('palette');
              setLeft(true);
            }}
          />
        ) : view === 'graph' && viewport && !playing ? (
          <BlueprintViewport
            ref={viewportCanvas}
            store={store}
            requests={viewportRequests}
            onNo3d={() => store.warn('Vue 3D indisponible sur cet appareil (WebGL absent) : le Viewport reste en vue de dessus.')}
          />
        ) : view === 'graph' ? (
          <GraphCanvas ref={canvas} store={store} requests={graphRequests} selectionMode={selectionMode} session={session ?? undefined} />
        ) : (
          <LevelView
            store={store}
            session={session ?? undefined}
            requests={worldRequests}
            center={centerOn}
            onNo3d={() => store.warn('Vue 3D indisponible sur cet appareil (WebGL absent) : le niveau reste en vue de dessus.')}
          />
        )}

        {view === 'graph' && viewport && !playing && !designer && (
          <ViewportBar context="blueprint" onInfo={(t) => store.info(t)} setOverlay={setOverlay} onFrame={() => viewportCanvas.current?.fitView()} />
        )}
        {!playing && !designer && view === 'level' && (
          <ViewportBar
            context="level"
            onInfo={(t) => store.info(t)}
            setOverlay={setOverlay}
            onFrame={() => {
              const f = store.focus;
              const id = f.kind === 'actor' ? f.id : f.kind === 'playerStart' ? (f.id ?? MAIN_START_ID) : '*';
              setCenterOn((c) => ({ id, n: (c?.n ?? 0) + 1 }));
            }}
          />
        )}
        {playing && session && view === 'level' && (
          <PlayOverlay session={session} />
        )}
        {playing && session && view === 'level' && (
          <aside class={`drawer right outliner-drawer${outliner ? ' open' : ''}`} aria-hidden={!outliner}>
            <div class="drawer-head">
              <strong>Outliner</strong>
              <button aria-label="Fermer" class="btn" {...origin('touch', 'closePanel')} onClick={() => setOutliner(false)}>
                <Icon name="close" />
              </button>
            </div>
            <div class="panel-scroll">
              <LiveOutliner session={session} />
            </div>
          </aside>
        )}
        {playing && session && view === 'graph' && (
          <DebugBar
            session={session}
            drawerOpen={debugDrawer}
            onToggleDrawer={() => setDebugOpen((v) => !v)}
            onLevel={() => setView('level')}
            onShowPaused={showPaused}
          />
        )}
        {playing && session && (
          <aside class={`drawer right debug-drawer${debugDrawer ? ' open' : ''}`} aria-hidden={!debugDrawer}>
            <div class="drawer-head">
              <strong>Debug</strong>
              <button aria-label="Fermer" class="btn" {...origin('touch', 'closePanel')} onClick={() => setDebugOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            <div class="panel-scroll">
              <DebugPanel session={session} onFocusNode={focusNode} compact />
            </div>
          </aside>
        )}

        {!playing && view === 'graph' && viewport && (
          <div class="fabs">
            <div class="fab-rail">
              <button class="fab" {...origin('touch', 'undo')} disabled={!store.history.canUndo} onClick={() => store.undo()} aria-label="Annuler" title="Annuler">
                <Icon name="undo" />
              </button>
              <button class="fab" {...origin('touch', 'redo')} disabled={!store.history.canRedo} onClick={() => store.redo()} aria-label="Rétablir" title="Rétablir">
                <Icon name="redo" />
              </button>
              <button
                class="fab"
                {...origin('touch', 'fit')}
                onClick={() => (isWidget ? designerView.current?.fitView() : viewportCanvas.current?.fitView())}
                aria-label="Recentrer la vue"
                title="Recentrer la vue"
              >
                <Icon name="focus" />
              </button>
            </div>
          </div>
        )}
        {!playing && view === 'graph' && !viewport && (
          <div class="fabs">
            <div class="fab-rail">
              <button class="fab" {...origin('touch', 'undo')} disabled={!store.history.canUndo} onClick={() => store.undo()} aria-label="Annuler" title="Annuler">
                <Icon name="undo" />
              </button>
              <button class="fab" {...origin('touch', 'redo')} disabled={!store.history.canRedo} onClick={() => store.redo()} aria-label="Rétablir" title="Rétablir">
                <Icon name="redo" />
              </button>
              <button
                class={`fab${selectionMode ? ' on' : ''}`}
                {...origin('touch', 'select')}
                onClick={() => setSelectionMode((v) => !v)}
                aria-label="Sélection"
                aria-pressed={selectionMode}
                title="Sélection : glisser pour encadrer des nœuds"
              >
                <SelectionIcon />
              </button>
              <button class="fab" {...origin('touch', 'fit')} onClick={() => canvas.current?.fitView()} aria-label="Recentrer la vue" title="Recentrer la vue">
                <Icon name="focus" />
              </button>
            </div>
            <button
              class="fab primary"
              {...origin('touch', 'addNode')}
              aria-label="Ajouter un nœud"
              onClick={() => {
                const w = canvas.current?.viewCenter() ?? { x: 0, y: 0 };
                setOverlay({ kind: 'palette', req: { sx: 0, sy: 0, world: { x: w.x - 60, y: w.y - 20 } } });
              }}
            >
              +
            </button>
          </div>
        )}

        {!playing && view === 'level' && (
          <div class="fabs">
            <div class="fab-rail">
              <button class="fab" {...origin('touch', 'undo')} disabled={!store.history.canUndo} onClick={() => store.undo()} aria-label="Annuler" title="Annuler">
                <Icon name="undo" />
              </button>
              <button class="fab" {...origin('touch', 'redo')} disabled={!store.history.canRedo} onClick={() => store.redo()} aria-label="Rétablir" title="Rétablir">
                <Icon name="redo" />
              </button>
            </div>
          </div>
        )}

        <aside class={`drawer left${left ? ' open' : ''}`} aria-hidden={!left}>
          <div class="drawer-head">
            <strong>{leftTitle}</strong>
            <button aria-label="Fermer" class="btn" {...origin('touch', 'closePanel')} onClick={() => setLeft(false)}>
              <Icon name="close" />
            </button>
          </div>
          {designer ? (
            <DesignerPanel openOverlay={setOverlay} onOpenDetails={openDetails} onPlaced={() => setLeft(false)} tab={designerTab} onTab={setDesignerTab} />
          ) : (
            <MyBlueprint openOverlay={setOverlay} placeNode={placeNode} onOpenDetails={openDetails} />
          )}
        </aside>

        <aside class={`drawer right${details ? ' open' : ''}`} aria-hidden={!details}>
          <div class="drawer-head">
            {view === 'level' ? (
              <div class="drawer-tabs" role="tablist">
                <button role="tab" class={`drawer-tab${levelPanel === 'outliner' ? ' active' : ''}`} onClick={() => setLevelPanel('outliner')}>
                  Outliner
                </button>
                <button role="tab" class={`drawer-tab${levelPanel === 'details' ? ' active' : ''}`} onClick={() => setLevelPanel('details')}>
                  Details
                </button>
              </div>
            ) : (
              <strong>Details</strong>
            )}
            <button aria-label="Fermer" class="btn" {...origin('touch', 'closePanel')} onClick={() => setDetails(false)}>
              <Icon name="close" />
            </button>
          </div>
          {view === 'level' && levelPanel === 'outliner' ? (
            <LevelOutliner onCenter={(id) => setCenterOn((c) => ({ id, n: (c?.n ?? 0) + 1 }))} onDetails={() => setLevelPanel('details')} />
          ) : (
            <Details
              openOverlay={setOverlay}
              onOpenClass={openClass}
              onOpenGraph={(id) => {
                showGraph();
                store.openGraph(id);
              }}
              run={session?.sim ?? lastRun} onFocusNode={focusNode} onFind={openFind} placeNode={placeNode} />
          )}
        </aside>

        {sheet && lesson && !playing && (
          <div class="sheet-park" hidden={sheetParked}>
          <LessonSheet
            key={sheet.n}
            lesson={lesson}
            next={nextLesson}
            done={lessonDone}
            onClose={closeSheet}
            wide={sheetWide}
            onWide={setSheetWide}
            onPassed={onLessonPassed}
            hints={help?.hints ?? 0}
            tried={!!help?.tried}
            fails={help?.fails ?? 0}
            onHint={(n) => onHelp?.((h) => ({ ...h, hints: Math.max(h.hints, n) }))}
            hypothesis={help?.hypothesis}
            onHypothesis={(choice) => {
              // Where the project points now: the last check if it failed, otherwise a check run for this.
              store.commit();
              const run = check && !check.run.passed ? check.run : runLesson(lesson, structuredClone(store.project));
              const found = diagnose(run);
              onHelp?.((h) => ({ ...h, hints: Math.max(h.hints, 1), hypothesis: { choice, ...(found ? { found: found.hypothesis, evidence: found.evidence } : {}) } }));
            }}
            check={check}
            onVerify={verify}
            initialTab={sheet.tab}
            onOpenSolution={() => {
              stop();
              onOpen({ kind: 'solution', lessonId: lesson.id });
            }}
            onNext={() => nextLesson && onOpen({ kind: 'lesson', lessonId: nextLesson.id })}
            onReset={() => {
              stop();
              resetLesson(workspace);
              onHelpReset?.();
              setCheck(null);
              setView('level');
              closeSheet();
            }}
            openOverlay={setOverlay}
            onFocusNode={focusBesideSheet}
            onOpenAlternative={(index) => {
              stop();
              onOpen({ kind: 'alternative', lessonId: lesson.id, index });
            }}
          />
          </div>
        )}

        <div class={`bottom-wrap${bottom ? ' open' : ''}${playing ? ' playing' : ''}`}>
          <BottomBar
            open={bottom}
            onOpen={setBottom}
            onContentDrawer={() => setOverlay({ kind: 'content' })}
            contentDisabled={playing}
            compileErrors={store.compileStatus === 'error'}
          />
          {bottom && (
            <BottomPanel
              key={`${bottom}:${find.n}`}
              tab={bottom}
              findQuery={find.query}
              onFindJump={(g, n, c) => {
                setBottom(false);
                focusNode(g, n, c);
              }}
              onFocusNode={focusNode}
              session={session ?? undefined}
              simLog={lastRun?.log}
            />
          )}
        </div>

        <Toasts />
        {pure && (
          <button class="pure-pill" data-origin="touch" onClick={() => setPureUe(false)}>
            <Icon name="close" /> Vue UE pure · revoir les ajouts de l’appli
          </button>
        )}
      </main>
      <EdgeHandle
        side="right"
        hint={view === 'level' ? 'levelPanel' : 'rightPanel'}
        label={view === 'level' ? 'Outliner · Details' : 'Details'}
        aria="Ouvrir Details"
        hidden={playing}
        onClick={() => {
          // In the level: the selection's Details if there is one, else the Outliner.
          if (!details && view === 'level') setLevelPanel(store.focus.kind === 'none' ? 'outliner' : 'details');
          if (!details) setSheet(null);
          setDetails((v) => !v);
        }}
      />
      </div>

      {overlay?.kind === 'palette' && <Palette req={overlay.req} onClose={close} onFocusNode={(id) => canvas.current?.focusNode(id)} />}
      {overlay?.kind === 'menu' && <ContextMenu sx={overlay.sx} sy={overlay.sy} title={overlay.title} items={overlay.items} onClose={close} />}
      {overlay?.kind === 'value' && <ValueDialog nodeId={overlay.nodeId} spec={overlay.spec} onClose={close} />}
      {overlay?.kind === 'prompt' && (
        <PromptDialog title={overlay.title} initial={overlay.initial} confirmLabel={overlay.confirmLabel} onSubmit={overlay.onSubmit} onClose={close} />
      )}
      {overlay?.kind === 'confirm' && (
        <ConfirmDialog title={overlay.title} text={overlay.text} confirmLabel={overlay.confirmLabel} onConfirm={overlay.onConfirm} onClose={close} />
      )}
      {overlay?.kind === 'content' && (
        <ContentDrawer
          onClose={close}
          openOverlay={setOverlay}
          onOpenDetails={openDetails}
          onOpenBlueprint={openClass}
          onPlaceActor={placeFromDrawer}
          onOpenLevel={() => setView('level')}
        />
      )}
      {overlay?.kind === 'about' && <AboutDialog onClose={close} />}
      {overlay?.kind === 'timeline' && <TimelineEditor nodeId={overlay.nodeId} onClose={close} />}
      {overlay?.kind === 'finish' && lesson && (
        <FinishScreen
          summary={finishSummary({ lesson, run: overlay.run, verdict: overlay.verdict, done: lessonDone, hints: overlay.hints, fails: overlay.fails })}
          verdict={overlay.verdict}
          next={nextLesson}
          practice={!!practice}
          onNext={() => nextLesson && onOpen({ kind: 'lesson', lessonId: nextLesson.id })}
          onReview={() => {
            close();
            closeSheet();
          }}
          onDetails={() => {
            close();
            openSheet('goals');
          }}
          onNextMilestone={() => {
            close();
            openSheet('learn');
          }}
          onQueue={() => {
            stop();
            onHome();
          }}
          onHome={() => {
            stop();
            onHome();
          }}
        />
      )}
      {overlay?.kind === 'advice' && <AdviceDialog onClose={close} onFocusNode={focusNode} />}
      {overlay?.kind === 'projectSettings' && <ProjectSettings onClose={close} />}

      <div class="rotate-hint">
        <p>Tourne ton téléphone en paysage pour utiliser l’éditeur.</p>
      </div>
    </div>
  );
}
