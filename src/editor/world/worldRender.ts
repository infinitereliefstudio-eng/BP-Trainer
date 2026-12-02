/**
 * Top-view drawing of the level, for editing (all components shown) and
 * for Play (hidden components and editor-only icons are not rendered, like in game).
 */
import { armVector } from '@core/model/springArm';
import { editorTransform } from '@core/runtime/pawnCamera';
import { componentShape } from '@core/runtime/physics';
import { componentTransform, feetZ, PLAYER_RADIUS, type ActorRT, type ComponentRT } from '@core/runtime/world';
import type { DebugLine } from '@core/runtime/trace';
import type { Camera } from '../camera';

export const WORLD = {
  floor: '#1b1d21',
  gridMinor: '#23262b',
  gridMajor: '#2d3138',
  axis: '#3a404a',
  label: '#9aa3b2',
  zone: 'rgba(230,230,230,0.45)',
  zoneHot: '#f2a516',
  selected: '#2c7be5',
  player: '#3fa7ff',
  start: '#3fbf5a',
  traceMiss: '#ff3b30',
  traceHit: '#30d158',
  reference: 'rgba(125, 211, 252, 0.8)',
};

/** The Widget Blueprints' names by id, for the frames of Widget Components. */
export function widgetNames(p: { classes: { id: string; name: string; parent: string }[] }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of p.classes) if (c.parent === 'UserWidget') out[c.id] = c.name;
  return out;
}

export interface WorldScene {
  actors: ActorRT[];
  player?: ActorRT;
  /** The level's Player Starts (the first one first), drawn in the editor only. */
  playerStarts?: { id: string; x: number; y: number; yaw: number; tag?: string }[];
  camera: Camera;
  width: number;
  height: number;
  playing: boolean;
  selectedId?: string;
  /** Debug lines of Line Traces (Play only). */
  debugLines?: DebugLine[];
  /** Editor only: an actor's Instance Editable variable points at another actor. */
  references?: { from: string; to: string; label: string }[];
  /** The Blueprint editor's Viewport: one actor at the origin, its components selectable. */
  viewport?: { selectedComponent?: string };
  /** Names of the Widget Blueprints, by id: the label of a Widget Component's frame (editor only). */
  widgetNames?: Record<string, string>;
}

const DEG = Math.PI / 180;

export function renderWorld(c: CanvasRenderingContext2D, s: WorldScene, dpr: number): void {
  const cam = s.camera;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = WORLD.floor;
  c.fillRect(0, 0, s.width, s.height);
  c.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, -dpr * cam.x * cam.zoom, -dpr * cam.y * cam.zoom);
  drawGrid(c, s);

  // Light halos first, so meshes sit on top of the light they cast.
  const shown = s.playing ? s.actors.filter((a) => !a.hidden) : s.actors;
  // A Blueprint player's components are drawn like any actor's, under its capsule.
  const player = s.player && !s.player.hidden && !s.player.destroyed ? s.player : undefined;
  const lit = player ? [...shown, player] : shown;
  for (const a of lit) {
    for (const comp of a.components) {
      if (comp.kind !== 'PointLight') continue;
      const on = comp.props.visible && comp.props.intensity > 0;
      const t = componentTransform(a, comp);
      if (on) {
        const strength = Math.min(1, comp.props.intensity / 5000) * 0.55;
        const g = c.createRadialGradient(t.x, t.y, 0, t.x, t.y, Math.max(20, comp.props.radius));
        g.addColorStop(0, hexA(comp.props.color, strength));
        g.addColorStop(1, hexA(comp.props.color, 0));
        c.fillStyle = g;
        c.beginPath();
        c.arc(t.x, t.y, Math.max(20, comp.props.radius), 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  // The Viewport's origin and forward axis lie under the components, as UE's grid gizmo.
  if (s.viewport) drawViewportAxis(c, s.camera.zoom);
  for (const a of shown) drawActor(c, a, s);
  if (player) drawActor(c, player, s);

  if (s.viewport) drawViewportSelection(c, s);
  if (!s.playing && s.references?.length) drawReferences(c, s);
  if (!s.playing) for (const ps of s.playerStarts ?? []) drawPlayerStart(c, ps, cam.zoom, s.selectedId === ps.id);
  // The capsule is the default pawn's (3D-9): a pawn possessed instead is drawn by its components alone.
  const body = player?.isPlayer ? player : shown.find((a) => a.isPlayer && !a.destroyed);
  if (body) drawPlayer(c, body);
  if (s.playing && s.debugLines?.length) drawDebugLines(c, s.debugLines, cam.zoom);
}

/** The Viewport's origin (the actor's root) and its forward axis, +X, where a Yaw of 0 looks. */
function drawViewportAxis(c: CanvasRenderingContext2D, z: number): void {
  c.save();
  c.globalAlpha = 0.75;
  c.lineWidth = 2 / z;
  c.strokeStyle = '#e04a4a';
  c.fillStyle = '#e04a4a';
  const len = 70 / z;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(len, 0);
  c.stroke();
  c.beginPath();
  c.moveTo(len + 10 / z, 0);
  c.lineTo(len, -6 / z);
  c.lineTo(len, 6 / z);
  c.closePath();
  c.fill();
  c.font = `${11 / z}px system-ui, sans-serif`;
  c.textBaseline = 'bottom';
  c.fillText('X', len + 12 / z, -4 / z);
  c.strokeStyle = '#ffffff';
  c.beginPath();
  c.arc(0, 0, 6 / z, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

/** The Viewport's selected component, outlined. */
function drawViewportSelection(c: CanvasRenderingContext2D, s: WorldScene): void {
  const z = s.camera.zoom;
  c.save();
  const a = s.actors[0];
  const comp = a?.components.find((k) => k.id === s.viewport?.selectedComponent);
  if (a && comp) {
    c.strokeStyle = WORLD.selected;
    c.lineWidth = 3 / z;
    const shape = comp.kind === 'StaticMesh' || comp.kind === 'BoxCollision' ? componentShape(a, comp) : undefined;
    if (shape?.kind === 'circle') {
      c.beginPath();
      c.arc(shape.cx, shape.cy, shape.r + 4 / z, 0, Math.PI * 2);
      c.stroke();
    } else if (shape) {
      c.translate(shape.cx, shape.cy);
      c.rotate(shape.angle);
      const m = 4 / z;
      c.strokeRect(-shape.hx - m, -shape.hy - m, (shape.hx + m) * 2, (shape.hy + m) * 2);
    } else {
      const t = componentTransform(a, comp);
      c.beginPath();
      c.arc(t.x, t.y, 16 / z, 0, Math.PI * 2);
      c.stroke();
    }
  }
  c.restore();
}

/** A trace as UE draws it: red up to the hit, green beyond, a square on the hit point. */
function drawDebugLines(c: CanvasRenderingContext2D, lines: DebugLine[], z: number): void {
  c.save();
  c.lineWidth = 2.5 / z;
  c.setLineDash([]);
  const seg = (x1: number, y1: number, x2: number, y2: number, color: string) => {
    c.strokeStyle = color;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  };
  for (const l of lines) {
    if (!l.hit) {
      seg(l.x1, l.y1, l.x2, l.y2, WORLD.traceMiss);
      continue;
    }
    seg(l.x1, l.y1, l.hit.x, l.hit.y, WORLD.traceMiss);
    seg(l.hit.x, l.hit.y, l.x2, l.y2, WORLD.traceHit);
    const r = 7 / z;
    c.fillStyle = WORLD.traceMiss;
    c.fillRect(l.hit.x - r, l.hit.y - r, r * 2, r * 2);
  }
  c.restore();
}

/** Arrows from an actor to the actors its reference variables point at; selecting either end names the variable. */
function drawReferences(c: CanvasRenderingContext2D, s: WorldScene): void {
  const z = s.camera.zoom;
  const byId = new Map(s.actors.map((a) => [a.id, a]));
  c.save();
  c.strokeStyle = WORLD.reference;
  c.fillStyle = WORLD.reference;
  c.lineWidth = 1.5 / z;
  c.setLineDash([8 / z, 6 / z]);
  c.font = `${11 / z}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'bottom';
  for (const r of s.references ?? []) {
    const a = byId.get(r.from),
      b = byId.get(r.to);
    if (!a || !b || a === b) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < 1) continue;
    const ux = (b.x - a.x) / d,
      uy = (b.y - a.y) / d;
    const gap = Math.min(40, d / 3);
    const x1 = a.x + ux * gap,
      y1 = a.y + uy * gap,
      x2 = b.x - ux * gap,
      y2 = b.y - uy * gap;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    const h = 11 / z;
    c.setLineDash([]);
    c.beginPath();
    c.moveTo(x2, y2);
    c.lineTo(x2 - ux * h - uy * h * 0.5, y2 - uy * h + ux * h * 0.5);
    c.lineTo(x2 - ux * h + uy * h * 0.5, y2 - uy * h - ux * h * 0.5);
    c.closePath();
    c.fill();
    c.setLineDash([8 / z, 6 / z]);
    // The variable's name shows for the selected actor only: arrows often converge on one target.
    if (s.selectedId === r.from || s.selectedId === r.to) c.fillText(r.label, x1 + (x2 - x1) * 0.4, y1 + (y2 - y1) * 0.4 - 4 / z);
  }
  c.restore();
}

function drawGrid(c: CanvasRenderingContext2D, s: WorldScene): void {
  const cam = s.camera;
  const x0 = cam.x,
    y0 = cam.y;
  const x1 = x0 + s.width / cam.zoom,
    y1 = y0 + s.height / cam.zoom;
  const step = cam.zoom > 0.25 ? 50 : 100;
  c.lineWidth = 1 / cam.zoom;
  for (const major of [false, true]) {
    c.strokeStyle = major ? WORLD.gridMajor : WORLD.gridMinor;
    c.beginPath();
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      if ((Math.round(x) % 100 === 0) !== major) continue;
      c.moveTo(x, y0);
      c.lineTo(x, y1);
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      if ((Math.round(y) % 100 === 0) !== major) continue;
      c.moveTo(x0, y);
      c.lineTo(x1, y);
    }
    c.stroke();
  }
  c.strokeStyle = WORLD.axis;
  c.lineWidth = 2 / cam.zoom;
  c.beginPath();
  c.moveTo(x0, 0);
  c.lineTo(x1, 0);
  c.moveTo(0, y0);
  c.lineTo(0, y1);
  c.stroke();
}

function drawActor(c: CanvasRenderingContext2D, a: ActorRT, s: WorldScene): void {
  const z = s.camera.zoom;
  for (const comp of a.components) {
    const hidden = !comp.props.visible;
    if (comp.kind === 'StaticMesh') {
      if (hidden && s.playing) continue;
      const shape = componentShape(a, comp);
      if (!shape) continue;
      c.save();
      c.globalAlpha = hidden ? 0.35 : 1;
      c.fillStyle = comp.props.color;
      c.strokeStyle = 'rgba(0,0,0,0.55)';
      c.lineWidth = 2 / z;
      if (shape.kind === 'circle') {
        c.beginPath();
        c.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      } else {
        c.translate(shape.cx, shape.cy);
        c.rotate(shape.angle);
        c.fillRect(-shape.hx, -shape.hy, shape.hx * 2, shape.hy * 2);
        c.strokeRect(-shape.hx, -shape.hy, shape.hx * 2, shape.hy * 2);
        if (comp.props.shape === 'door') {
          c.fillStyle = 'rgba(0,0,0,0.5)';
          c.beginPath();
          c.arc(-shape.hx, 0, Math.max(4, shape.hy * 0.6), 0, Math.PI * 2);
          c.fill();
        }
      }
      c.restore();
    } else if (comp.kind === 'BoxCollision') {
      const shape = componentShape(a, comp);
      if (shape?.kind !== 'obb') continue;
      const hot = [...a.compOverlaps].some((k) => k.startsWith(`${comp.id}|`));
      c.save();
      c.translate(shape.cx, shape.cy);
      c.rotate(shape.angle);
      c.setLineDash([10 / z, 7 / z]);
      c.lineWidth = (hot ? 2.5 : 1.5) / z;
      c.strokeStyle = hot ? WORLD.zoneHot : WORLD.zone;
      if (hot) {
        c.fillStyle = 'rgba(242,165,22,0.08)';
        c.fillRect(-shape.hx, -shape.hy, shape.hx * 2, shape.hy * 2);
      }
      c.strokeRect(-shape.hx, -shape.hy, shape.hx * 2, shape.hy * 2);
      c.restore();
    } else if (comp.kind === 'PointLight') {
      // The bulb icon is an editor sprite, as in UE: in game a light is only its glow.
      if (s.playing) continue;
      const t = componentTransform(a, comp);
      const on = comp.props.visible && comp.props.intensity > 0;
      c.beginPath();
      c.arc(t.x, t.y, 9 / Math.max(z, 0.4), 0, Math.PI * 2);
      c.fillStyle = on ? comp.props.color : '#3b3f46';
      c.fill();
      c.lineWidth = 1.5 / z;
      c.strokeStyle = on ? '#fff3c4' : '#6b7280';
      c.stroke();
    } else if (comp.kind === 'SpringArm' || comp.kind === 'Camera') {
      // Editor sprites (V8.5), hidden in game as in UE: the arm from its pivot to its end, the camera at that end.
      if (s.playing) continue;
      drawCameraSprite(c, a, comp, z);
    } else if (comp.kind === 'Widget') {
      // In Play, the UI draws the widget itself over the level (core/umg Umg.componentLayer).
      if (s.playing) continue;
      drawWidgetFrame(c, a, comp, s);
    } else if (comp.kind === 'TextRender') {
      if (hidden && s.playing) continue;
      const t = componentTransform(a, comp);
      c.save();
      c.globalAlpha = hidden ? 0.35 : 1;
      c.fillStyle = comp.props.color;
      c.font = `600 ${Math.max(14, 18 / z)}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(comp.props.text, t.x, t.y);
      c.restore();
    }
  }

  if (s.viewport) return;
  const r = actorRadius(a);
  if (s.selectedId === a.id) {
    c.save();
    c.strokeStyle = WORLD.selected;
    c.lineWidth = 2.5 / z;
    c.setLineDash([]);
    c.beginPath();
    c.arc(a.x, a.y, r + 12 / z, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
  if (!s.playing) {
    c.fillStyle = WORLD.label;
    c.font = `${12 / z}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.fillText(a.label, a.x, a.y + r + 6 / z);
  }
}

/** A Spring Arm (a red line from its pivot to its end) or a Camera (a small camera looking where it faces), seen from above. */
function drawCameraSprite(c: CanvasRenderingContext2D, a: ActorRT, comp: ComponentRT, z: number): void {
  const t = editorTransform(a, comp);
  const k = 1 / Math.max(z, 0.4);
  c.save();
  if (comp.kind === 'SpringArm') {
    const v = armVector(comp, t.yaw);
    c.strokeStyle = '#e0433a';
    c.lineWidth = 2 / z;
    c.beginPath();
    c.moveTo(t.x, t.y);
    c.lineTo(t.x + v.x, t.y + v.y);
    c.stroke();
    c.fillStyle = '#e0433a';
    c.beginPath();
    c.arc(t.x, t.y, 6 * k, 0, Math.PI * 2);
    c.fill();
  } else {
    c.translate(t.x, t.y);
    c.rotate(t.yaw * DEG);
    c.fillStyle = '#9aa3ad';
    c.strokeStyle = '#2b2f36';
    c.lineWidth = 1.5 / z;
    c.fillRect(-22 * k, -9 * k, 26 * k, 18 * k);
    c.strokeRect(-22 * k, -9 * k, 26 * k, 18 * k);
    // The lens, toward where it looks (+X).
    c.beginPath();
    c.moveTo(4 * k, -4 * k);
    c.lineTo(18 * k, -11 * k);
    c.lineTo(18 * k, 11 * k);
    c.lineTo(4 * k, 4 * k);
    c.closePath();
    c.fill();
    c.stroke();
  }
  c.restore();
}

/**
 * A Widget Component in the editor: the frame of its Draw Size, centred on
 * the component, at the size it will have on the screen in Play (Space
 * Screen: the same whatever the zoom), with its Widget Class.
 */
function drawWidgetFrame(c: CanvasRenderingContext2D, a: ActorRT, comp: ComponentRT, s: WorldScene): void {
  const z = s.camera.zoom;
  const k = s.height / 720 / z;
  const t = componentTransform(a, comp);
  const w = comp.props.sizeX * k;
  const h = comp.props.sizeY * k;
  c.save();
  c.globalAlpha = comp.props.visible ? 1 : 0.4;
  c.fillStyle = 'rgba(125, 211, 252, 0.10)';
  c.fillRect(t.x - w / 2, t.y - h / 2, w, h);
  c.setLineDash([6 / z, 4 / z]);
  c.lineWidth = 1.5 / z;
  c.strokeStyle = 'rgba(125, 211, 252, 0.85)';
  c.strokeRect(t.x - w / 2, t.y - h / 2, w, h);
  c.fillStyle = '#bde7fb';
  c.font = `${11 / z}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const name = comp.classId ? (s.widgetNames?.[comp.classId] ?? comp.name) : `${comp.name} (Widget Class : None)`;
  c.fillText(name, t.x, t.y, Math.max(w - 6 / z, 30 / z));
  c.restore();
}

function drawPlayer(c: CanvasRenderingContext2D, p: ActorRT): void {
  c.save();
  // A Character in the air (V7.95): seen from above, its shadow stays on the floor and it grows as it rises.
  if (p.character?.falling) {
    c.fillStyle = 'rgba(0, 0, 0, 0.35)';
    c.beginPath();
    c.arc(p.x, p.y, PLAYER_RADIUS * 0.9, 0, Math.PI * 2);
    c.fill();
    const k = 1 + Math.min(0.6, Math.max(0, feetZ(p) - p.character.groundZ) / 300);
    c.translate(p.x, p.y);
    c.scale(k, k);
    c.translate(-p.x, -p.y);
  }
  c.fillStyle = WORLD.player;
  c.strokeStyle = '#ffffff';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  const a = p.yaw * DEG;
  c.beginPath();
  c.moveTo(p.x + Math.cos(a) * PLAYER_RADIUS * 1.5, p.y + Math.sin(a) * PLAYER_RADIUS * 1.5);
  c.lineTo(p.x + Math.cos(a + 2.5) * PLAYER_RADIUS * 0.7, p.y + Math.sin(a + 2.5) * PLAYER_RADIUS * 0.7);
  c.lineTo(p.x + Math.cos(a - 2.5) * PLAYER_RADIUS * 0.7, p.y + Math.sin(a - 2.5) * PLAYER_RADIUS * 0.7);
  c.closePath();
  c.fillStyle = '#ffffff';
  c.fill();
  c.restore();
}

function drawPlayerStart(c: CanvasRenderingContext2D, ps: { x: number; y: number; yaw: number; tag?: string }, z: number, selected: boolean): void {
  c.save();
  c.strokeStyle = selected ? WORLD.selected : WORLD.start;
  c.lineWidth = 2.5 / z;
  c.setLineDash([6 / z, 5 / z]);
  c.beginPath();
  c.arc(ps.x, ps.y, PLAYER_RADIUS, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  const a = ps.yaw * DEG;
  c.beginPath();
  c.moveTo(ps.x, ps.y);
  c.lineTo(ps.x + Math.cos(a) * 60, ps.y + Math.sin(a) * 60);
  c.stroke();
  c.fillStyle = WORLD.label;
  c.font = `${12 / z}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'top';
  // Its Player Start Tag under it, as a reminder of what Choose Player Start can look for.
  c.fillText(ps.tag ? `Player Start · ${ps.tag}` : 'Player Start', ps.x, ps.y + PLAYER_RADIUS + 6 / z);
  c.restore();
}

/** Rough size of an actor, for selection and hit-testing. */
export function actorRadius(a: ActorRT): number {
  let r = 40;
  for (const comp of a.components) {
    const t = componentTransform(a, comp);
    const off = Math.hypot(t.x - a.x, t.y - a.y);
    const ext = comp.kind === 'StaticMesh' ? Math.hypot(comp.props.sizeX, comp.props.sizeY) / 2 : comp.kind === 'PointLight' ? 20 : 0;
    r = Math.max(r, off + ext);
  }
  return Math.min(r, 400);
}

function hexA(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha.toFixed(3)})`;
}
