/** Page backgrounds of the app (Mantine's body), light and dark, as #rrggbb. */
export const PAGE_BACKGROUNDS = { light: '#ffffff', dark: '#242424' } as const;

/** Least contrast of a graphic (an icon) against its background (WCAG 2.1, 1.4.11). */
export const GRAPHIC_CONTRAST = 3;

/**
 * Channels (0–255) of a colour written #rgb or #rrggbb; null for any other writing (a name, a variable…).
 * @param {string} color Colour.
 * @returns {[number, number, number] | null} Red, green, blue.
 */
function hexChannels(color: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const hex = match[1]!.length === 3 ? [...match[1]!].map((digit) => digit + digit).join('') : match[1]!;
  return [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16)) as [number, number, number];
}

/**
 * Relative luminance of a colour (WCAG 2.1).
 * @param {[number, number, number]} channels Red, green, blue (0–255).
 * @returns {number} Luminance, 0 (black) to 1 (white).
 */
function luminance(channels: [number, number, number]): number {
  const [red, green, blue] = channels.map((value) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * Contrast ratio of two colours (WCAG 2.1), 1 to 21; null when one cannot be read (not #rgb nor #rrggbb).
 * @param {string} first Colour.
 * @param {string} second Colour.
 * @returns {number | null} Ratio.
 */
export function contrastRatio(first: string, second: string): number | null {
  const a = hexChannels(first);
  const b = hexChannels(second);
  if (!a || !b) return null;
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * A colour kept for a graphic on a background only when it is readable there (`GRAPHIC_CONTRAST` at least); null
 * otherwise, or when it cannot be read: the caller then uses the colour of the text.
 * @param {string | null | undefined} color Colour wanted.
 * @param {string} background Background (#rgb or #rrggbb).
 * @returns {string | null} Colour, or null.
 */
export function readableOn(color: string | null | undefined, background: string): string | null {
  if (!color) return null;
  const ratio = contrastRatio(color, background);
  return ratio !== null && ratio >= GRAPHIC_CONTRAST ? color : null;
}

/**
 * Colour of a graphic (an icon) drawn on an element filled with a colour, kept only when readable on that fill: its
 * fill when it has one (a chip in a colour), else the page (no fill, transparent); null otherwise, or when either
 * cannot be read: the caller then uses the colour of the text (that of the element).
 * @param {string | null | undefined} color Colour wanted.
 * @param {string | null | undefined} fill Fill of the element (none, `transparent`: the page shows through).
 * @param {string} page Background of the page (#rgb or #rrggbb).
 * @returns {string | null} Colour, or null.
 */
export function readableOnFill(color: string | null | undefined, fill: string | null | undefined, page: string): string | null {
  return readableOn(color, fill && fill !== 'transparent' ? fill : page);
}
