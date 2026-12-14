import { schemaResolver, useForm, type UseFormReturnType } from '@mantine/form';
import { useEffect, useRef } from 'react';
import { INVALID_CALCULATION_ATTRIBUTE } from '../components/inputs/number-format';
import type { FormSchema } from '../lib/form';

/**
 * Form with the app validation rules: validated on blur, then on every change once a field has an error; not sent while
 * one of its number fields holds a calculation that cannot be worked out (« Calcul invalide. » under it): that field
 * is focused instead.
 * @param {object} options Form options.
 * @param {Values} options.initialValues Initial values.
 * @param {FormSchema} options.schema Standard schema (zod) validating the values.
 * @returns {UseFormReturnType<Values>} Mantine form.
 */
export function useAppForm<Values extends Record<string, unknown>>({ initialValues, schema }: { initialValues: Values; schema: FormSchema }): UseFormReturnType<Values> {
  const formRef = useRef<UseFormReturnType<Values> | null>(null);

  const form = useForm<Values>({
    mode: 'controlled',
    initialValues,
    validate: schemaResolver(schema, { sync: true }),
    validateInputOnBlur: true,
    clearInputErrorOnChange: false,
    onValuesChange: (values, previous) => {
      const current = formRef.current;
      if (!current) return;
      for (const field of Object.keys(values)) {
        if (values[field] !== previous[field] && current.errors[field]) current.validateField(field);
      }
    },
  });

  useEffect(() => {
    formRef.current = form;
  });

  /**
   * Submit handler of the form, held back on a number field whose calculation cannot be worked out.
   * @param {Parameters<typeof form.onSubmit>[0]} handler Called with the values once valid.
   * @param {Parameters<typeof form.onSubmit>[1]} [onError] Called with the errors otherwise. Optional.
   * @returns {ReturnType<typeof form.onSubmit>} Handler of the form's submit event.
   */
  const onSubmit: typeof form.onSubmit = (handler, onError) => (event) => {
    // Sent without an event (a shortcut of an editor of the form): the form of the field being typed in.
    const element = event?.currentTarget ?? document.activeElement?.closest('form');
    const invalid = element?.querySelector<HTMLElement>(`[${INVALID_CALCULATION_ATTRIBUTE}]`);
    if (!invalid) return form.onSubmit(handler, onError)(event);
    event?.preventDefault();
    invalid.focus();
    return undefined;
  };

  return { ...form, onSubmit };
}
