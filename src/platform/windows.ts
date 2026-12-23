/** Opens a diagram beside the current one. Returns false when the browser blocks the window. */
export function openWindow(hash: string): boolean {
  const width = Math.min(1400, Math.round(screen.availWidth * 0.8));
  const height = Math.min(900, Math.round(screen.availHeight * 0.85));
  const url = location.pathname + location.search + hash;
  return window.open(url, '_blank', `popup,width=${width},height=${height},left=60,top=40`) !== null;
}
