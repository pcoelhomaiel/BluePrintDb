import { useEffect } from 'react';
import { boxesOf, deleteBoxes, deleteLine, duplicateBoxes, moveBoxes } from '../model/operations';
import { withContents } from '../model/packages';
import type { DiagramType } from '../model/types';
import { useStore } from '../store';
import { createBox, openFile, saveDiagram, type BoxKind } from '../ui/actions';

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

export const CREATE_KEYS: Record<DiagramType, Record<string, BoxKind>> = {
  db: { t: 'table', v: 'view', e: 'enum' },
  class: { p: 'package', c: 'class', i: 'interface', e: 'enumeration', s: 'struct', d: 'delegate' },
};

interface Options {
  cancelGesture: () => boolean;
  isBusy: () => boolean;
  setSpaceDown: (down: boolean) => void;
}

export function useShortcuts({ cancelGesture, isBusy, setSpaceDown }: Options) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (useStore.getState().dialog) return;
      const el = e.target as HTMLElement;
      const typing = el.matches('input, textarea, select');
      const s = useStore.getState();
      const key = e.key.toLowerCase();
      const run = (action: () => unknown) => {
        e.preventDefault();
        action();
      };

      if (e.ctrlKey || e.metaKey) {
        if (key === 's') return run(saveDiagram);
        if (key === 'o') return run(openFile);
        if (isBusy()) return;
        if (key === 'z') return run(e.shiftKey ? s.redo : s.undo);
        if (key === 'y') return run(s.redo);
        if (typing) return;
        if (key === 'a') return run(() => s.selectTables(boxesOf(s.doc).map((b) => b.id)));
        if (key === 'd') return run(duplicateSelected);
        return;
      }
      if (typing || e.altKey) return;
      if (e.key === 'Escape') {
        if (!cancelGesture()) s.clearSelection();
        return;
      }
      if (isBusy()) return;
      if (e.key === 'Delete' || e.key === 'Backspace') return run(deleteSelected);
      if (e.key === ' ' && !el.closest('button, a')) return run(() => setSpaceDown(true));
      const kind = CREATE_KEYS[s.doc.type][key];
      if (kind) return run(() => createBox(kind));
      if (key === '0') return run(s.showAll);
      if (e.key === '+' || e.key === '=') return run(() => s.zoomTo(s.view.zoom * 1.2));
      if (e.key === '-') return run(() => s.zoomTo(s.view.zoom / 1.2));
      const arrow = ARROWS[e.key];
      if (arrow && s.tables.size) {
        const step = e.shiftKey ? 10 : 1;
        const moving = withContents(s.doc, s.tables);
        const to = new Map(
          boxesOf(s.doc).filter((t) => moving.has(t.id))
            .map((t) => [t.id, { x: t.x + arrow[0] * step, y: t.y + arrow[1] * step }]),
        );
        return run(() => s.commit((d) => moveBoxes(d, to), 'nudge'));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => e.key === ' ' && setSpaceDown(false);
    const onBlur = () => setSpaceDown(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
}

export function deleteSelected() {
  const s = useStore.getState();
  if (s.tables.size) s.commit((d) => deleteBoxes(d, s.tables));
  else if (s.relationship) s.commit((d) => deleteLine(d, s.relationship!));
  else return;
  s.clearSelection();
}

export function duplicateSelected() {
  const s = useStore.getState();
  if (!s.tables.size) return;
  const result = duplicateBoxes(s.doc, s.tables);
  s.commit(result.doc);
  s.selectTables(result.ids);
}
