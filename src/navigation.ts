import { library } from './library';
import { openWindow } from './platform/windows';
import { flushSave, useStore } from './store';

// The address says what is open: "#/d/<id>" is a diagram, anything else is the start screen.
// That is what lets Back work and lets two windows hold two diagrams.

export const HOME = '#/';
export const hrefFor = (id: string) => `#/d/${encodeURIComponent(id)}`;

export const goHome = () => (location.hash = HOME);

export function goTo(id: string) {
  if (location.hash === hrefFor(id)) syncWithAddress();
  else location.hash = hrefFor(id);
}

export function goToInNewWindow(id: string) {
  const opened = openWindow(hrefFor(id));
  if (!opened) useStore.getState().notify('The browser blocked the new window. Allow pop-ups for this page, or open it from your diagrams.');
  return opened;
}

export function syncWithAddress() {
  flushSave();
  const { showHome, showDiagram, notify } = useStore.getState();
  const id = /^#\/d\/(.+)$/.exec(location.hash)?.[1];
  if (!id) return showHome();
  const entry = library.read(decodeURIComponent(id));
  if (entry) return showDiagram(entry.doc);
  history.replaceState(null, '', HOME);
  showHome();
  notify('That diagram is no longer here.');
}
