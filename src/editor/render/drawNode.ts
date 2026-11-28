/** Paints one node, in world coordinates (the caller applies the camera). */
import type { PinSpec } from '@core/nodes/definition';
import type { NodeGeom } from '../layout';
import { GRAPH, HEADER_COLOR, HEADER_ICON, HEADER_ICON_W, METRICS } from '../theme';
import { drawHeaderIcon, drawPin, pinColor, roundRect } from './primitives';

export interface NodePaintState {
  selected: boolean;
  error: boolean;
  pendingPin?: string;
  /** Returns false for pins a wire being dragged cannot plug into. */
  pinEnabled?: (p: PinSpec) => boolean;
  breakpoint?: boolean;
  /** Execution is stopped just before this node. */
  paused?: boolean;
  /** 1 when the node just ran, fading to 0. */
  heat?: number;
}

export function drawNode(c: CanvasRenderingContext2D, g: NodeGeom, s: NodePaintState): void {
  if (g.style === 'comment') {
    drawComment(c, g, s);
    return;
  }
  if (g.style === 'knot') {
    drawKnot(c, g, s);
    return;
  }
  const { x, y } = g.node;
  const r = g.style === 'getter' ? g.h / 2 : METRICS.radius;

  // Body
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.55)';
  c.shadowBlur = 10;
  c.shadowOffsetY = 3;
  roundRect(c, x, y, g.w, g.h, r);
  c.fillStyle = GRAPH.nodeBody;
  c.fill();
  c.restore();

  // Header
  if (g.style === 'standard' && g.def) {
    const [top, bottom] = HEADER_COLOR[g.def.kind];
    const grad = c.createLinearGradient(x, y, x + g.w, y);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    c.save();
    roundRect(c, x, y, g.w, g.h, r);
    c.clip();
    c.fillStyle = grad;
    c.fillRect(x, y, g.w, g.headerH);
    const sheen = c.createLinearGradient(x, y, x, y + g.headerH);
    sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
    c.fillStyle = sheen;
    c.fillRect(x, y, g.w, g.headerH);
    c.restore();
    c.fillStyle = GRAPH.text;
    c.font = METRICS.font;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    // The header's icon, as UE's (UI-5, V7.89), and a light sheen on the top half of the header.
    const icon = HEADER_ICON[g.def.kind];
    const tx = x + METRICS.padX + (icon ? HEADER_ICON_W - 2 : 0);
    if (icon) drawHeaderIcon(c, icon, x + METRICS.padX + 7, y + g.headerH / 2);
    c.fillText(g.title, tx, y + g.headerH / 2 + 0.5);
  } else if (g.style === 'compact') {
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.font = METRICS.symbolFont;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const leftEdge = Math.max(...g.pins.filter((p) => p.spec.dir === 'in').map((p) => (p.value ? p.value.x + p.value.w : 18)), 18);
    c.fillText(g.def?.symbol ?? g.title, x + (leftEdge + g.w - 14) / 2, y + g.h / 2 + 1);
  } else if (g.style === 'getter') {
    c.fillStyle = GRAPH.text;
    c.font = METRICS.font;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(g.title, x + 14, y + g.h / 2 + 0.5);
  }

  // Outline
  if (s.heat && s.heat > 0) {
    roundRect(c, x - 3, y - 3, g.w + 6, g.h + 6, r + 3);
    c.lineWidth = 4;
    c.strokeStyle = `rgba(255, 214, 90, ${0.75 * s.heat})`;
    c.stroke();
  }
  roundRect(c, x, y, g.w, g.h, r);
  c.lineWidth = s.paused ? 4 : s.selected || s.error ? 2.5 : 1;
  c.strokeStyle = s.paused ? GRAPH.paused : s.error ? GRAPH.error : s.selected ? GRAPH.selected : GRAPH.nodeBorder;
  c.stroke();
  if (s.paused) drawPausedArrow(c, x + g.w / 2, y - 6);
  if (s.breakpoint) {
    c.beginPath();
    c.arc(x + 1, y + 1, 7, 0, Math.PI * 2);
    c.fillStyle = GRAPH.breakpoint;
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#2a0000';
    c.stroke();
  }

  // Pins
  c.font = METRICS.labelFont;
  c.textBaseline = 'middle';
  for (const p of g.pins) {
    const px = x + p.x;
    const py = y + p.y;
    const enabled = s.pinEnabled ? s.pinEnabled(p.spec) : true;
    const alpha = enabled ? 1 : 0.25;
    if (s.pendingPin === p.spec.id) {
      c.save();
      c.strokeStyle = GRAPH.pending;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(px, py, 11, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    drawPin(c, px, py, p.spec.type, p.linked, alpha, p.spec.byRef);
    c.globalAlpha = alpha;
    if (!p.spec.hideName && p.spec.name) {
      c.fillStyle = GRAPH.text;
      if (p.spec.dir === 'in') {
        c.textAlign = 'left';
        c.fillText(p.spec.name, x + p.labelX, py);
      } else {
        c.textAlign = 'right';
        c.fillText(p.spec.name, x + p.labelX, py);
      }
    }
    if (p.value) drawValueBox(c, x, y, p);
    else if (p.spec.dir === 'in' && p.spec.defaultsToSelf && !p.linked) {
      c.fillStyle = GRAPH.textDim;
      c.textAlign = 'left';
      const lw = c.measureText(p.spec.name).width;
      c.fillText('self', x + p.labelX + lw + 8, py);
    }
    c.globalAlpha = 1;
  }
}

/** Comment: a tinted box with a title bar and a resize grip, drawn behind nodes. */
function drawComment(c: CanvasRenderingContext2D, g: NodeGeom, s: NodePaintState): void {
  const { x, y } = g.node;
  const color = String(g.node.config.color ?? '#ffffff');
  c.save();
  c.globalAlpha = 0.1;
  c.fillStyle = color;
  c.fillRect(x, y, g.w, g.h);
  c.globalAlpha = 0.28;
  c.fillRect(x, y, g.w, g.headerH);
  c.restore();
  c.lineWidth = s.selected ? 2.5 : 1;
  c.strokeStyle = s.selected ? GRAPH.selected : 'rgba(255,255,255,0.25)';
  c.strokeRect(x, y, g.w, g.h);
  c.save();
  c.beginPath();
  c.rect(x + 4, y, g.w - 8, g.headerH);
  c.clip();
  c.fillStyle = GRAPH.text;
  c.font = METRICS.commentFont;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText(g.title, x + 10, y + g.headerH / 2 + 1);
  c.restore();
  // Resize grip, bottom right.
  c.strokeStyle = 'rgba(255,255,255,0.45)';
  c.lineWidth = 1.5;
  c.beginPath();
  for (const d of [8, 14, 20]) {
    c.moveTo(x + g.w - d, y + g.h - 3);
    c.lineTo(x + g.w - 3, y + g.h - d);
  }
  c.stroke();
}

/** Reroute: a dot in the colour of the wire it carries. */
function drawKnot(c: CanvasRenderingContext2D, g: NodeGeom, s: NodePaintState): void {
  const { x, y } = g.node;
  const t = g.pins[0]?.spec.type;
  const cx = x + g.w / 2,
    cy = y + g.h / 2;
  if (s.heat && s.heat > 0) {
    c.beginPath();
    c.arc(cx, cy, 12, 0, Math.PI * 2);
    c.fillStyle = `rgba(255, 214, 90, ${0.6 * s.heat})`;
    c.fill();
  }
  c.beginPath();
  c.arc(cx, cy, 7, 0, Math.PI * 2);
  c.fillStyle = t ? pinColor(t) : GRAPH.text;
  c.fill();
  c.lineWidth = s.selected || s.paused ? 2.5 : 1;
  c.strokeStyle = s.paused ? GRAPH.paused : s.error ? GRAPH.error : s.selected ? GRAPH.selected : 'rgba(0,0,0,0.6)';
  c.stroke();
  if (s.breakpoint) {
    c.beginPath();
    c.arc(x + 2, y + 2, 5, 0, Math.PI * 2);
    c.fillStyle = GRAPH.breakpoint;
    c.fill();
  }
}

/** The big arrow UE shows above the node where execution stopped. */
function drawPausedArrow(c: CanvasRenderingContext2D, cx: number, bottom: number): void {
  c.beginPath();
  c.moveTo(cx, bottom);
  c.lineTo(cx - 13, bottom - 16);
  c.lineTo(cx - 5, bottom - 16);
  c.lineTo(cx - 5, bottom - 30);
  c.lineTo(cx + 5, bottom - 30);
  c.lineTo(cx + 5, bottom - 16);
  c.lineTo(cx + 13, bottom - 16);
  c.closePath();
  c.fillStyle = GRAPH.paused;
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = '#3a2c00';
  c.stroke();
}

function drawValueBox(c: CanvasRenderingContext2D, nx: number, ny: number, p: NodeGeom['pins'][number]): void {
  const v = p.value!;
  const bx = nx + v.x;
  const by = ny + v.y;
  if (p.spec.type.category === 'struct') {
    // A Linear Color shows as a swatch of its colour.
    roundRect(c, bx, by, v.w, v.h, 3);
    c.fillStyle = v.text;
    c.fill();
    c.strokeStyle = GRAPH.valueBorder;
    c.lineWidth = 1;
    c.stroke();
    return;
  }
  if (p.spec.type.category === 'bool') {
    roundRect(c, bx, by + 1, 16, 16, 3);
    c.fillStyle = GRAPH.valueBg;
    c.fill();
    c.strokeStyle = GRAPH.valueBorder;
    c.lineWidth = 1;
    c.stroke();
    if (v.text === 'true') {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(bx + 3.5, by + 9.5);
      c.lineTo(bx + 7, by + 13);
      c.lineTo(bx + 13, by + 5);
      c.stroke();
    }
    return;
  }
  roundRect(c, bx, by, v.w, v.h, 3);
  c.fillStyle = GRAPH.valueBg;
  c.fill();
  c.strokeStyle = GRAPH.valueBorder;
  c.lineWidth = 1;
  c.stroke();
  c.save();
  c.beginPath();
  c.rect(bx + 2, by, v.w - 4, v.h);
  c.clip();
  c.fillStyle = GRAPH.text;
  c.textAlign = 'left';
  c.fillText(v.text, bx + 6, by + v.h / 2 + 0.5);
  c.restore();
}
