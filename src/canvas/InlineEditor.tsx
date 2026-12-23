import { useEffect, useRef, useState } from 'react';
import { HEADER_H, ROW_H, nameX, typeRight, visibleRows } from '../model/geometry';
import { KINDS } from '../model/kinds';
import { updateField, updateTable } from '../model/operations';
import { useStore, type Editing } from '../store';
import { TypePicker } from '../ui/TypePicker';

/** A text box, or the type selector, laid exactly over what is being edited on the canvas. */
export function InlineEditor({ editing }: { editing: Editing }) {
  const table = useStore((s) => s.doc.tables.find((t) => t.id === editing.tableId));
  const view = useStore((s) => s.view);
  const { commit, edit } = useStore.getState();
  const index = table?.fields.findIndex((f) => f.id === editing.fieldId) ?? -1;
  const field = table?.fields[index];
  const original = editing.part === 'table' ? table?.name : field?.name;
  const [value, setValue] = useState(original ?? '');
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => input.current?.select(), []);
  if (!table || original === undefined) return null;

  const finish = (save: boolean, next: Editing | null = null) => {
    if (done.current) return;
    done.current = true;
    const text = value.trim();
    if (save && text && text !== original) {
      commit((doc) =>
        editing.part === 'table'
          ? updateTable(doc, table.id, { name: text })
          : updateField(doc, table.id, editing.fieldId!, { name: text }),
      );
    }
    edit(next);
  };

  /** Tab walks name, type, next row's name, and so on through the visible rows. Enum values have no type. */
  const step = (by: 1 | -1): Editing | null => {
    const parts = table.kind === 'enum' ? 1 : 2;
    const at = editing.part === 'table' ? -1 : index * parts + (editing.part === 'type' ? 1 : 0);
    const to = at + by;
    if (to === -1) return { tableId: table.id, part: 'table' };
    const row = Math.floor(to / parts);
    if (to < 0 || !table.fields[row] || row >= visibleRows(table)) return null;
    return { tableId: table.id, fieldId: table.fields[row].id, part: to % parts ? 'type' : 'name' };
  };

  const half = table.width / 2;
  const box =
    editing.part === 'table'
      ? { x: 10, y: 5, w: table.width - 20, h: HEADER_H - 10 }
      : {
          x: editing.part === 'name' ? nameX(table) - 5 : half,
          y: HEADER_H + index * ROW_H + 4,
          w: editing.part === 'name' ? table.width - nameX(table) - typeRight(table) + 5 : half - typeRight(table) + 5,
          h: ROW_H - 8,
        };
  const className = `inline-editor inline-editor-${editing.part}`;
  const style = {
    width: box.w,
    height: box.h,
    transform: `translate(${view.x + (table.x + box.x) * view.zoom}px, ${view.y + (table.y + box.y) * view.zoom}px) scale(${view.zoom})`,
  };

  if (editing.part === 'type' && field) {
    return (
      <TypePicker
        tableId={table.id} field={field} className={className} style={style} autoFocus
        onLeave={(by) => edit(by ? step(by) : null)} onEnter={() => edit(null)}
      />
    );
  }

  return (
    <input
      ref={input}
      className={className}
      aria-label={`${KINDS[table.kind].title} ${editing.part === 'table' ? 'name' : KINDS[table.kind].row}`}
      autoFocus
      spellCheck={false}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
        if (e.key === 'Tab') {
          e.preventDefault();
          finish(true, step(e.shiftKey ? -1 : 1));
        }
      }}
      style={style}
    />
  );
}
