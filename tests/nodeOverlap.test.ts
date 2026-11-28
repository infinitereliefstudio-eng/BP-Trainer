/**
 * Nodes drawn over one another in a starting project or a reference solution (V7.91, S1). The header icons of UI-5
 * (V7.89) made three solutions' nodes touch; they were moved apart. Older overlaps remain (noted in BACKLOG.md):
 * this test keeps their number per step from growing. Text is measured roughly (a little wider than the canvas's
 * system font), as no canvas is at hand here; a step whose overlaps are cleaned up can lower its entry.
 */
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/core/lessons';
import type { Project } from '../src/core/model/project';
import { contextFor } from '../src/core/nodes/registry';
import { layoutGraph } from '../src/editor/layout';
import known from './fixtures/node-overlaps.json';

const measure = (text: string, font: string) => text.length * (font.includes('600') ? 7.0 : 6.4);

/** Pairs of nodes (comments aside) whose boxes overlap, in every graph of the project. */
function overlaps(p: Project): number {
  let n = 0;
  for (const cls of p.classes)
    for (const g of cls.graphs) {
      const boxes = [...layoutGraph(g, contextFor(cls, p), measure).values()].filter((b) => b.style !== 'comment');
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i],
            b = boxes[j];
          if (a.node.x < b.node.x + b.w && b.node.x < a.node.x + a.w && a.node.y < b.node.y + b.h && b.node.y < a.node.y + a.h) n++;
        }
    }
  return n;
}

const KNOWN = known as Record<string, number>;

describe('nodes drawn over one another (V7.91)', () => {
  for (const l of LESSONS) {
    it(`${l.code ?? l.number} ${l.title}: no more than before`, () => {
      const start = l.setup();
      const solved = l.setup();
      l.solve(solved);
      expect(overlaps(start), 'starting project').toBeLessThanOrEqual(KNOWN[`${l.id}:start`] ?? 0);
      expect(overlaps(solved), 'reference solution').toBeLessThanOrEqual(KNOWN[`${l.id}:solution`] ?? 0);
    });
  }
});
