/**
 * The Third Person project (3D-8, V8.2), as UE's Third Person template is built: BP_ThirdPersonCharacter, a
 * Character with a CameraBoom (Spring Arm, 400 cm, Use Pawn Control Rotation) and a FollowCamera; IA_Move and IA_Look
 * in Axis2D (the joystick, the finger dragged on the right; Negate Y on the look, as the template's mouse) and IA_Jump;
 * its Event Graph: Add Movement Input along the Control Rotation's Right and Forward Vectors, Add Controller Yaw and
 * Pitch Input, Jump and Stop Jumping. Orient Rotation to Movement, Rotation Rate 500, Max Walk Speed 500, Jump Z
 * Velocity 700, Air Control 0,35, Use Controller Rotation Yaw off: the template's values. A small course of blocks to
 * walk around, jump on and see the camera pulled in by a wall.
 */
import { ProjectBuilder } from '../lessons/builder';
import { ensurePlayerInput } from '../lessons/ue5Input';
import { setOrientRotation } from '../model/characterMovement';
import type { Project } from '../model/project';
import { setInputValueType, setMapping } from '../operations/inputOps';
import { setPlayerClass } from '../operations/projectOps';

export function createThirdPersonProject(name = 'Third Person'): Project {
  const pb = new ProjectBuilder(name);
  const p = pb.project;
  const c = pb.blueprint('BP_ThirdPersonCharacter', 'Character');
  const boom = c.component('SpringArm', 'CameraBoom', { targetArmLength: 400, usePawnControlRotation: true, z: 0 });
  const cam = c.component('Camera', 'FollowCamera', { z: 0 });
  c.cls.components.find((x) => x.id === cam)!.parent = boom;
  c.cls.useControllerRotationYaw = false;
  c.cls.characterMovement = { maxWalkSpeed: 500, jumpZVelocity: 700, airControl: 0.35, rotationRateYaw: 500 };
  setOrientRotation(c.cls, true);
  const ok = setPlayerClass(p, c.cls.id);
  if (!ok.ok) throw new Error(ok.reason);

  const ids = ensurePlayerInput(p, ['Gamepad_Left2D', 'Mouse2D', 'SpaceBar'], { Gamepad_Left2D: 'IA_Move', Mouse2D: 'IA_Look', SpaceBar: 'IA_Jump' });
  const move = ids.get('Gamepad_Left2D')!;
  const look = ids.get('Mouse2D')!;
  setInputValueType(p, move, 'Axis2D');
  setInputValueType(p, look, 'Axis2D');
  const imc = p.mappingContexts[0];
  setMapping(p, imc.id, imc.mappings.findIndex((m) => m.action === look), { modifiers: [{ kind: 'Negate', x: false, y: true }] });

  // Movement Input: IA_Move → Add Movement Input along Right (X) and Forward (Y) of the Control Rotation's Yaw.
  const ev = c.node('input.action', { action: move }, {}, [64, 96]);
  const br = c.node('math.breakVector2D', {}, {}, [352, 320]);
  const rot = c.node('pawn.getControlRotation', {}, {}, [64, 480]);
  const brr = c.node('math.breakRotator', {}, {}, [352, 480]);
  const mk = c.node('math.makeRotator', {}, {}, [608, 480]);
  const right = c.node('math.getRightVector', {}, {}, [864, 400]);
  const fwd = c.node('math.getForwardVector', {}, {}, [864, 560]);
  const addR = c.node('pawn.addMovementInput', {}, {}, [1120, 96]);
  const addF = c.node('pawn.addMovementInput', {}, {}, [1440, 96]);
  c.link(ev, 'value', br, 'in').link(rot, 'result', brr, 'in').link(brr, 'yaw', mk, 'yaw').link(mk, 'result', right, 'rot').link(mk, 'result', fwd, 'rot');
  c.link(ev, 'triggered', addR, 'exec').link(right, 'result', addR, 'direction').link(br, 'x', addR, 'scale');
  c.link(addR, 'then', addF, 'exec').link(fwd, 'result', addF, 'direction').link(br, 'y', addF, 'scale');

  // Camera Input: IA_Look → Add Controller Yaw Input (X), Add Controller Pitch Input (Y).
  const lk = c.node('input.action', { action: look }, {}, [64, 800]);
  const brl = c.node('math.breakVector2D', {}, {}, [352, 960]);
  const yaw = c.node('pawn.addControllerYawInput', {}, {}, [640, 800]);
  const pitch = c.node('pawn.addControllerPitchInput', {}, {}, [960, 800]);
  c.link(lk, 'value', brl, 'in').link(lk, 'triggered', yaw, 'exec').link(brl, 'x', yaw, 'val').link(yaw, 'then', pitch, 'exec').link(brl, 'y', pitch, 'val');

  // Jump Input: Started → Jump, Completed → Stop Jumping.
  const jp = c.node('input.action', { action: ids.get('SpaceBar')! }, {}, [64, 1200]);
  const jump = c.node('character.jump', {}, {}, [480, 1200]);
  const stop = c.node('character.stopJumping', {}, {}, [480, 1360]);
  c.link(jp, 'started', jump, 'exec').link(jp, 'completed', stop, 'exec');

  // A small course: low blocks to jump on, a high wall that pulls the camera in.
  const block = (n: string, sx: number, sy: number, sz: number, color: string) => {
    const b = pb.blueprint(n);
    b.component('StaticMesh', 'Bloc', { sizeX: sx, sizeY: sy, sizeZ: sz, blocks: true, color });
    return b;
  };
  const low = block('BP_Marche', 200, 200, 40, '#64748b');
  const mid = block('BP_Caisse', 160, 160, 90, '#a16207');
  const high = block('BP_Plateforme', 300, 300, 200, '#475569');
  const wall = block('BP_Mur', 40, 800, 300, '#334155');
  pb.place(low, 500, 0);
  pb.place(mid, 750, 250);
  pb.place(high, 1050, 0);
  pb.place(wall, -500, 0);
  pb.playerStart(0, 0);
  return p;
}
