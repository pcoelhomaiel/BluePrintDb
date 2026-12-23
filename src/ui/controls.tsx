import { useEffect, useRef, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { releaseLine } from '../model/operations';
import { useStore } from '../store';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onCommit: (value: string) => void;
  /** Allow the value to be cleared. Otherwise an empty box goes back to its last value. */
  optional?: boolean;
};

/** Updates the diagram on every keystroke; one stretch of typing is one undo step. */
export function TextInput({ value, onCommit, optional = false, onBlur, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [value]);
  return (
    <input
      type="text"
      spellCheck={false}
      autoComplete="off"
      {...rest}
      value={draft ?? value}
      onChange={(e) => {
        const next = e.target.value;
        if (optional || next.trim()) onCommit(next);
        else setDraft(next);
      }}
      onBlur={(e) => {
        setDraft(null);
        useStore.getState().endBatch();
        onBlur?.(e);
      }}
    />
  );
}

type DraftProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onCommit: (value: string) => void;
  onEnter?: () => void;
  /** Selects the text and brings it into view, for something just added. */
  focus?: boolean;
};

/** Applies the text when you leave the box or press Enter, for text that is read as a whole. */
export function DraftInput({ value, onCommit, onEnter, focus, ...rest }: DraftProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus) return;
    input.current?.select();
    input.current?.scrollIntoView({ block: 'nearest' });
  }, [focus]);
  const save = () => {
    const text = draft?.trim();
    if (text && text !== value) onCommit(text);
    setDraft(null);
  };
  return (
    <input
      ref={input} type="text" spellCheck={false} autoComplete="off" {...rest}
      value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          save();
          onEnter?.();
        }
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

/** Several lines of text; one stretch of typing is one undo step. */
export const TextArea = ({ onCommit, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & {
  value: string;
  onCommit: (value: string) => void;
}) => (
  <textarea {...rest} onChange={(e) => onCommit(e.target.value)} onBlur={() => useStore.getState().endBatch()} />
);

/** How to reshape a line, and the way back once it has been. */
export function LineShape({ id, isShaped }: { id: string; isShaped: boolean }) {
  const commit = useStore((s) => s.commit);
  return (
    <section>
      <h2>Shape of the line</h2>
      <p className="quiet flush">
        Drag a stretch or a corner to move it, or a hollow dot to make a new corner. Double-click the line to add a break, and a break to
        remove it. Hold Alt to move freely, at any angle.
      </p>
      {isShaped && <button className="wide spaced" onClick={() => commit((d) => releaseLine(d, id))}>Back to automatic</button>}
    </section>
  );
}
