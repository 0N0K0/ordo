import { Combobox, createTheme, PasswordInput } from '@mantine/core';
import { DatePickerInput, DateTimePicker, MonthPickerInput, TimePicker, YearPickerInput } from '@mantine/dates';
import { PICKER_FORMATS } from '../lib/format';
import { VisibilityToggleIcon } from './VisibilityToggleIcon';

export const theme = createTheme({
  components: {
    // The options of a select are drawn only while its list is open (Mantine keeps them mounted, hidden, by default: every
    // select of a form drew all its options again on each key typed in the form).
    Combobox: Combobox.extend({ defaultProps: { keepMounted: false } }),
    PasswordInput: PasswordInput.extend({
      defaultProps: { visibilityToggleIcon: VisibilityToggleIcon },
    }),
    // The readable forms of the app (lib/format) instead of Mantine's "October 20, 2026".
    DatePickerInput: DatePickerInput.extend({ defaultProps: { valueFormat: PICKER_FORMATS.day } }),
    DateTimePicker: DateTimePicker.extend({ defaultProps: { valueFormat: PICKER_FORMATS.dateTime } }),
    MonthPickerInput: MonthPickerInput.extend({ defaultProps: { valueFormat: PICKER_FORMATS.month } }),
    YearPickerInput: YearPickerInput.extend({ defaultProps: { valueFormat: PICKER_FORMATS.year } }),
    // Times of day always in 24 hours (« HH:MM »), whatever the language of the browser (a native field shows AM / PM in English).
    TimePicker: TimePicker.extend({ defaultProps: { format: '24h', hoursInputLabel: 'Heures', minutesInputLabel: 'Minutes' } }),
  },
});

/** Default props of every Phosphor icon. */
export const iconDefaults = { size: '1.25em', weight: 'regular', mirrored: false } as const;
