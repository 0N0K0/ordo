import { getThemeColor, type MantineTheme } from '@mantine/core';
import { sumOf } from '@ordo/shared';
import { FORECAST_LOOK, paletteColor, REAL_LOOK } from '../../../lib/chart-colors';
import { unarchived } from '../../../lib/archive';

/** An account as the balances need it. */
interface BalanceAccount {
  id: string;
  label: string;
  color: string | null;
  archived: boolean;
  /** Its balance today. */
  balance: number;
  /** The account of the badge of the menu. */
  navBadge: boolean;
  /** The account invoices and credit notes are collected on by default. */
  defaultCollection: boolean;
}

/** A point of a balance curve. */
interface CurvePoint {
  date: string;
  balance: number;
  forecast: boolean;
}

/**
 * Color of each account, the same everywhere (its avatar, its balance under the total, its curve): its own, else for
 * an open account the color of its rank among the open ones in the palette of the charts, as a CSS color (a swatch does
 * not read the colors of the theme); an archived account without color has none.
 * @param {readonly BalanceAccount[]} accounts Accounts, in their order.
 * @param {MantineTheme} theme Theme of the app.
 * @returns {Map<string, string>} CSS color by account id.
 */
export function accountColors(accounts: readonly Pick<BalanceAccount, 'id' | 'color' | 'archived'>[], theme: MantineTheme): Map<string, string> {
  const rank = new Map(unarchived(accounts).map((account, index) => [account.id, index]));
  return new Map(
    accounts.flatMap((account) => {
      const index = rank.get(account.id);
      const color = account.color ?? (index === undefined ? null : paletteColor(index));
      return color ? [[account.id, getThemeColor(color, theme)] as const] : [];
    }),
  );
}

/**
 * Accounts with the color they are shown in (`shownColor`, from `accountColors`), their own `color` kept as stored.
 * @param {readonly T[]} accounts Accounts.
 * @param {ReadonlyMap<string, string>} colors Color of each (`accountColors`).
 * @returns {(T & { shownColor: string | null })[]} Accounts, each with its color shown.
 */
export function withAccountColors<T extends { id: string; color?: string | null }>(accounts: readonly T[], colors: ReadonlyMap<string, string>): (T & { shownColor: string | null })[] {
  return accounts.map((account) => ({ ...account, shownColor: colors.get(account.id) ?? account.color ?? null }));
}

/**
 * Accounts as the display bricks read them (a select, the chips of a column): their `color` is the one they are shown
 * in. Never given to a form of the account (its own color is `color` of `withAccountColors`).
 * @param {readonly T[]} accounts Accounts with their color shown.
 * @returns {T[]} Accounts for display.
 */
export function shownItems<T extends { color?: string | null; shownColor: string | null }>(accounts: readonly T[]): T[] {
  return accounts.map((account) => ({ ...account, color: account.shownColor }));
}

/**
 * Account chosen on the treasury page from the address: one of the accounts (archived ones too), else none (all open
 * accounts): an account deleted, or an unknown id, shows them all.
 * @param {readonly { id: string }[]} accounts Accounts.
 * @param {string | null} id Account of the address.
 * @returns {string | null} Account chosen, or null for all open accounts.
 */
export function chosenAccountId(accounts: readonly { id: string }[], id: string | null): string | null {
  return id && accounts.some((account) => account.id === id) ? id : null;
}

/**
 * Open account holding a role (an archived one is read as none).
 * @param {readonly T[]} accounts Accounts.
 * @param {'navBadge' | 'defaultCollection'} role Role.
 * @returns {T | null} Account, or null.
 */
export function accountWithRole<T extends Pick<BalanceAccount, 'archived' | 'navBadge' | 'defaultCollection'>>(accounts: readonly T[], role: 'navBadge' | 'defaultCollection'): T | null {
  return unarchived(accounts).find((account) => account[role]) ?? null;
}

/**
 * Balance of the day the treasury badge of the menu shows: of its account when it is open, else of all open accounts
 * (no account chosen, or the chosen one archived or deleted); none without open account.
 * @param {readonly T[]} accounts Accounts with their balance today.
 * @returns {{ balance: number, account: T | null } | null} Balance and its account (null: all open accounts).
 */
export function badgeBalance<T extends Pick<BalanceAccount, 'id' | 'archived' | 'balance' | 'navBadge' | 'defaultCollection'>>(accounts: readonly T[]): { balance: number; account: T | null } | null {
  const open = unarchived(accounts);
  if (open.length === 0) return null;
  const account = accountWithRole(open, 'navBadge');
  return { balance: account ? account.balance : sumOf(open, (item) => item.balance), account };
}

/**
 * Account a payment of a document is recorded on, at first: the account the document is collected on, else the account
 * of collection by default, else the first one — open ones only.
 * @param {readonly T[]} accounts Accounts.
 * @param {string | null | undefined} collectionAccountId Account of collection of the document.
 * @returns {string} Account id, empty without open account.
 */
export function paymentAccountId<T extends Pick<BalanceAccount, 'id' | 'archived' | 'navBadge' | 'defaultCollection'>>(accounts: readonly T[], collectionAccountId: string | null | undefined): string {
  const open = unarchived(accounts);
  return (open.find((account) => account.id === collectionAccountId) ?? accountWithRole(open, 'defaultCollection') ?? open[0])?.id ?? '';
}

/** A curve drawn on the chart of the balance. */
export interface BalanceLine {
  /** Key of its values in the rows. */
  name: string;
  label: string;
  color: string;
  /** Forecast: dashed. */
  dashed: boolean;
  /** Key of its entry in the legend (an account id, or `TOTAL_KEY`); none: always shown. */
  legend: string | null;
  /** Curve it is a part of (its actual and forecast parts): one value of it in the tooltip. */
  curve: string;
}

/** Key of the total of all accounts in the legend of the chart. */
export const TOTAL_KEY = 'total';

/** Color of the total of all accounts on the chart: the color of the text, readable in both color schemes. */
export const TOTAL_COLOR = 'var(--mantine-color-text)';

/**
 * Rows and curves of the chart of the balance over a period, one row per day (actual and forecast curves meet today):
 * one curve « Réel » then « Prévu » (one account, or no curve per account given); or, for all accounts, one per account
 * (its color, solid until today, dashed after) and the « Total » of them all, each in the legend.
 * @param {{ series: readonly CurvePoint[], accounts?: readonly { accountId: string, series: readonly CurvePoint[] }[] | null, labels?: ReadonlyMap<string, { label: string, color: string }>, from: string, last: string }} input Curve of all accounts counted, curves of each (none: one curve), their labels and colors, first and last days.
 * @returns {{ rows: Record<string, number | string>[], lines: BalanceLine[], legend: { key: string, label: string, color: string }[] }} Chart.
 */
export function balanceChart(input: {
  series: readonly CurvePoint[];
  accounts?: readonly { accountId: string; series: readonly CurvePoint[] }[] | null;
  labels?: ReadonlyMap<string, { label: string; color: string }>;
  from: string;
  last: string;
}): { rows: Record<string, number | string>[]; lines: BalanceLine[]; legend: { key: string; label: string; color: string }[] } {
  const rows = new Map<string, Record<string, number | string>>();
  /**
   * Puts a curve in the rows, its actual and forecast points under their keys.
   * @param {readonly CurvePoint[]} points Curve.
   * @param {string} real Key of the actual points.
   * @param {string} forecast Key of the forecast points.
   * @returns {void}
   */
  const put = (points: readonly CurvePoint[], real: string, forecast: string) => {
    for (const point of points) {
      if (point.date < input.from || point.date > input.last) continue;
      const row = rows.get(point.date) ?? { date: point.date };
      row[point.forecast ? forecast : real] = point.balance;
      rows.set(point.date, row);
    }
  };
  if (!input.accounts) {
    put(input.series, REAL_LOOK.label, FORECAST_LOOK.label);
    return {
      rows: [...rows.values()],
      lines: [
        { name: REAL_LOOK.label, label: REAL_LOOK.label, color: REAL_LOOK.color, dashed: false, legend: null, curve: TOTAL_KEY },
        { name: FORECAST_LOOK.label, label: FORECAST_LOOK.label, color: FORECAST_LOOK.color, dashed: true, legend: null, curve: TOTAL_KEY },
      ],
      legend: [],
    };
  }
  const lines: BalanceLine[] = [];
  const legend: { key: string; label: string; color: string }[] = [];
  /**
   * Adds the curve of an account or of the total: in the rows, its two lines and its entry of the legend.
   * @param {string} key Account id, or `TOTAL_KEY`.
   * @param {string} label Its label.
   * @param {string} color Its color.
   * @param {readonly CurvePoint[]} points Its curve.
   * @returns {void}
   */
  const add = (key: string, label: string, color: string, points: readonly CurvePoint[]) => {
    put(points, `${key}:real`, `${key}:forecast`);
    lines.push(
      { name: `${key}:real`, label, color, dashed: false, legend: key, curve: key },
      { name: `${key}:forecast`, label: `${label} (prévu)`, color, dashed: true, legend: key, curve: key },
    );
    legend.push({ key, label, color });
  };
  input.accounts.forEach((account, index) => {
    const look = input.labels?.get(account.accountId);
    add(account.accountId, look?.label ?? '', look?.color ?? paletteColor(index), account.series);
  });
  add(TOTAL_KEY, 'Total', TOTAL_COLOR, input.series);
  return { rows: [...rows.values()], lines, legend };
}

/**
 * Values of the tooltip of a day: one per curve, the actual one when the day has both (today), in the order given.
 * @param {readonly T[]} values Values of the day, by the name of their line.
 * @param {readonly BalanceLine[]} lines Lines of the chart.
 * @returns {T[]} Values kept.
 */
export function oneValuePerCurve<T extends { name?: string | number }>(values: readonly T[], lines: readonly BalanceLine[]): T[] {
  const lineOf = new Map(lines.map((line) => [line.name, line]));
  const real = new Set(values.flatMap((value) => (lineOf.get(String(value.name))?.dashed === false ? [lineOf.get(String(value.name))!.curve] : [])));
  return values.filter((value) => {
    const line = lineOf.get(String(value.name));
    return !line?.dashed || !real.has(line.curve);
  });
}
