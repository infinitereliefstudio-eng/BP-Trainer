/**
 * The Character (3D-5, V7.95), as UE's ACharacter: Jump, Stop Jumping, Launch Character, Can Jump, its events On
 * Landed and On Jumped, and its Character Movement (Get Character Movement, Is Falling, Max Walk Speed…).
 * Behaviours: runtime/behaviors/character.ts.
 */
import { T, type PinType } from '../../types/pins';
import { dataIn, dataOut, execIn, execOut, type NodeContext, type NodeDefinition, type PinSpec } from '../definition';
import { selfIs } from './actorComponents';

const CAT = 'Character';
const MOVE_CAT = 'Character Movement';
const MOVE_TYPE: PinType = T.object('CharacterMovementComponent');

/** Target means self in a Character Blueprint; elsewhere it must be wired to a Character, as in UE. */
function characterTarget(ctx: NodeContext): PinSpec {
  return dataIn('target', 'Target', T.object('Character'), selfIs(ctx, 'Character') ? { defaultsToSelf: true } : { required: true });
}

const moveTarget = (): PinSpec => dataIn('target', 'Target', MOVE_TYPE, { required: true });

/** A float of the Character Movement that a node reads and writes, as UE's component variables. */
const SETTINGS: { key: string; name: string; text: string }[] = [
  { key: 'maxWalkSpeed', name: 'Max Walk Speed', text: 'la vitesse de marche, en cm/s (600 par défaut) : la monter fait courir (un sprint), la baisser fait ralentir' },
  { key: 'jumpZVelocity', name: 'Jump Z Velocity', text: 'la vitesse vers le haut que donne Jump, en cm/s (420 par défaut, ≈ 90 cm de saut)' },
  { key: 'gravityScale', name: 'Gravity Scale', text: 'le multiplicateur de la gravité du monde (1 par défaut ; 0,5 : on tombe deux fois moins vite)' },
];

export const characterNodes: NodeDefinition[] = [
  {
    id: 'character.jump',
    title: 'Jump',
    category: CAT,
    kind: 'function',
    description:
      'Fait sauter le Character : sa vitesse vers le haut devient Jump Z Velocity (Character Movement), puis la gravité le ramène au sol. Seulement depuis un sol : en l’air, Jump ne fait rien (Jump Max Count 1, comme dans UE). Dans le template Third Person, IA_Jump Started → Jump.',
    keywords: ['jump', 'sauter', 'saut', 'bondir', 'character'],
    pins: (_n, ctx) => [execIn(), characterTarget(ctx), execOut()],
  },
  {
    id: 'character.stopJumping',
    title: 'Stop Jumping',
    category: CAT,
    kind: 'function',
    description:
      'Relâche le saut demandé par Jump. Avec Jump Max Hold Time à 0 (le défaut d’UE), le saut a la même hauteur quoi qu’il arrive : Stop Jumping ne l’écourte pas. Dans le template Third Person, IA_Jump Completed → Stop Jumping.',
    keywords: ['stop jumping', 'arreter', 'saut', 'jump', 'relacher'],
    pins: (_n, ctx) => [execIn(), characterTarget(ctx), execOut()],
  },
  {
    id: 'character.launch',
    title: 'Launch Character',
    category: CAT,
    kind: 'function',
    description:
      'Lance le Character : Launch Velocity s’ajoute à sa vitesse, ou la remplace pour X et Y (XY Override) ou pour Z (Z Override). Il part en l’air (Falling), même depuis le sol : un tremplin, un souffle, un rebond.',
    keywords: ['launch', 'lancer', 'tremplin', 'propulser', 'rebond', 'character'],
    pins: (_n, ctx) => [
      execIn(),
      characterTarget(ctx),
      dataIn('velocity', 'Launch Velocity', T.vector),
      dataIn('xyOverride', 'XY Override', T.bool, { default: false }),
      dataIn('zOverride', 'Z Override', T.bool, { default: false }),
      execOut(),
    ],
  },
  {
    id: 'character.canJump',
    title: 'Can Jump',
    category: CAT,
    kind: 'pure',
    description: 'Vrai si Jump ferait sauter le Character maintenant : il est sur un sol (avec Jump Max Count 1, on ne saute pas en l’air).',
    keywords: ['can jump', 'peut sauter', 'saut', 'jump'],
    pins: (_n, ctx) => [characterTarget(ctx), dataOut('result', 'Return Value', T.bool)],
  },
  {
    id: 'character.getPlayerCharacter',
    title: 'Get Player Character',
    category: 'Game',
    kind: 'pure',
    description:
      'Le pion du joueur s’il est un Character, sinon None : comme Get Player Pawn, mais déjà du type Character (Jump, Get Character Movement…). Pour ses variables, il faut encore un Cast To vers son Blueprint.',
    keywords: ['player character', 'joueur', 'character', 'personnage', 'pion'],
    pins: [dataIn('index', 'Player Index', T.int, { default: 0 }), dataOut('result', 'Return Value', T.object('Character'))],
  },
  {
    id: 'character.getMovement',
    title: 'Get Character Movement',
    category: CAT,
    kind: 'pure',
    description:
      'Le Character Movement du Character (CharMoveComp) : le composant qui le fait marcher, tomber et sauter. On s’en sert comme Target de Is Falling, Set Max Walk Speed… Dans UE, c’est le composant « Character Movement » de la liste Components, qu’on fait glisser dans le graphe.',
    keywords: ['character movement', 'charmovecomp', 'mouvement', 'movement component'],
    pins: (_n, ctx) => [characterTarget(ctx), dataOut('result', 'Return Value', MOVE_TYPE)],
  },
  {
    id: 'movement.isFalling',
    title: 'Is Falling',
    category: MOVE_CAT,
    kind: 'pure',
    description: 'Vrai si le Character est en l’air (Movement Mode Falling) : il saute, ou il tombe d’un rebord. Faux quand il marche sur un sol.',
    keywords: ['is falling', 'tombe', 'en l air', 'saut', 'chute'],
    pins: [moveTarget(), dataOut('result', 'Return Value', T.bool)],
  },
  {
    id: 'movement.isMovingOnGround',
    title: 'Is Moving On Ground',
    category: MOVE_CAT,
    kind: 'pure',
    description: 'Vrai si le Character est sur un sol (Movement Mode Walking), qu’il bouge ou non. Le contraire de Is Falling ici.',
    keywords: ['is moving on ground', 'au sol', 'marche', 'walking'],
    pins: [moveTarget(), dataOut('result', 'Return Value', T.bool)],
  },
  ...SETTINGS.flatMap((s): NodeDefinition[] => [
    {
      id: `movement.get.${s.key}`,
      title: `Get ${s.name}`,
      category: MOVE_CAT,
      kind: 'pure',
      description: `Lit ${s.name} du Character Movement : ${s.text}.`,
      keywords: [s.name.toLowerCase(), 'get', 'character movement'],
      pins: [moveTarget(), dataOut('result', s.name, T.float)],
    },
    {
      id: `movement.set.${s.key}`,
      title: `Set ${s.name}`,
      category: MOVE_CAT,
      kind: 'function',
      description: `Change ${s.name} du Character Movement pendant la partie : ${s.text}. Sa valeur de départ est dans Class Settings › Character Movement.`,
      keywords: [s.name.toLowerCase(), 'set', 'character movement', 'changer'],
      pins: [execIn(), moveTarget(), dataIn('value', s.name, T.float), execOut()],
    },
  ]),
  {
    id: 'actor.getVelocity',
    title: 'Get Velocity',
    category: 'Transformation',
    kind: 'pure',
    description:
      'La vitesse de l’acteur, en cm/s : direction et vitesse en un seul vecteur (Vector Length donne la vitesse). Un Character a celle de son Character Movement (Z négatif quand il tombe), un Pawn celle de son Floating Pawn Movement ; dans l’appli, les autres acteurs n’ont pas de physique et rendent (0, 0, 0).',
    keywords: ['velocity', 'vitesse', 'get velocity', 'mouvement'],
    pins: [dataIn('target', 'Target', T.object('Actor'), { defaultsToSelf: true }), dataOut('result', 'Return Value', T.vector)],
  },
  {
    id: 'event.landed',
    title: 'Event On Landed',
    category: 'Events',
    kind: 'event',
    unique: true,
    allowedIn: ['event'],
    description:
      'Se déclenche quand le Character retombe sur un sol après un saut ou une chute (Movement Mode Falling → Walking). Hit dit sur quoi : l’acteur touché (le Floor, une plateforme…), Hit Location où s’arrête la capsule (son centre) et Hit Impact Point le point touché sous les pieds. Event Hit part aussi, une fois, avec ce sol.',
    keywords: ['landed', 'atterrir', 'retomber', 'sol', 'saut', 'chute', 'on landed'],
    pins: [
      execOut(),
      dataOut('hitActor', 'Hit Hit Actor', T.object('Actor')),
      dataOut('hitComponent', 'Hit Hit Component', T.object('PrimitiveComponent')),
      dataOut('location', 'Hit Location', T.vector),
      dataOut('impactPoint', 'Hit Impact Point', T.vector),
      dataOut('normal', 'Hit Normal', T.vector),
    ],
  },
  {
    id: 'event.jumped',
    title: 'Event On Jumped',
    category: 'Events',
    kind: 'event',
    unique: true,
    allowedIn: ['event'],
    description: 'Se déclenche quand le Character quitte le sol par un saut (Jump a réussi). Pas quand il tombe d’un rebord : là, rien ne se déclenche avant On Landed.',
    keywords: ['jumped', 'a saute', 'saut', 'on jumped'],
    pins: [execOut()],
  },
];

/** Events that exist only in a Character Blueprint (UE: ACharacter's own events). */
export const CHARACTER_ONLY = new Set(['event.landed', 'event.jumped']);
