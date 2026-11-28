/** The modal layers App can show above the editor, as plain data. */
import type { LessonRun } from '@core/lessons/runner';
import type { PinSpec } from '@core/nodes/definition';
import type { Verdict } from '@core/quality/review';
import type { PaletteRequest } from '@editor/GraphCanvas';

export interface MenuItem {
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** What the app adds to UE (UI-4): in amber, hidden by « Vue UE pure » unless `keep`. */
  app?: boolean | 'keep';
  action?: () => void;
}

export type Overlay =
  | { kind: 'palette'; req: PaletteRequest }
  | { kind: 'menu'; sx: number; sy: number; title?: string; items: MenuItem[] }
  | { kind: 'value'; nodeId: string; spec: PinSpec }
  | {
      kind: 'prompt';
      title: string;
      initial: string;
      confirmLabel?: string;
      /** Return an error message to keep the dialog open, or null to close. */
      onSubmit: (value: string) => string | null;
    }
  | { kind: 'confirm'; title: string; text: string; confirmLabel: string; onConfirm: () => void }
  | { kind: 'content' }
  | { kind: 'about' }
  /** The end of a step (UI-3, V7.87), after a passed Vérifier: the run, and the help used until then. */
  | { kind: 'finish'; run: LessonRun; verdict?: Verdict; hints: number; fails: number }
  /** Construction advice on the whole project. */
  | { kind: 'advice' }
  /** Project Settings › Maps & Modes. */
  | { kind: 'projectSettings' }
  /** The track editor of a Timeline node of the open graph. */
  | { kind: 'timeline'; nodeId: string };

export type OpenOverlay = (o: Overlay | null) => void;
