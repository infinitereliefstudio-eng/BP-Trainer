/**
 * 3D-10 (V8.6, docs/PLAN_MARCHE_C.md): the Third Person template rebuilt step by step, then a drone to pilot and leave,
 * at the end of the Avancé, after « Sauter et tomber ». The player is a Character, as in the template.
 *
 * - « Avancer par le graphe » (discover): IA_Deplacer in Axis2D (the joystick) → Break Vector 2D → two Add Movement
 *   Input along fixed world axes. As long as the graph calls no Add Movement Input, the app moves the pawn itself.
 * - « La caméra à l’épaule » (discover): a Spring Arm and a Camera on it (Use Pawn Control Rotation), IA_Regarder (the
 *   finger dragged on the right) → Add Controller Yaw Input, Add Controller Pitch Input.
 * - « Marcher où l’on regarde » (guided): the directions from the Control Rotation's Yaw (Get Control Rotation, Break
 *   Rotator, Make Rotator, Get Forward / Right Vector); Use Controller Rotation Yaw off, Orient Rotation to Movement on:
 *   the template's graph and settings.
 * - « Le drone » (discover): a Pawn with a Floating Pawn Movement, Possess from the Character and back (Get Controller,
 *   Possess, a reference to the pilot kept in the drone).
 */
import { setOrientRotation } from '../../model/characterMovement';
import { inheritedView } from '../../model/inheritance';
import type { Project } from '../../model/project';
import { setInputValueType, setMapping } from '../../operations/inputOps';
import { setPlayerClass } from '../../operations/projectOps';
import { normalizeAxis } from '../../runtime/controlRotation';
import { pawnView } from '../../runtime/pawnCamera';
import { T } from '../../types/pins';
import { type ClassBuilder, edit, ProjectBuilder } from '../builder';
import { countPrints, noRuntimeErrors, notion, usesNode } from '../checks';
import type { CheckContext, Lesson, ScenarioStep } from '../types';
import { ensurePlayerInput } from '../ue5Input';
import { wireJump } from './jumping';
import { say } from './kit';

export const TP_MODULE = 'Le personnage et la caméra';
const MOVE = 'IA_Deplacer';
const LOOK = 'IA_Regarder';
const USE = 'IA_Interagir';
const JUMP = 'IA_Sauter';

/** 514 px of finger to the right: Mouse X 36 (× 0,07), × Input Yaw Scale 2,5 = 90°. */
const QUARTER = 514;

type Action = 'move' | 'look' | 'use' | 'jump';
const KEYS = { move: 'Gamepad_Left2D', look: 'Mouse2D', use: 'E', jump: 'SpaceBar' } as const;
const NAMES = { Gamepad_Left2D: MOVE, Mouse2D: LOOK, E: USE, SpaceBar: JUMP };

/** IMC_Joueur gets the actions asked: IA_Deplacer and IA_Regarder in Axis2D (the look with Negate Y, as the template's mouse). */
function input(p: Project, actions: Action[]): void {
  const ids = ensurePlayerInput(
    p,
    actions.map((a) => KEYS[a]),
    NAMES,
  );
  if (actions.includes('move')) setInputValueType(p, ids.get('Gamepad_Left2D')!, 'Axis2D');
  if (actions.includes('look')) {
    const look = ids.get('Mouse2D')!;
    setInputValueType(p, look, 'Axis2D');
    const imc = p.mappingContexts![0];
    setMapping(p, imc.id, imc.mappings.findIndex((m) => m.action === look), { modifiers: [{ kind: 'Negate', x: false, y: true }] });
  }
}

const action = (p: Project, name: string): string => p.inputActions!.find((a) => a.name === name)!.id;

/** BP_Joueur, a Character, the Default Pawn Class. */
function characterPlayer(pb: ProjectBuilder): ClassBuilder {
  const b = pb.blueprint('BP_Joueur', 'Character');
  const r = setPlayerClass(pb.project, b.cls.id);
  if (!r.ok) throw new Error(r.reason);
  return b;
}

/** IA_Deplacer → Break Vector 2D → Add Movement Input (1, 0, 0) × Y, then (0, 1, 0) × X: « Avancer par le graphe ». */
function wireFixedMove(b: ClassBuilder): void {
  const ev = b.node('input.action', { action: action(b.project!, MOVE) }, {}, [64, 96]);
  const br = b.node('math.breakVector2D', {}, {}, [360, 300]);
  const fwd = b.node('pawn.addMovementInput', {}, { direction: { x: 1, y: 0, z: 0 } }, [700, 96]);
  const right = b.node('pawn.addMovementInput', {}, { direction: { x: 0, y: 1, z: 0 } }, [1040, 96]);
  b.link(ev, 'value', br, 'in').link(ev, 'triggered', fwd, 'exec').link(br, 'y', fwd, 'scale').link(fwd, 'then', right, 'exec').link(br, 'x', right, 'scale');
}

/** A CameraBoom (Spring Arm, Use Pawn Control Rotation) and a FollowCamera on it, as the template's. */
function addCamera(b: ClassBuilder, length = 400): void {
  const boom = b.component('SpringArm', 'CameraBoom', { targetArmLength: length, usePawnControlRotation: true, z: 0 });
  const cam = b.component('Camera', 'FollowCamera', { z: 0 });
  b.cls.components.find((c) => c.id === cam)!.parent = boom;
}

/** IA_Regarder → Break Vector 2D → Add Controller Yaw Input (X) → Add Controller Pitch Input (Y). */
function wireLook(b: ClassBuilder, at: [number, number] = [64, 640]): void {
  const ev = b.node('input.action', { action: action(b.project!, LOOK) }, {}, at);
  const br = b.node('math.breakVector2D', {}, {}, [at[0] + 300, at[1] + 200]);
  const yaw = b.node('pawn.addControllerYawInput', {}, {}, [at[0] + 640, at[1]]);
  const pitch = b.node('pawn.addControllerPitchInput', {}, {}, [at[0] + 960, at[1]]);
  b.link(ev, 'value', br, 'in').link(ev, 'triggered', yaw, 'exec').link(br, 'x', yaw, 'val').link(yaw, 'then', pitch, 'exec').link(br, 'y', pitch, 'val');
}

/** The two Add Movement Input take their World Direction from the Control Rotation's Yaw (Forward for Y, Right for X). */
function wireCameraDirections(b: ClassBuilder): void {
  const adds = Object.values(b.graph.nodes)
    .filter((n) => n.def === 'pawn.addMovementInput')
    .sort((p, q) => p.x - q.x);
  const rot = b.node('pawn.getControlRotation', {}, {}, [64, 1080]);
  const brr = b.node('math.breakRotator', {}, {}, [360, 1080]);
  const mk = b.node('math.makeRotator', {}, {}, [640, 1080]);
  const fwd = b.node('math.getForwardVector', {}, {}, [920, 1000]);
  const right = b.node('math.getRightVector', {}, {}, [920, 1180]);
  b.link(rot, 'result', brr, 'in').link(brr, 'yaw', mk, 'yaw').link(mk, 'result', fwd, 'rot').link(mk, 'result', right, 'rot');
  b.link(fwd, 'result', adds[0].id, 'direction').link(right, 'result', adds[1].id, 'direction');
}

/** The template's settings: the Character turns toward where it walks, not with the camera. */
function templateSettings(b: ClassBuilder): void {
  b.cls.useControllerRotationYaw = false;
  setOrientRotation(b.cls, true);
}

/** A zone that says when the player is in it (Cast To BP_Joueur → Print String, once). */
function beacon(pb: ProjectBuilder, player: ClassBuilder, name: string, text: string, size = 300): ClassBuilder {
  const b = pb.blueprint(name);
  b.component('StaticMesh', 'Plaque', { sizeX: size - 40, sizeY: size - 40, sizeZ: 4, color: '#16a34a', blocks: false });
  b.component('BoxCollision', 'Zone', { sizeX: size, sizeY: size });
  const ev = b.node('event.actorBeginOverlap', {}, {}, [64, 96]);
  const cast = b.node('cast.to', { class: player.cls.id }, {}, [340, 96]);
  const once = b.node('flow.doOnce', {}, {}, [640, 96]);
  b.link(ev, 'then', cast, 'exec').link(ev, 'other', cast, 'object').link(cast, 'then', once, 'exec').link(once, 'completed', say(b, [900, 96], text), 'exec');
  return b;
}

/** A pillar to look at, 3 m high. */
function pillar(pb: ProjectBuilder): ClassBuilder {
  const b = pb.blueprint('BP_Pilier');
  b.component('StaticMesh', 'Pilier', { shape: 'cylinder', sizeX: 60, sizeY: 60, sizeZ: 300, color: '#94a3b8', blocks: true });
  return b;
}

const graphMoves = (cx: CheckContext) => cx.sim.movesByGraph;
const APP_MOVES =
  'C’est encore l’appli qui déplace le joueur au joystick : son graphe n’appelle aucun Add Movement Input. Dans BP_Joueur, IA_Deplacer (Triggered) → Add Movement Input.';
const round = (n: number) => Math.round(n);
const yawOf = (cx: CheckContext) => ((cx.sim.player.yaw % 360) + 540) % 360 - 180;

// ---------------------------------------------------- Avancer par le graphe

const FIRST = 'Balise 1';
const SECOND = 'Balise 2';

function forwardProject(): Project {
  const pb = new ProjectBuilder('Avancer par le graphe');
  const player = characterPlayer(pb);
  input(pb.project, ['move']);
  pb.place(beacon(pb, player, 'BP_Balise1', FIRST), 800, 0);
  pb.place(beacon(pb, player, 'BP_Balise2', SECOND), 900, 600);
  pb.playerStart(0, 0);
  return pb.project;
}

const FORWARD_SCENARIO: ScenarioStep[] = [{ wait: 0.2 }, { move: [0, -1] }, { wait: 1.5 }, { move: [0, 0] }, { wait: 0.1 }, { checkpoint: 'avant' }, { move: [1, 0] }, { wait: 1.1 }, { move: [0, 0] }, { wait: 0.3 }];

export const lessonForward: Lesson = {
  id: 'l-avancer',
  module: TP_MODULE,
  level: 'avance',
  number: 0,
  title: 'Avancer par le graphe',
  situation:
    'Jusqu’ici, c’est l’appli qui déplaçait le joueur au joystick. Dans UE, c’est le graphe du pion qui le fait, comme dans le template Third Person : le joystick remplit une Input Action, et le graphe demande au Character d’avancer. Branche-le, puis va de la première balise à la seconde.',
  chain: { notion: 'movement-input', step: 'discover' },
  notions: ['Add Movement Input', 'Axis2D', 'Break Vector 2D'],
  recalls: ['enhanced-input'],
  remember:
    'Le joystick donne une Action Value en Axis2D (un Vector 2D : X à droite, Y vers l’avant). Add Movement Input demande au pion d’avancer dans World Direction × Scale Value ; son composant de mouvement (le Character Movement d’un Character) s’en sert dans la même image, juste après les entrées.',
  cards: [
    {
      title: 'Ce qui est en place',
      body:
        `- **BP_Joueur** : le Character du joueur. Graphe vide.\n` +
        `- **${MOVE}** : une Input Action de type **Axis2D**, reliée dans **IMC_Joueur** au joystick, **Gamepad Left Thumbstick 2D-Axis** (BP_PlayerController ajoute IMC_Joueur au BeginPlay).\n` +
        `- **BP_Balise1** droit devant (8 m vers +X), **BP_Balise2** à droite de la première (6 m vers +Y). Chacune affiche son nom quand le joueur entre dessus.\n\n` +
        'Le test pousse le joystick vers le haut 1,5 s, puis vers la droite 1,1 s.',
    },
    {
      title: 'Ce qui est nouveau : une action à deux axes',
      body:
        `Une Input Action n’est pas toujours un bouton. Dans ses Details, **Value Type** dit ce qu’elle donne : **Digital (bool)** pour une touche, **Axis1D (float)** pour une gâchette, **Axis2D (Vector2D)** pour un joystick. L’événement **${MOVE}** sort alors une **Action Value** de type **Vector 2D** : **X** de -1 (à gauche) à 1 (à droite), **Y** de -1 (en arrière) à 1 (vers l’avant).\n\n` +
        'Sans déclencheur, **Triggered** part **à chaque image** tant que le joystick n’est pas au centre : c’est ce qu’on veut pour marcher.',
    },
    {
      title: 'Les nœuds',
      body:
        '- **Break Vector 2D** sépare l’Action Value en **X** et **Y** (deux Float).\n' +
        '- **Add Movement Input** (Target : Self) demande au pion d’aller dans **World Direction** (un vecteur du monde), multiplié par **Scale Value**. Plusieurs appels dans la même image s’additionnent. Le **Character Movement** s’en sert dans la même image, juste après les entrées, pour marcher, à Max Walk Speed au plus (une demande faite plus tard, depuis Event Tick, attend l’image suivante).\n\n' +
        'Dans UE, le monde a **X vers l’avant**, **Y vers la droite**, Z vers le haut : avancer, c’est (1, 0, 0) ; aller à droite, (0, 1, 0).\n\n' +
        'Tant que le graphe de BP_Joueur n’a **aucun** Add Movement Input, l’appli déplace encore le joueur elle-même, comme dans toutes les étapes d’avant : en Play, « Mouvement de l’appli » le dit en ambre au-dessus du joystick. Dès qu’il en a un, c’est le graphe seul, comme dans UE, et l’étiquette disparaît.',
    },
    {
      title: 'Pas à pas',
      body:
        `1. Dans **BP_Joueur**, place l’événement **${MOVE}** (palette › Input › Enhanced Action Events).\n` +
        '2. Tire **Action Value** vers un **Break Vector 2D**.\n' +
        '3. **Triggered** → **Add Movement Input** : World Direction **(1, 0, 0)**, Scale Value = **Y**.\n' +
        '4. → un second **Add Movement Input** : World Direction **(0, 1, 0)**, Scale Value = **X**.\n' +
        '5. Play : pousse le joystick vers le haut, puis vers la droite.',
    },
    {
      title: 'Dans UE',
      body:
        'C’est la moitié « Movement Input » du graphe de **BP_ThirdPersonCharacter**. Le template ne prend pas des directions fixes : il les tire de la caméra (Get Control Rotation), pour que « vers l’avant » soit là où l’on regarde. Ce sera « Marcher où l’on regarde », une fois la caméra en place.\n\n' +
        'Au clavier, le template relie aussi W, A, S, D (les noms des touches d’un clavier anglais) à la même action, avec des modificateurs (Swizzle Input Axis Values, Negate) qui rangent chaque touche sur le bon axe.',
    },
  ],
  objectives: [`${MOVE} (Triggered) → Add Movement Input, avec le Y du joystick vers +X et le X vers +Y.`, 'Le joueur atteint la Balise 1, puis la Balise 2.', 'Touche Vérifier.'],
  hints: [
    'Le joystick a deux axes, et le monde aussi. Quel axe du joystick va vers l’avant du monde (X) ? Lequel vers sa droite (Y) ?',
    `Nœuds : l’événement ${MOVE}, Break Vector 2D, deux Add Movement Input.`,
    `Solution : BP_Joueur, ${MOVE} Triggered → Add Movement Input (World Direction (1, 0, 0), Scale Value = Y de Break Vector 2D) → Add Movement Input (World Direction (0, 1, 0), Scale Value = X).`,
  ],
  challenge: 'Multiplie les deux Scale Value par 0,5 : le joueur marche-t-il moins vite ? Pourquoi Max Walk Speed reste-t-il quand même la limite ?',
  setup: forwardProject,
  scenario: FORWARD_SCENARIO,
  checks: [
    {
      id: 'graph',
      label: 'Le graphe déplace le joueur (Add Movement Input)',
      test: (cx) => (graphMoves(cx) ? true : APP_MOVES),
    },
    {
      id: 'forward',
      label: 'Le joystick vers le haut fait avancer le joueur (+X)',
      at: 'avant',
      test: (cx) => {
        if (!graphMoves(cx)) return APP_MOVES;
        const { x, y } = cx.sim.player;
        if (x > 600 && Math.abs(y) < 60) return true;
        if (Math.abs(y) > 300) return `Le joystick vers le haut a envoyé le joueur sur le côté (Y = ${round(y)}) : c’est le Y du joystick qui va avec World Direction (1, 0, 0).`;
        if (x < -300) return 'Le joueur recule quand on pousse vers le haut : vers l’avant, c’est Y = 1 et World Direction (1, 0, 0).';
        return `Le joueur n’a avancé que de ${round(x)} cm : Triggered → Add Movement Input, Scale Value = le Y de l’Action Value.`;
      },
    },
    {
      id: 'side',
      label: 'Le joystick vers la droite le fait aller à droite (+Y)',
      test: (cx) => {
        if (!graphMoves(cx)) return APP_MOVES;
        const y = cx.sim.player.y;
        if (y > 450 && countPrints(cx, SECOND)) return true;
        if (y < -300) return 'Le joueur part à gauche quand on pousse à droite : à droite, c’est X = 1 et World Direction (0, 1, 0).';
        return `Le joueur n’est pas allé à droite (Y = ${round(y)}) : un second Add Movement Input, World Direction (0, 1, 0), Scale Value = X.`;
      },
    },
    notion(usesNode('break', 'BP_Joueur', ['math.breakVector2D'], 'L’Action Value est séparée par Break Vector 2D', 'Sépare l’Action Value avec Break Vector 2D pour avoir X et Y.')),
    noRuntimeErrors(),
  ],
  solve: (p) => wireFixedMove(edit(p, 'BP_Joueur')),
  avoid: [
    {
      defs: ['actor.setLocation', 'actor.addOffset'],
      in: 'BP_Joueur',
      label: 'Déplacer le joueur à la main',
      why: 'Set Actor Location ou Add Actor World Offset téléportent le Character : sans vitesse, sans collision qui le fait glisser le long d’un mur, sans Max Walk Speed. Add Movement Input laisse son Character Movement marcher, comme dans UE.',
    },
  ],
};

// ---------------------------------------------------- La caméra à l'épaule

function shoulderProject(): Project {
  const pb = new ProjectBuilder('La caméra à l’épaule');
  const player = characterPlayer(pb);
  input(pb.project, ['move', 'look']);
  wireFixedMove(player);
  const p = pillar(pb);
  for (const [x, y] of [
    [600, 0],
    [0, 600],
    [-600, 0],
    [0, -600],
  ])
    pb.place(p, x, y);
  pb.playerStart(0, 0);
  return pb.project;
}

function solveShoulder(p: Project): void {
  const b = edit(p, 'BP_Joueur');
  addCamera(b);
  wireLook(b);
}

/** The Camera of BP_Joueur and the Spring Arm it hangs on, own or inherited. */
function cameraOf(p: Project) {
  const cls = p.classes.find((c) => c.name === 'BP_Joueur');
  const comps = cls ? inheritedView(cls, p).components : [];
  const cam = comps.find((c) => c.kind === 'Camera');
  const arm = cam?.parent ? comps.find((c) => c.id === cam.parent && c.kind === 'SpringArm') : undefined;
  return { comps, cam, arm };
}

const SHOULDER_SCENARIO: ScenarioStep[] = [{ wait: 0.2 }, { drag: [QUARTER, 0] }, { wait: 0.2 }, { checkpoint: 'tourne' }, { drag: [0, -200] }, { wait: 0.2 }, { checkpoint: 'haut' }];

export const lessonShoulder: Lesson = {
  id: 'l-camera-epaule',
  module: TP_MODULE,
  level: 'avance',
  number: 0,
  title: 'La caméra à l’épaule',
  situation:
    'Le joueur avance par son graphe, mais la vue est encore celle de l’appli, qui le suit de loin. Donne-lui la caméra du template Third Person : un bras qui la tient derrière son épaule et qu’on fait tourner en glissant le doigt sur la droite de l’écran.',
  chain: { notion: 'camera', step: 'discover' },
  notions: ['Spring Arm', 'Camera', 'Control Rotation', 'Add Controller Yaw Input', 'Add Controller Pitch Input', 'Use Pawn Control Rotation'],
  remember:
    'La vue de Play est la Camera du pion. Sur un Spring Arm (Target Arm Length), elle reste derrière lui ; avec Use Pawn Control Rotation, le bras tourne avec la Control Rotation du Player Controller, que changent Add Controller Yaw Input (gauche, droite) et Add Controller Pitch Input (haut, bas).',
  cards: [
    {
      title: 'Ce qui est en place',
      body:
        `- **BP_Joueur** : le Character, qui avance par son graphe (« Avancer par le graphe »).\n` +
        `- **${LOOK}** : une Input Action **Axis2D**, reliée dans IMC_Joueur à **Mouse XY 2D-Axis**, avec le modificateur **Negate** sur Y, comme dans le template. Sur le téléphone, c’est le doigt glissé sur la **moitié droite** de l’écran (le pavé en pointillé apparaît en Play).\n` +
        '- Quatre **piliers** autour du joueur, pour voir la vue tourner.\n\n' +
        'Le test fait glisser le doigt vers la droite (un quart de tour), puis vers le haut.',
    },
    {
      title: 'Ce qui est nouveau : la caméra du pion',
      body:
        'En Play, l’écran montre ce que voit la **Camera** du pion du joueur (en vue 3D). Un pion sans Camera garde la caméra suiveuse de l’appli.\n\n' +
        '- **Spring Arm** (+ Add › Spring Arm) : un bras qui tient son enfant **Target Arm Length** derrière lui (300 cm par défaut ; le template met 400). Quand un mur se met entre le joueur et la caméra, le bras se raccourcit (Do Collision Test).\n' +
        '- **Camera** (+ Add › Camera), **attachée au Spring Arm** : dans Components, son **⋯** › **Attacher à…** › le bras. Dans le Viewport, elle se dessine alors au bout du bras.\n' +
        '- **Use Pawn Control Rotation**, sur le **Spring Arm** : le bras prend la rotation du Player Controller (la Control Rotation) au lieu de celle du joueur.',
    },
    {
      title: 'La Control Rotation',
      body:
        'Le **Player Controller** a sa propre rotation, la **Control Rotation** : là où le joueur regarde, à ne pas confondre avec la rotation du pion. Deux nœuds la tournent :\n' +
        '- **Add Controller Yaw Input** (Val) : à gauche ou à droite ;\n' +
        '- **Add Controller Pitch Input** (Val) : vers le haut ou le bas (entre -89,9° et 89,9°).\n\n' +
        'Leur Target est le pion (Self) : le nœud passe au Controller qui le possède. Un doigt glissé de 514 pixels vers la droite donne un quart de tour.',
    },
    {
      title: 'Pas à pas',
      body:
        '1. Dans **BP_Joueur**, Components : **+ Add › Spring Arm**, renomme-le **CameraBoom** ; dans ses Details, coche **Use Pawn Control Rotation**.\n' +
        '2. **+ Add › Camera**, renomme-la **FollowCamera** ; son **⋯** › **Attacher à…** › **CameraBoom**.\n' +
        `3. Dans l’Event Graph : **${LOOK}** → **Break Vector 2D** ; **Triggered** → **Add Controller Yaw Input** (Val = **X**) → **Add Controller Pitch Input** (Val = **Y**).\n` +
        '4. Play en 3D : glisse le doigt sur la droite de l’écran. La caméra tourne autour du joueur.',
    },
    {
      title: 'Dans UE',
      body:
        'C’est la partie « Camera Input » de **BP_ThirdPersonCharacter**, avec ses deux composants **CameraBoom** et **FollowCamera**. Le **Negate** sur Y vient de là aussi : sans lui, pousser la souris vers le haut ferait regarder vers le bas (le Pitch Input d’UE est inversé, -2,5).\n\n' +
        'Dans UE, quand un composant est sélectionné, **+ Add** attache le nouveau à lui : sélectionne CameraBoom avant d’ajouter la Camera. On peut aussi glisser-déposer un composant sur un autre dans la liste.',
    },
  ],
  objectives: ['BP_Joueur a un Spring Arm (Use Pawn Control Rotation) et une Camera attachée à lui.', `${LOOK} tourne la Control Rotation : X vers Add Controller Yaw Input, Y vers Add Controller Pitch Input.`, 'Glisser vers la droite tourne la vue ; vers le haut, elle regarde en haut.', 'Touche Vérifier.'],
  hints: [
    'Deux choses : ce qui voit (et ce qui le tient), dans Components ; et ce qui tourne quand le doigt glisse, dans l’Event Graph. Qui a la rotation que suit le bras ?',
    `Components : Spring Arm, Camera (attachée au Spring Arm), Use Pawn Control Rotation. Nœuds : l’événement ${LOOK}, Break Vector 2D, Add Controller Yaw Input, Add Controller Pitch Input.`,
    `Solution : BP_Joueur, + Add › Spring Arm (Use Pawn Control Rotation coché), + Add › Camera attachée au Spring Arm. ${LOOK} Triggered → Add Controller Yaw Input (Val = X) → Add Controller Pitch Input (Val = Y).`,
  ],
  challenge: 'Mets Target Arm Length à 150, puis décoche Use Pawn Control Rotation et coche-le sur la Camera, le bras à 0 : quelle vue obtiens-tu ?',
  setup: shoulderProject,
  scenario: SHOULDER_SCENARIO,
  checks: [
    {
      id: 'components',
      label: 'Une Camera sur un Spring Arm',
      test: (cx) => {
        const { cam, arm, comps } = cameraOf(cx.project);
        if (cam && arm) return true;
        if (!cam) return comps.some((c) => c.kind === 'SpringArm') ? 'Le Spring Arm est là, mais pas de Camera : + Add › Camera, puis attache-la au Spring Arm.' : 'BP_Joueur n’a pas de Camera : + Add › Spring Arm, puis + Add › Camera.';
        return 'La Camera n’est pas attachée au Spring Arm : dans Components, son ⋯ › Attacher à… › le Spring Arm.';
      },
    },
    {
      id: 'yaw',
      label: 'Glisser vers la droite tourne la Control Rotation d’un quart de tour',
      at: 'tourne',
      test: (cx) => {
        // Between 0 and 360, as UE's Get Control Rotation (V8.7): read here from -180 to 180.
        const r = { yaw: normalizeAxis(cx.sim.controlRotation.yaw), pitch: normalizeAxis(cx.sim.controlRotation.pitch) };
        if (Math.abs(r.yaw - 90) < 3) return true;
        if (Math.abs(r.pitch) > 20) return 'Glisser vers la droite a levé ou baissé la vue : le X va vers Add Controller Yaw Input, le Y vers Add Controller Pitch Input.';
        if (Math.abs(r.yaw + 90) < 3) return 'La vue tourne à gauche quand le doigt va à droite : Val = X, sans le changer de signe.';
        return `La Control Rotation n’a pas tourné (Yaw = ${round(cx.sim.controlRotation.yaw)}°) : ${LOOK} (Triggered) → Add Controller Yaw Input, Val = le X de l’Action Value.`;
      },
    },
    {
      id: 'view',
      label: 'La caméra tourne avec, derrière le joueur',
      at: 'tourne',
      test: (cx) => {
        const v = pawnView(cx.sim);
        if (!v) return 'La vue n’est pas celle d’une Camera du joueur : il lui faut une Camera (attachée au Spring Arm).';
        const back = Math.hypot(v.x - cx.sim.player.x, v.y - cx.sim.player.y);
        if (Math.abs(v.yaw - 90) < 3 && back > 150) return true;
        if (back < 50) return 'La caméra est sur le joueur, pas derrière : elle doit être attachée au Spring Arm, qui la tient à Target Arm Length.';
        return 'La caméra n’a pas tourné avec la Control Rotation : coche Use Pawn Control Rotation sur le Spring Arm.';
      },
    },
    {
      id: 'pitch',
      label: 'Glisser vers le haut fait regarder vers le haut',
      at: 'haut',
      test: (cx) => {
        // 0 to 360 in UE (V8.7): 340 is 20° down. Read here from -180 to 180.
        const pitch = normalizeAxis(cx.sim.controlRotation.pitch);
        const view = pawnView(cx.sim);
        // The pawn turns with the Control Rotation's Yaw (Use Controller Rotation Yaw), so an arm without Use Pawn
        // Control Rotation follows the Yaw anyway: only looking up tells.
        if (pitch > 20 && view && view.pitch > 20) return true;
        if (pitch > 20) return 'La Control Rotation regarde vers le haut, mais pas la caméra : coche Use Pawn Control Rotation sur le Spring Arm (sinon il ne suit que le pion, qui ne lève jamais la tête).';
        if (pitch < -20) return 'Glisser vers le haut fait regarder vers le bas : Val = le Y de l’Action Value, tel quel (le Negate de la ligne de IMC_Joueur le retourne déjà).';
        return `La vue ne s’est pas levée (Pitch = ${round(cx.sim.controlRotation.pitch)}°) : → Add Controller Pitch Input, Val = le Y de l’Action Value.`;
      },
    },
    noRuntimeErrors(),
  ],
  solve: solveShoulder,
  avoid: [
    {
      defs: ['actor.setRotation', 'actor.addRotation', 'component.setRelativeRotation'],
      in: 'BP_Joueur',
      label: 'Tourner le joueur ou la caméra à la main',
      why: 'La vue suit la Control Rotation du Player Controller : Add Controller Yaw / Pitch Input la tournent. Tourner le pion ou un composant à la main se bat avec elle (Use Controller Rotation Yaw, Use Pawn Control Rotation).',
    },
  ],
};

// ---------------------------------------------------- Marcher où l'on regarde

const GOAL = 'Arrivé devant';

function lookWalkProject(): Project {
  const pb = new ProjectBuilder('Marcher où l’on regarde');
  const player = characterPlayer(pb);
  input(pb.project, ['move', 'look', 'jump']);
  wireFixedMove(player);
  addCamera(player);
  wireLook(player);
  pb.place(beacon(pb, player, 'BP_Balise', GOAL), 0, 700);
  pb.place(pillar(pb), 600, 0);
  pb.playerStart(0, 0);
  return pb.project;
}

function solveLookWalk(p: Project): void {
  const b = edit(p, 'BP_Joueur');
  wireCameraDirections(b);
  templateSettings(b);
  // The template's Jump Input, as in « Le saut ».
  wireJump(b, [64, 1400]);
}

/** Look a quarter turn right (+Y) and up, walk forward, then right. */
const LOOK_WALK_SCENARIO: ScenarioStep[] = [
  { wait: 0.2 },
  { drag: [QUARTER, 0] },
  { drag: [0, -300] },
  { wait: 0.1 },
  { move: [0, -1] },
  { wait: 1.2 },
  { move: [0, 0] },
  { wait: 0.1 },
  { checkpoint: 'devant' },
  { move: [1, 0] },
  { wait: 1 },
  { move: [0, 0] },
  { wait: 0.4 },
  { checkpoint: 'droite' },
  { press: 'SpaceBar' },
  { release: 'SpaceBar' },
  { wait: 0.25 },
  { checkpoint: 'saut' },
  { wait: 1 },
];

export const lessonLookWalk: Lesson = {
  id: 'l-marcher-regard',
  module: TP_MODULE,
  level: 'avance',
  number: 0,
  title: 'Marcher où l’on regarde',
  situation:
    'La caméra tourne, mais le joystick vers le haut envoie toujours le joueur vers +X, même quand on regarde ailleurs. Fais comme le template Third Person : « vers l’avant », c’est là où regarde la caméra, et le joueur se tourne vers où il marche au lieu de pivoter avec la vue.',
  chain: { notion: 'movement-input', step: 'guided' },
  notions: ['Get Control Rotation', 'Get Forward Vector', 'Get Right Vector', 'Orient Rotation to Movement', 'Use Controller Rotation Yaw'],
  recalls: ['camera', 'rotation', 'character'],
  remember:
    'Pour marcher selon la caméra : Get Control Rotation, son Yaw seul (Break Rotator → Make Rotator), puis Get Forward Vector pour le Y du joystick et Get Right Vector pour le X. Le Character se tourne vers où il va avec Orient Rotation to Movement, Use Controller Rotation Yaw décoché.',
  cards: [
    {
      title: 'Ce qui est en place',
      body:
        `- **BP_Joueur** : le Character, son mouvement par directions fixes (« Avancer par le graphe ») et sa caméra (« La caméra à l’épaule »).\n` +
        `- **${JUMP}** : Espace, dans IMC_Joueur, pas encore branché dans BP_Joueur.\n` +
        '- **BP_Balise** à 7 m vers +Y : à droite du joueur au départ.\n\n' +
        'Le test tourne la vue d’un quart de tour vers la droite et la lève, pousse le joystick vers le haut 1,2 s (le joueur doit arriver sur la balise), puis vers la droite 1 s, puis appuie sur Espace.',
    },
    {
      title: 'Ce qui est nouveau : des directions qui viennent de la caméra',
      body:
        '- **Get Control Rotation** (Target : Self) : la rotation du Player Controller, là où regarde la caméra.\n' +
        '- **Get Forward Vector** et **Get Right Vector** (Math › Rotator) : l’avant et la droite d’une rotation, des vecteurs de longueur 1. Ils remplacent (1, 0, 0) et (0, 1, 0).\n\n' +
        'Mais la Control Rotation a aussi un **Pitch** : quand on regarde vers le haut, son avant monte, et il en reste moins à plat. Le template ne garde que le **Yaw** : **Break Rotator**, puis **Make Rotator** avec Z (Yaw) seulement.',
    },
    {
      title: 'Se tourner vers où l’on va',
      body:
        'Par défaut, un Character a **Use Controller Rotation Yaw** coché (Class Defaults, section Pawn) : il prend le Yaw de la Control Rotation et pivote avec la caméra. Le template le décoche, et coche **Orient Rotation to Movement** dans les Details de **CharacterMovement** : le Character se tourne vers où il marche, à sa Rotation Rate (360 °/s).\n\n' +
        'La caméra, elle, reste libre : on peut regarder le joueur de face pendant qu’il avance vers nous.',
    },
    {
      title: 'Pas à pas',
      body:
        '1. Dans l’Event Graph de **BP_Joueur** : **Get Control Rotation** → **Break Rotator** → **Make Rotator** (relie seulement **Z (Yaw)**).\n' +
        '2. Make Rotator → **Get Forward Vector** → **World Direction** du premier Add Movement Input (celui du Y).\n' +
        '3. Make Rotator → **Get Right Vector** → **World Direction** du second (celui du X).\n' +
        '4. **Class Defaults** : décoche **Use Controller Rotation Yaw**.\n' +
        '5. Components › **CharacterMovement** : coche **Orient Rotation to Movement**.\n' +
        `6. Le saut du template, comme dans « Le saut » : **${JUMP}** **Started** → **Jump**, **Completed** → **Stop Jumping**.`,
    },
    {
      title: 'Dans UE',
      body:
        'Tu as refait **BP_ThirdPersonCharacter** : Movement Input, Camera Input et Jump Input, CameraBoom et FollowCamera, Orient Rotation to Movement. Un nouveau projet Third Person d’UE 5 repose sur le même principe ; ouvre-le et compare. Selon la version, des détails changent : le template Blueprint d’UE 5.1 branche Jump sur Triggered, et depuis UE 5.6 il a des variantes (Combat, Platforming, Side Scroller) et des contrôles tactiles. Le template met aussi Rotation Rate à 500 et Max Walk Speed à 500.\n\n' +
        'Créer › Mes projets › **Third Person** monte ce même personnage dans l’appli, avec un petit parcours.',
    },
  ],
  objectives: ['Les World Direction viennent du Yaw de la Control Rotation (Get Forward Vector, Get Right Vector).', 'Use Controller Rotation Yaw décoché, Orient Rotation to Movement coché.', 'Le joueur arrive sur la balise, puis se tourne vers où il va.', `${JUMP} le fait sauter, comme dans le template.`, 'Touche Vérifier.'],
  hints: [
    'Que veut dire « vers l’avant » quand la caméra a tourné ? Quel nœud donne la rotation de la caméra, et lequel en tire un avant et une droite ? Et qu’ajoute le Pitch quand on regarde en haut ?',
    `Nœuds : Get Control Rotation, Break Rotator, Make Rotator, Get Forward Vector, Get Right Vector ; l’événement ${JUMP}, Jump, Stop Jumping. Réglages : Use Controller Rotation Yaw (Class Defaults), Orient Rotation to Movement (CharacterMovement).`,
    `Solution : Get Control Rotation → Break Rotator → Make Rotator (Z (Yaw) seul) → Get Forward Vector (World Direction du Y) et Get Right Vector (World Direction du X). Use Controller Rotation Yaw décoché, Orient Rotation to Movement coché. ${JUMP} Started → Jump, Completed → Stop Jumping.`,
  ],
  challenge: 'Remets Use Controller Rotation Yaw et décoche Orient Rotation to Movement : le joueur marche de côté face à la caméra. Dans quel jeu préférerais-tu ce réglage ?',
  setup: lookWalkProject,
  scenario: LOOK_WALK_SCENARIO,
  checks: [
    {
      id: 'forward',
      label: 'Le joystick vers le haut va où regarde la caméra',
      at: 'devant',
      test: (cx) => {
        if (!graphMoves(cx)) return APP_MOVES;
        const { x, y } = cx.sim.player;
        if (y > 600 && Math.abs(x) < 80 && countPrints(cx, GOAL)) return true;
        if (x > 400) return 'Le joueur part toujours vers +X, là où regardait la caméra au départ : World Direction doit venir de la Control Rotation (Get Forward Vector).';
        if (y > 250 && y <= 600) return `Le joueur avance vers la balise, mais lentement (${round(y)} cm au lieu d’environ 700) : la vue regarde vers le haut, et Get Forward Vector de toute la Control Rotation monte avec elle. Ne garde que son Yaw (Break Rotator → Make Rotator).`;
        if (y < -250) return 'Le joueur part à l’opposé de la caméra : Get Forward Vector pour le Y du joystick, tel quel.';
        return `Le joueur n’est pas allé vers la balise (X = ${round(x)}, Y = ${round(y)}).`;
      },
    },
    {
      id: 'right',
      label: 'Le joystick vers la droite va à droite de la caméra',
      at: 'droite',
      test: (cx) => {
        const x = cx.sim.player.x;
        if (x < -350) return true;
        if (x > 350) return 'Le joueur part à gauche de la caméra : Get Right Vector pour le X du joystick.';
        return 'Vers la droite, le joueur ne va pas à droite de la caméra : la World Direction du X vient de Get Right Vector, du même Make Rotator.';
      },
    },
    {
      id: 'orient',
      label: 'Le joueur se tourne vers où il marche',
      at: 'droite',
      test: (cx) => {
        const yaw = yawOf(cx);
        if (Math.abs(Math.abs(yaw) - 180) < 15) return true;
        const cls = cx.project.classes.find((c) => c.name === 'BP_Joueur');
        if (cls?.useControllerRotationYaw !== false) return 'Le joueur garde la rotation de la caméra et marche de côté : décoche Use Controller Rotation Yaw dans ses Class Defaults.';
        if (!cls.characterMovement?.orientRotationToMovement) return 'Le joueur ne se tourne pas vers où il va : coche Orient Rotation to Movement dans les Details de CharacterMovement.';
        return `Le joueur regarde à ${round(yaw)}° au lieu de 180°.`;
      },
    },
    {
      id: 'jump',
      label: `${JUMP} fait sauter le joueur`,
      at: 'saut',
      test: (cx) => {
        const feet = round(cx.sim.player.z - 90);
        if (feet > 40) return true;
        return `Espace ne fait pas sauter le joueur : dans BP_Joueur, ${JUMP} (Started) → Jump, Completed → Stop Jumping, comme dans « Le saut ».`;
      },
    },
    notion(usesNode('control', 'BP_Joueur', ['pawn.getControlRotation'], 'Les directions viennent de Get Control Rotation', 'Prends les directions de la caméra : Get Control Rotation.')),
    noRuntimeErrors(),
  ],
  solve: solveLookWalk,
  avoid: [
    {
      defs: ['actor.getForwardVector', 'actor.getRightVector'],
      in: 'BP_Joueur',
      label: 'L’avant du joueur au lieu de celui de la caméra',
      why: 'Get Actor Forward Vector est l’avant du pion : avec Orient Rotation to Movement, il tourne vers où il marche, et « vers l’avant » changerait sans cesse. Le template prend celui de la Control Rotation.',
    },
  ],
};

// ------------------------------------------------------------- Le drone

const DRONE_X = 600;

function droneProject(): Project {
  const pb = new ProjectBuilder('Le drone');
  const p = pb.project;
  const player = characterPlayer(pb);
  input(p, ['move', 'look', 'use', 'jump']);
  wireFixedMove(player);
  addCamera(player);
  wireLook(player);
  solveLookWalk(p);
  player.variable('DroneProche', T.object('BP_Drone'));

  const drone = pb.blueprint('BP_Drone', 'Pawn');
  drone.component('StaticMesh', 'Corps', { shape: 'cylinder', sizeX: 90, sizeY: 90, sizeZ: 30, z: 120, color: '#f59e0b', blocks: true });
  drone.component('BoxCollision', 'Embarquement', { sizeX: 300, sizeY: 300 });
  addCamera(drone, 300);
  drone.variable('Pilote', T.object('BP_Joueur'));
  // Its flight, given: the template's movement and look (Yaw only).
  const ev = drone.node('input.action', { action: action(p, MOVE) }, {}, [64, 96]);
  const br = drone.node('math.breakVector2D', {}, {}, [360, 300]);
  const fwd = drone.node('pawn.addMovementInput', {}, {}, [700, 96]);
  const right = drone.node('pawn.addMovementInput', {}, {}, [1040, 96]);
  drone.link(ev, 'value', br, 'in').link(ev, 'triggered', fwd, 'exec').link(br, 'y', fwd, 'scale').link(fwd, 'then', right, 'exec').link(br, 'x', right, 'scale');
  wireCameraDirections(drone);
  const lk = drone.node('input.action', { action: action(p, LOOK) }, {}, [64, 640]);
  const brl = drone.node('math.breakVector2D', {}, {}, [360, 840]);
  const yaw = drone.node('pawn.addControllerYawInput', {}, {}, [700, 640]);
  drone.link(lk, 'value', brl, 'in').link(lk, 'triggered', yaw, 'exec').link(brl, 'x', yaw, 'val');

  // BP_Joueur keeps the drone it stands next to (the boarding zone), and forgets it when it leaves.
  const enter = player.node('event.actorBeginOverlap', {}, {}, [64, 1720]);
  const isDrone = player.node('cast.to', { class: drone.cls.id }, {}, [360, 1720]);
  const keep = player.node('var.set', { variable: player.cls.variables.find((v) => v.name === 'DroneProche')!.id }, {}, [700, 1720]);
  player.link(enter, 'then', isDrone, 'exec').link(enter, 'other', isDrone, 'object').link(isDrone, 'then', keep, 'exec').link(isDrone, 'as', keep, 'value');
  const leave = player.node('event.actorEndOverlap', {}, {}, [64, 1960]);
  const wasDrone = player.node('cast.to', { class: drone.cls.id }, {}, [360, 1960]);
  const forget = player.node('var.set', { variable: player.cls.variables.find((v) => v.name === 'DroneProche')!.id }, {}, [700, 1960]);
  player.link(leave, 'then', wasDrone, 'exec').link(leave, 'other', wasDrone, 'object').link(wasDrone, 'then', forget, 'exec');

  pb.place(drone, DRONE_X, 0);
  pb.playerStart(0, 0);
  return p;
}

function solveDrone(p: Project): void {
  const j = edit(p, 'BP_Joueur');
  const d = edit(p, 'BP_Drone');
  const near = j.cls.variables.find((v) => v.name === 'DroneProche')!.id;
  const pilot = d.cls.variables.find((v) => v.name === 'Pilote')!.id;
  // BP_Joueur: E → Is Valid (DroneProche) → Set Pilote (on the drone) = Self → Possess (the drone).
  const use = j.node('input.action', { action: action(p, USE) }, {}, [64, 2240]);
  const valid = j.node('flow.isValid', {}, {}, [400, 2240]);
  const set = j.node('var.setExternal', { owner: d.cls.id, variable: pilot }, {}, [720, 2240]);
  const possess = j.node('controller.possess', {}, {}, [1080, 2240]);
  j.link(use, 'started', valid, 'exec').link(j.node('var.get', { variable: near }, {}, [240, 2540]), 'value', valid, 'object');
  j.link(valid, 'valid', set, 'exec').link(j.node('var.get', { variable: near }, {}, [480, 2620]), 'value', set, 'target').link(j.node('actor.self', {}, {}, [520, 2720]), 'self', set, 'value');
  j.link(set, 'then', possess, 'exec').link(j.node('pawn.getController', {}, {}, [800, 2540]), 'result', possess, 'target').link(j.node('var.get', { variable: near }, {}, [860, 2680]), 'value', possess, 'pawn');
  // BP_Drone: E → Possess (Pilote); and its Floating Pawn Movement.
  const back = d.node('input.action', { action: action(p, USE) }, {}, [64, 1440]);
  const again = d.node('controller.possess', {}, {}, [520, 1440]);
  d.link(back, 'started', again, 'exec').link(d.node('pawn.getController', {}, {}, [260, 1740]), 'result', again, 'target').link(d.node('var.get', { variable: pilot }, {}, [300, 1840]), 'value', again, 'pawn');
  d.component('FloatingPawnMovement', 'FloatingPawnMovement');
}

const tap = (): ScenarioStep[] => [{ press: 'E' }, { release: 'E' }];

const DRONE_SCENARIO: ScenarioStep[] = [
  { wait: 0.2 },
  ...tap(),
  { wait: 0.2 },
  { checkpoint: 'loin' },
  { move: [0, -1] },
  { wait: 0.75 },
  { move: [0, 0] },
  { wait: 0.1 },
  ...tap(),
  { wait: 0.2 },
  { checkpoint: 'dans' },
  { move: [0, -1] },
  { wait: 1 },
  { move: [0, 0] },
  { wait: 0.4 },
  { checkpoint: 'vol' },
  ...tap(),
  { wait: 0.2 },
  { checkpoint: 'retour' },
  { move: [0, -1] },
  { wait: 0.5 },
  { move: [0, 0] },
  { wait: 0.2 },
];

const controlled = (cx: CheckContext) => {
  const p = cx.sim.controlledPawn();
  return p?.className;
};
const droneOf = (cx: CheckContext) => (cx.sim.player.className === 'BP_Drone' ? cx.sim.player : cx.sim.actors.find((a) => a.className === 'BP_Drone'));
const walkerOf = (cx: CheckContext) => (cx.sim.player.className === 'BP_Joueur' ? cx.sim.player : cx.sim.actors.find((a) => a.className === 'BP_Joueur'));
/** An IA_Interagir event whose Triggered is wired: with the key held, it fires again in the pawn just possessed. */
function fromTriggered(p: Project): boolean {
  const use = p.inputActions?.find((a) => a.name === USE)?.id;
  return p.classes.some((c) =>
    c.graphs.some((g) => Object.values(g.links).some((l) => l.from.pin === 'triggered' && g.nodes[l.from.node]?.def === 'input.action' && g.nodes[l.from.node].config.action === use)),
  );
}
const hasFloating = (p: Project) => p.classes.some((c) => c.name === 'BP_Drone' && c.components.some((k) => k.kind === 'FloatingPawnMovement'));

export const lessonDrone: Lesson = {
  id: 'l-drone',
  module: TP_MODULE,
  level: 'avance',
  number: 0,
  title: 'Le drone',
  situation:
    'Un drone attend à 6 m devant le joueur. Quand le joueur est dans sa zone d’embarquement, E doit le faire passer aux commandes du drone : le joystick et la caméra passent au drone, le personnage reste où il est. Dans le drone, E rend la main au personnage.',
  chain: { notion: 'possess', step: 'discover' },
  notions: ['Possess', 'Get Controller', 'Floating Pawn Movement'],
  recalls: ['other-bp'],
  remember:
    'Le Player Controller possède un pion à la fois. Possess (Target : le Controller, In Pawn : le nouveau pion) lui fait lâcher l’ancien, qui reste dans le niveau, et prendre le nouveau : les entrées, la caméra et la Control Rotation passent à lui. Un Pawn ne bouge que s’il a un composant de mouvement, comme le Floating Pawn Movement.',
  cards: [
    {
      title: 'Ce qui est en place',
      body:
        '- **BP_Joueur** : le Character du template, refait dans les étapes précédentes. Il a une variable **DroneProche** (BP_Drone) : quand il entre dans la zone d’embarquement d’un drone, **Event ActorBeginOverlap** → Cast To BP_Drone → Set DroneProche ; quand il en sort, DroneProche redevient None.\n' +
        '- **BP_Drone** : un **Pawn** (pas un Character : il vole), avec son **Corps**, sa zone **Embarquement**, sa **CameraBoom** et sa **FollowCamera**, et son vol déjà branché : IA_Deplacer → Add Movement Input selon la caméra, IA_Regarder → Add Controller Yaw Input. Une variable **Pilote** (BP_Joueur), vide.\n' +
        `- **${USE}** : la touche **E**, dans IMC_Joueur (avec ${MOVE}, ${LOOK} et ${JUMP}).\n\n` +
        'Le test appuie sur E loin du drone, marche jusqu’à lui, appuie sur E, pousse le joystick 1 s, appuie sur E, puis fait marcher le personnage.',
    },
    {
      title: 'Ce qui est nouveau : Possess',
      body:
        'Le **Player Controller** (le joueur) **possède** un pion, et un seul : c’est lui qui reçoit les entrées (les Input Actions de son graphe), dont la Camera fait la vue, dont la Control Rotation est la sienne.\n\n' +
        '**Possess** (Target : un **Controller**, In Pawn : le pion à prendre) change de pion : l’ancien reçoit **Event Unpossessed** et reste dans le niveau, immobile et sourd ; le nouveau reçoit **Event Possessed**.\n\n' +
        'Pour avoir le Controller, **Get Controller** (Target : Self, un pion) : celui qui possède ce pion. Dans le drone après le Possess, c’est le même Player Controller.',
    },
    {
      title: 'Pourquoi le drone ne bouge pas',
      body:
        'Add Movement Input demande à avancer ; c’est un **composant de mouvement** qui avance. Un Character a le sien, CharacterMovement. Un **Pawn** n’en a aucun : il reste sur place, comme dans UE.\n\n' +
        'Pour un drone, **+ Add › Floating Pawn Movement** : il vole sans gravité, accélère jusqu’à **Max Speed** (1200 cm/s), ralentit quand on lâche le joystick (Deceleration). Il est rangé sous les autres composants, comme un Actor Component : il n’a pas de place dans l’acteur.',
    },
    {
      title: 'Pas à pas',
      body:
        `1. Dans **BP_Joueur** : **${USE}** **Started** → **Is Valid** (DroneProche) → **Set Pilote** sur DroneProche (tire DroneProche, cherche Set Pilote), valeur **Self** → **Possess** : Target = **Get Controller**, In Pawn = **DroneProche**.\n` +
        `2. Dans **BP_Drone** : **${USE}** **Started** → **Possess** : Target = **Get Controller**, In Pawn = **Pilote**.\n` +
        '3. BP_Drone, Components : **+ Add › Floating Pawn Movement**.\n' +
        '4. Play en 3D : marche jusqu’au drone, E, vole, E.',
    },
    {
      title: 'Dans UE',
      body:
        'C’est ainsi qu’on monte dans un véhicule, une tourelle ou un drone. Souvent, la logique est dans le **Player Controller** plutôt que dans les pions ; et une **Interface** (« Interagir ») évite que le joueur connaisse chaque type de véhicule.\n\n' +
        'Dans UE, les Input Actions d’un pion ne marchent que tant qu’il est possédé (ou avec Auto Receive Input) : c’est pourquoi le même E fait monter dans BP_Joueur et descendre dans BP_Drone. **Started**, et pas Triggered : sinon, la touche encore tenue, le drone rendrait aussitôt la main.',
    },
  ],
  objectives: ['Dans la zone d’embarquement, E fait passer le joueur aux commandes du drone (Possess).', 'Le drone vole (Floating Pawn Movement), le personnage reste où il est.', 'Dans le drone, E rend la main au personnage, qui marche à nouveau.', 'Touche Vérifier.'],
  hints: [
    'Qui change de pion : le personnage, le drone, ou le Player Controller ? Comment le drone saura-t-il à qui rendre la main ? Et qu’est-ce qui fait avancer un Pawn ?',
    `Nœuds : ${USE} (dans les deux), Is Valid, Set Pilote, Self, Get Controller, Possess. Composant : Floating Pawn Movement.`,
    `Solution : BP_Joueur, ${USE} Started → Is Valid (DroneProche) → Set Pilote (Target DroneProche, valeur Self) → Possess (Target Get Controller, In Pawn DroneProche). BP_Drone : ${USE} Started → Possess (Target Get Controller, In Pawn Pilote) ; + Add › Floating Pawn Movement.`,
  ],
  challenge: 'Ajoute à BP_Drone un IA_Monter sur Espace : Triggered → Add Movement Input, World Direction (0, 0, 1). Le drone monte-t-il ? Et en revenant au joueur, la vue se remet dans son dos (Possess prend sa rotation) : comment garder plutôt la direction où regardait le drone, avec Get Control Rotation et Set Control Rotation ?',
  setup: droneProject,
  scenario: DRONE_SCENARIO,
  checks: [
    {
      id: 'far',
      label: 'Loin du drone, E ne fait rien',
      at: 'loin',
      test: (cx) => (controlled(cx) === 'BP_Joueur' ? true : 'Le joueur est passé dans le drone de loin : vérifie que DroneProche est valide (Is Valid) avant le Possess.'),
    },
    {
      id: 'board',
      label: 'Dans la zone, E fait passer aux commandes du drone',
      at: 'dans',
      test: (cx) => {
        const c = controlled(cx);
        if (c === 'BP_Drone') return true;
        if (!c) return 'Le Player Controller n’a plus de pion : Unpossess lâche le pion sans en prendre un autre. Possess (In Pawn = DroneProche) fait les deux.';
        if (!cx.nodes('BP_Joueur').some((n) => n.def === 'controller.possess')) return `Rien ne fait monter dans le drone : dans BP_Joueur, ${USE} (Started) → Possess, In Pawn = DroneProche, Target = Get Controller.`;
        if (fromTriggered(cx.project)) return `Le joueur est monté dans le drone, puis en est aussitôt redescendu : ${USE} doit partir de Started (une fois par appui), dans les deux Blueprints.`;
        return 'E n’a pas fait passer le joueur dans le drone : Possess, In Pawn = DroneProche.';
      },
    },
    {
      id: 'flies',
      label: 'Le drone vole, le personnage reste où il est',
      at: 'vol',
      test: (cx) => {
        if (controlled(cx) !== 'BP_Drone') return 'Le joueur n’est pas aux commandes du drone.';
        const d = droneOf(cx)!;
        const w = walkerOf(cx);
        if (d.x - DRONE_X > 400 && w && Math.abs(w.x - 450) < 60) return true;
        if (d.x - DRONE_X <= 400 && !hasFloating(cx.project)) return 'Le drone ne bouge pas : son graphe appelle Add Movement Input, mais un Pawn n’a pas de composant de mouvement. BP_Drone, + Add › Floating Pawn Movement.';
        if (d.x - DRONE_X <= 400) return `Le drone n’a avancé que de ${round(d.x - DRONE_X)} cm.`;
        return 'Le personnage a bougé pendant le vol : seul le pion possédé reçoit le joystick.';
      },
    },
    {
      id: 'back',
      label: 'Dans le drone, E rend la main au personnage',
      at: 'retour',
      test: (cx) => {
        const c = controlled(cx);
        if (c === 'BP_Joueur') return true;
        if (!cx.nodes('BP_Drone').some((n) => n.def === 'controller.possess')) return `E ne fait pas redescendre : dans BP_Drone, ${USE} (Started) → Possess, In Pawn = Pilote, Target = Get Controller.`;
        return 'E dans le drone ne rend pas la main au personnage : Pilote doit avoir été rempli avant le Possess (Set Pilote = Self, dans BP_Joueur).';
      },
    },
    {
      id: 'walks',
      label: 'Le personnage marche à nouveau',
      test: (cx) => {
        const w = walkerOf(cx);
        if (controlled(cx) === 'BP_Joueur' && w && w.x > 600) return true;
        return 'Revenu dans le personnage, le joystick ne le fait pas marcher.';
      },
    },
    notion(usesNode('possess', 'BP_Drone', ['controller.possess'], 'Le drone rend la main par Possess', 'Dans BP_Drone, rends la main par Possess (In Pawn = Pilote).')),
    noRuntimeErrors(),
  ],
  solve: solveDrone,
  avoid: [
    {
      defs: ['actor.getOfClass', 'actor.getAllOfClass', 'actor.getPlayerPawn'],
      in: 'BP_Drone',
      label: 'Chercher le personnage dans le niveau',
      why: 'Get Player Pawn rend le pion possédé : dans le drone, c’est le drone lui-même. Get Actor Of Class prend le premier personnage trouvé. La variable Pilote, remplie par celui qui monte, dit exactement à qui rendre la main.',
    },
  ],
};

// ------------------------------------------------- for « Le canon » (A5, V8.9)

export { QUARTER, NAMES as TP_NAMES, action as tpAction, characterPlayer as tpCharacterPlayer, input as tpInput };

/** BP_Joueur as « Marcher où l'on regarde » leaves it: it walks where the camera looks, looks, jumps. */
export function tpPlayerDone(player: ClassBuilder): void {
  wireFixedMove(player);
  addCamera(player);
  wireLook(player);
  solveLookWalk(player.project!);
}
