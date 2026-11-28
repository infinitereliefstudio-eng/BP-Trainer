/**
 * What UE draws over a Blueprint graph (UI-5, V7.89), in screen space: the
 * breadcrumb at the top left (« BP_Lampe › Event Graph »), the zoom level at
 * the top right (« Zoom 1:1 », « Zoom -2 »…), and the BLUEPRINT watermark at
 * the bottom right. They are kept clear of the floating buttons' column.
 */
import { FAB_RAIL, BOTTOM_BAR } from '../framing';

/** UE's zoom levels of a graph (SGraphPanel): the label of each, by its scale. */
const ZOOM_LEVELS: [number, string][] = [
  [0.1, '-12'],
  [0.125, '-11'],
  [0.15, '-10'],
  [0.175, '-9'],
  [0.2, '-8'],
  [0.225, '-7'],
  [0.25, '-6'],
  [0.375, '-5'],
  [0.5, '-4'],
  [0.675, '-3'],
  [0.75, '-2'],
  [0.875, '-1'],
  [1, '1:1'],
  [1.25, '+1'],
  [1.375, '+2'],
  [1.5, '+3'],
  [1.675, '+4'],
  [1.75, '+5'],
  [1.875, '+6'],
  [2, '+7'],
];

/** « Zoom 1:1 », « Zoom -3 »: the level of UE nearest to the camera's scale (the app's zoom is continuous). */
export function zoomLabel(zoom: number): string {
  let best = ZOOM_LEVELS[0];
  for (const l of ZOOM_LEVELS) if (Math.abs(Math.log(l[0] / zoom)) < Math.abs(Math.log(best[0] / zoom))) best = l;
  return `Zoom ${best[1]}`;
}

/** The graph's name as UE writes it in its tab and breadcrumb. */
export function graphLabel(name: string, kind: string): string {
  if (kind === 'construction') return 'Construction Script';
  if (name === 'EventGraph') return 'Event Graph';
  return name;
}

export interface Marks {
  /** « BP_Lampe › Event Graph ». */
  crumb: string;
  zoom: number;
}

export function drawMarks(c: CanvasRenderingContext2D, m: Marks, width: number, height: number): void {
  const right = width - FAB_RAIL - 8;
  c.save();
  c.textBaseline = 'top';
  // The breadcrumb, large and faint, as UE's.
  c.font = '600 17px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  c.fillStyle = 'rgba(255,255,255,0.32)';
  c.textAlign = 'left';
  c.fillText(m.crumb, 12, 10);
  c.font = '600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  c.fillStyle = 'rgba(255,255,255,0.3)';
  c.textAlign = 'right';
  c.fillText(zoomLabel(m.zoom), right, 12);
  // The watermark.
  c.textBaseline = 'alphabetic';
  c.font = '800 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  c.fillStyle = 'rgba(255,255,255,0.07)';
  c.fillText('BLUEPRINT', right, height - BOTTOM_BAR - 10);
  c.restore();
}
