import { Group, Loader } from '@mantine/core';
import { CheckIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import classes from './SaveStatus.module.css';

/** How long « Enregistré » stays green after a save. */
const SAVED_MS = 3000;

/**
 * State of a detail panel saved field by field (`useFieldSave`), at its top, at 1rem: « Enregistrement… », blinking,
 * while a save runs; « Enregistré », green for a few seconds right after it, then dimmed. Its place stays the same (no
 * jump), and it is read out when it changes.
 * @param {{ saving: boolean }} props Whether a save is running.
 * @returns {JSX.Element} State.
 */
export function SaveStatus({ saving }: { saving: boolean }) {
  const [justSaved, setJustSaved] = useState(false);
  const wasSaving = useRef(saving);
  useEffect(() => {
    const ended = wasSaving.current && !saving;
    wasSaving.current = saving;
    if (!ended) return;
    setJustSaved(true);
    const timer = window.setTimeout(() => setJustSaved(false), SAVED_MS);
    return () => window.clearTimeout(timer);
  }, [saving]);
  const state = saving ? 'saving' : justSaved ? 'saved' : 'idle';
  return (
    <Group gap={6} wrap="nowrap" justify="flex-end" h={24} role="status" aria-live="polite" className={classes.status} data-state={state}>
      {saving ? <Loader size={14} color="currentColor" /> : <CheckIcon size={16} aria-hidden />}
      <span>{saving ? 'Enregistrement…' : 'Enregistré'}</span>
    </Group>
  );
}
