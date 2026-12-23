import { create } from 'zustand';
import { serialize } from './model/file';
import { customTypes, library } from './library';
import { diagramBounds } from './model/layout';
import { boxesOf, emptyDiagram } from './model/operations';
import type { LinkKind } from './model/umlTypes';
import type { Diagram, Point } from './model/types';

const HISTORY_LIMIT = 200;
export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 3;

/** `tableId` can also be a class, whose members are edited whole as `name`. */
export interface Editing {
  tableId: string;
  fieldId?: string;
  part: 'table' | 'name' | 'type';
}

/** The question on screen, if any. `import` holds a file that was read but not opened yet. */
export type Dialog =
  | { kind: 'new' }
  | { kind: 'import'; doc: Diagram; fileName: string }
  | { kind: 'delete'; id: string; name: string };

interface State {
  screen: 'home' | 'editor';
  dialog: Dialog | null;
  /** Types the user added to the selector. Shared by all diagrams. */
  customTypes: string[];
  doc: Diagram;
  past: Diagram[];
  future: Diagram[];
  /** Edits that share a key (one drag, one stretch of typing) become a single undo step. */
  batch: string | null;
  /** Selected boxes, whether tables or classes. */
  tables: Set<string>;
  /** The selected line. */
  relationship: string | null;
  /** The kind of line that dragging between classes draws. */
  linkKind: LinkKind;
  view: { x: number; y: number; zoom: number };
  canvas: { width: number; height: number };
  editing: Editing | null;
  notice: string | null;

  commit: (next: Diagram | ((doc: Diagram) => Diagram), batch?: string) => void;
  endBatch: () => void;
  /** Drops the batch in progress, as if it never happened. */
  cancelBatch: () => void;
  undo: () => void;
  redo: () => void;
  selectTables: (ids: Iterable<string>) => void;
  selectRelationship: (id: string) => void;
  clearSelection: () => void;
  setView: (view: State['view']) => void;
  zoomTo: (zoom: number, around?: Point) => void;
  showAll: () => void;
  centerOn: (tableId: string) => void;
  edit: (editing: Editing | null) => void;
  notify: (notice: string) => void;
  ask: (dialog: Dialog | null) => void;
  showHome: () => void;
  showDiagram: (doc: Diagram) => void;
  addCustomType: (type: string) => void;
  removeCustomType: (type: string) => void;
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<State>()((set, get) => {
  /** Undo can remove what is selected, so keep only what still exists. */
  const restore = (doc: Diagram) => {
    const { tables, relationship } = get();
    return {
      doc,
      batch: null,
      editing: null,
      tables: new Set([...tables].filter((id) => boxesOf(doc).some((b) => b.id === id))),
      relationship: [...doc.relationships, ...doc.links].some((r) => r.id === relationship) ? relationship : null,
    };
  };

  const blank = (doc: Diagram) => ({
    doc, past: [], future: [], batch: null, tables: new Set<string>(), relationship: null, editing: null, dialog: null,
  });

  return {
    screen: 'home',
    dialog: null,
    customTypes: customTypes.load(),
    doc: emptyDiagram(),
    past: [],
    future: [],
    batch: null,
    tables: new Set(),
    relationship: null,
    linkKind: 'association',
    view: { x: 0, y: 0, zoom: 1 },
    canvas: { width: 0, height: 0 },
    editing: null,
    notice: null,

    commit: (next, batch) => {
      const s = get();
      const doc = typeof next === 'function' ? next(s.doc) : next;
      if (doc === s.doc) return;
      const continues = batch !== undefined && batch === s.batch;
      set({
        doc,
        past: continues ? s.past : [...s.past.slice(-HISTORY_LIMIT + 1), s.doc],
        future: [],
        batch: batch ?? null,
      });
    },
    endBatch: () => set({ batch: null }),
    cancelBatch: () => {
      const { batch, past } = get();
      if (batch && past.length) set({ ...restore(past[past.length - 1]), past: past.slice(0, -1) });
    },
    undo: () => {
      const { past, future, doc } = get();
      if (past.length) set({ ...restore(past[past.length - 1]), past: past.slice(0, -1), future: [doc, ...future] });
    },
    redo: () => {
      const { past, future, doc } = get();
      if (future.length) set({ ...restore(future[0]), past: [...past, doc], future: future.slice(1) });
    },

    selectTables: (ids) => set({ tables: new Set(ids), relationship: null, batch: null }),
    selectRelationship: (id) => set({ tables: new Set(), relationship: id, batch: null }),
    clearSelection: () => set({ tables: new Set(), relationship: null, batch: null }),

    setView: (view) => set({ view }),
    zoomTo: (target, around) => {
      const { view, canvas } = get();
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, target));
      const p = around ?? { x: canvas.width / 2, y: canvas.height / 2 };
      const k = zoom / view.zoom;
      set({ view: { zoom, x: p.x - (p.x - view.x) * k, y: p.y - (p.y - view.y) * k } });
    },
    showAll: () => {
      const { doc, canvas } = get();
      const b = diagramBounds(doc);
      if (!b) return set({ view: { x: 0, y: 0, zoom: 1 } });
      const pad = 60;
      const left = doc.type === 'class' ? 150 : 0; // keeps clear of the line palette
      const room = canvas.width - left;
      const zoom = Math.max(
        MIN_ZOOM,
        Math.min(1.25, (room - pad * 2) / b.width, (canvas.height - pad * 2) / b.height),
      );
      set({
        view: {
          zoom,
          x: left + room / 2 - (b.x + b.width / 2) * zoom,
          y: canvas.height / 2 - (b.y + b.height / 2) * zoom,
        },
      });
    },
    centerOn: (tableId) => {
      const { doc, canvas, view } = get();
      const t = boxesOf(doc).find((x) => x.id === tableId);
      if (!t) return;
      const zoom = Math.max(view.zoom, 0.7);
      set({
        view: {
          zoom,
          x: canvas.width / 2 - (t.x + t.width / 2) * zoom,
          y: canvas.height / 2 - (t.y + t.height / 2) * zoom,
        },
      });
    },
    edit: (editing) => set({ editing }),
    notify: (notice) => {
      clearTimeout(noticeTimer);
      set({ notice });
      noticeTimer = setTimeout(() => set({ notice: null }), 5000);
    },
    ask: (dialog) => set({ dialog }),
    showHome: () => set({ ...blank(emptyDiagram()), screen: 'home' }),
    showDiagram: (doc) => set({ ...blank(doc), screen: 'editor' }),
    addCustomType: (type) => {
      if (get().customTypes.includes(type)) return;
      set({ customTypes: [...get().customTypes, type].sort() });
      customTypes.save(get().customTypes);
    },
    removeCustomType: (type) => {
      set({ customTypes: get().customTypes.filter((t) => t !== type) });
      customTypes.save(get().customTypes);
    },
  };
});

// ---------- autosave ----------

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let unsaved = false;
/** Set while taking in a change from another window, which has already saved it. */
let adopting = false;

/** False when there is no room left to save in. */
export function flushSave(): boolean {
  clearTimeout(saveTimer);
  if (!unsaved) return true;
  try {
    library.write(useStore.getState().doc);
    unsaved = false;
    return true;
  } catch {
    useStore.getState().notify('The browser has no room left to keep this diagram. Export it to a file.');
    return false;
  }
}

useStore.subscribe((s, prev) => {
  // A different id means another diagram was opened, not that this one was edited.
  if (s.doc === prev.doc || s.doc.id !== prev.doc.id || adopting) return;
  unsaved = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 300);
});
window.addEventListener('pagehide', flushSave);

library.watch((id, entry) => {
  const { screen, doc, past, notify } = useStore.getState();
  if (screen !== 'editor' || id !== doc.id) return;
  if (!entry) {
    unsaved = false;
    clearTimeout(saveTimer);
    location.hash = '#/';
    notify('This diagram was deleted in another window.');
  } else if (serialize(entry.doc) !== serialize(doc)) {
    adopting = true;
    unsaved = false;
    clearTimeout(saveTimer);
    useStore.setState({ doc: entry.doc, past: [...past, doc], future: [], batch: null, editing: null });
    adopting = false;
  }
});
window.addEventListener('storage', (e) => {
  if (customTypes.isKey(e.key)) useStore.setState({ customTypes: customTypes.load() });
});
