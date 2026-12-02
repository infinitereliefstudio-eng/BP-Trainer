/**
 * Possess and Unpossess (3D-9, V8.3), as UE's AController: the Player Controller lets go of its pawn and takes
 * another one. The pawn let go stays in the level; the camera, the input and the Control Rotation go to the new one.
 * Event Possessed and Event Unpossessed are a Pawn's own events (APawn::ReceivePossessed, ReceiveUnpossessed).
 */
import { T } from '../../types/pins';
import { selfIs } from './actorComponents';
import { dataIn, dataOut, execIn, execOut, type NodeContext, type NodeDefinition, type PinSpec } from '../definition';

export function controllerTarget(ctx: NodeContext): PinSpec {
  return dataIn('target', 'Target', T.object('Controller'), selfIs(ctx, 'Controller') ? { defaultsToSelf: true } : { required: true });
}

export const possessionNodes: NodeDefinition[] = [
  {
    id: 'controller.possess',
    title: 'Possess',
    category: 'Pawn',
    kind: 'function',
    description:
      'Le Controller prend le pion In Pawn : il lâche d’abord le sien (son Event Unpossessed part), puis In Pawn reçoit Event Possessed. Les entrées, la caméra et la Control Rotation (qui prend la rotation du nouveau pion) passent à In Pawn ; l’ancien pion reste dans le niveau, immobile. Avec None, rien ne change.',
    keywords: ['possess', 'posseder', 'prendre', 'pion', 'pawn', 'vehicule', 'drone', 'monter', 'controller'],
    pins: (_n, ctx) => [execIn(), controllerTarget(ctx), dataIn('pawn', 'In Pawn', T.object('Pawn')), execOut()],
  },
  {
    id: 'controller.unpossess',
    title: 'Unpossess',
    category: 'Pawn',
    kind: 'function',
    description:
      'Le Controller lâche son pion (son Event Unpossessed part) et n’en a plus aucun : le pion reste dans le niveau, il n’entend plus les entrées, Get Controlled Pawn et Get Player Pawn rendent None. La vue ne suit plus aucun pion jusqu’au prochain Possess.',
    keywords: ['unpossess', 'lacher', 'quitter', 'pion', 'pawn', 'descendre', 'controller'],
    pins: (_n, ctx) => [execIn(), controllerTarget(ctx), execOut()],
  },
  {
    id: 'controller.getControlledPawn',
    title: 'Get Controlled Pawn',
    category: 'Pawn',
    kind: 'pure',
    description:
      'Le pion que ce Controller possède en ce moment, None s’il n’en a aucun (après Unpossess, ou si son pion est détruit). C’est l’inverse de Get Controller, qui part du pion.',
    keywords: ['get controlled pawn', 'get pawn', 'pion', 'pawn', 'controller', 'possede'],
    pins: (_n, ctx) => [controllerTarget(ctx), dataOut('result', 'Return Value', T.object('Pawn'))],
  },
  {
    id: 'controller.setControlRotation',
    title: 'Set Control Rotation',
    category: 'Pawn',
    kind: 'function',
    description:
      'Remplace la Control Rotation du Controller par New Rotation : là où regarde la caméra d’un Spring Arm à Use Pawn Control Rotation, et le Yaw que prend un pion à Use Controller Rotation Yaw. Sert à remettre la vue droite (Pitch 0) ou à tourner le joueur d’un coup. Possess, lui, la remet déjà à la rotation du nouveau pion : pour garder la direction où l’on regardait, lis Get Control Rotation avant le Possess et rends-la après. Comme dans UE, elle est ramenée entre 0 et 360 à l’image suivante.',
    keywords: ['set control rotation', 'control rotation', 'rotation', 'camera', 'vue', 'regard', 'controller', 'tourner'],
    pins: (_n, ctx) => [execIn(), controllerTarget(ctx), dataIn('rot', 'New Rotation', T.rotator), execOut()],
  },
  {
    id: 'event.possessed',
    title: 'Event Possessed',
    category: 'Events',
    kind: 'event',
    unique: true,
    allowedIn: ['event'],
    description:
      'Se déclenche quand un Controller prend ce pion (Possess). Le pion du joueur le reçoit aussi au lancement, avant son Event BeginPlay : le Player Controller le possède dès qu’il est créé. New Controller est ce Controller.',
    keywords: ['possessed', 'possede', 'possess', 'controller', 'pion', 'on possessed'],
    pins: [execOut(), dataOut('newController', 'New Controller', T.object('Controller'))],
  },
  {
    id: 'event.unpossessed',
    title: 'Event Unpossessed',
    category: 'Events',
    kind: 'event',
    unique: true,
    allowedIn: ['event'],
    description:
      'Se déclenche quand le Controller lâche ce pion : Unpossess, ou un Possess vers un autre pion. Old Controller est celui qui l’avait. Le pion reste dans le niveau.',
    keywords: ['unpossessed', 'unpossess', 'lache', 'controller', 'pion', 'on unpossessed'],
    pins: [execOut(), dataOut('oldController', 'Old Controller', T.object('Controller'))],
  },
];

/** Events that exist only in a Pawn Blueprint (a Character included): UE's APawn events. */
export const PAWN_ONLY = new Set(['event.possessed', 'event.unpossessed']);
