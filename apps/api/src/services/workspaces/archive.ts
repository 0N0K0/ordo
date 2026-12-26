import { archiveElements, type ArchivableKind, type ArchiveOptions, type ArchiveWrites } from '../core/archive';
import { PLACE_ARCHIVE_WRITES } from '../core/geo';
import { CATEGORIES_ARCHIVE_WRITES } from '../categories/categories';
import { ACCOUNTING_ARCHIVE_WRITES } from '../accounting/accounting-documents';
import { CALENDAR_ARCHIVE_WRITES } from '../calendar/calendars';
import { DASHBOARDS_ARCHIVE_WRITES } from '../dashboards/dashboards';
import { MAIL_ARCHIVE_WRITES } from '../mail/accounts';
import { PEOPLE_ARCHIVE_WRITES } from '../people/contributors';
import { PROJECTS_ARCHIVE_WRITES } from '../projects/projects';
import { SHOPPING_ARCHIVE_WRITES } from '../shopping/shopping';
import { assertOrdersArchivable } from '../shopping/orders';
import { TASKS_ARCHIVE_WRITES } from '../tasks/tasks';
import { TREASURY_ARCHIVE_WRITES } from '../treasury/treasury';
import { refuseDraftsArchived } from '../core/drafts';

/** Writes of the archive of every kind of the generic mutation, each given by the domain of its rows. */
const ARCHIVE_WRITES: ArchiveWrites = {
  ...PEOPLE_ARCHIVE_WRITES,
  ...ACCOUNTING_ARCHIVE_WRITES,
  ...TREASURY_ARCHIVE_WRITES,
  ...SHOPPING_ARCHIVE_WRITES,
  ...TASKS_ARCHIVE_WRITES,
  ...PROJECTS_ARCHIVE_WRITES,
  ...DASHBOARDS_ARCHIVE_WRITES,
  ...CALENDAR_ARCHIVE_WRITES,
  ...MAIL_ARCHIVE_WRITES,
  ...PLACE_ARCHIVE_WRITES,
  ...CATEGORIES_ARCHIVE_WRITES,
};

/**
 * Archives or restores elements of a kind of the generic mutation, with those that go along with them, in one
 * transaction (`archiveElements` of `services/core/archive`), each kind written by its domain; an order of a shopping
 * list is refused (`assertOrdersArchivable`), and a draft (`refuseDraftsArchived`).
 * @param {ArchivableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} archived Archives (else restores).
 * @param {ArchiveOptions} [options] Elements along and what it does elsewhere. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function setArchived(kind: ArchivableKind, ids: readonly string[], archived: boolean, options: ArchiveOptions = {}): Promise<void> {
  // An order of a list follows its list: only one without list is archived.
  if (kind === 'SHOPPING_ORDER') await assertOrdersArchivable(ids);
  // A draft is made active first.
  if (archived) await refuseDraftsArchived(kind, ids);
  return archiveElements(ARCHIVE_WRITES, kind, ids, archived, options);
}
