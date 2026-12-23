import { useRef, type ReactNode } from 'react';
import { KindGlyph } from '../canvas/glyphs';
import { CREATE_KEYS } from '../canvas/useShortcuts';
import { KINDS } from '../model/kinds';
import { CLASS_KINDS, PACKAGE_KIND } from '../model/umlKinds';
import type { DiagramType, Notation } from '../model/types';
import { HOME } from '../navigation';
import { useStore } from '../store';
import { createBox, exportDiagramFile, fitSelected, openFile, saveDiagram, type BoxKind } from './actions';
import { TextInput } from './controls';
import { exportImage } from './exportImage';

const Stroke = ({ d, w = 16 }: { d: string; w?: number }) => (
  <svg viewBox={`0 0 ${w} 16`} width={w} height={16} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

const NOTATIONS: { value: Notation; label: string; icon: ReactNode }[] = [
  { value: 'crowsfoot', label: "Crow's foot", icon: <Stroke w={26} d="M1 8h24M6 3v10M17 8l8-5M17 8l8 5" /> },
  { value: 'numeric', label: '1 to N', icon: null },
];

/** The rest of a class diagram starts as a class and gets its type in the side panel. */
const BUTTONS: Record<DiagramType, BoxKind[]> = { db: ['table', 'view', 'enum'], class: ['class'] };

export function TopBar() {
  const { doc, commit, undo, redo, past, future, tables, ask } = useStore();
  const menu = useRef<HTMLDetailsElement>(null);
  const exportAs = (format: 'json' | 'png' | 'svg') => {
    menu.current!.open = false;
    void (format === 'json' ? exportDiagramFile() : exportImage(format));
  };

  return (
    <header className="topbar">
      <a className="button" href={HOME} title="All your diagrams">
        <Stroke d="M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z" /> Diagrams
      </a>
      <TextInput
        className="diagram-name"
        aria-label="Diagram name"
        value={doc.name}
        onCommit={(name) => commit((d) => ({ ...d, name }), 'diagram-name')}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />

      <div className="group">
        {BUTTONS[doc.type].map((kind) => {
          const key = Object.entries(CREATE_KEYS[doc.type]).find(([, k]) => k === kind)![0];
          const { title } = { ...KINDS, ...CLASS_KINDS, package: PACKAGE_KIND }[kind];
          return (
            <button key={kind} onClick={() => createBox(kind)} title={`New ${title.toLowerCase()} (${key.toUpperCase()})`} aria-label={`New ${title.toLowerCase()}`}>
              <svg width={16} height={16} aria-hidden><KindGlyph kind={kind} /></svg> {title}
            </button>
          );
        })}
      </div>

      <div className="group">
        <button onClick={fitSelected} title="Resize to fit the contents">
          <Stroke d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3M5.5 6h5M5.5 10h5" />
          {tables.size ? (tables.size === 1 ? 'Fit' : `Fit ${tables.size}`) : 'Fit all'}
        </button>
      </div>

      <div className="group">
        <button className="icon" onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)">
          <Stroke d="M3 6h6.5a3.5 3.5 0 0 1 0 7H6M3 6l3-3M3 6l3 3" />
        </button>
        <button className="icon" onClick={redo} disabled={!future.length} aria-label="Redo" title="Redo (Ctrl+Y)">
          <Stroke d="M13 6H6.5a3.5 3.5 0 0 0 0 7H10M13 6l-3-3M13 6l-3 3" />
        </button>
      </div>

      <LineOptions />

      <div className="group end">
        <button onClick={() => ask({ kind: 'new' })} title="New diagram">New</button>
        <button onClick={openFile} title="Open (Ctrl+O)">Open</button>
        <button onClick={saveDiagram} title="Save in this browser (Ctrl+S)">Save</button>
        <details
          className="menu" ref={menu}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && (e.currentTarget.open = false)}
          onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.open = false)}
        >
          <summary title="Save to a folder on this computer">Export</summary>
          <div>
            <button onClick={() => exportAs('json')}>Diagram file</button>
            <button onClick={() => exportAs('png')}>PNG image</button>
            <button onClick={() => exportAs('svg')}>SVG image</button>
          </div>
        </details>
      </div>
    </header>
  );
}

/** How the diagram draws its lines. */
function LineOptions() {
  const { doc, commit } = useStore();
  return (
    <>
      <div className="segmented" role="radiogroup" aria-label="How many: notation">
        {NOTATIONS.map((n) => (
          <label key={n.value} className={doc.notation === n.value ? 'on' : ''}>
            <input
              type="radio" name="notation" checked={doc.notation === n.value}
              onChange={() => commit((d) => ({ ...d, notation: n.value }))}
            />
            {n.icon}
            {n.value === 'numeric' && doc.type === 'class' ? '1..*' : n.label}
          </label>
        ))}
      </div>
      <button
        className="toggle" aria-pressed={doc.showEnumLinks} title="Show or hide the dashed lines to enums from what uses them"
        onClick={() => commit((d) => ({ ...d, showEnumLinks: !d.showEnumLinks }))}
      >
        <svg width={20} height={16} aria-hidden><path d="M1 8h18" stroke="currentColor" strokeWidth={1.6} strokeDasharray="4 3" /></svg>
        Enum lines
      </button>
    </>
  );
}
