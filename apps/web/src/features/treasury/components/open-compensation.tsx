import { ScalesIcon } from '@phosphor-icons/react';
import type { RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { openFormPanel } from '../../../components/panels/panels';
import { parisToday } from '../../../lib/dates';
import { EntryForm } from './EntryForm';
import { compensationPrefill, type CompensatedLine } from '../lib/compensation';
import type { AnyEntry } from '../lib/entry-env';
import type { EntryEnv } from '../hooks/use-entry-env';

/**
 * « Créer une compensation »: the usual form of a new entry (« Nouvelle prévision »: it may be made actual), filled as a
 * compensation of the entry (split: in mirror) or of one of its lines (`compensationPrefill`).
 * @param {AnyEntry} entry Entry compensated (or holding the line).
 * @param {ReadonlySet<string>} archived Ids of what is archived (`EntryEnv.archived`): left out of mirror lines.
 * @param {CompensatedLine} [line] Line compensated. Optional. Default = the whole entry.
 * @returns {() => void} Closes the panel.
 */
export const openCompensation = (entry: AnyEntry, archived: ReadonlySet<string>, line?: CompensatedLine): (() => void) =>
  openFormPanel('Nouvelle prévision', (close) => <EntryForm prefill={compensationPrefill(entry, line ?? null, parisToday(), archived)} onDone={close} />, 'lg');

/**
 * « Créer une compensation » in the menu of a row: of an entry, or of a line of its split (`openCompensation`).
 * @param {AnyEntry} entry Entry compensated (or holding the line).
 * @param {EntryEnv} env Env of the table (what is archived).
 * @param {CompensatedLine} [line] Line compensated. Optional. Default = the whole entry.
 * @returns {RowMenuEntry} Menu entry.
 */
export const compensationEntry = (entry: AnyEntry, env: EntryEnv, line?: CompensatedLine): RowMenuEntry => ({
  label: 'Créer une compensation',
  icon: <ScalesIcon aria-hidden />,
  onClick: () => void openCompensation(entry, env.archived, line),
});
