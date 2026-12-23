import type { Bends, Spot } from './bends';
import { normalizeType } from './dataTypes';
import { MIN_H, MIN_W } from './geometry';
import { CLASS_KINDS, LINK_KINDS } from './umlKinds';
import type { ClassBox, ClassKind, ClassLink, LinkEnd, LinkKind, Member, PackageBox, Visibility } from './umlTypes';
import type { Diagram, Field, Point, Relationship, Table } from './types';

export const serialize = (doc: Diagram) => JSON.stringify(doc, null, 2);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const color = (v: unknown) => (/^#[0-9a-f]{6}$/i.test(text(v)) ? text(v) : '#69e4da');
const number = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const spot = (v: unknown): Spot | undefined =>
  isObject(v) && ['left', 'right', 'top', 'bottom'].includes(v.side as string)
    ? { side: v.side as Spot['side'], along: Math.max(0, Math.min(1, number(v.along, 0.5))) }
    : undefined;

/** A damaged shape is dropped, which leaves the line to find its own way. */
function bends(v: unknown, onBorders: boolean): Bends | null {
  if (!isObject(v)) return null;
  const points = list(v.points).flatMap((p): Point[] =>
    isObject(p) && Number.isFinite(p.x) && Number.isFinite(p.y) ? [{ x: p.x as number, y: p.y as number }] : []);
  const shape = { points, followFrom: v.followFrom === true, followTo: v.followTo === true };
  if (!onBorders) return points.length ? shape : null;
  const [from, to] = [spot(v.from), spot(v.to)];
  return from && to ? { ...shape, from, to } : null;
}

/** Reads a saved diagram. Fills in anything optional; throws a readable error if it is not one of ours. */
export function parseDiagram(source: string): Diagram {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!isObject(raw) || !Array.isArray(raw.tables) || !Array.isArray(raw.relationships)) {
    throw new Error('This file is not a BluePrintDb diagram.');
  }
  // Version 1 had only tables, and types in any case; version 2 had no class diagrams; version 3 had
  // no packages, and abstract was a kind of class;
  // version 4 had no lines shaped by hand, and ignored the notation in class diagrams. The gaps are filled in below.
  if (![1, 2, 3, 4, 5].includes(raw.version as number)) throw new Error('This diagram was made by a newer version of BluePrintDb.');

  const field = (f: unknown): Field => {
    if (!isObject(f) || typeof f.id !== 'string') throw new Error('This diagram has a damaged field.');
    return {
      id: f.id,
      name: text(f.name, 'field'),
      type: normalizeType(text(f.type)),
      enumId: typeof f.enumId === 'string' ? f.enumId : null,
      pk: f.pk === true,
      nullable: f.pk !== true && f.nullable === true,
      unique: f.unique === true,
      indexed: f.indexed === true,
      defaultValue: text(f.defaultValue),
      comment: text(f.comment),
    };
  };
  const tables = raw.tables.map((t): Table => {
    if (!isObject(t) || typeof t.id !== 'string' || !Array.isArray(t.fields)) {
      throw new Error('This diagram has a damaged table.');
    }
    return {
      id: t.id,
      kind: t.kind === 'view' || t.kind === 'enum' ? t.kind : 'table',
      name: text(t.name, 'table_name'),
      color: color(t.color),
      x: number(t.x, 0),
      y: number(t.y, 0),
      width: Math.max(MIN_W, number(t.width, 220)),
      height: Math.max(MIN_H, number(t.height, 200)),
      fields: t.fields.map(field),
      query: text(t.query),
    };
  });
  const enumNames = new Map(tables.filter((t) => t.kind === 'enum').map((t) => [t.id, normalizeType(t.name)]));
  for (const f of tables.flatMap((t) => t.fields)) {
    const name = f.enumId ? enumNames.get(f.enumId) : undefined;
    if (name) f.type = name;
    else f.enumId = null;
  }

  const has = (tableId: unknown, fieldId: unknown) =>
    tables.some((t) => t.id === tableId && t.fields.some((f) => f.id === fieldId));
  const relationships = raw.relationships
    .filter((r): r is Record<string, unknown> =>
      isObject(r) && typeof r.id === 'string' &&
      has(r.parentTableId, r.parentFieldId) && has(r.childTableId, r.childFieldId))
    .map((r) => ({
      id: r.id,
      name: text(r.name),
      parentTableId: r.parentTableId,
      parentFieldId: r.parentFieldId,
      childTableId: r.childTableId,
      childFieldId: r.childFieldId,
      childRequired: r.childRequired === true,
      bends: bends(r.bends, false),
    }) as Relationship);

  const visibility = (v: unknown): Visibility => (['+', '-', '#', '~'].includes(v as string) ? (v as Visibility) : '+');
  const member = (m: unknown): Member => {
    if (!isObject(m) || typeof m.id !== 'string') throw new Error('This diagram has a damaged class member.');
    return {
      id: m.id,
      visibility: visibility(m.visibility),
      name: text(m.name, 'name'),
      params: text(m.params),
      type: text(m.type),
      defaultValue: text(m.defaultValue),
      isStatic: m.isStatic === true,
      isAbstract: m.isAbstract === true,
      isSealed: m.isSealed === true,
      definition: text(m.definition),
    };
  };
  const classes = list(raw.classes).map((c): ClassBox => {
    if (!isObject(c) || typeof c.id !== 'string') throw new Error('This diagram has a damaged class.');
    return {
      id: c.id,
      kind: text(c.kind) in CLASS_KINDS ? (c.kind as ClassKind) : 'class',
      name: text(c.name, 'ClassName'),
      visibility: visibility(c.visibility),
      isAbstract: c.isAbstract === true || c.kind === 'abstract',
      isSealed: c.isSealed === true,
      isStatic: c.isStatic === true,
      definition: text(c.definition),
      color: color(c.color),
      x: number(c.x, 0),
      y: number(c.y, 0),
      width: Math.max(MIN_W, number(c.width, 220)),
      height: Math.max(MIN_H, number(c.height, 176)),
      attributes: list(c.attributes).map(member),
      operations: list(c.operations).map(member),
    };
  });
  const packages = list(raw.packages).flatMap((p): PackageBox[] =>
    isObject(p) && typeof p.id === 'string'
      ? [{
          id: p.id, name: text(p.name, 'Package'), color: color(p.color), x: number(p.x, 0), y: number(p.y, 0),
          width: Math.max(MIN_W, number(p.width, 460)), height: Math.max(MIN_H, number(p.height, 300)),
        }]
      : [],
  );
  const linkEnd = (e: unknown): LinkEnd | null =>
    isObject(e) && classes.some((c) => c.id === e.classId)
      ? { classId: text(e.classId), role: text(e.role), multiplicity: text(e.multiplicity), navigable: e.navigable === true }
      : null;
  const links = list(raw.links).flatMap((l): ClassLink[] => {
    if (!isObject(l) || typeof l.id !== 'string' || !(text(l.kind) in LINK_KINDS)) return [];
    const [from, to] = [linkEnd(l.from), linkEnd(l.to)];
    return from && to ? [{ id: l.id, kind: l.kind as LinkKind, name: text(l.name), from, to, bends: bends(l.bends, true) }] : [];
  });

  return {
    id: text(raw.id) || crypto.randomUUID(),
    version: 5,
    type: raw.type === 'class' ? 'class' : 'db',
    name: text(raw.name, 'Untitled diagram'),
    notation: raw.notation === 'numeric' || (raw.type === 'class' && (raw.version as number) < 5) ? 'numeric' : 'crowsfoot',
    showEnumLinks: raw.showEnumLinks !== false,
    tables,
    relationships,
    classes,
    packages,
    links,
  };
}
