import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  addBreak, axisBetween, moveBreak, moveStart, moveStretch, nearestStretch, pullStep, removeBreak, tidy, type Pull, type Reshaped,
} from '../model/bends';
import { rectFrom } from '../model/geometry';
import { hitHandle, hitLine, type Hit, type Line } from '../model/hit';
import { boxesWithin, fitBoxes, moveBoxes, resizeBox, shapeLine } from '../model/operations';
import { withContents } from '../model/packages';
import { MONO } from '../model/text';
import type { Box, Point } from '../model/types';
import type { BoxSide } from '../model/umlGeometry';
import { useStore } from '../store';
import { LineHandles } from './LineHandles';
import type { ConnectorHit, Surface } from './surface';
import { BLUE } from './theme';
import { useShortcuts } from './useShortcuts';

type Gesture =
  | { kind: 'pan'; from: Point; view: Point }
  | { kind: 'move'; from: Point; hit: Hit; origins: Map<string, Point>; moved: boolean; additive: boolean }
  | { kind: 'resize'; from: Point; start: Box; hit: Hit & { kind: 'resize' } }
  | { kind: 'reshape'; from: Point; line: Line; hit: LineHit; result: Reshaped | null }
  | { kind: 'connect'; from: ConnectorHit; to: Point; moved: boolean }
  | { kind: 'marquee'; from: Point; to: Point; base: Set<string> };

/** A place to grab a line: one of its handles, or anywhere along it. */
type LineHit = Extract<Hit, { id: string }>;

const tableIdOf = (hit: Hit | null) => (hit && 'tableId' in hit ? hit.tableId : null);

function cursorFor(hit: Hit | null): string {
  if (!hit) return 'default';
  if (hit.kind === 'resize') {
    const { left, right, top, bottom } = hit.edges;
    if ((left && top) || (right && bottom)) return 'nwse-resize';
    if ((right && top) || (left && bottom)) return 'nesw-resize';
    return left || right ? 'ew-resize' : 'ns-resize';
  }
  if (hit.kind === 'connector') return 'crosshair';
  if (hit.kind === 'middle') return 'copy';
  if (hit.kind === 'relationship' && hit.axis) return hit.axis === 'y' ? 'ns-resize' : 'ew-resize';
  if (hit.kind === 'relationship' || hit.kind === 'more') return 'pointer';
  if (hit.kind === 'row' && hit.part === 'diamond') return 'pointer';
  return 'move';
}

/** An end that is being dragged may change sides; the others stay on theirs. */
const sidesAfter = ({ sides }: Line, hit: LineHit): Line['sides'] | [BoxSide?, BoxSide?] =>
  sides && hit.kind === 'end' ? (hit.index ? [sides[0], undefined] : [undefined, sides[1]]) : sides;

/** Pointer and wheel handling for any diagram. What is drawn, hit and connected comes from the surface. */
export function Canvas({ surface, children }: { surface: Surface; children?: ReactNode }) {
  const { tables: selected, relationship, view } = useStore();
  const { boxes, lines } = surface;
  const selectedLine = lines.find((l) => l.id === relationship);
  /** The handles of the selected line come before everything, since they can lie over a box. */
  const hitAt = (p: Point): Hit | null => {
    const hit = (selectedLine && hitHandle(selectedLine, p, view.zoom)) ?? surface.hitAt(p);
    if (!selectedLine || hit?.kind !== 'relationship' || hit.id !== selectedLine.id) return hit;
    const { points } = selectedLine;
    const { index } = nearestStretch(points, p);
    return { ...hit, index, axis: axisBetween(points[index], points[index + 1]) };
  };
  const store = useStore.getState;
  const svg = useRef<SVGSVGElement>(null);
  const [gesture, setGestureState] = useState<Gesture | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [hover, setHover] = useState<Hit | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);

  const setGesture = (g: Gesture | null) => {
    gestureRef.current = g;
    setGestureState(g);
  };

  const toScreen = (e: { clientX: number; clientY: number }): Point => {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toWorld = (e: { clientX: number; clientY: number }): Point => {
    const p = toScreen(e);
    const v = store().view;
    return { x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom };
  };

  const cancelGesture = () => {
    const g = gestureRef.current;
    if (!g) return false;
    if ((g.kind === 'move' && g.moved) || (g.kind === 'reshape' && g.result) || g.kind === 'resize') store().cancelBatch();
    setGesture(null);
    return true;
  };
  useShortcuts({ cancelGesture, isBusy: () => gestureRef.current !== null, setSpaceDown });

  // Keep the canvas size in the store, and frame the diagram the first time it is known.
  useLayoutEffect(() => {
    const el = svg.current!;
    let first = true;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      useStore.setState({ canvas: { width, height } });
      if (first && width) {
        first = false;
        store().showAll();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // React attaches wheel listeners as passive, which cannot stop the browser's own zoom.
  useEffect(() => {
    const el = svg.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { view: v, setView, zoomTo, editing: open, edit } = store();
      if (open) edit(null);
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) {
        const dy = e.deltaY * unit;
        const speed = Math.abs(dy) < 40 ? 0.01 : 0.002; // trackpad pinch sends small deltas
        zoomTo(v.zoom * Math.exp(-dy * speed), toScreen(e));
      } else {
        const sideways = e.shiftKey && !e.deltaX;
        const dx = (sideways ? e.deltaY : e.deltaX) * unit;
        const dy = (sideways ? 0 : e.deltaY) * unit;
        setView({ ...v, x: v.x - dx, y: v.y - dy });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (e: PointerEvent) => {
    if (gestureRef.current) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const p = toWorld(e);
    const hit = hitAt(p);
    const touchPan = e.pointerType === 'touch' && !hit;
    if (e.button === 1 || (e.button === 0 && (spaceDown || touchPan))) {
      e.preventDefault();
      if (touchPan) store().clearSelection();
      svg.current!.setPointerCapture(e.pointerId);
      setGesture({ kind: 'pan', from: { x: e.clientX, y: e.clientY }, view });
      return;
    }
    if (e.button !== 0) return;
    svg.current!.setPointerCapture(e.pointerId);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;

    if (!hit) {
      const base = additive ? new Set(selected) : new Set<string>();
      if (!additive) store().clearSelection();
      setGesture({ kind: 'marquee', from: p, to: p, base });
    } else if ('id' in hit) {
      if (hit.kind === 'relationship') store().selectRelationship(hit.id);
      store().endBatch();
      setGesture({ kind: 'reshape', from: p, line: lines.find((l) => l.id === hit.id)!, hit, result: null });
    } else if (hit.kind === 'connector') {
      setGesture({ kind: 'connect', from: hit, to: p, moved: false });
    } else if (hit.kind === 'resize') {
      store().endBatch();
      setGesture({ kind: 'resize', from: p, start: boxes.find((t) => t.id === hit.tableId)!, hit });
    } else {
      let ids = selected;
      if (additive) {
        ids = new Set(selected);
        if (!ids.delete(hit.tableId)) ids.add(hit.tableId);
        store().selectTables(ids);
      } else if (!selected.has(hit.tableId)) {
        ids = new Set([hit.tableId]);
        store().selectTables(ids);
      }
      const moving = withContents(store().doc, ids); // a package takes what is in it along
      const origins = new Map(boxes.filter((t) => moving.has(t.id)).map((t) => [t.id, { x: t.x, y: t.y }]));
      store().endBatch();
      setGesture({ kind: 'move', from: p, hit, origins, moved: false, additive });
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const g = gestureRef.current;
    const p = toWorld(e);
    if (!g) {
      const next = hitAt(p);
      if (JSON.stringify(next) !== JSON.stringify(hover)) setHover(next);
      return;
    }
    const delta = 'from' in g && 'x' in g.from ? { x: p.x - g.from.x, y: p.y - g.from.y } : { x: 0, y: 0 };
    const far = Math.hypot(delta.x, delta.y) * view.zoom > 3;
    switch (g.kind) {
      case 'pan':
        store().setView({ ...view, x: g.view.x + e.clientX - g.from.x, y: g.view.y + e.clientY - g.from.y });
        break;
      case 'move': {
        if (!g.moved && !far) return;
        if (!g.moved) setGesture({ ...g, moved: true });
        const to = new Map(
          [...g.origins].map(([id, o]) => [id, { x: Math.round(o.x + delta.x), y: Math.round(o.y + delta.y) }]),
        );
        store().commit((d) => moveBoxes(d, to), 'gesture');
        break;
      }
      case 'resize': {
        const whole = { x: Math.round(delta.x), y: Math.round(delta.y) };
        store().commit((d) => resizeBox(d, g.start, g.hit.edges, whole), 'gesture');
        break;
      }
      case 'reshape': {
        if (!g.result && !far) return;
        const result = reshape(g.line, g.hit, g.from, p, {
          reach: e.altKey ? 0 : 8 / view.zoom, isFree: e.altKey, canSlide: g.line.sides !== undefined,
        });
        setGesture({ ...g, result });
        store().commit((d) => shapeLine(d, g.line.id, result.points, sidesAfter(g.line, g.hit)), 'gesture');
        break;
      }
      case 'connect':
        setGesture({ ...g, to: p, moved: true });
        break;
      case 'marquee': {
        setGesture({ ...g, to: p });
        store().selectTables([...g.base, ...boxesWithin(store().doc, rectFrom(g.from, p))]);
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    const g = gestureRef.current;
    if (!g) return;
    setGesture(null);
    const p = toWorld(e);
    if (g.kind === 'move' && !g.moved && !g.additive) {
      const { hit } = g;
      const id = tableIdOf(hit)!;
      if (selected.size > 1) store().selectTables([id]);
      if (hit.kind === 'more') store().commit((d) => fitBoxes(d, [id]));
      surface.click(hit);
    }
    if (g.kind === 'reshape' && g.result) {
      const points = tidy(g.result);
      store().commit((d) => shapeLine(d, g.line.id, points, sidesAfter(g.line, g.hit)), 'gesture');
    }
    if (g.kind === 'connect') {
      if (!g.moved) {
        const under = hitLine(lines, p, view.zoom);
        if (under) store().selectRelationship(under);
        return;
      }
      const target = surface.dropTarget(p);
      if (target) surface.connect(g.from, target);
    }
    store().endBatch();
  };

  const onDoubleClick = (e: { clientX: number; clientY: number; button: number }) => {
    if (e.button !== 0) return;
    const p = toWorld(e);
    const hit = hitAt(p);
    if (hit && 'id' in hit) {
      // On a break: remove it. Anywhere else on the line: add one there.
      const line = lines.find((l) => l.id === hit.id)!;
      const { index, at } = nearestStretch(line.points, p);
      const points = hit.kind === 'break' ? removeBreak(line.points, hit.index) : addBreak(line.points, index, at);
      if (hit.kind !== 'end') store().commit((d) => shapeLine(d, line.id, points, line.sides));
    } else if (hit?.kind === 'resize') store().commit((d) => fitBoxes(d, [hit.tableId]));
    else surface.doubleClick(hit, p);
  };

  /** Where dragging a line from `from` to `to` leaves it. Always worked out from how it was when the drag began. */
  const reshape = ({ id, points }: Line, hit: LineHit, from: Point, to: Point, pull: Pull): Reshaped => {
    if (hit.kind === 'break') return moveBreak(points, hit.index, to, pull);
    if (hit.kind === 'middle') return pullStep(points, hit.index, to, pull);
    if (hit.kind === 'relationship') {
      const { index, at } = nearestStretch(points, from);
      return moveStretch(points, index, at, to, pull);
    }
    const link = store().doc.links.find((l) => l.id === id)!;
    const box = boxes.find((b) => b.id === (hit.index ? link.to : link.from).classId)!;
    if (!hit.index) return moveStart(points, box, to, pull.reach);
    const flipped = moveStart(points.toReversed(), box, to, pull.reach);
    return { points: flipped.points.reverse(), moved: flipped.moved.map((i) => points.length - 1 - i) };
  };

  // ---------- derived drawing state ----------

  const connecting = gesture?.kind === 'connect' && gesture.moved ? gesture : null;
  const target = connecting && surface.dropTarget(connecting.to);
  const spacing = 20 * view.zoom * (view.zoom < 0.5 ? 2 : 1);
  const cursor =
    gesture?.kind === 'pan' ? 'grabbing' : spaceDown ? 'grab' : gesture?.kind === 'connect' ? 'crosshair'
      : gesture?.kind === 'marquee' ? 'default' : gesture?.kind === 'resize' ? cursorFor(gesture.hit) : gesture?.kind === 'reshape' && gesture.result ? 'move' : cursorFor(hover);
  const k = 1 / view.zoom;

  return (
    <div className="canvas">
      <svg
        ref={svg}
        role="application"
        aria-label="Diagram canvas"
        style={{ cursor }}
        fontFamily={MONO}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => cancelGesture()}
        onPointerLeave={() => !gestureRef.current && setHover(null)}
        onDoubleClick={onDoubleClick}
      >
        <pattern id="dots" width={spacing} height={spacing} x={view.x % spacing} y={view.y % spacing} patternUnits="userSpaceOnUse">
          <circle cx={1.5} cy={1.5} r={1.2} fill="#e3e6ea" />
        </pattern>
        <rect width="100%" height="100%" fill="url(#dots)" />

        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {surface.draw({ hover: gesture ? null : hover, connecting: connecting && { from: connecting.from, to: connecting.to, target } })}
          {selectedLine && (
            <LineHandles
              line={selectedLine} zoom={view.zoom} isDragging={gesture?.kind === 'reshape' && gesture.result !== null}
              hover={!gesture && hover && 'id' in hover && hover.id === selectedLine.id ? hover : null}
            />
          )}
          {gesture?.kind === 'marquee' && (
            <rect {...rectFrom(gesture.from, gesture.to)} fill={BLUE} fillOpacity={0.08} stroke={BLUE} strokeWidth={k} />
          )}
        </g>
      </svg>
      {surface.overlay}
      {children}
    </div>
  );
}
