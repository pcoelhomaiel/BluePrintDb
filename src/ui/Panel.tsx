import { useEffect, useRef, useState, type ClipboardEvent, type PointerEvent } from 'react';
import { Diamond, KindGlyph, RoleGlyph } from '../canvas/glyphs';
import { fieldRole } from '../canvas/TableShape';
import { deleteSelected, duplicateSelected } from '../canvas/useShortcuts';
import { cardinalities, describe, isSolePk, numericLabel, resolve, type Cardinality } from '../model/cardinality';
import { inkOn } from '../model/color';
import { visibleRows } from '../model/geometry';
import { KINDS, KIND_ORDER } from '../model/kinds';
import { directContents } from '../model/packages';
import {
  addField, boxesOf, deleteField, foreignKeyIds, linkManyToMany, moveField, pasteValues, renameRelationship, setChildEnd,
  setParentEnd, swapRelationship, updateField, updateTable,
} from '../model/operations';
import type { Field, Relationship, Table } from '../model/types';
import { CLASS_KINDS, CLASS_KIND_ORDER, PACKAGE_KIND } from '../model/umlKinds';
import { useStore } from '../store';
import { createBox, fitSelected } from './actions';
import { ClassLinkPanel, ClassPanel, PackagePanel } from './ClassPanel';
import { ColorPicker } from './ColorPicker';
import { LineShape, TextInput } from './controls';
import { Grip } from './Grip';
import { TypePicker } from './TypePicker';
import { useReorder } from './useReorder';

export function Panel() {
  const { doc, tables, relationship } = useStore();
  const picked = boxesOf(doc).filter((b) => tables.has(b.id));
  const only = picked.length === 1 ? picked[0].id : null;
  const table = doc.tables.find((t) => t.id === only);
  const classBox = doc.classes.find((c) => c.id === only);
  const pack = doc.packages.find((p) => p.id === only);
  const rel = doc.relationships.find((r) => r.id === relationship);
  const link = doc.links.find((l) => l.id === relationship);
  return (
    <aside className={doc.type === 'class' ? 'panel panel-class' : 'panel'} aria-label="Properties">
      {rel ? <RelationshipPanel key={rel.id} rel={rel} />
        : link ? <ClassLinkPanel key={link.id} link={link} />
        : table ? <TablePanel key={table.id} table={table} />
        : classBox ? <ClassPanel key={classBox.id} box={classBox} />
        : pack ? <PackagePanel key={pack.id} box={pack} />
        : picked.length > 1 ? <SelectionPanel count={picked.length} tables={doc.tables.filter((t) => tables.has(t.id))} />
        : <Overview />}
    </aside>
  );
}

// ---------- nothing selected ----------

function Overview() {
  const { doc, selectTables, centerOn } = useStore();
  const groups =
    doc.type === 'class'
      ? [{
          kind: 'package' as const, title: PACKAGE_KIND.plural,
          items: doc.packages.map((p) => {
            const { packages, classes } = directContents(doc, p.id);
            return { ...p, size: packages.length + classes.length };
          }),
        }, ...CLASS_KIND_ORDER.map((kind) => ({
          kind, title: CLASS_KINDS[kind].plural,
          items: doc.classes.filter((c) => c.kind === kind).map((c) => ({ ...c, size: c.attributes.length + c.operations.length })),
        }))]
      : KIND_ORDER.map((kind) => ({
          kind, title: KINDS[kind].plural,
          items: doc.tables.filter((t) => t.kind === kind).map((t) => ({ ...t, size: t.fields.length })),
        }));
  if (groups.every((g) => !g.items.length)) {
    return (
      <section>
        <h2>Contents</h2>
        <p className="quiet">Everything you add is listed here, so you can find it on a large diagram.</p>
      </section>
    );
  }
  return groups.filter((g) => g.items.length || g.kind === 'package').map(({ kind, title, items }) => (
    <section key={kind}>
      <h2>{title} <span className="count">{items.length}</span></h2>
      <ul className="table-list">
        {items.toSorted((a, b) => a.name.localeCompare(b.name)).map((item) => (
          <li key={item.id}>
            <button onClick={() => (selectTables([item.id]), centerOn(item.id))}>
              <span className="swatch" style={{ background: item.color }}>
                <svg width={12} height={12} aria-hidden><KindGlyph kind={kind} size={12} color={inkOn(item.color)} /></svg>
              </span>
              <span className="mono grow">{item.name}</span>
              <span className="quiet">{item.size}</span>
            </button>
          </li>
        ))}
      </ul>
      {kind === 'package' && <button className="wide" onClick={() => createBox('package')}>Add package</button>}
    </section>
  ));
}

// ---------- several tables ----------

/** `tables` is empty in a class diagram. */
function SelectionPanel({ count, tables }: { count: number; tables: Table[] }) {
  const { doc, commit, selectTables, notify } = useStore();
  const canJoin = tables.length === 2 && tables.every((t) => t.kind === 'table');
  const join = () => {
    const result = linkManyToMany(doc, tables[0].id, tables[1].id);
    if ('error' in result) return notify(result.error);
    commit(result.doc);
    selectTables([result.id]);
  };
  return (
    <section>
      <h2>{count} selected</h2>
      <div className="stack">
        {canJoin && <button onClick={join}>Link many to many</button>}
        {doc.type === 'class' && <button onClick={() => createBox('package')}>Put in a package</button>}
        <button onClick={fitSelected}>Fit to contents</button>
        <button onClick={duplicateSelected}>Duplicate</button>
        <button className="danger" onClick={deleteSelected}>Delete {count}</button>
      </div>
      {canJoin && (
        <p className="quiet">Linking many to many adds a table between these two, with a foreign key to each.</p>
      )}
    </section>
  );
}

// ---------- one table, view or enum ----------

function TablePanel({ table }: { table: Table }) {
  const { doc, commit } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const { list, dragging, grab } = useReorder(
    (id, to) => commit((d) => moveField(d, table.id, id, to), 'reorder'),
    () => setOpen(null),
  );
  const kind = KINDS[table.kind];
  const foreignKeys = foreignKeyIds(doc);
  const names = table.fields.map((f) => f.name);
  const repeated = names.find((n, i) => names.indexOf(n) !== i);
  const nameTaken = doc.tables.some((t) => t.id !== table.id && t.name === table.name);
  const hidden = table.fields.length - visibleRows(table);

  const add = (afterId?: string) => {
    const result = addField(useStore.getState().doc, table.id, afterId);
    commit(result.doc);
    setAdded(result.id);
  };

  return (
    <>
      <section>
        <label className="field-label" htmlFor="table-name">{kind.title} name</label>
        <TextInput
          id="table-name" className="mono" value={table.name}
          onCommit={(name) => commit((d) => updateTable(d, table.id, { name }), `table-name:${table.id}`)}
        />
        {nameTaken && <p className="warning">Something else in this diagram has this name.</p>}
        <ColorPicker value={table.color} onPick={(color, batch) => commit((d) => updateTable(d, table.id, { color }), batch)} />
      </section>

      <section className="fields">
        <h2>{kind.rows} <span className="count">{table.fields.length}</span></h2>
        {repeated && <p className="warning">Two {kind.rows.toLowerCase()} are named {repeated}.</p>}
        <ul ref={list} className={dragging ? 'reordering' : ''}>
          {table.fields.map((field, i) => (
            <FieldRow
              key={field.id} table={table} field={field} index={i} foreignKeys={foreignKeys}
              focus={added === field.id} open={open === field.id} dragging={dragging === field.id}
              onToggle={() => setOpen(open === field.id ? null : field.id)}
              onAddBelow={() => add(field.id)}
              onGrab={(e) => grab(e, field.id)}
            />
          ))}
        </ul>
        <button className="wide" onClick={() => add()}>Add {kind.row}</button>
        {table.kind === 'enum' && <p className="quiet">Press Enter for the next value, or paste a list to add them all.</p>}
        {hidden > 0 && (
          <p className="quiet">
            {hidden} not shown at this size. <button className="link" onClick={fitSelected}>Fit {kind.noun}</button>
          </p>
        )}
      </section>

      {table.kind === 'view' && <ViewQuery table={table} />}
      {table.kind === 'enum' && <EnumUses table={table} />}

      <section className="actions">
        <button onClick={duplicateSelected}>Duplicate</button>
        <button className="danger" onClick={deleteSelected}>Delete {kind.noun}</button>
      </section>
    </>
  );
}

function ViewQuery({ table }: { table: Table }) {
  const { commit, endBatch } = useStore();
  return (
    <section>
      <label className="field-label" htmlFor="view-query">Query</label>
      <textarea
        id="view-query" className="mono" rows={6} spellCheck={false} placeholder="SELECT ..." value={table.query}
        onChange={(e) => commit((d) => updateTable(d, table.id, { query: e.target.value }), `query:${table.id}`)}
        onBlur={endBatch}
      />
    </section>
  );
}

function EnumUses({ table }: { table: Table }) {
  const { doc, selectTables, centerOn } = useStore();
  const uses = doc.tables.flatMap((t) => t.fields.filter((f) => f.enumId === table.id).map((f) => ({ t, f })));
  return (
    <section>
      <h2>Used by <span className="count">{uses.length}</span></h2>
      {uses.length === 0 && <p className="quiet">Pick this enum as a field's type, or drag its dot onto a field.</p>}
      <ul className="table-list">
        {uses.map(({ t, f }) => (
          <li key={f.id}>
            <button onClick={() => (selectTables([t.id]), centerOn(t.id))}><span className="mono grow">{t.name}.{f.name}</span></button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface RowProps {
  table: Table;
  field: Field;
  index: number;
  foreignKeys: Set<string>;
  focus: boolean;
  open: boolean;
  dragging: boolean;
  onToggle: () => void;
  onAddBelow: () => void;
  onGrab: (e: PointerEvent) => void;
}

function FieldRow({ table, field, index, foreignKeys, focus, open, dragging, onToggle, onAddBelow, onGrab }: RowProps) {
  const { doc, commit } = useStore();
  const row = useRef<HTMLLIElement>(null);
  const isTable = table.kind === 'table';
  const isEnum = table.kind === 'enum';
  useEffect(() => {
    if (!focus) return;
    row.current?.querySelector('input')?.select();
    row.current?.scrollIntoView({ block: 'nearest' });
  }, [focus]);

  const patch = (change: Partial<Field>, batch?: string) =>
    commit((d) => updateField(d, table.id, field.id, change), batch && `${batch}:${field.id}`);
  const remove = () => commit((d) => deleteField(d, table.id, field.id));
  const role = isTable ? fieldRole(field, foreignKeys) : 'none';
  const nullLabel = field.pk ? 'NOT NULL (primary key)' : field.nullable ? 'NULLABLE' : 'NOT NULL';
  const enumValues = doc.tables.find((t) => t.id === field.enumId)?.fields;

  const pasteList = (e: ClipboardEvent) => {
    const values = e.clipboardData.getData('text').split(/[\n,;]+/).map((v) => v.trim().replace(/^(['"`])(.*)\1$/, '$2'));
    if (!isEnum || values.filter(Boolean).length < 2) return;
    e.preventDefault();
    commit((d) => pasteValues(d, table.id, field.id, values));
  };

  return (
    <li ref={row} data-id={field.id} className={`${open ? 'open' : ''} ${dragging ? 'dragging' : ''}`}>
      <div className="field-row">
        <Grip name={field.name} onGrab={onGrab} onNudge={(by) => commit((d) => moveField(d, table.id, field.id, index + by))} />
        {!isEnum && (
          <button
            className="icon" aria-expanded={open} aria-label={`More settings for ${field.name}`} title="More settings"
            onClick={onToggle}
          >
            <svg width={20} height={20} aria-hidden>
              <RoleGlyph role={role} />
              {role === 'none' && <path d="M5 10h.01M10 10h.01M15 10h.01" stroke="#8b9098" strokeWidth={2.4} strokeLinecap="round" />}
            </svg>
          </button>
        )}
        <TextInput
          className="mono" aria-label={isEnum ? 'Value' : `${KINDS[table.kind].row} name`} value={field.name}
          onCommit={(name) => patch({ name }, 'field-name')}
          onKeyDown={(e) => e.key === 'Enter' && onAddBelow()} onPaste={pasteList}
        />
        {!isEnum && <TypePicker tableId={table.id} field={field} className="mono type" onEnter={onAddBelow} />}
        {isTable && (
          <button
            className="icon" aria-label={`${field.name} is ${nullLabel}`} title={nullLabel} disabled={field.pk}
            onClick={() => patch({ nullable: !field.nullable })}
          >
            <svg width={16} height={16} aria-hidden><Diamond cx={8} cy={8} r={5} filled={!field.nullable} /></svg>
          </button>
        )}
        {isEnum && <button className="icon" aria-label={`Delete ${field.name}`} title="Delete value" onClick={remove}>×</button>}
      </div>

      {open && !isEnum && (
        <div className="field-more">
          {isTable && (
            <>
              <div className="checks">
                <label><input type="checkbox" checked={field.pk} onChange={(e) => patch({ pk: e.target.checked })} />Primary key</label>
                <label><input type="checkbox" checked={field.indexed} onChange={(e) => patch({ indexed: e.target.checked })} />Indexed</label>
                <label>
                  <input
                    type="checkbox" checked={field.unique || isSolePk(table, field)} disabled={isSolePk(table, field)}
                    onChange={(e) => patch({ unique: e.target.checked })}
                  />Unique
                </label>
              </div>
              <label>Default
                <TextInput
                  className="mono" optional value={field.defaultValue} list={enumValues && `values-${field.id}`}
                  onCommit={(defaultValue) => patch({ defaultValue }, 'field-default')}
                />
                {enumValues && <datalist id={`values-${field.id}`}>{enumValues.map((v) => <option key={v.id} value={v.name} />)}</datalist>}
              </label>
            </>
          )}
          <label>Comment
            <TextInput optional value={field.comment} onCommit={(comment) => patch({ comment }, 'field-comment')} />
          </label>
          <div className="row-actions">
            <button className="danger" onClick={remove}>Delete {KINDS[table.kind].row}</button>
          </div>
        </div>
      )}
    </li>
  );
}

// ---------- one relationship ----------

const PARENT_ENDS: Cardinality[] = [{ min: 1, max: 1 }, { min: 0, max: 1 }];
const CHILD_ENDS: Cardinality[] = [{ min: 0, max: 'N' }, { min: 1, max: 'N' }, { min: 0, max: 1 }, { min: 1, max: 1 }];

function RelationshipPanel({ rel }: { rel: Relationship }) {
  const { doc, commit } = useStore();
  const ends = resolve(doc, rel);
  if (!ends) return null;
  const { parent, child, parentField, childField } = ends;
  const { parentEnd, childEnd } = cardinalities(rel, child, childField);
  const option = (c: Cardinality) => `${describe(c)} (${numericLabel(c)})`;
  const pick = (list: Cardinality[], label: string) => list.find((c) => numericLabel(c) === label)!;
  const soleKey = isSolePk(child, childField);

  return (
    <>
      <section>
        <h2>Relationship</h2>
        <label className="field-label" htmlFor="rel-name">Label on the line</label>
        <TextInput
          id="rel-name" optional value={rel.name} placeholder="None"
          onCommit={(name) => commit((d) => renameRelationship(d, rel.id, name), `rel-name:${rel.id}`)}
        />
      </section>

      <section>
        <h3 className="mono">{parent.name}.{parentField.name}</h3>
        <label className="field-label" htmlFor="parent-end">Each {child.name} row has</label>
        <select
          id="parent-end" value={numericLabel(parentEnd)} disabled={childField.pk}
          onChange={(e) => commit((d) => setParentEnd(d, rel, pick(PARENT_ENDS, e.target.value).min))}
        >
          {PARENT_ENDS.map((c) => <option key={numericLabel(c)} value={numericLabel(c)}>{option(c)}</option>)}
        </select>
        <p className="quiet">
          {childField.pk
            ? `Fixed, because ${childField.name} is a primary key and cannot be NULL.`
            : `Zero or one makes ${childField.name} NULLABLE.`}
        </p>
      </section>

      <section>
        <h3 className="mono">{child.name}.{childField.name}</h3>
        <label className="field-label" htmlFor="child-end">Each {parent.name} row has</label>
        <select
          id="child-end" value={numericLabel(childEnd)}
          onChange={(e) => commit((d) => setChildEnd(d, rel, pick(CHILD_ENDS, e.target.value)))}
        >
          {CHILD_ENDS.map((c) => (
            <option key={numericLabel(c)} value={numericLabel(c)} disabled={soleKey && c.max === 'N'}>{option(c)}</option>
          ))}
        </select>
        <p className="quiet">
          {soleKey
            ? `At most one, because ${childField.name} is the whole primary key.`
            : `At most one makes ${childField.name} unique.`}
        </p>
      </section>

      {parentField.type !== childField.type && (
        <section>
          <p className="warning">Types differ: {parentField.type || 'none'} and {childField.type || 'none'}.</p>
          <button onClick={() => commit((d) => updateField(d, child.id, childField.id, { type: parentField.type, enumId: parentField.enumId }))}>
            Use {parentField.type || 'no type'} for both
          </button>
        </section>
      )}

      <LineShape id={rel.id} isShaped={rel.bends !== null} />
      <section className="actions">
        <button onClick={() => commit((d) => swapRelationship(d, rel.id))}>Swap direction</button>
        <button className="danger" onClick={deleteSelected}>Delete</button>
      </section>
    </>
  );
}
