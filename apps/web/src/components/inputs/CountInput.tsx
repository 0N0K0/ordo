import { type NumberInputProps } from '@mantine/core';
import { NumberField } from './NumberField';
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { countLeft } from './number-format';

interface CountInputProps extends Omit<NumberInputProps, 'value' | 'onChange' | 'min' | 'max'> {
  value: number;
  /** A whole number between its bounds: at each keystroke when it is one, once the field is left otherwise. */
  onChange: (value: number) => void;
  min: number;
  max: number;
  /** Value of a field left empty. Optional. Default = `min`. */
  fallback?: number;
  /**
   * A number below `min` kept as typed when the field is left (a rule saved below it keeps its value, its error said
   * under it); `max` still applies. Optional. Default = brought within both bounds.
   */
  unbounded?: boolean;
}

/**
 * Field of a whole number between bounds (a number of days, a week, an interval): what is typed stays as typed while
 * the field is used (empty, out of the bounds); a whole number within them is passed on at each keystroke; once the
 * field is left, the number is rounded and brought within its bounds (empty: `fallback`), then passed on. The one brick
 * of a bounded number: nothing typed is changed in its `onChange`.
 * @param {CountInputProps} props Component props (and NumberField props).
 * @returns {JSX.Element} Field.
 */
export function CountInput({ value, onChange, min, max, fallback = min, unbounded = false, onBlur, onKeyDown, ...props }: CountInputProps) {
  // What is typed, with the value it goes with: the value changed from outside (another field, an undo) while the field
  // is used, that value shows, what was typed dropped.
  const [draft, setDraft] = useState<{ text: string | number; base: number } | null>(null);
  const typed = draft && draft.base === value ? draft.text : null;
  const within = (number: number) => Number.isInteger(number) && number >= min && number <= max;
  // What follows the field left, once the number brought within its bounds is shown; none once the field is gone.
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(pending.current ?? undefined), []);
  /**
   * The number typed brought within its bounds (`countLeft`), passed on when it changes.
   * @returns {boolean} It changed.
   */
  const settle = (): boolean => {
    const kept = typed === null ? value : countLeft(typed, { min, max, fallback, unbounded });
    setDraft(null);
    if (kept === value) return false;
    onChange(kept);
    return true;
  };
  return (
    <NumberField
      allowDecimal={false}
      {...props}
      min={min}
      max={max}
      clampBehavior="none"
      value={typed ?? value}
      onChange={(next) => {
        const valid = typeof next === 'number' && within(next);
        setDraft({ text: next, base: valid ? next : value });
        if (valid) onChange(next);
      }}
      onBlur={(event: FocusEvent<HTMLInputElement>) => {
        if (!settle()) return onBlur?.(event);
        // What follows the field left (a save) reads the number brought within its bounds, once it is shown.
        pending.current = setTimeout(() => onBlur?.(event), 0);
      }}
      // Enter (a form sent without leaving the field): the number brought within its bounds first.
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') settle();
        onKeyDown?.(event);
      }}
    />
  );
}
