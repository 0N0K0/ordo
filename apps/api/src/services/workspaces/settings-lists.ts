import { changeLook, saveOrder, type SettingsListKind, type SettingsListWrites } from '../core/settings-lists';
import { PLACE_ROWS } from '../core/geo';
import { DOCUMENT_STATUS_ROWS } from '../accounting/document-statuses';
import { CALENDAR_CATEGORY_ROWS } from '../calendar/calendar-categories';
import { CALENDAR_ROWS } from '../calendar/calendars';
import { SCHEDULE_TYPE_ROWS } from '../calendar/work-schedules';
import { MAIL_LABEL_ROWS } from '../mail/organize';
import { PROJECT_CATEGORY_ROWS } from '../projects/project-categories';
import { PROJECT_STATUS_ROWS } from '../projects/project-statuses';
import { ROUTINE_CATEGORY_ROWS } from '../routines/routines';
import { SHEET_CATEGORY_ROWS } from '../shopping/sheets';
import { SHOPPING_BASE_LIST_ROWS, SHOPPING_CATEGORY_ROWS, SHOPPING_STORAGE_ROWS, SHOPPING_STORE_ROWS, SHOPPING_UNIT_ROWS } from '../shopping/shopping';
import { STOCK_LOCATION_ROWS } from '../shopping/stock';
import { SAVED_COUNTDOWN_ROWS } from '../tasks/saved-countdowns';
import { TASK_AUTOMATION_ROWS } from '../tasks/task-automations';
import { TASK_PRIORITY_ROWS, TASK_STATUS_ROWS, TASK_TAG_ROWS, TASK_TYPE_ROWS } from '../tasks/task-labels';
import { TREASURY_ACCOUNT_ROWS } from '../treasury/treasury';
import { TREASURY_CATEGORY_ROWS, TREASURY_COUNTERPARTY_ROWS, TREASURY_PAYMENT_METHOD_ROWS } from '../treasury/treasury-settings';

/** Writes of the rows of every settings list, each given by the domain of its rows. */
const SETTINGS_LIST_WRITES: SettingsListWrites = {
  PROJECT_STATUS: PROJECT_STATUS_ROWS,
  PROJECT_CATEGORY: PROJECT_CATEGORY_ROWS,
  TASK_STATUS: TASK_STATUS_ROWS,
  TASK_PRIORITY: TASK_PRIORITY_ROWS,
  TASK_TYPE: TASK_TYPE_ROWS,
  TASK_TAG: TASK_TAG_ROWS,
  DOCUMENT_STATUS: DOCUMENT_STATUS_ROWS,
  SHEET_CATEGORY: SHEET_CATEGORY_ROWS,
  SHOPPING_STORE: SHOPPING_STORE_ROWS,
  SHOPPING_UNIT: SHOPPING_UNIT_ROWS,
  SHOPPING_STORAGE: SHOPPING_STORAGE_ROWS,
  SHOPPING_BASE_LIST: SHOPPING_BASE_LIST_ROWS,
  SHOPPING_CATEGORY: SHOPPING_CATEGORY_ROWS,
  MAIL_LABEL: MAIL_LABEL_ROWS,
  CALENDAR: CALENDAR_ROWS,
  CALENDAR_CATEGORY: CALENDAR_CATEGORY_ROWS,
  SCHEDULE_TYPE: SCHEDULE_TYPE_ROWS,
  TREASURY_ACCOUNT: TREASURY_ACCOUNT_ROWS,
  TREASURY_PAYMENT_METHOD: TREASURY_PAYMENT_METHOD_ROWS,
  TREASURY_COUNTERPARTY: TREASURY_COUNTERPARTY_ROWS,
  TREASURY_CATEGORY: TREASURY_CATEGORY_ROWS,
  ROUTINE_CATEGORY: ROUTINE_CATEGORY_ROWS,
  STOCK_LOCATION: STOCK_LOCATION_ROWS,
  SAVED_COUNTDOWN: SAVED_COUNTDOWN_ROWS,
  TASK_AUTOMATION: TASK_AUTOMATION_ROWS,
  PLACE: PLACE_ROWS,
};

/**
 * Changes the look of an item of a settings list (`changeLook` of `services/core/settings-lists`), its row written by
 * the domain of the list.
 * @param {SettingsListKind} kind List.
 * @param {string} id Item.
 * @param {object} input Look.
 * @param {string | null} [input.color] New color; null: none (where the list allows it). Optional.
 * @param {File | null} [input.icon] New image. Optional.
 * @param {boolean | null} [input.removeIcon] Removes the current image. Optional.
 * @returns {Promise<string | null>} Image id after the change.
 */
export function setLook(kind: SettingsListKind, id: string, input: { color?: string | null; icon?: File | null; removeIcon?: boolean | null }): Promise<string | null> {
  return changeLook(SETTINGS_LIST_WRITES[kind], kind, id, input);
}

/**
 * Puts the items of a flat settings list in the order given, all at once or not at all (`saveOrder` of
 * `services/core/settings-lists`), the positions written by the domain of the list.
 * @param {SettingsListKind} kind List.
 * @param {string[]} ids Items, in their new order.
 * @returns {Promise<void>}
 */
export function reorder(kind: SettingsListKind, ids: string[]): Promise<void> {
  return saveOrder(SETTINGS_LIST_WRITES[kind], ids);
}
