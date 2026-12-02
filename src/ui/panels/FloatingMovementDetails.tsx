/**
 * Details of a Floating Pawn Movement (V8.5): UE's « Floating Pawn Movement » category. As an Actor Component, it has
 * no Transform: it has no place in the actor, it moves the pawn that carries it.
 */
import { COMPONENT_LABEL, componentDefaults, type Component, type ComponentProps } from '@core/model/project';
import { removeComponent, renameComponent, updateComponentProps } from '@core/operations/classOps';
import { useStore } from '../hooks';
import { NameField } from '../widgets/NameField';
import { AppHelp, Field, Group, NumberField } from './fields';

const FIELDS: { key: 'maxSpeed' | 'acceleration' | 'deceleration' | 'turningBoost'; label: string; unit?: string }[] = [
  { key: 'maxSpeed', label: 'Max Speed', unit: 'cm/s' },
  { key: 'acceleration', label: 'Acceleration', unit: 'cm/s²' },
  { key: 'deceleration', label: 'Deceleration', unit: 'cm/s²' },
  { key: 'turningBoost', label: 'Turning Boost' },
];

export function FloatingMovementDetails({ c }: { c: Component }) {
  const store = useStore();
  const d = componentDefaults('FloatingPawnMovement');
  const set = (patch: Partial<ComponentProps>) => store.apply(`Modifier ${c.name}`, (cl) => updateComponentProps(cl, c.id, patch));
  const own = store.cls.components.some((k) => k.id === c.id);
  return (
    <>
      <Group title="Variable">
        <Field label="Variable Name">
          <NameField value={c.name} onCommit={(name) => store.apply('Renommer le composant', (cl) => renameComponent(cl, c.id, name))} />
        </Field>
        <Field label="Component Class">
          <span>{COMPONENT_LABEL[c.kind]}</span>
        </Field>
      </Group>
      <Group title="Floating Pawn Movement">
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <NumberField value={c.props[f.key] ?? d[f.key] ?? 0} unit={f.unit} onCommit={(n) => set({ [f.key]: Math.max(0, n) })} />
          </Field>
        ))}
      </Group>
      {own && (
        <Group title="Composant" app>
          <button
            class="btn danger"
            onClick={() => {
              const res = store.apply('Supprimer le composant', (cl) => removeComponent(cl, c.id));
              if (!res.ok) store.warn(res.reason);
            }}
          >
            Supprimer le composant
          </button>
        </Group>
      )}
      <AppHelp>
        <p>
          Le <b>Floating Pawn Movement</b> fait voler un <b>Pawn</b>, sans gravité : il prend les <b>Add Movement Input</b> du graphe (World Direction ×
          Scale Value, Z compris : un drone monte et descend) et les change en vitesse. Il accélère jusqu’à <b>Max Speed</b> (Acceleration), ralentit quand
          plus rien ne le pousse (Deceleration) et change vite de direction (Turning Boost). Un mur l’arrête, le Floor aussi.
        </p>
        <p>
          Sans lui, un Pawn dont le graphe appelle Add Movement Input reste sur place, comme dans UE : seul un composant de mouvement déplace un pion. Un
          Character a déjà le sien, CharacterMovement. Il ne bouge que le pion possédé par le Player Controller.
        </p>
      </AppHelp>
    </>
  );
}
