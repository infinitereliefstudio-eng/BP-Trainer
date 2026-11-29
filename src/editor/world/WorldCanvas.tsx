/**
 * The level, seen from above. In edit mode actors and the Player Start can
 * be selected and dragged; in Play it shows the running simulation.
 */
import { useEffect, useRef } from 'preact/hooks';
import { inheritedView } from '@core/model/inheritance';
import { findClass, isPlayerStartId, MAIN_START_ID, playerStartsOf, type Project, levelOf } from '@core/model/project';
import { findPlayerStart, moveActor, movePlayerStart, snapActor } from '@core/operations/levelOps';
import { componentShape, overlaps } from '@core/runtime/physics';
import { Simulation } from '@core/runtime/simulation';
import { PLAYER_RADIUS, type ActorRT } from '@core/runtime/world';
import type { EditorStore } from '@core/store/editorStore';
import { Camera, type Point } from '../camera';
import { GestureController, type GestureHost } from '../gestures';
import type { Hit } from '../hit';
import type { PlaySession } from './playSession';
import { actorRadius, renderWorld, widgetNames } from './worldRender';
import { BOTTOM_BAR, FAB_RAIL } from '../framing';

/** What the Details show for a tap on the level: a Player Start (by id) or an actor. */
const focusOf = (id: string) => (isPlayerStartId(id) ? ({ kind: 'playerStart', id } as const) : ({ kind: 'actor', id } as const));

export interface WorldRequests {
  openActorMenu(actorId: string, sx: number, sy: number): void;
  openPlaceMenu(world: Point, sx: number, sy: number): void;
  openDetails(): void;
}

interface Props {
  store: EditorStore;
  session?: PlaySession;
  requests: WorldRequests;
  /** Bring an actor (or « playerStart ») to the middle of the view: picked in the Outliner. `n` changes on every request. */
  center?: { id: string; n: number };
}

const noop = () => undefined;

export function WorldCanvas({ store, session, requests, center }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({
    camera: undefined as Camera | undefined,
    size: { w: 0, h: 0, dpr: 1 },
    preview: undefined as Simulation | undefined,
    dragId: undefined as string | undefined,
    frame: 0,
    session,
    requests,
  });
  live.current.session = session;
  live.current.requests = requests;

  const preview = (): Simulation => {
    const l = live.current;
    l.preview ??= new Simulation(store.project);
    return l.preview;
  };

  const actors = (): ActorRT[] => live.current.session?.sim.actors ?? preview().actors;

  const camera = (): Camera => {
    const l = live.current;
    if (!l.camera) {
      l.camera = new Camera();
      fitCamera(l.camera);
    }
    return l.camera;
  };

  const fitCamera = (cam: Camera) => {
    const { w, h } = live.current.size;
    if (!w) return;
    const ps = levelOf(store.project).playerStart;
    let x0 = ps.x - 200,
      y0 = ps.y - 200,
      x1 = ps.x + 200,
      y1 = ps.y + 200;
    // Every Player Start is in view too (the first one sets the starting frame).
    for (const s of playerStartsOf(levelOf(store.project))) {
      x0 = Math.min(x0, s.x - 80);
      y0 = Math.min(y0, s.y - 80);
      x1 = Math.max(x1, s.x + 80);
      y1 = Math.max(y1, s.y + 80);
    }
    for (const a of actors()) {
      const r = actorRadius(a);
      x0 = Math.min(x0, a.x - r);
      y0 = Math.min(y0, a.y - r);
      x1 = Math.max(x1, a.x + r);
      y1 = Math.max(y1, a.y + r);
    }
    cam.fit({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, w - FAB_RAIL, h - BOTTOM_BAR, 32);
    cam.zoom = Math.min(cam.zoom, 0.8);
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    cam.x = cx - w / 2 / cam.zoom;
    cam.y = cy - (h - 60) / 2 / cam.zoom;
  };

  const draw = () => {
    const l = live.current;
    l.frame = 0;
    const c = canvasRef.current?.getContext('2d');
    if (!c || !l.size.w) return;
    const s = l.session;
    const f = store.focus;
    if (s) {
      // Ejected (UE's F8): the view stays where the fingers put it.
      // After Unpossess (3D-9) the view follows no pawn: it stays where it is.
      if (!s.ejected && s.sim.possessed) followPlayer(camera(), s.sim.player, l.size.w, l.size.h);
      s.camera = camera();
    }
    renderWorld(
      c,
      {
        actors: actors(),
        player: s?.sim.player,
        // During Play, the level being played (Open Level may have changed it).
        playerStarts: playerStartsOf(s?.sim.level ?? levelOf(store.project)),
        camera: camera(),
        width: l.size.w,
        height: l.size.h,
        playing: !!s,
        selectedId: s ? s.selected : f.kind === 'actor' ? f.id : f.kind === 'playerStart' ? (f.id ?? MAIN_START_ID) : undefined,
        debugLines: s?.sim.debugLines,
        references: s ? undefined : levelReferences(store.project),
        widgetNames: widgetNames(store.project),
      },
      l.size.dpr,
    );
  };

  const invalidate = () => {
    if (!live.current.frame) live.current.frame = requestAnimationFrame(draw);
  };

  /** Actor under a point: precise shapes first, then a small radius around the origin. */
  const actorAt = (wx: number, wy: number): string | undefined => {
    const z = camera().zoom;
    const probe = { kind: 'circle' as const, cx: wx, cy: wy, r: 14 / z };
    const list = actors();
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i];
      for (const comp of a.components) {
        const shape = componentShape(a, comp);
        if (shape && comp.kind === 'StaticMesh' && overlaps(probe, shape)) return a.id;
      }
    }
    let best: { id: string; d: number } | undefined;
    for (const a of list) {
      const d = Math.hypot(wx - a.x, wy - a.y);
      if (d < Math.max(50, 30 / z) && (!best || d < best.d)) best = { id: a.id, d };
    }
    return best?.id;
  };

  useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const first = live.current.size.w === 0;
      live.current.size = { w: r.width, h: r.height, dpr };
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      canvas.style.width = `${r.width}px`;
      canvas.style.height = `${r.height}px`;
      if (first && live.current.camera) fitCamera(live.current.camera);
      invalidate();
    });
    ro.observe(wrap);
    const unsub = store.subscribe((kind) => {
      if (kind === 'model') live.current.preview = undefined;
      invalidate();
    });

    const host: GestureHost = {
      hitAt(sx, sy): Hit {
        const w = camera().toWorld(sx, sy);
        if (!live.current.session) {
          const r = Math.max(PLAYER_RADIUS, 24 / camera().zoom);
          const ps = playerStartsOf(levelOf(store.project)).find((s) => Math.hypot(w.x - s.x, w.y - s.y) < r);
          if (ps) return { kind: 'node', node: ps.id };
        }
        const id = actorAt(w.x, w.y);
        return id ? { kind: 'node', node: id } : { kind: 'empty' };
      },
      selectionMode: () => false,
      onTap(hit) {
        const s = live.current.session;
        if (s) {
          // Tapping an actor clicks it (Event ActorOnClicked) and picks it in the Outliner. Ejected, the finger is the
          // editor's, as UE's mouse after F8: it picks, the game receives nothing (V7.81).
          if (hit.kind === 'node' && !isPlayerStartId(hit.node)) {
            if (!s.ejected) s.sim.click(hit.node);
            s.select(hit.node);
          }
          return;
        }
        if (hit.kind !== 'node') return store.setFocus({ kind: 'none' });
        store.setFocus(focusOf(hit.node));
      },
      onDoubleTap(hit) {
        if (live.current.session || hit.kind !== 'node') return;
        store.setFocus(focusOf(hit.node));
        live.current.requests.openDetails();
      },
      onLongPress(hit, sx, sy) {
        if (live.current.session) return;
        if (hit.kind === 'node' && !isPlayerStartId(hit.node)) {
          store.setFocus({ kind: 'actor', id: hit.node });
          live.current.requests.openActorMenu(hit.node, sx, sy);
        } else if (hit.kind === 'empty') {
          live.current.requests.openPlaceMenu(camera().toWorld(sx, sy), sx, sy);
        }
      },
      onPan(dx, dy) {
        camera().panBy(dx, dy);
        invalidate();
      },
      onPinch(cx, cy, factor, dx, dy) {
        const cam = camera();
        cam.zoomAt(cx, cy, factor);
        cam.panBy(dx, dy);
        invalidate();
      },
      onNodeDragStart(id) {
        if (live.current.session) return;
        live.current.dragId = id;
        store.setFocus(focusOf(id));
        store.begin(isPlayerStartId(id) ? 'Déplacer le Player Start' : 'Déplacer un acteur', { kind: 'project' });
      },
      onNodeDrag(dsx, dsy) {
        const id = live.current.dragId;
        if (!id) {
          camera().panBy(dsx, dsy);
          invalidate();
          return;
        }
        const z = camera().zoom;
        if (isPlayerStartId(id)) {
          const ps = findPlayerStart(store.project, id);
          if (ps) {
            ps.x += dsx / z;
            ps.y += dsy / z;
          }
        } else {
          const a = levelOf(store.project).actors.find((x) => x.id === id);
          if (a) moveActor(store.project, id, a.x + dsx / z, a.y + dsy / z);
        }
        live.current.preview = undefined;
        store.touch();
      },
      onNodeDragEnd() {
        const id = live.current.dragId;
        live.current.dragId = undefined;
        if (!id) return;
        if (isPlayerStartId(id)) {
          const ps = findPlayerStart(store.project, id);
          if (ps) movePlayerStart(store.project, Math.round(ps.x / 10) * 10, Math.round(ps.y / 10) * 10, id);
        } else snapActor(store.project, id);
        store.commit();
      },
      onWireStart: noop,
      onWireMove: noop,
      onWireEnd: noop,
      onWireCancel: noop,
      onRectStart: noop,
      onRectMove: noop,
      onRectEnd: noop,
    };
    const gestures = new GestureController(canvas, host);
    return () => {
      gestures.dispose();
      ro.disconnect();
      unsub();
      if (live.current.frame) cancelAnimationFrame(live.current.frame);
    };
  }, [store]);

  useEffect(() => {
    if (!center || live.current.session) return;
    // F with nothing selected (3D-1): the whole level, as at the opening.
    if (center.id === '*') {
      fitCamera(camera());
      invalidate();
      return;
    }
    const a = isPlayerStartId(center.id) ? findPlayerStart(store.project, center.id) : actors().find((x) => x.id === center.id);
    const { w, h } = live.current.size;
    if (!a || !w) return;
    const cam = camera();
    cam.x = a.x - w / 2 / cam.zoom;
    cam.y = a.y - h / 2 / cam.zoom;
    invalidate();
  }, [center?.n]);

  // Redraw every animation frame while playing.
  useEffect(() => {
    if (!session) {
      invalidate();
      return;
    }
    return session.onFrame(draw);
  }, [session]);

  return (
    <div class="graph-canvas world" ref={wrapRef}>
      <canvas ref={canvasRef} />
    </div>
  );
}

/** Which placed actor points at which, through an Instance Editable reference variable. */
export function levelReferences(p: Project): { from: string; to: string; label: string }[] {
  const out: { from: string; to: string; label: string }[] = [];
  for (const a of levelOf(p).actors) {
    const cls = findClass(p, a.classId);
    if (!cls) continue;
    for (const v of inheritedView(cls, p).variables) {
      const value = a.overrides[v.id];
      for (const item of Array.isArray(value) ? value : [value]) {
        if (typeof item === 'string' && item.startsWith('actor:')) out.push({ from: a.id, to: item.slice(6), label: v.name });
      }
    }
  }
  return out;
}

/** Keep the player inside the middle of the view. */
function followPlayer(cam: Camera, p: ActorRT, w: number, h: number): void {
  const s = cam.toScreen(p.x, p.y);
  const mx = w * 0.25,
    my = h * 0.25;
  if (s.x < mx) cam.x -= (mx - s.x) / cam.zoom;
  if (s.x > w - mx) cam.x += (s.x - (w - mx)) / cam.zoom;
  if (s.y < my) cam.y -= (my - s.y) / cam.zoom;
  if (s.y > h - my) cam.y += (s.y - (h - my)) / cam.zoom;
}
