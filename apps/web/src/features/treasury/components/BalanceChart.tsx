import { AreaChart, ChartTooltip } from '@mantine/charts';
import { Center, Chip, Group, Stack } from '@mantine/core';
import { useState } from 'react';
import * as fmt from '../../../lib/format';
import { FORECAST_LOOK } from '../../../lib/chart-colors';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { balanceChart, oneValuePerCurve, TOTAL_KEY } from '../lib/account-balances';
import type { BalancePoint } from '../api';

/** Height of the chart, kept when no curve is shown. */
const CHART_HEIGHT = 264;

interface BalanceChartProps {
  /** Curve of the accounts counted. */
  series: readonly BalancePoint[];
  /** Curve of each account, for all accounts (none: one curve, « Réel » then « Prévu »). */
  accounts?: readonly { accountId: string; series: readonly BalancePoint[] }[] | null;
  /** Label and color (CSS) of each account. */
  labels?: ReadonlyMap<string, { label: string; color: string }>;
  from: string;
  last: string;
}

/**
 * Chart of the balance over a period, in steps, a red line at 0: one curve « Réel » (blue) then « Prévu » (violet,
 * dashed); or, for all accounts, one curve per account in its color (solid until today, dashed after) and a thicker
 * « Total » in the color of the text, none filled, each shown or hidden by its chip of the legend under the chart (all
 * hidden: a message instead of the chart). The tooltip gives one value per curve (today: the actual one).
 * @param {BalanceChartProps} props Component props.
 * @returns {JSX.Element} Chart.
 */
export function BalanceChart({ series, accounts, labels, from, last }: BalanceChartProps) {
  const { rows, lines, legend } = balanceChart({ series, accounts, labels, from, last });
  // Curves hidden by the legend.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const shown = lines.filter((line) => line.legend === null || !hidden.has(line.legend));
  const perAccount = legend.length > 0;
  return (
    <Stack gap="xs">
      {shown.length === 0 ? (
        <Center h={CHART_HEIGHT}>
          <EmptyState compact message="Aucune courbe affichée : cochez un compte ou « Total » sous le graphique." />
        </Center>
      ) : (
        <AreaChart
          h={CHART_HEIGHT}
          data={rows}
          dataKey="date"
          curveType="stepAfter"
          withGradient={!perAccount}
          connectNulls={false}
          withDots={false}
          series={shown.map((line) => ({ name: line.name, label: line.label, color: line.color, ...(line.dashed && { strokeDasharray: FORECAST_LOOK.strokeDasharray }) }))}
          // For all accounts: no fill (the curves cross), the total thicker.
          areaProps={(line) => (perAccount ? { fillOpacity: 0, ...(line.name.startsWith(`${TOTAL_KEY}:`) && { strokeWidth: 3 }) } : {})}
          tooltipProps={{
            // Rendered also while no day is hovered (no label): nothing then.
            content: ({ active, label, payload }) =>
              active && label ? (
                <ChartTooltip label={fmt.day(String(label))} payload={oneValuePerCurve(payload ?? [], lines)} series={shown.map((line) => ({ name: line.name, label: line.label, color: line.color }))} valueFormatter={(value) => fmt.money(value)} />
              ) : null,
          }}
          xAxisProps={{ tickFormatter: (value: string) => fmt.dayShort(value), minTickGap: 40 }}
          valueFormatter={(value) => fmt.money(value)}
          referenceLines={[{ y: 0, color: 'red.5' }]}
          yAxisProps={{ width: 90 }}
        />
      )}
      {perAccount && (
        <Chip.Group multiple value={legend.filter((entry) => !hidden.has(entry.key)).map((entry) => entry.key)} onChange={(values) => setHidden(new Set(legend.map((entry) => entry.key).filter((key) => !values.includes(key))))}>
          <Group gap="xs" justify="center" role="group" aria-label="Courbes affichées">
            {legend.map((entry) => (
              <Chip key={entry.key} value={entry.key} size="xs" variant="light" color={entry.color}>
                {entry.label}
              </Chip>
            ))}
          </Group>
        </Chip.Group>
      )}
    </Stack>
  );
}
