import type { Point, Rect } from './types';
import type { BoxSide } from './umlGeometry';

// A line is automatic until someone reshapes it. From then on it keeps its own break points, and only its ends
// follow the boxes. Everything here works on a line as its full list of points, both ends included.

/** Where on a box's border a line ends: `along` runs from 0 to 1, left to right or top to bottom. */
export interface Spot {
  side: BoxSide;
  along: number;
}

export interface Bends {
  /** The break points, without the ends. */
  points: Point[];
  /** The first or last break is level with its end, and stays so when the box moves. */
  followFrom: boolean;
  followTo: boolean;
  /** Only for lines that can end anywhere on a border. A foreign key always ends at its field. */
  from?: Spot;
  to?: Spot;
}

/** Lines that miss being straight by this much or less are drawn straight. */
const NEARLY = 8;
const SAME = 0.5;
const MARGIN = 0.05;

type Axis = 'x' | 'y';
const other = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x');
const isSame = (a: number, b: number) => Math.abs(a - b) < SAME;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** What an end can slide along: up and down on the left and right sides, across on the others. */
export const axisOf = (side: BoxSide): Axis => (side === 'left' || side === 'right' ? 'y' : 'x');

// ---------- ends ----------

export function spotPoint(box: Rect, { side, along }: Spot): Point {
  if (axisOf(side) === 'y') return { x: side === 'left' ? box.x : box.x + box.width, y: box.y + box.height * along };
  return { x: box.x + box.width * along, y: side === 'top' ? box.y : box.y + box.height };
}

/** The place on the border closest to a point, on the given side if there is one. */
export function spotAt(box: Rect, p: Point, side?: BoxSide): Spot {
  const along = {
    x: clamp((p.x - box.x) / box.width, MARGIN, 1 - MARGIN),
    y: clamp((p.y - box.y) / box.height, MARGIN, 1 - MARGIN),
  };
  const spots = (side ? [side] : (['left', 'right', 'top', 'bottom'] as const)).map((s): Spot => ({ side: s, along: along[axisOf(s)] }));
  const distance = (s: Spot) => {
    const at = spotPoint(box, s);
    return Math.hypot(at.x - p.x, at.y - p.y);
  };
  return spots.sort((a, b) => distance(a) - distance(b))[0];
}

// ---------- drawing ----------

/** The full line for some break points, given where the boxes put its ends now. */
export function bentLine(bends: Bends, start: Point, end: Point, fromAxis: Axis, toAxis: Axis): Point[] {
  const inner = bends.points.map((p) => ({ ...p }));
  const { followFrom, followTo } = bends;
  if (inner.length === 1 && followFrom && followTo && fromAxis === toAxis) {
    // One break cannot be level with two ends that moved apart, so it opens into two.
    const at = inner[0][other(fromAxis)];
    const level = (p: Point): Point => (fromAxis === 'y' ? { x: at, y: p.y } : { x: p.x, y: at });
    return isSame(start[fromAxis], end[fromAxis]) ? [start, level(start), end] : [start, level(start), level(end), end];
  }
  if (inner.length) {
    if (followFrom) inner[0][fromAxis] = start[fromAxis];
    if (followTo) inner[inner.length - 1][toAxis] = end[toAxis];
  }
  return [start, ...inner, end];
}

/** Removes a step of a few pixels next to an end. `keepEnd` is for ends shared with other lines. */
export function easeSteps(points: Point[], keepEnd = false): Point[] {
  const isStep = (a: Point, b: Point, c: Point, d: Point, axis: Axis) => {
    const along = other(axis);
    return (
      isSame(a[axis], b[axis]) && isSame(b[along], c[along]) && isSame(c[axis], d[axis]) &&
      Math.abs(b[axis] - c[axis]) <= NEARLY && Math.sign(b[along] - a[along]) === Math.sign(d[along] - c[along])
    );
  };
  const ease = (list: Point[]): Point[] => {
    if (list.length < 4) return list;
    const [a, b, c, d] = list;
    const axis = (['x', 'y'] as const).find((x) => isStep(a, b, c, d, x));
    if (!axis) return list;
    if (list.length > 4) return [{ ...a, [axis]: c[axis] }, ...list.slice(3)];
    const level = keepEnd ? d[axis] : (a[axis] + d[axis]) / 2;
    return [{ ...a, [axis]: level }, { ...d, [axis]: level }];
  };
  const eased = ease(points);
  return keepEnd ? eased : ease(eased.toReversed()).reverse();
}

/** The middle of the middle stretch, where a label goes. */
export function middleOf(points: Point[]): Point {
  const i = Math.floor((points.length - 2) / 2);
  return { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
}

/** Which way a line leaves its first point, in degrees. */
export const angleFrom = (a: Point, b: Point) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

// ---------- reshaping ----------

/** A reshaped line, and which of its points moved. */
export interface Reshaped {
  points: Point[];
  moved: number[];
}

/** The closest of some values within reach, or the value itself, on a whole pixel. */
function snapTo(value: number, targets: (number | undefined)[], reach: number): number {
  const near = targets.filter((t): t is number => t !== undefined && Math.abs(t - value) <= reach);
  return near.length ? near.sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0] : Math.round(value);
}

export function nearestStretch(points: Point[], p: Point): { index: number; at: Point } {
  let best = { index: 0, at: points[0], distance: Infinity };
  for (let index = 0; index < points.length - 1; index++) {
    const [a, b] = [points[index], points[index + 1]];
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = len2 ? clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2, 0, 1) : 0;
    const at = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    const distance = Math.hypot(p.x - at.x, p.y - at.y);
    if (distance < best.distance) best = { index, at, distance };
  }
  return best;
}

/** How a line may be reshaped. */
export interface Pull {
  /** Lining up happens within this distance. */
  reach: number;
  /** The ends can slide along their boxes. Otherwise they stay put and the line steps away from them. */
  canSlide: boolean;
  /** Put breaks exactly where they are dragged, at any angle. */
  isFree: boolean;
}

/** The coordinate a stretch keeps the same: y when it is level, x when upright, null when it slants. */
export const axisBetween = (p: Point, q: Point): Axis | null => (isSame(p.y, q.y) ? 'y' : isSame(p.x, q.x) ? 'x' : null);

/** The place on the way from an end where a line turns when it has to leave that end alone. */
function turnNear(end: Point, next: Point): Point {
  const length = Math.hypot(next.x - end.x, next.y - end.y);
  const share = length ? Math.min(42, length / 3) / length : 0;
  return { x: end.x + (next.x - end.x) * share, y: end.y + (next.y - end.y) * share };
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const addBreak = (points: Point[], index: number, at: Point) => points.toSpliced(index + 1, 0, at);

/** Moves one break on its own, lining up with its neighbours when it comes close. */
function moveAlone(points: Point[], index: number, to: Point, reach: number): Reshaped {
  const [before, after] = [points[index - 1], points[index + 1]];
  const at = { x: snapTo(to.x, [before.x, after.x], reach), y: snapTo(to.y, [before.y, after.y], reach) };
  return { points: points.with(index, at), moved: [index] };
}

/** Moves a break. A corner takes the stretches on both sides along, so they stay level and upright. */
export function moveBreak(points: Point[], index: number, to: Point, pull: Pull): Reshaped {
  const before = axisBetween(points[index - 1], points[index]);
  const after = axisBetween(points[index], points[index + 1]);
  if (pull.isFree || !before || !after) return moveAlone(points, index, to, pull.reach);
  if (before === after) return pullStep(points.toSpliced(index, 1), index - 1, to, pull);

  let line = points;
  let at = index;
  if (!pull.canSlide) {
    const last = points.length - 1;
    if (index === last - 1) {
      const turn = turnNear(points[last], points[index]);
      line = line.toSpliced(-1, 0, turn, turn);
    }
    if (index === 1) {
      const turn = turnNear(points[0], points[1]);
      line = line.toSpliced(1, 0, turn, turn);
      at = 3;
    }
  }
  const corner = { ...line[at] };
  corner[before] = snapTo(to[before], [line[at - 2]?.[before]], pull.reach);
  corner[after] = snapTo(to[after], [line[at + 2]?.[after]], pull.reach);
  const moved = line.slice();
  moved[at] = corner;
  moved[at - 1] = { ...line[at - 1], [before]: corner[before] };
  moved[at + 1] = { ...line[at + 1], [after]: corner[after] };
  return { points: moved, moved: range(at - 2, at + 2) };
}

/** Breaks a stretch in two where it is pulled, and moves the second half to the pointer: a step with square corners. */
export function pullStep(points: Point[], index: number, to: Point, pull: Pull): Reshaped {
  const [p, q] = [points[index], points[index + 1]];
  const axis = axisBetween(p, q);
  if (pull.isFree || !axis) return moveAlone(addBreak(points, index, to), index + 1, to, pull.reach);
  const last = points.length - 1;
  if (index + 1 === last && index > 0) {
    // The half that is not tied to an end is the one to move.
    const back = pullStep(points.toReversed(), 0, to, pull);
    return { points: back.points.toReversed(), moved: back.moved.map((i) => back.points.length - 1 - i) };
  }
  const along = other(axis);
  const next = points[index + 2];
  const turn = next ? q : turnNear(q, p);
  const isSquare = next !== undefined && axisBetween(q, next) === along;
  const level = snapTo(to[axis], [p[axis], isSquare ? next[axis] : undefined], pull.reach);
  const where = Math.round(clamp(to[along], Math.min(p[along], turn[along]), Math.max(p[along], turn[along])));
  const place = (x: number, y: number): Point => (axis === 'y' ? { x, y } : { x: y, y: x });
  const step = [place(where, p[axis]), place(where, level), place(turn[along], level)];
  // When the line turns at q anyway, q itself moves; otherwise the step comes back to it.
  if (!next) step.push(turn);
  const rest = isSquare ? points.slice(index + 2) : points.slice(index + 1);
  return { points: [...points.slice(0, index + 1), ...step, ...rest], moved: range(index, index + step.length + 1) };
}

/**
 * Moves a whole stretch sideways. A slanted one bends where it was grabbed instead. When the ends cannot slide,
 * a stretch that reaches one leaves a short piece behind to stay attached.
 */
export function moveStretch(points: Point[], index: number, grabbed: Point, to: Point, { reach, canSlide }: Pull): Reshaped {
  const [p, q] = [points[index], points[index + 1]];
  const axis = axisBetween(p, q);
  if (!axis) return moveAlone(addBreak(points, index, grabbed), index + 1, to, reach);

  let line = points;
  let at = index;
  if (!canSlide) {
    if (index === points.length - 2) line = line.toSpliced(-1, 0, turnNear(q, p), turnNear(q, p));
    if (index === 0) {
      line = line.toSpliced(1, 0, turnNear(p, q), turnNear(p, q));
      at = 2;
    }
  }
  const level = snapTo(p[axis] + to[axis] - grabbed[axis], [line[at - 1]?.[axis], line[at + 2]?.[axis]], reach);
  return { points: line.map((x, i) => (i === at || i === at + 1 ? { ...x, [axis]: level } : x)), moved: [at, at + 1] };
}

/** Takes a break out. Where it is part of a step between two corners, the step closes and the rest stays square. */
export function removeBreak(points: Point[], index: number): Point[] {
  const [a, b, c] = [points[index - 1], points[index], points[index + 1]];
  const [before, after] = [axisBetween(a, b), axisBetween(b, c)];
  const isInside = index > 1 && index < points.length - 2;
  if (!isInside || !before || !after || before === after) return points.toSpliced(index, 1);
  const closed = points.with(index, { ...b, [after]: a[after] }).with(index + 1, { ...c, [after]: a[after] });
  return tidy({ points: closed, moved: range(index - 1, index + 1) });
}

/** Slides the first point around its box. A break that was level with it comes along. */
export function moveStart(points: Point[], box: Rect, to: Point, reach: number): Reshaped {
  const spot = spotAt(box, to);
  const axis = axisOf(spot.side);
  const start = spotPoint(box, spot);
  const next = points[1];
  start[axis] = snapTo(start[axis], [next[axis]], reach);
  const stays = isSame(points[0][other(axis)], start[other(axis)]);
  const follows = points.length > 2 && stays && isSame(points[0][axis], next[axis]);
  return { points: [start, follows ? { ...next, [axis]: start[axis] } : next, ...points.slice(2)], moved: [0, 1] };
}

/** Drops breaks that a move left without a purpose: doubled, or in the middle of a straight stretch. */
export function tidy({ points, moved }: Reshaped): Point[] {
  const kept = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [kept[kept.length - 1], points[i], points[i + 1]];
    if (Math.hypot(b.x - a.x, b.y - a.y) < SAME) continue;
    const length = Math.hypot(c.x - a.x, c.y - a.y);
    const off = length ? Math.abs((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / length : Infinity;
    if (off < SAME && moved.some((m) => Math.abs(m - i) <= 1)) continue;
    kept.push(b);
  }
  return [...kept, points[points.length - 1]];
}

// ---------- storing ----------

/** What to keep of a line whose ends stay at a fixed height. Null when nothing is left to keep. */
export function bendsAtFields(points: Point[]): Bends | null {
  const inner = points.slice(1, -1);
  if (!inner.length) return null;
  return {
    points: inner,
    followFrom: isSame(inner[0].y, points[0].y),
    followTo: isSame(inner[inner.length - 1].y, points[points.length - 1].y),
  };
}

/** What to keep of a line between two boxes. `sides` are the sides its ends must stay on, if any. */
export function bendsOnBorders(points: Point[], a: Rect, b: Rect, sides: [BoxSide?, BoxSide?] = []): Bends {
  const line = points.map((p) => ({ ...p }));
  const last = line.length - 1;
  if (last === 1) {
    // A straight line stays straight by sliding only where both boxes reach.
    for (const [axis, size] of [['x', 'width'], ['y', 'height']] as const) {
      if (!isSame(line[0][axis], line[1][axis])) continue;
      const low = Math.max(a[axis] + a[size] * MARGIN, b[axis] + b[size] * MARGIN);
      const high = Math.min(a[axis] + a[size] * (1 - MARGIN), b[axis] + b[size] * (1 - MARGIN));
      if (low <= high) line[0][axis] = line[1][axis] = clamp(line[0][axis], low, high);
    }
  }
  const from = spotAt(a, line[0], sides[0]);
  const to = spotAt(b, line[last], sides[1]);
  const inner = line.slice(1, -1);
  return {
    points: inner, from, to,
    followFrom: inner.length > 0 && isSame(inner[0][axisOf(from.side)], line[0][axisOf(from.side)]),
    followTo: inner.length > 0 && isSame(inner[inner.length - 1][axisOf(to.side)], line[last][axisOf(to.side)]),
  };
}

export const flipBends = (b: Bends | null): Bends | null =>
  b && { points: b.points.toReversed(), followFrom: b.followTo, followTo: b.followFrom, from: b.to, to: b.from };

export const shiftBends = (b: Bends | null, by: Point): Bends | null =>
  b && { ...b, points: b.points.map((p) => ({ x: p.x + by.x, y: p.y + by.y })) };
