import type { BoxKind } from '../ui/actions';
import { BLUE, GOLD, INK, PAPER, SILVER } from './theme';

const KEY =
  'M21 10h-8.35A6 6 0 1 0 12.65 14H13l2 2 2-2 2 2 4-4.04zM7 15a3 3 0 1 1 0-6 3 3 0 0 1 0 6z';
const LENS =
  'M15.5 14h-.79l-.28-.27A6.5 6.5 0 1 0 13.73 14.43l.27.28v.79l5 4.99L20.49 19zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z';

export type FieldRole = 'pk' | 'fk' | 'pkfk' | 'index' | 'none';

/** Drawn in a 20 x 20 box: gold key for primary, grey key for foreign, both when a field is both. */
export function RoleGlyph({ role, x = 0, y = 0 }: { role: FieldRole; x?: number; y?: number }) {
  if (role === 'none') return null;
  const at = (dx: number, dy: number, scale: number) => `translate(${x + dx} ${y + dy}) scale(${scale})`;
  if (role === 'pkfk') {
    return (
      <>
        <path d={KEY} fill={SILVER} transform={at(3, 6, 0.68)} />
        <path d={KEY} fill={GOLD} stroke={PAPER} strokeWidth={1.5} paintOrder="stroke" transform={at(0, -3, 0.68)} />
      </>
    );
  }
  if (role === 'index') return <path d={LENS} fill={BLUE} transform={at(0, 0, 0.84)} />;
  return <path d={KEY} fill={role === 'pk' ? GOLD : SILVER} fillRule="evenodd" transform={at(0, 0, 0.84)} />;
}

/** Filled for NOT NULL, hollow for NULLABLE. */
export function Diamond({ cx, cy, filled, r = 4.5 }: { cx: number; cy: number; filled: boolean; r?: number }) {
  return (
    <path
      d={`M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`}
      fill={filled ? INK : PAPER}
      stroke={INK}
      strokeWidth={1}
    />
  );
}

const CLASS_PATH = 'M1.5 1h13a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-13a.5.5 0 0 1 .5-.5zM1 5.6h14M1 10.2h14';
const LIST_PATH = 'M5.6 3.2h9.6M5.6 8h9.6M5.6 12.8h9.6M1 2.2h2v2H1zM1 7h2v2H1zM1 11.8h2v2H1z';

const KIND_PATHS: Record<BoxKind, string> = {
  table: 'M1.5 1h13a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-13a.5.5 0 0 1 .5-.5zM1 4.8h14M4.8 4.8V15',
  // An eye
  view: 'M.8 8C2.6 4.8 5.1 3.2 8 3.2S13.4 4.8 15.2 8C13.4 11.2 10.9 12.8 8 12.8S2.6 11.2.8 8zM8 5.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6z',
  enum: LIST_PATH,
  class: CLASS_PATH,
  // A lollipop, the UML shorthand for an interface
  interface: 'M8 1.2a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4zM8 9.6V15M4.5 15h7',
  enumeration: LIST_PATH,
  struct: 'M1.5 1h13a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-13a.5.5 0 0 1 .5-.5zM1 5.6h14',
  // A call going through to a method
  delegate: 'M1 8h8.6M6.4 4.6L9.8 8l-3.4 3.4M14 2v12',
  package: 'M1 5.4V3a.8.8 0 0 1 .8-.8h4.6L8 5.4M1 5.4h14v8.4H1z',
};

export function KindGlyph({ kind, x = 0, y = 0, size = 16, color = INK }: {
  kind: BoxKind; x?: number; y?: number; size?: number; color?: string;
}) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${size / 16})`}
      d={KIND_PATHS[kind]}
      fill="none"
      stroke={color}
      strokeWidth={1.3}
    />
  );
}
