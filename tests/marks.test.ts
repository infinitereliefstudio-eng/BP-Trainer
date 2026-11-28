/** UI-5 (V7.89): what UE writes over a graph, the zoom level and the graph's name. */
import { describe, expect, it } from 'vitest';
import { graphLabel, zoomLabel } from '../src/editor/render/marks';
import { HEADER_ICON } from '../src/editor/theme';

describe('the marks over a graph', () => {
  it('the zoom level is UE’s nearest one', () => {
    expect(zoomLabel(1)).toBe('Zoom 1:1');
    expect(zoomLabel(1.02)).toBe('Zoom 1:1');
    expect(zoomLabel(0.5)).toBe('Zoom -4');
    expect(zoomLabel(0.2)).toBe('Zoom -8');
    expect(zoomLabel(2)).toBe('Zoom +7');
    expect(zoomLabel(2.5)).toBe('Zoom +7');
    expect(zoomLabel(1.3)).toBe('Zoom +1');
  });

  it('the graph’s name as in UE’s tabs and breadcrumb', () => {
    expect(graphLabel('EventGraph', 'event')).toBe('Event Graph');
    expect(graphLabel('UserConstructionScript', 'construction')).toBe('Construction Script');
    expect(graphLabel('AllumerTout', 'function')).toBe('AllumerTout');
  });

  it('events, functions, flow control and latent actions have their header icon; variables and comments none', () => {
    expect(HEADER_ICON.event).toBe('event');
    expect(HEADER_ICON.pure).toBe('function');
    expect(HEADER_ICON.flow).toBe('macro');
    expect(HEADER_ICON.latent).toBe('clock');
    expect(HEADER_ICON.variable).toBeUndefined();
    expect(HEADER_ICON.comment).toBeUndefined();
  });
});
