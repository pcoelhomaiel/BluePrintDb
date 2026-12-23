export const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';

const cache = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null | undefined;

export function textWidth(text: string, size: number, weight = 400): number {
  const key = `${weight}|${size}|${text}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  if (ctx === undefined) {
    ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  let width = text.length * size * 0.6; // JetBrains Mono advance; used outside the browser
  if (ctx) {
    ctx.font = `${weight} ${size}px ${MONO}`;
    width = ctx.measureText(text).width;
  }
  if (cache.size > 5000) cache.clear();
  cache.set(key, width);
  return width;
}

export function truncate(text: string, maxWidth: number, size: number, weight = 400): string {
  if (textWidth(text, size, weight) <= maxWidth) return text;
  let end = text.length;
  while (end > 0 && textWidth(`${text.slice(0, end)}...`, size, weight) > maxWidth) end--;
  return end > 0 ? `${text.slice(0, end)}...` : '';
}
