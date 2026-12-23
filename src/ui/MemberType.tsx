import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { KindGlyph } from '../canvas/glyphs';
import { memberTypeOptions } from '../model/umlDataTypes';
import { useStore } from '../store';

interface Props {
  value: string;
  label: string;
  /** Return types also offer void and Task. */
  isReturn: boolean;
  onCommit: (type: string) => void;
  onEnter: () => void;
}

const LIST_HEIGHT = 280;

/** A data type: any text is allowed, with suggestions from the usual types and the classes in the diagram. */
export function MemberType({ value, label, isReturn, onCommit, onEnter }: Props) {
  const doc = useStore((s) => s.doc);
  const [typed, setTyped] = useState<string | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);
  /** -1 keeps what was typed. */
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const options = box ? memberTypeOptions(doc, typed ?? '', isReturn) : [];
  const isOpen = box !== null && options.length > 0;

  const show = () => {
    setBox(input.current!.getBoundingClientRect());
    setActive(-1);
  };
  const close = () => {
    setBox(null);
    setTyped(null);
  };
  const save = (type: string | null) => {
    if (type !== null && type.trim() !== value) onCommit(type.trim());
    close();
  };

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(() => {
    if (!isOpen) return;
    const hide = (e: Event) => !list.current?.contains(e.target as Node) && setBox(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [isOpen]);

  const above = box && box.bottom + LIST_HEIGHT > innerHeight && box.top > innerHeight - box.bottom;
  const width = Math.max(box?.width ?? 0, 230);
  return (
    <>
      <input
        ref={input} type="text" className="mono type" role="combobox" aria-expanded={isOpen} aria-autocomplete="list"
        aria-label={label} title={value} placeholder={isReturn ? 'void' : 'type'} autoComplete="off" spellCheck={false}
        value={typed ?? value}
        onFocus={(e) => {
          e.currentTarget.select();
          show();
        }}
        onClick={() => !box && show()}
        onChange={(e) => {
          setTyped(e.target.value);
          show();
        }}
        onBlur={() => save(typed)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!isOpen) return show();
            const count = options.length + 1; // one more for "keep what was typed"
            setActive(((active + 1 + (e.key === 'ArrowDown' ? 1 : -1) + count) % count) - 1);
          } else if (e.key === 'Enter') {
            const picked = options[active];
            save(picked ? picked.value : typed);
            if (!picked) onEnter();
          } else if (e.key === 'Tab') {
            if (options[active]) save(options[active].value);
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
      />
      {isOpen && createPortal(
        <ul
          ref={list} role="listbox" className="type-list"
          style={{
            width, maxHeight: LIST_HEIGHT, left: Math.max(8, Math.min(box.left, innerWidth - width - 8)),
            ...(above ? { bottom: innerHeight - box.top + 4 } : { top: box.bottom + 4 }),
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((o, i) => (
            <li
              key={o.value} role="option" aria-selected={i === active}
              onPointerMove={() => i !== active && setActive(i)} onClick={() => save(o.value)}
            >
              <span className="slot">{o.kind && <svg width={14} height={14}><KindGlyph kind={o.kind} size={14} /></svg>}</span>
              <span className="grow mono">{o.value}</span>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  );
}
