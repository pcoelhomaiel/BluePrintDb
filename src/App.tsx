import { useEffect, type ReactNode } from 'react';
import { Canvas } from './canvas/Canvas';
import { useClassSurface } from './canvas/ClassSurface';
import { useDbSurface } from './canvas/DbSurface';
import { boxesOf } from './model/operations';
import { useStore } from './store';
import { createBox, loadExample } from './ui/actions';
import { Dialogs } from './ui/Dialogs';
import { Home } from './ui/Home';
import { LinkPalette } from './ui/LinkPalette';
import { Panel } from './ui/Panel';
import { TopBar } from './ui/TopBar';

export function App() {
  const { screen, doc, notice } = useStore();
  useEffect(() => {
    document.title = screen === 'home' ? 'BluePrintDb' : `${doc.name} - BluePrintDb`;
  }, [screen, doc.name]);
  return (
    <>
      {screen === 'home' ? <Home /> : <Editor key={doc.id} />}
      <Dialogs />
      <div className="notice" role="status">{notice && <span>{notice}</span>}</div>
    </>
  );
}

const DbCanvas = ({ children }: { children: ReactNode }) => <Canvas surface={useDbSurface()}>{children}</Canvas>;
const ClassCanvas = ({ children }: { children: ReactNode }) => <Canvas surface={useClassSurface()}>{children}</Canvas>;

function Editor() {
  const { doc, view, zoomTo, showAll } = useStore();
  const isClass = doc.type === 'class';
  const TypedCanvas = isClass ? ClassCanvas : DbCanvas;
  const noun = isClass ? 'class' : 'table';
  return (
    <div className="app">
      <TopBar />
      <main>
        <TypedCanvas>
          {isClass && <LinkPalette />}
          {!boxesOf(doc).length && (
            <div className="empty">
              <h1>Start with a {noun}</h1>
              <p>Double-click anywhere on the canvas to add one.</p>
              <div>
                <button className="primary" onClick={() => createBox(noun)}>New {noun}</button>
                <button onClick={() => (loadExample(), showAll())}>Load an example</button>
              </div>
            </div>
          )}
          <div className="zoom">
            <button className="icon" aria-label="Zoom out" onClick={() => zoomTo(view.zoom / 1.2)}>−</button>
            <button onClick={() => zoomTo(1)} title="Zoom to 100%">{Math.round(view.zoom * 100)}%</button>
            <button className="icon" aria-label="Zoom in" onClick={() => zoomTo(view.zoom * 1.2)}>+</button>
            <button onClick={showAll} title="Show the whole diagram (0)">Show all</button>
          </div>
          <p className="hint">Space + drag to pan, Ctrl + scroll to zoom</p>
        </TypedCanvas>
        <Panel />
      </main>
    </div>
  );
}
