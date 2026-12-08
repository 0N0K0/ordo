/** Mantine colors of the series of a chart without color of their own, in order. */
export const CHART_PALETTE = ['blue.6', 'teal.6', 'orange.6', 'grape.6', 'red.6', 'cyan.6', 'lime.6', 'indigo.6', 'pink.6', 'yellow.6'];

/**
 * Color of the series at an index in the palette of the charts (round again after the last one).
 * @param {number} index Index of the series.
 * @returns {string} Mantine color.
 */
export function paletteColor(index: number): string {
  // eslint-disable-next-line no-restricted-syntax -- paletteColor itself.
  return CHART_PALETTE[index % CHART_PALETTE.length];
}

/** Look of the actual part of a balance curve (until today). */
export const REAL_LOOK = { label: 'Réel', color: 'blue.6' } as const;

/** Look of the forecast part of a balance curve (from today): dashed. */
export const FORECAST_LOOK = { label: 'Prévu', color: 'grape.5', strokeDasharray: '5 5' } as const;
