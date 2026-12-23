import regular from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url';
import bold from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { DiagramDrawing } from '../canvas/DiagramDrawing';
import { diagramBounds } from '../model/layout';
import { boxesOf } from '../model/operations';
import { MONO } from '../model/text';
import type { Diagram } from '../model/types';
import { files } from '../platform/files';
import { useStore } from '../store';
import { fileName } from './actions';

const PAD = 32;

async function fontFace(url: string, weight: number) {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `@font-face{font-family:"JetBrains Mono";font-weight:${weight};src:url(data:font/woff2;base64,${btoa(binary)}) format("woff2")}`;
}

/** Draws the diagram exactly as on the canvas, and embeds the font so it looks the same anywhere. */
export async function renderSvg(doc: Diagram) {
  const bounds = diagramBounds(doc)!;
  const width = Math.ceil(bounds.width + PAD * 2);
  const height = Math.ceil(bounds.height + PAD * 2);
  const css = (await Promise.all([fontFace(regular, 400), fontFace(bold, 700)])).join('');

  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() =>
    root.render(
      <svg
        xmlns="http://www.w3.org/2000/svg" width={width} height={height} fontFamily={MONO}
        viewBox={`${bounds.x - PAD} ${bounds.y - PAD} ${width} ${height}`}
      >
        <style>{css}</style>
        <rect x={bounds.x - PAD} y={bounds.y - PAD} width={width} height={height} fill="#ffffff" />
        <DiagramDrawing doc={doc} />
      </svg>,
    ),
  );
  const source = new XMLSerializer().serializeToString(host.firstElementChild!);
  root.unmount();
  return { source, width, height };
}

export async function renderPng(doc: Diagram): Promise<Blob> {
  const { source, width, height } = await renderSvg(doc);
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(2, 12_000 / Math.max(width, height)); // browsers cap canvas size
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The image is too large.'))), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportImage(format: 'png' | 'svg') {
  const { doc, notify } = useStore.getState();
  if (!boxesOf(doc).length) return notify('There is nothing to export yet.');
  try {
    const blob =
      format === 'png' ? await renderPng(doc) : new Blob([(await renderSvg(doc)).source], { type: 'image/svg+xml' });
    const saved = await files.exportFile(blob, fileName(doc, format));
    if (saved) notify(`Exported ${saved.name}.`);
  } catch (e) {
    notify(`Could not export the image. ${e instanceof Error ? e.message : ''}`);
  }
}
