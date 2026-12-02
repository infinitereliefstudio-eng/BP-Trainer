/**
 * The pawn moved by its graph and the Control Rotation (3D-7, V8.1), as UE's template Third Person does it:
 * IA_Move → Add Movement Input along the camera's Forward and Right Vectors, IA_Look → Add Controller Yaw and Pitch
 * Input. A pawn whose graph calls Add Movement Input is no longer moved by the app (docs/PLAN_MARCHE_C.md, question 1).
 */
import { T } from '../../types/pins';
import { selfIs } from './actorComponents';
import { dataIn, dataOut, execIn, execOut, type NodeContext, type NodeDefinition, type PinSpec } from '../definition';

const CAT = 'Pawn|Input';

function pawnTarget(ctx: NodeContext): PinSpec {
  return dataIn('target', 'Target', T.object('Pawn'), selfIs(ctx, 'Pawn') ? { defaultsToSelf: true } : { required: true });
}

export const pawnControlNodes: NodeDefinition[] = [
  {
    id: 'pawn.addMovementInput',
    title: 'Add Movement Input',
    category: CAT,
    kind: 'function',
    description:
      'Demande au pion d’avancer dans la direction World Direction, multipliée par Scale Value (l’Action Value du joystick). Son composant de mouvement s’en sert dans la même image, après les entrées : le Character Movement d’un Character marche, le Floating Pawn Movement d’un Pawn vole (Z compris) ; un Pawn sans composant de mouvement reste sur place. Dès qu’un graphe du pion du joueur, d’un de ses Actor Components ou du Player Controller appelle ce nœud, l’appli ne le déplace plus d’elle-même, comme dans UE.',
    keywords: ['add movement input', 'mouvement', 'deplacer', 'avancer', 'move', 'joystick'],
    pins: (_n, ctx) => [
      execIn(),
      pawnTarget(ctx),
      dataIn('direction', 'World Direction', T.vector),
      dataIn('scale', 'Scale Value', T.float, { default: 1 }),
      dataIn('force', 'Force', T.bool, { default: false }),
      execOut(),
    ],
  },
  {
    id: 'pawn.addControllerYawInput',
    title: 'Add Controller Yaw Input',
    category: CAT,
    kind: 'function',
    description:
      'Tourne la Control Rotation du Player Controller à droite (Val positif) ou à gauche : c’est ce que fait IA_Look avec le X du glisser. Elle tourne une fois par image, après les entrées. La caméra et le pion (Use Controller Rotation Yaw) suivent cette rotation. Comme Add Movement Input, il fait du graphe le seul pilote du pion : l’appli ne le déplace plus (un canon qui ne fait que tourner reste en place, comme dans UE).',
    keywords: ['add controller yaw input', 'yaw', 'tourner', 'regarder', 'look', 'camera'],
    pins: (_n, ctx) => [execIn(), pawnTarget(ctx), dataIn('val', 'Val', T.float, { default: 0 }), execOut()],
  },
  {
    id: 'pawn.addControllerPitchInput',
    title: 'Add Controller Pitch Input',
    category: CAT,
    kind: 'function',
    description:
      'Lève ou baisse la Control Rotation du Player Controller : IA_Look avec le Y du glisser. Le Pitch reste entre -89,9° et 89,9° ; comme dans UE, Get Control Rotation le rend entre 0 et 360 (10° vers le bas : 350).',
    keywords: ['add controller pitch input', 'pitch', 'lever', 'baisser', 'regarder', 'look', 'camera'],
    pins: (_n, ctx) => [execIn(), pawnTarget(ctx), dataIn('val', 'Val', T.float, { default: 0 }), execOut()],
  },
  {
    id: 'pawn.getControlRotation',
    title: 'Get Control Rotation',
    category: CAT,
    kind: 'pure',
    description:
      'La rotation de son Player Controller : là où le joueur regarde (la caméra), pas là où le pion est tourné. Comme dans UE, chaque axe est entre 0 et 360 (un quart de tour à gauche : Yaw 270), alors que Get Actor Rotation va de -180 à 180. Avec Get Forward Vector et Get Right Vector, elle donne l’avant et la droite pour Add Movement Input.',
    keywords: ['get control rotation', 'controle', 'rotation', 'camera', 'regard'],
    pins: (_n, ctx) => [pawnTarget(ctx), dataOut('result', 'Return Value', T.rotator)],
  },
  {
    id: 'math.getForwardVector',
    title: 'Get Forward Vector',
    category: 'Math|Rotator',
    kind: 'pure',
    description: 'L’avant d’une rotation : le vecteur de longueur 1 de son axe X. Le template l’utilise sur la Control Rotation (son Yaw seul) pour le Y du joystick.',
    keywords: ['get forward vector', 'avant', 'forward', 'direction', 'rotator'],
    pins: [dataIn('rot', 'In Rot', T.rotator), dataOut('result', 'Return Value', T.vector)],
  },
  {
    id: 'math.getRightVector',
    title: 'Get Right Vector',
    category: 'Math|Rotator',
    kind: 'pure',
    description: 'La droite d’une rotation : le vecteur de longueur 1 de son axe Y. Le template l’utilise sur la Control Rotation (son Yaw seul) pour le X du joystick.',
    keywords: ['get right vector', 'droite', 'right', 'direction', 'rotator'],
    pins: [dataIn('rot', 'In Rot', T.rotator), dataOut('result', 'Return Value', T.vector)],
  },
];
