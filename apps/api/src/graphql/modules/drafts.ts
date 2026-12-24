import { prisma } from '../../db';
import { DRAFTABLE, type DraftableKind } from '../../services/core/drafts';
import { modelDelegate } from '../../services/core/delegate';
import { setDraft } from '../../services/workspaces/drafts';
import { builder } from '../builder';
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

/** What the models of the drafts are reloaded with. */
interface ReloadDelegate {
  findMany(args: { where: { id: { in: string[] } } }): PromiseLike<{ id: string }[]>;
}

builder.mutationFields((t) => ({
  setDraft: t.field({
    type: [DraftItem],
    description:
      'Makes elements of a kind drafts (prepared, counting nowhere yet) or active, all at once; a task or a routine with its sub-items (made drafts along with it; made active, those made drafts along with it, not those drafts on their own; an active one under a draft is refused); an archived one is read only; an entry of the treasury only as a forecast; a task of a project tree linked to GitHub never. Gives the elements back as saved, in the order given.',
    args: {
      kind: t.arg({ type: DraftableKindEnum, required: true }),
      ids: t.arg.idList({ required: true }),
      draft: t.arg.boolean({ required: true }),
    },
    resolve: async (_root, { kind, ids, draft }) => {
      const items = await reloadedAll(modelDelegate<ReloadDelegate>(DRAFTABLE[kind], prisma), {}, setDraft(kind, ids, draft));
      for (const item of items) typeOfItem.set(item, TYPE_OF[kind]);
      return items as never[];
    },
  }),
}));
