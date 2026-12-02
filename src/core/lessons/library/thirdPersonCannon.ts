/**
 * A5 « Le canon » (V8.9, review of the C step, P1): the autonomy step of the chapter « Le personnage et la caméra ».
 * A brief only: the learner takes the controls of a cannon (Possess), turns its view (Add Controller Yaw Input), fires
 * a Line Trace straight ahead of its camera, then gives the controls back to the character. It mixes possess, camera
 * and trace, two days after « Le drone ».
 */
import { T } from '../../types/pins';
import type { Project } from '../../model/project';
import { pawnView } from '../../runtime/pawnCamera';
import { edit, ProjectBuilder } from '../builder';
import { noRuntimeErrors } from '../checks';
import { ensurePlayerInput } from '../ue5Input';
import type { CheckContext, Lesson, ScenarioStep } from '../types';
import { QUARTER, TP_MODULE, TP_NAMES, tpAction, tpCharacterPlayer, tpInput, tpPlayerDone } from './thirdPerson';

const FIRE = 'IA_Tirer';
const CANNON_X = 600;
/** The two targets: one straight ahead of the cannon, one a quarter turn to its right. */
const AHEAD = { x: 1800, y: 0 };
const RIGHT = { x: CANNON_X, y: 900 };

function cannonProject(): Project {
  const pb = new ProjectBuilder('Le canon');
  const p = pb.project;
  const player = tpCharacterPlayer(pb);
  tpInput(p, ['move', 'look', 'use', 'jump']);
  ensurePlayerInput(p, ['F'], { F: FIRE });
  tpPlayerDone(player);

  const cannon = pb.blueprint('BP_Canon', 'Pawn');
  cannon.component('StaticMesh', 'Socle', { shape: 'cylinder', sizeX: 90, sizeY: 90, sizeZ: 120, z: 60, color: '#475569', blocks: true });
  cannon.component('StaticMesh', 'Fut', { sizeX: 140, sizeY: 24, sizeZ: 24, x: 70, z: 140, color: '#94a3b8', blocks: false });
  cannon.component('BoxCollision', 'Poste', { sizeX: 300, sizeY: 300 });
  cannon.component('Camera', 'Viseur', { z: 160 });

  const target = pb.blueprint('BP_Cible');
  target.component('StaticMesh', 'Panneau', { sizeX: 120, sizeY: 120, sizeZ: 200, z: 100, color: '#dc2626', blocks: true });

  pb.place(cannon, CANNON_X, 0);
  pb.place(target, AHEAD.x, AHEAD.y);
  pb.place(target, RIGHT.x, RIGHT.y);
  pb.playerStart(0, 0);
  return p;
}

/** The reference solution: the drone's way for the seat, a look in Yaw only, a Line Trace from the Viseur. */
function solveCannon(p: Project): void {
  const j = edit(p, 'BP_Joueur');
  const c = edit(p, 'BP_Canon');
  const near = j.variable('CanonProche', T.object('BP_Canon'));
  const pilot = c.variable('Pilote', T.object('BP_Joueur'));

  // BP_Joueur keeps the cannon whose seat it stands in, and forgets it when it leaves.
  const enter = j.node('event.actorBeginOverlap', {}, {}, [64, 2240]);
  const isCannon = j.node('cast.to', { class: c.cls.id }, {}, [360, 2240]);
  const keep = j.node('var.set', { variable: near }, {}, [700, 2240]);
  j.link(enter, 'then', isCannon, 'exec').link(enter, 'other', isCannon, 'object').link(isCannon, 'then', keep, 'exec').link(isCannon, 'as', keep, 'value');
  const leave = j.node('event.actorEndOverlap', {}, {}, [64, 2480]);
  const wasCannon = j.node('cast.to', { class: c.cls.id }, {}, [360, 2480]);
  const forget = j.node('var.set', { variable: near }, {}, [700, 2480]);
  j.link(leave, 'then', wasCannon, 'exec').link(leave, 'other', wasCannon, 'object').link(wasCannon, 'then', forget, 'exec');
  // E → Is Valid (CanonProche) → Set Pilote (on the cannon) = Self → Possess (the cannon).
  const use = j.node('input.action', { action: tpAction(p, TP_NAMES.E) }, {}, [64, 2760]);
  const valid = j.node('flow.isValid', {}, {}, [400, 2760]);
  const set = j.node('var.setExternal', { owner: c.cls.id, variable: pilot }, {}, [720, 2760]);
  const possess = j.node('controller.possess', {}, {}, [1080, 2760]);
  j.link(use, 'started', valid, 'exec').link(j.node('var.get', { variable: near }, {}, [240, 3060]), 'value', valid, 'object');
  j.link(valid, 'valid', set, 'exec').link(j.node('var.get', { variable: near }, {}, [480, 3140]), 'value', set, 'target').link(j.node('actor.self', {}, {}, [520, 3240]), 'self', set, 'value');
  j.link(set, 'then', possess, 'exec').link(j.node('pawn.getController', {}, {}, [800, 3060]), 'result', possess, 'target').link(j.node('var.get', { variable: near }, {}, [860, 3200]), 'value', possess, 'pawn');

  // BP_Canon: the look turns it (Yaw only; its Use Controller Rotation Yaw turns the Pawn, and the Viseur with it).
  const look = c.node('input.action', { action: tpAction(p, TP_NAMES.Mouse2D) }, {}, [64, 96]);
  const brl = c.node('math.breakVector2D', {}, {}, [360, 300]);
  const yaw = c.node('pawn.addControllerYawInput', {}, {}, [700, 96]);
  c.link(look, 'value', brl, 'in').link(look, 'triggered', yaw, 'exec').link(brl, 'x', yaw, 'val');
  // F → Line Trace from the Viseur, 50 m along the Control Rotation → Branch → Destroy Actor (Hit Actor).
  const fire = c.node('input.action', { action: tpAction(p, FIRE) }, {}, [64, 560]);
  const trace = c.node('trace.lineByChannel', {}, {}, [1100, 560]);
  const from = c.node('component.getWorldLocation', {}, {}, [360, 780]);
  c.target('Viseur', from);
  const rot = c.node('pawn.getControlRotation', {}, {}, [200, 1120]);
  const ahead = c.node('math.getForwardVector', {}, {}, [500, 1120]);
  const far = c.node('math.multiplyVectorFloat', {}, { b: 5000 }, [760, 1120]);
  const end = c.node('math.addVector', {}, {}, [920, 900]);
  c.link(rot, 'result', ahead, 'rot').link(ahead, 'result', far, 'a').link(from, 'result', end, 'a').link(far, 'result', end, 'b');
  c.link(fire, 'started', trace, 'exec').link(from, 'result', trace, 'start').link(end, 'result', trace, 'end');
  const hit = c.node('flow.branch', {}, {}, [1500, 560]);
  const destroy = c.node('actor.destroy', {}, {}, [1800, 560]);
  c.link(trace, 'then', hit, 'exec').link(trace, 'result', hit, 'condition').link(hit, 'true', destroy, 'exec').link(trace, 'hitActor', destroy, 'target');
  // E → Possess (Pilote).
  const back = c.node('input.action', { action: tpAction(p, TP_NAMES.E) }, {}, [64, 1400]);
  const again = c.node('controller.possess', {}, {}, [520, 1400]);
  c.link(back, 'started', again, 'exec').link(c.node('pawn.getController', {}, {}, [260, 1700]), 'result', again, 'target').link(c.node('var.get', { variable: pilot }, {}, [300, 1800]), 'value', again, 'pawn');
}

const tap = (key: 'E' | 'F'): ScenarioStep[] => [{ press: key }, { release: key }];

const CANNON_SCENARIO: ScenarioStep[] = [
  { wait: 0.2 },
  ...tap('E'),
  { wait: 0.2 },
  { checkpoint: 'loin' },
  { move: [0, -1] },
  { wait: 0.75 },
  { move: [0, 0] },
  { wait: 0.1 },
  ...tap('E'),
  { wait: 0.2 },
  { checkpoint: 'dans' },
  ...tap('F'),
  { wait: 0.2 },
  { checkpoint: 'devant' },
  { drag: [QUARTER, 0] },
  { wait: 0.2 },
  { checkpoint: 'vise' },
  ...tap('F'),
  { wait: 0.2 },
  { checkpoint: 'tir' },
  ...tap('E'),
  { wait: 0.2 },
  { checkpoint: 'retour' },
  { move: [1, 0] },
  { wait: 0.6 },
  { move: [0, 0] },
  { wait: 0.2 },
];

const controlled = (cx: CheckContext) => cx.sim.controlledPawn()?.className;
const walkerOf = (cx: CheckContext) => (cx.sim.player.className === 'BP_Joueur' ? cx.sim.player : cx.sim.actors.find((a) => a.className === 'BP_Joueur'));
/** Is the target placed at `at` still in the level? */
const standing = (cx: CheckContext, at: { x: number; y: number }) =>
  cx.sim.actors.some((a) => a.className === 'BP_Cible' && !a.destroyed && Math.hypot(a.x - at.x, a.y - at.y) < 5);

export const autonomyCannon: Lesson = {
  id: 'a5-canon',
  code: 'A5',
  chain: { notion: 'possess', step: 'autonomy', after: { lesson: 'l-drone', days: 2 } },
  module: TP_MODULE,
  level: 'avance',
  number: 0,
  title: 'Le canon',
  situation:
    'Un canon attend à 6 m devant le personnage, et deux cibles rouges : une droit devant lui, l’autre sur sa droite. Le joueur doit pouvoir s’installer au canon, viser au doigt, tirer, puis reprendre le personnage. Cette fois, pas de liste de nœuds.',
  notions: ['Possess', 'Add Controller Yaw Input', 'Line Trace By Channel', 'Get Control Rotation'],
  recalls: ['trace'],
  remember:
    'Un pion qu’on pilote, c’est trois morceaux qu’on sait déjà faire : Possess pour en prendre les commandes et les rendre (en retenant à qui), Add Controller Yaw Input pour tourner sa vue, et un Line Trace qui part de sa Camera dans la direction de la Control Rotation pour viser. Le Controller ne change pas : seul le pion change.',
  cards: [
    {
      title: 'Cahier des charges',
      body:
        '- **BP_Joueur** : le personnage du template, refait dans les étapes précédentes (il marche, regarde, saute ; E est **IA_Interagir**).\n' +
        '- **BP_Canon** : un **Pawn** posé au sol, avec son **Socle**, son **Fut**, une zone **Poste** et une Camera **Viseur**. Aucun graphe.\n' +
        '- **BP_Cible** : deux cibles rouges, une droit devant le canon, l’autre un quart de tour sur sa droite.\n' +
        `- **${FIRE}** : la touche **F**, dans IMC_Joueur.\n\n` +
        'Ce qui est attendu :\n' +
        '1. Loin du canon, E ne fait rien. Dans la zone **Poste**, E installe le joueur au canon : la vue est celle du **Viseur**, le personnage reste où il est.\n' +
        '2. Au canon, glisser le doigt à droite tourne le canon et sa vue (comme IA_Regarder fait tourner le personnage). Il ne se déplace pas.\n' +
        '3. F tire droit devant la vue : la cible visée disparaît, et seulement elle.\n' +
        '4. Au canon, E rend la main au personnage, qui repart.\n\n' +
        'Le test : E de loin, marche jusqu’au canon, E, F (la cible de devant), un quart de tour à droite, F (celle de droite), E, puis le personnage marche vers la droite.',
    },
    {
      title: 'Comment t’y prendre',
      body:
        'Pas de liste de nœuds. Réponds d’abord :\n\n' +
        '1. Qui change de pion, et comment le canon saura-t-il à qui rendre la main ? (« Le drone » a la réponse.)\n' +
        '2. Qu’est-ce qui tourne quand le doigt glisse : le canon, sa Camera, la Control Rotation ? Que fait déjà Use Controller Rotation Yaw (Class Defaults) d’un Pawn ?\n' +
        '3. Un tir, c’est un rayon : d’où part-il, et vers où ? « Droit devant la vue », c’est quelle rotation, et quel vecteur ? Et à combien de centimètres s’arrête-t-il ?\n' +
        '4. Le rayon a touché quelque chose : comment savoir quoi, et le faire disparaître ?\n\n' +
        'Les indices s’ouvrent après un premier essai.',
    },
  ],
  objectives: [
    'Dans la zone Poste, E installe le joueur au canon ; E le rend au personnage.',
    'Glisser à droite tourne le canon et sa vue.',
    'F détruit la cible visée, et seulement elle.',
  ],
  hints: [
    'Comment le canon saura-t-il à qui rendre la main, et d’où part un tir ? Le canon se pilote comme le drone : Possess, et une variable remplie avant. Le tir est un Line Trace, comme dans « Regarder et interagir » : il part du Viseur.',
    `Nœuds : Event ActorBeginOverlap / EndOverlap, Cast To BP_Canon, Is Valid, Set Pilote, Get Controller, Possess ; ${TP_NAMES.Mouse2D} → Break Vector 2D → Add Controller Yaw Input ; ${FIRE} → Line Trace By Channel, Get World Location (Viseur), Get Control Rotation, Get Forward Vector, Multiply (Vector * Float), Add (Vector), Branch, Destroy Actor.`,
    `Solution : BP_Joueur garde le canon de la zone (CanonProche), et sur ${TP_NAMES.E} Started → Is Valid → Set Pilote (sur CanonProche) = Self → Possess (Get Controller, CanonProche). BP_Canon : ${TP_NAMES.Mouse2D} Triggered → Add Controller Yaw Input (X) ; ${FIRE} Started → Line Trace By Channel (Start = Get World Location du Viseur, End = Start + Get Forward Vector (Get Control Rotation) × 5000) → Branch (Return Value) → Destroy Actor (Out Hit Hit Actor) ; ${TP_NAMES.E} Started → Possess (Get Controller, Pilote).`,
  ],
  challenge:
    'Ajoute un recul : à chaque tir, la vue se lève un peu (Add Controller Pitch Input) puis revient. Et si le canon ne doit tourner que d’un demi-tour en tout, où borner le Yaw (attention : Get Control Rotation le rend entre 0 et 360) ?',
  setup: cannonProject,
  scenario: CANNON_SCENARIO,
  checks: [
    {
      id: 'far',
      label: 'Loin du canon, E ne fait rien',
      at: 'loin',
      test: (cx) => (controlled(cx) === 'BP_Joueur' ? true : 'Le joueur s’est installé au canon de loin : il ne doit le faire que dans la zone Poste.'),
    },
    {
      id: 'seat',
      label: 'Dans la zone Poste, E installe le joueur au canon',
      at: 'dans',
      test: (cx) => {
        const c = controlled(cx);
        if (c === 'BP_Canon') return true;
        if (!c) return 'Le Player Controller n’a plus de pion : il faut en prendre un autre, pas seulement lâcher le personnage.';
        return 'Dans la zone Poste, E n’a pas installé le joueur au canon : le Player Controller doit en prendre les commandes.';
      },
    },
    {
      id: 'ahead',
      label: 'F détruit la cible de devant, et seulement elle',
      at: 'devant',
      test: (cx) => {
        const front = standing(cx, AHEAD);
        const side = standing(cx, RIGHT);
        if (!front && side) return true;
        if (!front && !side) return 'Un seul tir a fait disparaître les deux cibles : le tir ne doit détruire que ce que le rayon touche.';
        if (front && !side) return 'Le tir a touché la cible de droite alors que le canon regarde devant lui : le rayon doit partir dans la direction de la vue.';
        return 'F n’a rien détruit : la cible droit devant le canon est toujours là. Un rayon (Line Trace) part-il du Viseur, assez loin (elle est à 12 m), et détruit-il ce qu’il touche ?';
      },
    },
    {
      id: 'aim',
      label: 'Glisser à droite tourne la vue du canon d’un quart de tour',
      at: 'vise',
      test: (cx) => {
        if (controlled(cx) !== 'BP_Canon') return 'Le joueur n’est plus au canon.';
        const view = pawnView(cx.sim);
        if (!view) return 'La vue n’est pas celle du Viseur du canon.';
        if (Math.abs(view.yaw - 90) < 5) return true;
        const cannon = cx.sim.player;
        if (Math.hypot(cannon.x - CANNON_X, cannon.y) > 5) return 'Le canon s’est déplacé : il ne doit que tourner.';
        return `La vue du canon regarde à ${Math.round(view.yaw)}° au lieu de 90° : le glisser à droite doit tourner la Control Rotation, et la vue la suivre.`;
      },
    },
    {
      id: 'fire',
      label: 'Tourné, F détruit la cible de droite',
      at: 'tir',
      test: (cx) => (standing(cx, RIGHT) ? 'La cible de droite est toujours là : le rayon part-il bien dans la direction où regarde le canon une fois tourné (Get Control Rotation) ?' : true),
    },
    {
      id: 'back',
      label: 'Au canon, E rend la main au personnage',
      at: 'retour',
      test: (cx) => (controlled(cx) === 'BP_Joueur' ? true : 'E au canon ne rend pas la main au personnage : le canon doit savoir qui l’a pris (une variable remplie avant le Possess).'),
    },
    {
      id: 'walks',
      label: 'Le personnage repart',
      test: (cx) => {
        const w = walkerOf(cx);
        return controlled(cx) === 'BP_Joueur' && w && w.y > 150 ? true : 'Revenu dans le personnage, le joystick ne le fait pas marcher.';
      },
    },
    noRuntimeErrors(),
  ],
  solve: solveCannon,
  avoid: [
    {
      defs: ['actor.getAllOfClass'],
      in: 'BP_Canon',
      label: 'Détruire les cibles sans viser',
      why: 'Get All Actors Of Class trouve toutes les cibles, visées ou non. Un tir détruit ce que le rayon touche : Out Hit Hit Actor du Line Trace.',
    },
  ],
};
