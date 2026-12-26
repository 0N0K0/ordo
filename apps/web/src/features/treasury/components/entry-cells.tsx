import { IconAction } from '../../../components/actions/IconAction';
import { debitShift } from '../lib/cards';
import { ActionButton } from '../../../components/actions/ActionButton';
import { Badge, Group, Popover, Stack, Text } from '@mantine/core';
import { directionOf, EVERYDAY_CONTEXT, type LinkedDocumentIds, type Recurrence, storedRepetition } from '@ordo/shared';
import { ArrowSquareOutIcon, LinkIcon, ReceiptIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { RepetitionField } from '../../../components/recurrence/RepetitionField';
import { RuleEditor } from '../../../components/recurrence/RepetitionEditor';
import { describeRecurrence } from '../../../components/recurrence/describe-recurrence';
import { ruleExceptionLines } from '../../../components/recurrence/exceptions';
import { openForecastExceptions } from './open-forecast-exceptions';
import { openTreasuryEntry } from './open-treasury-entry';
import { realizedForecastText, realizedLines } from '../lib/realizations';
import { treeSelectProps } from '../../../components/tree/tree-select';
import * as fmt from '../../../lib/format';
import { EntryLinkSelect, LinkBadge } from './entry-links';
import { linkKey, shortLink, type LineLink } from '../lib/lines';
import { type AnyEntry, type EntryDocument, type EntrySave } from '../lib/entry-env';
import { type EntryEnv } from '../hooks/use-entry-env';
import { payerKey, payerOfKey } from '../lib/payers';
import { DocumentsPicker } from '../../documents/components/DocumentsPicker';
import { FoldHeading } from '../../../components/actions/FoldHeading';
import { documentPath } from '../../../app/pages';
import { itemSelectProps } from '../../../components/items/item-look';
import { createInPanel } from '../../../components/settings/create-settings-item';
import { ContextForm } from './TeamPanel';
import { useCounterpartyCreator } from '../hooks/use-settings-items';
import { unarchived } from '../../../lib/archive';

/**
 * Payer or payee of an entry, chosen in place among the clients and counterparties.
 * @param {{ entry: AnyEntry, env: EntryEnv, label: string, save: EntrySave }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function PayerCell({ entry, env, label, save }: { entry: AnyEntry; env: EntryEnv; label: string; save: EntrySave }) {
  return <EditableSelect value={payerKey(entry)} label={label} nullable data={env.payers} onSave={(key) => save(entry, payerOfKey(key))} />;
}

/**
 * Project of an entry or a line, chosen in place.
 * @param {{ value: string | null, env: EntryEnv, label: string, onSave: (projectId: string | null) => void }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function ProjectCell({ value, env, label, onSave }: { value: string | null; env: EntryEnv; label: string; onSave: (projectId: string | null) => void }) {
  return <EditableSelect value={value} label={label} nullable {...treeSelectProps(env.projects)} onSave={onSave} />;
}

/**
 * Context of an entry (not split) or of a line, chosen in place (none: « Quotidien »); what is typed can be created
 * (its form in the side panel).
 * @param {{ value: string | null, env: EntryEnv, label: string, onSave: (contextId: string | null) => void }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function ContextCell({ value, env, label, onSave }: { value: string | null; env: EntryEnv; label: string; onSave: (contextId: string | null) => void }) {
  return (
    <EditableSelect
      value={value}
      label={label}
      nullable
      placeholder={EVERYDAY_CONTEXT}
      {...itemSelectProps(env.settings?.treasuryContexts ?? [], value)}
      onCreate={(contextLabel) => createInPanel('Nouveau contexte', (done) => <ContextForm label={contextLabel} onDone={done} />)}
      onSave={onSave}
    />
  );
}

/**
 * Counterparty of a line, chosen in place among the counterparties (archived ones only when chosen); what is typed can
 * be created (its form in the side panel).
 * @param {{ value: string | null, env: EntryEnv, label: string, onSave: (counterpartyId: string | null) => void }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function CounterpartyCell({ value, env, label, onSave }: { value: string | null; env: EntryEnv; label: string; onSave: (counterpartyId: string | null) => void }) {
  const create = useCounterpartyCreator();
  return (
    <EditableSelect
      value={value}
      label={label}
      nullable
      data={unarchived(env.settings?.treasuryCounterparties ?? [], value).map((counterparty) => ({ value: counterparty.id, label: counterparty.name }))}
      onCreate={create}
      onSave={onSave}
    />
  );
}

/**
 * Supporting documents of an entry or a line: the shared documents picker, among the documents of the app.
 * @param {{ documents: EntryDocument[], env: EntryEnv, label: string, onSave: (ids: LinkedDocumentIds) => void }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function DocumentsCell({ documents, env, label, onSave }: { documents: EntryDocument[]; env: EntryEnv; label: string; onSave: (ids: LinkedDocumentIds) => void }) {
  return <DocumentsPicker documents={documents} options={env.documents} label={label} action="Choisir les pièces justificatives" onSave={onSave} />;
}

/**
 * Links of an entry (whole entries without lines) or of a line (lines of other entries too, and what the lines of a
 * split entry leave, `remainders`): their badges, unlinked from their cross, and a search linking another one. Linked
 * money in and out offset each other in the charts.
 * @param {{ links: LineLink[], entryId: string, lineId?: string | null, lines: boolean, remainders?: boolean, label: string, onSave: (links: LineLink[]) => void }} props Component props: `lineId`, the line edited (the other lines of its entry offered).
 * @returns {JSX.Element} Cell.
 */
export function LinksCell({
  links,
  entryId,
  lineId = null,
  lines,
  remainders = false,
  label,
  onSave,
}: {
  links: LineLink[];
  entryId: string;
  lineId?: string | null;
  lines: boolean;
  remainders?: boolean;
  label: string;
  onSave: (links: LineLink[]) => void;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <Group gap={4} wrap="nowrap" align="flex-start">
      <StackedValues>
        {links.map((link) => (
          <LinkBadge key={linkKey(link)} link={link} size="sm" variant="outline" withTooltip onUnlink={() => onSave(links.filter((other) => other !== link))}>
            {shortLink(link)}
          </LinkBadge>
        ))}
      </StackedValues>
      <Popover opened={opened} onChange={setOpened} position="bottom-start" withinPortal shadow="md" width={380} trapFocus>
        <Popover.Target>
          <IconAction label="Lier un mouvement" size="sm" aria-label={label} onClick={() => setOpened((value) => !value)}>
            <LinkIcon aria-hidden />
          </IconAction>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap={4}>
            <EntryLinkSelect
              aria-label={label}
              entryId={entryId}
              lineId={lineId}
              links={links}
              lines={lines}
              remainders={remainders}
              onLink={(link) => {
                onSave([...links, link]);
                setOpened(false);
              }}
              comboboxProps={{ withinPortal: false }}
            />
            <Text size="xs" c="dimmed">
              Liées sur une même période, une entrée et une sortie se compensent dans les graphiques.
            </Text>
          </Stack>
        </Popover.Dropdown>
      </Popover>
    </Group>
  );
}

/**
 * Invoices an actual entry settles (credit notes it refunds), each opening its document.
 * @param {{ entry: TreasuryEntry }} props Component props.
 * @returns {JSX.Element | null} Badges.
 */
export function SettledCell({ entry }: { entry: AnyEntry }) {
  return (
    <StackedValues>
      {entry.allocations.map((allocation) =>
        allocation.documentId ? (
          <Badge key={allocation.id} size="sm" variant="light" leftSection={<ReceiptIcon aria-hidden />} component={Link} to={documentPath(allocation.documentId)} style={{ cursor: 'pointer' }}>
            {allocation.documentLabel} · {fmt.money(allocation.amount)}
          </Badge>
        ) : (
          <Badge key={allocation.id} size="sm" variant="light" color="cyan" leftSection={<ReceiptIcon aria-hidden />}>
            {allocation.documentLabel} · {fmt.money(allocation.amount)}
          </Badge>
        ),
      )}
    </StackedValues>
  );
}

/**
 * The forecast an actual entry (or a line of one) realizes an occurrence of, read only: « Réalise la prévision « Loyer »
 * du 5 nov. 2026 », a discreet button opening the forecast (`openTreasuryEntry`); nothing when it realizes none.
 * @param {{ entry: Pick<AnyEntry, 'realizedForecast' | 'realizedDate' | 'realizedPartLabel'> }} props Component props: the entry, or the line.
 * @returns {JSX.Element | null} Button.
 */
export function RealizedForecastLink({ entry }: { entry: Pick<AnyEntry, 'realizedForecast' | 'realizedDate' | 'realizedPartLabel'> }) {
  const text = realizedForecastText(entry);
  if (!text || !entry.realizedForecast) return null;
  const forecastId = entry.realizedForecast.id;
  return (
    <ActionButton priority="tertiary" icon={<ArrowSquareOutIcon aria-hidden />} hint="Ouvrir la prévision" onClick={() => openTreasuryEntry(forecastId)}>
      {text}
    </ActionButton>
  );
}

/**
 * Repetition of a forecast: its rule in words, changed in its modal (« Modifier »: `RuleEditor`, without weekdays), its
 * exceptions summed up under it with its occurrences realized (`realizedLines`, read only), « Modifier les exceptions »
 * opening the same modal as its form (`openForecastExceptions`).
 * @param {{ entry: AnyEntry, save: EntrySave }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function RecurrenceCell({ entry, save }: { entry: AnyEntry; save: EntrySave }) {
  const rule = storedRepetition(entry.recurrence, entry.exceptions);
  const realized = realizedLines(entry, rule, entry.date, openTreasuryEntry);
  return (
    <RepetitionField<Recurrence | null>
      label=""
      value={rule}
      onChange={(recurrence) => save(entry, { recurrence })}
      describe={(value) => (value ? [fmt.capitalize(describeRecurrence(value, entry.date, false))] : [])}
      editor={(draft, setDraft) => <RuleEditor rule={draft} onChange={setDraft} start={entry.date} weekly={false} />}
      exceptions={(value) => [...ruleExceptionLines(value), ...realized]}
      onEditExceptions={() => rule && openForecastExceptions({ rule, start: entry.date, amount: Math.abs(entry.amount), direction: directionOf(entry.amount), debitShift: entry.cardId ? debitShift(entry) : null, realized, onApply: (recurrence) => save(entry, { recurrence }) })}
    />
  );
}

/**
 * Discreet « détails » button unfolding the splits of an entry under it.
 * @param {{ opened: boolean, count: number, label: string, onToggle: () => void }} props Component props.
 * @returns {JSX.Element} Button.
 */
export function DetailsToggle({ opened, count, label, onToggle }: { opened: boolean; count: number; label: string; onToggle: () => void }) {
  return (
    <FoldHeading inline expanded={opened} onToggle={onToggle} count={count} about={`la répartition de « ${label} »`}>
      détails
    </FoldHeading>
  );
}
