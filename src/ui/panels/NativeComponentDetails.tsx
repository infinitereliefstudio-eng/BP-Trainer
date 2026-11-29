/**
 * Details of a component a Character inherits from UE's ACharacter (V7.97): CharacterMovement's settings, as UE
 * shows them in its categories, and what the capsule, the arrow and the mesh are. Not removable, not renamable.
 */
import { CHARACTER_MOVEMENT, MAX_STEP_HEIGHT, characterMovementOf, orientRotationOf, setCharacterMovement, setOrientRotation, type CharacterMovementKey } from '@core/model/characterMovement';
import { CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS, nativeComponent, type NativeComponentId } from '@core/model/nativeComponents';
import { useStore } from '../hooks';
import { AppHelp, Check, Field, Group, NumberField } from './fields';

/** UE's categories of the Character Movement Component, with the settings the app simulates. */
const MOVEMENT_GROUPS: { title: string; keys: CharacterMovementKey[] }[] = [
  { title: 'Character Movement (General Settings)', keys: ['gravityScale'] },
  { title: 'Character Movement: Walking', keys: ['maxWalkSpeed'] },
  { title: 'Character Movement: Jumping / Falling', keys: ['jumpZVelocity', 'airControl'] },
  { title: 'Character Movement (Rotation Settings)', keys: ['rotationRateYaw'] },
];

export function NativeComponentDetails({ id }: { id: NativeComponentId }) {
  const store = useStore();
  const c = nativeComponent(id);
  if (!c) return null;
  const head = (
    <Group title="Variable">
      <Field label="Variable Name">
        <span>{c.name}</span>
      </Field>
      <Field label="Component Class">
        <span>{c.kind}</span>
      </Field>
      <Field label="Attach Parent">
        <span>{c.child ? 'CapsuleComponent' : c.scene ? '— (racine)' : '—'}</span>
      </Field>
    </Group>
  );
  if (id === 'movement') {
    const values = characterMovementOf(store.project, store.cls);
    return (
      <>
        {head}
        {MOVEMENT_GROUPS.map((g) => (
          <Group key={g.title} title={g.title}>
            {g.keys.map((key) => {
              const s = CHARACTER_MOVEMENT.find((x) => x.key === key)!;
              return (
                <Field key={key} label={s.label}>
                  <NumberField value={values[key]} unit={s.unit} step={s.step} onCommit={(n) => store.apply(s.label, (cl) => setCharacterMovement(cl, key, n))} />
                </Field>
              );
            })}
            {g.title.endsWith('(Rotation Settings)') && (
              <Field label="Orient Rotation to Movement">
                <Check checked={orientRotationOf(store.project, store.cls)} onChange={(on) => store.apply('Orient Rotation to Movement', (cl) => setOrientRotation(cl, on))} />
              </Field>
            )}
            {g.title.endsWith('Walking') && (
              <Field label="Max Step Height">
                <span>{MAX_STEP_HEIGHT} cm</span>
              </Field>
            )}
          </Group>
        ))}
        <AppHelp>
          <p>
            Le composant qui fait <b>marcher</b>, <b>tomber</b> et <b>sauter</b> le Character. Glisse-le dans le graphe (ou touche Get) pour avoir sa
            référence : c’est la Target de Is Falling, Set Max Walk Speed… L’appli ne simule que ces réglages ; Max Step Height reste à 45 cm, la valeur d’UE. Orient Rotation to Movement et Rotation Rate ne comptent que pour un
            Character que son graphe déplace (Add Movement Input) : celui que l’appli déplace se tourne toujours vers où il va.
          </p>
        </AppHelp>
      </>
    );
  }
  return (
    <>
      {head}
      {id === 'capsule' && (
        <Group title="Shape">
          <Field label="Capsule Half Height">
            <span>{CAPSULE_HALF_HEIGHT} cm</span>
          </Field>
          <Field label="Capsule Radius">
            <span>{CAPSULE_RADIUS} cm</span>
          </Field>
        </Group>
      )}
      <AppHelp>
        {id === 'capsule' && (
          <p>
            La <b>racine</b> du Character : sa collision (preset Pawn). Sa Location est le centre de la capsule, 90 cm au-dessus des pieds. Les composants
            qu’on ajoute s’y attachent. L’appli garde la taille d’UE, sans la changer.
          </p>
        )}
        {id === 'arrow' && <p>Une flèche qui montre l’avant du Character dans le Viewport (l’axe X). Elle ne se voit pas en jeu.</p>}
        {id === 'mesh' && (
          <p>
            Le <b>Skeletal Mesh</b> du personnage, avec ses animations (le Mannequin dans le template Third Person). L’appli ne le simule pas : elle dessine
            la capsule.
          </p>
        )}
      </AppHelp>
    </>
  );
}
