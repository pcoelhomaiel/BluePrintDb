import { isSolePk, isUnique, type Cardinality } from './cardinality';
import { HEADER_H, MIN_H, MIN_W, ROW_H, fittedSize, intersects } from './geometry';
import { bendsAtFields, bendsOnBorders, flipBends, shiftBends, type Bends } from './bends';
import type { Edges } from './hit';
import { normalizeType } from './dataTypes';
import { KINDS } from './kinds';
import { uniqueName } from './names';
import { fitPackages, withContents } from './packages';
import { fittedClassSize, type BoxSide } from './umlGeometry';
import type { Box, Diagram, DiagramType, Field, Kind, Point, Rect, Relationship, Table } from './types';

// Every operation takes a diagram and returns a new one, or the same object when nothing changed.

export const COLORS = [
  { name: 'Turquoise', value: '#69e4da' },
  { name: 'Yellow', value: '#ffd76e' },
  { name: 'Coral', value: '#ffa792' },
  { name: 'Lilac', value: '#c4b3ff' },
  { name: 'Sky', value: '#93ccff' },
  { name: 'Lime', value: '#bce576' },
  { name: 'Grey', value: '#d3d8de' },
];

const uid = () => crypto.randomUUID();

export const emptyDiagram = (type: DiagramType = 'db'): Diagram => ({
  id: uid(),
  version: 5,
  type,
  name: 'Untitled diagram',
  notation: type === 'class' ? 'numeric' : 'crowsfoot',
  showEnumLinks: true,
  tables: [],
  relationships: [],
  classes: [],
  packages: [],
  links: [],
});

export { uniqueName };

export function singular(name: string): string {
  if (/ies$/i.test(name)) return name.slice(0, -3) + 'y';
  if (/(ss|x|ch|sh|(?<![oa])us)es$/i.test(name)) return name.slice(0, -2);
  if (/s$/i.test(name) && !/(ss|us)$/i.test(name)) return name.slice(0, -1);
  return name;
}

export const makeField = (over: Partial<Field> = {}): Field => ({
  id: uid(),
  name: 'field',
  type: 'STRING(50)',
  enumId: null,
  pk: false,
  nullable: true,
  unique: false,
  indexed: false,
  defaultValue: '',
  comment: '',
  ...over,
});

const mapTable = (doc: Diagram, id: string, fn: (t: Table) => Table): Diagram => ({
  ...doc,
  tables: doc.tables.map((t) => (t.id === id ? fn(t) : t)),
});

// ---------- tables ----------

/** New tables start with spare room so the first few fields show without a resize. */
export const newSize = (kind: Kind) => ({ width: KINDS[kind].width, height: HEADER_H + ROW_H * 5 });

/** Nearest place to `near` (a centre point) where a new box covers nothing already there. */
export function freeSpot(boxes: Rect[], size: { width: number; height: number }, near: Point): Point {
  const origin = { x: Math.round(near.x - size.width / 2), y: Math.round(near.y - size.height / 2) };
  const margin = 80; // room for a line and its symbols on both sides
  const isFree = (p: Point) => {
    const box: Rect = {
      x: p.x - margin, y: p.y - margin, width: size.width + margin * 2, height: size.height + margin * 2,
    };
    return !boxes.some((b) => intersects(b, box));
  };
  for (let ring = 0; ring < 60; ring++) {
    const steps = Math.max(1, ring * 8);
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const p = {
        x: Math.round(origin.x + Math.cos(angle) * ring * 40),
        y: Math.round(origin.y + Math.sin(angle) * ring * 40),
      };
      if (isFree(p)) return p;
    }
  }
  return origin;
}

export function addTable(
  doc: Diagram, at: Point, kind: Kind = 'table', name = KINDS[kind].baseName,
): { doc: Diagram; id: string } {
  const first = kind === 'table' ? { name: 'id', type: 'INTEGER', pk: true, nullable: false } : blankRow(kind);
  const table: Table = {
    id: uid(),
    kind,
    name: uniqueName(name, doc.tables.map((t) => t.name)),
    color: KINDS[kind].color,
    ...at,
    ...newSize(kind),
    fields: [makeField(first)],
    query: '',
  };
  return { doc: { ...doc, tables: [...doc.tables, table] }, id: table.id };
}

const blankRow = (kind: Kind): Partial<Field> => ({ name: KINDS[kind].rowName, ...(kind === 'enum' && { type: '' }) });

/** Renaming an enum also renames the type of every field that uses it. */
export function updateTable(doc: Diagram, id: string, patch: Partial<Pick<Table, 'name' | 'color' | 'query'>>): Diagram {
  const next = mapTable(doc, id, (t) => ({ ...t, ...patch }));
  if (patch.name === undefined) return next;
  return mapFields(next, (f) => (f.enumId === id ? { ...f, type: normalizeType(patch.name!) } : f));
}

/** Changes fields across the diagram, leaving untouched tables as the same objects. */
const mapFields = (doc: Diagram, fn: (f: Field) => Field): Diagram => ({
  ...doc,
  tables: doc.tables.map((t) => {
    const fields = t.fields.map(fn);
    return fields.some((f, i) => f !== t.fields[i]) ? { ...t, fields } : t;
  }),
});

// ---------- any box: tables, classes and packages ----------

export const boxesOf = (doc: Diagram): Box[] => (doc.type === 'class' ? [...doc.packages, ...doc.classes] : doc.tables);

/** What a selection rectangle picks up. A package has to be covered whole, so its classes can be picked alone. */
export function boxesWithin(doc: Diagram, area: Rect): string[] {
  const covers = (b: Rect) =>
    b.x >= area.x && b.y >= area.y && b.x + b.width <= area.x + area.width && b.y + b.height <= area.y + area.height;
  return [...doc.packages.filter(covers), ...[...doc.tables, ...doc.classes].filter((b) => intersects(b, area))].map((b) => b.id);
}

/** Moved boxes also come to the front. */
export function moveBoxes(doc: Diagram, positions: Map<string, Point>): Diagram {
  const place = <T extends Box>(boxes: T[]): T[] => [
    ...boxes.filter((b) => !positions.has(b.id)),
    ...boxes.filter((b) => positions.has(b.id)).map((b) => ({ ...b, ...positions.get(b.id)! })),
  ];
  // A line shaped by hand goes along when both of its boxes do.
  const before = new Map(boxesOf(doc).map((b) => [b.id, b]));
  const carry = <T extends { bends: Bends | null }>(line: T, fromId: string, toId: string): T => {
    const [to, from] = [positions.get(fromId), before.get(fromId)];
    if (!line.bends || !to || !from || !positions.has(toId)) return line;
    return { ...line, bends: shiftBends(line.bends, { x: to.x - from.x, y: to.y - from.y }) };
  };
  return {
    ...doc,
    tables: place(doc.tables), classes: place(doc.classes), packages: place(doc.packages),
    relationships: doc.relationships.map((r) => carry(r, r.parentTableId, r.childTableId)),
    links: doc.links.map((l) => carry(l, l.from.classId, l.to.classId)),
  };
}

/** Drag the given edges by a delta from `start`, keeping the opposite edges where they are. */
export function resizeBox(doc: Diagram, start: Box, edges: Edges, delta: Point): Diagram {
  let { x, y, width, height } = start;
  if (edges.right) width = Math.max(MIN_W, start.width + delta.x);
  if (edges.bottom) height = Math.max(MIN_H, start.height + delta.y);
  if (edges.left) {
    width = Math.max(MIN_W, start.width - delta.x);
    x = start.x + start.width - width;
  }
  if (edges.top) {
    height = Math.max(MIN_H, start.height - delta.y);
    y = start.y + start.height - height;
  }
  const size = <T extends Box>(boxes: T[]) => boxes.map((b) => (b.id === start.id ? { ...b, x, y, width, height } : b));
  return { ...doc, tables: size(doc.tables), classes: size(doc.classes), packages: size(doc.packages) };
}

export function fitBoxes(doc: Diagram, ids?: Iterable<string>): Diagram {
  const only = ids && new Set(ids);
  let changed = false;
  const fit = <T extends Box>(boxes: T[], sizeOf: (b: T) => { width: number; height: number }) =>
    boxes.map((b) => {
      if (only && !only.has(b.id)) return b;
      const size = sizeOf(b);
      if (size.width === b.width && size.height === b.height) return b;
      changed = true;
      return { ...b, ...size };
    });
  const classes = fit(doc.classes, fittedClassSize);
  const packages = fitPackages(doc, classes, only);
  changed ||= packages.some((p, i) => p !== doc.packages[i]);
  const next = { ...doc, tables: fit(doc.tables, fittedSize), classes, packages };
  return changed ? next : doc;
}

/** Also removes the lines that touched them. Deleting a package leaves what is in it. */
export function deleteBoxes(doc: Diagram, ids: Iterable<string>): Diagram {
  const gone = new Set(ids);
  // Fields that used a deleted enum keep its name as a plain type.
  const rest = mapFields(doc, (f) => (f.enumId && gone.has(f.enumId) ? { ...f, enumId: null } : f));
  return {
    ...rest,
    tables: rest.tables.filter((t) => !gone.has(t.id)),
    relationships: doc.relationships.filter((r) => !gone.has(r.parentTableId) && !gone.has(r.childTableId)),
    classes: doc.classes.filter((c) => !gone.has(c.id)),
    packages: doc.packages.filter((p) => !gone.has(p.id)),
    links: doc.links.filter((l) => !gone.has(l.from.classId) && !gone.has(l.to.classId)),
  };
}

/** Copies boxes, along with what is in the packages among them and the lines that run between them. */
export function duplicateBoxes(doc: Diagram, ids: Iterable<string>): { doc: Diagram; ids: string[] } {
  const asked = [...ids];
  const wanted = withContents(doc, asked);
  // A copied package goes beside the original, since anything it overlapped would count as its own.
  const originals = boxesOf(doc).filter((b) => wanted.has(b.id));
  const offset = doc.packages.some((p) => wanted.has(p.id))
    ? { x: Math.max(...originals.map((b) => b.x + b.width)) - Math.min(...originals.map((b) => b.x)) + 60, y: 0 }
    : { x: 40, y: 40 };
  const idMap = new Map<string, string>();
  const renew = <T extends { id: string }>(item: T): T => {
    const id = uid();
    idMap.set(item.id, id);
    return { ...item, id };
  };
  const copy = <T extends Box & { name: string }>(boxes: T[], suffix: string, separator: string): T[] => {
    const names = boxes.map((b) => b.name);
    return boxes.filter((b) => wanted.has(b.id)).map((b) => {
      const name = uniqueName(`${b.name}${suffix}`, names, separator);
      names.push(name);
      return { ...renew(b), name, x: b.x + offset.x, y: b.y + offset.y };
    });
  };
  const tables = copy(doc.tables, '_copy', '_').map((t) => ({ ...t, fields: t.fields.map(renew) }));
  const classes = copy(doc.classes, 'Copy', '').map((c) => ({
    ...c, attributes: c.attributes.map(renew), operations: c.operations.map(renew),
  }));
  const packages = copy(doc.packages, ' copy', ' ');
  const relationships = doc.relationships
    .filter((r) => wanted.has(r.parentTableId) && wanted.has(r.childTableId))
    .map((r) => ({
      ...r,
      id: uid(),
      parentTableId: idMap.get(r.parentTableId)!,
      parentFieldId: idMap.get(r.parentFieldId)!,
      childTableId: idMap.get(r.childTableId)!,
      childFieldId: idMap.get(r.childFieldId)!,
      bends: shiftBends(r.bends, offset),
    }));
  const links = doc.links
    .filter((l) => wanted.has(l.from.classId) && wanted.has(l.to.classId))
    .map((l) => ({
      ...l,
      id: uid(),
      from: { ...l.from, classId: idMap.get(l.from.classId)! },
      to: { ...l.to, classId: idMap.get(l.to.classId)! },
      bends: shiftBends(l.bends, offset),
    }));
  return {
    doc: {
      ...doc,
      tables: [...doc.tables, ...tables],
      relationships: [...doc.relationships, ...relationships],
      classes: [...doc.classes, ...classes],
      packages: [...doc.packages, ...packages],
      links: [...doc.links, ...links],
    },
    ids: asked.map((id) => idMap.get(id)!),
  };
}

/** Removes a line, whichever kind of diagram it is in. */
export const deleteLine = (doc: Diagram, id: string): Diagram => ({
  ...doc,
  relationships: doc.relationships.filter((r) => r.id !== id),
  links: doc.links.filter((l) => l.id !== id),
});

/** Shapes a line by hand. `sides` are the sides of the boxes its ends must stay on, in a class diagram. */
export function shapeLine(doc: Diagram, id: string, points: Point[], sides?: [BoxSide?, BoxSide?]): Diagram {
  const classOf = (classId: string) => doc.classes.find((c) => c.id === classId)!;
  return {
    ...doc,
    relationships: doc.relationships.map((r) => (r.id === id ? { ...r, bends: bendsAtFields(points) } : r)),
    links: doc.links.map((l) =>
      l.id === id ? { ...l, bends: bendsOnBorders(points, classOf(l.from.classId), classOf(l.to.classId), sides) } : l),
  };
}

/** Lets a line find its own way again. */
export const releaseLine = (doc: Diagram, id: string): Diagram => ({
  ...doc,
  relationships: doc.relationships.map((r) => (r.id === id ? { ...r, bends: null } : r)),
  links: doc.links.map((l) => (l.id === id ? { ...l, bends: null } : l)),
});

// ---------- fields ----------

export function addField(doc: Diagram, tableId: string, afterId?: string): { doc: Diagram; id: string } {
  const table = doc.tables.find((t) => t.id === tableId)!;
  const blank = blankRow(table.kind);
  const field = makeField({ ...blank, name: uniqueName(blank.name!, table.fields.map((f) => f.name)) });
  const index = afterId ? table.fields.findIndex((f) => f.id === afterId) + 1 : table.fields.length;
  return {
    doc: mapTable(doc, tableId, (t) => ({ ...t, fields: t.fields.toSpliced(index, 0, field) })),
    id: field.id,
  };
}

/** A primary key can never be NULL, so turning one on also makes the field NOT NULL. */
export function updateField(doc: Diagram, tableId: string, fieldId: string, patch: Partial<Omit<Field, 'id'>>) {
  return mapTable(doc, tableId, (t) => ({
    ...t,
    fields: t.fields.map((f) => {
      if (f.id !== fieldId) return f;
      const next = { ...f, ...patch };
      return next.pk ? { ...next, nullable: false } : next;
    }),
  }));
}

/** `enumId` links the type to an enum; without it the type is plain text. */
export const setFieldType = (doc: Diagram, tableId: string, fieldId: string, type: string, enumId: string | null = null) =>
  updateField(doc, tableId, fieldId, { type: normalizeType(type), enumId });

/** Puts a field at a new position in its table; the others close up around it. */
export function moveField(doc: Diagram, tableId: string, fieldId: string, to: number): Diagram {
  const table = doc.tables.find((t) => t.id === tableId)!;
  const from = table.fields.findIndex((f) => f.id === fieldId);
  const index = Math.max(0, Math.min(table.fields.length - 1, to));
  if (from < 0 || from === index) return doc;
  const fields = table.fields.toSpliced(from, 1).toSpliced(index, 0, table.fields[from]);
  return mapTable(doc, tableId, (t) => ({ ...t, fields }));
}

/** Replaces one enum value with several, skipping blanks and values the enum already has. */
export function pasteValues(doc: Diagram, tableId: string, fieldId: string, values: string[]): Diagram {
  return mapTable(doc, tableId, (t) => {
    const index = t.fields.findIndex((f) => f.id === fieldId);
    const others = t.fields.filter((f) => f.id !== fieldId).map((f) => f.name);
    const names = [...new Set(values.map((v) => v.trim()).filter((v) => v && !others.includes(v)))];
    if (index < 0 || !names.length) return t;
    const rows = names.map((name, i) => (i ? makeField({ ...blankRow('enum'), name }) : { ...t.fields[index], name }));
    return { ...t, fields: t.fields.toSpliced(index, 1, ...rows) };
  });
}

/** Adds an enum beside a table and uses it as the type of one of its fields. */
export function createEnumFor(doc: Diagram, tableId: string, fieldId: string, name: string): { doc: Diagram; id: string } {
  const table = doc.tables.find((t) => t.id === tableId)!;
  const size = newSize('enum');
  const near = { x: table.x + table.width + 90 + size.width / 2, y: table.y + size.height / 2 };
  const added = addTable(doc, freeSpot(doc.tables, size, near), 'enum', name);
  const enumName = added.doc.tables.at(-1)!.name;
  return { doc: setFieldType(added.doc, tableId, fieldId, enumName, added.id), id: added.id };
}

export function deleteField(doc: Diagram, tableId: string, fieldId: string): Diagram {
  const next = mapTable(doc, tableId, (t) => ({ ...t, fields: t.fields.filter((f) => f.id !== fieldId) }));
  return {
    ...next,
    relationships: doc.relationships.filter((r) => r.parentFieldId !== fieldId && r.childFieldId !== fieldId),
  };
}

export const foreignKeyIds = (doc: Pick<Diagram, 'relationships'>) =>
  new Set(doc.relationships.map((r) => r.childFieldId));

// ---------- relationships ----------

const makeRelationship = (parent: Table, parentField: Field, child: Table, childField: Field): Relationship => ({
  id: uid(),
  name: '',
  parentTableId: parent.id,
  parentFieldId: parentField.id,
  childTableId: child.id,
  childFieldId: childField.id,
  childRequired: false,
  bends: null,
});

function foreignKeyFor(parent: Table, parentField: Field, child: Table, over: Partial<Field> = {}): Field {
  const base = parentField.name.toLowerCase() === 'id' ? `${singular(parent.name)}_${parentField.name}` : parentField.name;
  return makeField({
    name: uniqueName(base, child.fields.map((f) => f.name)),
    type: parentField.type,
    enumId: parentField.enumId,
    nullable: false,
    ...over,
  });
}

/**
 * Link two fields, or link a field to a whole table (`to.fieldId` omitted), which adds the foreign key there.
 * With an enum at either end, the field takes the enum as its type instead.
 * Between two fields, the one that is a key becomes the parent; if that does not settle it, the drag's start does.
 */
export function connect(
  doc: Diagram,
  from: { tableId: string; fieldId: string },
  to: { tableId: string; fieldId?: string },
): { doc: Diagram; id: string | null; tableId: string } | { error: string } {
  const a = doc.tables.find((t) => t.id === from.tableId)!;
  const b = doc.tables.find((t) => t.id === to.tableId)!;
  if (a.kind === 'enum' && b.kind === 'enum') return { error: 'Drop the enum on a field to use it as the type.' };
  if (b.kind === 'enum') return { doc: setFieldType(doc, a.id, from.fieldId, b.name, b.id), id: null, tableId: a.id };
  if (a.kind === 'enum') {
    if (to.fieldId) return { doc: setFieldType(doc, b.id, to.fieldId, a.name, a.id), id: null, tableId: b.id };
    const name = uniqueName(singular(a.name), b.fields.map((f) => f.name));
    const field = makeField({ name, type: normalizeType(a.name), enumId: a.id });
    return { doc: mapTable(doc, b.id, (t) => ({ ...t, fields: [...t.fields, field] })), id: null, tableId: b.id };
  }
  if (a.kind === 'view' || b.kind === 'view') return { error: 'Relationships connect tables. A view has no foreign keys.' };
  const af = a.fields.find((f) => f.id === from.fieldId)!;

  if (!to.fieldId) {
    const key = foreignKeyFor(a, af, b);
    const rel = makeRelationship(a, af, b, key);
    const next = mapTable(doc, b.id, (t) => ({ ...t, fields: [...t.fields, key] }));
    return { doc: { ...next, relationships: [...doc.relationships, rel] }, id: rel.id, tableId: b.id };
  }

  if (from.fieldId === to.fieldId) return { error: 'A field cannot reference itself.' };
  const exists = doc.relationships.some(
    (r) =>
      (r.parentFieldId === from.fieldId && r.childFieldId === to.fieldId) ||
      (r.parentFieldId === to.fieldId && r.childFieldId === from.fieldId),
  );
  if (exists) return { error: 'These two fields are already connected.' };

  const bf = b.fields.find((f) => f.id === to.fieldId)!;
  const targetIsParent = isUnique(b, bf) && !isUnique(a, af);
  const rel = targetIsParent ? makeRelationship(b, bf, a, af) : makeRelationship(a, af, b, bf);
  return { doc: { ...doc, relationships: [...doc.relationships, rel] }, id: rel.id, tableId: rel.childTableId };
}

/** Joins two tables through a new table that holds a foreign key to each. */
export function linkManyToMany(doc: Diagram, aId: string, bId: string): { doc: Diagram; id: string } | { error: string } {
  const a = doc.tables.find((t) => t.id === aId)!;
  const b = doc.tables.find((t) => t.id === bId)!;
  const keys = [a, b].map((t) => t.fields.filter((f) => f.pk));
  const bad = [a, b].find((_, i) => keys[i].length !== 1);
  if (bad) return { error: `${bad.name} needs exactly one primary key field first.` };

  const table: Table = {
    id: uid(),
    kind: 'table',
    query: '',
    name: uniqueName(`${singular(a.name)}_${b.name}`, doc.tables.map((t) => t.name)),
    color: a.color,
    x: 0, y: 0, width: 0, height: 0,
    fields: [],
  };
  table.fields.push(foreignKeyFor(a, keys[0][0], table, { pk: true }));
  table.fields.push(foreignKeyFor(b, keys[1][0], table, { pk: true }));
  Object.assign(table, fittedSize(table));
  Object.assign(
    table,
    freeSpot(doc.tables, table, {
      x: (a.x + a.width / 2 + b.x + b.width / 2) / 2,
      y: (a.y + a.height / 2 + b.y + b.height / 2) / 2,
    }),
  );
  return {
    doc: {
      ...doc,
      tables: [...doc.tables, table],
      relationships: [
        ...doc.relationships,
        makeRelationship(a, keys[0][0], table, table.fields[0]),
        makeRelationship(b, keys[1][0], table, table.fields[1]),
      ],
    },
    id: table.id,
  };
}

const mapRelationship = (doc: Diagram, id: string, fn: (r: Relationship) => Relationship): Diagram => ({
  ...doc,
  relationships: doc.relationships.map((r) => (r.id === id ? fn(r) : r)),
});

export const renameRelationship = (doc: Diagram, id: string, name: string) =>
  mapRelationship(doc, id, (r) => ({ ...r, name }));

export const swapRelationship = (doc: Diagram, id: string) =>
  mapRelationship(doc, id, (r) => ({
    ...r,
    parentTableId: r.childTableId,
    parentFieldId: r.childFieldId,
    childTableId: r.parentTableId,
    childFieldId: r.parentFieldId,
    bends: flipBends(r.bends),
  }));

/** The parent end is optional exactly when the foreign key may be NULL. */
export function setParentEnd(doc: Diagram, rel: Relationship, min: 0 | 1): Diagram {
  return updateField(doc, rel.childTableId, rel.childFieldId, { nullable: min === 0 });
}

/** The child end is "one" exactly when the foreign key is unique. */
export function setChildEnd(doc: Diagram, rel: Relationship, { min, max }: Cardinality): Diagram {
  const child = doc.tables.find((t) => t.id === rel.childTableId)!;
  const field = child.fields.find((f) => f.id === rel.childFieldId)!;
  const next = isSolePk(child, field) ? doc : updateField(doc, child.id, field.id, { unique: max === 1 });
  return mapRelationship(next, rel.id, (r) => ({ ...r, childRequired: min === 1 }));
}
