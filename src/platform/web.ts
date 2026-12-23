import type { Files } from './files';

// The File System Access API is Chromium only. Other browsers fall back to downloads and a file input.
interface Handle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
}
interface Pickers {
  showSaveFilePicker?: (options: object) => Promise<Handle>;
  showOpenFilePicker?: (options: object) => Promise<Handle[]>;
}
const pickers = () => window as unknown as Pickers;
const KINDS: Record<string, string> = { '.json': 'BluePrintDb diagram', '.png': 'PNG image', '.svg': 'SVG image' };
const TYPES = [{ description: KINDS['.json'], accept: { 'application/json': ['.json'] } }];

async function unlessCancelled<T>(action: Promise<T>): Promise<T | null> {
  try {
    return await action;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    throw e;
  }
}

function download(data: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

function pickWithInput(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export const webFiles: Files = {
  async open() {
    const { showOpenFilePicker } = pickers();
    if (!showOpenFilePicker) {
      const picked = await pickWithInput();
      return picked && { name: picked.name, text: await picked.text() };
    }
    const handles = await unlessCancelled(showOpenFilePicker.call(window, { types: TYPES }));
    if (!handles) return null;
    const [handle] = handles;
    return { name: handle.name, text: await (await handle.getFile()).text() };
  },

  async exportFile(data, suggestedName) {
    const { showSaveFilePicker } = pickers();
    const extension = suggestedName.slice(suggestedName.lastIndexOf('.'));
    const types = [{ description: KINDS[extension], accept: { [data.type]: [extension] } }];
    let handle: Handle | null;
    try {
      if (!showSaveFilePicker) throw new DOMException('', 'SecurityError');
      handle = await unlessCancelled(showSaveFilePicker.call(window, { suggestedName, types }));
    } catch (e) {
      // No way to ask, or a large image took so long that the browser no longer allows it.
      if (!(e instanceof DOMException && e.name === 'SecurityError')) throw e;
      download(data, suggestedName);
      return { name: suggestedName };
    }
    if (!handle) return null;
    const stream = await unlessCancelled(handle.createWritable());
    if (!stream) return null;
    await stream.write(data);
    await stream.close();
    return { name: handle.name };
  },
};
