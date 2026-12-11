import { Badge } from '@mantine/core';
import { formatDuration } from '@ordo/shared';
import { PlayIcon } from '@phosphor-icons/react';
import { IconAction } from '../../../components/actions/IconAction';
import { SettingsList } from '../../../components/settings/SettingsList';
import { useSavedCountdownMutations, useSavedCountdowns } from '../api';
import { useSavedCountdownItems, useStartSavedCountdown } from '../hooks/use-saved-countdowns';

/**
 * Settings list « Minuteurs enregistrés » of the workspace, in the column « Minuteurs » of the page « Alarmes »
 * (`plain`: no settings card): name, color, image, duration and ringtone of each, added and edited in place, reordered,
 * archived, deleted as every settings list; « Lancer » on each one not archived (started at once,
 * `useStartSavedCountdown`).
 * @param {{ plain?: boolean }} props In a column of a page (optional, default = false: a settings card).
 * @returns {JSX.Element} List.
 */
export function SavedCountdownsSettings({ plain = false }: { plain?: boolean }) {
  const { data, isPending } = useSavedCountdowns();
  const { remove } = useSavedCountdownMutations();
  const startSaved = useStartSavedCountdown();
  return (
    <SettingsList
      title="Minuteurs enregistrés"
      description="Lancés en un clic (« Œufs durs », « Lessive »…) : d’ici, de la liste des minuteurs, « Ajouter › Minuteur », et des tâches, routines, évènements et listes qui les citent. Ceux de cet espace."
      emptyMessage="Aucun minuteur enregistré : lancés en un clic (« Œufs durs », « Lessive »…) d’ici, de la liste des minuteurs, de « Ajouter › Minuteur » et des éléments qui les citent."
      noun="le minuteur"
      plain={plain}
      items={data ?? []}
      loading={isPending}
      renderBadges={(saved) => (
        <Badge size="xs" variant="light" color="gray">
          {formatDuration(saved.minutes * 60)}
        </Badge>
      )}
      renderActions={(saved) =>
        !saved.archived && (
          <IconAction label="Lancer" item={saved.label} size="sm" onClick={() => startSaved(saved)}>
            <PlayIcon aria-hidden />
          </IconAction>
        )
      }
      deleteMessage={(_saved, path) => `« ${path} » sera supprimé définitivement et retiré des tâches, routines, évènements et listes qui le lancent ; les minuteurs en cours continuent.`}
      remove={(id) => remove.mutateAsync({ id })}
      {...useSavedCountdownItems()}
    />
  );
}
