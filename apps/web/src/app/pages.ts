import {
  AlarmIcon,
  ArchiveIcon,
  ArrowsClockwiseIcon,
  BankIcon,
  BasketIcon,
  CalendarBlankIcon,
  ChartBarIcon,
  CheckSquareOffsetIcon,
  ClipboardTextIcon,
  EnvelopeSimpleIcon,
  FolderOpenIcon,
  GearSixIcon,
  HouseIcon,
  ReceiptIcon,
  SunIcon,
  TimerIcon,
  UserCircleIcon,
  type Icon,
} from '@phosphor-icons/react';
import { APP_PATHS, projectPath, taskPath, type AccountingDocumentType } from '@ordo/shared';
import { SETTINGS_PARAM } from '../components/page/page-settings';
import { SETTINGS_TAB_PARAM } from '../components/tabs/use-settings-tab';

/** A page of the app: its address, its name (menu, header, page title) and its icon (menu). */
interface AppPage {
  path: string;
  label: string;
  icon: Icon;
}

/** Pages of the app, one place for their names and icons (clients and projects show their own). */
export const PAGES = {
  home: { path: APP_PATHS.home, label: 'Accueil', icon: HouseIcon },
  myDay: { path: '/my-day', label: 'Ma journée', icon: SunIcon },
  tasks: { path: APP_PATHS.tasks, label: 'Tâches', icon: CheckSquareOffsetIcon },
  routines: { path: APP_PATHS.routines, label: 'Routines', icon: ArrowsClockwiseIcon },
  calendar: { path: APP_PATHS.calendar, label: 'Agenda', icon: CalendarBlankIcon },
  time: { path: '/time', label: 'Chronos', icon: TimerIcon },
  alarms: { path: APP_PATHS.alarms, label: 'Alarmes', icon: AlarmIcon },
  shopping: { path: '/shopping', label: 'Achats', icon: BasketIcon },
  lists: { path: '/lists', label: 'Listes', icon: ClipboardTextIcon },
  stock: { path: '/stock', label: 'Inventaire', icon: ArchiveIcon },
  accounting: { path: '/accounting', label: 'Facturation', icon: ReceiptIcon },
  treasury: { path: '/treasury', label: 'Trésorerie', icon: BankIcon },
  mail: { path: '/mail', label: 'Mails', icon: EnvelopeSimpleIcon },
  documents: { path: '/documents', label: 'Documents', icon: FolderOpenIcon },
  dashboards: { path: '/dashboards', label: 'Tableaux de bord', icon: ChartBarIcon },
  settings: { path: '/settings', label: 'Paramètres', icon: GearSixIcon },
  account: { path: APP_PATHS.account, label: 'Mon compte', icon: UserCircleIcon },
} satisfies Record<string, AppPage>;

/** Pages of the sign-in (outside the app), their addresses. */
// eslint-disable-next-line no-restricted-syntax -- the addresses themselves.
export const AUTH_PATHS = { login: '/login', forgotPassword: '/forgot-password', resetPassword: '/reset-password', confirmEmail: '/confirm-email' } as const;

/** Overdue invoices: their tab of the billing. */
export const OVERDUE_INVOICES_PATH = `${PAGES.accounting.path}?tab=overdue`;

/**
 * Tab of the billing listing the documents of a type, Ordo’s and imported (the way back from a document).
 * @param {AccountingDocumentType} [type] Type. Optional. Default = QUOTE (a document not found).
 * @returns {string} Path.
 */
export const documentsTabPath = (type: AccountingDocumentType = 'QUOTE'): string => `${PAGES.accounting.path}?tab=${type}`;

/** Quotes waiting for an answer: the tab of the quotes of the billing. */
export const PENDING_QUOTES_PATH = documentsTabPath('QUOTE');

/** Automations of the tasks: their page, opened from the settings of the tasks. */
export const TASK_AUTOMATIONS_PATH = `${PAGES.tasks.path}/automations`;

/** GitHub settings: their tab of the settings. */
export const GITHUB_SETTINGS_PATH = `${PAGES.settings.path}?tab=github`;

/**
 * Route of the router for an address of the app: the address without its leading slash, and a sub-path.
 * @param {string} path Address (`PAGES.x.path`, `AUTH_PATHS.x`).
 * @param {string} [sub] Sub-path (`:id`, `imported/:id`). Optional.
 * @returns {string} Route (`accounting/:id`).
 */
export const routeOf = (path: string, sub?: string): string => [path.slice(1), sub].filter(Boolean).join('/');

/** Key of a page of the app. */
export type PageKey = keyof typeof PAGES;

const BY_SEGMENT = new Map<string, AppPage>(Object.values(PAGES).map((page) => [page.path.split('/')[1] ?? '', page]));

/**
 * Page of a path, by its first segment (a sub-page belongs to its page).
 * @param {string} pathname Path.
 * @returns {AppPage | null} Page, or null for a path without one (a client, a project, an unknown page).
 */
export function pageOfPath(pathname: string): AppPage | null {
  return BY_SEGMENT.get(pathname.split('/')[1] ?? '') ?? null;
}

/** Route of the page of a project (the router, `useMatch`). */
// eslint-disable-next-line no-restricted-syntax -- the route itself.
export const PROJECT_ROUTE = '/projects/:id';

/** Route of the page of a client (the router, `useMatch`). */
// eslint-disable-next-line no-restricted-syntax -- the route itself.
export const CLIENT_ROUTE = '/clients/:id';

/** Page of a project, on a tab; page of a task (shared with the API: the links of the rings pushed). */
export { projectPath, taskPath };

/**
 * Calendar opened on a day.
 * @param {string} date Day (YYYY-MM-DD).
 * @returns {string} Path.
 */
// eslint-disable-next-line no-restricted-syntax -- the address of a day of the calendar.
export const calendarPath = (date: string): string => `/calendar?date=${date}`;

/**
 * Page of a client.
 * @param {string} id Client.
 * @returns {string} Path.
 */
// eslint-disable-next-line no-restricted-syntax -- the address of a client.
export const clientPath = (id: string): string => `/clients/${id}`;

/**
 * Mails page on a folder of an account, a mail open (optional).
 * @param {string} account Mail account.
 * @param {string} folder Folder (« INBOX »…).
 * @param {number} [uid] Mail open. Optional.
 * @returns {string} Path.
 */
// eslint-disable-next-line no-restricted-syntax -- the address of a mail.
export const mailPath = (account: string, folder: string, uid?: number): string => `/mail?${new URLSearchParams({ account, folder, ...(uid !== undefined && { uid: String(uid) }) })}`;

/**
 * Page of an accounting document, made in Ordo or imported.
 * @param {string} id Document.
 * @param {boolean} [imported] Whether the document is imported. Optional. Default = false.
 * @returns {string} Path.
 */
// eslint-disable-next-line no-restricted-syntax -- the address of a document.
export const documentPath = (id: string, imported = false): string => `/accounting/${imported ? 'imported/' : ''}${id}`;

/**
 * Page of a list.
 * @param {string} id List.
 * @returns {string} Path.
 */
// eslint-disable-next-line no-restricted-syntax -- the address of a list.
export const listPath = (id: string): string => `/lists/${id}`;

/** Old address of the lists and of each list (`/sheets/…`): sent to theirs (`MovedPage`), for the links saved before. */
export const OLD_LISTS_ROUTE = '/sheets/*';

/**
 * New address of a page that moved, from its old one: its new address, then the rest of the old path, the query and
 * the anchor as they were.
 * @param {string} to New address of the page (`PAGES.x.path`).
 * @param {{ rest?: string, search: string, hash: string }} from Rest of the old path (after the moved part), query (`?…`) and anchor (`#…`).
 * @returns {string} New address.
 */
export const movedPath = (to: string, { rest, search, hash }: { rest?: string; search: string; hash: string }): string => [to, rest].filter(Boolean).join('/') + search + hash;

/**
 * Page of a shopping list.
 * @param {string} id Shopping list.
 * @returns {string} Path.
 */
// eslint-disable-next-line no-restricted-syntax -- the address of a shopping list.
export const shoppingListPath = (id: string): string => `/shopping/${id}`;

/** The lists tab of the shopping page (its first tab, left out of the address). */
export const SHOPPING_LISTS_PATH = PAGES.shopping.path;

/**
 * Page of an order.
 * @param {string} id Order.
 * @returns {string} Path.
 */
// eslint-disable-next-line no-restricted-syntax -- the address of an order.
export const shoppingOrderPath = (id: string): string => `/shopping/orders/${id}`;

/** The products tab of the inventory page. */
export const STOCK_PRODUCTS_PATH = `${PAGES.stock.path}?tab=products`;

/** Tab « Stock » of the inventory (its lots, a row each): where « Bientôt périmés » leads. */
export const STOCK_LOTS_PATH = `${PAGES.stock.path}?tab=stock`;

/** The orders tab of the shopping page. */
export const SHOPPING_ORDERS_PATH = `${PAGES.shopping.path}?tab=orders`;

/** The column « Minuteurs » of the page « Alarmes » (its tab on a narrow screen), where the saved timers are managed. */
export const SAVED_COUNTDOWNS_PATH = `${PAGES.alarms.path}?tab=countdowns`;

/** Parameters of the address of the page « Alarmes » opening a card: an alarm to edit, a new alarm (of a task). */
export const ALARM_PARAMS = { edit: 'edit', add: 'new', task: 'task' } as const;

/**
 * Page « Alarmes » with an alarm opened in its card, to edit in place (`?edit=`).
 * @param {string} id Alarm.
 * @returns {string} Path.
 */
export const alarmEditPath = (id: string): string => `${PAGES.alarms.path}?${new URLSearchParams({ [ALARM_PARAMS.edit]: id })}`;

/**
 * Page « Alarmes » with a new alarm in a card at the top (`?new=1`), of a task (`&task=`: its task, project and label
 * prefilled) or not.
 * @param {string} [taskId] Task of the alarm. Optional. Default = none.
 * @returns {string} Path.
 */
export const newAlarmPath = (taskId?: string): string => `${PAGES.alarms.path}?${new URLSearchParams({ [ALARM_PARAMS.add]: '1', ...(taskId && { [ALARM_PARAMS.task]: taskId }) })}`;

/** Parameter of the address of the page « Alarmes » opening the launch of a timer in its column « Minuteurs ». */
export const COUNTDOWN_PARAMS = { launch: 'countdown' } as const;

/**
 * Page « Alarmes » with the form launching a timer opened in a card at the top of its column « Minuteurs »
 * (`?countdown=new`); what it launches (a dead time of an item) is given by the navigation (`useAlarmPage`).
 * @returns {string} Path.
 */
export const newCountdownPath = (): string => `${PAGES.alarms.path}?${new URLSearchParams({ [COUNTDOWN_PARAMS.launch]: 'new' })}`;

/**
 * Time page on the time of a task.
 * @param {string} taskId Task.
 * @returns {string} Path.
 */
export const timePath = (taskId: string): string => `${PAGES.time.path}?task=${taskId}`;

/**
 * Address of a page with its settings open, on a tab (optional): `/mail?settings=1`, `/accounting?settings=1&section=company`.
 * @param {string} path Page.
 * @param {string} [section] Tab of the settings. Optional. Default = the first one.
 * @returns {string} Path.
 */
export const settingsPath = (path: string, section?: string): string => `${path}?${SETTINGS_PARAM}=1${section ? `&${SETTINGS_TAB_PARAM}=${section}` : ''}`;
