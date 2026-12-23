import { parseDiagram } from './model/file';
import { uniqueName } from './model/operations';
import type { Diagram } from './model/types';

// Every diagram is kept in this browser under its own key, so two windows never write over each other's work.
const PREFIX = 'blueprintdb.diagram.';
const OLD_KEY = 'blueprintdb.diagram';
const TYPES_KEY = 'blueprintdb.types';

export interface Entry {
  doc: Diagram;
  updatedAt: number;
}

function parseEntry(source: string | null): Entry | null {
  if (!source) return null;
  try {
    const raw = JSON.parse(source);
    return { doc: parseDiagram(JSON.stringify(raw.doc)), updatedAt: Number(raw.updatedAt) || 0 };
  } catch {
    return null;
  }
}

export const library = {
  /** Most recently edited first. */
  list(): Entry[] {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .flatMap((key) => parseEntry(localStorage.getItem(key)) ?? [])
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
  read: (id: string) => parseEntry(localStorage.getItem(PREFIX + id)),
  /** Throws when the browser's storage is full. */
  write: (doc: Diagram, updatedAt = Date.now()) =>
    localStorage.setItem(PREFIX + doc.id, JSON.stringify({ updatedAt, doc })),
  remove: (id: string) => localStorage.removeItem(PREFIX + id),

  duplicate(id: string) {
    const entry = library.read(id);
    if (!entry) return;
    const name = uniqueName(`${entry.doc.name} copy`, library.list().map((e) => e.doc.name), ' ');
    library.write({ ...entry.doc, id: crypto.randomUUID(), name });
  },

  /** Calls back when another window changes a diagram; `entry` is null once it is deleted. */
  watch(callback: (id: string, entry: Entry | null) => void) {
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith(PREFIX)) callback(e.key.slice(PREFIX.length), parseEntry(e.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  },

  /** Early versions kept a single diagram. Move it in, and only then drop the old copy. */
  adoptOldDiagram() {
    const saved = localStorage.getItem(OLD_KEY);
    if (!saved) return;
    try {
      const doc = parseDiagram(saved);
      if (doc.tables.length && !library.read(doc.id)) library.write(doc);
      localStorage.removeItem(OLD_KEY);
    } catch {
      // Unreadable or no space: leave it where it is.
    }
  },
};

export const customTypes = {
  load(): string[] {
    try {
      const saved = JSON.parse(localStorage.getItem(TYPES_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.filter((t) => typeof t === 'string') : [];
    } catch {
      return [];
    }
  },
  save: (types: string[]) => localStorage.setItem(TYPES_KEY, JSON.stringify(types)),
  isKey: (key: string | null) => key === TYPES_KEY,
};
