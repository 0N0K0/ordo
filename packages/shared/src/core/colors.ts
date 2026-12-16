import { twoDigits } from './numbers';

/** Red, green and blue channels of a color, each from 0 to 255. */
export type ColorChannels = readonly [number, number, number];

/**
 * Channels of a `#rrggbb` color.
 * @param {string} hex Color (#rrggbb).
 * @returns {ColorChannels} Red, green, blue (0 to 255).
 */
export function hexChannels(hex: string): ColorChannels {
  // eslint-disable-next-line no-restricted-syntax -- hexChannels itself.
  const channel = (index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  return [channel(0), channel(1), channel(2)];
}

/**
 * `#rrggbb` color of some channels, each rounded and kept between 0 and 255.
 * @param {readonly number[]} channels Red, green, blue.
 * @returns {string} Color (#rrggbb).
 */
export function channelsHex(channels: readonly number[]): string {
  // eslint-disable-next-line no-restricted-syntax -- channelsHex itself.
  return `#${channels.map((value) => twoDigits(Math.min(255, Math.max(0, Math.round(value))).toString(16))).join('')}`;
}

/**
 * Color laid on white (mixed with white): a translucent color as it shows on a white page.
 * @param {string} hex Color (#rrggbb).
 * @param {number} ratio Share of the color (0 to 1), its opacity.
 * @returns {string} Lighter color (#rrggbb).
 */
export function tint(hex: string, ratio: number): string {
  return channelsHex(hexChannels(hex).map((value) => 255 - (255 - value) * ratio));
}

/**
 * Color mixed with black.
 * @param {string} hex Color (#rrggbb).
 * @param {number} ratio Share of the color (0 to 1).
 * @returns {string} Darker color (#rrggbb).
 */
export function shade(hex: string, ratio: number): string {
  return channelsHex(hexChannels(hex).map((value) => value * ratio));
}

/**
 * Color grayed as the CSS `grayscale()` filter does: mixed with its luminance.
 * @param {string} hex Color (#rrggbb).
 * @param {number} amount Share of gray (0 to 1).
 * @returns {string} Grayed color (#rrggbb).
 */
export function grayscale(hex: string, amount: number): string {
  const channels = hexChannels(hex);
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return channelsHex(channels.map((value) => value + (luminance - value) * amount));
}
