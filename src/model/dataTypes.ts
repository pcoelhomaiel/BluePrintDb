import type { Diagram } from './types';

export const BUILT_IN_TYPES = [
  'INTEGER', 'BIGINT', 'SMALLINT', 'SERIAL', 'DECIMAL(10,2)', 'FLOAT', 'DOUBLE', 'BOOLEAN', 'STRING(50)', 'STRING(255)',
  'VARCHAR(255)', 'CHAR(1)', 'TEXT', 'DATE', 'TIME', 'DATETIME', 'TIMESTAMP', 'UUID', 'JSON', 'BLOB',
];

/** Types are always uppercase, single-spaced, and have their bracket closed. */
export function normalizeType(text: string): string {
  const type = text.toUpperCase().replace(/\s+/g, ' ').trim();
  return type.includes('(') && !type.includes(')') ? `${type})` : type;
}

const base = (type: string) => type.split('(')[0].trim();

export type TypeOption =
  | { kind: 'enum'; value: string; enumId: string }
  | { kind: 'type'; value: string; custom?: boolean }
  /** A known type with different brackets, such as VARCHAR(80). */
  | { kind: 'variant'; value: string }
  | { kind: 'add'; value: string }
  | { kind: 'create-enum'; value: string };

/** What the type selector offers for the text typed so far. Best match first. */
export function typeOptions(doc: Pick<Diagram, 'tables'>, custom: string[], text: string): TypeOption[] {
  const query = normalizeType(text);
  const enums = doc.tables
    .filter((t) => t.kind === 'enum')
    .map((t): TypeOption => ({ kind: 'enum', value: normalizeType(t.name), enumId: t.id }));
  const used = doc.tables
    .filter((t) => t.kind !== 'enum')
    .flatMap((t) => t.fields.filter((f) => !f.enumId && f.type).map((f) => f.type));
  // The user's own types come first, and variants sit with their family: STRING(120) after STRING(50).
  const family = (type: string) => BUILT_IN_TYPES.findIndex((t) => base(t) === base(type));
  const known = [...BUILT_IN_TYPES, ...used.sort()].sort((a, b) => family(a) - family(b));
  const names = [...new Set([...custom, ...known])];
  const all: TypeOption[] = [
    ...enums,
    ...names.map((value): TypeOption => ({ kind: 'type', value, custom: custom.includes(value) })),
  ];
  if (!query) return all;

  const rank = (v: string) => (v === query ? 0 : v.startsWith(query) ? 1 : v.includes(query) ? 2 : 3);
  const found = all.filter((o) => rank(o.value) < 3).sort((a, b) => rank(a.value) - rank(b.value));
  if (found[0]?.value === query) return found;
  if (names.some((n) => base(n) === base(query))) {
    const variant: TypeOption = { kind: 'variant', value: query };
    return query.includes('(') ? [variant, ...found] : [...found, variant];
  }
  const extras: TypeOption[] = [{ kind: 'add', value: query }];
  if (!query.includes('(')) extras.push({ kind: 'create-enum', value: query.toLowerCase().replace(/ /g, '_') });
  return [...found, ...extras];
}
