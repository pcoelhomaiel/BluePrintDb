const INK = '#0b0f14';

/** Perceived lightness of a #rrggbb colour, from 0 (black) to 1 (white). */
function lightness(hex: string): number {
  const channel = (at: number) => {
    const v = parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Text that stays readable on any header colour. */
export const inkOn = (hex: string) => (lightness(hex) > 0.2 ? INK : '#ffffff');

/** The colour mixed into white. `amount` 1 keeps it whole. */
export const tint = (hex: string, amount: number) =>
  '#' + [1, 3, 5].map((at) => Math.round(255 - (255 - parseInt(hex.slice(at, at + 2), 16)) * amount).toString(16).padStart(2, '0')).join('');

/** Outlines use the header colour, unless it would vanish on white paper. */
export const outlineOf = (hex: string) => (lightness(hex) > 0.82 ? '#b9bfc7' : hex);
