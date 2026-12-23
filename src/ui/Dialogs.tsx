import { useEffect, useRef, useState, type ReactNode } from 'react';
import { library } from '../library';
import type { DiagramType } from '../model/types';
import { useStore, type Dialog } from '../store';
import { createDiagram, importDiagram } from './actions';
import { TypeChoice } from './TypeChoice';

export function Dialogs() {
  const dialog = useStore((s) => s.dialog);
  if (!dialog) return null;
  if (dialog.kind === 'new') return <NewDialog />;
  if (dialog.kind === 'import') return <ImportDialog dialog={dialog} />;
  return <DeleteDialog dialog={dialog} />;
}

function Modal({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { ask } = useStore.getState();
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref} aria-label={title} onClose={() => ask(null)}
      onPointerDown={(e) => e.target === ref.current && ask(null)}
    >
      <div className="dialog-body">
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

/** Where a diagram opens. From the start screen there is nothing to keep open, so it is not a question. */
function WhereButtons({ here, open }: { here: string; open: (newWindow: boolean) => void }) {
  const { screen, doc } = useStore();
  if (screen === 'home') return <div className="buttons"><button className="primary">{here}</button></div>;
  return (
    <>
      <p className="quiet">If you open it here, “{doc.name}” is saved first and stays in your diagrams.</p>
      <div className="buttons">
        <button type="button" onClick={() => open(false)}>Save and open here</button>
        <button className="primary">Open in a new window</button>
      </div>
    </>
  );
}

function NewDialog() {
  const [name, setName] = useState('');
  const inEditor = useStore((s) => s.screen === 'editor');
  const [type, setType] = useState<DiagramType>('db');
  const open = (newWindow: boolean) => createDiagram(name, type, newWindow);
  return (
    <Modal title="New diagram">
      <form onSubmit={(e) => (e.preventDefault(), open(inEditor))}>
        <label className="field-label" htmlFor="new-name">Name</label>
        <input id="new-name" type="text" autoFocus autoComplete="off" placeholder="Untitled diagram" value={name} onChange={(e) => setName(e.target.value)} />
        <TypeChoice value={type} onChange={setType} />
        <WhereButtons here="Create diagram" open={open} />
      </form>
    </Modal>
  );
}

function ImportDialog({ dialog }: { dialog: Dialog & { kind: 'import' } }) {
  return (
    <Modal title={`Open ${dialog.fileName}`}>
      <form onSubmit={(e) => (e.preventDefault(), importDiagram(dialog, true))}>
        <WhereButtons here="Open" open={(newWindow) => importDiagram(dialog, newWindow)} />
      </form>
    </Modal>
  );
}

function DeleteDialog({ dialog }: { dialog: Dialog & { kind: 'delete' } }) {
  const { ask } = useStore.getState();
  return (
    <Modal title={`Delete “${dialog.name}”?`}>
      <p className="quiet">This removes it from your diagrams and cannot be undone. Files you exported are not touched.</p>
      <div className="buttons">
        <button autoFocus onClick={() => ask(null)}>Keep it</button>
        <button className="danger" onClick={() => (library.remove(dialog.id), ask(null))}>Delete diagram</button>
      </div>
    </Modal>
  );
}
