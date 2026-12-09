import { Select } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { itemSelectProps } from '../../../components/items/item-look';
import { formFailureMessage, notifySuccess } from '../../../components/feedback/notify';
import { useShownAccounts } from '../hooks/use-shown-accounts';
import { shownItems } from '../lib/account-balances';

interface AccountSelectFieldProps {
  label: string;
  description?: ReactNode;
  /** Text of the empty choice (« Tous les comptes », « Aucun »). */
  placeholder: string;
  /** Account chosen (null: none). */
  value: string | null;
  /** Saves a choice (null: none). */
  save: (accountId: string | null) => Promise<unknown>;
  /** Toast once saved. */
  done: string;
  readOnly?: boolean;
}

/**
 * Field choosing a treasury account, saved as soon as it is chosen (one field): the open accounts with their avatar in
 * the color they are shown in everywhere (`accountColors`), an archived one only when it is the value; empty: none. The
 * choice shows at once while it is saved; a refusal goes under the field and the value comes back.
 * @param {AccountSelectFieldProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function AccountSelectField({ label, description, placeholder, value, save, done, readOnly }: AccountSelectFieldProps) {
  const { accounts } = useShownAccounts();
  // The choice being saved, over the value it was made from (the value saved then takes over).
  const [pending, setPending] = useState<{ from: string | null; value: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending && pending.from === value ? pending.value : value;
  return (
    <Select
      label={label}
      description={description}
      placeholder={placeholder}
      clearable
      readOnly={readOnly}
      {...itemSelectProps(shownItems(accounts ?? []), shown)}
      value={shown}
      error={error}
      onChange={(accountId) => {
        setPending({ from: value, value: accountId });
        setError(null);
        save(accountId).then(
          () => {
            // Saved: the value given takes over.
            setPending(null);
            notifySuccess(done);
          },
          (failure: unknown) => {
            setPending(null);
            setError(formFailureMessage(failure));
          },
        );
      }}
    />
  );
}
