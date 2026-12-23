import { memo } from 'react';
import { inkOn, outlineOf, tint } from '../model/color';
import { TAB_H, TAB_SIZE, tabWidth } from '../model/packages';
import { truncate } from '../model/text';
import type { PackageBox } from '../model/umlTypes';

const R = 10;

/** A folder: a tab with the name, and a pale body that lets what is inside stand out. */
export const PackageShape = memo(function PackageShape({ box }: { box: PackageBox }) {
  const { width: w, height: h } = box;
  const tab = tabWidth(box);
  const fill = tint(box.color, 0.6);
  const stroke = { stroke: outlineOf(box.color), strokeWidth: 1.5, strokeLinejoin: 'round' as const };
  return (
    <g transform={`translate(${box.x} ${box.y})`}>
      <path d={`M0 ${TAB_H}V${R}A${R} ${R} 0 0 1 ${R} 0H${tab - 18}Q${tab - 13} 0 ${tab - 10.5} 5L${tab} ${TAB_H}Z`} fill={fill} {...stroke} />
      <path
        d={`M0 ${TAB_H}H${w - R}A${R} ${R} 0 0 1 ${w} ${TAB_H + R}V${h - R}A${R} ${R} 0 0 1 ${w - R} ${h}H${R}A${R} ${R} 0 0 1 0 ${h - R}Z`}
        fill={tint(box.color, 0.2)} {...stroke}
      />
      <text x={14} y={TAB_H / 2 + 5} fontSize={TAB_SIZE} fontWeight={700} fill={inkOn(fill)}>
        {truncate(box.name, tab - 34, TAB_SIZE, 700)}
      </text>
    </g>
  );
});
