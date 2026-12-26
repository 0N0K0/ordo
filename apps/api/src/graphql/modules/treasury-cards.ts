import { fromCents } from '@ordo/shared';
import { prisma } from '../../db';
import { BY_POSITION } from '../../services/core/ordering';
import * as cards from '../../services/treasury/treasury-cards';
import { builder } from '../builder';
import { done } from '../errors';
import { patchOf } from '../patch-input';
import { reloaded } from '../reload';
import { unchecked } from '../unchecked';

builder.prismaObject('TreasuryCard', {
  description: 'Deferred debit card: its movements are debited from its account once a month, as one total (`TreasuryCardDebit`).',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    color: t.exposeString('color', { nullable: true }),
    position: t.exposeInt('position'),
    accountId: t.exposeID('accountId', { description: 'Account it is debited from.' }),
    methodId: t.exposeID('methodId', { description: 'Payment method of its movements.' }),
    debitDay: t.exposeInt('debitDay', { description: 'Day of the month it is debited on, in theory (1 to 31; a day the month has not: its last day).' }),
    entryCount: t.relationCount('entries'),
  }),
});

const CardOccurrenceRef = builder.objectRef<cards.CardOccurrence>('TreasuryCardOccurrence').implement({
  description: 'Occurrence of a forecast on a card in the debit of a month: still expected, its parts not realized; counted or not (`counted`).',
  fields: (t) => ({
    entryId: t.exposeID('entryId'),
    occurrence: t.exposeString('occurrence', { description: 'Day of the rule (a simple forecast: its day), YYYY-MM-DD.' }),
    amount: t.float({ description: 'Signed amount still expected.', resolve: (occurrence) => fromCents(occurrence.amount) }),
    counted: t.exposeBoolean('counted', { description: 'Counted in the total: not in a month ticked « prélèvement effectué » (not realized yet), nor of a draft.' }),
  }),
});

const CardDebitRef = builder.objectRef<cards.CardDebit>('TreasuryCardDebit').implement({
  description:
    'Debit of a card for a month, computed (read only): the total of its actual movements and of the occurrences of its forecasts still expected of that month; expected on its day in theory until ticked « prélèvement effectué », then actual that day, of its actual movements only.',
  fields: (t) => ({
    cardId: t.exposeID('cardId'),
    label: t.string({ description: 'Its label, as its line reads (« Prélèvement de la carte X »).', resolve: (debit) => cards.cardDebitLabel(debit.label) }),
    accountId: t.exposeID('accountId'),
    month: t.exposeString('month', { description: 'Month debited, YYYY-MM.' }),
    day: t.exposeString('day', { description: 'Day of debit in theory, YYYY-MM-DD.' }),
    doneOn: t.exposeString('doneOn', { nullable: true, description: 'Day ticked « prélèvement effectué » (none: still expected).' }),
    date: t.exposeString('date', { description: 'Its day: the day ticked, else the day in theory.' }),
    status: t.exposeString('status', { description: 'ACTUAL once ticked « prélèvement effectué », else FORECAST.' }),
    amount: t.float({ description: 'Signed total.', resolve: (debit) => fromCents(debit.amount) }),
    archived: t.exposeBoolean('archived', { description: 'The card is archived (its debits still count).' }),
    entries: t.prismaField({
      type: ['TreasuryEntry'],
      description: 'Its movements: actual entries and forecasts (a repeated one in each month it counts in), by date.',
      resolve: (query, debit) => prisma.treasuryEntry.findMany({ ...query, where: { id: { in: debit.entryIds } }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
    }),
    occurrences: t.field({ type: [CardOccurrenceRef], description: 'Occurrences of its forecasts still expected (a simple forecast: one), counted or not.', resolve: (debit) => debit.occurrences }),
  }),
});

const CardInput = builder.inputType('TreasuryCardInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    accountId: t.id({ required: true }),
    methodId: t.id({ required: true }),
    debitDay: t.int({ required: true }),
  }),
});

const CardPatch = builder.inputType('TreasuryCardPatch', {
  description: 'Changes of a card (omitted fields unchanged).',
  fields: (t) => ({ label: t.string(), accountId: t.id(), methodId: t.id(), debitDay: t.int() }),
});

builder.queryFields((t) => ({
  treasuryCards: t.prismaField({
    type: ['TreasuryCard'],
    description: 'Deferred debit cards: not archived first, then by position.',
    resolve: (query) => prisma.treasuryCard.findMany({ ...query, orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, ...BY_POSITION] }),
  }),
  treasuryCardDebits: t.field({
    type: [CardDebitRef],
    description: 'Debits of the cards by card and month, in the order of the cards then of the months: of some months, or those ticked « prélèvement effectué » on a day of a range.',
    args: {
      toMonth: t.arg.string({ required: true, description: 'Last month, YYYY-MM (a repeated forecast has no end).' }),
      fromMonth: t.arg.string({ description: 'First month, YYYY-MM. None: since the first.' }),
      cardId: t.arg.id({ description: 'One card. None: all.' }),
      accountId: t.arg.id({ description: 'The cards of one account. None: all.' }),
      doneFrom: t.arg({ type: 'Date', description: 'Only the months ticked « prélèvement effectué » from that day (the months asked for left aside).' }),
      doneTo: t.arg({ type: 'Date', description: 'Only the months ticked « prélèvement effectué » until that day (the months asked for left aside).' }),
      drafts: t.arg.boolean({ description: 'The occurrences of draft forecasts listed too, never counted. None: left out.' }),
    },
    resolve: (_root, args) =>
      cards.cardDebits({
        toMonth: args.toMonth,
        fromMonth: args.fromMonth ?? null,
        ...(args.cardId && { cardIds: [args.cardId] }),
        ...(args.accountId && { accountIds: [args.accountId] }),
        ...((args.doneFrom || args.doneTo) && { done: { from: args.doneFrom ?? null, to: args.doneTo ?? null } }),
        drafts: args.drafts ?? false,
      }),
  }),
}));

builder.mutationFields((t) => ({
  createTreasuryCard: t.prismaField({
    type: 'TreasuryCard',
    description: 'Creates a deferred debit card; gives it as saved.',
    args: { input: t.arg({ type: CardInput, required: true }) },
    resolve: (query, _root, { input }) => reloaded(prisma.treasuryCard, query, cards.createCard(unchecked(input))),
  }),
  updateTreasuryCard: t.prismaField({
    type: 'TreasuryCard',
    description: 'Changes some fields of a card, checked as the whole card (its movements follow its account and payment method); gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: CardPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.treasuryCard, query, cards.updateCard(id, patchOf(input, []))),
  }),
  deleteTreasuryCard: t.boolean({
    description: 'Deletes a card without movements (one with movements is archived instead).',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(cards.deleteCard(id)),
  }),
  setTreasuryCardDebitDone: t.field({
    type: CardDebitRef,
    nullable: true,
    description: 'Ticks a month of a card « prélèvement effectué » on a day (null: no longer); gives back the debit of that month (none: no movement that month and no longer ticked).',
    args: { cardId: t.arg.id({ required: true }), month: t.arg.string({ required: true, description: 'YYYY-MM.' }), date: t.arg({ type: 'Date' }) },
    resolve: async (_root, { cardId, month, date }) => {
      await cards.setCardDebitDone({ cardId, month, date: date ?? null });
      return (await cards.cardDebits({ cardIds: [cardId], fromMonth: month, toMonth: month }))[0] ?? null;
    },
  }),
}));
