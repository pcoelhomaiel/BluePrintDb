import { memo } from 'react';
import {
  DIAMOND_RIGHT, HEADER_H, MORE_H, NAME_SIZE, RADIUS, ROW_H, TITLE_ICON, TITLE_SIZE, TYPE_SIZE, UNIQUE_TAG, nameX,
  rowTexts, showsUnique, typeRight, visibleRows,
} from '../model/geometry';
import { inkOn, outlineOf } from '../model/color';
import { textWidth, truncate } from '../model/text';
import type { Field, Table } from '../model/types';
import { Diamond, KindGlyph, RoleGlyph, type FieldRole } from './glyphs';
import { BLUE, INK, MUTED, PAPER, RULE } from './theme';

export function fieldRole(field: Field, foreignKeys: Set<string>): FieldRole {
  const fk = foreignKeys.has(field.id);
  if (field.pk) return fk ? 'pkfk' : 'pk';
  if (fk) return 'fk';
  return field.indexed ? 'index' : 'none';
}

function UniqueTag({ right, y }: { right: number; y: number }) {
  const { width, height } = UNIQUE_TAG;
  return (
    <>
      <rect x={right - width} y={y - height / 2} width={width} height={height} rx={3.5} fill={PAPER} stroke={MUTED} strokeWidth={0.9} />
      <text x={right - width / 2} y={y + 3.3} fontSize={9.5} fontWeight={700} fill={MUTED} textAnchor="middle">UQ</text>
    </>
  );
}

interface Props {
  table: Table;
  foreignKeys: Set<string>;
  /** Field ids to tint: ends of the selected relationship, or the drop target while connecting. */
  highlight?: string;
  highlightTable?: boolean;
}

/** One table, using only inline attributes so an exported SVG looks the same as the canvas. */
export const TableShape = memo(function TableShape({ table, foreignKeys, highlight = '', highlightTable }: Props) {
  const { x, y, width: w, height: h, fields } = table;
  const isTable = table.kind === 'table';
  const shown = visibleRows(table);
  const title = truncate(table.name, w - TITLE_ICON - 8 - 24, TITLE_SIZE, 700);
  const titleW = TITLE_ICON + 8 + textWidth(title, TITLE_SIZE, 700);
  const titleX = (w - titleW) / 2;
  const hidden = fields.length - shown;

  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx={RADIUS} fill={PAPER} />
      <path
        d={`M0 ${HEADER_H}V${RADIUS}A${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} 0H${w - RADIUS}A${RADIUS} ${RADIUS} 0 0 1 ${w} ${RADIUS}V${HEADER_H}Z`}
        fill={table.color}
      />
      <KindGlyph kind={table.kind} x={titleX} y={(HEADER_H - TITLE_ICON) / 2} size={TITLE_ICON} color={inkOn(table.color)} />
      <text x={titleX + TITLE_ICON + 8} y={HEADER_H / 2 + 5} fontSize={TITLE_SIZE} fontWeight={700} fill={inkOn(table.color)}>
        {title}
      </text>

      {fields.slice(0, shown).map((field, i) => {
        const top = HEADER_H + i * ROW_H;
        const mid = top + ROW_H / 2;
        const { name, type, typeW } = rowTexts(field, table);
        const last = i === fields.length - 1 && h <= HEADER_H + fields.length * ROW_H + 1;
        return (
          <g key={field.id}>
            {highlight.includes(field.id) && (
              <rect x={1} y={top} width={w - 2} height={ROW_H} rx={last ? RADIUS - 2 : 0} fill={BLUE} fillOpacity={0.13} />
            )}
            {isTable && <RoleGlyph role={fieldRole(field, foreignKeys)} x={8} y={mid - 10} />}
            <text x={nameX(table)} y={mid + 5} fontSize={NAME_SIZE} fill={INK}>{name}</text>
            <text x={w - typeRight(table)} y={mid + 4.5} fontSize={TYPE_SIZE} fill={MUTED} textAnchor="end">{type}</text>
            {showsUnique(table, field) && <UniqueTag right={w - typeRight(table) - typeW - UNIQUE_TAG.gap} y={mid} />}
            {isTable && <Diamond cx={w - DIAMOND_RIGHT} cy={mid} filled={!field.nullable} />}
            {!last && <path d={`M0 ${top + ROW_H}H${w}`} stroke={RULE} />}
          </g>
        );
      })}
      {hidden > 0 && (
        <text x={w / 2} y={h - MORE_H / 2 + 4} fontSize={TYPE_SIZE} fill={BLUE} textAnchor="middle">
          {`+${hidden} more`}
        </text>
      )}
      <rect
        width={w} height={h} rx={RADIUS} fill="none"
        stroke={highlightTable ? BLUE : outlineOf(table.color)} strokeWidth={2}
      />
    </g>
  );
});
