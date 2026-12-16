import type { MyDaySettings, MyDaySettingsPatch } from '@ordo/shared';
import * as myDay from '../../services/calendar/my-day-settings';
import { builder } from '../builder';
import { signedInSession } from '../context';
import { patchOf } from '../patch-input';

/** Settings of « Ma journée » of the user in the current workspace. */
const MyDaySettingsRef = builder.objectRef<MyDaySettings>('MyDaySettings').implement({
  description: 'Settings of the page « Ma journée » of the user in the current workspace (one set, saved on the server): those of a view of the agenda a list of the day uses.',
  fields: (t) => ({
    tasks: t.exposeBoolean('tasks', { description: 'Tasks shown.' }),
    routines: t.exposeBoolean('routines', { description: 'Routines shown.' }),
    schedules: t.exposeBoolean('schedules', { description: 'Créneaux, éphémérides and birthdays shown.' }),
    deliveries: t.exposeBoolean('deliveries', { description: 'Expected deliveries and pickups of the orders shown.' }),
    hiddenCalendarIds: t.exposeStringList('hiddenCalendarIds', { description: 'Calendars left out (a calendar created later is shown). A calendar deleted is dropped from it (one of another workspace may stay listed).' }),
    hiddenScheduleIds: t.exposeStringList('hiddenScheduleIds', {
      description: 'Créneaux and éphémérides left out, of this workspace or of a kind of another one it subscribes to (one created later is shown). One deleted is dropped from it (one of another workspace may stay listed).',
    }),
    filters: t.field({ type: 'JSON', description: 'Filter of each kind of items of the workspace ({ events, tasks, routines, timers, slots, ephemerides }), as those of a view of the agenda.', resolve: (settings) => settings.filters }),
    blockFields: t.field({
      type: 'JSON',
      description: 'Fields shown under the label of the events, routines and tasks ({ events, routines, tasks }: ids of the columns of their table), as the blocks of a view of the agenda; none by default.',
      resolve: (settings) => settings.blockFields,
    }),
  }),
});

const MyDaySettingsPatch = builder.inputType('MyDaySettingsPatch', {
  description:
    'Changes of the settings of « Ma journée » (omitted or null fields unchanged), read as a view of the agenda (a field invalid takes its default); blockFields kind by kind ({ events?, routines?, tasks? }: the kinds sent, the others unchanged; an invalid value is refused).',
  fields: (t) => ({
    tasks: t.boolean(),
    routines: t.boolean(),
    schedules: t.boolean(),
    deliveries: t.boolean(),
    hiddenCalendarIds: t.stringList(),
    hiddenScheduleIds: t.stringList(),
    filters: t.field({ type: 'JSON' }),
    blockFields: t.field({ type: 'JSON' }),
  }),
});

builder.queryFields((t) => ({
  myDaySettings: t.field({
    type: MyDaySettingsRef,
    description: 'Settings of « Ma journée » of the user in the current workspace (the defaults when none were saved).',
    resolve: (_root, _args, ctx) => myDay.myDaySettingsOf(signedInSession(ctx).userId),
  }),
}));

builder.mutationFields((t) => ({
  updateMyDaySettings: t.field({
    type: MyDaySettingsRef,
    description: 'Changes some of the settings of « Ma journée » of the user in the current workspace; gives them back as saved.',
    args: { input: t.arg({ type: MyDaySettingsPatch, required: true }) },
    resolve: (_root, { input }, ctx) => myDay.updateMyDaySettings(signedInSession(ctx).userId, patchOf(input, []) as MyDaySettingsPatch),
  }),
}));
