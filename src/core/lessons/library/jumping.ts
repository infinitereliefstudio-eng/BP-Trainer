/**
 * V7.96, 3D-5 (docs/FEUILLE_DE_ROUTE_3D_UI.md): the first steps in height, at the end of the Avancé, once the
 * Character exists (V7.95). The player is a Character, as in UE's Third Person template.
 *
 * - « Le saut » (discover): IA_Sauter Started → Jump, Completed → Stop Jumping; Event On Landed. Two ledges.
 * - « L’étage » (guided): a lift moved whole by a Timeline, Lerp (Vector) and Set Actor Location; the Character
 *   standing on it goes up with it (UE's movement base), then walks onto the upper floor.
 * - « Le vide » (guided): a level without Floor; World Settings › Kill Z; the Character that falls below it is
 *   destroyed (FellOutOfWorld), its Event Destroyed opens the level again.
 */
import type { Project } from '../../model/project';
import { readTimeline, trackPin } from '../../nodes/library/timeline';
import { setPlayerClass } from '../../operations/projectOps';
import { T } from '../../types/pins';
import { type ClassBuilder, edit, ProjectBuilder } from '../builder';
import { countPrints, noRuntimeErrors, notion, usesNode } from '../checks';
import type { CheckContext, Lesson, ScenarioStep } from '../types';
import { ensurePlayerInput } from '../ue5Input';
import { editable, say } from './kit';

export const JUMP_MODULE = 'Sauter et tomber';
const JUMP_ACTION = 'IA_Sauter';

/** Feet of the player: a Character's Location Z is the centre of its capsule, 90 cm higher. */
const feet = (cx: CheckContext) => Math.round(cx.sim.player.z - 90);

/** BP_Joueur, a Character, the Default Pawn Class; Space → IA_Sauter in IMC_Joueur, added by BP_PlayerController. */
function characterPlayer(pb: ProjectBuilder): ClassBuilder {
  const b = pb.blueprint('BP_Joueur', 'Character');
  const r = setPlayerClass(pb.project, b.cls.id);
  if (!r.ok) throw new Error(r.reason);
  ensurePlayerInput(pb.project, ['SpaceBar'], { SpaceBar: JUMP_ACTION });
  return b;
}

const jumpAction = (p: Project): string => p.inputActions!.find((a) => a.name === JUMP_ACTION)!.id;

/** BP_Joueur: IA_Sauter Started → Jump, Completed → Stop Jumping (the Third Person template). */
export function wireJump(b: ClassBuilder, at: [number, number] = [64, 96]): void {
  const ev = b.node('input.action', { action: jumpAction(b.project!) }, {}, at);
  const jump = b.node('character.jump', {}, {}, [at[0] + 360, at[1]]);
  const stop = b.node('character.stopJumping', {}, {}, [at[0] + 360, at[1] + 200]);
  b.link(ev, 'started', jump, 'exec').link(ev, 'completed', stop, 'exec');
}

/** A block of the level: a Static Mesh that blocks, standing on its base (Location Z). */
function block(pb: ProjectBuilder, name: string, size: [number, number, number], color: string): ClassBuilder {
  const b = pb.blueprint(name);
  b.component('StaticMesh', 'Bloc', { sizeX: size[0], sizeY: size[1], sizeZ: size[2], color, blocks: true });
  return b;
}

/** A zone that says when the player is in it (Cast To BP_Joueur → Print String), at the height of its centre. */
function arrival(pb: ProjectBuilder, player: ClassBuilder, text: string, size: [number, number, number], z: number): ClassBuilder {
  const b = pb.blueprint('BP_Arrivee');
  b.component('BoxCollision', 'Zone', { sizeX: size[0], sizeY: size[1], sizeZ: size[2], z });
  const ev = b.node('event.actorBeginOverlap', {}, {}, [64, 96]);
  const cast = b.node('cast.to', { class: player.cls.id }, {}, [340, 96]);
  const once = b.node('flow.doOnce', {}, {}, [640, 96]);
  b.link(ev, 'then', cast, 'exec').link(ev, 'other', cast, 'object').link(cast, 'then', once, 'exec').link(once, 'completed', say(b, [900, 96], text), 'exec');
  return b;
}

const tap = (): ScenarioStep[] => [{ press: 'SpaceBar' }, { release: 'SpaceBar' }];

// ---------------------------------------------------------------- Le saut

const LANDED = 'Atterri';
const DECK = 'Passerelle atteinte';
/** The crate (300 to 700 in X, 80 cm), then the footbridge (700 to 1100, 160 cm). */
const CRATE = { x: 500, size: [400, 300, 80] as [number, number, number] };
const BRIDGE = { x: 900, size: [400, 300, 160] as [number, number, number] };

function jumpProject(): Project {
  const pb = new ProjectBuilder('Le saut');
  const player = characterPlayer(pb);
  pb.place(block(pb, 'BP_Caisse', CRATE.size, '#a16207'), CRATE.x, 0);
  pb.place(block(pb, 'BP_Passerelle', BRIDGE.size, '#475569'), BRIDGE.x, 0);
  // Over the footbridge, from 180 to 330 cm: a player on the floor (0 to 180) does not touch it.
  pb.place(arrival(pb, player, DECK, [200, 300, 150], 255), BRIDGE.x + 60, 0);
  pb.playerStart(0, 0);
  return pb.project;
}

function solveJump(p: Project): void {
  const b = edit(p, 'BP_Joueur');
  wireJump(b);
  const landed = b.node('event.landed', {}, {}, [64, 480]);
  b.link(landed, 'then', say(b, [420, 480], LANDED), 'exec');
}

/** Run to the right, jump onto the crate, jump again onto the footbridge, let go. */
const JUMP_SCENARIO: ScenarioStep[] = [
  { wait: 0.2 },
  { checkpoint: 'debut' },
  { move: [1, 0] },
  { wait: 0.1 },
  ...tap(),
  { wait: 0.62 },
  ...tap(),
  { wait: 0.75 },
  { move: [0, 0] },
  { wait: 0.6 },
];

export const lessonJump: Lesson = {
  id: 'l-saut',
  module: JUMP_MODULE,
  level: 'avance',
  number: 0,
  title: 'Le saut',
  situation:
    'Le joueur est maintenant un Character, comme celui du template Third Person d’UE5 : il marche, tombe et peut sauter. Une caisse puis une passerelle barrent le passage. Branche le saut sur Espace et monte jusqu’à la passerelle.',
  chain: { notion: 'character', step: 'discover' },
  notions: ['Character', 'Jump', 'Stop Jumping', 'Event On Landed'],
  recalls: ['enhanced-input', 'print'],
  remember:
    'Un Character saute avec Jump : sa vitesse vers le haut devient Jump Z Velocity (420 cm/s, environ 90 cm de saut), puis la gravité le ramène. Stop Jumping relâche le saut. Event On Landed se déclenche quand il retombe sur un sol.',
  cards: [
    {
      title: 'Ce qui est en place',
      body:
        '- **BP_Joueur** : le pion du joueur, de classe parente **Character** (et non plus Pawn). Graphe vide.\n' +
        `- **${JUMP_ACTION}** : une Input Action, reliée à **Espace** dans **IMC_Joueur**, que **BP_PlayerController** ajoute au BeginPlay (comme dans les étapes précédentes).\n` +
        '- **BP_Caisse** (80 cm de haut) puis **BP_Passerelle** (160 cm), à droite du joueur. Sur la passerelle, une zone **BP_Arrivee** affiche « Passerelle atteinte ».\n\n' +
        'Le test fait courir le joueur vers la droite et appuie deux fois sur Espace : une fois pour la caisse, une fois pour la passerelle. Pour voir les hauteurs, lance Play en 3D (barre du viewport en Perspective, ou Play › Vue 3D).',
    },
    {
      title: 'Ce qui est nouveau : le Character',
      body:
        'Un **Character** est un Pawn qui a un **Character Movement** (CharMoveComp) : le composant qui le fait **marcher** (Max Walk Speed, 600 cm/s), **tomber** (la gravité du monde, -980 cm/s²) et **sauter**. Sa racine est une capsule de 34 cm de rayon et 88 cm de demi-hauteur : sa Location est le **centre de la capsule**, à 90 cm au-dessus de ses pieds.\n\n' +
        'Il monte tout seul une marche de **45 cm** au plus (Max Step Height) : au-delà, c’est un mur, il faut sauter. La caisse fait 80 cm.\n\n' +
        'Dans la liste **Components** de BP_Joueur, il hérite de Character : **CapsuleComponent** (la racine), Arrow, Mesh et **CharacterMovement (CharMoveComp)**. Sélectionne CharacterMovement pour voir ses réglages dans Details (Max Walk Speed, Jump Z Velocity, Gravity Scale, Air Control).',
    },
    {
      title: 'Les nœuds',
      body:
        '- **Jump** (Target : Self, le Character) : donne au Character une vitesse vers le haut, **Jump Z Velocity** (420 cm/s par défaut, ≈ 90 cm). En l’air, Jump ne fait rien : on ne saute qu’une fois avant de retomber (Jump Max Count = 1).\n' +
        '- **Stop Jumping** : relâche le saut. Avec les réglages d’UE (Jump Max Hold Time = 0), il ne change pas la hauteur ; on le branche quand même, comme le template, pour qu’un saut « tenu » puisse être réglé plus tard.\n' +
        '- **Event On Landed** (palette › Events, seulement dans un Character) : se déclenche quand il retombe sur un sol. **Hit Hit Actor** dit sur quoi : BP_Caisse, BP_Passerelle, ou **Floor**, le sol du niveau.',
    },
    {
      title: 'Pas à pas',
      body:
        `1. Dans **BP_Joueur**, place l’événement **${JUMP_ACTION}** (palette › Input › Enhanced Action Events).\n` +
        '2. **Started** → **Jump** : Started part une fois, à l’appui. (Triggered, sans déclencheur, repartirait à chaque image tant qu’Espace est tenue.)\n' +
        '3. **Completed** → **Stop Jumping**.\n' +
        `4. **Event On Landed** → **Print String** « ${LANDED} ».\n` +
        '5. Play en 3D : cours vers la caisse et appuie sur **Espace** juste avant elle, puis encore une fois sur la caisse.',
    },
    {
      title: 'Dans UE',
      body:
        'Le template **Third Person** fait presque pareil : son BP_ThirdPersonCharacter a l’action IA_Jump, avec Completed → Stop Jumping, mais selon les versions, Jump est branché sur **Triggered** (UE 5.1 par exemple) : tant qu’Espace est tenue, il ressaute à chaque atterrissage. **Started** ne saute qu’une fois par appui ; c’est ce que fait le template C++. Regarde lequel ta version utilise.\n\n' +
        'Le template règle aussi Jump Z Velocity à 700 (≈ 2,5 m de saut) ; un Character neuf a 420, comme ici. Ces réglages sont dans les Details de **CharacterMovement (CharMoveComp)**, choisi dans la liste Components, comme dans l’appli.',
    },
  ],
  objectives: [`${JUMP_ACTION} fait sauter le joueur (Started → Jump, Completed → Stop Jumping).`, `À chaque retour au sol, BP_Joueur affiche « ${LANDED} ».`, 'Le joueur atteint la passerelle.', 'Touche Vérifier.'],
  hints: [
    'Qui saute : le Character lui-même. Quel Blueprint écoute donc Espace, et par quelle Input Action ?',
    `Nœuds : l’événement ${JUMP_ACTION}, Jump, Stop Jumping, Event On Landed, Print String.`,
    `Solution : BP_Joueur, ${JUMP_ACTION} Started → Jump, Completed → Stop Jumping ; Event On Landed → Print String « ${LANDED} ».`,
  ],
  challenge: 'Sélectionne CharacterMovement dans Components et mets Jump Z Velocity à 700, comme le template Third Person : peux-tu monter sur la passerelle d’un seul saut ?',
  setup: jumpProject,
  scenario: JUMP_SCENARIO,
  checks: [
    {
      id: 'ground',
      label: 'Au départ, le joueur est au sol',
      at: 'debut',
      test: (cx) => (feet(cx) === 0 ? true : `Au départ, les pieds du joueur sont à ${feet(cx)} cm au lieu d’être au sol : rien ne doit le faire sauter avant l’appui sur Espace.`),
    },
    {
      id: 'deck',
      label: 'Le joueur atteint la passerelle',
      test: (cx) => {
        if (countPrints(cx, DECK) && feet(cx) >= 155) return true;
        if (feet(cx) >= 75 && feet(cx) < 155) return 'Le joueur est monté sur la caisse mais pas sur la passerelle : le second appui sur Espace doit le faire sauter à nouveau. Jump est-il sur Started ?';
        if (!cx.nodes('BP_Joueur').some((n) => n.def === 'character.jump')) return `Le joueur n’a pas sauté : dans BP_Joueur, ${JUMP_ACTION} (Started) → Jump.`;
        return 'Le joueur n’est pas monté sur la caisse : Jump doit partir de Started, à l’appui sur Espace.';
      },
    },
    {
      id: 'landed',
      label: `« ${LANDED} » à chaque retour au sol`,
      test: (cx) => {
        const n = countPrints(cx, LANDED);
        if (n >= 2) return true;
        if (!n) return `Rien n’affiche « ${LANDED} » : Event On Landed → Print String, dans BP_Joueur.`;
        return `« ${LANDED} » n’est apparu qu’une fois pour deux sauts : il doit partir d’Event On Landed, qui se déclenche à chaque retour au sol.`;
      },
    },
    notion(usesNode('stop', 'BP_Joueur', ['character.stopJumping'], 'Completed → Stop Jumping', `Branche aussi Completed de ${JUMP_ACTION} sur Stop Jumping, comme le template Third Person.`)),
    noRuntimeErrors(),
  ],
  solve: solveJump,
  avoid: [
    {
      defs: ['character.launch'],
      in: 'BP_Joueur',
      label: 'Launch Character pour sauter',
      why: 'Launch Character lance le Character même en l’air : on pourrait « sauter » sans fin. Jump respecte les règles d’un saut (depuis le sol, Jump Z Velocity, Jump Max Count).',
    },
    {
      defs: ['actor.setLocation', 'actor.addOffset'],
      in: 'BP_Joueur',
      label: 'Monter le joueur en le déplaçant',
      why: 'Déplacer le Character à la main le téléporte, sans saut ni chute : son Character Movement le fait retomber aussitôt. Jump lui donne une vitesse, la gravité fait le reste.',
    },
  ],
};

// ---------------------------------------------------------------- L'étage

const FLOOR_UP = 'Étage atteint';
/** The lift (its plateau 20 cm high) at the origin; the upper floor's slab from 150 to 750 in X, its top at 400. */
const LIFT_RISE = 380;
const SLAB = { x: 450, size: [600, 400, 20] as [number, number, number], z: 380 };

function floorProject(): Project {
  const pb = new ProjectBuilder('L’étage');
  const player = characterPlayer(pb);
  wireJump(player);
  const lift = pb.blueprint('BP_MonteCharge');
  lift.component('StaticMesh', 'Plateau', { sizeX: 300, sizeY: 300, sizeZ: 20, color: '#0ea5e9', blocks: true });
  // Over the plateau: the player standing on it is inside.
  lift.component('BoxCollision', 'Zone', { sizeX: 220, sizeY: 220, sizeZ: 120, z: 80 });
  editable(lift, 'Hauteur', T.float, LIFT_RISE);
  lift.variable('Depart', T.vector);
  pb.place(lift, 0, 0);
  const slab = pb.place(block(pb, 'BP_Etage', SLAB.size, '#64748b'), SLAB.x, 0);
  pb.project.levels[0].actors.find((a) => a.id === slab)!.z = SLAB.z;
  pb.place(arrival(pb, player, FLOOR_UP, [200, 300, 150], 475), SLAB.x + 150, 0);
  pb.playerStart(-450, 0);
  return pb.project;
}

function solveFloor(p: Project): void {
  const b = edit(p, 'BP_MonteCharge');
  const height = b.cls.variables.find((v) => v.name === 'Hauteur')!.id;
  const start = b.cls.variables.find((v) => v.name === 'Depart')!.id;
  const zone = b.componentId('Zone');
  const begin = b.node('event.beginPlay', {}, {}, [64, 96]);
  const keep = b.node('var.set', { variable: start }, {}, [420, 96]);
  b.link(begin, 'then', keep, 'exec').link(b.node('actor.getLocation', {}, {}, [200, 260]), 'result', keep, 'value');

  const enter = b.node('event.componentBeginOverlap', { component: zone }, {}, [64, 480]);
  const cast = b.node('cast.to', { class: p.classes.find((c) => c.name === 'BP_Joueur')!.id }, {}, [400, 480]);
  const tl = b.node('timeline.node', {}, {}, [760, 480]);
  const data = readTimeline(b.graph.nodes[tl]);
  data.tracks[0].keys = [
    { t: 0, v: 0 },
    { t: 3, v: 1 },
  ];
  Object.assign(b.graph.nodes[tl].config, { length: 3, tracks: [{ id: data.tracks[0].id, name: 'Alpha', keys: data.tracks[0].keys }] });
  const lerp = b.node('math.lerpVector', {}, {}, [1100, 760]);
  const up = b.node('math.makeVector', {}, {}, [600, 900]);
  const top = b.node('math.addVector', {}, {}, [900, 860]);
  const move = b.node('actor.setLocation', {}, {}, [1400, 480]);
  b.link(enter, 'then', cast, 'exec').link(enter, 'other', cast, 'object').link(cast, 'then', tl, 'play').link(tl, 'update', move, 'exec');
  b.link(b.node('var.get', { variable: start }, {}, [700, 760]), 'value', lerp, 'a');
  b.link(b.node('var.get', { variable: start }, {}, [720, 1060]), 'value', top, 'a').link(b.node('var.get', { variable: height }, {}, [420, 960]), 'value', up, 'z').link(up, 'result', top, 'b');
  b.link(top, 'result', lerp, 'b').link(tl, trackPin(data.tracks[0].id), lerp, 'alpha').link(lerp, 'result', move, 'location');
}

const liftZ = (cx: CheckContext) => Math.round(cx.actor('BP_MonteCharge')?.z ?? 0);

export const lessonUpperFloor: Lesson = {
  id: 'l-etage',
  module: JUMP_MODULE,
  level: 'avance',
  number: 0,
  title: 'L’étage',
  situation:
    'L’étage est une dalle à 4 m de haut : trop haut pour un saut. Le monte-charge doit y emmener le joueur : quand il monte sur le plateau, le monte-charge entier s’élève de 380 cm en 3 secondes, et le joueur, debout dessus, monte avec lui. Il n’a plus qu’à marcher sur la dalle.',
  notions: ['Lerp (Vector)', 'Set Actor Location', 'Timeline', 'Movement base'],
  recalls: ['timeline', 'overlap', 'cast', 'variables'],
  remember:
    'Pour déplacer un acteur entier d’un point à un autre : un Timeline de 0 à 1, Lerp (Vector) entre le départ et l’arrivée, Set Actor Location. Un Character debout sur un acteur qui bouge est emporté avec lui : c’est sa base de mouvement.',
  cards: [
    {
      title: 'Ce qui est en place',
      body:
        '- **BP_Joueur** : le Character, son saut déjà branché (« Le saut »).\n' +
        '- **BP_MonteCharge** : un **Plateau** bleu de 20 cm (on monte dessus sans sauter : moins de 45 cm), une **Zone** juste au-dessus du plateau, et deux variables : **Hauteur** (Float, Instance Editable, 380) et **Depart** (Vector). Graphe vide.\n' +
        '- **BP_Etage** : la dalle de l’étage, dessus à 400 cm, à droite du monte-charge. Dessus, une zone **BP_Arrivee** affiche « Étage atteint ».\n\n' +
        'Le test fait marcher le joueur jusqu’au milieu du plateau, attend, puis le fait marcher vers la dalle. Lance Play en 3D pour voir la montée.',
    },
    {
      title: 'Ce qui est nouveau : déplacer l’acteur entier',
      body:
        'Jusqu’ici, un Timeline faisait bouger un **composant** dans son acteur (Set Relative Location : « La porte qui glisse »). Ici, c’est **tout l’acteur** qui bouge, plateau et zone ensemble : **Set Actor Location** lui donne une nouvelle position dans le monde, hauteur (Z) comprise.\n\n' +
        '**Lerp (Vector)** donne la position entre **A** et **B** à la proportion **Alpha** : 0 donne A (le départ), 1 donne B (l’arrivée), 0,5 le milieu. Le Timeline fait passer Alpha de 0 à 1 en 3 secondes, et **Update** se déclenche à chaque image pendant ce temps.',
    },
    {
      title: 'Et le joueur ?',
      body:
        'Le Character Movement retient sur quoi le Character se tient : sa **base de mouvement** (le plateau). Quand la base bouge, il bouge avec elle. Rien à écrire dans BP_Joueur : c’est le Character Movement d’UE qui le fait.\n\n' +
        'Arrivé en haut, le dessus du plateau est à 400 cm, au niveau de la dalle : le joueur y marche sans sauter.',
    },
    {
      title: 'Pas à pas',
      body:
        '1. **Event BeginPlay** → **Set Depart** = **Get Actor Location** : on retient d’où part le monte-charge.\n' +
        '2. **On Component Begin Overlap (Zone)** → **Cast To BP_Joueur** (Object = Other Actor) → un **Timeline** (Add Timeline…), entrée **Play**. Dans le Timeline : longueur **3 s**, une piste Float de **0** (à 0 s) à **1** (à 3 s).\n' +
        '3. **Update** du Timeline → **Set Actor Location**. New Location = **Lerp (Vector)** :\n' +
        '   - A = **Depart** ;\n' +
        '   - B = **Depart + Make Vector** (X = 0, Y = 0, Z = **Hauteur**), avec le nœud **+** (Add (Vector)) ;\n' +
        '   - Alpha = la piste du Timeline.',
    },
    {
      title: 'Dans UE',
      body:
        'C’est la façon la plus courante de faire un ascenseur, une plateforme mobile ou une navette. Dans UE, on cocherait souvent **Sweep** sur Set Actor Location pour que la plateforme s’arrête si quelque chose la bloque ; l’appli ne le simule pas. Et pour une plateforme qui fait l’aller-retour sans fin, un Timeline en **Loop** avec une courbe 0 → 1 → 0, ou **Ping Pong** dans un composant Interp To Movement.',
    },
  ],
  objectives: ['Au BeginPlay, BP_MonteCharge retient sa position (Depart).', 'Quand le joueur monte sur le plateau, le monte-charge s’élève de Hauteur (380 cm) en 3 s.', 'Le joueur arrive à l’étage.', 'Touche Vérifier.'],
  hints: [
    'Où regarder : BP_MonteCharge, pas le joueur (son Character Movement suit le plateau). Quelle position de départ, quelle position d’arrivée, et quel nœud passe de l’une à l’autre en 3 s ?',
    'Nœuds : Event BeginPlay, Get Actor Location, Set Depart ; On Component Begin Overlap (Zone), Cast To BP_Joueur, Timeline ; Lerp (Vector), Get Depart, Make Vector, Get Hauteur, + (Add (Vector)), Set Actor Location.',
    'Solution : BeginPlay → Set Depart (Get Actor Location). Overlap de Zone → Cast To BP_Joueur → Timeline Play (0 → 1 en 3 s) ; Update → Set Actor Location (Lerp (Vector) : A = Depart, B = Depart + Make Vector (0, 0, Hauteur), Alpha = la piste).',
  ],
  challenge: 'Ajoute un retour : quand le joueur quitte la Zone en haut, attends 2 s puis Reverse le Timeline. Le monte-charge redescend-il seul, ou avec le joueur dessus ?',
  setup: floorProject,
  scenario: [{ wait: 0.2 }, { walk: [1, 0], seconds: 0.75 }, { wait: 1.5 }, { checkpoint: 'mi' }, { wait: 2.2 }, { checkpoint: 'haut' }, { walk: [1, 0], seconds: 0.9 }, { wait: 0.4 }],
  checks: [
    {
      id: 'rise',
      label: 'Le monte-charge monte quand le joueur est dessus',
      at: 'mi',
      test: (cx) => {
        const z = liftZ(cx);
        if (z > 80 && z < 300) return true;
        if (z <= 0) return 'Le monte-charge n’a pas bougé : quand le joueur entre dans la Zone, lance le Timeline (Play), et sur Update, Set Actor Location.';
        if (z >= 300) return `Après 1,5 s, le monte-charge est déjà à ${z} cm : la montée doit durer 3 s (la longueur du Timeline et sa clé à 1).`;
        return `Après 1,5 s, le monte-charge n’est qu’à ${z} cm.`;
      },
    },
    {
      id: 'top',
      label: 'Il s’arrête 380 cm plus haut',
      at: 'haut',
      test: (cx) => {
        const z = liftZ(cx);
        if (Math.abs(z - LIFT_RISE) <= 3) return true;
        return `Après 3,7 s, le monte-charge est à ${z} cm au lieu de ${LIFT_RISE} : B doit être Depart + (0, 0, Hauteur), et la piste doit aller de 0 à 1.`;
      },
    },
    {
      id: 'carried',
      label: 'Le joueur, debout sur le plateau, est monté avec lui',
      at: 'haut',
      test: (cx) => {
        if (feet(cx) >= 390) return true;
        if (liftZ(cx) < 300) return 'Le monte-charge n’est pas monté : le joueur ne pouvait pas monter avec lui.';
        return `En haut, les pieds du joueur sont à ${feet(cx)} cm : il n’est pas resté sur le plateau. La Zone ne doit lancer la montée qu’une fois le joueur dessus.`;
      },
    },
    {
      id: 'floor',
      label: 'Le joueur arrive à l’étage',
      test: (cx) => {
        if (countPrints(cx, FLOOR_UP) && feet(cx) >= 395) return true;
        if (feet(cx) < 300) return 'Le joueur est resté en bas : sans monte-charge qui monte, l’étage (400 cm) est trop haut pour un saut.';
        return 'Le joueur n’est pas arrivé sur la dalle de l’étage : le plateau doit s’arrêter avec son dessus à 400 cm, au niveau de la dalle.';
      },
    },
    notion(usesNode('lerp', 'BP_MonteCharge', ['math.lerpVector'], 'La position vient d’un Lerp (Vector)', 'Calcule la position avec Lerp (Vector), entre Depart et l’arrivée.')),
    noRuntimeErrors(),
  ],
  solve: solveFloor,
  avoid: [
    {
      defs: ['event.tick'],
      in: 'BP_MonteCharge',
      label: 'Event Tick pour monter',
      why: 'Un mouvement qui a un début, une fin et une durée est le travail d’un Timeline : il s’arrête seul, et sa courbe se règle sans toucher au graphe. Tick tourne à chaque image, même à l’arrêt.',
    },
    {
      defs: ['component.setRelativeLocation'],
      in: 'BP_MonteCharge',
      label: 'Monter le plateau seul',
      why: 'Set Relative Location déplace le plateau dans son acteur : la Zone, elle, reste en bas. Set Actor Location emporte tout l’acteur.',
    },
  ],
};

// ----------------------------------------------------------------- Le vide

const VOID_LEVEL = 'Lvl_Passerelles';
/** Two slabs over the void: the start (-200 to 200, top at 200), the next one after a 3 m gap. */
const SLABS: [number, number][] = [
  [0, 0],
  [700, 0],
];

function voidProject(): Project {
  const pb = new ProjectBuilder('Le vide');
  const player = characterPlayer(pb);
  wireJump(player);
  const slab = block(pb, 'BP_Dalle', [400, 400, 200], '#475569');
  for (const [x, y] of SLABS) pb.place(slab, x, y);
  const level = pb.project.levels[0];
  level.name = VOID_LEVEL;
  // Its Floor was deleted (Outliner): under the slabs, the void. Kill Z stays UE's.
  level.noFloor = true;
  pb.playerStart(0, 0);
  return pb.project;
}

function solveVoid(p: Project): void {
  p.levels[0].killZ = -500;
  const b = edit(p, 'BP_Joueur');
  const gone = b.node('event.destroyed', {}, {}, [64, 480]);
  const open = b.node('level.open', {}, {}, [420, 480]);
  b.link(gone, 'then', open, 'exec').link(b.node('level.currentName', {}, {}, [-120, 760]), 'result', open, 'level');
}

export const lessonVoid: Lesson = {
  id: 'l-vide',
  module: JUMP_MODULE,
  level: 'avance',
  number: 0,
  title: 'Le vide',
  situation:
    'Les passerelles sont suspendues au-dessus du vide : ce niveau n’a pas de Floor. Si le joueur tombe, il doit disparaître une fois assez bas, et le niveau doit recommencer, le joueur de retour sur la première dalle.',
  chain: { notion: 'character', step: 'guided' },
  notions: ['Kill Z', 'Event Destroyed', 'Open Level (by Name)', 'Get Current Level Name'],
  recalls: ['levels'],
  remember:
    'Un Character qui tombe sous la Kill Z du niveau (World Settings) est détruit, comme dans UE : Event End Play, puis Event Destroyed. Rien ne refait de pion tout seul : c’est au jeu de relancer, par exemple Open Level sur le niveau en cours.',
  cards: [
    {
      title: 'Ce qui est en place',
      body:
        `- **${VOID_LEVEL}** : deux **BP_Dalle** (2 m de haut) séparées par 3 m de vide. Le **Floor** du niveau a été supprimé : dans l’Outliner, il n’y est plus, et en 3D, sous les dalles, il n’y a rien.\n` +
        '- **BP_Joueur** : le Character, son saut branché (« Le saut »). 3 m, c’est trop loin pour un saut.\n\n' +
        'Le test fait marcher le joueur au bord de la première dalle : il tombe. Puis il attend 4 s.',
    },
    {
      title: 'Ce qui est nouveau : la Kill Z',
      body:
        'Chaque niveau a une **Kill Z**, dans ses **World Settings** (Outliner › WorldSettings, section World). Un Character qui tombe plus bas est **détruit** : UE appelle FellOutOfWorld, qui le cache puis fait Destroy Actor. Il reçoit **Event End Play** (Reason : Destroyed) puis **Event Destroyed**.\n\n' +
        'La valeur d’UE, **-1 048 575** cm, est à un peu plus de 10 km sous le sol : il faudrait plus de 4 minutes de chute pour l’atteindre. Dans un niveau où l’on peut tomber, on la remonte, ici à **-500** : 5 m sous le sol, 7 m sous les dalles.\n\n' +
        'Attention à ne pas la mettre au-dessus des dalles : le joueur serait détruit dès son apparition.',
    },
    {
      title: 'Et après ?',
      body:
        'Une fois le pion détruit, il n’y en a plus : Get Player Pawn rend None, et rien ne recommence tout seul. Dans UE, le GameMode sait refaire un pion (Restart Player) ; le plus simple, ici, est de **relancer le niveau** : **Open Level (by Name)** avec **Get Current Level Name**, branché sur l’**Event Destroyed** de BP_Joueur.\n\n' +
        'Open Level recharge tout : les dalles, le joueur, au Player Start. Le niveau quitté ne déclenche pas d’Event Destroyed (seulement End Play, Reason : Level Transition) : pas de boucle.',
    },
    {
      title: 'Pas à pas',
      body:
        `1. Ouvre les **World Settings** de ${VOID_LEVEL} (Outliner › WorldSettings) et mets **Kill Z** à **-500**.\n` +
        '2. Dans **BP_Joueur** : **Event Destroyed** → **Open Level (by Name)**, son Level Name relié à **Get Current Level Name**.\n' +
        '3. Play en 3D : marche dans le vide. Le joueur tombe, disparaît sous la Kill Z, et le niveau recommence.',
    },
    {
      title: 'Dans UE',
      body:
        'On voit aussi souvent une **zone de mort** : une grande Box Collision sous le niveau, dont l’overlap renvoie le joueur au dernier point sûr (Set Actor Location), sans détruire le pion. La Kill Z reste le filet de sécurité de tout niveau. Et pour faire réapparaître le joueur sans tout recharger : le GameMode et son **Restart Player**.',
    },
  ],
  objectives: ['World Settings › Kill Z est réglée sous les dalles (par exemple -500).', 'Quand le joueur est détruit, BP_Joueur relance le niveau en cours.', 'Après sa chute, le joueur est de retour sur la première dalle.', 'Touche Vérifier.'],
  hints: [
    'Deux endroits : quel réglage du niveau lui-même (pas d’un Blueprint) dit « assez bas » ? Et quel événement du joueur dit qu’il a disparu ?',
    'World Settings › Kill Z ; dans BP_Joueur : Event Destroyed, Open Level (by Name), Get Current Level Name.',
    `Solution : Kill Z = -500 dans les World Settings de ${VOID_LEVEL}. BP_Joueur : Event Destroyed → Open Level (by Name), Level Name = Get Current Level Name.`,
  ],
  challenge: 'Ajoute une zone de mort à la place : une Box Collision de 4000 × 4000 cm (Box Extent 2000 × 2000 × 50) à Location Z -300, dont l’overlap fait Set Actor Location du joueur sur la première dalle. Que voit-on de différent ?',
  setup: voidProject,
  scenario: [{ wait: 0.3 }, { checkpoint: 'debut' }, { walk: [1, 0], seconds: 0.5 }, { wait: 1 }, { checkpoint: 'chute' }, { wait: 3 }, { checkpoint: 'fin' }],
  checks: [
    {
      id: 'start',
      label: 'Au départ, le joueur est sur la première dalle',
      at: 'debut',
      test: (cx) => {
        if (cx.levels().length > 1) return 'Le niveau a recommencé dès le départ : la Kill Z est-elle au-dessus des dalles ? Le joueur, à 200 cm, doit être plus haut qu’elle.';
        return feet(cx) === 200 ? true : `Au départ, les pieds du joueur sont à ${feet(cx)} cm au lieu de 200.`;
      },
    },
    {
      id: 'falls',
      label: 'Il tombe dans le vide',
      at: 'chute',
      test: (cx) => (cx.sim.player.destroyed || feet(cx) < 100 || cx.levels().length > 1 ? true : 'Le joueur n’est pas tombé : il devait marcher au bord de la dalle.'),
    },
    {
      id: 'killz',
      label: 'Assez bas, il est détruit',
      test: (cx) => {
        if (cx.levels().length > 1) return true;
        if (cx.sim.player.destroyed) return true;
        const kz = cx.project.levels[0].killZ;
        if (kz === undefined) return `Le joueur tombe encore, ${-feet(cx)} cm sous le sol : la Kill Z du niveau est à -1 048 575 (la valeur d’UE). Règle-la dans World Settings › Kill Z, par exemple à -500.`;
        return `Le joueur tombe encore, ${-feet(cx)} cm sous le sol : la Kill Z (${kz}) est trop basse pour qu’il l’atteigne en quelques secondes. Mets-la à -500.`;
      },
    },
    {
      id: 'again',
      label: 'Le niveau recommence, le joueur sur la première dalle',
      test: (cx) => {
        if (cx.levels().length > 1 && cx.level() === VOID_LEVEL && feet(cx) === 200 && !cx.sim.player.destroyed) return true;
        if (cx.sim.player.destroyed) return 'Le joueur a été détruit, mais rien n’a relancé le niveau : dans BP_Joueur, Event Destroyed → Open Level (by Name), Level Name = Get Current Level Name.';
        if (cx.levels().length > 1 && cx.level() !== VOID_LEVEL) return `Open Level a ouvert ${cx.level()} : il faut le niveau en cours, ${VOID_LEVEL} (Get Current Level Name).`;
        return 'Le niveau n’a pas recommencé.';
      },
    },
    notion(usesNode('destroyed', 'BP_Joueur', ['event.destroyed'], 'La relance part d’Event Destroyed', 'Relance le niveau depuis Event Destroyed de BP_Joueur : c’est ce qui arrive quand la Kill Z le détruit.')),
    noRuntimeErrors(),
  ],
  solve: solveVoid,
  avoid: [
    {
      defs: ['event.tick'],
      in: 'BP_Joueur',
      label: 'Surveiller la hauteur sur Tick',
      why: 'Comparer la hauteur du joueur à chaque image refait à la main ce que la Kill Z fait déjà : elle détruit le Character, et Event Destroyed dit quand.',
    },
  ],
};
