import { NumberInput, TextInput, type NumberInputProps, type TextInputProps } from '@mantine/core';
import { useMergedRef } from '@mantine/hooks';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FocusEvent, type KeyboardEvent, type Ref } from 'react';
import { INVALID_CALCULATION_ATTRIBUTE, calculationStart, opensCalculation, pastedCalculation, settleCalculation } from './number-format';

/**
 * Props of a number field: those of Mantine's NumberInput, a ref to its input, and `onBlur` called without its event
 * when the field is left after a calculation (its result is read once shown, on the next tick, when the event is gone).
 */
export type NumberFieldProps = Omit<NumberInputProps, 'onBlur'> & {
  ref?: Ref<HTMLInputElement>;
  /** The field left: with its event, or none once a calculation is worked out. Optional. */
  onBlur?: (event?: FocusEvent<HTMLInputElement>) => void;
};

/** Props of the number only, not given to the text field of a calculation (its own handlers set apart). */
const NUMBER_ONLY_PROPS = new Set([
  'value',
  'defaultValue',
  'onChange',
  'onValueChange',
  'allowLeadingZeros',
  'allowNegative',
  'allowedDecimalSeparators',
  'decimalScale',
  'decimalSeparator',
  'fixedDecimalScale',
  'prefix',
  'suffix',
  'thousandsGroupStyle',
  'isAllowed',
  'valueIsNumericString',
  'type',
  'thousandSeparator',
  'min',
  'max',
  'step',
  'hideControls',
  'clampBehavior',
  'allowDecimal',
  'handlersRef',
  'startValue',
  'stepHoldInterval',
  'stepHoldDelay',
  'withKeyboardEvents',
  'trimLeadingZeroesOnBlur',
  'selectAllOnFocus',
  'onMinReached',
  'onMaxReached',
  'ref',
  'onKeyDown',
  'onPasteCapture',
  'onFocus',
  'onBlur',
  'error',
]);

/** A calculation being typed: its text, the caret to put back, and its error once shown. */
interface Calculation {
  text: string;
  caret: number;
  error: string | null;
}

/**
 * Number field, the one of the app (every other number field is built on it): Mantine's NumberInput, which also takes
 * a simple calculation. Typing an operation sign (`+ - * /`, a minus sign after a digit) or a parenthesis (key, or
 * text given by a virtual keyboard), or pasting a calculation, turns the field into a text field holding the number and
 * what is typed, kept exactly as typed; the calculation is worked out when the field is left or on Enter (Enter keeps
 * the field focused): its result, rounded and brought within the field's bounds (`settleCalculation`), is passed on as
 * if typed, and the field shows a number again; once left, `onBlur` is called on the next tick, the latest one given
 * and without event (what follows reads the result). No calculation (`3 +`, `4 / 0`): « Calcul invalide. » under the
 * field (a negative result where none is allowed: « Nombre négatif impossible. »), nothing passed on, the text kept, and
 * a form sent by `useAppForm` is held back on it. Escape gives the calculation up. Only the result is passed on.
 * @param {NumberFieldProps} props NumberInput props.
 * @returns {JSX.Element} Field.
 */
export function NumberField(props: NumberFieldProps) {
  const { ref, onKeyDown, onPasteCapture, onBlur, onFocus, onChange, error, readOnly, disabled } = props;
  const [calculation, setCalculation] = useState<Calculation | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mergedRef = useMergedRef(ref, inputRef);
  // The props of the last render: what runs after it (a virtual keyboard's text, the blur on the next tick) reads them.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  // While one input takes the place of the other, its focus and blur are not the field's.
  const switching = useRef(false);
  const caret = useRef<number | null>(null);
  const showsNumber = calculation === null;
  useLayoutEffect(() => {
    if (!switching.current) return;
    const input = inputRef.current;
    if (input) {
      input.focus();
      const at = caret.current ?? input.value.length;
      input.setSelectionRange(at, at);
    }
    switching.current = false;
  }, [showsNumber]);

  /**
   * Switches between the number and the calculation, the focus kept in the field.
   * @param {Calculation | null} next Calculation; null: the number.
   * @returns {void}
   */
  const switchTo = useCallback((next: Calculation | null) => {
    switching.current = true;
    caret.current = next?.caret ?? null;
    setCalculation(next);
  }, []);
  /**
   * Opens the calculation with what is typed or pasted in place of the selection.
   * @param {HTMLInputElement} input Number input.
   * @param {string} typed What is typed.
   * @returns {void}
   */
  const open = useCallback(
    (input: HTMLInputElement, typed: string) => {
      const { prefix, suffix, thousandSeparator } = latest.current;
      const end = input.value.length;
      switchTo({ ...calculationStart({ text: input.value, start: input.selectionStart ?? end, end: input.selectionEnd ?? end, typed }, { prefix, suffix, thousandSeparator }), error: null });
    },
    [switchTo],
  );
  // A virtual keyboard gives no key (« Unidentified ») but the text it inserts: an operation sign opens the calculation.
  useEffect(() => {
    const input = inputRef.current;
    if (!showsNumber || !input) return undefined;
    /**
     * Opens the calculation on the text about to be inserted, when it holds one.
     * @param {InputEvent} event Input event.
     * @returns {void}
     */
    const inserting = (event: InputEvent) => {
      const { data } = event;
      const field = latest.current;
      if (!data || field.readOnly || field.disabled) return;
      const before = input.value.slice(0, input.selectionStart ?? input.value.length);
      if (data.length === 1 ? !opensCalculation(data, before, field.allowNegative ?? true) : !pastedCalculation(data)) return;
      event.preventDefault();
      open(input, data);
    };
    input.addEventListener('beforeinput', inserting);
    return () => input.removeEventListener('beforeinput', inserting);
  }, [showsNumber, open]);

  if (!calculation) {
    return (
      <NumberInput
        {...props}
        ref={mergedRef}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          const input = event.currentTarget;
          const before = input.value.slice(0, input.selectionStart ?? input.value.length);
          if (!readOnly && !disabled && !event.ctrlKey && !event.metaKey && !event.altKey && opensCalculation(event.key, before, props.allowNegative ?? true)) {
            event.preventDefault();
            open(input, event.key);
            return;
          }
          onKeyDown?.(event);
        }}
        onPasteCapture={(event: ClipboardEvent<HTMLInputElement>) => {
          const pasted = event.clipboardData.getData('text');
          if (!readOnly && !disabled && pastedCalculation(pasted)) {
            event.preventDefault();
            event.stopPropagation();
            open(event.currentTarget, pasted);
            return;
          }
          onPasteCapture?.(event);
        }}
        onFocus={(event: FocusEvent<HTMLInputElement>) => {
          if (!switching.current) onFocus?.(event);
        }}
        onBlur={(event: FocusEvent<HTMLInputElement>) => {
          if (!switching.current) onBlur?.(event);
        }}
      />
    );
  }

  const rules = {
    decimalScale: props.decimalScale,
    allowDecimal: props.allowDecimal,
    allowNegative: props.allowNegative,
    min: typeof props.min === 'number' ? props.min : undefined,
    max: typeof props.max === 'number' ? props.max : undefined,
    clamp: props.clampBehavior !== 'none',
  };
  /**
   * Works the calculation out: its result passed on, or its error shown.
   * @returns {boolean} The result was passed on.
   */
  const settle = (): boolean => {
    const settled = settleCalculation(calculation.text, rules);
    if ('error' in settled) {
      setCalculation({ ...calculation, error: settled.error });
      return false;
    }
    onChange?.(settled.value);
    return true;
  };
  const textProps = Object.fromEntries(Object.entries(props).filter(([key]) => !NUMBER_ONLY_PROPS.has(key))) as TextInputProps;
  return (
    <TextInput
      {...textProps}
      {...(calculation.error && { [INVALID_CALCULATION_ATTRIBUTE]: '' })}
      ref={mergedRef}
      inputMode="decimal"
      autoComplete="off"
      value={calculation.text}
      error={calculation.error ?? error}
      onChange={(event) => {
        const text = event.currentTarget.value;
        // After its error, the calculation is checked again at each change; the text is never changed.
        const settled = calculation.error ? settleCalculation(text, rules) : null;
        setCalculation({ ...calculation, text, error: settled && 'error' in settled ? settled.error : null });
      }}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          if (settle()) switchTo(null);
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          switchTo(null);
        }
      }}
      onFocus={(event: FocusEvent<HTMLInputElement>) => {
        if (!switching.current) onFocus?.(event);
      }}
      onBlur={() => {
        if (switching.current || !settle()) return;
        setCalculation(null);
        // What follows the field left (a save, a number brought within its bounds) reads the result once it is shown:
        // the onBlur of the next render, without the event of this one (its input is gone).
        setTimeout(() => latest.current.onBlur?.(), 0);
      }}
    />
  );
}
