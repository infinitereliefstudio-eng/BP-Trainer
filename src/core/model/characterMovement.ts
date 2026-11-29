/**
 * A Character's Character Movement (V7.95), as UE's UCharacterMovementComponent: the settings the app simulates,
 * with UE's defaults for a Character, and what a Blueprint inherits from its parent Blueprint.
 */
import { lineage, rootParent } from './inheritance';
import type { BlueprintClass, CharacterMovementDefaults, Project } from './project';

export type CharacterMovementKey = Exclude<keyof CharacterMovementDefaults, 'orientRotationToMovement'>;

/** Every setting, with UE's default for a Character and how the Details call it. */
export const CHARACTER_MOVEMENT: { key: CharacterMovementKey; label: string; value: number; unit?: string; step: number; min: number }[] = [
  { key: 'maxWalkSpeed', label: 'Max Walk Speed', value: 600, unit: 'cm/s', step: 10, min: 0 },
  { key: 'jumpZVelocity', label: 'Jump Z Velocity', value: 420, unit: 'cm/s', step: 10, min: 0 },
  { key: 'gravityScale', label: 'Gravity Scale', value: 1, step: 0.1, min: 0 },
  { key: 'airControl', label: 'Air Control', value: 0.05, step: 0.05, min: 0 },
  { key: 'rotationRateYaw', label: 'Rotation Rate (Yaw)', value: 360, unit: '°/s', step: 10, min: 0 },
];

export type CharacterMovement = Required<Pick<CharacterMovementDefaults, CharacterMovementKey>>;

export const UE_CHARACTER_MOVEMENT: CharacterMovement = Object.fromEntries(CHARACTER_MOVEMENT.map((s) => [s.key, s.value])) as CharacterMovement;

/** UE's GravityZ of a world (Project Settings › Physics › Default Gravity Z), in cm/s². */
export const GRAVITY_Z = -980;
/** Character Movement › Max Step Height: a ledge this high (or less) is walked up, as a stair. */
export const MAX_STEP_HEIGHT = 45;
/** Character Movement › Terminal Velocity of the physics volume, in cm/s. */
export const TERMINAL_VELOCITY = 4000;
/** Character Movement › Max Acceleration: how fast Air Control can change the speed in the air (× Air Control). */
export const MAX_ACCELERATION = 2048;
/** World Settings › Kill Z of a new level in UE (-HALF_WORLD_MAX1). */
export const UE_KILL_Z = -1048575;

/** The settings a Character Blueprint plays with: its own, else its parent Blueprint's, else UE's. */
export function characterMovementOf(p: Project | undefined, cls: BlueprintClass | undefined): CharacterMovement {
  const out = { ...UE_CHARACTER_MOVEMENT };
  if (!cls) return out;
  // The farthest parent first, so that each child's own value wins.
  for (const c of [...lineage(p, cls)].reverse()) {
    for (const s of CHARACTER_MOVEMENT) {
      const v = c.characterMovement?.[s.key];
      if (typeof v === 'number') out[s.key] = v;
    }
  }
  return out;
}

/** Is this Blueprint a Character (its native class at the top)? */
export const isCharacterClass = (p: Project | undefined, cls: BlueprintClass): boolean => rootParent(p, cls) === 'Character';

/** Set one setting on this Blueprint (its own Class Default); the UE value or the inherited one when `value` is undefined. */
export function setCharacterMovement(cls: BlueprintClass, key: CharacterMovementKey, value: number | undefined): void {
  const s = CHARACTER_MOVEMENT.find((k) => k.key === key)!;
  const own = { ...(cls.characterMovement ?? {}) };
  if (value === undefined || !Number.isFinite(value)) delete own[key];
  else own[key] = Math.max(s.min, value);
  if (Object.keys(own).length) cls.characterMovement = own;
  else delete cls.characterMovement;
}

/** Orient Rotation to Movement (3D-7): its own, else its parent Blueprint's, else UE's (off). */
export function orientRotationOf(p: Project | undefined, cls: BlueprintClass | undefined): boolean {
  if (!cls) return false;
  for (const c of lineage(p, cls)) if (typeof c.characterMovement?.orientRotationToMovement === 'boolean') return c.characterMovement.orientRotationToMovement;
  return false;
}

export function setOrientRotation(cls: BlueprintClass, on: boolean): void {
  cls.characterMovement = { ...(cls.characterMovement ?? {}), orientRotationToMovement: on };
}

/** Use Controller Rotation Yaw (3D-7): its own, else its parent Blueprint's, else UE's (on). */
export function useControllerYawOf(p: Project | undefined, cls: BlueprintClass | undefined): boolean {
  if (!cls) return true;
  for (const c of lineage(p, cls)) if (typeof c.useControllerRotationYaw === 'boolean') return c.useControllerRotationYaw;
  return true;
}
