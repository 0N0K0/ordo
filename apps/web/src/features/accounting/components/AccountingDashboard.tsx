import { SimpleGrid, Stack } from '@mantine/core';
import { AmountTile } from '../../../components/money/AmountTile';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';
import { parisToday } from '../../../lib/dates';
import { countOf, plural } from '../../../lib/text';
import { DashboardBoard } from '../../dashboards/components/DashboardBoard';
import { useBillingSummary } from '../hooks/use-billing-summary';
import { useReceivables } from '../../treasury/hooks/use-receivables';

/**
 * Dashboard of the accounting documents: key figures (invoiced this year excluding VAT, credit notes deducted, and the
 * quotes waiting for an answer, as the home page counts them; to cash in and late, as the treasury counts them), then
 * the dashboards of the accounting (invoicing charts only).
 * @returns {JSX.Element} Dashboard.
 */
export function AccountingDashboard() {
  const today = parisToday();
  const { summary, isError: summaryFailed } = useBillingSummary(today);
  const receivables = useReceivables();

  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="md">
        <AmountTile label="Facturé cette année" value={summary?.yearNet ?? 0} hint="HT, avoirs déduits" loading={!summary} failed={summaryFailed} />
        <AmountTile label="À encaisser" value={receivables.receivable} hint="Factures validées non réglées" color="blue" loading={receivables.isPending} failed={receivables.isError} />
        <AmountTile
          label="En retard"
          value={receivables.lateTotal}
          hint={`${countOf(receivables.late.length, 'échéance')} ${plural(receivables.late.length, 'dépassée')}`}
          color={receivables.late.length ? LATE_COLOR : undefined}
          loading={receivables.isPending}
          failed={receivables.isError}
        />
        <AmountTile label="Devis en attente" value={summary?.pendingQuotesNet ?? 0} hint={`HT · ${countOf(summary?.pendingQuotes.length ?? 0, 'devis', 'devis')} ${plural(summary?.pendingQuotes.length ?? 0, 'envoyé')}`} loading={!summary} failed={summaryFailed} />
      </SimpleGrid>
      <DashboardBoard projectId={null} section="ACCOUNTING" title="Facturation" />
    </Stack>
  );
}
