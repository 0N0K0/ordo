import type { ReactNode } from 'react';
import { StatTile } from '../page/StatTile';
import * as fmt from '../../lib/format';
import { signedColor } from './signed-text';

interface AmountTileProps {
  label: string;
  value: number;
  hint?: string;
  /** Color of the value. Optional. Default = orange below zero (as money out), none otherwise. */
  color?: string;
  details?: ReactNode;
  loading?: boolean;
  /** The amount could not be loaded (`StatTile`). Optional. */
  failed?: boolean;
}

/**
 * Key figure that is an amount (`StatTile`): orange below zero, as money out; a skeleton while it first loads.
 * @param {AmountTileProps} props Component props.
 * @returns {JSX.Element} Tile.
 */
export function AmountTile({ label, value, hint, color, details, loading, failed }: AmountTileProps) {
  return <StatTile label={label} value={fmt.money(value)} hint={hint} valueColor={color ?? (value < 0 ? signedColor(value) : undefined)} details={details} loading={loading} failed={failed} />;
}
