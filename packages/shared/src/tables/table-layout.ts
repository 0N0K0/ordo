import { z } from 'zod';

/** Most characters of a key of a table (a column id, a field, an operator): a key, not a free text. */
export const TABLE_KEY_MAX = 64;

/** Layout of the columns of a table: their order, those hidden, their widths (px). Unknown ids are ignored. */
export const columnLayoutSchema = z.object({
  columnOrder: z.array(z.string().max(TABLE_KEY_MAX)).max(100).default([]),
  hiddenColumns: z.array(z.string().max(TABLE_KEY_MAX)).max(100).default([]),
  columnSizing: z.record(z.string().max(TABLE_KEY_MAX), z.number().min(40).max(1200)).default({}),
});
export type ColumnLayout = z.infer<typeof columnLayoutSchema>;

/** Sort of a table on one of its columns. */
export const tableSortSchema = z.object({ id: z.string().max(TABLE_KEY_MAX), desc: z.boolean() });
export type TableSort = z.infer<typeof tableSortSchema>;

/**
 * Stored filter (or node of one: a table filter, a slot condition) with each of its conditions changed, at any depth.
 * @param {unknown} node Stored filter node.
 * @param {(condition: Record<string, unknown>) => Record<string, unknown>} change Change of a condition (a node with a `field`).
 * @returns {unknown} Node.
 */
export function mapConditions(node: unknown, change: (condition: Record<string, unknown>) => Record<string, unknown>): unknown {
  if (!node || typeof node !== 'object') return node;
  const item = node as Record<string, unknown>;
  if (Array.isArray(item.children)) return { ...item, children: item.children.map((child) => mapConditions(child, change)) };
  return 'field' in item ? change(item) : item;
}

/** Ids of the columns of a default layout: any column of the table (the unknown ones are ignored by the table). */
const columnIdsSchema = z.array(z.string().max(TABLE_KEY_MAX)).max(200);

/**
 * Columns new views of a table start with in a workspace, as the layout of the table: their order, and those hidden
 * (empty: the columns of the app, those hidden by default hidden).
 */
export const tableColumnDefaultsSchema = z.object({
  columnOrder: columnIdsSchema.default([]),
  // The label is always shown.
  hiddenColumns: columnIdsSchema.transform((columns) => columns.filter((column) => column !== 'label')).default([]),
});
export type TableColumnDefaults = z.infer<typeof tableColumnDefaultsSchema>;

/** Most tables a workspace keeps default columns for. */
export const TABLE_COLUMN_DEFAULTS_MAX = 200;

/**
 * Columns new views of a table start with: those chosen for the workspace (its stored value), else the app's (an empty
 * layout).
 * @param {unknown} stored Stored value of the table, if any.
 * @returns {TableColumnDefaults} Order and hidden columns.
 */
export function readTableColumnDefaults(stored: unknown): TableColumnDefaults {
  const parsed = tableColumnDefaultsSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : { columnOrder: [], hiddenColumns: [] };
}

/**
 * Default columns of every table of a workspace as stored (`Workspace.tableColumns`), by table key; anything else read
 * as none.
 * @param {unknown} stored Stored map.
 * @returns {Record<string, unknown>} Stored value of each table.
 */
export function storedTableColumnDefaults(stored: unknown): Record<string, unknown> {
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? { ...(stored as Record<string, unknown>) } : {};
}
