/** 3D-8 (V8.2) : Spring Arm et Camera, la vue de Play, le projet Third Person. */
import { describe, expect, it } from 'vitest';
import { ProjectBuilder } from '../src/core/lessons/builder';
import { setPlayerClass } from '../src/core/operations/projectOps';
import { PROBE_SIZE, pawnView } from '../src/core/runtime/pawnCamera';
import { Simulation } from '../src/core/runtime/simulation';
import { parseProject, serializeProject } from '../src/core/serialization/serialize';
import { createThirdPersonProject } from '../src/core/templates/thirdPersonProject';

const run = (s: Simulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.step();
};

function play(p = createThirdPersonProject()) {
  const s = new Simulation(p);
  s.start();
  s.step();
  return s;
}

describe('the pawn’s Camera (3D-8)', () => {
  it('the Third Person project: its graph moves the Character, its CameraBoom holds the camera 400 cm behind, at its capsule centre', () => {
    const s = play();
    expect(s.movesByGraph).toBe(true);
    const v = pawnView(s)!;
    expect(v.x).toBeCloseTo(-400, 3);
    expect(v.y).toBeCloseTo(0, 3);
    expect(v.z).toBeCloseTo(90, 3);
    expect(v.fov).toBe(90);
  });

  it('IA_Look turns the Control Rotation, and the camera around the Character (Use Pawn Control Rotation)', () => {
    const s = play();
    s.addLook(36 / 0.07, 0); // 90°
    s.step();
    const v = pawnView(s)!;
    expect(v.yaw).toBeCloseTo(90, 3);
    expect(v.x).toBeCloseTo(s.player.x, 3);
    expect(v.y).toBeCloseTo(s.player.y - 400, 3);
  });

  it('a drag up looks up with the template’s Negate Y; the camera goes down behind', () => {
    const s = play();
    s.addLook(0, -100);
    s.step();
    expect(s.controlRotation.pitch).toBeCloseTo(17.5, 3);
    expect(pawnView(s)!.z).toBeLessThan(s.player.z);
  });

  it('the joystick walks it toward the camera’s forward, and Orient Rotation to Movement turns it', () => {
    const s = play();
    s.addLook(36 / 0.07, 0);
    s.step();
    s.move = { x: 0, y: -1 };
    run(s, 1);
    expect(s.player.y).toBeGreaterThan(300);
    expect(s.player.yaw).toBeCloseTo(90, 0);
  });

  it('a wall between the pivot and the camera pulls it in (Do Collision Test, Probe Size 12)', () => {
    const s = play();
    s.player.x = -300; // the wall's near face is at x -480
    const v = pawnView(s)!;
    expect(v.x).toBeCloseTo(-480 + PROBE_SIZE, 3);
  });

  it('no Camera: no pawn view (the app’s follow camera); a Camera with Use Pawn Control Rotation and no arm: first person', () => {
    const pb = new ProjectBuilder('t');
    const j = pb.blueprint('BP_Joueur', 'Character');
    setPlayerClass(pb.project, j.cls.id);
    pb.playerStart(0, 0);
    expect(pawnView(play(pb.project))).toBeUndefined();
    j.component('Camera', 'Yeux', { z: 60, usePawnControlRotation: true });
    const s = play(pb.project);
    s.controlRotation.pitch = 20;
    const v = pawnView(s)!;
    expect([v.x, v.y, v.z, v.pitch]).toEqual([0, 0, 150, 20]);
  });

  it('format 22 keeps the Spring Arm and the Camera', () => {
    const p = createThirdPersonProject();
    const back = parseProject(serializeProject(p));
    const c = back.classes.find((x) => x.name === 'BP_ThirdPersonCharacter')!;
    const boom = c.components.find((x) => x.kind === 'SpringArm')!;
    expect(boom.props.targetArmLength).toBe(400);
    expect(boom.props.usePawnControlRotation).toBe(true);
    expect(c.components.find((x) => x.kind === 'Camera')!.parent).toBe(boom.id);
  });
});
