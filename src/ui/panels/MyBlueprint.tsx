/**
 * Left drawer: Components, then My Blueprint (graphs, variables…). As UE 5.8's (UI-5, V7.89): each panel has its
 * search field, Components its « + Add » and the Blueprint itself first as « BP_… (Self) » (its Class Defaults),
 * My Blueprint its sections in capitals, each with its +, Macros included (not simulated).
 */
import { createContext, type ComponentChildren } from 'preact';
import { useContext, useState } from 'preact/hooks';
import { nativeComponentsOf, nativeLabel, type NativeComponent } from '@core/model/nativeComponents';
import { COMPONENT_LABEL, familyOf, isSceneComponent, type Component, type ComponentKind } from '@core/model/project';
import { attachComponent, attachTargets } from '@core/operations/attachOps';
import { addActorComponent, addComponent, addDispatcher, addVariable } from '@core/operations/classOps';
import { ensureConstructionScript } from '@core/operations/constructionOps';
import { addFunction, overrideFunction, overridableFunctions } from '@core/operations/functionOps';
import { addLocalVariable } from '@core/operations/localOps';
import type { Value } from '@core/types/values';
import { PIN_COLOR } from '@editor/theme';
import { useStore } from '../hooks';
import type { OpenOverlay } from '../overlayTypes';
import { origin, type UeHint } from '../origins';

interface Props {
  openOverlay: OpenOverlay;
  placeNode: (def: string, config: Record<string, Value>) => void;
  onOpenDetails: () => void;
}

const ADDABLE: ComponentKind[] = ['StaticMesh', 'PointLight', 'BoxCollision', 'TextRender', 'Widget', 'SpringArm', 'Camera', 'Scene'];

/** The text typed in the search field of the panel a row belongs to: a row that does not match is not shown. */
const Search = createContext('');
const fold = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function MyBlueprint({ openOverlay, placeNode, onOpenDetails }: Props) {
  const store = useStore();
  const [compQuery, setCompQuery] = useState('');
  const [mbQuery, setMbQuery] = useState('');
  const cls = store.cls;
  const focus = store.focus;

  // The project's Actor Components come first, as UE lists its "Custom" components at the top of + Add.
  const logicClasses = store.project.classes.filter((c) => c.parent === 'ActorComponent');
  const addLogic = (classId: string) => {
    const taken = store.ctx.cls.components.map((c) => c.name);
    const res = store.apply('Ajouter un Actor Component', (cl) => addActorComponent(store.project, cl, classId, taken));
    if (!res.ok) store.warn(res.reason);
    else store.setFocus({ kind: 'component', id: res.value.id });
  };
  const addComp = (sx: number, sy: number) =>
    openOverlay({
      kind: 'menu',
      sx,
      sy,
      title: 'Ajouter un composant',
      items: [
        ...logicClasses.map((c) => ({ label: `${c.name} · Actor Component`, action: () => addLogic(c.id) })),
        // A Floating Pawn Movement (V8.5) moves a Pawn: offered on a Pawn's Blueprint (not a Character, which has its own).
        ...[...ADDABLE, ...(cls.parent === 'Pawn' ? (['FloatingPawnMovement'] as const) : [])].map((k) => ({
        label: COMPONENT_LABEL[k],
        action: () => {
          // A child Blueprint attaches new components to the root it inherits.
          const inheritedRoot = store.cls.parentClassId ? store.ctx.cls.components.find((x) => !x.parent)?.id : undefined;
          const c = store.apply(`Ajouter ${COMPONENT_LABEL[k]}`, (cl) => {
            const added = addComponent(cl, k);
            if (!added.parent && inheritedRoot && isSceneComponent(added)) added.parent = inheritedRoot;
            return added;
          });
          store.setFocus({ kind: 'component', id: c.id });
        },
      })),
      ],
    });

  const functions = cls.graphs.filter((g) => g.kind === 'function' && !g.iface);
  const openFn = store.graph.kind === 'function' && store.graph.fn ? store.graph : undefined;
  const inEventGraph = store.graph.kind === 'event';
  const construction = cls.graphs.find((g) => g.kind === 'construction');
  const implemented = store.project.interfaces.filter((i) => cls.interfaces.includes(i.id));

  const addFn = () => {
    const g = store.apply('Ajouter une fonction', (cl) => addFunction(cl));
    store.openGraph(g.id);
    store.setFocus({ kind: 'function', id: g.id });
    onOpenDetails();
  };

  const addDisp = () => {
    const d = store.apply('Ajouter un Event Dispatcher', (cl) => addDispatcher(cl));
    store.setFocus({ kind: 'dispatcher', id: d.id });
    onOpenDetails();
  };

  const addVar = () => {
    const v = store.apply('Ajouter une variable', (cl) => addVariable(cl));
    store.setFocus({ kind: 'variable', id: v.id });
    onOpenDetails();
  };

  // What a child Blueprint gets from its parent, listed after its own members (read-only here).
  const view = store.ctx.cls;
  const fromParent = () => store.info('Hérité de la classe parente : on le modifie dans le Blueprint parent.');
  const inherited = {
    variables: view.variables.filter((v) => !cls.variables.some((o) => o.id === v.id)),
    functions: view.graphs.filter((g) => g.kind === 'function' && !g.iface && !cls.graphs.some((o) => o.id === g.id)),
  };

  // What a Character inherits from UE's ACharacter (V7.97): its capsule (the root), arrow and mesh, then CharacterMovement.
  const natives = familyOf(cls.parent) === 'actor' ? nativeComponentsOf(store.project, cls) : [];
  const nativeRow = (n: NativeComponent) => (
    <Row
      key={`native-${n.id}`}
      selected={focus.kind === 'nativeComponent' && focus.id === n.id}
      indent={n.child ? 1 : 0}
      onClick={() => {
        store.setFocus({ kind: 'nativeComponent', id: n.id });
        onOpenDetails();
      }}
      label={nativeLabel(n)}
      sub="hérité"
      actions={n.id === 'movement' ? [{ label: 'Get', onClick: () => placeNode('character.getMovement', {}) }] : []}
    />
  );

  // UE's drag and drop in Components (Attach), as a menu on a phone, like the Designer's Hierarchy.
  const componentMenu = (c: Component, e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const targets = attachTargets(store.project, cls, c.id);
    const attach = () =>
      openOverlay({
        kind: 'menu',
        sx: r.left,
        sy: r.bottom,
        title: `Attacher ${c.name} à…`,
        items: targets.map((t) => ({
          label: `${t.name} (${COMPONENT_LABEL[t.kind]})`,
          action: () => {
            const res = store.apply(`Attacher ${c.name} à ${t.name}`, (cl) => attachComponent(store.project, cl, c.id, t.id));
            if (!res.ok) store.warn(res.reason);
            else store.setFocus({ kind: 'component', id: c.id });
          },
        })),
      });
    openOverlay({
      kind: 'menu',
      sx: r.left,
      sy: r.bottom,
      title: c.name,
      items: [
        {
          label: 'Details',
          action: () => {
            store.setFocus({ kind: 'component', id: c.id });
            onOpenDetails();
          },
        },
        {
          label: 'Attacher à…',
          hint: 'Dans UE : glisser le composant sur son nouveau parent. Il garde sa place.',
          disabled: targets.length === 0,
          action: attach,
        },
      ],
    });
  };

  const addLocal = () => {
    if (!openFn) return;
    const l = store.apply('Ajouter une variable locale', (cl) => addLocalVariable(store.project, cl, openFn.id));
    if (l) store.setFocus({ kind: 'local', graph: openFn.id, id: l.id });
    onOpenDetails();
  };
  /** The graph implementing an interface function with outputs: this class's, or the parent's. */
  const implGraph = (ifaceId: string, fnId: string) => view.graphs.find((g) => g.iface?.interface === ifaceId && g.iface.fn === fnId);

  return (
    <div class="panel-scroll">
      {familyOf(cls.parent) === 'actor' && (
        <Search.Provider value={fold(compQuery)}>
        <Section
        title="Components"
        addLabel="+ Add"
        onAdd={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          addComp(r.left, r.bottom);
        }}
      >
        <SearchField label="Search Components" value={compQuery} onInput={setCompQuery} />
        <Row
          label={`${cls.name} (Self)`}
          selected={focus.kind === 'classDefaults'}
          onClick={() => {
            store.setFocus({ kind: 'classDefaults' });
            onOpenDetails();
          }}
        />
        {natives.filter((n) => n.scene).map(nativeRow)}
        {tree(view.components.filter(isSceneComponent)).map(({ c, depth }) => {
          const mine = cls.components.some((o) => o.id === c.id);
          return (
            <Row
              key={c.id}
              selected={focus.kind === 'component' && focus.id === c.id}
              indent={depth + (natives.length ? 1 : 0)}
              onClick={mine ? () => store.setFocus({ kind: 'component', id: c.id }) : fromParent}
              label={c.name}
              sub={`${COMPONENT_LABEL[c.kind]}${mine ? '' : ' · hérité'}`}
              actions={[
                ...(c.parent ? [{ label: 'Get', onClick: () => placeNode('var.component', { component: c.id }) }] : []),
                ...(mine && c.parent ? [{ label: '⋯', aria: `Menu de ${c.name}`, hint: 'attach' as const, onClick: (e: MouseEvent) => componentMenu(c, e) }] : []),
              ]}
            />
          );
        })}
        {natives.filter((n) => !n.scene).map(nativeRow)}
        {/* Actor Components have no place in the actor: listed under the tree, as UE does. */}
        {view.components
          .filter((c) => !isSceneComponent(c))
          .map((c) => {
            const mine = cls.components.some((o) => o.id === c.id);
            const of = c.kind === 'FloatingPawnMovement' ? COMPONENT_LABEL[c.kind] : (store.project.classes.find((x) => x.id === c.classId)?.name ?? '?');
            return (
              <Row
                key={c.id}
                selected={focus.kind === 'component' && focus.id === c.id}
                onClick={mine ? () => store.setFocus({ kind: 'component', id: c.id }) : fromParent}
                label={c.name}
                sub={`${of}${mine ? '' : ' · hérité'}`}
                // The app reads no Floating Pawn Movement in a graph: no Get (V8.5).
                actions={c.kind === 'FloatingPawnMovement' ? [] : [{ label: 'Get', onClick: () => placeNode('var.component', { component: c.id }) }]}
              />
            );
          })}
      </Section>
        </Search.Provider>
      )}

      <Search.Provider value={fold(mbQuery)}>
      <div class="panel-title">My Blueprint</div>
      <SearchField label="Search My Blueprint" value={mbQuery} onInput={setMbQuery} />
      <Section title="Graphs">
        {cls.graphs
          .filter((g) => g.kind === 'event')
          .map((g) => (
            <Row key={g.id} label={g.name} selected={store.graphId === g.id} onClick={() => store.openGraph(g.id)} />
          ))}
        {familyOf(cls.parent) === 'actor' && <Row
          label="ConstructionScript"
          sub={construction && Object.keys(construction.nodes).length > 1 ? undefined : 'vide'}
          selected={store.graph.kind === 'construction'}
          onClick={() => {
            // Every Blueprint has one in UE; here it is created the first time it is opened.
            const g = construction ?? store.apply('Ouvrir le Construction Script', (cl) => ensureConstructionScript(cl));
            store.openGraph(g.id);
          }}
        />}
      </Section>

      <Section title="Functions" onAdd={addFn}>
        {functions.length === 0 && <p class="hint">Touche + pour créer une fonction : un bloc de logique réutilisable.</p>}
        {functions.map((g) => (
          <Row
            key={g.id}
            label={g.name}
            sub={g.override ? 'override' : g.fn?.pure ? 'pure' : undefined}
            selected={store.graphId === g.id || (focus.kind === 'function' && focus.id === g.id)}
            onClick={() => {
              store.openGraph(g.id);
              store.setFocus({ kind: 'function', id: g.id });
              onOpenDetails();
            }}
            actions={[{ label: 'Appeler', onClick: () => placeNode(g.fn?.pure ? 'call.pureFunction' : 'call.function', { owner: cls.id, graph: g.id }) }]}
          />
        ))}
        {/* As UE's Functions › Override: the parent-class functions this Blueprint can redefine (a GameMode's Choose Player Start). */}
        {overridableFunctions(store.project, cls)
          .filter((which) => !view.graphs.some((g) => g.override === which))
          .map((which) => {
            const doOverride = () => {
              const res = store.applyProject(`Surcharger ${which}`, (p) => overrideFunction(p, store.cls, which));
              if (!res.ok) return store.warn(res.reason);
              store.openGraph(res.value.id);
              store.setFocus({ kind: 'function', id: res.value.id });
              onOpenDetails();
            };
            return <Row key={which} label={`Override › ${which}`} sub="classe parente" onClick={doOverride} actions={[{ label: 'Override', onClick: doOverride }]} />;
          })}
        {inherited.functions.map((g) => (
          <Row
            key={g.id}
            label={g.name}
            sub={`hérité${g.fn?.pure ? ' · pure' : ''}`}
            onClick={fromParent}
            actions={[{ label: 'Appeler', onClick: () => placeNode(g.fn?.pure ? 'call.pureFunction' : 'call.function', { owner: cls.id, graph: g.id }) }]}
          />
        ))}
      </Section>

      {openFn && (
        <Section title={`Local Variables (${openFn.name})`} onAdd={addLocal}>
          {(openFn.fn?.locals ?? []).length === 0 && (
            <p class="hint">Touche + pour une variable locale : elle n'existe que pendant un appel de {openFn.name}.</p>
          )}
          {(openFn.fn?.locals ?? []).map((l) => (
            <Row
              key={l.id}
              selected={focus.kind === 'local' && focus.id === l.id}
              dot={PIN_COLOR[l.type.category]}
              label={l.name}
              sub="locale"
              onClick={() => {
                store.setFocus({ kind: 'local', graph: openFn.id, id: l.id });
                onOpenDetails();
              }}
              actions={[
                { label: 'Get', onClick: () => placeNode('var.getLocal', { variable: l.id }) },
                { label: 'Set', onClick: () => placeNode('var.setLocal', { variable: l.id }) },
              ]}
            />
          ))}
        </Section>
      )}

      {/* V7.90 (M1): greyed like Hide Unrelated, as everything not simulated; the line under it says why. */}
      <Section title="Macros" onAdd={() => undefined} addDisabled="Macros : pas simulées dans l’appli. Dans UE, une macro regroupe des nœuds avec ses propres sorties d’exécution, comme Branch ou For Each Loop.">
        <p class="hint">Pas simulées dans l’appli. Dans UE, une macro regroupe des nœuds avec leurs propres sorties d’exécution ; ici, Branch, For Each Loop… sont des nœuds tout faits.</p>
      </Section>

      <Section title="Variables" onAdd={addVar}>
        {cls.variables.length === 0 && !(cls.widgets ?? []).some((w) => w.isVariable) && <p class="hint">Touche + pour créer une variable.</p>}
        {cls.variables.map((v) => (
          <Row
            key={v.id}
            selected={focus.kind === 'variable' && focus.id === v.id}
            dot={PIN_COLOR[v.type.category]}
            label={v.name}
            onClick={() => {
              store.setFocus({ kind: 'variable', id: v.id });
              onOpenDetails();
            }}
            actions={[
              { label: 'Get', onClick: () => placeNode('var.get', { variable: v.id }) },
              { label: 'Set', onClick: () => placeNode('var.set', { variable: v.id }) },
            ]}
          />
        ))}
        {(cls.widgets ?? [])
          .filter((w) => w.isVariable)
          .map((w) => (
            <Row
              key={w.id}
              dot={PIN_COLOR.object}
              label={w.name}
              sub="widget · Designer"
              onClick={() => store.info(`${w.name} est un widget du Designer coché Is Variable : on le règle dans le Designer (Details).`)}
              actions={[{ label: 'Get', onClick: () => placeNode('var.widget', { widget: w.id }) }]}
            />
          ))}
        {inherited.variables.map((v) => (
          <Row
            key={v.id}
            dot={PIN_COLOR[v.type.category]}
            label={v.name}
            sub="hérité"
            onClick={fromParent}
            actions={[
              { label: 'Get', onClick: () => placeNode('var.get', { variable: v.id }) },
              { label: 'Set', onClick: () => placeNode('var.set', { variable: v.id }) },
            ]}
          />
        ))}
      </Section>

      <Section title="Event Dispatchers" onAdd={addDisp}>
        {cls.dispatchers.length === 0 && <p class="hint">Touche + pour créer un Event Dispatcher.</p>}
        {cls.dispatchers.map((d) => {
          const cfg = { owner: cls.id, dispatcher: d.id };
          return (
            <Row
              key={d.id}
              dot={PIN_COLOR.delegate}
              label={d.name}
              selected={focus.kind === 'dispatcher' && focus.id === d.id}
              onClick={() => {
                store.setFocus({ kind: 'dispatcher', id: d.id });
                onOpenDetails();
              }}
              actions={[
                { label: 'Call', onClick: () => placeNode('dispatcher.call', cfg) },
                ...(inEventGraph ? [{ label: 'Bind', onClick: () => placeNode('dispatcher.bind', cfg) }] : []),
              ]}
            />
          );
        })}
      </Section>

      <Section
        title="Interfaces"
        onAdd={() => {
          store.setFocus({ kind: 'class' });
          onOpenDetails();
        }}
      >
        {implemented.length === 0 && <p class="hint">Aucune interface implémentée. Touche + (Class Settings) pour en ajouter une.</p>}
        {implemented.flatMap((i) =>
          i.functions.map((f) => {
            const impl = f.outputs?.length ? implGraph(i.id, f.id) : undefined;
            if (impl) {
              return (
                <Row
                  key={`${i.id}:${f.id}`}
                  label={f.name}
                  sub={`${i.name} · fonction`}
                  selected={store.graphId === impl.id}
                  onClick={() => {
                    if (!cls.graphs.some((g) => g.id === impl.id)) return fromParent();
                    store.openGraph(impl.id);
                    store.setFocus({ kind: 'function', id: impl.id });
                    onOpenDetails();
                  }}
                />
              );
            }
            return (
              <Row
                key={`${i.id}:${f.id}`}
                label={f.name}
                sub={i.name}
                onClick={() => {
                  store.setFocus({ kind: 'interface', id: i.id });
                  onOpenDetails();
                }}
                actions={inEventGraph ? [{ label: 'Event', onClick: () => placeNode('event.interface', { interface: i.id, fn: f.id }) }] : []}
              />
            );
          }),
        )}
      </Section>
      </Search.Provider>
    </div>
  );
}

function SearchField({ label, value, onInput }: { label: string; value: string; onInput: (v: string) => void }) {
  return (
    <div class="mb-search">
      <input class="field" type="search" placeholder="Search" aria-label={label} value={value} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
    </div>
  );
}

function tree(list: Component[]): { c: Component; depth: number }[] {
  const out: { c: Component; depth: number }[] = [];
  const walk = (parent: string | undefined, depth: number) => {
    for (const c of list.filter((x) => x.parent === parent)) {
      out.push({ c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

function Section(props: {
  title: string;
  /** « + Add » for Components, as UE; « + » elsewhere. */
  addLabel?: string;
  onAdd?: (e: MouseEvent) => void;
  /** Not simulated: the + is greyed, this text as its tooltip. */
  addDisabled?: string;
  note?: string;
  children?: ComponentChildren;
}) {
  return (
    <section class="mb-section">
      <div class="mb-head">
        <span>{props.title}</span>
        {props.onAdd && (
          <button
            class={`mb-add${props.addLabel ? ' labelled' : ''}`}
            aria-label={`Ajouter dans ${props.title}`}
            disabled={!!props.addDisabled}
            title={props.addDisabled}
            onClick={props.onAdd}
          >
            {props.addLabel ?? '+'}
          </button>
        )}
      </div>
      {props.note && <p class="hint">{props.note}</p>}
      {props.children}
    </section>
  );
}

function Row(props: {
  label: string;
  sub?: string;
  dot?: string;
  indent?: number;
  selected?: boolean;
  onClick: () => void;
  actions?: { label: string; onClick: (e: MouseEvent) => void; aria?: string; hint?: UeHint }[];
}) {
  const query = useContext(Search);
  if (query && !fold(`${props.label} ${props.sub ?? ''}`).includes(query)) return null;
  return (
    <div class={`mb-row${props.selected ? ' selected' : ''}`} style={{ paddingLeft: `${12 + (props.indent ?? 0) * 14}px` }}>
      <button class="mb-main" onClick={props.onClick}>
        {props.dot && <span class="dot" style={{ background: props.dot }} />}
        <span class="mb-label">{props.label}</span>
        {props.sub && <span class="mb-sub">{props.sub}</span>}
      </button>
      {props.actions?.map((a) => (
        <button key={a.label} class="chip" aria-label={a.aria} {...origin('touch', a.hint ?? 'dragToGraph')} onClick={a.onClick}>
          {a.label}
        </button>
      ))}
    </div>
  );
}
