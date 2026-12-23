import { axisOf, bentLine, easeSteps, spotPoint } from './bends';
import { MIN_W, MORE_H, TITLE_SIZE, enumRoute, type EnumLink } from './geometry';
import { textWidth } from './text';
import type { Point, Rect } from './types';
import { CLASS_KINDS } from './umlKinds';
import type { ClassBox, ClassLink, Member, Section } from './umlTypes';

export const MEMBER_H = 24;
export const MEMBER_SIZE = 13;
export const MEMBER_X = 12;
export const STEREOTYPE_SIZE = 11;
export const MODIFIER_H = 13;
const SECTION_PAD = 5;

// ---------- text ----------

/** A member the way UML writes it: "- name: Type = value" or "+ name(params): Type". */
export function signature(m: Member, section: Section, isLiteral = false): string {
  return isLiteral ? m.name : `${m.visibility} ${signatureBody(m, section)}`;
}

export function signatureBody(m: Member, section: Section): string {
  const type = m.type ? `: ${m.type}` : '';
  if (section === 'operations') return `${m.name}(${m.params})${type}`;
  return `${m.name}${type}${m.defaultValue ? ` = ${m.defaultValue}` : ''}`;
}

/** What the canvas shows: the signature, marked when sealed. Static and abstract show in how it is drawn. */
export const memberLabel = (m: Member, section: Section, isLiteral = false) =>
  `${signature(m, section, isLiteral)}${m.isSealed && section === 'operations' ? ' {sealed}' : ''}`;

/** Reads what `signature` writes, loosely: everything but the name may be left out. Null when there is no name. */
export function parseSignature(text: string, section: Section): Partial<Member> | null {
  const [, mark, rest] = /^\s*([+\-#~])?\s*(.*?)\s*$/s.exec(text)!;
  const visibility = mark ? { visibility: mark as Member['visibility'] } : {};
  if (section === 'attributes') {
    const found = /^([^:=]+)(?::([^=]*))?(?:=(.*))?$/.exec(rest);
    if (!found?.[1].trim()) return null;
    return { ...visibility, name: found[1].trim(), type: (found[2] ?? '').trim(), defaultValue: (found[3] ?? '').trim() };
  }
  // The return type follows the last bracket, since parameters have colons of their own.
  const close = rest.lastIndexOf(')');
  const colon = rest.indexOf(':', close + 1);
  const unclosed = rest.includes('(') && close < 0;
  const head = unclosed || colon < 0 ? rest : rest.slice(0, colon);
  const type = head === rest ? '' : rest.slice(colon + 1).trim();
  const open = head.indexOf('(');
  const name = (open < 0 ? head : head.slice(0, open)).trim();
  if (!name) return null;
  const params = open < 0 ? '' : head.slice(open + 1).replace(/\)\s*$/, '').trim();
  return { ...visibility, name, params, type };
}

// ---------- boxes ----------

/** Shown under the name, one per line. Other kinds keep these settings, in case they become a class again, but do not use them. */
export const modifiersOf = (c: ClassBox): string[] =>
  c.kind !== 'class' ? []
    : [c.isAbstract && 'abstract', c.isSealed && 'sealed', c.isStatic && 'static'].filter(Boolean).map((m) => `«${m}»`);

/** Public is the usual case, so only the other visibilities are written. */
export const classTitle = (c: ClassBox) => (c.visibility === '+' ? c.name : `${c.visibility} ${c.name}`);

/** Baseline of the name, from the top of the box. */
export const titleY = (c: ClassBox) => (CLASS_KINDS[c.kind].stereotype ? 35 : 23);
export const classHeader = (c: ClassBox) => titleY(c) + 13 + modifiersOf(c).length * MODIFIER_H;

/** An enumeration is a list of values and a delegate a single signature, unless they hold more than that. */
export function sectionsOf(c: ClassBox): Section[] {
  if (c.kind === 'enumeration' && !c.operations.length) return ['attributes'];
  if (c.kind === 'delegate' && !c.attributes.length) return ['operations'];
  return ['attributes', 'operations'];
}

export function fittedClassSize(c: ClassBox) {
  const sections = sectionsOf(c);
  const { stereotype } = CLASS_KINDS[c.kind];
  const texts = sections.flatMap((s) =>
    c[s].map((m) => textWidth(memberLabel(m, s, c.kind === 'enumeration' && s === 'attributes'), MEMBER_SIZE)),
  );
  const width = Math.max(
    MIN_W,
    textWidth(classTitle(c), TITLE_SIZE, 700) + 40,
    ...modifiersOf(c).map((m) => textWidth(m, STEREOTYPE_SIZE) + 32),
    textWidth(`«${stereotype}»`, STEREOTYPE_SIZE) + 32,
    ...texts.map((w) => w + MEMBER_X * 2),
  );
  const rows = sections.reduce((sum, s) => sum + SECTION_PAD * 2 + c[s].length * MEMBER_H, 0);
  return { width: Math.ceil(width), height: classHeader(c) + rows };
}

export interface ClassRow {
  member: Member;
  section: Section;
  /** From the top of the box. */
  top: number;
}

/** Which members show at the current size, and where the line between compartments goes. */
export function classLayout(c: ClassBox) {
  const limit = fittedClassSize(c).height <= c.height + 0.5 ? Infinity : c.height - MORE_H;
  const rows: ClassRow[] = [];
  let divider: number | null = null;
  let hidden = 0;
  let y = classHeader(c);
  const sections = sectionsOf(c);
  for (const section of sections) {
    if (section !== sections[0] && !hidden && y < limit) divider = y;
    y += SECTION_PAD;
    for (const member of c[section]) {
      if (hidden || y + MEMBER_H > limit) hidden++;
      else {
        rows.push({ member, section, top: y });
        y += MEMBER_H;
      }
    }
    y += SECTION_PAD;
  }
  return { rows, divider, hidden };
}

// ---------- lines ----------

export type BoxSide = 'left' | 'right' | 'top' | 'bottom';

export const AWAY: Record<BoxSide, Point> = {
  left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 },
};

export interface ClassRoute {
  link: ClassLink;
  points: Point[];
  fromSide: BoxSide;
  toSide: BoxSide;
}

const center = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

export function sideMiddle(r: Rect, side: BoxSide, out = 0): Point {
  const c = center(r);
  if (side === 'left') return { x: r.x - out, y: c.y };
  if (side === 'right') return { x: r.x + r.width + out, y: c.y };
  return side === 'top' ? { x: c.x, y: r.y - out } : { x: c.x, y: r.y + r.height + out };
}

/** Faces the sides across the wider gap. Inheritance prefers up and down, the way hierarchies are drawn. */
function facingSides(a: Rect, b: Rect, isTree: boolean): [BoxSide, BoxSide] {
  const gapX = Math.max(b.x - a.x - a.width, a.x - b.x - b.width);
  const gapY = Math.max(b.y - a.y - a.height, a.y - b.y - b.height);
  if (gapY >= gapX || (isTree && gapY >= 40)) return center(a).y <= center(b).y ? ['bottom', 'top'] : ['top', 'bottom'];
  return center(a).x <= center(b).x ? ['right', 'left'] : ['left', 'right'];
}

/**
 * Routes every line at right angles. Lines sharing a side of a class are spread along it, ordered by where
 * they lead; children of one parent join in a single arrow.
 */
export function layoutClassLinks(classes: ClassBox[], links: ClassLink[]): ClassRoute[] {
  const byId = new Map(classes.map((c) => [c.id, c]));
  const drafts = links.flatMap((link) => {
    const a = byId.get(link.from.classId);
    const b = byId.get(link.to.classId);
    if (!a || !b) return [];
    const isTree = link.kind === 'generalization' || link.kind === 'realization';
    const [fromSide, toSide]: [BoxSide, BoxSide] =
      link.bends ? [link.bends.from!.side, link.bends.to!.side] : a === b ? ['right', 'right'] : facingSides(a, b, isTree);
    return [{ link, a, b, isTree, fromSide, toSide }];
  });

  const pairs = new Map<string, string[]>();
  const spots = new Map<string, Map<string, number[]>>();
  const arrive = (box: Rect & { id: string }, side: BoxSide, group: string, other: Rect) => {
    const key = `${box.id}|${side}`;
    const groups = spots.get(key) ?? new Map<string, number[]>();
    const at = side === 'left' || side === 'right' ? center(other).y : center(other).x;
    spots.set(key, groups.set(group, [...(groups.get(group) ?? []), at]));
  };
  const toGroup = (d: (typeof drafts)[number]) => (d.isTree ? `tree:${d.link.kind}` : `${d.link.id}:to`);
  for (const d of drafts) {
    const pair = [d.a.id, d.b.id].sort().join('|');
    pairs.set(pair, [...(pairs.get(pair) ?? []), d.link.id]);
    if (d.a === d.b) continue;
    arrive(d.a, d.fromSide, `${d.link.id}:from`, d.b);
    arrive(d.b, d.toSide, toGroup(d), d.a);
  }
  const place = (box: Rect & { id: string }, side: BoxSide, group: string) => {
    const groups = [...spots.get(`${box.id}|${side}`)!];
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const order = groups.sort((p, q) => mean(p[1]) - mean(q[1])).map(([name]) => name);
    const along = (order.indexOf(group) + 1) / (order.length + 1);
    const upright = side === 'left' || side === 'right';
    return { at: upright ? box.y + box.height * along : box.x + box.width * along, alone: groups.length === 1 && groups[0][1].length === 1 };
  };

  return drafts.map((d): ClassRoute => {
    const { link, a, b, fromSide, toSide } = d;
    if (link.bends) {
      const { from, to } = link.bends;
      const points = bentLine(link.bends, spotPoint(a, from!), spotPoint(b, to!), axisOf(fromSide), axisOf(toSide));
      return { link, fromSide, toSide, points: easeSteps(points) };
    }
    const siblings = pairs.get([a.id, b.id].sort().join('|'))!;
    const lane = siblings.indexOf(link.id);
    if (a === b) {
      const out = a.x + a.width + 44 + lane * 16;
      const [y1, y2] = [a.y + a.height * 0.3, a.y + a.height * 0.7];
      const right = a.x + a.width;
      return { link, fromSide, toSide, points: [{ x: right, y: y1 }, { x: out, y: y1 }, { x: out, y: y2 }, { x: right, y: y2 }] };
    }
    const upright = fromSide === 'top' || fromSide === 'bottom';
    const start = place(a, fromSide, `${link.id}:from`);
    const end = place(b, toSide, toGroup(d));
    let [s, e] = [start.at, end.at];
    // A lone line runs straight when the two sides overlap enough.
    const low = upright ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const high = upright ? Math.min(a.x + a.width, b.x + b.width) : Math.min(a.y + a.height, b.y + b.height);
    if (start.alone && end.alone && high - low >= 24) s = e = (low + high) / 2;

    const edge = (box: Rect, side: BoxSide) => {
      const p = sideMiddle(box, side);
      return upright ? p.y : p.x;
    };
    const [from, to] = [edge(a, fromSide), edge(b, toSide)];
    const gap = to - from;
    const spread = siblings.length > 1 ? (lane - (siblings.length - 1) / 2) * Math.min(12, Math.abs(gap) / (siblings.length + 1)) : 0;
    const bend = d.isTree ? to - Math.sign(gap) * Math.min(34, Math.abs(gap) / 2) : (from + to) / 2 + spread;
    const point = (along: number, across: number): Point => (upright ? { x: across, y: along } : { x: along, y: across });
    const points =
      Math.abs(s - e) < 0.5 ? [point(from, s), point(to, e)] : [point(from, s), point(bend, s), point(bend, e), point(to, e)];
    return { link, points: easeSteps(points, d.isTree), fromSide, toSide };
  });
}

/** Lines from attributes to the enumerations their types name, also inside others, as in "List<Status>". */
export function layoutAttributeEnums(classes: ClassBox[]): EnumLink[] {
  const enums = new Map(classes.filter((c) => c.kind === 'enumeration').map((c) => [c.name, c]));
  if (!enums.size) return [];
  return classes.filter((c) => c.kind !== 'enumeration').flatMap((c) => {
    const { rows } = classLayout(c);
    return c.attributes.flatMap((m) =>
      [...new Set(m.type.match(/[\p{L}_][\p{L}\p{N}_]*/gu))].flatMap((name) => {
        const target = enums.get(name);
        if (!target) return [];
        const row = rows.find((r) => r.member.id === m.id);
        const y = c.y + (row ? row.top + MEMBER_H / 2 : c.height - MORE_H / 2);
        const route = enumRoute(c, y, target, target.y + classHeader(target) / 2, classes);
        return [{ tableId: c.id, fieldId: m.id, enumId: target.id, route }];
      }),
    );
  });
}
