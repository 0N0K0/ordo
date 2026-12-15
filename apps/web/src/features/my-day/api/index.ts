import { myDaySettingsBefore, patchedMyDaySettings, readMyDaySettings, type MyDaySettings, type MyDaySettingsPatch } from '@ordo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { graphql } from '../../../graphql';
import { execute } from '../../../api/graphql-client';
import { objectPatchOptions, useInvalidatingMutation } from '../../../api/mutation';
import { myDaySettingsKey } from '../../../api/query-keys';
import { onMutationError } from '../../../components/feedback/notify';

graphql(`
  fragment MyDaySettingsFields on MyDaySettings {
    tasks
    routines
    schedules
    deliveries
    hiddenCalendarIds
    hiddenScheduleIds
    filters
    blockFields
  }
`);

const MyDaySettingsDocument = graphql(`
  query MyDaySettings {
    myDaySettings {
      ...MyDaySettingsFields
    }
  }
`);

const UpdateMyDaySettingsDocument = graphql(`
  mutation UpdateMyDaySettings($input: MyDaySettingsPatch!) {
    updateMyDaySettings(input: $input) {
      ...MyDaySettingsFields
    }
  }
`);

export { myDaySettingsKey };

/**
 * Settings of « Ma journée » of the user in the current workspace, as saved on the server (the defaults when none
 * were saved).
 * @returns {UseQueryResult<MyDaySettings>} Query state.
 */
export function useMyDaySettings() {
  return useQuery({
    queryKey: myDaySettingsKey,
    queryFn: async (): Promise<MyDaySettings> => readMyDaySettings((await execute(MyDaySettingsDocument)).myDaySettings),
  });
}

/** Settings of a user who chose none. */
const NO_SETTINGS: MyDaySettings = readMyDaySettings(null);

/**
 * Saves the settings of « Ma journée » of the user in the current workspace that changed (a patch: the other fields
 * stay as saved; the fields under the labels kind by kind, `patchedMyDaySettings`): shown at once over those of the cache (`objectPatchOptions`); when the last of the saves made in a
 * row fails, the fields it sent put back as they were before the first of them (the caller tells the error). Saves
 * made in a row are sent one after the other, each with its own fields, and the settings are read again after the
 * last only.
 * @returns {UseMutationResult<MyDaySettings, Error, MyDaySettingsPatch>} Mutation state.
 */
export function useSaveMyDaySettings() {
  return useInvalidatingMutation(
    async (input: MyDaySettingsPatch): Promise<MyDaySettings> => readMyDaySettings((await execute(UpdateMyDaySettingsDocument, { input })).updateMyDaySettings),
    {
      invalidate: [myDaySettingsKey],
      ...objectPatchOptions<MyDaySettings, MyDaySettings, MyDaySettingsPatch>(
        myDaySettingsKey,
        (settings) => settings,
        (_settings, changed) => changed,
        { merge: patchedMyDaySettings, before: myDaySettingsBefore },
      ),
      background: true,
      queue: { id: 'my-day-settings' },
    },
  );
}

/** A change of the settings: the fields changed, or how to change them from the settings as they are. */
export type MyDaySettingsChange = MyDaySettingsPatch | ((current: MyDaySettings) => MyDaySettingsPatch);

/**
 * Settings of « Ma journée » as the page shows them, and their change: a change is shown at once (the filters typed in
 * stay as typed) and builds on the one made just before, even while it is being saved, so that quick changes are all
 * kept; only the fields changed are saved (`useSaveMyDaySettings`), each failure told by a toast and, once the last
 * change is saved or refused, the settings saved shown again. Nothing changes before the saved settings are loaded (`ready`).
 * @returns {{ query: UseQueryResult<MyDaySettings>, ready: boolean, settings: MyDaySettings, change: (change: MyDaySettingsChange) => void }} Settings saved (query), loaded, shown, and their change.
 */
export function useMyDaySettingsState() {
  const queryClient = useQueryClient();
  const query = useMyDaySettings();
  const { mutateAsync } = useSaveMyDaySettings();
  // Settings asked last, until saved.
  const [wanted, setWanted] = useState<MyDaySettings | null>(null);
  const latest = useRef<MyDaySettings | null>(null);
  /**
   * Changes the settings and saves them.
   * @param {MyDaySettingsChange} asked Fields changed, or how to change them.
   * @returns {void}
   */
  const change = (asked: MyDaySettingsChange) => {
    // Not loaded yet: a change would save the defaults over the settings saved.
    if (!query.data && !latest.current) return;
    const current = latest.current ?? queryClient.getQueryData<MyDaySettings>(myDaySettingsKey) ?? NO_SETTINGS;
    const changed = typeof asked === 'function' ? asked(current) : asked;
    const next = patchedMyDaySettings(current, changed);
    latest.current = next;
    setWanted(next);
    /**
     * Once the last change asked is saved or refused: the settings of the cache are shown again.
     * @returns {void}
     */
    const settle = () => {
      if (latest.current !== next) return;
      latest.current = null;
      setWanted(null);
    };
    void mutateAsync(changed).then(settle, (error: Error) => {
      // Each change sends its own fields: a failure is told even while a newer one waits (it does not send them).
      settle();
      onMutationError(error);
    });
  };
  return { query, ready: query.data !== undefined, settings: wanted ?? query.data ?? NO_SETTINGS, change };
}
