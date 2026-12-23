import type { ReactNode } from 'react';
import { RADIUS } from '../model/geometry';
import type { Hit, Line } from '../model/hit';
import { textWidth } from '../model/text';
import type { Box, Point, Rect } from '../model/types';
import { useStore } from '../store';
import { BLUE, PAPER } from './theme';

export type ConnectorHit = Hit & { kind: 'connector' };

export interface DropTarget {
  tableId: string;
  fieldId?: string;
}

export interface DrawState {
  /** Null while something is being dragged. */
  hover: Hit | null;
  connecting: { from: ConnectorHit; to: Point; target: DropTarget | null } | null;
}

/** What the canvas needs to know about one type of diagram. */
export interface Surface {
  boxes: Box[];
  hitAt: (p: Point) => Hit | null;
  /** Lines that can be selected and reshaped. */
  lines: Line[];
  /** A click on a box that did not turn into a drag. Selecting is already done. */
  click: (hit: Hit) => void;
  dropTarget: (p: Point) => DropTarget | null;
  connect: (from: ConnectorHit, to: DropTarget) => void;
  /** `hit` is null on empty canvas. */
  doubleClick: (hit: Hit | null, p: Point) => void;
  draw: (state: DrawState) => ReactNode;
  /** HTML laid over the canvas, such as the text box of an edit in progress. */
  overlay: ReactNode;
}

/** Selection outline and resize handles around a box. */
export function BoxFrame({ box, children }: { box: Box & { name: string }; children: ReactNode }) {
  const selected = useStore((s) => s.tables.has(box.id));
  const single = useStore((s) => s.tables.size === 1);
  const k = 1 / useStore((s) => s.view.zoom);
  return (
    <g data-table={box.name}>
      {selected && (
        <rect
          x={box.x - 4} y={box.y - 4} width={box.width + 8} height={box.height + 8}
          rx={RADIUS + 4} fill="none" stroke={BLUE} strokeWidth={1.5 * k}
        />
      )}
      {children}
      {selected && single &&
        [0, 1].flatMap((h) => [0, 1].map((v) => (
          <rect
            key={`${h}${v}`} width={8 * k} height={8 * k} rx={2 * k}
            x={box.x + h * box.width + (h ? 2 : -2) - 4 * k}
            y={box.y + v * box.height + (v ? 2 : -2) - 4 * k}
            fill={PAPER} stroke={BLUE} strokeWidth={1.5 * k}
          />
        )))}
    </g>
  );
}

/** The dot a line is dragged from. */
export const ConnectorDot = ({ at, on }: { at: Point; on: boolean }) => (
  <circle cx={at.x} cy={at.y} r={5} stroke={BLUE} strokeWidth={1.5} fill={on ? BLUE : PAPER} />
);

export function DropHint({ box, text }: { box: Rect; text: string }) {
  if (!text) return null;
  const width = textWidth(text, 12) + 24;
  return (
    <g transform={`translate(${box.x + box.width / 2} ${box.y - 20})`}>
      <rect x={-width / 2} y={-13} width={width} height={24} rx={6} fill={BLUE} />
      <text textAnchor="middle" y={4} fontSize={12} fill={PAPER}>{text}</text>
    </g>
  );
}
