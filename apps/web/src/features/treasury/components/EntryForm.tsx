import { AddItemButton } from '../../../components/actions/AddItemButton';
import { unarchived } from '../../../lib/archive';

import { NO_SUGGESTIONS, NO_TARGETS } from '../../../components/markdown/remark-references';

import { itemSelectProps } from '../../../components/items/item-look';
import { Group, SegmentedControl, Select, Text, TextInput } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { EVERYDAY_CONTEXT, treasuryEntrySchema, type TreasuryAllocationInput, sumOf, MONEY_DECIMALS } from '@ordo/shared';
import { createInPanel } from '../../../components/settings/create-settings-item';
import { ContextForm } from './TeamPanel';

import { useState } from 'react';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { nestedErrors } from '../../../lib/form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useCachedItem } from '../../../api/mutation';
import { useAccountingDocuments, useImportedDocuments } from '../../accounting/api/documents';
import { useProjectTree } from '../../projects/api';
import { useShownAccounts } from '../hooks/use-shown-accounts';
import { shownItems } from '../lib/account-balances';
import { treasuryKey, useTreasuryCards, useTreasuryMutations, useTreasurySettings, type ForecastEntry, type TreasuryEntry } from '../api';
import { cardChange, debitShift, shiftedDebitMonth } from '../lib/cards';
import { MonthField } from '../../../components/inputs/MonthField';
import { monthOfDay } from '../../../lib/dates';
import { categoryOptions } from '../lib/categories';
import { DIRECTION_OPTIONS } from '../lib/direction';
import { linkedEntryLink, type LineLink } from '../lib/lines';
import { payerGroups, payerKey, payerOfKey } from '../lib/payers';
import { documentGroups } from '../../documents/lib/document-keys';
import { useDocumentOptions } from '../../documents/api';
import { SupportingDocumentsSelect } from './SupportingDocumentsSelect';
import { EntryLinkSelect, LinkBadge } from './entry-links';
import { entryValues, type EntryValues } from '../lib/entry-values';
import { directionChange, entryPatch, entryPayload, settledDocumentFill } from '../lib/entry-patch';
import { GroupSaveButton } from '../../../components/actions/GroupSaveButton';
import { useCategoryCreator, useEntryCreators } from '../hooks/use-settings-items';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { useActiveWorkspace } from '../../workspaces/api';
import { projectOptions } from '../../projects/lib/tree';

import { treeSelectProps } from '../../../components/tree/tree-select';
import * as fmt from '../../../lib/format';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { RuleRepetition } from '../../../components/recurrence/RuleRepetition';
import { openForecastExceptions } from './open-forecast-exceptions';
import { realizedLines } from '../lib/realizations';
import { mirrorText, type EntryPrefill } from '../lib/compensation';
import { openTreasuryEntry } from './open-treasury-entry';
import { RealizedForecastLink } from './entry-cells';
import { FormDescription } from '../../../components/markdown/DescriptionSection';
import { Comments } from '../../comments/components/Comments';
import { FormActions } from '../../../components/dialogs/FormActions';
import { ErrorAlert } from '../../../components/feedback/ErrorAlert';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { taggedKey } from '../../../lib/tagged-key';
import { DraftButton } from '../../../components/actions/DraftButton';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { useItemKeys } from '../../../hooks/use-item-keys';

/** Prefixes of the key of a document settled in a choice: made in Ordo, or imported. */
const DOCUMENT_KEY = 'doc:';
const IMPORTED_KEY = 'imp:';

/**
 * Key of a document settled, in the choice of the documents settled: « doc:id » or « imp:id ».
 * @param {string} id Document.
 * @param {boolean} imported Whether it is imported.
 * @returns {string} Key.
 */
const settledKey = (id: string, imported: boolean): string => `${imported ? IMPORTED_KEY : DOCUMENT_KEY}${id}`;

/**
 * Key of a document settled, in the choice of the documents (see settledKey).
 * @param {{ documentId?: string | null, importedDocumentId?: string | null }} allocation Document settled.
 * @returns {string | null} Key, none without a document.
 */
function allocationKey(allocation: { documentId?: string | null; importedDocumentId?: string | null }): string | null {
  if (allocation.documentId) return settledKey(allocation.documentId, false);
  return allocation.importedDocumentId ? settledKey(allocation.importedDocumentId, true) : null;
}

/**
 * Document settled of a key of the choice of the documents (see allocationKey).
 * @param {string | null} key Key.
 * @returns {{ documentId: string | null, importedDocumentId: string | null }} Document settled.
 */
function allocationOfKey(key: string | null): { documentId: string | null; importedDocumentId: string | null } {
  return {
    documentId: key?.startsWith(DOCUMENT_KEY) ? key.slice(DOCUMENT_KEY.length) : null,
    importedDocumentId: key?.startsWith(IMPORTED_KEY) ? key.slice(IMPORTED_KEY.length) : null,
  };
}

/** Entry linked to the edited one, as shown in the form. */
interface LinkedSummary {
  id: string;
  date: string;
  label: string;
  amount: number;
}

/** Fields of an entry saved on leaving them, in its panel: texts and amounts; its repetition once a choice is made or a number left (`onCommit`). */
const ON_BLUR = ['label', 'amount', 'note', 'url', 'recurrence'] as const;

/** Documents settled: saved together by « Enregistrer », with the amount and the label they give to an empty entry. */
const SETTLED = ['allocations'] as const;

/**
 * Entries of the data of a treasury query (the lists of entries and forecasts).
 * @param {unknown} data Data of a query.
 * @returns {readonly (TreasuryEntry | ForecastEntry)[] | undefined} Entries, none for another query.
 */
const entriesOf = (data: unknown) => (Array.isArray(data) ? (data as (TreasuryEntry | ForecastEntry)[]) : undefined);

interface EntryFormProps {
  entry?: TreasuryEntry | ForecastEntry;
  /** New entry: actual or forecast. */
  status?: 'ACTUAL' | 'FORECAST';
  /** New entry: what it starts with (a compensation: `compensationPrefill`). Optional. */
  prefill?: EntryPrefill;
  /** New forecast created as a draft (« Nouvelle prévision en brouillon »). Optional. Default = false. */
  draft?: boolean;
  onDone: () => void;
}

/**
 * Treasury entry: account, execution and value dates, deferred debit card (« Sur une carte ») and month of debit
 * (a repeated forecast: debited the same month or the next; on a card, the account and the payment method are the
 * card's, read only), label, money in or out, payer or payee (client or
 * counterparty), categories and context (on its lines when split), method of its direction, project, description and linked entries; a forecast may repeat,
 * an actual entry settles invoices (money in) or refunds credit notes (money out), Ordo or imported. A new entry is a
 * form with « Ajouter »; an existing one, its panel, saves each field as soon as it changes (texts and amounts on
 * leaving them, `useFieldSave`): that field only (`entryPatch`), its split (edited in the table only) sent from here
 * only when its direction changes (its amounts signed again); the documents it settles, which only make sense
 * together with their amounts, by their « Enregistrer » (`GroupSaveButton`), with the amount and the label they give
 * to an empty entry (a new one takes them when a document is chosen). Archived, it is read only. Laid out by
 * `DetailLayout`: its label in the header; its account and execution date (they identify it), actual or forecast,
 * direction and amount, description, link, repetition, the documents it settles (with their « Enregistrer ») and the
 * linked entries in the main column, then its comments; the groups « Dates » (value date), « Règlement » (method),
 * « Parties prenantes » (payer or payee), « Classement » (categories, context, project) and « Ressources » (supporting
 * documents) on the side.
 * @param {EntryFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function EntryForm({ entry, status = 'ACTUAL', prefill, draft = false, onDone }: EntryFormProps) {
  // Shown in the color they have everywhere.
  const { accounts } = useShownAccounts();
  const { data: settings } = useTreasurySettings();
  const { data: documentOptions } = useDocumentOptions();
  const [linked, setLinked] = useState<LinkedSummary[]>(() => [
    ...(entry?.linkedEntries ?? []).map((item) => ({ ...item, date: item.date })),
    ...(prefill?.links ?? []).filter((link) => link.kind === 'entry').map((link) => ({ id: link.id, date: link.date, label: link.entryLabel, amount: link.amount })),
  ]);
  // Lines of other entries linked to it as a whole (those of split entries; the line a new compensation compensates).
  const [linkedLines, setLinkedLines] = useState<LineLink[]>(() => [
    ...(entry?.linkedByLines ?? []).map((line) => ({ kind: 'line' as const, id: line.id, entryLabel: line.entryLabel, date: line.date, label: line.label ?? null, amount: line.amount })),
    ...(prefill?.links ?? []).filter((link) => link.kind === 'line'),
  ]);
  const { data: workspace } = useProjectTree();
  // No invoicing in a personal workspace: no documents to settle.
  const { perso } = useActiveWorkspace();
  const { data: documents } = useAccountingDocuments();
  const { data: imported } = useImportedDocuments();
  const { createEntry, updateEntry } = useTreasuryMutations();
  const { data: cards } = useTreasuryCards();
  const open = shownItems(unarchived(accounts ?? [], entry?.accountId));
  const base = useAppForm<EntryValues>({
    initialValues: { ...entryValues(entry, { status, copy: false, accountId: open[0]?.id ?? '' }), ...prefill?.values },
    schema: treasuryEntrySchema,
  });
  // The entry of the cache, followed (a cell, its split in the table, another tab).
  const cached = useCachedItem(treasuryKey, entriesOf, (item: TreasuryEntry | ForecastEntry) => item.id === entry?.id);
  const current = entry && (cached ?? entry);
  const readOnly = Boolean(current?.archived);
  const { form, saving, commit, fieldProps, group } = useFieldSave(base, {
    // eslint-disable-next-line no-restricted-syntax -- the fields changed only (`entryPatch`); its direction is the sign of its amount and of its lines in the API, read from the values as saved.
    save: entry ? (changes, previous) => updateEntry.mutateAsync({ id: entry.id, input: entryPatch(changes, previous) }) : null,
    schema: treasuryEntrySchema,
    saved: current && entryValues(current, { status: current.status, copy: false, accountId: current.accountId }),
    onBlur: ON_BLUR,
    together: SETTLED,
    togetherName: 'les documents réglés',
    // An empty entry takes the amount and the name of the documents it settles, saved with them.
    derive: (input) => settledFill(input),
    readOnly,
  });
  const values = form.values;
  const allocationKeys = useItemKeys<(typeof values.allocations)[number]>().keysOf(values.allocations);
  // Occurrences of a forecast realized by actual entries: among its exceptions, read only.
  const realized = current ? realizedLines(current, values.recurrence, values.date, openTreasuryEntry) : [];

  /**
   * Changes fields that go together, then saves them at once (those saved on leaving them too): the status or the
   * direction, with the settled documents they empty (sent emptied with them, `withGroup`).
   * @param {Partial<EntryValues>} changes Changes.
   * @returns {void}
   */
  const changeTogether = (changes: Partial<EntryValues>) => {
    base.setValues(changes);
    commit(Object.keys(changes) as (keyof EntryValues & string)[], { withGroup: true });
  };
  // Split: the category, project, documents and links are on the lines.
  const split = values.lines.length > 0;
  // On a card: its account and payment method are the card's; a repeated forecast is debited the same month or the next.
  const onCard = Boolean(values.cardId);
  const shownCards = unarchived(cards ?? [], entry?.cardId ?? values.cardId);
  const repeatedOnCard = onCard && values.status === 'FORECAST' && values.recurrence != null;
  const shift = debitShift(values);
  const linesError = form.errors.lines ?? Object.values(nestedErrors(form.errors, 'lines'))[0];
  const incoming = values.direction === 'IN';
  const forecast = values.status === 'FORECAST';
  // Key of the payer select: "client:<id>" or "tiers:<id>".
  const payer = payerKey(values);
  const categories = settings?.treasuryCategories ?? [];
  const createCategory = useCategoryCreator(categories);
  const create = useEntryCreators(values.direction);
  const methods = (settings?.treasuryPaymentMethods ?? []).filter((method) => (incoming ? method.incoming : method.outgoing) || method.id === values.methodId);
  const payers = payerGroups(workspace?.clients ?? [], settings?.treasuryCounterparties ?? [])
    .map((group) => ({ ...group, items: unarchived(group.items, payer, (item) => item.value) }))
    .filter((group) => group.items.length);
  // Supporting documents, grouped by place: the library, then each project (the entry's project first).
  const documentData = documentGroups([...(documentOptions ?? []), ...(entry?.documents ?? []), ...(entry?.lines ?? []).flatMap((line) => line.documents)], values.projectId);
  // Projects of the entry or of its lines, archived ones only when chosen already.
  const chosenProjects = new Set([values.projectId, ...values.lines.map((line) => line.projectId)]);
  // Each project with its full path: client › project › sub-project.
  const projectChoices = projectOptions(workspace, unarchived(workspace?.projects ?? [], [...chosenProjects]));

  /**
   * Option of a document the entry can settle: its name (kept for the label of the entry) and what is left due.
   * @param {string} value Key (« doc:id », « imp:id »).
   * @param {string} name Number and client of the document.
   * @param {{ balance?: number | null, currency: Parameters<typeof fmt.money>[1] }} document Document.
   * @returns {{ value: string, name: string, label: string, balance: number }} Option.
   */
  const settleOption = (value: string, name: string, document: { balance?: number | null; currency: Parameters<typeof fmt.money>[1] }) => ({
    value,
    name,
    label: `${name} (reste ${fmt.money(document.balance ?? 0, document.currency)})`,
    balance: document.balance ?? 0,
  });
  // Documents it can settle: still due and not archived, or already settled by this entry.
  const own = new Set((entry?.allocations ?? []).map((allocation) => allocation.documentId ?? allocation.importedDocumentId));
  const settleable = [
    ...unarchived(documents ?? [], [...own])
      .filter((document) => document.status === 'FINAL' && document.type !== 'QUOTE' && (document.type === 'CREDIT_NOTE') !== incoming)
      .filter((document) => (document.balance ?? 0) > 0 || own.has(document.id))
      .map((document) => settleOption(settledKey(document.id, false), `${document.number} — ${document.clientName}`, document)),
    ...unarchived(imported ?? [], [...own])
      .filter((document) => document.type !== 'QUOTE' && (document.type === 'CREDIT_NOTE') !== incoming)
      .filter((document) => (document.balance ?? 0) > 0 || own.has(document.id))
      .map((document) => settleOption(settledKey(document.id, true), `${document.number} (importé) — ${document.clientName}`, document)),
  ];
  const allocated = sumOf(values.allocations, (allocation) => allocation.amount);

  /**
   * Amount and label the documents settled give to an empty entry.
   * @param {Pick<EntryValues, 'amount' | 'label' | 'allocations'>} input Values of the entry.
   * @returns {Partial<EntryValues>} Amount and label given.
   */
  function settledFill(input: Pick<EntryValues, 'amount' | 'label' | 'allocations'>): Partial<EntryValues> {
    return settledDocumentFill(input, (allocation) => settleable.find((option) => option.value === allocationKey(allocation))?.name, incoming);
  }
  const keyOf = (allocation: TreasuryAllocationInput) => allocationKey(allocation);

  // A new entry only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((input) => createEntry.mutate({ ...entryPayload(input), draft }, formCallbacks(form, 'Mouvement ajouté.', onDone)));

  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        // A forecast (only one may be a draft): « Brouillon » / « Active ».
        status={current && (current.status === 'FORECAST' || current.draft) && <DraftButton kind="TREASURY_ENTRY" item={current} type="Prévision" feminine readOnly={readOnly} />}
        title={form.getInputProps('label')}
        focusTitle={!entry}
        readOnly={readOnly}
        saving={entry && !readOnly ? saving : undefined}
        main={
          <>
            <Select
              label="Compte"
              required
              {...itemSelectProps(open, values.accountId)}
              allowDeselect={false}
              {...form.getInputProps('accountId')}
              readOnly={readOnly || onCard}
              description={onCard ? 'Celui de la carte.' : undefined}
            />
            <DateField
              label={forecast ? 'Date d’exécution prévue' : 'Date d’exécution'}
              required
              {...form.getInputProps('date')}
              // The value date follows the execution date until it is changed apart (or when it is empty); a repeated
              // forecast on a card keeps being debited the same month or the next.
              onChange={(date) =>
                form.setValues({
                  date: date ?? '',
                  ...(!values.valueDate || values.valueDate === values.date ? { valueDate: date } : {}),
                  ...(repeatedOnCard && date && { debitMonth: shiftedDebitMonth(date, shift) }),
                })
              }
            />
            {shownCards.length > 0 && (
              <Group gap="sm" align="flex-start" grow>
                <Select
                  label="Sur une carte"
                  placeholder="Non"
                  clearable
                  {...itemSelectProps(shownCards, values.cardId)}
                  value={values.cardId}
                  error={form.errors.cardId}
                  readOnly={readOnly}
                  // Its account, payment method and month of debit go with it, saved together.
                  onChange={(cardId) => changeTogether(cardChange(shownCards.find((card) => card.id === cardId), values))}
                />
                {onCard &&
                  (repeatedOnCard ? (
                    <Select
                      label="Mois de prélèvement"
                      allowDeselect={false}
                      data={[
                        { value: '0', label: 'Prélevée le mois même' },
                        { value: '1', label: 'Prélevée le mois suivant' },
                      ]}
                      value={shift === 0 || shift === 1 ? String(shift) : null}
                      error={form.errors.debitMonth}
                      readOnly={readOnly}
                      onChange={(value) => value && values.date && form.setFieldValue('debitMonth', shiftedDebitMonth(values.date, Number(value)))}
                    />
                  ) : (
                    <MonthField
                      label="Mois de prélèvement"
                      required
                      value={values.debitMonth ? `${values.debitMonth}-01` : null}
                      error={form.errors.debitMonth}
                      readOnly={readOnly}
                      onChange={(value) => value && form.setFieldValue('debitMonth', monthOfDay(value))}
                    />
                  ))}
              </Group>
            )}
            <SegmentedControl
              // A draft is only a forecast (made active first to become actual).
              data={[
                { value: 'ACTUAL', label: 'Réel', disabled: draft || Boolean(current?.draft) },
                { value: 'FORECAST', label: 'Prévu' },
              ]}
              value={values.status}
              // Only a forecast repeats, only an actual entry settles documents.
              onChange={(value) => changeTogether({ status: value as EntryValues['status'], recurrence: null, allocations: [] })}
            />
            <Group gap="sm" align="flex-end" wrap="nowrap">
              <SegmentedControl
                aria-label="Sens"
                data={DIRECTION_OPTIONS}
                value={values.direction}
                // Changing the direction changes which documents can be settled, and the methods (the categories stay).
                onChange={(direction) =>
                  changeTogether(
                    directionChange(
                      direction as EntryValues['direction'],
                      settings?.treasuryPaymentMethods.find((item) => item.id === values.methodId),
                    ),
                  )
                }
              />
              <AmountInput label="Montant" decimals={MONEY_DECIMALS} required min={0} style={{ flex: 1 }} {...form.getInputProps('amount')} />
            </Group>
            <FormDescription field={fieldProps('note')} commit={() => commit(['note'])} targets={NO_TARGETS} suggestions={NO_SUGGESTIONS} readOnly={readOnly} minRows={2} />
            <TextInput label="Lien" placeholder="https://… (une commande en ligne, par exemple)" type="url" {...form.getInputProps('url')} />
            {split && (
              <Text size="xs" c="dimmed">
                {entry
                  ? 'Décomposé : catégories, contexte, projet, pièces justificatives et liens se précisent sur chaque ligne de sa répartition, dépliée sous le mouvement dans le tableau (« détails »).'
                  : mirrorText(values)}
              </Text>
            )}
            {forecast && (
              <RuleRepetition
                weekly={false}
                rule={values.recurrence}
                // Repeated on a card: debited the same month or the next one (another month: the same month).
                onChange={(rule) =>
                  form.setValues({ recurrence: rule, ...(rule && onCard && values.date && shift !== 0 && shift !== 1 && { debitMonth: shiftedDebitMonth(values.date, 0) }) })
                }
                onCommit={() => commit(['recurrence', 'debitMonth'])}
                start={values.date}
                others={realized}
                openExceptions={(rule, onApply) => openForecastExceptions({ rule, start: values.date, amount: values.amount, direction: values.direction, debitShift: onCard ? shift : null, realized, onApply })}
              />
            )}
            {/* The occurrence of a forecast it realizes: read only (undone by deleting it). */}
            {!forecast && current && <RealizedForecastLink entry={current} />}
            {!forecast && !perso && (
              <PanelGroup title={incoming ? 'Factures réglées' : 'Avoirs remboursés'}>
                {values.allocations.map((allocation, index) => (
                  <Group key={allocationKeys[index]} gap="xs" align="flex-end" wrap="nowrap">
                    <Select
                      aria-label={`Document ${index + 1}`}
                      placeholder="Document"
                      searchable
                      style={{ flex: 1 }}
                      data={settleable.filter((option) => option.value === keyOf(allocation) || !values.allocations.some((other) => keyOf(other) === option.value))}
                      value={keyOf(allocation)}
                      error={form.errors[`allocations.${index}`]}
                      onChange={(key) => {
                        const option = settleable.find((item) => item.value === key);
                        // A document chosen (nothing typed): the amount it settles proposed with it.
                        // eslint-disable-next-line no-restricted-syntax -- a choice in a list, the amount it brings.
                        const amount = option ? Math.min(option.balance, Math.max(0, values.amount - allocated + allocation.amount)) || option.balance : allocation.amount;
                        const allocations = values.allocations.map((item, position) => (position === index ? { ...allocationOfKey(key), amount } : item));
                        // A new entry takes at once the amount and the name of the document it settles (an existing one when they are saved).
                        form.setValues({ allocations, ...(!entry && settledFill({ ...values, allocations })) });
                      }}
                    />
                    <AmountInput
                      decimals={MONEY_DECIMALS}
                      aria-label={`Montant réglé ${index + 1}`}
                      w={130}
                      min={0}
                      value={allocation.amount}
                      onChange={(value) => form.setFieldValue(`allocations.${index}.amount`, typeof value === 'number' ? value : 0)}
                    />
                    <RemoveButton
                      label="Retirer"
                      size="lg"
                      aria-label={`Retirer le document ${index + 1}`}
                      onClick={() => form.setValues({ allocations: values.allocations.filter((_, position) => position !== index) })}
                    />
                  </Group>
                ))}
                {form.errors.allocations && (
                  <Text size="xs" c="red">
                    {form.errors.allocations}
                  </Text>
                )}
                <Group justify="space-between">
                  <AddItemButton
                    disabled={settleable.length === values.allocations.length}
                    onClick={() => form.insertListItem('allocations', { documentId: null, importedDocumentId: null, amount: 0 })}
                  >
                    {incoming ? 'Régler une facture' : 'Rembourser un avoir'}
                  </AddItemButton>
                  {values.allocations.length > 0 && (
                    <Text size="xs" c="dimmed">
                      {fmt.money(allocated)} affectés sur {fmt.money(values.amount)}
                    </Text>
                  )}
                </Group>
                <GroupSaveButton group={group} />
              </PanelGroup>
            )}
            {!split && (
              <PanelGroup title="Mouvements liés">
                <Text size="xs" c="dimmed">
                  Une entrée et une sortie liées sur une même période se compensent dans les graphiques d’entrées et de sorties (remboursement de frais, virement entre comptes…).
                </Text>
                {linked.length > 0 && (
                  <Group gap={6}>
                    {linked.map((item) => (
                      <LinkBadge
                        key={item.id}
                        link={linkedEntryLink(item)}
                        onUnlink={() => {
                          setLinked((current) => current.filter((other) => other.id !== item.id));
                          form.setFieldValue(
                            'linkedEntryIds',
                            values.linkedEntryIds.filter((id) => id !== item.id),
                          );
                        }}
                      />
                    ))}
                  </Group>
                )}
                {linkedLines.length > 0 && (
                  <Group gap={6}>
                    {linkedLines.map((line) => (
                      <LinkBadge
                        key={line.id}
                        link={line}
                        onUnlink={() => {
                          setLinkedLines((current) => current.filter((other) => other.id !== line.id));
                          form.setFieldValue(
                            'linkedLineIds',
                            (values.linkedLineIds ?? []).filter((id) => id !== line.id),
                          );
                        }}
                      />
                    ))}
                  </Group>
                )}
                {/* Entries without lines as a whole, split ones by their lines (« Mouvement › Ligne »). */}
                <EntryLinkSelect
                  aria-label="Lier un mouvement"
                  entryId={entry?.id ?? null}
                  links={[...values.linkedEntryIds.map((id) => ({ kind: 'entry' as const, id })), ...(values.linkedLineIds ?? []).map((id) => ({ kind: 'line' as const, id }))]}
                  withAccount
                  onLink={(link) => {
                    if (link.kind === 'line') {
                      setLinkedLines((current) => [...current, link]);
                      form.setFieldValue('linkedLineIds', [...(values.linkedLineIds ?? []), link.id]);
                      return;
                    }
                    setLinked((current) => [...current, { id: link.id, date: link.date, label: link.entryLabel, amount: link.amount }]);
                    form.setFieldValue('linkedEntryIds', [...values.linkedEntryIds, link.id]);
                  }}
                  error={form.errors.linkedEntryIds ?? form.errors.linkedLineIds}
                />
              </PanelGroup>
            )}
            {!split && (
              <Text size="xs" c="dimmed">
                La répartition par bénéficiaire, catégorie et contexte se fait dans le tableau, une fois le mouvement enregistré : action « Répartir » de sa ligne.
              </Text>
            )}
            {/* The split is not edited here: what the save refuses of it is told. */}
            {linesError && <ErrorAlert>{`Répartition : ${linesError}`}</ErrorAlert>}
          </>
        }
        comments={
          entry &&
          'id' in entry && (
            <PanelGroup title={PANEL_GROUPS.comments}>
              <Comments target="TREASURY_ENTRY" id={entry.id} title={null} readOnly={readOnly} />
            </PanelGroup>
          )
        }
        side={
          <>
            <PanelGroup title="Dates">
              <DateField
                label="Date de valeur"
                description="Celle du relevé bancaire, pour information : le solde suit la date d’exécution. Vide, c’est la date d’exécution."
                clearable
                placeholder={values.date ? 'Date d’exécution' : '—'}
                {...form.getInputProps('valueDate')}
              />
            </PanelGroup>
            <PanelGroup title="Règlement">
              <CreatableSelect
                label="Moyen de paiement"
                onCreate={create.method}
                placeholder={methods.length ? '—' : 'Aucun : tapez un libellé pour le créer'}
                {...itemSelectProps(methods, values.methodId)}
                {...form.getInputProps('methodId')}
                readOnly={readOnly || onCard}
                clearable={!onCard}
                description={onCard ? 'Celui de la carte.' : undefined}
              />
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.people}>
              <CreatableSelect
                label={incoming ? 'Émetteur' : 'Destinataire'}
                onCreate={async (name) => {
                  const id = await create.counterparty(name);
                  return id && taggedKey('tiers', id);
                }}
                clearable
                searchable
                placeholder="Client ou tiers"
                nothingFoundMessage="Aucun client ni tiers"
                data={payers}
                value={payer}
                onChange={(key) => form.setValues(payerOfKey(key))}
                error={form.errors.clientId ?? form.errors.counterpartyId}
              />
            </PanelGroup>
            {!split && (
              <PanelGroup title={PANEL_GROUPS.ranking}>
                <BatchMultiSelect
                  label="Catégories"
                  searchable
                  onCreate={createCategory}
                  placeholder={values.categoryIds.length ? undefined : categories.length ? 'Aucune' : 'Aucune : tapez un libellé pour la créer'}
                  {...treeSelectProps(categoryOptions(categories, undefined, values.categoryIds))}
                  {...form.getInputProps('categoryIds')}
                />
                <CreatableSelect
                  label="Contexte"
                  clearable
                  onCreate={(contextLabel) => createInPanel('Nouveau contexte', (done) => <ContextForm label={contextLabel} onDone={done} />)}
                  placeholder={EVERYDAY_CONTEXT}
                  {...itemSelectProps(settings?.treasuryContexts ?? [], values.contextId)}
                  {...form.getInputProps('contextId')}
                />
                <Select label="Projet" clearable searchable {...treeSelectProps(projectChoices)} {...form.getInputProps('projectId')} />
              </PanelGroup>
            )}
            {!split && (
              <PanelGroup title={PANEL_GROUPS.resources}>
                <SupportingDocumentsSelect
                  data={documentData}
                  value={values}
                  onChange={(documents) => form.setValues({ ...documents })}
                  error={(form.errors.libraryDocumentIds ?? form.errors.projectResourceIds) as string | undefined}
                />
              </PanelGroup>
            )}
          </>
        }
        footer={!entry && <FormActions onCancel={onDone} submitLabel="Ajouter" loading={createEntry.isPending} />}
      />
    </form>
  );
}
