import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME } from '@mantine/core';
import { accountColors, badgeBalance, balanceChart, chosenAccountId, oneValuePerCurve, paymentAccountId, TOTAL_COLOR, TOTAL_KEY } from '../src/features/treasury/lib/account-balances';

/**
 * An account with its balance today.
 * @param {string} id Id.
 * @param {number} balance Balance today.
 * @param {{ archived?: boolean, color?: string | null, navBadge?: boolean, defaultCollection?: boolean }} [options] Archived, color, roles. Optional. Default = open, without color nor role.
 * @returns {object} Account.
 */
const account = (
  id: string,
  balance: number,
  { archived = false, color = null, navBadge = false, defaultCollection = false }: { archived?: boolean; color?: string | null; navBadge?: boolean; defaultCollection?: boolean } = {},
) => ({ id, label: id, balance, archived, color, navBadge, defaultCollection });

const ACCOUNTS = [account('current', 1200), account('savings', -200, { color: '#ff0000' }), account('old', 50, { archived: true })];

/**
 * The accounts with one of them holding a role.
 * @param {'navBadge' | 'defaultCollection'} role Role.
 * @param {string} id Account holding it.
 * @returns {object[]} Accounts.
 */
const withRole = (role: 'navBadge' | 'defaultCollection', id: string) => ACCOUNTS.map((item) => ({ ...item, [role]: item.id === id }));

describe('badgeBalance', () => {
  it('shows all open accounts without account of the badge', () => {
    expect(badgeBalance(ACCOUNTS)).toEqual({ balance: 1000, account: null });
  });

  it('shows the account of the badge when it is open', () => {
    expect(badgeBalance(withRole('navBadge', 'savings'))).toMatchObject({ balance: -200, account: { id: 'savings' } });
  });

  it('falls back to all open accounts when the account of the badge is archived', () => {
    expect(badgeBalance(withRole('navBadge', 'old'))).toEqual({ balance: 1000, account: null });
  });

  it('shows nothing without open account', () => {
    expect(badgeBalance([ACCOUNTS[2]])).toBeNull();
  });
});

describe('paymentAccountId', () => {
  it('proposes the account of the document, else the one by default, else the first open one', () => {
    expect(paymentAccountId(withRole('defaultCollection', 'savings'), 'current')).toBe('current');
    expect(paymentAccountId(withRole('defaultCollection', 'savings'), null)).toBe('savings');
    // An archived account (of the document or by default) is not proposed.
    expect(paymentAccountId(withRole('defaultCollection', 'old'), 'old')).toBe('current');
    expect(paymentAccountId([ACCOUNTS[2]], null)).toBe('');
  });
});

describe('chosenAccountId', () => {
  it('keeps an account of the list, archived too, and drops an unknown one', () => {
    expect(chosenAccountId(ACCOUNTS, 'old')).toBe('old');
    expect(chosenAccountId(ACCOUNTS, 'deleted')).toBeNull();
    expect(chosenAccountId(ACCOUNTS, null)).toBeNull();
  });
});

describe('accountColors', () => {
  it('gives each account its color, else the one of its rank among the open ones in the palette, as CSS colors', () => {
    // eslint-disable-next-line no-restricted-syntax -- accountColors itself, tested.
    expect([...accountColors(ACCOUNTS, DEFAULT_THEME)]).toEqual([
      ['current', 'var(--mantine-color-blue-6)'],
      ['savings', '#ff0000'],
    ]);
    // eslint-disable-next-line no-restricted-syntax -- accountColors itself, tested.
    expect(accountColors([account('a', 0, { archived: true }), account('b', 0)], DEFAULT_THEME).get('b')).toBe('var(--mantine-color-blue-6)');
  });
});

describe('balanceChart', () => {
  const total = [
    { date: '2026-11-03', balance: 900, forecast: false },
    { date: '2026-11-04', balance: 1000, forecast: false },
    { date: '2026-11-04', balance: 1000, forecast: true },
    { date: '2026-11-05', balance: 1300, forecast: true },
  ];

  it('draws one curve, actual then forecast, without curve per account', () => {
    const { rows, lines, legend } = balanceChart({ series: total, from: '2026-11-04', last: '2026-11-30' });
    expect(rows).toEqual([
      { date: '2026-11-04', Réel: 1000, Prévu: 1000 },
      { date: '2026-11-05', Prévu: 1300 },
    ]);
    expect(lines.map((line) => [line.name, line.dashed])).toEqual([
      ['Réel', false],
      ['Prévu', true],
    ]);
    expect(legend).toEqual([]);
  });

  it('draws each account in its color, then the total, each in the legend', () => {
    const accounts = [{ accountId: 'current', series: total.map((point) => ({ ...point, balance: point.balance - 100 })) }];
    const { rows, lines, legend } = balanceChart({ series: total, accounts, labels: new Map([['current', { label: 'Courant', color: 'teal.6' }]]), from: '2026-11-01', last: '2026-11-30' });
    expect(rows[0]).toEqual({ date: '2026-11-03', 'current:real': 800, [`${TOTAL_KEY}:real`]: 900 });
    expect(rows[1]).toMatchObject({ 'current:real': 900, 'current:forecast': 900 });
    expect(lines.map((line) => [line.label, line.color, line.dashed, line.legend])).toEqual([
      ['Courant', 'teal.6', false, 'current'],
      ['Courant (prévu)', 'teal.6', true, 'current'],
      ['Total', TOTAL_COLOR, false, TOTAL_KEY],
      ['Total (prévu)', TOTAL_COLOR, true, TOTAL_KEY],
    ]);
    expect(legend.map((entry) => entry.key)).toEqual(['current', TOTAL_KEY]);
    // Today has both parts: the tooltip keeps the actual one of each curve.
    const today = Object.keys(rows[1])
      .filter((key) => key !== 'date')
      .map((name) => ({ name }));
    expect(oneValuePerCurve(today, lines).map((value) => value.name)).toEqual(['current:real', `${TOTAL_KEY}:real`]);
    expect(oneValuePerCurve([{ name: 'current:forecast' }], lines)).toEqual([{ name: 'current:forecast' }]);
  });
});
