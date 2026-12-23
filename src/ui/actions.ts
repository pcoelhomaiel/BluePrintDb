import { parseDiagram, serialize } from '../model/file';
import { exampleDiagram } from '../model/example';
import { library } from '../library';
import { addTable, boxesOf, emptyDiagram, fitBoxes, freeSpot, newSize, uniqueName } from '../model/operations';
import { NEW_PACKAGE_SIZE, packageAround, spotInside } from '../model/packages';
import type { Diagram, DiagramType, Kind, Point } from '../model/types';
import { addClass, addPackage, newClassSize } from '../model/uml';
import { exampleClassDiagram } from '../model/umlExample';
import { CLASS_KINDS } from '../model/umlKinds';
import type { ClassKind } from '../model/umlTypes';
import { goTo, goToInNewWindow } from '../navigation';
import { files } from '../platform/files';
import { flushSave, useStore } from '../store';

const store = useStore.getState;

export type BoxKind = Kind | ClassKind | 'package';
const isClassKind = (kind: BoxKind): kind is ClassKind => kind in CLASS_KINDS;

/** A package goes around the selected boxes, if there are any. */
function placePackage(middle: Point) {
  const { doc, tables } = store();
  const chosen = boxesOf(doc).filter((b) => tables.has(b.id));
  if (chosen.length) return addPackage(doc, packageAround(chosen));
  return addPackage(doc, { ...freeSpot(boxesOf(doc), NEW_PACKAGE_SIZE, middle), ...NEW_PACKAGE_SIZE });
}

/** A class goes inside the package that is selected, if it has room. */
function placeClass(kind: ClassKind, middle: Point) {
  const { doc, tables, notify } = store();
  const size = newClassSize(kind);
  const pack = tables.size === 1 && doc.packages.find((p) => tables.has(p.id));
  const inside = pack && spotInside(doc, pack, size);
  if (pack && !inside) notify(`${pack.name} has no room left, so this was added outside. Make the package larger to fit more.`);
  return addClass(doc, inside || freeSpot(boxesOf(doc), size, middle), kind);
}

/** Adds something in free space near the middle of the view and starts naming it. */
export function createBox(kind: BoxKind) {
  const { doc, view, canvas } = store();
  const middle = {
    x: (canvas.width / 2 - view.x) / view.zoom,
    y: (canvas.height / 2 - view.y) / view.zoom,
  };
  const { doc: next, id } =
    kind === 'package' ? placePackage(middle)
      : isClassKind(kind) ? placeClass(kind, middle)
      : addTable(doc, freeSpot(boxesOf(doc), newSize(kind), middle), kind);
  store().commit(next);
  store().selectTables([id]);
  const t = boxesOf(next).find((x) => x.id === id)!;
  const left = view.x + t.x * view.zoom;
  const top = view.y + t.y * view.zoom;
  const visible =
    left > 0 && top > 0 && left + t.width * view.zoom < canvas.width && top + t.height * view.zoom < canvas.height;
  if (!visible) store().centerOn(id);
  store().edit({ tableId: id, part: 'table' });
}

/** Fits the selected tables, or every table when none is selected. */
export function fitSelected() {
  const { doc, tables, commit, notify } = store();
  const next = fitBoxes(doc, tables.size ? tables : undefined);
  if (next === doc) notify('Everything already fits.');
  commit(next);
}

// ---------- files ----------

export const fileName = (doc: Diagram, extension: string) =>
  `${doc.name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').trim() || 'diagram'}.${extension}`;

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Diagrams save themselves as you work; this does it now and says so. */
export function saveDiagram() {
  if (flushSave()) store().notify('Saved in this browser.');
}

export async function exportDiagramFile() {
  const { doc, notify } = store();
  try {
    const saved = await files.exportFile(new Blob([serialize(doc)], { type: 'application/json' }), fileName(doc, 'json'));
    if (saved) notify(`Exported ${saved.name}.`);
  } catch (e) {
    notify(`Could not export the diagram. ${reason(e)}`);
  }
}

export async function openFile() {
  try {
    const opened = await files.open();
    if (!opened) return;
    const pending = { doc: parseDiagram(opened.text), fileName: opened.name };
    if (store().screen === 'home') importDiagram(pending, false);
    else store().ask({ kind: 'import', ...pending });
  } catch (e) {
    store().notify(`Could not open the file. ${reason(e)}`);
  }
}

// ---------- diagrams ----------

/** Puts a diagram in the library and opens it, here or in a new window. */
function openDiagram(doc: Diagram, newWindow: boolean): boolean {
  flushSave();
  try {
    library.write(doc);
  } catch {
    store().notify('The browser has no room left for another diagram. Delete one you no longer need.');
    return false;
  }
  store().ask(null);
  if (newWindow) return goToInNewWindow(doc.id);
  goTo(doc.id);
  return true;
}

export const createDiagram = (name: string, type: DiagramType, newWindow = false) =>
  openDiagram({ ...emptyDiagram(type), name: name.trim() || 'Untitled diagram' }, newWindow);

const exampleOf = (type: DiagramType) => (type === 'class' ? exampleClassDiagram() : exampleDiagram());

export const openExample = (type: DiagramType) => openDiagram(exampleOf(type), false);

/** Fills the empty diagram that is open with the example. */
export const loadExample = () => store().commit((doc) => ({ ...exampleOf(doc.type), id: doc.id, name: doc.name }));

export function importDiagram({ doc, fileName: name }: { doc: Diagram; fileName: string }, newWindow: boolean) {
  flushSave();
  const existing = library.read(doc.id);
  let opening = doc;
  let notice = '';
  if (existing && serialize(existing.doc) !== serialize(doc)) {
    // The file and the copy here have drifted apart. Keep both rather than guess which one matters.
    const taken = library.list().map((e) => e.doc.name);
    opening = { ...doc, id: crypto.randomUUID(), name: uniqueName(doc.name, taken, ' ') };
    notice = `${name} differs from the diagram you have here, so it opened as “${opening.name}”.`;
  }
  if (openDiagram(opening, newWindow) && notice) store().notify(notice);
}
