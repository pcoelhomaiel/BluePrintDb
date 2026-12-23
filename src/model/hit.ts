import {
  CONNECTOR_OFFSET, HEADER_H, MORE_H, ROW_H, contains, distanceToLine, nameX, rowTexts, typeRight, visibleRows,
  type Side,
} from './geometry';
import { TAB_H, smallestFirst, tabWidth } from './packages';
import type { Box, Point, Table } from './types';
import { MEMBER_H, classHeader, classLayout, sideMiddle, type BoxSide } from './umlGeometry';
import type { ClassBox, PackageBox } from './umlTypes';

export interface Edges {
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

/** `tableId` is the id of the box, whether it is a table or a class; `fieldId` the row in it. */
export type Hit =
  | { kind: 'resize'; tableId: string; edges: Edges }
  /** `fieldId` is empty on enums and classes, which are linked as a whole. */
  | { kind: 'connector'; tableId: string; fieldId: string; side: Side | BoxSide }
  | { kind: 'row'; tableId: string; fieldId: string; part: 'name' | 'type' | 'diamond' }
  | { kind: 'header' | 'more' | 'body'; tableId: string }
  /** On the selected line, `index` is the stretch and `axis` the way it can be moved. */
  | { kind: 'relationship'; id: string; index?: number; axis?: 'x' | 'y' | null }
  /** On the selected line: a break, an end, or the middle of a stretch, where a break can be added. */
  | { kind: 'break' | 'end' | 'middle'; id: string; index: number };

export function hitTable(table: Table, p: Point): Hit | null {
  if (!contains(table, p)) return null;
  const y = p.y - table.y - HEADER_H;
  if (y < 0) return { kind: 'header', tableId: table.id };
  const shown = visibleRows(table);
  const field = table.fields[Math.floor(y / ROW_H)];
  if (field && y < shown * ROW_H) {
    const fromRight = table.x + table.width - p.x;
    const typeStart = Math.min(rowTexts(field, table).typeW + typeRight(table) + 6, table.width - nameX(table));
    const part =
      table.kind === 'enum' ? 'name'
        : table.kind === 'table' && fromRight <= typeRight(table) ? 'diamond'
        : fromRight <= typeStart ? 'type' : 'name';
    return { kind: 'row', tableId: table.id, fieldId: field.id, part };
  }
  return { kind: shown < table.fields.length ? 'more' : 'body', tableId: table.id };
}

function hitEdge(t: Box, p: Point, zoom: number): Hit | null {
  const slack = 5 / zoom;
  const corner = 10 / zoom;
  const right = t.x + t.width;
  const bottom = t.y + t.height;
  const outer = { x: t.x - slack, y: t.y - slack, width: t.width + slack * 2, height: t.height + slack * 2 };
  if (!contains(outer, p)) return null;
  const nearX = (x: number, d: number) => Math.abs(p.x - x) <= d;
  const nearY = (y: number, d: number) => Math.abs(p.y - y) <= d;
  if (!(nearX(t.x, slack) || nearX(right, slack) || nearY(t.y, slack) || nearY(bottom, slack))) return null;
  const reachX = nearY(t.y, corner) || nearY(bottom, corner) ? corner : slack;
  const reachY = nearX(t.x, corner) || nearX(right, corner) ? corner : slack;
  const edges = {
    left: nearX(t.x, reachX), right: nearX(right, reachX), top: nearY(t.y, reachY), bottom: nearY(bottom, reachY),
  };
  return { kind: 'resize', tableId: t.id, edges };
}

/** What is under the pointer, topmost first: edges of selected boxes, box contents, connector dots, then lines. */
export function hitTest<T extends Box>(
  boxes: T[],
  selected: Set<string>,
  p: Point,
  zoom: number,
  parts: { inside: (box: T, p: Point) => Hit | null; connector: (box: T, p: Point) => Hit | null; lines: Line[] },
): Hit | null {
  for (const box of boxes.toReversed()) {
    const hit = (selected.has(box.id) && hitEdge(box, p, zoom)) || parts.inside(box, p);
    if (hit) return hit;
  }
  for (const box of boxes.toReversed()) {
    const hit = parts.connector(box, p);
    if (hit) return hit;
  }
  const line = hitLine(parts.lines, p, zoom);
  return line === null ? null : { kind: 'relationship', id: line };
}

export function hitTableConnector(t: Table, p: Point): Hit | null {
  const isEnum = t.kind === 'enum';
  const index = Math.floor((p.y - t.y - HEADER_H) / ROW_H);
  if (!isEnum && (index < 0 || index >= visibleRows(t))) return null;
  const y = isEnum ? t.y + HEADER_H / 2 : t.y + HEADER_H + (index + 0.5) * ROW_H;
  for (const side of [1, -1] as const) {
    const x = side === 1 ? t.x + t.width + CONNECTOR_OFFSET : t.x - CONNECTOR_OFFSET;
    if (Math.hypot(p.x - x, p.y - y) <= CONNECTOR_OFFSET) {
      return { kind: 'connector', tableId: t.id, fieldId: isEnum ? '' : t.fields[index].id, side };
    }
  }
  return null;
}

export function hitClass(c: ClassBox, p: Point): Hit | null {
  if (!contains(c, p)) return null;
  const y = p.y - c.y;
  if (y < classHeader(c)) return { kind: 'header', tableId: c.id };
  const { rows, hidden } = classLayout(c);
  const row = rows.find((r) => y >= r.top && y < r.top + MEMBER_H);
  if (row) return { kind: 'row', tableId: c.id, fieldId: row.member.id, part: 'name' };
  return { kind: hidden && y > c.height - MORE_H ? 'more' : 'body', tableId: c.id };
}

/** Packages lie behind everything else. Anywhere on one counts, except beside its tab. */
export function hitPackage(packages: PackageBox[], selected: Set<string>, p: Point, zoom: number): Hit | null {
  for (const box of smallestFirst(packages)) {
    const edge = selected.has(box.id) && hitEdge(box, p, zoom);
    if (edge) return edge;
    if (!contains(box, p)) continue;
    if (p.y >= box.y + TAB_H) return { kind: 'body', tableId: box.id };
    if (p.x <= box.x + tabWidth(box)) return { kind: 'header', tableId: box.id };
  }
  return null;
}

export function hitClassConnector(c: ClassBox, p: Point): Hit | null {
  for (const side of ['right', 'left', 'top', 'bottom'] as const) {
    const dot = sideMiddle(c, side, CONNECTOR_OFFSET);
    if (Math.hypot(p.x - dot.x, p.y - dot.y) <= CONNECTOR_OFFSET) return { kind: 'connector', tableId: c.id, fieldId: '', side };
  }
  return null;
}

export interface Line {
  id: string;
  points: Point[];
  /** The sides of the boxes it runs between, when its ends can slide along them. */
  sides?: [BoxSide, BoxSide];
}

/** Where a break can be added: the middle of each stretch long enough to grab. */
export const stretchMiddles = (points: Point[], zoom: number) =>
  points.slice(1).flatMap((q, index) => {
    const p = points[index];
    return Math.hypot(q.x - p.x, q.y - p.y) * zoom < 56 ? [] : [{ index, at: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }];
  });

export function hitHandle({ id, points, sides }: Line, p: Point, zoom: number): Hit | null {
  const isNear = (at: Point) => Math.hypot(p.x - at.x, p.y - at.y) <= 8 / zoom;
  const last = points.length - 1;
  const index = points.findIndex((at, i) => (sides || (i > 0 && i < last)) && isNear(at));
  if (index >= 0) return { kind: index === 0 || index === last ? 'end' : 'break', id, index };
  const middle = stretchMiddles(points, zoom).find((m) => isNear(m.at));
  return middle ? { kind: 'middle', id, index: middle.index } : null;
}

export function hitLine(lines: Line[], p: Point, zoom: number): string | null {
  let best: string | null = null;
  let bestDistance = 7 / zoom;
  for (const { id, points } of lines) {
    const d = distanceToLine(points, p);
    if (d < bestDistance) [best, bestDistance] = [id, d];
  }
  return best;
}
