import { useMemo } from 'react';
import {
  CONNECTOR_OFFSET, HEADER_H, fieldY, layoutEnumLinks, layoutLinks, roundedPath, route,
} from '../model/geometry';
import { hitTable, hitTableConnector, hitTest } from '../model/hit';
import { addTable, connect, foreignKeyIds, newSize, updateField } from '../model/operations';
import type { Diagram, Table } from '../model/types';
import { useStore } from '../store';
import { InlineEditor } from './InlineEditor';
import { EnumLine, LinkShape } from './LinkShape';
import { BoxFrame, ConnectorDot, DropHint, type Surface } from './surface';
import { TableShape } from './TableShape';
import { BLUE } from './theme';

const tableOf = (doc: Diagram, id: string) => doc.tables.find((t) => t.id === id)!;

function hintFor(table: Table, source: Table): string {
  if (table.kind === 'enum') return source.kind === 'enum' ? '' : 'Use this enum as the type';
  if (source.kind === 'enum') return 'Add a field of this type';
  return table.kind === 'table' && source.kind === 'table' ? 'Add foreign key here' : '';
}

/** Tables, views, enums and foreign keys. */
export function useDbSurface(): Surface {
  const { doc, tables: selected, relationship, view, editing } = useStore();
  const { commit, notify, edit, selectTables, selectRelationship } = useStore.getState();
  const links = useMemo(() => layoutLinks(doc), [doc.tables, doc.relationships]);
  const enumLinks = useMemo(() => (doc.showEnumLinks ? layoutEnumLinks(doc.tables) : []), [doc.tables, doc.showEnumLinks]);
  const foreignKeys = useMemo(() => foreignKeyIds(doc), [doc.relationships]);
  const lines = links.map((l) => ({ id: l.rel.id, points: l.route.points }));

  return {
    boxes: doc.tables,
    hitAt: (p) => hitTest(doc.tables, selected, p, view.zoom, { inside: hitTable, connector: hitTableConnector, lines }),
    lines,

    click: (hit) => {
      if (hit.kind !== 'row' || hit.part !== 'diamond') return;
      const field = tableOf(doc, hit.tableId).fields.find((f) => f.id === hit.fieldId)!;
      if (field.pk) notify('A primary key is always NOT NULL.');
      else commit((d) => updateField(d, hit.tableId, field.id, { nullable: !field.nullable }));
    },

    dropTarget: (p) => {
      for (const table of doc.tables.toReversed()) {
        const hit = hitTable(table, p);
        if (hit?.kind === 'row') return { tableId: hit.tableId, fieldId: hit.fieldId };
        if (hit) return { tableId: table.id };
      }
      return null;
    },

    connect: (from, to) => {
      const result = connect(doc, from, to);
      if ('error' in result) return notify(result.error);
      commit(result.doc);
      if (result.id) selectRelationship(result.id);
      else selectTables([result.tableId]);
    },

    doubleClick: (hit, p) => {
      if (!hit) {
        const at = { x: Math.round(p.x - newSize('table').width / 2), y: Math.round(p.y - HEADER_H / 2) };
        const result = addTable(doc, at);
        commit(result.doc);
        selectTables([result.id]);
        edit({ tableId: result.id, part: 'table' });
      } else if (hit.kind === 'header') {
        edit({ tableId: hit.tableId, part: 'table' });
      } else if (hit.kind === 'row' && hit.part !== 'diamond') {
        edit({ tableId: hit.tableId, fieldId: hit.fieldId, part: hit.part });
      }
    },

    draw: ({ hover, connecting }) => {
      const hoverRel = hover?.kind === 'relationship' ? hover.id : null;
      const lit = doc.relationships.find((r) => r.id === (relationship ?? hoverRel));
      const hoverTable = hover && 'tableId' in hover ? tableOf(doc, hover.tableId) : undefined;
      const hoverField =
        hover?.kind === 'row' || hover?.kind === 'connector' ? hover.fieldId : hoverTable?.kind === 'enum' ? '' : null;
      const target = connecting?.target;

      const tint = new Set([target?.fieldId, connecting?.from.fieldId, lit?.parentFieldId, lit?.childFieldId]);
      for (const table of doc.tables) for (const f of table.fields) if (f.enumId && selected.has(f.enumId)) tint.add(f.id);

      let draft: string | null = null;
      if (connecting) {
        const source = tableOf(doc, connecting.from.tableId);
        const y = fieldY(source, connecting.from.fieldId);
        if (target) {
          const into = tableOf(doc, target.tableId);
          const toY = target.fieldId ? fieldY(into, target.fieldId) : into.y + HEADER_H / 2;
          draft = roundedPath(route(source, y, into, toY).points);
        } else {
          const x = connecting.from.side === 1 ? source.x + source.width : source.x;
          draft = `M${x} ${y}L${connecting.to.x} ${connecting.to.y}`;
        }
      }

      return (
        <>
          {enumLinks.map((l) => (
            <EnumLine
              key={l.fieldId} link={l}
              active={selected.has(l.tableId) || selected.has(l.enumId) || hoverField === l.fieldId || hoverTable?.id === l.enumId}
            />
          ))}
          {links.map((link) => (
            <LinkShape key={link.rel.id} link={link} notation={doc.notation} active={link.rel.id === relationship || link.rel.id === hoverRel} />
          ))}
          {doc.tables.map((table) => (
            <BoxFrame key={table.id} box={table}>
              <TableShape
                table={table} foreignKeys={foreignKeys}
                highlight={table.fields.filter((f) => tint.has(f.id)).map((f) => f.id).join(' ')}
                highlightTable={target?.tableId === table.id && !target.fieldId}
              />
            </BoxFrame>
          ))}
          {hoverTable && hoverField !== null &&
            ([1, -1] as const).map((side) => (
              <ConnectorDot
                key={side} on={hover?.kind === 'connector' && hover.side === side}
                at={{
                  x: side === 1 ? hoverTable.x + hoverTable.width + CONNECTOR_OFFSET : hoverTable.x - CONNECTOR_OFFSET,
                  y: fieldY(hoverTable, hoverField),
                }}
              />
            ))}
          {draft && <path d={draft} fill="none" stroke={BLUE} strokeWidth={2} strokeDasharray="6 4" />}
          {connecting && target && !target.fieldId && (
            <DropHint box={tableOf(doc, target.tableId)} text={hintFor(tableOf(doc, target.tableId), tableOf(doc, connecting.from.tableId))} />
          )}
        </>
      );
    },

    overlay: editing && <InlineEditor key={`${editing.tableId}${editing.fieldId}${editing.part}`} editing={editing} />,
  };
}
