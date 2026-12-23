import { useEffect, useRef, useState } from 'react';
import { DiagramPreview } from '../canvas/DiagramDrawing';
import { library, type Entry } from '../library';
import { KINDS, KIND_ORDER } from '../model/kinds';
import type { Diagram, DiagramType } from '../model/types';
import { CLASS_KINDS, CLASS_KIND_ORDER, PACKAGE_KIND } from '../model/umlKinds';
import { goToInNewWindow, hrefFor } from '../navigation';
import { useStore } from '../store';
import { boxesOf } from '../model/operations';
import { createDiagram, openExample, openFile } from './actions';
import { DIAGRAM_TYPES, TypeChoice } from './TypeChoice';

export function Home() {
  const [entries, setEntries] = useState(library.list);
  const dialog = useStore((s) => s.dialog);
  const { ask } = useStore.getState();
  const refresh = () => setEntries(library.list());

  useEffect(() => library.watch(refresh), []);
  useEffect(refresh, [dialog]);

  return (
    <div className="home">
      <header>
        <span className="brand">BluePrintDb</span>
        {entries.length > 0 && (
          <div className="group">
            <button onClick={openFile}>Open a file</button>
            <button className="primary" onClick={() => ask({ kind: 'new' })}>New diagram</button>
          </div>
        )}
      </header>
      {entries.length ? (
        <main>
          <h1>Your diagrams</h1>
          <ul className="cards">
            {entries.map((e) => <Card key={e.doc.id} entry={e} onChange={refresh} />)}
          </ul>
        </main>
      ) : (
        <FirstDiagram />
      )}
    </div>
  );
}

function FirstDiagram() {
  const [name, setName] = useState('');
  const [type, setType] = useState<DiagramType>('db');
  return (
    <main className="first">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createDiagram(name, type);
        }}
      >
        <h1>Create your first diagram</h1>
        <label className="field-label" htmlFor="first-name">Name</label>
        <input id="first-name" type="text" autoFocus autoComplete="off" value={name} placeholder="Untitled diagram" onChange={(e) => setName(e.target.value)} />
        <TypeChoice value={type} onChange={setType} />
        <button className="primary">Create diagram</button>
        <p className="quiet">
          Or <button type="button" className="link" onClick={() => openExample(type)}>start from an example</button> or{' '}
          <button type="button" className="link" onClick={openFile}>open a file</button>.
        </p>
      </form>
    </main>
  );
}

function Card({ entry: { doc, updatedAt }, onChange }: { entry: Entry; onChange: () => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const pick = (action: () => void) => () => {
    menu.current!.open = false;
    action();
  };
  return (
    <li className="card">
      <a href={hrefFor(doc.id)}>
        <div className="preview">{boxesOf(doc).length ? <DiagramPreview doc={doc} /> : <span className="quiet">Empty</span>}</div>
        <strong>{doc.name}</strong>
        <span className="quiet">{DIAGRAM_TYPES[doc.type].title} diagram, {contents(doc)}</span>
        <span className="quiet">Edited {ago(updatedAt)}</span>
      </a>
      <details
        className="menu" ref={menu}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && (e.currentTarget.open = false)}
        onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.open = false)}
      >
        <summary aria-label={`More for ${doc.name}`} title="More">
          <svg width={16} height={16} aria-hidden><path d="M8 3h.01M8 8h.01M8 13h.01" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" /></svg>
        </summary>
        <div>
          <button onClick={pick(() => goToInNewWindow(doc.id))}>Open in a new window</button>
          <button onClick={pick(() => duplicate(doc.id, onChange))}>Duplicate</button>
          <button className="danger" onClick={pick(() => useStore.getState().ask({ kind: 'delete', id: doc.id, name: doc.name }))}>Delete</button>
        </div>
      </details>
    </li>
  );
}

function duplicate(id: string, onChange: () => void) {
  try {
    library.duplicate(id);
    onChange();
  } catch {
    useStore.getState().notify('The browser has no room left for another diagram.');
  }
}

function contents(doc: Diagram): string {
  const count = (n: number, one: string, many: string) => (n ? [`${n} ${(n === 1 ? one : many).toLowerCase()}`] : []);
  const counts =
    doc.type === 'class'
      ? [
          ...count(doc.packages.length, PACKAGE_KIND.title, PACKAGE_KIND.plural),
          ...CLASS_KIND_ORDER.flatMap((k) => count(doc.classes.filter((c) => c.kind === k).length, CLASS_KINDS[k].title, CLASS_KINDS[k].plural)),
        ]
      : KIND_ORDER.flatMap((k) => count(doc.tables.filter((t) => t.kind === k).length, KINDS[k].title, KINDS[k].plural));
  return counts.join(', ') || 'empty';
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function ago(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  if (minutes < 60 * 24) return relative.format(-Math.round(minutes / 60), 'hour');
  if (minutes < 60 * 24 * 14) return relative.format(-Math.round(minutes / 60 / 24), 'day');
  return `on ${new Date(time).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
