import { Chip, Group, Select, Stack, TextInput } from '@mantine/core';
import { COUNTDOWN_PRESETS, countdownFormSchema, durationText, formatDuration, isRingtone, parseDuration, type CountdownFormValues } from '@ordo/shared';
import { unarchived } from '../../../lib/archive';
import { TimerIcon } from '@phosphor-icons/react';
import { FormActions } from '../../../components/dialogs/FormActions';
import { RingtoneSelect } from '../../../components/inputs/RingtoneSelect';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useAppForm } from '../../../hooks/use-app-form';
import { useCountdownMutations, useSavedCountdowns } from '../api';
import { COUNTDOWN_DEFAULT_NAME, countdownStartedMessage, timerLabel } from '../lib/countdowns';
import { LabelField } from '../../../components/inputs/LabelField';

export interface CountdownFormProps {
  onDone: () => void;
}

/**
 * Values of the form for a saved timer (its name, duration, ringtone), or a timer of 10 minutes.
 * @param {{ label: string, minutes: number, ringtone?: string | null } | undefined} timer Saved timer.
 * @returns {CountdownFormValues} Values.
 */
const valuesOf = (timer: { label: string; minutes: number; ringtone?: string | null } | undefined): CountdownFormValues => ({ label: timer?.label ?? '', duration: durationText(timer?.minutes ?? 10), ringtone: timer?.ringtone ?? null });

/**
 * Starts a timer of its own (« Lancer un minuteur »), in a card at the top of the list of timers (`CountdownList`): a
 * saved timer of the workspace chosen (« Minuteur enregistré ») gives its name, duration and ringtone, else they are
 * typed: its name (optional), its duration (typed, or a duration offered at once), its ringtone. The timers running
 * keep running. (A dead time of an item starts at once, `useStartCountdown`.)
 * @param {CountdownFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function CountdownForm({ onDone }: CountdownFormProps) {
  const { start } = useCountdownMutations();
  const { data: savedCountdowns = [] } = useSavedCountdowns();
  const saved = unarchived(savedCountdowns);
  const form = useAppForm<CountdownFormValues>({ initialValues: valuesOf(undefined), schema: countdownFormSchema });
  const seconds = parseDuration(form.values.duration);

  const handleSubmit = form.onSubmit((values) =>
    start.mutate(
      {
        label: values.label || null,
        seconds: parseDuration(values.duration)!,
        ringtone: values.ringtone,
      },
      formCallbacks(form, countdownStartedMessage(parseDuration(values.duration)!), onDone),
    ),
  );

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="md">
        <LabelField required={false} placeholder={COUNTDOWN_DEFAULT_NAME} data-autofocus {...form.getInputProps('label')} />
        {saved.length > 0 && (
          <Select
            label="Minuteur enregistré"
            description="Reprend son nom, sa durée et sa sonnerie ; sinon, tapez-les."
            placeholder="Aucun"
            data={saved.map((option) => ({ value: option.id, label: timerLabel(option) }))}
            clearable
            searchable
            onChange={(id) => {
              const chosen = saved.find((option) => option.id === id);
              form.setValues(chosen ? valuesOf(chosen) : valuesOf(undefined));
            }}
          />
        )}
        <TextInput label="Durée" required description="10, 1:30, 1h30 ou 1,5 h" {...form.getInputProps('duration')} />
        <Group gap="xs" role="group" aria-label="Durées proposées">
          {COUNTDOWN_PRESETS.map((minutes) => (
            <Chip key={minutes} size="xs" checked={seconds === minutes * 60} onChange={() => form.setFieldValue('duration', durationText(minutes))}>
              {formatDuration(minutes * 60)}
            </Chip>
          ))}
        </Group>
        <RingtoneSelect label="Sonnerie" value={isRingtone(form.values.ringtone) ? form.values.ringtone : null} onChange={(ringtone) => form.setFieldValue('ringtone', ringtone)} />
        <FormActions onCancel={onDone} submitLabel="Lancer" submitIcon={<TimerIcon aria-hidden />} loading={start.isPending} />
      </Stack>
    </form>
  );
}
