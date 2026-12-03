import { DEFAULT_RECURRENCE, ruleCutBefore, withExceptions, type Recurrence, type RuleException } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { issuedOccurrences, MOVED_ISSUE_DAY_DONE, MOVED_ISSUE_DONE, MOVED_ISSUE_TOO_EARLY, movedIssueRefusal, nextIssueAfterChange, nextIssueDate, recurringPayments } from '../src/services/accounting/recurring-invoices';

/** « Tous les mois le 1er » from 1 December 2026. */
const MONTHLY: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' };
const START = '2026-12-01';

/**
 * The monthly schedule with some exceptions.
 * @param {RuleException[]} exceptions Exceptions.
 * @returns {Recurrence} Rule.
 */
const withThem = (...exceptions: RuleException[]): Recurrence => withExceptions(MONTHLY, exceptions);

describe('recurring invoices: an occurrence « modifiée » is issued on its other day', () => {
  it('issues a moved occurrence on its new date, not on the day of its rule', () => {
    const rule = withThem({ date: '2027-01-01', kind: 'MOVED', startDate: '2027-01-05', reason: 'Fermeture' });
    expect(issuedOccurrences(rule, START, '2026-12-01', '2027-02-28')).toEqual([
      { date: '2026-12-01', day: '2026-12-01' },
      { date: '2027-01-01', day: '2027-01-05' },
      { date: '2027-02-01', day: '2027-02-01' },
    ]);
    expect(issuedOccurrences(rule, START, '2027-01-01', '2027-01-01')).toEqual([]);
    expect(issuedOccurrences(rule, START, '2027-01-05', '2027-01-05')).toEqual([{ date: '2027-01-01', day: '2027-01-05' }]);
  });

  it('finds the next issue date from the moved day, earlier or later than the day of its rule', () => {
    const later = withThem({ date: '2027-01-01', kind: 'MOVED', startDate: '2027-01-05' });
    expect(nextIssueDate(later, START, '2026-12-02')).toBe('2027-01-05');
    expect(nextIssueDate(later, START, '2027-01-06')).toBe('2027-02-01');
    const earlier = withThem({ date: '2027-01-01', kind: 'MOVED', startDate: '2026-12-20' });
    expect(nextIssueDate(earlier, START, '2026-12-02')).toBe('2026-12-20');
    expect(nextIssueDate(earlier, START, '2026-12-21')).toBe('2027-02-01');
  });

  it('expects the payment of a moved occurrence after its new date, with the delay of its model', () => {
    const rule = withThem({ date: '2027-01-01', kind: 'MOVED', startDate: '2027-01-10' });
    expect(recurringPayments(rule, START, '2026-12-01', '2027-02-15', 30)).toEqual([
      { date: '2026-12-01', paidOn: '2026-12-31' },
      { date: '2027-01-01', paidOn: '2027-02-09' },
    ]);
  });

  it('an occurrence « annulée » is neither issued nor expected', () => {
    const rule = withThem({ date: '2027-01-01', kind: 'CANCELLED', reason: 'Congés' });
    expect(issuedOccurrences(rule, START, '2026-12-02', '2027-02-28').map((occurrence) => occurrence.day)).toEqual(['2027-02-01']);
    expect(nextIssueDate(rule, START, '2026-12-02')).toBe('2027-02-01');
    expect(recurringPayments(rule, START, '2026-12-02', '2027-03-31', 0).map((payment) => payment.date)).toEqual(['2027-02-01', '2027-03-01']);
  });
});

describe('recurring invoices: « Celle-ci et les suivantes »', () => {
  it('ends the schedule before the occurrence, an earlier one moved to it or after going with the following ones', () => {
    const rule = withThem({ date: '2027-01-01', kind: 'MOVED', startDate: '2027-02-10' }, { date: '2026-12-01', kind: 'MOVED', startDate: '2026-12-03' });
    const cut = ruleCutBefore(rule, START, '2027-02-01')!;
    expect(issuedOccurrences(cut, START, START, '2027-12-31')).toEqual([{ date: '2026-12-01', day: '2026-12-03' }]);
    expect(nextIssueDate(cut, START, '2026-12-04')).toBeNull();
  });

  it('keeps the earlier occurrences as they are', () => {
    const cut = ruleCutBefore(MONTHLY, START, '2027-03-01')!;
    expect(issuedOccurrences(cut, START, START, '2027-12-31').map((occurrence) => occurrence.day)).toEqual(['2026-12-01', '2027-01-01', '2027-02-01']);
  });
});

describe('recurring invoices: an invoice is never issued twice', () => {
  /** Issued on 1 January (today): its next issue date is 1 February. */
  const issuedToday = { rule: MONTHLY, start: START, nextDate: '2027-02-01' };

  it('refuses to move an occurrence whose invoice is issued', () => {
    expect(movedIssueRefusal(issuedToday, [{ date: '2027-01-01', kind: 'MOVED', startDate: '2027-02-10' }], START, '2027-01-01')).toBe(MOVED_ISSUE_DONE);
    expect(movedIssueRefusal(issuedToday, [{ date: '2027-02-01', kind: 'MOVED', startDate: '2027-02-10' }], START, '2027-01-01')).toBeNull();
  });

  it('refuses to move an occurrence to a day past or before the first invoice', () => {
    expect(movedIssueRefusal(issuedToday, [{ date: '2027-02-01', kind: 'MOVED', startDate: '2026-12-31' }], START, '2027-01-01')).toBe(MOVED_ISSUE_TOO_EARLY);
    expect(movedIssueRefusal(null, [{ date: '2027-01-01', kind: 'MOVED', startDate: '2026-11-30' }], START, '2026-11-01')).toBe(MOVED_ISSUE_TOO_EARLY);
  });

  it('keeps a move already stored, even once past', () => {
    const stored = withThem({ date: '2026-12-01', kind: 'MOVED', startDate: '2026-12-03' });
    expect(movedIssueRefusal({ ...issuedToday, rule: stored }, [{ date: '2026-12-01', kind: 'MOVED', startDate: '2026-12-03' }], START, '2027-01-01')).toBeNull();
  });

  it('a change of the repetition on an issue day does not issue that day again', () => {
    expect(nextIssueAfterChange(issuedToday, withThem({ date: '2027-03-01', kind: 'CANCELLED' }), START, '2027-01-01')).toBe('2027-02-01');
    // Not issued yet today: still to issue today.
    expect(nextIssueAfterChange({ ...issuedToday, nextDate: '2027-01-01' }, MONTHLY, START, '2027-01-01')).toBe('2027-01-01');
  });

  it('a cancelled occurrence of today given back is issued today', () => {
    const cancelled = { rule: withThem({ date: '2027-01-01', kind: 'CANCELLED' }), start: START, nextDate: '2027-02-01' };
    expect(nextIssueAfterChange(cancelled, MONTHLY, START, '2027-01-01')).toBe('2027-01-01');
  });

  it('refuses to move an occurrence onto a day whose invoices are issued', () => {
    expect(movedIssueRefusal(issuedToday, [{ date: '2027-02-01', kind: 'MOVED', startDate: '2027-01-01' }], START, '2027-01-01')).toBe(MOVED_ISSUE_DAY_DONE);
  });

  it('refuses to remove or change the move of an occurrence whose invoice is issued', () => {
    const movedIssued = { rule: withThem({ date: '2027-02-01', kind: 'MOVED', startDate: '2027-01-01' }), start: START, nextDate: '2027-01-02' };
    expect(movedIssueRefusal(movedIssued, [], START, '2027-01-01')).toBe(MOVED_ISSUE_DONE);
    expect(movedIssueRefusal(movedIssued, [{ date: '2027-02-01', kind: 'NONE' }], START, '2027-01-01')).toBe(MOVED_ISSUE_DONE);
    expect(movedIssueRefusal(movedIssued, [{ date: '2027-02-01', kind: 'MOVED', startDate: '2027-01-01' }], START, '2027-01-01')).toBeNull();
  });

  it('a change keeps the invoices still to issue of the days past, each at its date', () => {
    // Nothing issued since 1 December: December and January stay to issue.
    const late = { rule: MONTHLY, start: START, nextDate: '2026-12-01' };
    expect(nextIssueAfterChange(late, withThem({ date: '2027-03-01', kind: 'CANCELLED' }), START, '2027-01-15')).toBe('2026-12-01');
    // The one of December cancelled: January is the next to issue.
    expect(nextIssueAfterChange(late, withThem({ date: '2026-12-01', kind: 'CANCELLED' }), START, '2027-01-15')).toBe('2027-01-01');
    // A later first date (the 15th of each month): its days from then on, those past included.
    expect(nextIssueAfterChange(late, MONTHLY, '2026-12-15', '2027-01-15')).toBe('2026-12-15');
  });

  it('a new rule giving an occurrence on a day already issued starts the next day', () => {
    const daily: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' };
    expect(nextIssueAfterChange(issuedToday, daily, START, '2027-01-01')).toBe('2027-01-02');
  });
});
