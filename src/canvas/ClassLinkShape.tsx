import { angleFrom, middleOf } from '../model/bends';
import type { Cardinality } from '../model/cardinality';
import { roundedPath } from '../model/geometry';
import { textWidth } from '../model/text';
import type { Notation, Point } from '../model/types';
import { AWAY, type BoxSide, type ClassRoute } from '../model/umlGeometry';
import { LINK_KINDS } from '../model/umlKinds';
import type { LinkEnd, LinkKind } from '../model/umlTypes';
import { CrowsFoot } from './LinkShape';
import { BLUE, INK, PAPER } from './theme';

type Tip = 'none' | 'arrow' | 'triangle' | 'diamond' | 'filled-diamond';

/** Drawn pointing along +x, away from the class, with the tip on its edge. */
const TIPS: Record<Tip, { d: string; length: number; fill: 'none' | 'paper' | 'ink' }> = {
  none: { d: '', length: 0, fill: 'none' },
  arrow: { d: 'M12 -6.5L0 0L12 6.5', length: 12, fill: 'none' },
  triangle: { d: 'M0 0L15 -8.5V8.5Z', length: 15, fill: 'paper' },
  diamond: { d: 'M0 0L10 -6L20 0L10 6Z', length: 20, fill: 'paper' },
  'filled-diamond': { d: 'M0 0L10 -6L20 0L10 6Z', length: 20, fill: 'ink' },
};

export const isDashed = (kind: LinkKind) => kind === 'realization' || kind === 'dependency';

export function tipsOf(kind: LinkKind, from?: LinkEnd, to?: LinkEnd): [Tip, Tip] {
  const arrow = (end?: LinkEnd): Tip => (end?.navigable ? 'arrow' : 'none');
  if (kind === 'aggregation') return ['diamond', arrow(to)];
  if (kind === 'composition') return ['filled-diamond', arrow(to)];
  if (kind === 'dependency') return ['none', 'arrow'];
  if (kind === 'association') return [arrow(from), arrow(to)];
  return ['none', 'triangle'];
}

function TipShape({ at, next, tip, color }: { at: Point; next: Point; tip: Tip; color: string }) {
  const { d, fill } = TIPS[tip];
  if (!d) return null;
  return (
    <path
      d={d} transform={`translate(${at.x} ${at.y}) rotate(${angleFrom(at, next)})`} stroke={color} strokeWidth={1.4}
      strokeLinejoin="round" fill={fill === 'ink' ? color : fill === 'paper' ? PAPER : 'none'}
    />
  );
}

/** Reads "1", "0..1", "*" or "2..5". Null when it is not a multiplicity. `isExact` is false when a symbol cannot say it all. */
function readMultiplicity(text: string): { card: Cardinality; isExact: boolean } | null {
  const found = /^\s*(\d+|\*|n)\s*(?:\.\.\s*(\d+|\*|n)\s*)?$/i.exec(text);
  if (!found) return null;
  const [low, high] = [found[1], found[2] ?? found[1]];
  const isMany = (v: string) => !/^\d+$/.test(v);
  const min = isMany(low) ? 0 : Number(low);
  const max = isMany(high) ? Infinity : Number(high);
  return { card: { min: min ? 1 : 0, max: max > 1 ? 'N' : 1 }, isExact: min <= 1 && (max === 1 || max === Infinity) };
}

/** Multiplicity on one side of the line, role on the other, clear of the tip. */
function EndText({ at, next, side, tip, end, color, notation }: {
  at: Point; next: Point; side: BoxSide; tip: Tip; end: LinkEnd; color: string; notation: Notation;
}) {
  const away = AWAY[side];
  const symbol = notation === 'crowsfoot' ? readMultiplicity(end.multiplicity) : null;
  const gap = TIPS[tip].length + 6;
  const flat = away.y === 0;
  const place = (first: boolean) =>
    flat
      ? { x: at.x + away.x * gap, y: at.y + (first ? -6 : 15), textAnchor: away.x > 0 ? ('start' as const) : ('end' as const) }
      : { x: at.x + (first ? 7 : -7), y: at.y + away.y * gap + (away.y > 0 ? 9 : 0), textAnchor: first ? ('start' as const) : ('end' as const) };
  return (
    <>
      {symbol && <CrowsFoot at={at} next={next} card={symbol.card} color={color} gap={TIPS[tip].length} />}
      {end.multiplicity && !symbol?.isExact && <text {...place(true)} fontSize={12} fontWeight={700} fill={color}>{end.multiplicity}</text>}
      {end.role && <text {...place(false)} fontSize={12} fill={color}>{end.role}</text>}
    </>
  );
}

export function ClassLinkShape({ route, notation, active = false }: { route: ClassRoute; notation: Notation; active?: boolean }) {
  const { link, points, fromSide, toSide } = route;
  const color = active ? BLUE : INK;
  const [fromTip, toTip] = tipsOf(link.kind, link.from, link.to);
  const [start, stop] = [points[0], points[points.length - 1]];
  const [second, beforeLast] = [points[1], points[points.length - 2]];
  const mid = middleOf(points);
  const labelW = link.name ? textWidth(link.name, 12) + 10 : 0;
  const showEnds = LINK_KINDS[link.kind].ends;
  return (
    <g>
      <path
        d={roundedPath(points)} fill="none" stroke={color} strokeWidth={active ? 2 : 1.4}
        strokeDasharray={isDashed(link.kind) ? '7 5' : undefined}
      />
      <TipShape at={start} next={second} tip={fromTip} color={color} />
      <TipShape at={stop} next={beforeLast} tip={toTip} color={color} />
      {showEnds && <EndText at={start} next={second} side={fromSide} tip={fromTip} end={link.from} color={color} notation={notation} />}
      {showEnds && <EndText at={stop} next={beforeLast} side={toSide} tip={toTip} end={link.to} color={color} notation={notation} />}
      {link.name && (
        <>
          <rect x={mid.x - labelW / 2} y={mid.y - 9} width={labelW} height={18} rx={4} fill={PAPER} />
          <text x={mid.x} y={mid.y + 4} fontSize={12} fill={color} textAnchor="middle">{link.name}</text>
        </>
      )}
    </g>
  );
}

/** A sample of one kind of line, for buttons. */
export function LinkGlyph({ kind }: { kind: LinkKind }) {
  const [from, to] = tipsOf(kind);
  return (
    <svg width={44} height={16} viewBox="0 0 50 18" aria-hidden>
      <path d="M1 9H49" stroke={INK} strokeWidth={1.5} strokeDasharray={isDashed(kind) ? '6 4' : undefined} />
      <TipShape at={{ x: 1, y: 9 }} next={{ x: 49, y: 9 }} tip={from} color={INK} />
      <TipShape at={{ x: 49, y: 9 }} next={{ x: 1, y: 9 }} tip={to} color={INK} />
    </svg>
  );
}
