import type { QueryKey } from '@tanstack/react-query';

// Query keys shared across features. They live here, in a module without imports, because the feature api modules
// import each other in cycles (tasks → routines → time → calendar → tasks): a key derived at the top of one of them
// from a key of another could read it before it is set (`[...undefined]`). Each feature api re-exports its keys.

/** Root key of the task queries (tasks, contributors, columns…). */
export const tasksQueryKey = ['tasks'] as const;

/** Key of the tasks doable now: refreshed with what their slot conditions count (`SLOT_DEPENDENT_KEYS`). */
export const doableTasksKey = [...tasksQueryKey, 'doable'] as const;

/** Key of the status of the tasks of the ended sprints (dashboards): refreshed with a change of the status or the sprints of a task. */
export const sprintTaskStatusesKey = [...tasksQueryKey, 'sprint-statuses'] as const;

/** Key of the automations of the tasks (under the tasks: their settings). */
export const taskAutomationsQueryKey = [...tasksQueryKey, 'automations'] as const;

/** Root key of the routine queries. */
export const routinesKey = ['routines'] as const;

/** Root key of the time entry queries. */
export const timeQueryKey = ['time'] as const;

/** Key of the running timers (`useRunningTimers`), under the time entry queries. */
export const runningTimersQueryKey = [...timeQueryKey, 'running'] as const;

/** Root key of the accounting queries. */
export const accountingQueryKey = ['accounting'] as const;

/** Key of the treasury queries: under the accounting key (payments change documents, documents change the forecast). */
export const treasuryKey = [...accountingQueryKey, 'treasury'];

/** Key of the treasury settings (team, relations, contexts…). */
export const treasurySettingsKey = [...treasuryKey, 'settings'];

/** Queries holding treasury entries: the lists of a period, the forecasts, the search, one entry. */
export const TREASURY_ENTRY_KEYS: readonly QueryKey[] = [
  [...treasuryKey, 'entries'],
  [...treasuryKey, 'forecasts'],
  [...treasuryKey, 'search'],
  [...treasuryKey, 'entry'],
];

/** Key of the projection of the balance (its items show the label and the payer of the entries and documents). */
export const treasuryProjectionKey = [...treasuryKey, 'projection'];

/** Key of the budgets and of their comparison with the movements. */
export const treasuryBudgetsKey = [...treasuryKey, 'budgets'];

/** Key of the rows of the budget charts (apart from the budgets: their cache is not the budgets one). */
export const treasuryBudgetChartKey = [...treasuryKey, 'budget-chart'];

/** Key of the loans by relation. */
export const treasuryLoansKey = [...treasuryKey, 'loans'];

/** Key of the deferred debit cards (their settings list, the choice of a card of an entry). */
export const treasuryCardsKey = [...treasuryKey, 'cards'];

/** Key of the debits of the cards by card and month (computed from their movements). */
export const treasuryCardDebitsKey = [...treasuryKey, 'card-debits'];

/** Key of the documents open, one by one (their page: a draft shows the company and its client, payments their method). */
export const accountingDocumentKey = [...accountingQueryKey, 'document'];

/** Root key of the calendar queries (events, calendars, categories, schedules). */
export const calendarQueryKey = ['calendar'] as const;

/**
 * What the sources of the slot conditions (schedules, kinds, birthdays) change, refreshed with them: the
 * routines (their occurrences come from the API) and the tasks doable now.
 */
export const SLOT_DEPENDENT_KEYS: readonly QueryKey[] = [routinesKey, doableTasksKey];

/**
 * Key of the birthdays: under the tasks (a contributor changed or archived reloads them); a relation changed or
 * archived reloads them too (`saveRelation`, its archiving).
 */
export const birthdaysQueryKey = [...tasksQueryKey, 'birthdays'] as const;

/**
 * Key of the documents that can be linked to an item (library, project documents): under the accounting key, which the
 * changes of the project documents refresh.
 */
export const documentOptionsKey = [...accountingQueryKey, 'document-options'] as const;

/** Key of every query of the shopping (lists, products, settings), refreshed by what changes them. */
export const shoppingKey = ['shopping'] as const;

/** Key of the products and the settings of the shopping. */
export const shoppingDataKey = [...shoppingKey, 'data'];

/** Key of the rows in each unit of quantity (shopping, stock, lists, checklists), refreshed with the shopping. */
export const shoppingUnitUsageKey = [...shoppingKey, 'unit-usage'];

/** Rows in each category of the products, everywhere (`useCategoryUsage`). */
export const shoppingCategoryUsageKey = [...shoppingKey, 'category-usage'];

/** Key of the shopping lists (all, or those of a task), with their items. */
export const shoppingListsKey = [...shoppingKey, 'lists'];

/** Key of the orders, with their items and deliveries (a delivery saves them too). */
export const shoppingOrdersKey = [...shoppingKey, 'orders'];

/** Key of the deliveries of a period (the agenda, « Ma journée »), with their order and items: refreshed with the shopping. */
export const expectedDeliveriesKey = [...shoppingKey, 'expected-deliveries'];

/** Root key of the stock queries (items, places, movements, counts). */
export const stockKey = ['stock'] as const;

/** Key of the lots expired or soon expired (« Bientôt périmés »): refreshed with the stock. */
export const expiringLotsKey = [...stockKey, 'expiring'];

/** Root key of the lists queries (lists, their categories, links and checklists). */
export const listsKey = ['lists'] as const;

/** Key of the lists of lists (all, or those of a project). */
export const allListsKey = [...listsKey, 'all'];

/** Key of the lists open, one by one (their page). */
export const listKey = [...listsKey, 'one'];

/** Root key of the mail queries (accounts, folders, mails, searches, flags). */
export const mailQueryKey = ['mail'] as const;

/** Key of the search folders. */
export const mailSearchesKey = [...mailQueryKey, 'searches'];

/** Key of the mails found by a search folder or an advanced search. */
export const mailSearchResultsKey = [...mailQueryKey, 'search-results'];

/**
 * Key of the copies of a project kept in Ordo only (`keptProjectMails`): apart from `mailQueryKey`, every folder of the
 * boxes read to find them, so reloaded only by what moves a mail out of a box or back, or changes a copy.
 */
export const keptMailsKey = ['mail-kept'] as const;

/** Key of the mails linked to a project (`useProjectMails`), followed by its id. */
export const projectMailsKey = [...mailQueryKey, 'project'];

/** Key of a mail open in the reader (`useMailMessage`, with the projects it is linked to), followed by its params. */
export const mailMessageKey = [...mailQueryKey, 'message'];

/**
 * Mail queries holding what a project deleted takes with it: its search folders, the mails linked to it, its copies
 * kept in Ordo, the projects a mail open is linked to; the folders and unread counts of every box are left as they are.
 */
export const PROJECT_MAIL_KEYS = [mailSearchesKey, projectMailsKey, keptMailsKey, mailMessageKey];

/** Key of the clients, projects, categories and statuses (`useProjectTree`). */
export const projectTreeQueryKey = ['workspace'] as const;

/**
 * Cache key of what a deletion of projects takes with them, out of the project tree (`projectTreeQueryKey`): the
 * refresh of the tree after the deletion never counts again on projects gone.
 * @param {{ projectId: string } | { clientId: string } | null} target Project, or client whose projects are deleted.
 * @returns {QueryKey} Key.
 */
export const projectLossesQueryKey = (target: { projectId: string } | { clientId: string } | null): QueryKey => ['project-losses', target];

/**
 * Key of the count of the accounting documents of a client, read when its deletion dialog opens: out of the project
 * tree, as the losses of a deletion.
 * @param {string} clientId Client.
 * @returns {QueryKey} Key.
 */
export const clientDocumentCountQueryKey = (clientId: string): QueryKey => ['client-document-count', clientId];

/** Key of the user signed in (`useMe`), emptied by the client of queries when the session expires. */
export const meQueryKey = ['me'] as const;

/** Key of the workspaces and of the one the app works in (`useWorkspaces`), read for the week of the workspace. */
export const workspacesQueryKey = ['workspaces'] as const;

/** Root key of the dashboards queries. */
export const dashboardsKey = ['dashboards'] as const;

/** Key of the saved views of the data tables (`useTaskViews`). */
export const taskViewsQueryKey = ['taskViews'] as const;

/** Key of the settings of « Ma journée » (of the user, in the workspace of the window). */
export const myDaySettingsKey = ['my-day', 'settings'] as const;

/** Key of the categories (the one list « Catégories » of the events, tasks, routines, projects, lists, treasury and shopping). */
export const categoriesQueryKey = ['categories'] as const;

/**
 * Queries holding categories in their data or showing them on their items: reloaded when a category changes (a
 * category is shared by the features it is usable for).
 */
export const CATEGORY_HOLDING_KEYS: readonly QueryKey[] = [categoriesQueryKey, calendarQueryKey, tasksQueryKey, routinesKey, projectTreeQueryKey, listsKey, accountingQueryKey, shoppingKey, stockKey, dashboardsKey];

/**
 * Queries holding the categories with what they are usable for (the categories, and the data of each feature reading
 * them: tasks, routines, projects, treasury settings, shopping): reloaded when a usage changes, nothing else (the items
 * keep their categories).
 */
export const CATEGORY_USAGE_KEYS: readonly QueryKey[] = [categoriesQueryKey, tasksQueryKey, routinesKey, projectTreeQueryKey, treasurySettingsKey, shoppingDataKey];

/**
 * Queries reloaded when a category is merged or deleted: those holding categories, and those keeping ids of categories in
 * their values (saved views, settings of « Ma journée »; the rules of the tasks and the charts are under the tasks and
 * the dashboards): one shown with an id gone, saved again, would bring it back.
 */
export const CATEGORY_VALUE_KEYS: readonly QueryKey[] = [...CATEGORY_HOLDING_KEYS, taskViewsQueryKey, myDaySettingsKey];
