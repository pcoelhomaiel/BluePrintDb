export function uniqueName(base: string, taken: string[], separator = '_'): string {
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base}${separator}${n}`)) n++;
  return `${base}${separator}${n}`;
}
