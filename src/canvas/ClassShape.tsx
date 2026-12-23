import { memo } from 'react';
import { inkOn, outlineOf, tint } from '../model/color';
import { MORE_H, RADIUS, TITLE_SIZE, TYPE_SIZE } from '../model/geometry';
import { truncate } from '../model/text';
import {
  MEMBER_H, MEMBER_SIZE, MEMBER_X, MODIFIER_H, STEREOTYPE_SIZE, classHeader, classLayout, classTitle, memberLabel, modifiersOf, titleY,
} from '../model/umlGeometry';
import { CLASS_KINDS } from '../model/umlKinds';
import type { ClassBox } from '../model/umlTypes';
import { BLUE, INK } from './theme';

/** One class. Like tables, it uses only inline attributes so exports match the canvas. */
export const ClassShape = memo(function ClassShape({ box, highlight }: { box: ClassBox; highlight?: boolean }) {
  const { x, y, width: w, height: h } = box;
  const header = classHeader(box);
  const { rows, divider, hidden } = classLayout(box);
  const { stereotype } = CLASS_KINDS[box.kind];
  const modifiers = modifiersOf(box);
  const ink = inkOn(box.color);
  const outline = outlineOf(box.color);
  return (
    <g transform={`translate(${x} ${y})`}>
      {box.definition && <title>{box.definition}</title>}
      <rect width={w} height={h} rx={RADIUS} fill={tint(box.color, 0.07)} />
      <path
        d={`M0 ${header}V${RADIUS}A${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} 0H${w - RADIUS}A${RADIUS} ${RADIUS} 0 0 1 ${w} ${RADIUS}V${header}Z`}
        fill={box.color}
      />
      {stereotype && (
        <text x={w / 2} y={17} fontSize={STEREOTYPE_SIZE} fill={ink} textAnchor="middle">{`«${stereotype}»`}</text>
      )}
      <text
        x={w / 2} y={titleY(box)} fontSize={TITLE_SIZE} fontWeight={700} fill={ink} textAnchor="middle"
        fontStyle={box.kind === 'class' && box.isAbstract ? 'italic' : undefined}
      >
        {truncate(classTitle(box), w - 24, TITLE_SIZE, 700)}
      </text>
      {modifiers.map((text, i) => (
        <text key={text} x={w / 2} y={titleY(box) + 15 + i * MODIFIER_H} fontSize={STEREOTYPE_SIZE} fill={ink} textAnchor="middle">{text}</text>
      ))}

      {divider !== null && <path d={`M0 ${divider}H${w}`} stroke={outline} />}
      {rows.map(({ member, section, top }) => (
        <text
          key={member.id} x={MEMBER_X} y={top + MEMBER_H / 2 + 4.5} fontSize={MEMBER_SIZE} fill={INK}
          fontStyle={member.isAbstract ? 'italic' : undefined} textDecoration={member.isStatic ? 'underline' : undefined}
        >
          {member.definition && <title>{member.definition}</title>}
          {truncate(memberLabel(member, section, box.kind === 'enumeration' && section === 'attributes'), w - MEMBER_X * 2, MEMBER_SIZE)}
        </text>
      ))}
      {hidden > 0 && (
        <text x={w / 2} y={h - MORE_H / 2 + 4} fontSize={TYPE_SIZE} fill={BLUE} textAnchor="middle">{`+${hidden} more`}</text>
      )}
      <rect width={w} height={h} rx={RADIUS} fill="none" stroke={highlight ? BLUE : outline} strokeWidth={2} />
    </g>
  );
});
