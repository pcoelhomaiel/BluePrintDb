import { angleFrom, middleOf } from '../model/bends';
import { numericLabel, type Cardinality } from '../model/cardinality';
import { roundedPath, type EnumLink, type Link, type Side } from '../model/geometry';
import { textWidth } from '../model/text';
import type { Notation, Point } from '../model/types';
import { BLUE, ENUM_LINE, INK, PAPER } from './theme';

/** Drawn from `at` in the direction the line leaves, `gap` further along when something else is there first. */
export function CrowsFoot({ at, next, card, color, gap = 0 }: { at: Point; next: Point; card: Cardinality; color: string; gap?: number }) {
  const tick = (x: number) => `M${x} -6V6`;
  // Lone tick at 13 for "one"; anything optional gets a circle on the outside.
  const many = card.max === 'N';
  let d = '';
  if (many) d = 'M13 0L0 -7M13 0L0 7';
  if (many && card.min === 1) d += tick(18);
  if (!many) d = tick(card.min === 1 ? 13 : 9);
  return (
    <g transform={`translate(${at.x} ${at.y}) rotate(${angleFrom(at, next)}) translate(${gap} 0)`}>
      <path d={d} stroke={color} strokeWidth={1.4} fill="none" />
      {card.min === 0 && <circle cx={many ? 17.5 : 17} r={4.5} fill={PAPER} stroke={color} strokeWidth={1.4} />}
    </g>
  );
}

function Numeric({ at, side, card, color }: { at: Point; side: Side; card: Cardinality; color: string }) {
  return (
    <text
      x={at.x + side * 7} y={at.y - 6} fontSize={12} fontWeight={700} fill={color}
      textAnchor={side === 1 ? 'start' : 'end'}
    >
      {numericLabel(card)}
    </text>
  );
}

export function LinkShape({ link, notation, active = false }: { link: Link; notation: Notation; active?: boolean }) {
  const { route, parentEnd, childEnd, rel } = link;
  const color = active ? BLUE : INK;
  const { points } = route;
  const mid = middleOf(points);
  const last = points.length - 1;
  const labelW = rel.name ? textWidth(rel.name, 12) + 10 : 0;
  return (
    <g>
      <path d={roundedPath(points)} fill="none" stroke={color} strokeWidth={active ? 2 : 1.4} />
      {notation === 'crowsfoot' ? (
        <>
          <CrowsFoot at={points[0]} next={points[1]} card={parentEnd} color={color} />
          <CrowsFoot at={points[last]} next={points[last - 1]} card={childEnd} color={color} />
        </>
      ) : (
        <>
          <Numeric at={points[0]} side={route.fromSide} card={parentEnd} color={color} />
          <Numeric at={points[last]} side={route.toSide} card={childEnd} color={color} />
        </>
      )}
      {rel.name && (
        <>
          <rect x={mid.x - labelW / 2} y={mid.y - 9} width={labelW} height={18} rx={4} fill={PAPER} />
          <text x={mid.x} y={mid.y + 4} fontSize={12} fill={color} textAnchor="middle">{rel.name}</text>
        </>
      )}
    </g>
  );
}

/** A field using an enum. Lighter than a relationship, since it is not one. */
export function EnumLine({ link, active = false }: { link: EnumLink; active?: boolean }) {
  return (
    <path
      d={roundedPath(link.route.points)} fill="none" stroke={active ? BLUE : ENUM_LINE}
      strokeWidth={active ? 1.8 : 1.3} strokeDasharray="5 4"
    />
  );
}
