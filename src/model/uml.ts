import { flipBends } from './bends';
import { HEADER_H } from './geometry';
import { uniqueName } from './names';
import { COLORS } from './operations';
import { packageOf, withContents } from './packages';
import type { Diagram, Point, Rect } from './types';
import { MEMBER_H, parseSignature } from './umlGeometry';
import { CLASS_KINDS, PACKAGE_KIND } from './umlKinds';
import type { ClassBox, ClassKind, ClassLink, LinkEnd, LinkKind, Member, PackageBox, Section } from './umlTypes';

const uid = () => crypto.randomUUID();

export const makeMember = (over: Partial<Member> = {}): Member => ({
  id: uid(), visibility: '+', name: 'name', params: '', type: '', defaultValue: '', isStatic: false, isAbstract: false,
  isSealed: false, definition: '', ...over,
});

/** New classes start with room for a few members. A delegate only ever has one. */
export const newClassSize = (kind: ClassKind) => ({
  width: 240, height: kind === 'delegate' ? HEADER_H + 32 + MEMBER_H : HEADER_H + 20 + MEMBER_H * 5,
});

/** A new class with nothing in it but the defaults of its kind. */
export const makeClass = (kind: ClassKind, over: Partial<ClassBox> = {}): ClassBox => ({
  id: uid(), kind, name: CLASS_KINDS[kind].baseName, color: CLASS_KINDS[kind].color, x: 0, y: 0, ...newClassSize(kind),
  visibility: '+', isAbstract: false, isSealed: false, isStatic: false, definition: '', attributes: [],
  // The runtime calls a delegate through this method, so its parameters and return type are the delegate's own.
  operations: kind === 'delegate' ? [makeMember({ name: 'Invoke', type: 'void' })] : [],
  ...over,
});

export function addClass(doc: Diagram, at: Point, kind: ClassKind = 'class'): { doc: Diagram; id: string } {
  const box = makeClass(kind, { ...at, name: uniqueName(CLASS_KINDS[kind].baseName, doc.classes.map((c) => c.name), '') });
  const color = packageOf(doc, box)?.color ?? box.color; // blends in with the package it lands in
  return { doc: { ...doc, classes: [...doc.classes, { ...box, color }] }, id: box.id };
}

const mapClass = (doc: Diagram, id: string, fn: (c: ClassBox) => ClassBox): Diagram => ({
  ...doc,
  classes: doc.classes.map((c) => (c.id === id ? fn(c) : c)),
});

type ClassPatch = Partial<Pick<ClassBox, 'color' | 'visibility' | 'isAbstract' | 'isSealed' | 'isStatic' | 'definition'>>;

export const updateClass = (doc: Diagram, id: string, patch: ClassPatch) => mapClass(doc, id, (c) => ({ ...c, ...patch }));

/** A box still in the usual colour of its kind takes the new one's, unless its package decides the colour. */
export const setClassKind = (doc: Diagram, id: string, kind: ClassKind) =>
  mapClass(doc, id, (c) => ({
    ...c, kind,
    color: c.color === CLASS_KINDS[c.kind].color && !packageOf(doc, c) ? CLASS_KINDS[kind].color : c.color,
    operations: c.operations.length ? c.operations : makeClass(kind).operations,
  }));

const withoutGenerics = (name: string) => name.split('<')[0].trim();

/** Also renames it wherever another member uses it as a type. */
export function renameClass(doc: Diagram, id: string, name: string): Diagram {
  const old = withoutGenerics(doc.classes.find((c) => c.id === id)!.name);
  const next = withoutGenerics(name);
  const renamed = mapClass(doc, id, (c) => ({ ...c, name }));
  const isShared = doc.classes.some((c) => c.id !== id && withoutGenerics(c.name) === old);
  if (!old || !next || old === next || isShared) return renamed;
  const word = new RegExp(`(?<![\\p{L}\\p{N}_])${old.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'gu');
  const swap = (list: Member[]) =>
    list.map((m) => {
      const [type, params] = [m.type.replace(word, () => next), m.params.replace(word, () => next)];
      return type === m.type && params === m.params ? m : { ...m, type, params };
    });
  return { ...renamed, classes: renamed.classes.map((c) => ({ ...c, attributes: swap(c.attributes), operations: swap(c.operations) })) };
}

export const canAddMember = (c: ClassBox, section: Section) =>
  c.kind !== 'delegate' || (section === 'operations' && !c.operations.length);

/** Attributes start private and operations public, except in an interface, where everything is public. */
export function addMember(doc: Diagram, classId: string, section: Section, afterId?: string): { doc: Diagram; id: string } {
  const c = doc.classes.find((x) => x.id === classId)!;
  const names = c[section].map((m) => m.name);
  const isLiteral = c.kind === 'enumeration' && section === 'attributes';
  const base = c.kind === 'delegate' ? 'Invoke' : section === 'operations' ? 'operation' : isLiteral ? 'VALUE' : 'attribute';
  const member = makeMember({
    type: isLiteral ? '' : section === 'operations' ? 'void' : 'string',
    name: uniqueName(base, names, c.kind === 'enumeration' ? '_' : ''),
    visibility: section === 'attributes' && c.kind !== 'interface' ? '-' : '+',
  });
  const index = afterId ? c[section].findIndex((m) => m.id === afterId) + 1 : c[section].length;
  return { doc: mapClass(doc, classId, (x) => ({ ...x, [section]: x[section].toSpliced(index, 0, member) })), id: member.id };
}

export const updateMember = (doc: Diagram, classId: string, memberId: string, patch: Partial<Omit<Member, 'id'>>) =>
  mapClass(doc, classId, (c) => {
    const apply = (list: Member[]) => list.map((m) => (m.id === memberId ? { ...m, ...patch } : m));
    return { ...c, attributes: apply(c.attributes), operations: apply(c.operations) };
  });

/** Applies typed text to a member. Literals are only a name, so nothing in them is read as UML. */
export function writeMember(doc: Diagram, classId: string, memberId: string, text: string): Diagram {
  const c = doc.classes.find((x) => x.id === classId);
  if (!c) return doc;
  const section: Section = c.operations.some((m) => m.id === memberId) ? 'operations' : 'attributes';
  const isLiteral = c.kind === 'enumeration' && section === 'attributes';
  const patch = isLiteral ? (text.trim() ? { name: text.trim() } : null) : parseSignature(text, section);
  return patch ? updateMember(doc, classId, memberId, patch) : doc;
}

export const deleteMember = (doc: Diagram, classId: string, memberId: string) =>
  mapClass(doc, classId, (c) => ({
    ...c,
    attributes: c.attributes.filter((m) => m.id !== memberId),
    operations: c.operations.filter((m) => m.id !== memberId),
  }));

export function moveMember(doc: Diagram, classId: string, section: Section, memberId: string, to: number): Diagram {
  const list = doc.classes.find((c) => c.id === classId)![section];
  const from = list.findIndex((m) => m.id === memberId);
  const index = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from === index) return doc;
  return mapClass(doc, classId, (c) => ({ ...c, [section]: list.toSpliced(from, 1).toSpliced(index, 0, list[from]) }));
}

/** Replaces one enumeration literal with several, skipping blanks and repeats. */
export function pasteLiterals(doc: Diagram, classId: string, memberId: string, values: string[]): Diagram {
  return mapClass(doc, classId, (c) => {
    const index = c.attributes.findIndex((m) => m.id === memberId);
    const others = c.attributes.filter((m) => m.id !== memberId).map((m) => m.name);
    const names = [...new Set(values.map((v) => v.trim()).filter((v) => v && !others.includes(v)))];
    if (index < 0 || !names.length) return c;
    const rows = names.map((name, i) => (i ? makeMember({ name }) : { ...c.attributes[index], name }));
    return { ...c, attributes: c.attributes.toSpliced(index, 1, ...rows) };
  });
}

// ---------- packages ----------

/** Each new package takes the first colour no other package has. */
export function addPackage(doc: Diagram, at: Rect): { doc: Diagram; id: string } {
  const used = doc.packages.map((p) => p.color);
  const box: PackageBox = {
    id: uid(), ...at,
    name: uniqueName(PACKAGE_KIND.baseName, doc.packages.map((p) => p.name), ' '),
    color: (PACKAGE_COLORS.find((c) => !used.includes(c)) ?? PACKAGE_COLORS[doc.packages.length % PACKAGE_COLORS.length]),
  };
  return { doc: { ...doc, packages: [...doc.packages, box] }, id: box.id };
}

const PACKAGE_COLORS = ['Sky', 'Turquoise', 'Yellow', 'Lilac', 'Coral', 'Lime', 'Grey'].map((n) => COLORS.find((c) => c.name === n)!.value);

export const updatePackage = (doc: Diagram, id: string, patch: Partial<Pick<PackageBox, 'name' | 'color'>>): Diagram => ({
  ...doc,
  packages: doc.packages.map((p) => (p.id === id ? { ...p, ...patch } : p)),
});

/** Gives everything in a package the package's own colour. */
export function paintContents(doc: Diagram, id: string): Diagram {
  const { color } = doc.packages.find((p) => p.id === id)!;
  const inside = withContents(doc, [id]);
  const paint = <T extends { id: string; color: string }>(list: T[]) => list.map((b) => (inside.has(b.id) ? { ...b, color } : b));
  return { ...doc, classes: paint(doc.classes), packages: paint(doc.packages) };
}

// ---------- lines ----------

const end = (classId: string): LinkEnd => ({ classId, role: '', multiplicity: '', navigable: false });

export function addClassLink(
  doc: Diagram, kind: LinkKind, fromId: string, toId: string,
): { doc: Diagram; id: string } | { error: string } {
  if (fromId === toId && (kind === 'generalization' || kind === 'realization')) {
    return { error: 'A class cannot inherit from itself.' };
  }
  const once = kind === 'generalization' || kind === 'realization';
  if (once && doc.links.some((l) => l.kind === kind && l.from.classId === fromId && l.to.classId === toId)) {
    return { error: 'These two are already linked this way.' };
  }
  const link: ClassLink = { id: uid(), kind, name: '', from: end(fromId), to: end(toId), bends: null };
  return { doc: { ...doc, links: [...doc.links, link] }, id: link.id };
}

const mapLink = (doc: Diagram, id: string, fn: (l: ClassLink) => ClassLink): Diagram => ({
  ...doc,
  links: doc.links.map((l) => (l.id === id ? fn(l) : l)),
});

export const updateLink = (doc: Diagram, id: string, patch: Partial<Pick<ClassLink, 'kind' | 'name'>>) =>
  mapLink(doc, id, (l) => ({ ...l, ...patch }));

export const updateLinkEnd = (doc: Diagram, id: string, side: 'from' | 'to', patch: Partial<Omit<LinkEnd, 'classId'>>) =>
  mapLink(doc, id, (l) => ({ ...l, [side]: { ...l[side], ...patch } }));

export const swapLink = (doc: Diagram, id: string) => mapLink(doc, id, (l) => ({ ...l, from: l.to, to: l.from, bends: flipBends(l.bends) }));
