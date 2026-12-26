import { prisma } from '../../db';
import { DRAFTABLE, type DraftableKind, type DraftLeft } from '../../services/core/drafts';
import { modelDelegate } from '../../services/core/delegate';
import { draftRefusal, setDraft } from '../../services/workspaces/drafts';
import { builder } from '../builder';
import { orNotFound } from '../errors';
import { DRAFT_DESCRIPTION } from '../label-inputs';
import { reloadedAll } from '../reload';
import { RecurringInvoiceRef } from './accounting-documents';
import { ListRef } from './lists';
import { RoutineRef } from './routines';
import { ShoppingListRef } from './shopping';
import { TaskRef } from './tasks';
import { TreasuryBudgetRef, TreasuryEntryRef } from './treasury';

/** GraphQL type of each kind of element that can be a draft. */
const TYPE_OF = {
  TASK: 'Task',
  ROUTINE: 'Routine',
  TREASURY_ENTRY: 'TreasuryEntry',
  TREASURY_BUDGET: 'TreasuryBudget',
  RECURRING_INVOICE: 'RecurringInvoice',
  SHOPPING_LIST: 'ShoppingList',
  LIST: 'List',
} as const satisfies Record<DraftableKind, string>;

for (const type of Object.values(TYPE_OF)) {
  builder.prismaObjectField(type as 'List', 'draft', (t) => t.exposeBoolean('draft', { description: DRAFT_DESCRIPTION }));
}

for (const type of ['Task', 'Routine'] as const) {
  builder.prismaObjectField(type as 'Task', 'draftByCascade', (t) =>
    t.exposeBoolean('draftByCascade', { description: 'A draft along with its parent (made active with it), not on its own.' }),
  );
}

/** GraphQL type of the elements given back by `setDraft`, each one tagged when it is read. */
const typeOfItem = new WeakMap<object, (typeof TYPE_OF)[DraftableKind]>();

const DraftableKindEnum = builder.enumType('DraftableKind', {
  description: 'Kind of element made a draft or active by `setDraft`.',
  values: Object.keys(DRAFTABLE) as DraftableKind[],
});

const DraftItem = builder.unionType('DraftItem', {
  description: 'An element that can be a draft, as saved.',
  types: [TaskRef, RoutineRef, TreasuryEntryRef, TreasuryBudgetRef, RecurringInvoiceRef, ShoppingListRef, ListRef],
  resolveType: (item) => typeOfItem.get(item) ?? null,
});

const DraftLeftRef = builder.objectRef<DraftLeft>('DraftLeft').implement({
  description: 'An element left as it was by setDraft with leaveRefused, and why.',
  fields: (t) => ({
    id: t.exposeID('id'),
    message: t.exposeString('message', { description: 'Message of its refusal (the one setDraft would refuse it with).' }),
  }),
});

const DraftChangeRef = builder.objectRef<{ items: object[]; left: DraftLeft[] }>('DraftChange').implement({
  description: 'What setDraft did: the elements as saved, and those left as they were (leaveRefused).',
  fields: (t) => ({
    items: t.field({ type: [DraftItem], description: 'The elements given, as saved, in the order given, but those left.', resolve: (change) => change.items as never[] }),
    left: t.field({ type: [DraftLeftRef], description: 'The elements left as they were, with their refusal (none without leaveRefused).', resolve: (change) => change.left }),
  }),
});

/** What the models of the drafts are reloaded with. */
interface ReloadDelegate {
  findMany(args: { where: { id: { in: string[] } } }): PromiseLike<{ id: string }[]>;
}

/** What an element is read with to foresee a refusal of its change of state. */
interface RefusalDelegate {
  findUnique(args: { where: { id: string }; select: { id: true; draft: true; archivedAt: true } }): PromiseLike<{ id: string; draft: boolean; archivedAt: Date | null } | null>;
}

builder.queryFields((t) => ({
  draftRefusal: t.string({
    nullable: true,
    description:
      'Why the state of an element cannot be changed now (the message setDraft would refuse it with: made a draft, or made active under a draft), null when it can, or when it is archived (read only).',
    args: {
      kind: t.arg({ type: DraftableKindEnum, required: true }),
      id: t.arg.id({ required: true }),
    },
    resolve: async (_root, { kind, id }) => draftRefusal(kind, await orNotFound(modelDelegate<RefusalDelegate>(DRAFTABLE[kind], prisma).findUnique({ where: { id }, select: { id: true, draft: true, archivedAt: true } }), 'Élément')),
  }),
}));

builder.mutationFields((t) => ({
  setDraft: t.field({
    type: DraftChangeRef,
    description:
      'Makes elements of a kind drafts (prepared, counting nowhere yet) or active, all at once; a task or a routine with its sub-items (made drafts along with it; made active, those made drafts along with it, not those drafts on their own; an active one under a draft is refused; never with time spent); an archived one is read only; an entry of the treasury only as a forecast, never pointed; a task already an issue on GitHub never; a recurring invoice with invoices to issue, a shopping list bought, ordered or paid, a list contained in another never. All or none, or, with leaveRefused, each element whole or not at all, those refused left as they were with their message. Gives the elements back as saved, in the order given, and those left.',
    args: {
      kind: t.arg({ type: DraftableKindEnum, required: true }),
      ids: t.arg.idList({ required: true }),
      draft: t.arg.boolean({ required: true }),
      ownDrafts: t.arg.idList({ description: 'Undo of an activation: tasks or routines made drafts on their own, even under another one of the selection (those that were). Omitted: none.' }),
      leaveRefused: t.arg.boolean({ description: 'The elements refused are left as they were (given back in left with their message), the others changed. Omitted: a refusal on one leaves all of them.' }),
    },
    resolve: async (_root, { kind, ids, draft, ownDrafts, leaveRefused }) => {
      const outcome = await setDraft(kind, ids, draft, { ownDrafts: ownDrafts ?? [], leaveRefused: leaveRefused ?? false });
      const items = await reloadedAll(modelDelegate<ReloadDelegate>(DRAFTABLE[kind], prisma), {}, Promise.resolve(outcome.ids));
      for (const item of items) typeOfItem.set(item, TYPE_OF[kind]);
      return { items, left: outcome.left };
    },
  }),
}));
