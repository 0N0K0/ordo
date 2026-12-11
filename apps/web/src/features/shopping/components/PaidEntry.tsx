import { Anchor, Group } from '@mantine/core';
import { BankIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { PAGES } from '../../../app/pages';
import { paidEntryText, SHARED_AMOUNT, SHARED_REASON } from '../lib/order-format';

interface PaidEntryProps {
  /** List or order, with the treasury entry paying it. */
  payer: { entry: { label: string; date: string; amount: number } | null; entryShared: boolean };
}

/**
 * The treasury entry paying a list (its items in no order) or an order, under its name on its page: its label, amount
 * and day, a link to the treasury, « (partagé : …) » when it pays another list or order too; nothing without entry.
 * @param {PaidEntryProps} props Component props.
 * @returns {JSX.Element | null} Entry.
 */
export function PaidEntry({ payer }: PaidEntryProps) {
  if (!payer.entry) return null;
  return (
    <Group gap={4} wrap="nowrap">
      <BankIcon aria-hidden size={14} />
      <Anchor component={Link} to={PAGES.treasury.path} size="sm">
        {paidEntryText(payer.entry)}
        {payer.entryShared && ` (${SHARED_AMOUNT} : ${SHARED_REASON})`}
      </Anchor>
    </Group>
  );
}
