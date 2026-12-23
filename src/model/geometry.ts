import { bentLine, easeSteps, type Bends } from './bends';
import { cardinalities, isSolePk, numericLabel, resolve, type Cardinality } from './cardinality';
import { textWidth, truncate } from './text';
import type { Diagram, Field, Point, Rect, Relationship, Table } from './types';

export const HEADER_H = 36;
export const ROW_H = 34;
export const MORE_H = 24;
export const RADIUS = 14;
/** Only tables have a key symbol on the left and a diamond on the right. */
export const nameX = (t: Pick<Table, 'kind'>) => (t.kind === 'table' ? 36 : 14);
export const typeRight = (t: Pick<Table, 'kind'>) => (t.kind === 'table' ? 24 : 14);
export const DIAMOND_RIGHT = 12;
export const NAME_SIZE = 14;
export const TYPE_SIZE = 12;
/** The "UQ" label before the type of a unique field. */
export const UNIQUE_TAG = { width: 19, height: 14, gap: 6 };
export const TITLE_SIZE = 15;
export const TITLE_ICON = 16;
export const MIN_W = 130;
export const MIN_H = HEADER_H + MORE_H;
/** Distance from a row's edge to the dot you drag a relationship from. */
export const CONNECTOR_OFFSET = 10;

const GAP = 12;
/** Straight run at each end, long enough for a crow's foot or a "0..N" label. */
const STUB = 42;
/** Tables at least this far apart are joined straight across, even if the symbols get tight. */
const NARROW = 24;
const LANE = 12;

// ---------- tables ----------

/** A lone primary key is unique by definition, so its gold key already says it. */
export const showsUnique = (table: Pick<Table, 'kind' | 'fields'>, field: Field) =>
  table.kind === 'table' && field.unique && !isSolePk(table as Table, field);

const tagWidth = (table: Pick<Table, 'kind' | 'fields'>, field: Field) =>
  showsUnique(table, field) ? UNIQUE_TAG.width + UNIQUE_TAG.gap : 0;

export function fittedSize(table: Table) {
  const title = TITLE_ICON + 8 + textWidth(table.name, TITLE_SIZE, 700) + 32;
  const rows = table.fields.map((f) => {
    const type = table.kind === 'enum' ? 0 : GAP * 2 + textWidth(f.type, TYPE_SIZE) + tagWidth(table, f);
    return nameX(table) + textWidth(f.name, NAME_SIZE) + type + typeRight(table);
  });
  return {
    width: Math.ceil(Math.max(MIN_W, title, ...rows)),
    height: HEADER_H + Math.max(1, table.fields.length) * ROW_H,
  };
}

/** Rows that fit in the current height. The rest are summed up in a "+N more" strip. */
export function visibleRows(table: Table): number {
  const room = table.height - HEADER_H;
  if (table.fields.length * ROW_H <= room + 0.5) return table.fields.length;
  return Math.max(0, Math.floor((room - MORE_H) / ROW_H));
}

export function rowTexts(field: Field, table: Pick<Table, 'kind' | 'width' | 'fields'>) {
  const across = table.width - nameX(table) - typeRight(table);
  if (table.kind === 'enum') return { name: truncate(field.name, across, NAME_SIZE), type: '', typeW: 0 };
  const room = across - GAP - tagWidth(table, field);
  const typeRoom = Math.max(room - Math.min(textWidth(field.name, NAME_SIZE), 46), 0);
  const type = truncate(field.type, typeRoom, TYPE_SIZE);
  const typeW = textWidth(type, TYPE_SIZE);
  return { name: truncate(field.name, room - typeW, NAME_SIZE), type, typeW };
}

/** Where lines meet a field. Hidden fields share the "+N more" strip; an enum is linked as a whole, at its header. */
export function fieldY(table: Table, fieldId: string): number {
  if (table.kind === 'enum') return table.y + HEADER_H / 2;
  const index = table.fields.findIndex((f) => f.id === fieldId);
  if (index >= 0 && index < visibleRows(table)) return table.y + HEADER_H + (index + 0.5) * ROW_H;
  return table.y + table.height - MORE_H / 2;
}

export const contains = (r: Rect, p: Point) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

export const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export function rectFrom(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

// ---------- relationships ----------

/** Direction a line leaves a table: 1 is rightwards, -1 leftwards. */
export type Side = 1 | -1;

export interface Route {
  points: Point[];
  fromSide: Side;
  toSide: Side;
}

export function route(a: Rect, ay: number, b: Rect, by: number, lane = 0, lanes = 1): Route {
  const line = (fromX: number, midX: number, toX: number, fromSide: Side, toSide: Side): Route => ({
    points:
      Math.abs(ay - by) < 0.5 && fromSide !== toSide
        ? [{ x: fromX, y: ay }, { x: toX, y: by }]
        : [{ x: fromX, y: ay }, { x: midX, y: ay }, { x: midX, y: by }, { x: toX, y: by }],
    fromSide,
    toSide,
  });
  const aRight = a.x + a.width;
  const bRight = b.x + b.width;
  const between = (left: number, right: number) => {
    const spread = Math.min(LANE, Math.max(0, right - left - STUB * 2) / Math.max(1, lanes - 1));
    return (left + right) / 2 + (lane - (lanes - 1) / 2) * spread;
  };

  if (b.x - aRight >= NARROW) return line(aRight, between(aRight, b.x), b.x, 1, -1);
  if (a.x - bRight >= NARROW) return line(a.x, between(bRight, a.x), bRight, -1, 1);

  // Stacked or too close to pass between: go around whichever side is shorter.
  const outRight = Math.max(aRight, bRight) + STUB + lane * LANE;
  const outLeft = Math.min(a.x, b.x) - STUB - lane * LANE;
  const rightCost = outRight - aRight + (outRight - bRight);
  const leftCost = a.x - outLeft + (b.x - outLeft);
  return rightCost <= leftCost ? line(aRight, outRight, bRight, 1, 1) : line(a.x, outLeft, b.x, -1, -1);
}

/** Tables that a line of level and upright segments passes over. */
function crossings(points: Point[], tables: Rect[], ends: Rect[]): Rect[] {
  const segments = points.slice(1).map((p, i) => rectFrom(points[i], p));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const box = rectFrom({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) });
  return tables.filter((t) => intersects(box, t) && !ends.includes(t) && segments.some((s) => intersects(s, t)));
}

/** Slides the middle of a line sideways when that gets it out from under other tables. */
export function avoidTables(r: Route, tables: Rect[], ends: Rect[]): Route {
  if (r.points.length < 4) return r;
  const blockers = crossings(r.points, tables, ends);
  if (!blockers.length) return r;
  const [start, bend, , end] = r.points;
  const [low, high] = [Math.min(start.x, end.x), Math.max(start.x, end.x)];
  const allowed = (x: number) =>
    r.fromSide !== r.toSide ? x >= low + STUB && x <= high - STUB : r.fromSide === 1 ? x >= high + STUB : x <= low - STUB;

  let best = { route: r, count: blockers.length, moved: 0 };
  // Prefer passing wide enough to clear the symbols beside a table; squeeze past only if that fails.
  for (const clearance of [STUB + 12, 18]) {
    for (const x of blockers.flatMap((t) => [t.x - clearance, t.x + t.width + clearance])) {
      if (!allowed(x)) continue;
      const points = [start, { x, y: start.y }, { x, y: end.y }, end];
      const count = crossings(points, tables, ends).length;
      const moved = Math.abs(x - bend.x);
      if (count < best.count || (count === best.count && best.moved && moved < best.moved)) {
        best = { route: { ...r, points }, count, moved };
      }
    }
    if (best.moved) break;
  }
  return best.route;
}

export function roundedPath(points: Point[], radius = 8): string {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [p, c, n] = [points[i - 1], points[i], points[i + 1]];
    const inLen = Math.hypot(c.x - p.x, c.y - p.y);
    const outLen = Math.hypot(n.x - c.x, n.y - c.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r < 0.5) {
      d += `L${c.x} ${c.y}`;
      continue;
    }
    d += `L${c.x - ((c.x - p.x) / inLen) * r} ${c.y - ((c.y - p.y) / inLen) * r}`;
    d += `Q${c.x} ${c.y} ${c.x + ((n.x - c.x) / outLen) * r} ${c.y + ((n.y - c.y) / outLen) * r}`;
  }
  const last = points[points.length - 1];
  return `${d}L${last.x} ${last.y}`;
}

export function distanceToLine(points: Point[], p: Point): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y)));
  }
  return best;
}

export interface Link {
  rel: Relationship;
  /** Runs from parent to child. */
  route: Route;
  parentEnd: Cardinality;
  childEnd: Cardinality;
}

/** A line shaped by hand leaves each table on the side its nearest break is on. */
function bentRoute(bends: Bends, a: Rect, ay: number, b: Rect, by: number): Route {
  const sideOf = (box: Rect, p: Point): Side => (p.x >= box.x + box.width / 2 ? 1 : -1);
  const edge = (box: Rect, side: Side) => (side === 1 ? box.x + box.width : box.x);
  const fromSide = sideOf(a, bends.points[0]);
  const toSide = sideOf(b, bends.points[bends.points.length - 1]);
  const points = bentLine(bends, { x: edge(a, fromSide), y: ay }, { x: edge(b, toSide), y: by }, 'y', 'y');
  return { points, fromSide, toSide };
}

export function layoutLinks(doc: Pick<Diagram, 'tables' | 'relationships'>): Link[] {
  const pairKey = (r: Relationship) => [r.parentTableId, r.childTableId].sort().join('|');
  const totals = new Map<string, number>();
  for (const r of doc.relationships) totals.set(pairKey(r), (totals.get(pairKey(r)) ?? 0) + 1);
  const used = new Map<string, number>();

  const drafts = doc.relationships.flatMap((rel) => {
    const ends = resolve(doc as Diagram, rel);
    if (!ends) return [];
    const key = pairKey(rel);
    const lane = used.get(key) ?? 0;
    used.set(key, lane + 1);
    const { parent, child, parentField, childField } = ends;
    const draw = (fromY: number, toY: number) =>
      rel.bends ? bentRoute(rel.bends, parent, fromY, child, toY) : route(parent, fromY, child, toY, lane, totals.get(key));
    const y = { parent: fieldY(parent, parentField.id), child: fieldY(child, childField.id) };
    return [{ rel, parent, child, y, draw, route: draw(y.parent, y.child), ...cardinalities(rel, child, childField) }];
  });

  // Lines with different symbols that meet at one side of a field get their own height within the row.
  const meeting = new Map<string, Map<string, number[]>>();
  const parentSpot = (d: (typeof drafts)[number]) => `${d.rel.parentFieldId}|${d.route.fromSide}`;
  const childSpot = (d: (typeof drafts)[number]) => `${d.rel.childFieldId}|${d.route.toSide}`;
  const arrive = (spot: string, symbol: string, otherY: number) => {
    const symbols = meeting.get(spot) ?? new Map<string, number[]>();
    meeting.set(spot, symbols.set(symbol, [...(symbols.get(symbol) ?? []), otherY]));
  };
  for (const d of drafts) {
    // A line back to its own table turns first, so it takes the outermost place on the way it is heading.
    const pull = d.parent === d.child ? Math.sign(d.y.child - d.y.parent) * 1e6 : 0;
    arrive(parentSpot(d), numericLabel(d.parentEnd), d.y.child + pull);
    arrive(childSpot(d), numericLabel(d.childEnd), d.y.parent - pull);
  }
  const shift = (spot: string, symbol: string) => {
    const symbols = [...meeting.get(spot)!];
    if (symbols.length === 1) return 0;
    const mean = (ys: number[]) => ys.reduce((sum, y) => sum + y, 0) / ys.length;
    const order = symbols.sort((a, b) => mean(a[1]) - mean(b[1])).map(([name]) => name);
    return (order.indexOf(symbol) - (order.length - 1) / 2) * Math.min(16, 26 / (order.length - 1));
  };

  return drafts.map((d) => {
    const fromShift = shift(parentSpot(d), numericLabel(d.parentEnd));
    const toShift = shift(childSpot(d), numericLabel(d.childEnd));
    const drawn = fromShift || toShift ? d.draw(d.y.parent + fromShift, d.y.child + toShift) : d.route;
    const clear = d.rel.bends ? drawn : avoidTables(drawn, doc.tables, [d.parent, d.child]);
    return {
      rel: d.rel,
      route: { ...clear, points: easeSteps(clear.points) },
      parentEnd: d.parentEnd,
      childEnd: d.childEnd,
    };
  });
}

export interface EnumLink {
  tableId: string;
  fieldId: string;
  enumId: string;
  route: Route;
}

export function enumRoute(a: Rect, ay: number, b: Rect, by: number, boxes: Rect[]): Route {
  const drawn = avoidTables(route(a, ay, b, by), boxes, [a, b]);
  return { ...drawn, points: easeSteps(drawn.points) };
}

/** Lines from fields to the enums they use. */
export function layoutEnumLinks(tables: Table[]): EnumLink[] {
  const enums = new Map(tables.filter((t) => t.kind === 'enum').map((t) => [t.id, t]));
  return tables.flatMap((table) =>
    table.fields.flatMap((field) => {
      const target = field.enumId ? enums.get(field.enumId) : undefined;
      if (!target) return [];
      return [{ tableId: table.id, fieldId: field.id, enumId: target.id, route: enumRoute(table, fieldY(table, field.id), target, fieldY(target, ''), tables) }];
    }),
  );
}

export function boundsOf(boxes: Rect[], lines: Point[][] = []): Rect | null {
  if (!boxes.length) return null;
  const xs = boxes.flatMap((t) => [t.x, t.x + t.width]);
  const ys = boxes.flatMap((t) => [t.y, t.y + t.height]);
  for (const line of lines) for (const p of line) (xs.push(p.x), ys.push(p.y));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
