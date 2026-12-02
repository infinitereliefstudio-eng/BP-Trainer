/**
 * Possess, Unpossess and Get Controlled Pawn (3D-9, V8.3): nodes of nodes/library/possession.ts. As in UE, Event
 * Unpossessed of the pawn let go and Event Possessed of the pawn taken run inside the call (APawn::UnPossessed,
 * PossessedBy), before the node's Then, as Destroy Actor runs Event End Play.
 */
import { toVec } from '../values';
import type { ActorRT, RValue } from '../world';
import { RESUME, type Behavior, type ExecCx, type ValueCx } from './types';

const ref = (a: ActorRT): RValue => ({ ref: 'actor', id: a.id });

/** The Controller on the Target pin: the app has one, the Player Controller. */
function controller(cx: ValueCx): ActorRT | null {
  const c = cx.world.actor(cx.in('target'), 'Target');
  if (!c) return null;
  if (c.id !== cx.world.playerController().id) {
    cx.world.runtimeError(`${c.label} n’est pas un Controller : dans l’appli, le seul Controller est le Player Controller du joueur.`);
    return null;
  }
  return c;
}

/** Run the pawns' events inside the node, then come back to Then (RESUME). */
function callAndResume(cx: ExecCx, c: ActorRT, change: { unpossessed?: ActorRT; possessed?: ActorRT }): string[] {
  let calls = 0;
  if (change.unpossessed) calls += cx.callEvents(change.unpossessed, (n) => n.def === 'event.unpossessed', { oldController: ref(c) });
  if (change.possessed) calls += cx.callEvents(change.possessed, (n) => n.def === 'event.possessed', { newController: ref(c) });
  if (!calls) return ['then'];
  cx.resume();
  return [];
}

export const possessionBehaviors: Record<string, Behavior> = {
  'controller.possess': {
    exec: (cx) => {
      if (cx.entry === RESUME) return ['then'];
      const c = controller(cx);
      if (!c) return ['then'];
      // In Pawn is a parameter, not a Target: None is no Accessed None, Possess just does nothing (UE).
      return callAndResume(cx, c, cx.world.possess(cx.world.tryActor(cx.in('pawn'))));
    },
  },
  'controller.unpossess': {
    exec: (cx) => {
      if (cx.entry === RESUME) return ['then'];
      const c = controller(cx);
      if (!c) return ['then'];
      return callAndResume(cx, c, { unpossessed: cx.world.unpossess() });
    },
  },
  'controller.setControlRotation': {
    exec: (cx) => {
      const c = controller(cx);
      if (c) {
        // UE's AController::SetControlRotation: the rotation as given (X Roll, Y Pitch, Z Yaw), not clamped here.
        const r = toVec(cx.in('rot'));
        const cr = cx.world.controlRotation;
        cr.roll = r.x;
        cr.pitch = r.y;
        cr.yaw = r.z;
      }
      return ['then'];
    },
  },
  'controller.getControlledPawn': {
    pure: (cx) => {
      const c = controller(cx);
      const p = c ? cx.world.controlledPawn() : null;
      return { result: p ? ref(p) : null };
    },
  },
};
