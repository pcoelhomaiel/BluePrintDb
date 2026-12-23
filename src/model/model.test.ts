import { describe, expect, it } from 'vitest';
import { cardinalities, numericLabel, resolve } from './cardinality';
import { normalizeType, typeOptions } from './dataTypes';
import { exampleDiagram } from './example';
import { parseDiagram, serialize } from './file';
import { HEADER_H, MIN_H, MIN_W, ROW_H, fieldY, fittedSize, intersects, layoutLinks, rectFrom, rowTexts, showsUnique, visibleRows } from './geometry';
import { hitTable, hitTableConnector, hitTest } from './hit';
import {
  addField, addTable, connect, createEnumFor, deleteField, deleteBoxes, duplicateBoxes, emptyDiagram, fitBoxes, freeSpot,
  linkManyToMany, moveField, moveBoxes, pasteValues, resizeBox, setFieldType, setChildEnd, setParentEnd, singular, swapRelationship, updateField, updateTable,
} from './operations';
import type { Diagram } from './types';

function twoTables() {
  const a = addTable(emptyDiagram(), { x: 0, y: 0 });
  const b = addTable(a.doc, { x: 500, y: 0 });
  let doc = updateTable(b.doc, a.id, { name: 'users' });
  doc = updateTable(doc, b.id, { name: 'orders' });
  return { doc, a: a.id, b: b.id };
}
const table = (doc: Diagram, id: string) => doc.tables.find((t) => t.id === id)!;
const linked = () => {
  const { doc, a, b } = twoTables();
  const r = connect(doc, { tableId: a, fieldId: table(doc, a).fields[0].id }, { tableId: b });
  if ('error' in r) throw new Error(r.error);
  return { doc: r.doc, a, b, relId: r.id! };
};
const labels = (doc: Diagram, relId: string) => {
  const rel = doc.relationships.find((r) => r.id === relId)!;
  const { child, childField } = resolve(doc, rel)!;
  const c = cardinalities(rel, child, childField);
  return [numericLabel(c.parentEnd), numericLabel(c.childEnd)];
};

describe('size', () => {
  it('never changes when fields are edited, only on an explicit fit', () => {
    const { doc, a } = twoTables();
    const before = table(doc, a);
    let next = doc;
    for (let i = 0; i < 9; i++) next = addField(next, a).doc;
    next = updateField(next, a, table(next, a).fields[1].id, { name: 'a_very_long_field_name_that_does_not_fit' });
    expect(table(next, a)).toMatchObject({ width: before.width, height: before.height });
    expect(visibleRows(table(next, a))).toBe(4);
    const fitted = table(fitBoxes(next, [a]), a);
    expect(fitted.width).toBeGreaterThan(before.width);
    expect(visibleRows(fitted)).toBe(10);
    expect(fitted).toMatchObject({ x: before.x, y: before.y, ...fittedSize(fitted) });
  });

  it('makes room for the unique label, which a lone primary key does not need', () => {
    const { doc, a } = twoTables();
    const row = addField(doc, a);
    let next = updateField(row.doc, a, row.id, { name: 'a_long_unique_field', unique: true });
    next = updateField(next, a, table(next, a).fields[0].id, { unique: true });
    const t = table(fitBoxes(next), a);
    expect(t.fields.map((f) => showsUnique(t, f))).toEqual([false, true]);
    expect(rowTexts(t.fields[1], t)).toMatchObject({ name: 'a_long_unique_field', type: 'STRING(50)' });
    const plain = table(fitBoxes(updateField(next, a, row.id, { unique: false })), a);
    expect(t.width).toBeGreaterThan(plain.width);
  });

  it('keeps the opposite edge still when dragging left or top, down to a minimum', () => {
    const { doc, b } = twoTables();
    const start = table(doc, b);
    const edges = { left: true, top: true, right: false, bottom: false };
    const t = table(resizeBox(doc, start, edges, { x: 9999, y: 9999 }), b);
    expect(t).toMatchObject({ width: MIN_W, height: MIN_H });
    expect(t.x + t.width).toBe(start.x + start.width);
    expect(t.y + t.height).toBe(start.y + start.height);
  });
});

describe('relationships', () => {
  it('adds a typed foreign key when dropped on a table', () => {
    const { doc, b, relId } = linked();
    expect(table(doc, b).fields[1]).toMatchObject({ name: 'user_id', type: 'INTEGER', nullable: false });
    expect(labels(doc, relId)).toEqual(['1', '0..N']);
  });

  it('makes the key field the parent whichever way it is dragged', () => {
    const { doc, a, b } = twoTables();
    const added = addField(doc, b);
    const pk = { tableId: a, fieldId: table(doc, a).fields[0].id };
    const fk = { tableId: b, fieldId: added.id };
    for (const [from, to] of [[pk, fk], [fk, pk]]) {
      const r = connect(added.doc, from, to);
      expect('doc' in r && r.doc.relationships[0]).toMatchObject({ parentTableId: a, childTableId: b });
    }
  });

  it('refuses self references on one field and duplicates in either direction', () => {
    const { doc } = linked();
    const r = doc.relationships[0];
    const parent = { tableId: r.parentTableId, fieldId: r.parentFieldId };
    const child = { tableId: r.childTableId, fieldId: r.childFieldId };
    expect(connect(doc, parent, parent)).toHaveProperty('error');
    expect(connect(doc, parent, child)).toHaveProperty('error');
    expect(connect(doc, child, parent)).toHaveProperty('error');
  });

  it('keeps cardinality and field flags in step', () => {
    let { doc, b, relId } = linked();
    const rel = () => doc.relationships[0];
    doc = setParentEnd(doc, rel(), 0);
    expect(table(doc, b).fields[1].nullable).toBe(true);
    doc = setChildEnd(doc, rel(), { min: 1, max: 1 });
    expect(table(doc, b).fields[1].unique).toBe(true);
    expect(labels(doc, relId)).toEqual(['0..1', '1']);
    doc = updateField(doc, b, table(doc, b).fields[1].id, { nullable: false, unique: false });
    expect(labels(doc, relId)).toEqual(['1', '1..N']);
  });

  it('removes lines with the field or table they touch, and nothing else', () => {
    const { doc, a, b } = linked();
    expect(deleteField(doc, b, table(doc, b).fields[1].id).relationships).toHaveLength(0);
    const rest = deleteBoxes(doc, [a]);
    expect(rest.relationships).toHaveLength(0);
    expect(table(rest, b).fields).toHaveLength(2);
  });

  it('links many to many through a composite key', () => {
    const { doc, a, b } = twoTables();
    const r = linkManyToMany(doc, a, b);
    if ('error' in r) throw new Error(r.error);
    const join = table(r.doc, r.id);
    expect(join.fields.map((f) => [f.name, f.pk])).toEqual([['user_id', true], ['order_id', true]]);
    expect(r.doc.relationships.map((x) => labels(r.doc, x.id))).toEqual([['1', '0..N'], ['1', '0..N']]);
    expect(doc.tables.some((t) => intersects(t, join))).toBe(false);
  });

  it('swaps direction and back without loss', () => {
    const { doc, relId } = linked();
    expect(swapRelationship(swapRelationship(doc, relId), relId)).toEqual(doc);
  });
});

describe('layout', () => {
  it('keeps every line attached to its fields wherever the tables go', () => {
    const { doc, a, b } = linked();
    for (const x of [-900, -300, -50, 0, 40, 230, 290, 900]) {
      for (const y of [-400, 0, 7, 400]) {
        const next = moveBoxes(doc, new Map([[b, { x, y }]]));
        const { route } = layoutLinks(next)[0];
        const [from, to] = [route.points[0], route.points.at(-1)!];
        const [ta, tb] = [table(next, a), table(next, b)];
        expect([ta.x, ta.x + ta.width]).toContain(from.x);
        expect([tb.x, tb.x + tb.width]).toContain(to.x);
        expect(from.y).toBe(fieldY(ta, ta.fields[0].id));
        expect(to.y).toBe(fieldY(tb, tb.fields[1].id));
        for (const p of route.points) expect(Number.isFinite(p.x + p.y)).toBe(true);
      }
    }
  });

  it('separates different symbols that meet at the same side of a field', () => {
    const doc = exampleDiagram();
    const customers = doc.tables.find((t) => t.name === 'customers')!;
    const row = fieldY(customers, customers.fields[0].id);
    const starts = layoutLinks(doc)
      .filter((l) => l.rel.parentTableId === customers.id && l.route.fromSide === 1)
      .map((l) => l.route.points[0].y);
    expect(starts).toHaveLength(2);
    expect(Math.abs(starts[0] - starts[1])).toBe(16);
    for (const y of starts) expect(Math.abs(y - row)).toBeLessThan(ROW_H / 2);
  });

  it('joins close neighbours across the gap instead of behind them', () => {
    const { doc, a, b } = linked();
    const near = moveBoxes(doc, new Map([[b, { x: table(doc, a).width + 40, y: 0 }]]));
    const { route } = layoutLinks(near)[0];
    expect([route.fromSide, route.toSide]).toEqual([1, -1]);
    for (const p of route.points) expect(p.x).toBeLessThanOrEqual(table(near, b).x);
  });

  it('routes around a table in the way when there is room', () => {
    const { doc, b } = linked();
    const moved = moveBoxes(doc, new Map([[b, { x: 1000, y: 600 }]]));
    const wall = { ...table(doc, b), id: 'wall', fields: [], x: 500, y: 200, width: 220, height: 300 };
    const crosses = (d: Diagram) => {
      const { points } = layoutLinks(d)[0].route;
      return points.some((p, i) => i > 0 && intersects(rectFrom(points[i - 1], p), wall));
    };
    expect(crosses(moved)).toBe(true);
    expect(crosses({ ...moved, tables: [...moved.tables, wall] })).toBe(false);
  });

  it('finds free space for new tables', () => {
    const { doc } = twoTables();
    const size = { width: 220, height: 200 };
    const spot = freeSpot(doc.tables, size, { x: 110, y: 100 });
    expect(doc.tables.some((t) => intersects(t, { ...spot, ...size }))).toBe(false);
  });

  it('hits the part of a row under the pointer, topmost table first', () => {
    const { doc, a, b } = twoTables();
    const y = HEADER_H + ROW_H / 2;
    const at = (x: number, yy = y, d = doc) => hitTest(d.tables, new Set(), { x, y: yy }, 1, {
      inside: hitTable, connector: hitTableConnector, lines: layoutLinks(d).map((l) => ({ id: l.rel.id, points: l.route.points })),
    });
    expect(at(50)).toMatchObject({ kind: 'row', part: 'name', tableId: a });
    expect(at(180)).toMatchObject({ kind: 'row', part: 'type' });
    expect(at(209)).toMatchObject({ kind: 'row', part: 'diamond' });
    expect(at(230)).toMatchObject({ kind: 'connector', side: 1 });
    expect(at(50, 10)).toMatchObject({ kind: 'header' });
    expect(at(350)).toBeNull();
    expect(at(50, y, moveBoxes(doc, new Map([[b, { x: 0, y: 0 }]])))).toMatchObject({ tableId: b });
  });
});

describe('copies and files', () => {
  it('duplicates tables with their inner relationships and fresh ids', () => {
    const { doc, a, b } = linked();
    const r = duplicateBoxes(doc, [a, b]);
    expect(r.doc.tables.map((t) => t.name)).toEqual(['users', 'orders', 'users_copy', 'orders_copy']);
    const ids = r.doc.tables.flatMap((t) => [t.id, ...t.fields.map((f) => f.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(r.doc.relationships[1]).toMatchObject({ parentTableId: r.ids[0], childTableId: r.ids[1] });
  });

  it('round-trips a diagram and rejects anything else', () => {
    const doc = exampleDiagram();
    expect(parseDiagram(serialize(doc))).toEqual(doc);
    expect(doc.relationships).toHaveLength(6);
    expect(() => parseDiagram('nope')).toThrow('not valid JSON');
    expect(() => parseDiagram('{"a":1}')).toThrow('not a BluePrintDb diagram');
    const dangling = { ...doc, tables: doc.tables.slice(1) };
    expect(parseDiagram(serialize(dangling)).relationships.length).toBe(3);
  });

  it('singularises table names for foreign keys', () => {
    expect(['users', 'categories', 'addresses', 'boxes', 'status', 'staff', 'houses', 'statuses'].map(singular)).toEqual(
      ['user', 'category', 'address', 'box', 'status', 'staff', 'house', 'status'],
    );
  });
});

describe('reordering', () => {
  it('moves a field to any position and keeps its relationships', () => {
    let { doc, b } = linked();
    doc = addField(addField(doc, b).doc, b).doc;
    const names = (d: Diagram) => table(d, b).fields.map((f) => f.name);
    expect(names(doc)).toEqual(['id', 'user_id', 'field', 'field_2']);
    const key = table(doc, b).fields[1].id;
    const last = moveField(doc, b, key, 3);
    expect(names(last)).toEqual(['id', 'field', 'field_2', 'user_id']);
    expect(names(moveField(last, b, key, 0))).toEqual(['user_id', 'id', 'field', 'field_2']);
    expect(moveField(doc, b, key, 1)).toBe(doc);
    const t = table(last, b);
    expect(layoutLinks(last)[0].route.points.at(-1)!.y).toBe(fieldY(t, key));
  });
});

describe('types', () => {
  const values = (text: string, doc = emptyDiagram(), custom: string[] = []) =>
    typeOptions(doc, custom, text).map((o) => `${o.kind}:${o.value}`);

  it('are uppercase wherever they come from', () => {
    expect(normalizeType('  double   precision ')).toBe('DOUBLE PRECISION');
    expect(normalizeType('varchar(80')).toBe('VARCHAR(80)');
    const { doc, a } = twoTables();
    const id = table(doc, a).fields[0].id;
    expect(table(setFieldType(doc, a, id, 'bigint'), a).fields[0].type).toBe('BIGINT');
  });

  it('are filtered, varied, or added when missing', () => {
    expect(values('int')[0]).toBe('type:INTEGER');
    expect(values('text')).toEqual(['type:TEXT']);
    expect(values('varchar(80)')[0]).toBe('variant:VARCHAR(80)');
    expect(values('money')).toEqual(['add:MONEY', 'create-enum:money']);
    expect(values('money', undefined, ['MONEY'])).toEqual(['type:MONEY']);
  });
});

describe('enums and views', () => {
  const withEnum = () => {
    const { doc, a, b } = twoTables();
    const row = addField(doc, b);
    const made = createEnumFor(row.doc, b, row.id, 'order_status');
    return { doc: made.doc, a, b, field: row.id, enumId: made.id };
  };
  const typeOf = (doc: Diagram, t: string, f: string) => {
    const { type, enumId } = table(doc, t).fields.find((x) => x.id === f)!;
    return { type, enumId };
  };

  it('keeps a field in step with its enum through rename and delete', () => {
    const { doc, b, field, enumId } = withEnum();
    expect(typeOf(doc, b, field)).toEqual({ type: 'ORDER_STATUS', enumId });
    expect(typeOf(updateTable(doc, enumId, { name: 'state' }), b, field)).toEqual({ type: 'STATE', enumId });
    expect(typeOf(deleteBoxes(doc, [enumId]), b, field)).toEqual({ type: 'ORDER_STATUS', enumId: null });
    expect(typeOf(setFieldType(doc, b, field, 'text'), b, field)).toEqual({ type: 'TEXT', enumId: null });
    expect(typeOptions(doc, [], '')[0]).toMatchObject({ kind: 'enum', enumId });
  });

  it('assigns an enum by dragging either way, without a relationship', () => {
    const { doc, a, enumId } = withEnum();
    const id = table(doc, a).fields[0].id;
    for (const [from, to] of [[{ tableId: a, fieldId: id }, { tableId: enumId }], [{ tableId: enumId, fieldId: '' }, { tableId: a, fieldId: id }]]) {
      const r = connect(doc, from as { tableId: string; fieldId: string }, to);
      if ('error' in r) throw new Error(r.error);
      expect(typeOf(r.doc, a, id).enumId).toBe(enumId);
      expect(r.doc.relationships).toHaveLength(0);
    }
    const added = connect(doc, { tableId: enumId, fieldId: '' }, { tableId: a });
    expect('doc' in added && table(added.doc, a).fields.at(-1)).toMatchObject({ name: 'order_status', enumId });
  });

  it('pastes a list of values without repeats', () => {
    const { doc, enumId } = withEnum();
    const first = table(doc, enumId).fields[0].id;
    const next = pasteValues(doc, enumId, first, ['new', ' paid ', '', 'new', 'void']);
    expect(table(next, enumId).fields.map((f) => f.name)).toEqual(['new', 'paid', 'void']);
    expect(table(next, enumId).fields[0].id).toBe(first);
  });

  it('refuses foreign keys on views', () => {
    const { doc, a } = twoTables();
    const v = addTable(doc, { x: 0, y: 500 }, 'view');
    expect(connect(v.doc, { tableId: a, fieldId: table(doc, a).fields[0].id }, { tableId: v.id })).toHaveProperty('error');
  });

  it('reads version 1 files, which had only tables and types in any case', () => {
    const { doc } = twoTables();
    const old = JSON.parse(serialize(doc));
    old.version = 1;
    for (const t of old.tables) {
      delete t.kind;
      delete t.query;
      for (const f of t.fields) (delete f.enumId, (f.type = f.type.toLowerCase()));
    }
    expect(parseDiagram(JSON.stringify(old))).toEqual(doc);
  });
});
