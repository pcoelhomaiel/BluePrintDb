import { boundsOf, contains } from './geometry';
import { textWidth } from './text';
import type { Box, Diagram, Point, Rect } from './types';
import type { PackageBox } from './umlTypes';

// What a package holds is read from where things are, never stored, so it always matches what you see.

export const TAB_H = 28;
export const TAB_SIZE = 14;
export const PACKAGE_PAD = 24;
export const NEW_PACKAGE_SIZE = { width: 460, height: 300 };

type Contents = Pick<Diagram, 'packages' | 'classes'>;

const area = (r: Rect) => r.width * r.height;
export const smallestFirst = (packages: PackageBox[]) => packages.toSorted((a, b) => area(a) - area(b));

export const fullTabWidth = (name: string) => Math.ceil(textWidth(name, TAB_SIZE, 700)) + 40;
export const tabWidth = (p: PackageBox) => Math.min(fullTabWidth(p.name), p.width - 12);

const bodyOf = (p: Rect): Rect => ({ x: p.x, y: p.y + TAB_H, width: p.width, height: p.height - TAB_H });

/** A class is in a package when its middle is; a package has to be inside whole. */
function holds(p: PackageBox, box: Box): boolean {
  const body = bodyOf(p);
  if ('attributes' in box) return contains(body, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  return contains(body, box) && contains(body, { x: box.x + box.width, y: box.y + box.height });
}

/** The innermost package around a box. */
export const packageOf = (doc: Pick<Diagram, 'packages'>, box: Box): PackageBox | undefined =>
  smallestFirst(doc.packages.filter((p) => p.id !== box.id && holds(p, box)))[0];

/** The given boxes, plus everything inside those that are packages. */
export function withContents(doc: Contents, ids: Iterable<string>): Set<string> {
  const wanted = new Set(ids);
  const all = new Set(wanted);
  if (!doc.packages.some((p) => wanted.has(p.id))) return all;
  for (const box of [...doc.packages, ...doc.classes]) {
    for (let p = packageOf(doc, box); p; p = packageOf(doc, p)) if (wanted.has(p.id)) all.add(box.id);
  }
  return all;
}

export const directContents = (doc: Contents, id: string) => ({
  packages: doc.packages.filter((b) => packageOf(doc, b)?.id === id),
  classes: doc.classes.filter((b) => packageOf(doc, b)?.id === id),
});

/** The size and place of a package drawn around some boxes. */
export function packageAround(boxes: Rect[], name = ''): Rect {
  const b = boundsOf(boxes)!;
  return {
    x: b.x - PACKAGE_PAD,
    y: b.y - PACKAGE_PAD - TAB_H,
    width: Math.max(b.width + PACKAGE_PAD * 2, fullTabWidth(name) + 12),
    height: b.height + PACKAGE_PAD * 2 + TAB_H,
  };
}

/** Wraps packages around what they held in `doc`, inner ones first. `classes` are the same classes, maybe resized. */
export function fitPackages(doc: Contents, classes: Box[], only?: Set<string>): PackageBox[] {
  const now = new Map<string, Rect>([...doc.packages, ...classes].map((b) => [b.id, b]));
  const next = new Map(doc.packages.map((p) => [p.id, p]));
  for (const p of smallestFirst(doc.packages)) {
    if (only && !only.has(p.id)) continue;
    const { packages, classes: held } = directContents(doc, p.id);
    const inside = [...packages, ...held].map((b) => now.get(b.id)!);
    if (!inside.length) continue;
    const rect = packageAround(inside, p.name);
    if (rect.x === p.x && rect.y === p.y && rect.width === p.width && rect.height === p.height) continue;
    const fitted = { ...p, ...rect };
    now.set(p.id, fitted);
    next.set(p.id, fitted);
  }
  return doc.packages.map((p) => next.get(p.id)!);
}

/** A place inside a package where a new box covers nothing, or null when there is no room. */
export function spotInside(doc: Contents, p: PackageBox, size: { width: number; height: number }): Point | null {
  const { packages, classes } = directContents(doc, p.id);
  const right = p.x + p.width - PACKAGE_PAD - size.width;
  const bottom = p.y + p.height - PACKAGE_PAD - size.height;
  // Prefer leaving room for lines, then settle for a tighter spot.
  for (const margin of [70, 20]) {
    for (let y = p.y + TAB_H + PACKAGE_PAD; y <= bottom; y += 10) {
      for (let x = p.x + PACKAGE_PAD; x <= right; x += 10) {
        const isFree = [...packages, ...classes].every(
          (b) =>
            x >= b.x + b.width + margin || x + size.width + margin <= b.x ||
            y >= b.y + b.height + margin || y + size.height + margin <= b.y,
        );
        if (isFree) return { x, y };
      }
    }
  }
  return null;
}
