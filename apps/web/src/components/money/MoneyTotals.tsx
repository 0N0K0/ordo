import { Group, Text } from '@mantine/core';
import { Fragment } from 'react';

/** One total of a summary of money: its amount written, named or not. */
export interface MoneyTotalPart {
  /** Name before the amount (« Total HT »…). Optional. Default = none (money in and out). */
  label?: string;
  /** Amount written (« 1 200,00 € », « +30,00 € »). */
  text: string;
}

/**
 * Totals of money on one line, separated by « · »: each amount in monospace (its figures aligned), after its name. The
 * total of a group of rows of a table, at the right end of its heading (`inOutGroupSummary`, `moneyGroupSummary`).
 * @param {{ parts: readonly MoneyTotalPart[] }} props Component props: the totals, in their order.
 * @returns {JSX.Element} Totals.
 */
export function MoneyTotals({ parts }: { parts: readonly MoneyTotalPart[] }) {
  return (
    <Group component="span" gap={4} wrap="nowrap" style={{ whiteSpace: 'nowrap' }}>
      {parts.map((part, index) => (
        // eslint-disable-next-line no-restricted-syntax -- totals of a heading, read only: their place is their key.
        <Fragment key={index}>
          {index > 0 && <span aria-hidden>·</span>}
          {part.label && <span>{part.label}</span>}
          <Text span inherit ff="monospace">
            {part.text}
          </Text>
        </Fragment>
      ))}
    </Group>
  );
}
