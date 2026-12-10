import { Button, ColorSwatch, Group, Popover, SegmentedControl, SimpleGrid, Stack, Text, useMantineTheme } from '@mantine/core';
import { MonthPicker, YearPicker } from '@mantine/dates';
import { CALENDAR_SCALE_OPTIONS, type CalendarScale, calendarStart, shiftCalendar } from '@ordo/shared';
import { useState } from 'react';
import { PeriodNav } from '../../../components/page/PeriodNav';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { BlockSkeleton } from '../../../components/feedback/Skeletons';
import { Refreshing } from '../../../components/feedback/Refreshing';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';
import { AmountTile } from '../../../components/money/AmountTile';
import { signedColor } from '../../../components/money/signed-text';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { unarchived } from '../../../lib/archive';
import { parisToday } from '../../../lib/dates';
import { periodName } from '../../../lib/periods';
import { countOf, plural } from '../../../lib/text';
import * as fmt from '../../../lib/format';
import { DashboardBoard } from '../../dashboards/components/DashboardBoard';
import { useActiveWorkspace } from '../../workspaces/api';
import { useTreasuryProjection, type TreasuryAccount } from '../api';
import { projectionPeriod, receivablesOf } from '../lib/receivables';
import { BalanceChart } from './BalanceChart';

/**
 * Balance of each account under the total, one under the other: its color, its label and its balance (orange below
 * zero).
 * @param {{ balances: { id: string, label: string, color: string, balance: number }[] }} props Component props.
 * @returns {JSX.Element} Lines.
 */
function AccountBalanceLines({ balances }: { balances: { id: string; label: string; color: string; balance: number }[] }) {
  return (
    <StackedValues>
      {balances.map((account) => (
        <Group key={account.id} gap={6} wrap="nowrap">
          <ColorSwatch color={account.color} size={8} withShadow={false} />
          <Text size="xs" truncate>
            {account.label}
          </Text>
          <Text size="xs" fw={600} c={account.balance < 0 ? signedColor(account.balance) : undefined} style={{ whiteSpace: 'nowrap' }}>
            {fmt.money(account.balance)}
          </Text>
        </Group>
      ))}
    </StackedValues>
  );
}

interface TreasuryDashboardProps {
  /** Accounts as shown (each in its color). */
  accounts: TreasuryAccount[];
  /** Account chosen on the page, or null for all open accounts. */
  accountId: string | null;
  /** Color of each account, by id. */
  colors: ReadonlyMap<string, string>;
}

/**
 * Dashboard of the treasury: key figures (balance today with that of each account, to cash in, late, balance at the
 * end of the period with its low point), balance curve (actual, then forecast) over a month, a quarter or a calendar
 * year moved with arrows, then the dashboards of the treasury (charts of the treasury only).
 * @param {TreasuryDashboardProps} props Component props.
 * @returns {JSX.Element} Dashboard.
 */
export function TreasuryDashboard({ accounts, accountId, colors }: TreasuryDashboardProps) {
  const today = parisToday();
  // Period of the chart: a month, quarter or calendar year, moved with arrows.
  const [scale, setScale] = useState<CalendarScale>('month');
  const [periodFirst, setPeriodFirst] = useState(() => calendarStart('month', today));
  const [picking, setPicking] = useState(false);
  const { from, last: periodLast, until } = projectionPeriod(scale, periodFirst, today);
  // The balance and the curve of each account: for all accounts only.
  const { data: projection, isPending: projectionPending, isError: projectionError, isPlaceholderData: refreshing } = useTreasuryProjection({ today, from, until, accountId, perAccount: accountId === null });
  const theme = useMantineTheme();
  // A personal workspace has no invoicing: nothing to cash in, no due date passed.
  const { perso } = useActiveWorkspace();
  const { receivable, late, lateTotal } = receivablesOf(projection?.items ?? []);
  const forecastSeries = (projection?.series ?? []).filter((point) => point.forecast && point.date >= from && point.date <= periodLast);
  const lowest = forecastSeries.reduce<(typeof forecastSeries)[number] | null>((low, point) => (!low || point.balance < low.balance ? point : low), null);
  // Balance at the end of the period (actual for a past year).
  const shown = (projection?.series ?? []).filter((point) => point.date >= from && point.date <= periodLast);
  const end = shown.at(-1);
  // All accounts: each one has its balance under the total and its curve, in its color (the same everywhere).
  const looks = new Map(accounts.map((account) => [account.id, { label: account.label, color: colors.get(account.id) ?? theme.colors.gray[6] }]));
  // One open account only: its curve is the total, drawn once.
  const perAccount = accountId || (projection?.accounts.length ?? 0) < 2 ? null : (projection?.accounts ?? null);
  const invoices = !perso;
  // Without projection read, no figure: never a false 0.
  const failed = projectionError && !projection;

  return (
    <Stack gap="md">
      {/* The figures of before stay, dimmed, while those of another account or period load. */}
      <Refreshing active={refreshing}>
        <SimpleGrid cols={{ base: 1, xs: 2, md: invoices ? 4 : 2 }} spacing="md">
          <AmountTile
            label="Solde aujourd’hui"
            value={projection?.balance ?? 0}
            loading={projectionPending}
            failed={failed}
            hint={accountId ? undefined : countOf(unarchived(accounts).length, 'compte')}
            details={
              perAccount ? (
                <AccountBalanceLines balances={perAccount.map((account) => ({ id: account.accountId, label: '', color: 'gray', ...looks.get(account.accountId), balance: account.balance }))} />
              ) : undefined
            }
          />
          {invoices && (
            <>
              <AmountTile label="À encaisser" value={receivable} hint="Factures validées non réglées" color="blue" loading={projectionPending} failed={failed} />
              <AmountTile
                label="En retard"
                value={lateTotal}
                hint={`${countOf(late.length, 'échéance')} ${plural(late.length, 'dépassée')}`}
                color={late.length ? LATE_COLOR : undefined}
                loading={projectionPending}
                failed={failed}
              />
            </>
          )}
          <AmountTile
            label={`${end?.forecast === false ? 'Solde au' : 'Solde prévu au'} ${end ? fmt.day(end.date) : '—'}`}
            value={end?.balance ?? 0}
            loading={projectionPending}
            failed={failed}
            hint={lowest ? `Point bas ${fmt.money(lowest.balance)} le ${fmt.day(lowest.date)}` : undefined}
          />
        </SimpleGrid>
      </Refreshing>

      <SettingsSection
        title="Évolution du solde"
        actions={
          <Group gap="xs">
            <PeriodNav
              current={periodFirst === calendarStart(scale, today)}
              onToday={() => setPeriodFirst(calendarStart(scale, today))}
              onPrevious={() => setPeriodFirst(shiftCalendar(scale, periodFirst, -1))}
              onNext={() => setPeriodFirst(shiftCalendar(scale, periodFirst, 1))}
            >
              <Popover opened={picking} onChange={setPicking} position="bottom" shadow="md" withArrow>
                <Popover.Target>
                  {/* eslint-disable-next-line no-restricted-syntax -- a period picker showing its value (no icon), small and discreet like a field. */}
                  <Button size="xs" variant="subtle" color="gray" miw={150} onClick={() => setPicking((open) => !open)} aria-label={`Choisir la période (${periodName(scale, periodFirst)})`}>
                    {periodName(scale, periodFirst)}
                  </Button>
                </Popover.Target>
                <Popover.Dropdown>
                  {scale === 'year' ? (
                    <YearPicker
                      value={periodFirst}
                      onChange={(value) => {
                        if (value) setPeriodFirst(calendarStart('year', value));
                        setPicking(false);
                      }}
                    />
                  ) : (
                    // A quarter is chosen by one of its months.
                    <MonthPicker
                      value={periodFirst}
                      onChange={(value) => {
                        if (value) setPeriodFirst(calendarStart(scale, value));
                        setPicking(false);
                      }}
                    />
                  )}
                </Popover.Dropdown>
              </Popover>
            </PeriodNav>
            <SegmentedControl
              size="xs"
              aria-label="Durée de la période"
              data={CALENDAR_SCALE_OPTIONS}
              value={scale}
              // The new period contains the first day of the previous one.
              onChange={(value) => {
                setScale(value as CalendarScale);
                setPeriodFirst(calendarStart(value as CalendarScale, periodFirst));
              }}
            />
          </Group>
        }
      >
        {projectionPending ? (
          <BlockSkeleton height={11} />
        ) : (
          <Refreshing active={refreshing}>
            <BalanceChart series={projection?.series ?? []} accounts={perAccount} labels={looks} from={from} last={periodLast} />
          </Refreshing>
        )}
      </SettingsSection>

      <DashboardBoard projectId={null} section="TREASURY" title="Trésorerie" />
    </Stack>
  );
}
