/** The Character and its Character Movement (V7.95): nodes of nodes/library/character.ts. */
import { canJump } from '../characterMovement';
import { toVec } from '../values';
import { CHAR_MOVE_ID, isRef, type ActorRT, type CharacterRT, type RValue } from '../world';
import type { Behavior, ValueCx } from './types';

/** The Character on the Target pin, or null (with UE's error when it is not one). */
function character(cx: ValueCx): ActorRT | null {
  const a = cx.world.actor(cx.in('target'), 'Target');
  if (!a) return null;
  if (!a.character) {
    cx.world.runtimeError(`${a.label} n’est pas un Character : il n’a pas de Character Movement.`);
    return null;
  }
  return a;
}

/** The Character Movement on the Target pin (a reference made by Get Character Movement), or null. */
function movement(cx: ValueCx): CharacterRT | null {
  const ref = cx.in('target');
  if (isRef(ref) && ref.ref === 'component' && ref.id === CHAR_MOVE_ID) {
    const a = cx.world.tryActor({ ref: 'actor', id: ref.actor });
    if (a?.character) return a.character;
  }
  // None (or a Character destroyed since): UE's Accessed None.
  if (ref === null || (isRef(ref) && ref.ref === 'component' && ref.id === CHAR_MOVE_ID)) cx.world.actor(null, 'Target');
  else cx.world.runtimeError('Target n’est pas un Character Movement : passe par Get Character Movement.');
  return null;
}

const SETTINGS = ['maxWalkSpeed', 'jumpZVelocity', 'gravityScale'] as const;

export const characterBehaviors: Record<string, Behavior> = {
  'character.jump': {
    exec: (cx) => {
      const a = character(cx);
      // UE's bPressedJump: the Character Movement jumps at its next move, if it can.
      if (a?.character) a.character.pressedJump = true;
      return ['then'];
    },
  },
  'character.stopJumping': {
    exec: (cx) => {
      const a = character(cx);
      if (a?.character) a.character.pressedJump = false;
      return ['then'];
    },
  },
  'character.launch': {
    exec: (cx) => {
      const a = character(cx);
      if (a?.character) {
        const v = toVec(cx.in('velocity'));
        a.character.launch = { ...v, xyOverride: cx.bool('xyOverride'), zOverride: cx.bool('zOverride') };
      }
      return ['then'];
    },
  },
  'character.canJump': {
    pure: (cx) => {
      const a = character(cx);
      return { result: !!a?.character && canJump(a.character) };
    },
  },
  'character.getPlayerCharacter': {
    pure: (cx) => {
      if (Math.trunc(cx.num('index')) !== 0 || cx.world.beforePlayers) return { result: null };
      const p = cx.world.tryActor({ ref: 'actor', id: 'player' });
      return { result: p?.character ? { ref: 'actor', id: p.id } : null };
    },
  },
  'character.getMovement': {
    pure: (cx) => {
      const a = character(cx);
      const ref: RValue = a ? { ref: 'component', actor: a.id, id: CHAR_MOVE_ID } : null;
      return { result: ref };
    },
  },
  'movement.isFalling': { pure: (cx) => ({ result: !!movement(cx)?.falling }) },
  'movement.isMovingOnGround': {
    pure: (cx) => {
      const m = movement(cx);
      return { result: !!m && !m.falling };
    },
  },
  ...Object.fromEntries(
    SETTINGS.flatMap((key): [string, Behavior][] => [
      [`movement.get.${key}`, { pure: (cx) => ({ result: movement(cx)?.[key] ?? 0 }) }],
      [
        `movement.set.${key}`,
        {
          exec: (cx) => {
            const m = movement(cx);
            if (m) m[key] = Math.max(0, cx.num('value'));
            return ['then'];
          },
        },
      ],
    ]),
  ),
  'actor.getVelocity': {
    pure: (cx) => {
      const a = cx.world.actor(cx.in('target'), 'Target');
      const c = a?.character;
      return { result: c ? { x: c.vx, y: c.vy, z: c.vz } : { x: 0, y: 0, z: 0 } };
    },
  },
};
