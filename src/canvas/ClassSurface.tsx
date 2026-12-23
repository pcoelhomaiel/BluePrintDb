import { useMemo, useRef, useEffect, useState } from 'react';
import { CONNECTOR_OFFSET, HEADER_H } from '../model/geometry';
import { hitClass, hitClassConnector, hitPackage, hitTest } from '../model/hit';
import { boxesOf } from '../model/operations';
import { TAB_H, smallestFirst, tabWidth } from '../model/packages';
import type { Diagram } from '../model/types';
import {
  addClass, addClassLink, addMember, canAddMember, newClassSize, renameClass, updatePackage, writeMember,
} from '../model/uml';
import {
  MEMBER_H, MEMBER_X, classLayout, layoutAttributeEnums, layoutClassLinks, sectionsOf, sideMiddle, signature, titleY, type BoxSide,
} from '../model/umlGeometry';
import { LINK_KINDS } from '../model/umlKinds';
import type { PackageBox, Section } from '../model/umlTypes';
import { useStore, type Editing } from '../store';
import { ClassLinkShape } from './ClassLinkShape';
import { ClassShape } from './ClassShape';
import { EnumLine } from './LinkShape';
import { PackageShape } from './PackageShape';
import { BoxFrame, ConnectorDot, DropHint, type Surface } from './surface';
import { BLUE } from './theme';

const SIDES: BoxSide[] = ['right', 'left', 'top', 'bottom'];
const classOf = (doc: Diagram, id: string) => doc.classes.find((c) => c.id === id)!;

/** Classes, the lines between them and the packages behind them. */
export function useClassSurface(): Surface {
  const { doc, tables: selected, relationship, view, editing, linkKind } = useStore();
  const { commit, notify, edit, selectTables, selectRelationship } = useStore.getState();
  const routes = useMemo(() => layoutClassLinks(doc.classes, doc.links), [doc.classes, doc.links]);
  const enumLines = useMemo(() => (doc.showEnumLinks ? layoutAttributeEnums(doc.classes) : []), [doc.classes, doc.showEnumLinks]);
  const edited = doc.packages.find((p) => p.id === editing?.tableId);
  const lines = routes.map((r) => ({ id: r.link.id, points: r.points, sides: [r.fromSide, r.toSide] as [BoxSide, BoxSide] }));

  return {
    boxes: boxesOf(doc),
    hitAt: (p) =>
      hitTest(doc.classes, selected, p, view.zoom, { inside: hitClass, connector: hitClassConnector, lines }) ??
      hitPackage(doc.packages, selected, p, view.zoom),
    lines,
    click: () => {},

    dropTarget: (p) => {
      const over = doc.classes.toReversed().find((c) => hitClass(c, p));
      return over ? { tableId: over.id } : null;
    },

    connect: (from, to) => {
      const result = addClassLink(doc, linkKind, from.tableId, to.tableId);
      if ('error' in result) return notify(result.error);
      commit(result.doc);
      selectRelationship(result.id);
    },

    doubleClick: (hit, p) => {
      const isPackage = hit !== null && 'tableId' in hit && doc.packages.some((x) => x.id === hit.tableId);
      if (!hit || (isPackage && hit.kind === 'body')) {
        const result = addClass(doc, { x: Math.round(p.x - newClassSize('class').width / 2), y: Math.round(p.y - HEADER_H / 2) });
        commit(result.doc);
        selectTables([result.id]);
        edit({ tableId: result.id, part: 'table' });
      } else if (hit.kind === 'header') {
        edit({ tableId: hit.tableId, part: 'table' });
      } else if (hit.kind === 'row') {
        edit({ tableId: hit.tableId, fieldId: hit.fieldId, part: 'name' });
      } else if (hit.kind === 'body') {
        // Empty space in a compartment adds a member there.
        const box = classOf(doc, hit.tableId);
        const { divider } = classLayout(box);
        const section = divider !== null && p.y - box.y > divider ? 'operations' : sectionsOf(box)[0];
        if (!canAddMember(box, section)) return edit({ tableId: box.id, fieldId: box.operations[0]?.id, part: 'name' });
        const result = addMember(doc, box.id, section);
        commit(result.doc);
        const isVisible = classLayout(classOf(result.doc, box.id)).rows.some((r) => r.member.id === result.id);
        if (isVisible) edit({ tableId: box.id, fieldId: result.id, part: 'name' });
      }
    },

    draw: ({ hover, connecting }) => {
      const hoverLine = hover?.kind === 'relationship' ? hover.id : null;
      const hoverClass = hover && 'tableId' in hover ? classOf(doc, hover.tableId) : undefined;
      const target = connecting?.target && classOf(doc, connecting.target.tableId);
      const start = connecting && sideMiddle(classOf(doc, connecting.from.tableId), connecting.from.side as BoxSide);
      return (
        <>
          {smallestFirst(doc.packages).reverse().map((p) => (
            <BoxFrame key={p.id} box={p}><PackageShape box={p} /></BoxFrame>
          ))}
          {enumLines.map((l) => (
            <EnumLine
              key={l.fieldId + l.enumId} link={l}
              active={selected.has(l.tableId) || selected.has(l.enumId) || hoverClass?.id === l.enumId || (hover?.kind === 'row' && hover.fieldId === l.fieldId)}
            />
          ))}
          {routes.map((r) => (
            <ClassLinkShape key={r.link.id} route={r} notation={doc.notation} active={r.link.id === relationship || r.link.id === hoverLine} />
          ))}
          {doc.classes.map((c) => (
            <BoxFrame key={c.id} box={c}><ClassShape box={c} highlight={target?.id === c.id} /></BoxFrame>
          ))}
          {hoverClass && SIDES.map((side) => (
            <ConnectorDot key={side} at={sideMiddle(hoverClass, side, CONNECTOR_OFFSET)} on={hover?.kind === 'connector' && hover.side === side} />
          ))}
          {connecting && start && (
            <path d={`M${start.x} ${start.y}L${connecting.to.x} ${connecting.to.y}`} stroke={BLUE} strokeWidth={2} strokeDasharray="6 4" />
          )}
          {target && <DropHint box={target} text={LINK_KINDS[linkKind].title} />}
        </>
      );
    },

    overlay: editing && (edited
      ? <PackageEditor key={edited.id} box={edited} />
      : <ClassEditor key={`${editing.tableId}${editing.fieldId}`} editing={editing} />),
  };
}

function PackageEditor({ box }: { box: PackageBox }) {
  const view = useStore((s) => s.view);
  const { commit, edit } = useStore.getState();
  const [value, setValue] = useState(box.name);
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const name = value.trim();
    if (save && name && name !== box.name) commit((d) => updatePackage(d, box.id, { name }));
    edit(null);
  };
  return (
    <input
      autoFocus spellCheck={false} aria-label="Package name" className="inline-editor inline-editor-package"
      value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.currentTarget.select()} onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      style={{
        width: Math.max(tabWidth(box) - 14, 220), height: TAB_H - 4,
        transform: `translate(${view.x + (box.x + 10) * view.zoom}px, ${view.y + (box.y + 2) * view.zoom}px) scale(${view.zoom})`,
      }}
    />
  );
}

/** Where the name and the type are in a member written as UML. `type` is null when it has none. */
function partsOf(text: string, section: Section) {
  const nameStart = /^\s*[+\-#~]?\s*/.exec(text)![0].length;
  const colon = text.indexOf(':', section === 'operations' ? text.lastIndexOf(')') + 1 : 0);
  const stop = section === 'operations' ? text.indexOf('(') : text.search(/\s*[:=]/);
  const name: [number, number] = [nameStart, stop < 0 ? text.length : stop];
  if (colon < 0) return { name, type: null };
  const equals = section === 'attributes' ? text.indexOf('=', colon) : -1;
  const end = equals < 0 ? text.length : text.slice(0, equals).trimEnd().length;
  const start = colon + 1 + /^\s*/.exec(text.slice(colon + 1))![0].length;
  return { name, type: [Math.min(start, end), end] as [number, number] };
}

/** Edits a class name or a whole member in place, as one line of UML. */
function ClassEditor({ editing }: { editing: Editing }) {
  const box = useStore((s) => s.doc.classes.find((c) => c.id === editing.tableId));
  const view = useStore((s) => s.view);
  const { commit, edit } = useStore.getState();
  const rows = box ? classLayout(box).rows : [];
  const index = rows.findIndex((r) => r.member.id === editing.fieldId);
  const row = rows[index];
  const isLiteral = box?.kind === 'enumeration' && row?.section === 'attributes';
  const original = editing.fieldId ? row && signature(row.member, row.section, isLiteral) : box?.name;
  const [value, setValue] = useState(original ?? '');
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    // Select just the name, so typing over it keeps the type.
    if (row && !isLiteral) el.setSelectionRange(...partsOf(el.value, row.section).name);
    else el.select();
  }, []);
  if (!box || original === undefined) return null;

  const finish = (save: boolean, next: Editing | null = null) => {
    if (done.current) return;
    done.current = true;
    const text = value.trim();
    if (save && text && text !== original) {
      commit((d) => (editing.fieldId ? writeMember(d, box.id, editing.fieldId, text) : renameClass(d, box.id, text)));
    }
    edit(next);
  };
  /** Tab goes from the name down through the members that show. */
  const step = (by: 1 | -1): Editing | null => {
    const to = (editing.fieldId ? index : -1) + by;
    if (to === -1) return { tableId: box.id, part: 'table' };
    return rows[to] ? { tableId: box.id, fieldId: rows[to].member.id, part: 'name' } : null;
  };

  const at = row ? { x: MEMBER_X - 5, y: row.top, h: MEMBER_H } : { x: 10, y: titleY(box) - 18, h: 26 };
  return (
    <input
      ref={input} autoFocus spellCheck={false} aria-label={row ? 'Member' : 'Class name'}
      className={`inline-editor inline-editor-${row ? 'member' : 'table'}`}
      value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
        if (e.key === 'Tab') {
          e.preventDefault();
          // Within a member, Tab goes between its name and its type first.
          const parts = row && !isLiteral ? partsOf(value, row.section) : null;
          const caret = e.currentTarget;
          if (parts?.type && !e.shiftKey && caret.selectionStart! < parts.type[0]) return caret.setSelectionRange(...parts.type);
          if (parts?.type && e.shiftKey && caret.selectionStart! >= parts.type[0]) return caret.setSelectionRange(...parts.name);
          finish(true, step(e.shiftKey ? -1 : 1));
        }
      }}
      style={{
        width: Math.max(box.width - at.x * 2, 120), height: at.h,
        transform: `translate(${view.x + (box.x + at.x) * view.zoom}px, ${view.y + (box.y + at.y) * view.zoom}px) scale(${view.zoom})`,
      }}
    />
  );
}
