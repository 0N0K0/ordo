import { Group, Stack, Text } from '@mantine/core';
import { GearSixIcon, PlayIcon, TimerIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { SAVED_COUNTDOWNS_PATH } from '../../../app/pages';
import { ActionButton } from '../../../components/actions/ActionButton';
import { unarchived } from '../../../lib/archive';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { ListCard } from '../../../components/items/ListCard';
import { useAlarmPage } from '../../alarms/hooks/use-alarm-page';
import { useCountdowns, useSavedCountdowns } from '../api';
import { useStartSavedCountdown } from '../hooks/use-saved-countdowns';
import { timerLabel } from '../lib/countdowns';
import { CountdownForm, type CountdownLaunch } from './CountdownForm';
import { CountdownRow } from './CountdownRow';

interface CountdownListProps {
  /** In a popover: small buttons, no empty state, and « Lancer un minuteur » leads to the page « Alarmes ». Optional. Default = false. */
  compact?: boolean;
  /** In a card: no empty state text but the button. Optional. Default = `compact`. */
  bare?: boolean;
  /** With the buttons of the saved timers (false: they have their cards beside, the page « Alarmes »). Optional. Default = true. */
  withSaved?: boolean;
  /** Timer being launched, given by the page (a request of another page: a dead time of an item); none: kept here. Optional. */
  launching?: CountdownLaunch | null;
  /** Opens (a launch) or closes (null) the form, with `launching`. Optional. */
  onLaunchingChange?: (launch: CountdownLaunch | null) => void;
}

/**
 * Timers of the user (every workspace), the soonest end first, each with its commands, « Lancer un minuteur » (the
 * form in a card at the top of the list, launched in place; in a popover, `compact`: the page « Alarmes » with it
 * opened, `useAlarmPage`), the saved timers of the workspace started in one click and « Minuteurs enregistrés », a link
 * to where they are managed (the column « Minuteurs » of the page « Alarmes », `SAVED_COUNTDOWNS_PATH`): the page
 * « Alarmes » (without them), the header, the home card. The form shows « Nouveau minuteur », or « Temps mort ·
 * Lessive » for a dead time of an item; « Lancer un minuteur » waits while it is open.
 * @param {CountdownListProps} props Component props.
 * @returns {JSX.Element} List.
 */
export function CountdownList({ compact = false, bare = compact, withSaved = true, launching, onLaunchingChange }: CountdownListProps) {
  const { data: countdowns, isPending } = useCountdowns();
  const { data: savedCountdowns = [] } = useSavedCountdowns();
  const startSaved = useStartSavedCountdown();
  const alarmPage = useAlarmPage();
  const [own, setOwn] = useState<CountdownLaunch | null>(null);
  const launch = launching === undefined ? own : launching;
  const setLaunch = onLaunchingChange ?? setOwn;
  const size = compact ? 'xs' : undefined;
  return (
    <Stack gap="sm">
      {launch && (
        <ListCard opened>
          <Stack gap="sm">
            <Text fw={600}>{launch.item ? `Temps mort · ${launch.item.subject}` : 'Nouveau minuteur'}</Text>
            <CountdownForm {...launch} onDone={() => setLaunch(null)} />
          </Stack>
        </ListCard>
      )}
      {isPending ? (
        <ListSkeleton items={2} lines={1} />
      ) : countdowns?.length ? (
        countdowns.map((countdown) => <CountdownRow key={countdown.id} countdown={countdown} />)
      ) : (
        !bare && !launch && <EmptyState compact icon={<TimerIcon aria-hidden />} message="Aucun minuteur en cours." />
      )}
      <Group gap="xs">
        <ActionButton priority="secondary" size={size} icon={<TimerIcon aria-hidden />} disabled={Boolean(launch)} hint={launch ? 'Son formulaire est ouvert ci-dessus.' : undefined} onClick={() => (compact ? alarmPage.launchCountdown() : setLaunch({}))}>
          Lancer un minuteur
        </ActionButton>
        {(withSaved ? unarchived(savedCountdowns) : []).map((saved) => (
          <ActionButton key={saved.id} priority="tertiary" size="xs" icon={<PlayIcon aria-hidden />} hint="Lance ce minuteur enregistré." onClick={() => startSaved(saved)}>
            {timerLabel(saved)}
          </ActionButton>
        ))}
        {withSaved && (
          <ActionButton priority="tertiary" size="xs" icon={<GearSixIcon aria-hidden />} to={SAVED_COUNTDOWNS_PATH}>
            Minuteurs enregistrés
          </ActionButton>
        )}
      </Group>
    </Stack>
  );
}
