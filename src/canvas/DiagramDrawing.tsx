import { layoutEnumLinks, layoutLinks } from '../model/geometry';
import { diagramBounds } from '../model/layout';
import { foreignKeyIds } from '../model/operations';
import { smallestFirst } from '../model/packages';
import { MONO } from '../model/text';
import type { Diagram } from '../model/types';
import { layoutAttributeEnums, layoutClassLinks } from '../model/umlGeometry';
import { ClassLinkShape } from './ClassLinkShape';
import { ClassShape } from './ClassShape';
import { EnumLine, LinkShape } from './LinkShape';
import { PackageShape } from './PackageShape';
import { TableShape } from './TableShape';

/** A whole diagram with nothing selected, for exports and previews. */
export function DiagramDrawing({ doc }: { doc: Diagram }) {
  if (doc.type === 'class') {
    return (
      <>
        {smallestFirst(doc.packages).reverse().map((p) => <PackageShape key={p.id} box={p} />)}
        {doc.showEnumLinks && layoutAttributeEnums(doc.classes).map((l) => <EnumLine key={l.fieldId + l.enumId} link={l} />)}
        {layoutClassLinks(doc.classes, doc.links).map((r) => <ClassLinkShape key={r.link.id} route={r} notation={doc.notation} />)}
        {doc.classes.map((c) => <ClassShape key={c.id} box={c} />)}
      </>
    );
  }
  const foreignKeys = foreignKeyIds(doc);
  return (
    <>
      {doc.showEnumLinks && layoutEnumLinks(doc.tables).map((l) => <EnumLine key={l.fieldId} link={l} />)}
      {layoutLinks(doc).map((link) => <LinkShape key={link.rel.id} link={link} notation={doc.notation} />)}
      {doc.tables.map((t) => <TableShape key={t.id} table={t} foreignKeys={foreignKeys} />)}
    </>
  );
}

/** A miniature that fills its container. Small diagrams are not blown up. */
export function DiagramPreview({ doc }: { doc: Diagram }) {
  const bounds = diagramBounds(doc);
  if (!bounds) return null;
  const width = Math.max(bounds.width + 60, 560);
  const height = Math.max(bounds.height + 60, 350);
  const x = bounds.x + bounds.width / 2 - width / 2;
  const y = bounds.y + bounds.height / 2 - height / 2;
  return (
    <svg viewBox={`${x} ${y} ${width} ${height}`} fontFamily={MONO} aria-hidden>
      <DiagramDrawing doc={doc} />
    </svg>
  );
}
