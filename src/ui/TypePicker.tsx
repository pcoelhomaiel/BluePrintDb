import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { KindGlyph } from '../canvas/glyphs';
import { typeOptions, type TypeOption } from '../model/dataTypes';
import { createEnumFor, setFieldType } from '../model/operations';
import type { Field } from '../model/types';
import { useStore } from '../store';

interface Props {
  tableId: string;
  field: Field;
  className?: string;
  style?: CSSProperties;
  autoFocus?: boolean;
  /** Enter while the list is closed. */
  onEnter?: () => void;
  /** The box was left: 0 when done, 1 or -1 when tabbing on or back. Handling it takes over the Tab key. */
  onLeave?: (step: 0 | 1 | -1) => void;
}

const LIST_HEIGHT = 280;

const describe = (o: TypeOption) =>
  o.kind === 'add' ? `Add type ${o.value}` : o.kind === 'create-enum' ? `Create enum ${o.value}` : o.value;

export function TypePicker({ tableId, field, className, style, autoFocus, onEnter, onLeave }: Props) {
  const doc = useStore((s) => s.doc);
  const custom = useStore((s) => s.customTypes);
  const { commit, addCustomType, removeCustomType } = useStore.getState();
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const left = useRef(false);

  const options = useMemo(() => typeOptions(doc, custom, typed ?? ''), [doc, custom, typed]);
  const listId = `types-${field.id}`;

  const show = () => {
    setBox(input.current!.getBoundingClientRect());
    setActive(typed === null ? Math.max(0, options.findIndex((o) => isCurrent(o))) : 0);
    setOpen(true);
  };
  const isCurrent = (o: TypeOption) => (o.kind === 'enum' ? o.enumId === field.enumId : !field.enumId && o.value === field.type);
  const close = () => {
    setOpen(false);
    setTyped(null);
  };
  const leave = (step: 0 | 1 | -1) => {
    if (left.current) return;
    left.current = onLeave !== undefined;
    onLeave?.(step);
  };

  const choose = (o: TypeOption) => {
    if (o.kind === 'create-enum') commit((d) => createEnumFor(d, tableId, field.id, o.value).doc);
    else if (!isCurrent(o)) {
      if (o.kind === 'add') addCustomType(o.value);
      commit((d) => setFieldType(d, tableId, field.id, o.value, o.kind === 'enum' ? o.enumId : null));
    }
    close();
  };
  /** Leaving with something typed keeps it only when it names a type that exists. Adding one is always explicit. */
  const settle = () => {
    const match = typed ? options.find((o) => o.kind === 'variant' || (o.value === typed.trim() && o.kind !== 'add' && o.kind !== 'create-enum')) : null;
    if (match && (match.kind !== 'variant' || typed!.includes('('))) choose(match);
    else close();
  };

  useEffect(() => {
    if (autoFocus) input.current?.select();
  }, []);
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);
  useEffect(() => {
    if (!open) return;
    const onScroll = (e: Event) => !list.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open]);

  const above = box && box.bottom + LIST_HEIGHT > innerHeight && box.top > innerHeight - box.bottom;
  const width = Math.max(box?.width ?? 0, 230);

  return (
    <>
      <input
        ref={input} type="text" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-label={`Type of ${field.name}`} aria-activedescendant={open ? `${listId}-${active}` : undefined}
        autoComplete="off" spellCheck={false} autoFocus={autoFocus} className={className} style={style}
        value={typed ?? field.type}
        onFocus={(e) => {
          e.currentTarget.select();
          show();
        }}
        onClick={() => !open && show()}
        onChange={(e) => {
          setTyped(e.target.value.toUpperCase());
          setBox(e.target.getBoundingClientRect());
          setActive(0);
          setOpen(true);
        }}
        onBlur={() => {
          settle();
          leave(0);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          const move = (by: number) => {
            e.preventDefault();
            if (!open) show();
            else setActive((active + by + options.length) % options.length);
          };
          if (e.key === 'ArrowDown') move(1);
          else if (e.key === 'ArrowUp') move(-1);
          else if (e.key === 'Enter') {
            if (open && options[active]) {
              choose(options[active]);
              leave(0);
            } else onEnter?.();
          } else if (e.key === 'Escape') {
            close();
            leave(0);
          } else if (e.key === 'Tab') {
            const pick = typed && options[active];
            if (pick && pick.kind !== 'add' && pick.kind !== 'create-enum') choose(pick);
            if (onLeave) {
              e.preventDefault();
              leave(e.shiftKey ? -1 : 1);
            }
          }
        }}
      />
      {open && box && createPortal(
        <ul
          ref={list} id={listId} role="listbox" className="type-list"
          style={{
            width, maxHeight: LIST_HEIGHT, left: Math.max(8, Math.min(box.left, innerWidth - width - 8)),
            ...(above ? { bottom: innerHeight - box.top + 4 } : { top: box.bottom + 4 }),
          }}
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((o, i) => (
            <li
              key={`${o.kind}:${o.kind === 'enum' ? o.enumId : o.value}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              className={o.kind === 'add' || o.kind === 'create-enum' ? 'new' : ''}
              onPointerMove={() => i !== active && setActive(i)}
              onClick={() => {
                choose(o);
                leave(0);
              }}
            >
              <span className="slot">
                {o.kind === 'enum' || o.kind === 'create-enum' ? <svg width={14} height={14}><KindGlyph kind="enum" size={14} /></svg> : o.kind === 'add' ? '+' : null}
              </span>
              <span className="grow mono">{describe(o)}</span>
              {o.kind === 'type' && o.custom && (
                <button
                  tabIndex={-1} aria-label={`Remove ${o.value} from the list`} title="Remove from the list"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeCustomType(o.value);
                  }}
                >×</button>
              )}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  );
}
