import { useRef, type PointerEvent } from 'react';

interface Props {
  name: string;
  onGrab: (e: PointerEvent) => void;
  onNudge: (by: 1 | -1) => void;
}

/** The handle that reorders a row, by dragging or with the arrow keys. */
export function Grip({ name, onGrab, onNudge }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={button} className="grip" aria-label={`Move ${name}`} title="Drag to reorder, or use the arrow keys"
      onPointerDown={onGrab}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        onNudge(by);
        requestAnimationFrame(() => button.current?.focus()); // moving a row in the page can drop its focus
      }}
    >
      <svg width={10} height={16} aria-hidden>
        <path d="M3 3h.01M7 3h.01M3 8h.01M7 8h.01M3 13h.01M7 13h.01" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
      </svg>
    </button>
  );
}
