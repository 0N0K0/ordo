import { TextInput } from '@mantine/core';
import { TEXT_MAX } from '@ordo/shared';

/**
 * « Motif » of an exception of a repetition (a day or a period), the same field everywhere: facultative, 250
 * characters, written as typed (trimmed when saved).
 * @param {{ value: string | null | undefined, onChange: (reason: string) => void }} props Reason, its change.
 * @returns {JSX.Element} Field.
 */
export function ReasonField({ value, onChange }: { value: string | null | undefined; onChange: (reason: string) => void }) {
  // eslint-disable-next-line no-restricted-syntax -- the brick the rule points to.
  return <TextInput label="Motif" size="xs" placeholder="Congés, fermeture…" maxLength={TEXT_MAX} style={{ flex: 1 }} value={value ?? ''} onChange={(event) => onChange(event.currentTarget.value)} />;
}
