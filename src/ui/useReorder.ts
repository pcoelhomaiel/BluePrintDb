import { useRef, useState, type PointerEvent } from 'react';
import { useStore } from '../store';

/** Drag to reorder a list whose items carry `data-id`. Items swap as the pointer passes them; a drag is one undo step. */
export function useReorder(move: (id: string, to: number) => void, onStart?: () => void) {
  const list = useRef<HTMLUListElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const grab = (e: PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onStart?.();
    setDragging(id);
    useStore.getState().endBatch();
    const onMove = (to: globalThis.PointerEvent) => {
      const others = [...list.current!.children].filter((li) => (li as HTMLElement).dataset.id !== id);
      const passed = others.filter((li) => {
        const r = li.getBoundingClientRect();
        return to.clientY > r.top + r.height / 2;
      });
      move(id, passed.length);
    };
    const stop = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      setDragging(null);
      useStore.getState().endBatch();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };
  return { list, dragging, grab };
}
