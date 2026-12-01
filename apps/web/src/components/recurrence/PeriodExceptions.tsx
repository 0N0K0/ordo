import { Group, SegmentedControl, Stack } from '@mantine/core';
import { addDays, exceptionEnd, exceptionOverlapError, exceptionTakenRefusal, type DatedException, type RuleExceptionKind } from '@ordo/shared';
import { useState, type ReactNode } from 'react';
import { AddItemButton } from '../actions/AddItemButton';
import { PeriodField } from '../inputs/PeriodField';
import { parisToday } from '../../lib/dates';
import { ExceptionsList, type ExceptionEntry, type ExceptionsAdd } from './ExceptionsList';
import { ReasonField } from './ReasonField';

/** What every exception changed in the list has: its day or period, its kind, its reason, the day it moves to. */
export interface PeriodException {
  date: string;
  to?: string | null;
  kind: RuleExceptionKind;
  reason?: string | null;
  startDate?: string | null;
}

/** Changes of an exception made in its card: its period, its kind, its reason. */
export type PeriodExceptionChange = Partial<Pick<PeriodException, 'date' | 'to' | 'kind' | 'reason'>>;

/** Words of the kinds offered, for a day and for a period. */
const KIND_CHOICES: Record<RuleExceptionKind, [string, string]> = {
  NONE: ['Supprimée', 'Supprimées'],
  CANCELLED: ['Annulée', 'Annulées'],
  MOVED: ['Modifiée', 'Modifiées'],
};

interface PeriodExceptionsProps<E extends PeriodException> {
  /** Exceptions of the item (its own ones). */
  exceptions: readonly E[];
  onChange: (exceptions: E[]) => void;
  /** An exception in words (`exceptionInWords`). */
  text: (exception: E) => string;
  /** Kinds an exception may take here, the first one that of a new one (one only: no choice shown). */
  kinds: readonly RuleExceptionKind[];
  /** Exception once changed in its card (its period, kind or reason): its own fields follow (another kind, other hours…). */
  changed: (exception: E, changes: PeriodExceptionChange) => E;
  /** Fields of what an exception « modifiée » changes (hours, amount, time…). Optional: none. */
  changeFields?: (exception: E, onChange: (next: E) => void) => ReactNode;
  /** Restores an exception (default: taken out of the list). Optional. */
  onRestore?: (exception: E) => void;
  /** Other exceptions shown among them (inherited ones, those kept elsewhere), their days taken. Optional. */
  others?: readonly ExceptionEntry[];
  /** Days of other exceptions (their days taken: no other one there). Optional. */
  taken?: readonly DatedException[];
  /** « Supprimer une occurrence »: an occurrence of a day of the rule « supprimée ». Optional. */
  add?: ExceptionsAdd;
  /** Above the list (help). Optional. */
  header?: ReactNode;
  /**
   * The list written keeps one exception per day or period (a rule's, `withExceptions`): the exact days of another one
   * stay in the field with their refusal, not written. Optional. Default = written, refused as any overlap.
   */
  onePerDays?: boolean;
}

/** Keys given to the exceptions in the list, one per exception object (`keyOf`). */
interface ExceptionKeys {
  ids: WeakMap<object, string>;
  next: number;
}

/**
 * Key of an exception in the list: given once to its object, kept when it is replaced by its change (`replaced`), so
 * that a card keeps its place and its fold whatever its days become or the others do.
 * @param {ExceptionKeys} keys Keys given so far.
 * @param {object} exception Exception.
 * @param {object} [replaced] Exception it replaces. Optional.
 * @returns {string} Key.
 */
function keyOf(keys: ExceptionKeys, exception: object, replaced?: object): string {
  const known = keys.ids.get(exception) ?? (replaced && keys.ids.get(replaced));
  const key = known ?? `exception-${(keys.next += 1)}`;
  keys.ids.set(exception, key);
  return key;
}

/** Days looked at for the first day of a new exception (a year). */
const FREE_DAY_SCAN = 366;

/**
 * Day a new exception starts on: the first one from today without an exception, a day of the rule when it says which
 * (none within a year: today).
 * @param {readonly DatedException[]} exceptions Exceptions there.
 * @param {(day: string) => boolean} [isDay] Whether a day is one of the rule. Optional. Default = every day.
 * @returns {string} Day.
 */
function freeDay(exceptions: readonly DatedException[], isDay: (day: string) => boolean = () => true): string {
  const today = parisToday();
  for (let day = today, scanned = 0; scanned < FREE_DAY_SCAN; day = addDays(day, 1), scanned += 1) {
    if (isDay(day) && !exceptions.some((exception) => exception.date <= day && day <= exceptionEnd(exception))) return day;
  }
  return today;
}

/**
 * Whether an exception is a day « supprimée » alone, without reason: shown as such in the list, without settings.
 * @param {PeriodException} exception Exception.
 * @returns {boolean} A day deleted alone.
 */
const isDeletedDay = (exception: PeriodException): boolean => exception.kind === 'NONE' && exceptionEnd(exception) === exception.date && !exception.reason;

/**
 * Exceptions of a repetition to change, the same for every repetition (`ExceptionsList`): each one a day or a period
 * (« Période »), « supprimée », « annulée » or « modifiée » (the kinds offered) with what it changes (`changeFields`),
 * and its reason (« Motif », 250 characters); « Ajouter une exception » adds one over a period, « Supprimer une
 * occurrence » a day « supprimée » (`add`), each restored. A day deleted alone without reason (when the list opened,
 * or added by « Supprimer une occurrence ») has no settings; an exception moved to another day keeps its day (no
 * « Période », no kind). An exception on a day another one has is refused under its « Période »
 * (`exceptionOverlapError`: « Le 5 août 2026 a déjà une exception : changez-la ou choisissez d’autres jours. »); the
 * modal applying them refuses it too; in a list keeping one per day or period (`onePerDays`), the exact days of another
 * one stay in its field with that refusal, not written (it would take the place of the other). Each card keeps its key, given to its exception and passed to the one replacing
 * it: changing its « Période » keeps its fold and its place in the list until the field is left.
 * @template E
 * @param {PeriodExceptionsProps<E>} props Component props.
 * @returns {JSX.Element} List.
 */
export function PeriodExceptions<E extends PeriodException>({ exceptions, onChange, text, kinds, changed, changeFields, onRestore, others = [], taken = [], add, header, onePerDays = false }: PeriodExceptionsProps<E>) {
  // The period whose start is being edited keeps its place in the list until the field is left.
  const [editing, setEditing] = useState<{ key: string; day: string } | null>(null);
  // Days chosen for an exception that are exactly those of another one: kept in its field with the refusal, not
  // written (a list keeps one exception per day or period: it would take the place of the other).
  const [twin, setTwin] = useState<{ key: string; from: string; to: string } | null>(null);
  // Days deleted alone (when the list opened, or added by « Supprimer une occurrence »): no settings; any exception
  // changed since (a new object) has its settings.
  const [deletedDays] = useState<ReadonlySet<object>>(() => new Set(exceptions.filter(isDeletedDay)));
  const [addedDays, setAddedDays] = useState<ReadonlySet<string>>(new Set());
  const [keys] = useState<ExceptionKeys>(() => ({ ids: new WeakMap(), next: 0 }));
  const overlap = exceptionOverlapError([...taken, ...exceptions]);
  const refused = overlap && overlap.index >= taken.length ? { index: overlap.index - taken.length, message: overlap.message } : null;
  /**
   * Replaces an exception.
   * @param {number} index Exception.
   * @param {E} next Exception instead.
   * @returns {void}
   */
  const replace = (index: number, next: E) => {
    // The change keeps the key of the exception it replaces.
    keyOf(keys, next, exceptions[index]);
    onChange(exceptions.map((other, position) => (position === index ? next : other)));
  };
  const entries: ExceptionEntry[] = exceptions.map((exception, index) => {
    const key = keyOf(keys, exception);
    // Still the exact days of another one (that one restored or changed since: gone).
    const pending = twin?.key === key && exceptions.some((other, position) => position !== index && other.date === twin.from && exceptionEnd(other) === twin.to) ? twin : null;
    const error = pending ? exceptionTakenRefusal(pending.from) : refused?.index === index ? refused.message : undefined;
    const moved = Boolean(exception.startDate);
    const several = exceptionEnd(exception) > exception.date;
    // A refusal shows the settings of its exception, where it is said.
    const plain = isDeletedDay(exception) && (deletedDays.has(exception) || addedDays.has(exception.date)) && !error;
    return {
      key,
      day: editing?.key === key ? editing.day : exception.date,
      to: exception.to ?? null,
      text: text(exception),
      onRestore: () => {
        setEditing(null);
        setTwin(null);
        if (onRestore) onRestore(exception);
        else onChange(exceptions.filter((_, position) => position !== index));
      },
      body: plain ? undefined : (
        <Stack gap="xs">
          <Group gap={6} wrap="nowrap" align="flex-end">
            {!moved && (
              <PeriodField
                label="Période"
                size="xs"
                w={280}
                required
                error={error}
                value={pending ? [pending.from, pending.to] : [exception.date, exceptionEnd(exception)]}
                onChange={([from, to]) => {
                  if (!from || !to) return;
                  if (editing?.key !== key) setEditing({ key, day: exception.date });
                  const same = onePerDays && exceptions.some((other, position) => position !== index && other.date === from && exceptionEnd(other) === to);
                  setTwin(same ? { key, from, to } : null);
                  if (!same) replace(index, changed(exception, { date: from, to: to > from ? to : null }));
                }}
                onBlur={[() => setEditing(null), () => setEditing(null)]}
              />
            )}
            <ReasonField value={exception.reason} onChange={(reason) => replace(index, changed(exception, { reason }))} />
          </Group>
          {!moved && kinds.length > 1 && (
            <SegmentedControl
              size="xs"
              aria-label="Sorte d’exception"
              value={exception.kind}
              data={kinds.map((kind) => ({ value: kind, label: KIND_CHOICES[kind][several ? 1 : 0] }))}
              onChange={(kind) => replace(index, changed(exception, { kind: kind as RuleExceptionKind }))}
              style={{ alignSelf: 'flex-start' }}
            />
          )}
          {exception.kind === 'MOVED' && changeFields?.(exception, (next) => replace(index, next))}
        </Stack>
      ),
    };
  });
  return (
    <Stack gap="xs">
      {header}
      <ExceptionsList
        entries={[...others, ...entries]}
        add={
          add && {
            ...add,
            onAdd: (day) => {
              // The day added has no settings, as those there when the list opened.
              setAddedDays(new Set([...addedDays, day]));
              add.onAdd(day);
            },
          }
        }
        footer={
          <AddItemButton
            onClick={() => {
              onChange([...exceptions, changed({ date: freeDay([...taken, ...exceptions], add?.isDay), kind: kinds[0] } as E, {})]);
            }}
          >
            Ajouter une exception
          </AddItemButton>
        }
      />
    </Stack>
  );
}
