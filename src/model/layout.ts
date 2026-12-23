import { boundsOf, layoutEnumLinks, layoutLinks } from './geometry';
import { boxesOf } from './operations';
import type { Diagram, Point, Rect } from './types';
import { layoutAttributeEnums, layoutClassLinks } from './umlGeometry';

/** The area a diagram takes up, lines included. Null when it is empty. */
export function diagramBounds(doc: Diagram): Rect | null {
  const lines: Point[][] =
    doc.type === 'class'
      ? [
          ...layoutClassLinks(doc.classes, doc.links).map((l) => l.points),
          ...(doc.showEnumLinks ? layoutAttributeEnums(doc.classes) : []).map((l) => l.route.points),
        ]
      : [...layoutLinks(doc), ...(doc.showEnumLinks ? layoutEnumLinks(doc.tables) : [])].map((l) => l.route.points);
  return boundsOf(boxesOf(doc), lines);
}
