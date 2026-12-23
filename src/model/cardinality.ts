import type { Diagram, Field, Relationship, Table } from './types';

/** How many rows can sit at one end of a relationship. */
export interface Cardinality {
  min: 0 | 1;
  max: 1 | 'N';
}

export const isSolePk = (table: Table, field: Field) =>
  field.pk && table.fields.filter((f) => f.pk).length === 1;

/** A field whose values cannot repeat, whether by key or by unique constraint. */
export const isUnique = (table: Table, field: Field) => field.unique || isSolePk(table, field);

export function resolve(doc: Diagram, rel: Relationship) {
  const parent = doc.tables.find((t) => t.id === rel.parentTableId);
  const child = doc.tables.find((t) => t.id === rel.childTableId);
  const parentField = parent?.fields.find((f) => f.id === rel.parentFieldId);
  const childField = child?.fields.find((f) => f.id === rel.childFieldId);
  if (!parent || !child || !parentField || !childField) return null;
  return { parent, child, parentField, childField };
}

export function cardinalities(rel: Relationship, child: Table, childField: Field) {
  const parentEnd: Cardinality = { min: childField.nullable ? 0 : 1, max: 1 };
  const childEnd: Cardinality = {
    min: rel.childRequired ? 1 : 0,
    max: isUnique(child, childField) ? 1 : 'N',
  };
  return { parentEnd, childEnd };
}

/** Classic notation: 1, 0..1, 0..N, 1..N. */
export const numericLabel = ({ min, max }: Cardinality) => (min === 1 && max === 1 ? '1' : `${min}..${max}`);

export const describe = ({ min, max }: Cardinality) =>
  max === 1 ? (min ? 'Exactly one' : 'Zero or one') : min ? 'One or many' : 'Zero or many';
