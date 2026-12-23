import type { Diagram } from './types';
import type { ClassKind } from './umlTypes';

const BUILT_IN = [
  'string', 'int', 'long', 'decimal', 'double', 'float', 'bool', 'char', 'byte', 'DateTime', 'DateOnly', 'TimeSpan', 'Guid', 'object',
];
const RETURNS_ONLY = ['void', 'Task'];

/** `kind` is set for types that are in the diagram. */
export interface MemberTypeOption {
  value: string;
  kind?: ClassKind;
}

/** A single name, with nothing around it such as List<> or ?. */
const isPlain = (type: string) => /^[\p{L}_][\p{L}\p{N}_.]*$/u.test(type);

/**
 * Suggestions for the type typed so far. Inside brackets it completes the innermost part, so "Task<Or" offers
 * "Task<Order>". Any text is a valid type, so this only ever suggests.
 */
export function memberTypeOptions(doc: Pick<Diagram, 'classes'>, text: string, isReturn: boolean): MemberTypeOption[] {
  const own = doc.classes.map((c): MemberTypeOption => ({ value: c.name, kind: c.kind }));
  const used = doc.classes
    .flatMap((c) => [...c.attributes, ...c.operations].map((m) => m.type))
    .filter((t) => t && (isReturn || !RETURNS_ONLY.includes(t)))
    .sort();
  const names = [...(isReturn ? RETURNS_ONLY : []), ...BUILT_IN, ...used].map((value): MemberTypeOption => ({ value }));
  const seen = new Set<string>();
  const all = [...own, ...names].filter((o) => o.value && !seen.has(o.value) && seen.add(o.value));

  const typed = text.trim();
  if (!typed) return all;
  const cut = Math.max(typed.lastIndexOf('<'), typed.lastIndexOf(',')) + 1;
  const head = cut ? typed.slice(0, cut) + (typed[cut - 1] === ',' ? ' ' : '') : '';
  const query = typed.slice(cut).trim().toLowerCase();
  if (head && /[>?]$/.test(typed)) return all.filter((o) => o.value.toLowerCase().includes(typed.toLowerCase()));

  const rank = (v: string) => (v === query ? 0 : v.startsWith(query) ? 1 : v.includes(query) ? 2 : 3);
  const found = all
    .filter((o) => rank(o.value.toLowerCase()) < 3 && !(head && RETURNS_ONLY.includes(o.value)))
    .sort((a, b) => rank(a.value.toLowerCase()) - rank(b.value.toLowerCase()));
  if (head) {
    const close = '>'.repeat(Math.max(0, head.split('<').length - head.split('>').length));
    return found.map((o) => ({ ...o, value: `${head}${o.value}${close}` }));
  }
  const exact = found.find((o) => o.value.toLowerCase() === query)?.value;
  if (!exact || !isPlain(exact) || RETURNS_ONLY.includes(exact)) return found;
  const wrapped = [`${exact}?`, `List<${exact}>`, `IEnumerable<${exact}>`, ...(isReturn ? [`Task<${exact}>`] : [])];
  return [...found, ...wrapped.filter((value) => !found.some((o) => o.value === value)).map((value) => ({ value }))];
}
