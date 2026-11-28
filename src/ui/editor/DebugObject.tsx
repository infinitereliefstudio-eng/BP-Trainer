/**
 * The Debug Object of UE's Blueprint editor (UI-5, V7.88), at the right of its
 * toolbar: which instance of the Blueprint the editor shows during Play (the
 * values on the pins, the Debug tab). « No debug object selected » outside
 * Play, as in UE. The same choice as the Debug tab's (PlaySession.select).
 * On a phone (V7.90, B1), the bug icon and the instance's name only: the
 * list opens on a touch (the select lies over them, invisible).
 */
import { useEffect, useState } from 'preact/hooks';
import type { PlaySession } from '@editor/world/playSession';
import { useStore } from '../hooks';
import { Icon } from '../widgets/icons';

export function DebugObject({ session }: { session?: PlaySession }) {
  const store = useStore();
  const [, tick] = useState(0);
  // Actors appear and go during Play: the list is looked at again twice a second.
  useEffect(() => {
    if (!session) return;
    let last = 0;
    return session.onFrame(() => {
      const now = performance.now();
      if (now - last < 500) return;
      last = now;
      tick((n) => n + 1);
    });
  }, [session]);
  const sim = session?.sim;
  const instances = sim ? sim.instancesOf(store.classId) : [];
  const paused = sim?.paused;
  const shown = paused ? instances.find((a) => a.id === paused.actorId) : (instances.find((a) => a.id === session?.selected) ?? instances[0]);
  const current = paused ? paused.actorId : shown?.id;
  const name = shown ? (shown.widget ? shown.objectName : shown.label) : 'No debug object';
  return (
    <label class="debug-object" title="Debug Object : l’instance que l’éditeur montre pendant Play">
      <Icon name="bug" />
      <span class="do-name" aria-hidden="true">
        {name}
      </span>
      <select
        class="field small-field"
        aria-label="Debug Object"
        disabled={!session || instances.length === 0 || !!paused}
        value={current ?? ''}
        onChange={(e) => session?.select((e.target as HTMLSelectElement).value)}
      >
        {!session || instances.length === 0 ? (
          <option value="">No debug object selected</option>
        ) : (
          instances.map((a) => (
            <option key={a.id} value={a.id}>
              {a.widget ? a.objectName : a.label}
            </option>
          ))
        )}
      </select>
    </label>
  );
}
