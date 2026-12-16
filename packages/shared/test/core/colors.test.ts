import { describe, expect, it } from 'vitest';
import { channelsHex, grayscale, hexChannels, shade, tint } from '../../src/core/colors';

describe('colors (#rrggbb)', () => {
  it('reads and writes the channels, two digits each, rounded and kept between 0 and 255', () => {
    expect(hexChannels('#fab005')).toEqual([250, 176, 5]);
    expect(channelsHex([250, 176, 5])).toBe('#fab005');
    expect(channelsHex([0.4, 15.6, 300])).toBe('#0010ff');
    expect(channelsHex([-3, 1, 255])).toBe('#0001ff');
  });

  it('lays a color on white, mixes it with black, grays it', () => {
    expect(tint('#fab005', 0.08)).toBe('#fff9eb');
    expect(tint('#228be6', 1)).toBe('#228be6');
    expect(tint('#228be6', 0)).toBe('#ffffff');
    expect(shade('#228be6', 0.5)).toBe('#114673');
    expect(shade('#228be6', 0)).toBe('#000000');
    expect(grayscale('#ff0000', 0)).toBe('#ff0000');
    expect(grayscale('#ff0000', 1)).toBe('#363636');
  });
});
