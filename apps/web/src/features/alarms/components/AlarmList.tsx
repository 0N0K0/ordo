import { ActionsMenu, InlineActions } from '../../../components/actions/ActionsMenu';
import { nextAlarmOccurrence } from '@ordo/shared';
import { useAlarmOccurrenceMenu } from '../hooks/use-alarm-occurrence-menu';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { StateSwitch } from '../../../components/inputs/StateSwitch';
import { Anchor, Badge, Group, Stack, Text } from '@mantine/core';
import { ListCard } from '../../../components/items/ListCard';
import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { EditToggle } from '../../../components/actions/EditToggle';
import { Link } from 'react-router';
import { ON_ERROR } from '../../../components/feedback/notify';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { alarmTarget, describeAlarm, nextRing } from '../lib/alarm-labels';
import { toAlarmInput } from '../lib/alarm-input';
import { useAlarmMutations, type Alarm } from '../api';
import { AlarmForm, type AlarmDefaults } from './AlarmForm';
import { useScrollIntoView } from '../../../hooks/use-scroll-into-view';
import type { ReactNode } from 'react';
import * as fmt from '../../../lib/format';

/**
 * A card opened (an alarm edited, a new one), scrolled into view when it shows.
 * @param {{ children: ReactNode }} props Card.
 * @returns {JSX.Element} Card.
 */
function ShownCard({ children }: { children: ReactNode }) {
  const ref = useScrollIntoView<HTMLDivElement>(true);
  return <div ref={ref}>{children}</div>;
}

interface AlarmListProps {
  alarms: Alarm[];
  context: TaskContext;
  /** A new alarm created in place, in a card at the top (`AlarmForm` with « Créer l’alarme »), with its values (its task…). Optional. Default = none. */
  adding?: AlarmDefaults | null;
  /** Alarm opened for editing in its card (none: none). */
  editing: string | null;
  /** Opens an alarm for editing in its card (null: closes it). */
  onEdit: (id: string | null) => void;
  /** Closes the card of the new alarm (created or cancelled). Optional. */
  onAdded?: () => void;
  /** Shows the task or project of each alarm, with a link to it. Default = true. */
  showTarget?: boolean;
}

/**
 * Alarms, one card each: title, schedule, next ring (its menu: `useAlarmOccurrenceMenu`; a cancelled one struck
 * through, then the next ring), task or project, note; on / off, edit in place in its card (`AlarmForm`, saved field by
 * field; « Terminer la modification » goes back), duplicate (saved at once, then edited in its card), delete. A new
 * alarm is created in a card at the top (`adding`). The card opened (`editing`: by « Modifier », a copy, the new alarm of
 * « Celle-ci et les suivantes », a link to the page) and the new one scroll into view.
 * @param {AlarmListProps} props Component props.
 * @param {Alarm[]} props.alarms Alarms.
 * @param {TaskContext} props.context Task context.
 * @param {AlarmDefaults | null} [props.adding] A new alarm in a card at the top, its values. Optional. Default = none.
 * @param {string | null} props.editing Alarm opened for editing.
 * @param {(id: string | null) => void} props.onEdit Opens an alarm for editing (null: closes it).
 * @param {() => void} [props.onAdded] Closes it. Optional.
 * @param {boolean} [props.showTarget=true] Shows the task or project of each alarm. Optional. Default = true.
 * @returns {JSX.Element} List.
 */
export function AlarmList({ alarms, context, adding = null, onAdded, editing, onEdit: setEditing, showTarget = true }: AlarmListProps) {
  const { create, patch, remove } = useAlarmMutations();
  const now = new Date();

  /**
   * Asks for confirmation before deleting an alarm.
   * @param {Alarm} alarm Alarm.
   * @returns {void}
   */
  const confirmDelete = (alarm: Alarm) => {
    confirmDestructive({
      title: 'Supprimer l’alarme',
      risks: `L’alarme « ${alarm.label} » sera supprimée définitivement et ne sonnera plus.`,
      run: () => remove.mutateAsync(alarm.id),
      done: 'Alarme supprimée.',
    });
  };

  const occurrenceMenu = useAlarmOccurrenceMenu(confirmDelete);

  return (
    <Stack gap="sm">
      {adding && (
        // Another request (another task): a new form.
        <ShownCard key={adding.taskId ?? ''}>
          <ListCard>
            <AlarmForm context={context} defaults={adding} onDone={() => onAdded?.()} />
          </ListCard>
        </ShownCard>
      )}
      {alarms.map((alarm) => {
        if (editing === alarm.id)
          return (
            <ShownCard key={alarm.id}>
              <ListCard muted={!alarm.enabled}>
                <Stack gap="xs">
                  <Group justify="flex-end">
                    <EditToggle editing onChange={() => setEditing(null)} what={`« ${alarm.label} »`} />
                  </Group>
                  <AlarmForm context={context} alarm={alarm} onDone={() => setEditing(null)} />
                </Stack>
              </ListCard>
            </ShownCard>
          );
        const next = nextRing(alarm, now);
        // The next one shown, a cancelled one too (struck through): its menu gives it back.
        const shown = alarm.enabled && alarm.type !== 'TRACKING_DURATION' ? nextAlarmOccurrence(alarm, now, true) : null;
        const menu = shown ? occurrenceMenu(alarm, shown) : [];
        const target = showTarget
          ? alarmTarget(
              alarm,
              (id) => context.taskById.get(id),
              (id) => context.projectById.get(id),
            )
          : null;
        return (
          <ListCard key={alarm.id} muted={!alarm.enabled}>
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Stack gap={4} style={{ minWidth: 0 }}>
                <Group gap="xs">
                  <Text fw={600}>{alarm.label}</Text>
                  {alarm.enabled && alarm.type !== 'TRACKING_DURATION' && !next && (
                    <Badge size="sm" color="gray" variant="light">
                      Terminée
                    </Badge>
                  )}
                </Group>
                <Text size="sm">{describeAlarm(alarm)}</Text>
                {shown && (
                  <Group gap={4} wrap="nowrap">
                    <Text size="xs" c="dimmed" td={shown.cancelled ? 'line-through' : undefined}>
                      Prochaine : {fmt.dateTimeShort(shown.at)}
                      {shown.cancelled ? ` (annulée${shown.reason ? ` · ${shown.reason}` : ''})` : ''}
                    </Text>
                    {menu.length > 0 && <ActionsMenu about={`l’occurrence du ${fmt.dayLong(shown.date)} de « ${alarm.label} »`} items={menu} size="sm" />}
                  </Group>
                )}
                {shown?.cancelled && next && (
                  <Text size="xs" c="dimmed">
                    Puis : {fmt.dateTimeShort(next)}
                  </Text>
                )}
                {target && (
                  <Anchor component={Link} to={target.to} size="xs">
                    {target.label}
                  </Anchor>
                )}
                {alarm.note && (
                  <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-wrap' }}>
                    {alarm.note}
                  </Text>
                )}
              </Stack>
              <Group gap="xs" wrap="nowrap">
                <StateSwitch
                  label={alarm.enabled ? `Désactiver « ${alarm.label} »` : `Activer « ${alarm.label} »`}
                  checked={alarm.enabled}
                  onChange={(enabled) => patch.mutate({ id: alarm.id, input: { enabled } }, ON_ERROR)}
                />
                <InlineActions
                  name={alarm.label}
                  items={[
                    { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => setEditing(alarm.id) },
                    rowMenuEntry(
                      duplicateRowsAction([alarm], {
                        duplicate: async (source) => (await create.mutateAsync(toAlarmInput(source, { label: source.label }))).id,
                        done: 'Alarme dupliquée.',
                        // The copy edited in its card.
                        open: (id) => setEditing(id),
                      }),
                    ),
                    { label: 'Supprimer', icon: <TrashIcon aria-hidden />, danger: true, onClick: () => confirmDelete(alarm) },
                  ]}
                />
              </Group>
            </Group>
          </ListCard>
        );
      })}
    </Stack>
  );
}
