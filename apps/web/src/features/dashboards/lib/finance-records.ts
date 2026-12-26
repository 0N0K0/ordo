import { withoutDrafts } from '../../../lib/drafts';
import {
  addDays,
  categorySetKey,
  type ChartConfig,
  type ChartDimension,
  type ChartGroupDimension,
  type ChartMeasure,
  CATEGORY_DETAIL,
  EVERYDAY_CONTEXT,
  lineageOf,
  mapById,
  linkedEntryParts,
  round2,
  DRAFT_NAME,
  type TreasuryDirection,
  directionOf,
  type WeekSpan,
} from '@ordo/shared';
import { parisDay } from '../../../lib/dates';
import { unarchived } from '../../../lib/archive';
import type { AccountingDocumentSummary, ImportedDocument } from '../../accounting/api/documents';
import { DOCUMENT_TYPE_LABELS } from '../../accounting/lib/labels';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import type {
  ProjectionItem,
  TreasuryAccount,
  TreasuryCategory,
  TreasuryContext,
  TreasuryEntry,
  TreasuryMember,
  TreasuryProjection,
  TreasuryRelation,
} from '../../treasury/api';
import { categoryPaths, categorySetItems } from '../../treasury/lib/categories';
import { aggregate, bucketLabel, bucketOf, nextBucket, none, periodRange, type ChartData, type ChartRecord, type Key } from './aggregate';
import { DIRECTION_PLURALS } from '../../treasury/lib/direction';
import { taggedKey } from '../../../lib/tagged-key';
import { FORECAST_LOOK, REAL_LOOK } from '../../../lib/chart-colors';

const TYPE_ORDER = ['QUOTE', 'DEPOSIT_INVOICE', 'INVOICE', 'CREDIT_NOTE'];
const TYPE_COLORS: Record<string, string> = {
  QUOTE: 'blue.6',
  DEPOSIT_INVOICE: 'teal.6',
  INVOICE: 'green.6',
  CREDIT_NOTE: 'orange.6',
};
const PROJECTION_KINDS: Record<string, string> = {
  FORECAST: 'Prévision',
  INVOICE: 'Factures à encaisser',
  CREDIT_NOTE: 'Avoirs à rembourser',
  IMPORTED: 'Documents importés à régler',
  RECURRING_INVOICE: 'Factures récurrentes à venir',
};

/** A document of the charts: one of Ordo or one imported. */
interface ChartDocument {
  id: string;
  type: string;
  draft: boolean;
  imported: boolean;
  issueDate: string;
  dueDate: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  clientId: string | null;
  clientName: string;
  projectId: string | null;
  status: { id: string; label: string; color: string } | null;
  totalNet: number;
  totalGross: number;
  paid: number;
  balance: number;
  overdue: boolean;
}

/**
 * Payment state of a document: invoices paid, partly paid, late or to pay; credit notes refunded or to refund.
 * @param {ChartDocument} document Document.
 * @returns {Key[]} Value.
 */
function paymentKeys(document: ChartDocument): Key[] {
  if (document.draft || document.type === 'QUOTE') return none('Sans objet');
  if (document.type === 'CREDIT_NOTE') {
    return document.balance > 0 ? [{ key: 'refund', label: 'À rembourser', order: 3, color: 'orange.6' }] : [{ key: 'refunded', label: 'Soldé', order: 4, color: 'gray.6' }];
  }
  if (document.balance <= 0) return [{ key: 'paid', label: 'Payé', order: 0, color: 'green.6' }];
  if (document.overdue) return [{ key: 'late', label: 'En retard', order: 2, color: 'red.6' }];
  if (document.paid > 0)
    return [
      {
        key: 'partial',
        label: 'Partiellement payé',
        order: 1,
        color: 'yellow.6',
      },
    ];
  return [{ key: 'due', label: 'À payer', order: 1.5, color: 'blue.6' }];
}

/**
 * Documents of a chart (filters and project scope applied), Ordo’s and imported ones; the archived ones left out.
 * @param {AccountingDocumentSummary[]} documents Documents of Ordo.
 * @param {ImportedDocument[]} imported Imported documents.
 * @param {ChartConfig} config Configuration.
 * @param {Set<string> | null} projects Projects of the dashboard scope, or null.
 * @returns {ChartDocument[]} Documents.
 */
function chartDocuments(documents: AccountingDocumentSummary[], imported: ImportedDocument[], config: ChartConfig, projects: Set<string> | null): ChartDocument[] {
  const filter = config.documents;
  // Archived documents are left out (hidden from the day-to-day views).
  const own: ChartDocument[] = unarchived(documents).map((document) => ({
    id: document.id,
    type: document.type,
    draft: document.status === 'DRAFT',
    imported: false,
    issueDate: document.issueDate,
    dueDate: document.dueDate || null,
    sentAt: document.sentAt ? parisDay(document.sentAt) : null,
    acceptedAt: document.acceptedAt || null,
    clientId: document.clientId,
    clientName: document.clientName,
    projectId: document.projectId ?? null,
    status: document.trackingStatus ?? null,
    totalNet: document.totalNet,
    totalGross: document.totalGross,
    paid: document.paid ?? 0,
    balance: document.balance ?? 0,
    overdue: document.overdue ?? false,
  }));
  const before: ChartDocument[] = filter.includeImported
    ? unarchived(imported).map((document) => ({
        id: document.id,
        type: document.type,
        draft: false,
        imported: true,
        issueDate: document.issueDate,
        dueDate: document.dueDate || null,
        sentAt: null,
        acceptedAt: null,
        clientId: document.clientId ?? null,
        clientName: document.clientName,
        projectId: document.projectId ?? null,
        status: null,
        totalNet: document.totalNet,
        totalGross: document.totalGross,
        paid: document.paid ?? 0,
        balance: document.balance ?? 0,
        overdue: document.overdue,
      }))
    : [];
  return [...own, ...before].filter(
    (document) =>
      (filter.includeDrafts || !document.draft) &&
      (!filter.types.length || filter.types.includes(document.type as (typeof filter.types)[number])) &&
      (!filter.clientIds.length || (document.clientId !== null && filter.clientIds.includes(document.clientId))) &&
      (!filter.statusIds.length || (document.status !== null && filter.statusIds.includes(document.status.id))) &&
      (!projects || (document.projectId !== null && projects.has(document.projectId))),
  );
}

/**
 * Data of a chart of quotes, invoices, deposit invoices and credit notes: amounts excluding or including VAT,
 * paid, still due, or number; credit notes lower the amounts when asked (net revenue).
 * @param {AccountingDocumentSummary[]} documents Documents of Ordo.
 * @param {ImportedDocument[]} imported Imported documents.
 * @param {ChartConfig} config Configuration.
 * @param {TaskContext} context Task context (projects).
 * @param {Set<string> | null} projects Projects of the dashboard scope, or null.
 * @param {string} today Today in Paris.
 * @param {WeekSpan} week Week of the workspace (`currentWeek`).
 * @returns {ChartData} Data.
 */
export function documentChartData(
  documents: AccountingDocumentSummary[],
  imported: ImportedDocument[],
  config: ChartConfig,
  context: TaskContext,
  projects: Set<string> | null,
  today: string,
  week: WeekSpan,
): ChartData {
  const records: ChartRecord[] = chartDocuments(documents, imported, config, projects).map((document) => {
    const sign = document.type === 'CREDIT_NOTE' && config.documents.creditNotesNegative ? -1 : 1;
    return {
      day: (dimension: ChartDimension) =>
        ({
          issueDate: document.issueDate,
          dueDate: document.dueDate,
          sentAt: document.sentAt,
          acceptedAt: document.acceptedAt,
        })[dimension as 'issueDate'] ?? null,
      keys: (dimension: ChartGroupDimension): Key[] => {
        switch (dimension) {
          case 'documentType':
            return [
              {
                key: document.type,
                label: DOCUMENT_TYPE_LABELS[document.type as keyof typeof DOCUMENT_TYPE_LABELS],
                order: TYPE_ORDER.indexOf(document.type),
                color: TYPE_COLORS[document.type],
              },
            ];
          case 'trackingStatus':
            if (document.draft)
              return [
                {
                  key: 'draft',
                  label: DRAFT_NAME,
                  order: -1,
                  color: 'gray.4',
                },
              ];
            return document.status
              ? [
                  {
                    key: document.status.id,
                    label: document.status.label,
                    order: document.status.label,
                    color: document.status.color,
                  },
                ]
              : none(document.imported ? 'Importé' : 'Sans statut');
          case 'client':
            return [
              {
                key: document.clientId ?? taggedKey('name', document.clientName),
                label: document.clientName || 'Sans client',
                order: document.clientName,
              },
            ];
          case 'project':
            return document.projectId
              ? [
                  {
                    key: document.projectId,
                    label: context.projectById.get(document.projectId)?.label ?? '',
                    order: context.projectLabel(document.projectId),
                  },
                ]
              : none('Sans projet');
          case 'payment':
            return paymentKeys(document);
          case 'documentState':
            return document.imported
              ? [
                  {
                    key: 'imported',
                    label: 'Importé',
                    order: 2,
                    color: 'grape.6',
                  },
                ]
              : document.draft
                ? [
                    {
                      key: 'draft',
                      label: DRAFT_NAME,
                      order: 0,
                      color: 'gray.5',
                    },
                  ]
                : [
                    {
                      key: 'final',
                      label: 'Définitif',
                      order: 1,
                      color: 'green.6',
                    },
                  ];
          case 'origin':
            return document.imported
              ? [
                  {
                    key: 'imported',
                    label: 'Importé',
                    order: 1,
                    color: 'grape.6',
                  },
                ]
              : [{ key: 'ordo', label: 'Ordo', order: 0, color: 'blue.6' }];
          default:
            return none('—');
        }
      },
      value: (measure: ChartMeasure) =>
        measure === 'count'
          ? 1
          : sign *
              (
                {
                  totalNet: document.totalNet,
                  totalGross: document.totalGross,
                  paid: document.paid,
                  balance: document.balance,
                } as Record<string, number>
              )[measure] || 0,
    };
  });
  return aggregate(records, config, today, week);
}

/** A movement of the charts: actual entry, or expected movement of the forecast. */
interface ChartMovement {
  date: string;
  amount: number;
  /** Its categories (a set). */
  categoryIds: string[];
  /** Expected movement: the kind of what is expected (« Prévision », « Factures à encaisser »…), its group of the categories. */
  kind: string | null;
  accountId: string | null;
  projectId: string | null;
  /** Member of the line (split entries), null when none. */
  memberId: string | null;
  /** Relation of the line (instead of a member), null when none. */
  relationId?: string | null;
  /** Context of the line, null for everyday spending. */
  contextId: string | null;
  forecast: boolean;
}

/**
 * Values of the field « Détail d’une catégorie » of a movement having the category detailed: one per combination of its
 * other categories (« Maison + Informatique »), « X seul » without any other one. The values of the movements having
 * that category add up to its total.
 * @param {readonly string[]} categoryIds Categories of the movement (the one detailed among them).
 * @param {string} detailId Category detailed.
 * @param {ReadonlyMap<string, string>} paths Full path of each category, by id (`categoryPaths`).
 * @returns {Key[]} Its value.
 */
export function categoryDetailKeys(categoryIds: readonly string[], detailId: string, paths: ReadonlyMap<string, string>): Key[] {
  const others = categorySetItems(
    paths,
    categoryIds.filter((id) => id !== detailId),
  );
  if (!others.length) {
    const alone = `${paths.get(detailId) ?? ''} seul`;
    return [{ key: '', label: alone, order: '' }];
  }
  const label = others.map((item) => item.label).join(' + ');
  return [{ key: categorySetKey(others.map((item) => item.id)), label, order: label }];
}

/**
 * Data of a treasury chart: actual movements (and expected ones when asked) measured in net amount, money in,
 * money out or number; or the balance over time. Linked money in and out of a same bucket of the period offset
 * each other (amounts only, not the number of movements), line by line for a split entry. A split entry counts as
 * its lines (member, categories, project, context of each) and what they leave (no category, everyday spending).
 * A movement counts in full, signed, in each of its categories; detailing a category (« Détail d’une catégorie »),
 * only the movements having it are counted, one value per combination of their other categories.
 * @param {object} input Data.
 * @param {TreasuryEntry[]} input.entries Entries of the period.
 * @param {TreasuryCategory[]} input.categories Treasury categories.
 * @param {TreasuryMember[]} input.members Members of the team or household.
 * @param {TreasuryRelation[]} input.relations Relations (people out of the team or household).
 * @param {TreasuryContext[]} input.contexts Contexts.
 * @param {TreasuryProjection | null} input.projection Projection (expected movements and balance).
 * @param {TreasuryAccount[]} input.accounts Accounts.
 * @param {ChartConfig} input.config Configuration.
 * @param {TaskContext} input.context Task context (projects).
 * @param {Set<string> | null} input.projects Projects of the dashboard scope, or null.
 * @param {string} input.today Today in Paris.
 * @param {WeekSpan} input.week Week of the workspace (`currentWeek`).
 * @returns {ChartData} Data.
 */
export function treasuryChartData({
  entries,
  categories,
  members,
  relations,
  contexts,
  projection,
  accounts,
  config,
  context,
  projects,
  today,
  week,
}: {
  entries: TreasuryEntry[];
  categories: TreasuryCategory[];
  members: TreasuryMember[];
  relations: TreasuryRelation[];
  contexts: TreasuryContext[];
  projection: TreasuryProjection | null;
  accounts: TreasuryAccount[];
  config: ChartConfig;
  context: TaskContext;
  projects: Set<string> | null;
  today: string;
  week: WeekSpan;
}): ChartData {
  if (config.measure === 'balance') return balanceChartData(projection, config, today, week);
  const filter = config.treasury;
  const expected: ChartMovement[] =
    filter.includeForecast && projection
      ? withoutDrafts(projection.items)
          // Future actual entries are in the entries already; the debit of a card never counts (its movements do); a
          // draft counts nowhere.
          .filter((item: ProjectionItem) => item.kind !== 'ACTUAL' && item.kind !== 'CARD_DEBIT')
          // By context, as the budgets count it: a forecast in its own, a split one by its lines (what they leave in none).
          .flatMap((item: ProjectionItem) =>
            item.parts.map((part) => ({
              date: item.date,
              amount: part.amount,
              categoryIds: [],
              kind: PROJECTION_KINDS[item.kind] ?? null,
              accountId: item.accountId ?? null,
              projectId: null,
              memberId: null,
              contextId: part.contextId ?? null,
              forecast: true,
            })),
          )
      : [];
  const categoryById = mapById(categories);
  const paths = categoryPaths(categories);
  // Parts of the actual entries: a line of its own day (deferred debit card) counts that day; linked money in and out
  // of a same bucket (the whole period for a donut) offset each other, part by part.
  // Not offset for the number of movements.
  const offset = config.measure !== 'count';
  const parts = linkedEntryParts(
    entries.filter((entry) => entry.status === 'ACTUAL'),
    offset ? (day) => (config.type === 'donut' ? 'all' : bucketOf(day, config.bucket, week)) : null,
  );
  const actual: ChartMovement[] = parts
    .map(({ entry, line, date, amount, remaining }) => {
      const base = { date, accountId: entry.accountId, forecast: false, kind: null, amount: offset ? remaining : amount };
      return line
        ? {
            ...base,
            categoryIds: line.categoryIds,
            projectId: line.projectId ?? null,
            memberId: line.memberId ?? null,
            relationId: line.relationId ?? null,
            contextId: line.contextId ?? null,
          }
        : {
            // What the lines leave: everyday spending; the whole entry: its own context.
            ...base,
            categoryIds: entry.lines.length ? [] : entry.categoryIds,
            projectId: entry.projectId ?? null,
            memberId: null,
            contextId: entry.lines.length ? null : (entry.contextId ?? null),
          };
    })
    // Nil, or fully offset: left out of the charts.
    .filter((movement) => Math.abs(movement.amount) >= 0.005);
  // A filter on categories keeps their sub-categories: a movement is kept when one of its categories, or one of their
  // parents, is chosen.
  const chosen = new Set(filter.categories);
  const chosenIn = (movement: ChartMovement) => movement.categoryIds.some((id) => lineageOf(categoryById, id).some((category) => chosen.has(category.id)));
  // Detailing a category: the movements having it only.
  const detailId = filter.detailCategoryId;
  const detailed = config.dimension === CATEGORY_DETAIL || config.series === CATEGORY_DETAIL;
  const movements: ChartMovement[] = [
    ...actual,
    ...expected,
  ].filter(
    (movement) =>
      (filter.direction === 'all' || (filter.direction === 'in' ? movement.amount > 0 : movement.amount < 0)) &&
      (!filter.accountIds.length || (movement.accountId !== null && filter.accountIds.includes(movement.accountId))) &&
      (!chosen.size || chosenIn(movement)) &&
      (!detailed || (detailId !== null && movement.categoryIds.includes(detailId))) &&
      (!projects || (movement.projectId !== null && projects.has(movement.projectId))),
  );
  const accountById = mapById(accounts);
  const memberById = mapById(members);
  const relationById = mapById(relations);
  const contextById = mapById(contexts);
  const records: ChartRecord[] = movements.map((movement) => ({
    day: () => movement.date,
    keys: (dimension: ChartGroupDimension): Key[] => {
      switch (dimension) {
        case 'category': {
          // In full in each of its categories, by its full path (two sub-categories of the same name stay apart).
          const items = categorySetItems(paths, movement.categoryIds);
          if (items.length) return items.map((item) => ({ key: item.id, label: item.label, order: item.label }));
          return movement.kind ? [{ key: movement.kind, label: movement.kind, order: movement.kind }] : none('Sans catégorie');
        }
        case 'categoryDetail':
          return detailId ? categoryDetailKeys(movement.categoryIds, detailId, paths) : none('—');
        case 'account': {
          const account = movement.accountId ? accountById.get(movement.accountId) : undefined;
          return account ? [{ key: account.id, label: account.label, order: account.label }] : none('Sans compte');
        }
        case 'direction':
          return directionKeys(movementDirection(movement.amount));
        case 'project':
          return movement.projectId
            ? [
                {
                  key: movement.projectId,
                  label: context.projectById.get(movement.projectId)?.label ?? '',
                  order: context.projectLabel(movement.projectId),
                },
              ]
            : none('Sans projet');
        case 'member':
          return personKeys(movement, memberById, relationById, 'Non réparti');
        case 'context':
          return contextKeys(movement.contextId, contextById);
        case 'entryStatus':
          return movement.forecast ? [{ key: 'forecast', label: FORECAST_LOOK.label, order: 1, color: FORECAST_LOOK.color }] : [{ key: 'actual', label: REAL_LOOK.label, order: 0, color: REAL_LOOK.color }];
        default:
          return none('—');
      }
    },
    value: (measure: ChartMeasure) => (measure === 'count' ? 1 : measure === 'income' ? Math.max(0, movement.amount) : measure === 'expense' ? Math.max(0, -movement.amount) : movement.amount),
  }));
  return aggregate(records, config, today, week);
}

/**
 * Direction of a movement in the treasury charts: a 0 € one counts in « Entrées », as these charts always did
 * (`directionOf` puts 0 in « Sorties », as the API does for an amount).
 * @param {number} amount Signed amount.
 * @returns {TreasuryDirection} Direction.
 */
export function movementDirection(amount: number): TreasuryDirection {
  return amount === 0 ? 'IN' : directionOf(amount);
}

/**
 * Value of the field « Entrée / sortie » of a treasury chart: « Entrées » first, then « Sorties ».
 * @param {TreasuryDirection} direction Money in or out.
 * @returns {Key[]} Value.
 */
export function directionKeys(direction: TreasuryDirection): Key[] {
  return direction === 'IN' ? [{ key: 'in', label: DIRECTION_PLURALS.IN, order: 0, color: 'green.6' }] : [{ key: 'out', label: DIRECTION_PLURALS.OUT, order: 1, color: 'red.6' }];
}

/**
 * Value of the field « Membre ou relation » of a treasury chart: the relation (after the members), else the member
 * (the app user first).
 * @param {{ memberId: string | null, relationId?: string | null }} row Movement or budget.
 * @param {Map<string, TreasuryMember>} memberById Members by id.
 * @param {Map<string, TreasuryRelation>} relationById Relations by id.
 * @param {string} missing Name of the value when neither is known (« Non réparti »).
 * @returns {Key[]} Value.
 */
export function personKeys(row: { memberId: string | null; relationId?: string | null }, memberById: Map<string, TreasuryMember>, relationById: Map<string, TreasuryRelation>, missing: string): Key[] {
  const relation = row.relationId ? relationById.get(row.relationId) : undefined;
  if (relation) return [{ key: taggedKey('relation', relation.id), label: relation.name, order: `~${relation.name}` }];
  const member = row.memberId ? memberById.get(row.memberId) : undefined;
  return member ? [{ key: member.id, label: member.name, order: member.isMe ? '' : member.name }] : none(missing);
}

/**
 * Value of the field « Contexte » of a treasury chart: the context, in its order, or « Quotidien » first.
 * @param {string | null} contextId Context (null: everyday).
 * @param {Map<string, TreasuryContext>} contextById Contexts by id.
 * @returns {Key[]} Value.
 */
export function contextKeys(contextId: string | null, contextById: Map<string, TreasuryContext>): Key[] {
  const item = contextId ? contextById.get(contextId) : undefined;
  return item ? [{ key: item.id, label: item.label, order: String(item.position).padStart(6, '0'), color: item.color }] : [{ key: 'everyday', label: EVERYDAY_CONTEXT, order: '', color: 'gray.5' }];
}

/**
 * Balance of the accounts over time: the balance at the end of each bucket of the period, actual until today
 * and expected after (when the forecast is included).
 * @param {TreasuryProjection | null} projection Projection.
 * @param {ChartConfig} config Configuration.
 * @param {string} today Today in Paris.
 * @param {WeekSpan} week Week of the workspace (`currentWeek`).
 * @returns {ChartData} Data.
 */
function balanceChartData(projection: TreasuryProjection | null, config: ChartConfig, today: string, week: WeekSpan): ChartData {
  const empty: ChartData = {
    rows: [],
    series: [],
    slices: [],
    taskCount: 0,
    empty: true,
  };
  if (!projection || projection.series.length === 0) return empty;
  const points = [...projection.series].sort((a, b) => a.date.localeCompare(b.date));
  const [from, to] = periodRange(config.period, today, week);
  const first = from ?? points[0].date;
  const end = to ?? addDays(points[points.length - 1].date, 1);
  const rows: Record<string, string | number | null>[] = [];
  let index = 0;
  let last: number | null = null;
  for (let start = bucketOf(first, config.bucket, week); start < end; start = nextBucket(start, config.bucket)) {
    const limit = nextBucket(start, config.bucket);
    while (index < points.length && points[index].date < limit) last = points[index++].balance;
    const forecast = start > today;
    rows.push({
      x: bucketLabel(start, config.bucket),
      Réel: forecast ? null : last === null ? null : round2(last),
      Prévu: forecast && last !== null ? round2(last) : null,
    });
  }
  // The forecast line starts where the actual one ends.
  const lastActual = rows.findLastIndex((row) => row['Réel'] !== null);
  if (lastActual >= 0 && lastActual + 1 < rows.length) rows[lastActual]['Prévu'] = rows[lastActual]['Réel'];
  const hasForecast = rows.some((row) => row['Prévu'] !== null);
  return {
    rows,
    series: [{ name: REAL_LOOK.label, color: REAL_LOOK.color }, ...(hasForecast ? [{ name: FORECAST_LOOK.label, color: FORECAST_LOOK.color, strokeDasharray: FORECAST_LOOK.strokeDasharray }] : [])],
    slices: [],
    taskCount: points.length,
    empty: rows.every((row) => row['Réel'] === null && row['Prévu'] === null),
  };
}
