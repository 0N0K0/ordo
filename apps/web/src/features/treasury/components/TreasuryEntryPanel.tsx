import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorAlert } from '../../../components/feedback/ErrorAlert';
import { DetailSkeleton } from '../../../components/feedback/Skeletons';
import { useTreasuryEntry } from '../api';
import { EntryForm } from './EntryForm';

/**
 * Panel of an entry opened from a link (the actual entry realizing an occurrence of a forecast, or that forecast):
 * the entry loaded, then its form saved field by field (`EntryForm`); one deleted since, an empty state; a failed
 * loading, its error.
 * @param {{ id: string, onDone: () => void }} props Component props: entry, closing.
 * @returns {JSX.Element} Panel content.
 */
export function TreasuryEntryPanel({ id, onDone }: { id: string; onDone: () => void }) {
  const { data: entry, isPending, error } = useTreasuryEntry(id);
  if (isPending) return <DetailSkeleton />;
  if (error) return <ErrorAlert title="Mouvement">Le mouvement n’a pas pu être chargé.</ErrorAlert>;
  if (!entry) return <EmptyState compact message="Ce mouvement n’existe plus." />;
  return <EntryForm entry={entry} onDone={onDone} />;
}
