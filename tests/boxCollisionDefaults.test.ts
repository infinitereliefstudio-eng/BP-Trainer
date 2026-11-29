/** V7.98 (revue de la marche B, P1) : une Box Collision neuve comme dans UE ; les zones des leçons, écrites. */
import { describe, expect, it } from 'vitest';
import { ProjectBuilder } from '../src/core/lessons/builder';
import { LESSONS } from '../src/core/lessons';
import { locationZ, sizeZOf } from '../src/core/model/heights';
import { addComponent, UE_BOX_SIZE } from '../src/core/operations/classOps';

describe('Box Collision defaults (V7.98)', () => {
  it('a new one is UE’s: Box Extent 32 × 32 × 32 (a 64 cm cube), Location Z 0', () => {
    const pb = new ProjectBuilder('t');
    const b = pb.blueprint('BP_Zone');
    const c = addComponent(b.cls, 'BoxCollision');
    expect(UE_BOX_SIZE).toBe(64);
    expect([c.props.sizeX, c.props.sizeY, c.props.sizeZ, c.props.z]).toEqual([64, 64, 64, 0]);
  });

  it('every lesson zone has its heights written (no guess), on the floor unless placed higher', () => {
    let zones = 0;
    for (const lesson of LESSONS) {
      const p = lesson.setup();
      for (const cls of p.classes)
        for (const c of cls.components.filter((k) => k.kind === 'BoxCollision')) {
          zones++;
          expect(typeof c.props.sizeZ, `${lesson.id} ${cls.name}.${c.name}`).toBe('number');
          expect(typeof c.props.z, `${lesson.id} ${cls.name}.${c.name}`).toBe('number');
          expect(locationZ(c, cls.components)).toBe(c.props.z);
          expect(sizeZOf(c)).toBe(c.props.sizeZ);
        }
    }
    expect(zones).toBeGreaterThan(50);
  });
});
