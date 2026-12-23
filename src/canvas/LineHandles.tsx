import { stretchMiddles, type Hit, type Line } from '../model/hit';
import { BLUE, PAPER } from './theme';

interface Props {
  line: Line;
  zoom: number;
  /** What the pointer is over on this line, if anything. It lights up to show what a drag would move. */
  hover: Extract<Hit, { id: string }> | null;
  isDragging: boolean;
}

/** Dots on the selected line: solid breaks, hollow places to add one, and square ends where they can slide. */
export function LineHandles({ line: { points, sides }, zoom, hover, isDragging }: Props) {
  const k = 1 / zoom;
  const last = points.length - 1;
  const isOver = (kind: Hit['kind'], index: number) => hover?.kind === kind && hover.index === index;
  const stretch = hover?.kind === 'relationship' && hover.index !== undefined && hover.index < last ? hover.index : null;
  return (
    <g stroke={BLUE} strokeWidth={1.5 * k}>
      {stretch !== null && (
        <path
          d={`M${points[stretch].x} ${points[stretch].y}L${points[stretch + 1].x} ${points[stretch + 1].y}`}
          strokeWidth={9 * k} strokeOpacity={0.22} strokeLinecap="round"
        />
      )}
      {/* Out of the way during a drag, when only the shape matters. */}
      {!isDragging && stretchMiddles(points, zoom).map(({ index, at }) => (
        <circle key={`m${index}`} cx={at.x} cy={at.y} r={(isOver('middle', index) ? 5.5 : 3.5) * k} fill={PAPER} />
      ))}
      {points.map((p, i) => {
        if (i > 0 && i < last) return <circle key={i} cx={p.x} cy={p.y} r={(isOver('break', i) ? 6.5 : 4.5) * k} fill={BLUE} />;
        const size = (isOver('end', i) ? 11 : 8) * k;
        return sides && <rect key={i} x={p.x - size / 2} y={p.y - size / 2} width={size} height={size} rx={2 * k} fill={PAPER} />;
      })}
    </g>
  );
}
