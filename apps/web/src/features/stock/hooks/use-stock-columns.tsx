import { fromCents, productCents, STOCK_MOVEMENT_KINDS, STOCK_MOVEMENT_LABELS, type StockMovementKind } from '@ordo/shared';
import { booleanColumn } from '../../../components/data-table/table/boolean-column';
import { WARNING_YES_NEUTRAL_NO_ICONS, withArchived, type DataColumn, type YesNoStates } from '../../../components/data-table/table/data-table';
import { monthColumn } from '../../../components/data-table/table/month-column';
import { stateColumn, type ColumnState } from '../../../components/data-table/table/state-column';
import { signedText } from '../../../components/money/signed-text';
import { categoryOptions, categoryPaths } from '../../../components/tree/category-tree';
import { parisDay } from '../../../lib/dates';
import { useToday } from '../../../hooks/use-now';
import * as fmt from '../../../lib/format';
import { useCommentCounts } from '../../comments/api';
import { commentColumn } from '../../comments/components/comment-column';
import { useShoppingData } from '../../shopping/api';
import { categoryColumn, consumableColumn, noteColumn } from '../../shopping/lib/product-columns';
import { rowPeopleKeys } from '../../shopping/lib/shopping-format';
import { usePeople } from '../../shopping/hooks/use-people';
import { useStockLocations, type StockMovement } from '../api';
import { useStockRows, type StockRow } from './use-stock-rows';
import { MISSING_STATES } from '../../shopping/hooks/use-shopping-columns';
import { EXPIRY_STATES, lotExpiryStatus, type ExpiryStatus } from '../lib/stock-format';

/** States of « Périssable », in its column and on its state buttons: a warning yes, a neutral no. */
export const PERISHABLE_STATES: YesNoStates = {
  labels: { yes: 'Périssable', no: 'Durable' },
  icons: WARNING_YES_NEUTRAL_NO_ICONS,
  toggleLabels: { yes: 'Marquer comme périssable', no: 'Marquer comme durable' },
};

/** Colour of the badge of each kind of movement. */
const MOVEMENT_KIND_COLORS: Record<StockMovementKind, string> = { PURCHASE: 'green', CONSUMPTION: 'blue', LOSS: 'red', CORRECTION: 'gray', RETURN: 'orange' };

/** Kinds of movements of the stock, in their declared order, with their name and badge colour. */
const MOVEMENT_KIND_STATES: ColumnState<StockMovementKind>[] = STOCK_MOVEMENT_KINDS.map((id) => ({ id, label: STOCK_MOVEMENT_LABELS[id], color: MOVEMENT_KIND_COLORS[id] }));

/**
 * Path of a place of the stock, or nothing (none, or not loaded).
 * @param {Map<string, string>} places Paths of the places.
 * @param {string | null | undefined} id Place.
 * @returns {string} Path.
 */
const placeOf = (places: Map<string, string>, id: string | null | undefined): string => (id ? (places.get(id) ?? '') : '');

/**
 * Columns of the movements of the stock (all, or those of a product): on their tab, in the history of a product, and in
 * the settings.
 * @returns {DataColumn<StockMovement>[]} Columns.
 */
export function useMovementColumns(): DataColumn<StockMovement>[] {
  const { data: locations } = useStockLocations();
  const places = categoryPaths(locations ?? []);
  return [
    {
      id: 'date',
      label: 'Date',
      size: 150,
      required: true,
      sortValue: (movement) => movement.date,
      text: (movement) => fmt.dateTime(movement.date),
      filter: { kind: 'date', value: (movement) => parisDay(movement.date) },
    },
    monthColumn('month', 'Mois', (movement) => movement.date, 130),
    { id: 'item', label: 'Produit', size: 200, locked: true, required: true, sortValue: (movement) => movement.productLabel, text: (movement) => movement.productLabel, groupable: true },
    {
      id: 'location',
      label: 'Emplacement',
      size: 170,
      sortValue: (movement) => placeOf(places, movement.locationId) || null,
      text: (movement) => placeOf(places, movement.locationId),
      filter: { kind: 'choice', value: (movement) => movement.locationId ?? null, options: withArchived(categoryOptions(locations ?? []), locations ?? []) },
      groupable: true,
    },
    stateColumn({ id: 'kind', required: true, label: 'Mouvement', size: 130, states: MOVEMENT_KIND_STATES, value: (movement) => movement.kind as StockMovementKind, groupable: true }),
    {
      id: 'quantity',
      required: true,
      label: 'Quantité',
      size: 110,
      numeric: true,
      sortValue: (movement) => movement.quantity,
      // With its unit, the one of its product.
      text: (movement) => signedText(movement.quantity, (quantity) => fmt.quantity({ quantity, unit: movement.unit })),
      filter: { kind: 'number', value: (movement) => movement.quantity },
    },
    { id: 'source', label: 'Origine', size: 200, sortValue: (movement) => movement.source ?? null, text: (movement) => movement.source ?? '', groupable: true },
    noteColumn({ size: 200, bulk: false }),
  ];
}

/**
 * Columns of the table of the stock (a lot of a product): on its tab, and in the settings.
 * @returns {DataColumn<StockRow>[]} Columns.
 */
export function useStockColumns(): DataColumn<StockRow>[] {
  const { rows } = useStockRows();
  const { data: locations } = useStockLocations();
  const { data: shopping } = useShoppingData();
  const people = usePeople();
  // Changes at midnight on its own: the states of « Péremption ».
  const today = useToday();
  const comments = useCommentCounts('SHOPPING_PRODUCT', [...new Set(rows.map((row) => row.productId))]);
  return stockColumns({ locations: locations ?? [], categories: shopping?.shoppingCategories ?? [], people, today, comments });
}

/** What the columns of the stock read: the places, the categories, the people, today, the comments of the products. */
export interface StockColumnsEnv {
  locations: NonNullable<ReturnType<typeof useStockLocations>['data']>;
  categories: NonNullable<ReturnType<typeof useShoppingData>['data']>['shoppingCategories'];
  people: ReturnType<typeof usePeople>;
  today: string;
  comments: Map<string, number>;
}

/**
 * Columns of the table of the stock (see `useStockColumns`), from what they read: the product, its place, the quantity
 * of the lot with its unit, its date and how close it is, then the fields of its product.
 * @param {StockColumnsEnv} env Places, categories, people, today, comments.
 * @returns {DataColumn<StockRow>[]} Columns.
 */
export function stockColumns({ locations, categories, people, today, comments }: StockColumnsEnv): DataColumn<StockRow>[] {
  const places = categoryPaths(locations);
  const whom = (row: StockRow) => [...row.memberIds.map((id) => people.members.get(id) ?? ''), ...row.relationIds.map((id) => people.relations.get(id) ?? '')].filter(Boolean);
  const value = (row: StockRow) => (row.lastPrice === null ? null : fromCents(productCents(row.lastPrice, row.quantity)));
  const date = (row: StockRow) => row.expiresAt;
  return [
    { id: 'label', required: true, label: 'Produit', size: 220, locked: true, bulk: true, sortValue: (row) => row.label, text: (row) => row.label },
    {
      id: 'location',
      label: 'Emplacement',
      size: 170,
      bulk: true,
      sortValue: (row) => placeOf(places, row.locationId) || null,
      text: (row) => placeOf(places, row.locationId),
      filter: { kind: 'choice', value: (row) => row.locationId ?? null, options: withArchived(categoryOptions(locations), locations) },
      groupable: true,
    },
    {
      id: 'quantity',
      required: true,
      label: 'Quantité',
      size: 130,
      numeric: true,
      bulk: true,
      sortValue: (row) => row.quantity,
      // With its unit, the one of its product.
      text: (row) => fmt.quantity({ quantity: row.quantity, unit: row.unit }),
      filter: { kind: 'number', value: (row) => row.quantity },
    },
    {
      id: 'expiresAt',
      label: 'Date de péremption',
      size: 150,
      bulk: true,
      sortValue: date,
      text: (row) => (row.expiresAt ? fmt.day(row.expiresAt) : ''),
      filter: { kind: 'date', value: date },
      groupable: true,
    },
    // How close its date is: « Périmé », « Bientôt périmé », « Plus tard », to filter or group on (a view « Bientôt périmés »).
    stateColumn<StockRow, ExpiryStatus>({ id: 'expiryStatus', label: 'Péremption', size: 150, states: EXPIRY_STATES, value: (row) => lotExpiryStatus(row, today), groupable: true }),
    categoryColumn<StockRow>(categories),
    {
      id: 'people',
      label: 'Bénéficiaires',
      size: 170,
      bulk: true,
      sortValue: (row) => whom(row).join(', ') || null,
      text: (row) => whom(row).join(', '),
      filter: {
        kind: 'choices',
        value: (row) => rowPeopleKeys(row),
        options: withArchived(
          people.options.flatMap((group) => group.items),
          people.archived,
        ),
      },
      groupable: true,
    },
    booleanColumn<StockRow>({ id: 'perishable', label: 'Périssable', size: 110, bulk: true, hiddenByDefault: true, groupable: true, states: PERISHABLE_STATES, value: (row) => row.perishable }),
    consumableColumn<StockRow>({ bulk: false, hiddenByDefault: true }),
    booleanColumn<StockRow>({ id: 'missing', label: 'Manque', size: 90, hiddenByDefault: true, groupable: true, states: MISSING_STATES, groupLabels: { yes: 'Manquants', no: 'Pourvus' }, value: (row) => row.missing }),
    {
      id: 'value',
      label: 'Valeur',
      size: 110,
      numeric: true,
      hiddenByDefault: true,
      sortValue: value,
      formatTotal: fmt.money,
      text: (row) => (value(row) === null ? '' : fmt.money(value(row)!)),
      filter: { kind: 'number', value },
    },
    noteColumn<StockRow>({ hiddenByDefault: true }),
    {
      id: 'createdAt',
      label: 'Entré le',
      size: 130,
      hiddenByDefault: true,
      sortValue: (row) => row.createdAt,
      text: (row) => (row.createdAt ? fmt.day(row.createdAt) : ''),
      filter: { kind: 'date', value: (row) => (row.createdAt ? parisDay(row.createdAt) : null) },
    },
    {
      id: 'updatedAt',
      required: true,
      label: 'Modifié le',
      size: 130,
      hiddenByDefault: true,
      sortValue: (row) => row.updatedAt,
      text: (row) => fmt.day(row.updatedAt),
      filter: { kind: 'date', value: (row) => parisDay(row.updatedAt) },
    },
    commentColumn<StockRow>(
      comments,
      (row) => row.productId,
      (row) => row.note,
    ),
  ];
}
