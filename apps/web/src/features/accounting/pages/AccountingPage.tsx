import { SETTINGS_TAB_PARAM, useSettingsTab } from '../../../components/tabs/use-settings-tab';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { PAGES, documentPath } from '../../../app/pages';
import { SETTINGS_PARAM } from '../../../components/page/page-settings';
import { CountBadge } from '../../../components/feedback/CountBadge';
import { useSetParams } from '../../../hooks/use-search-params';
import { countOf, plural } from '../../../lib/text';
import { PageHeader } from '../../../components/page/PageHeader';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { TableSkeleton } from '../../../components/feedback/Skeletons';

import { Badge, Group, Stack, Text } from '@mantine/core';
import { ArrowsClockwiseIcon, BellRingingIcon, BuildingsIcon, ChartBarIcon, ColumnsIcon, FileTextIcon, FileZipIcon, PackageIcon, PaperPlaneTiltIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableText } from '../../../components/data-table/cells/EditableCells';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { ChipChoiceCell } from '../../../components/data-table/cells/ChipChoiceCell';
import { useSearchParams } from 'react-router';
import { parisToday, yearOfDay } from '../../../lib/dates';
import { ON_ERROR } from '../../../components/feedback/notify';
import { CatalogPanel } from '../components/CatalogPanel';
import { AccountingDashboard } from '../components/AccountingDashboard';
import { OverdueInvoicesPanel } from '../components/OverdueInvoicesPanel';
import { useOverdueInvoices } from '../api/tracking';
import { useAccountingDocuments, useImportedDocuments, useRecurringInvoices, useRecurringMutations, type RecurringChanges, type RecurringInvoice } from '../api/documents';
import { DocumentsTable } from '../components/DocumentsTable';
import { DOCUMENT_TABS, documentsTableKey, EMPTY_DOCUMENTS } from '../lib/labels';
import { RECURRING_COLUMNS, RECURRING_STATES, repetitionText } from '../components/accounting-columns';
import { AccountingColumnDefaults } from '../components/AccountingColumnDefaults';
import { newDocumentMenu } from '../components/new-document';
import { DocumentsZipForm } from '../components/DocumentsZipForm';
import { CompanySettings } from '../components/CompanySettings';
import { openRecurringForm } from '../components/recurring-form';
import { useDeleteRecurringInvoices } from '../hooks/use-delete-recurring-invoices';
import { useIssueRecurringEntry } from '../hooks/use-issue-recurring-entry';
import { DocumentStatusSettings } from '../components/DocumentStatusSettings';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { PageSettings } from '../../../components/page/PageSettings';
import { SettingsTabPanel, SettingsTabs } from '../../../components/tabs/SettingsTabs';
import { useEffect } from 'react';
import { archiveItemsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DraftBadge } from '../../../components/feedback/DraftBadge';
import { draftRowsAction } from '../../../components/actions/draft-entries';
import { useSetDraft } from '../../../hooks/use-set-draft';
import { unarchived } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { accountingQueryKey } from '../api';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import * as fmt from '../../../lib/format';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';
import { RECURRING_INVOICES_START_FOOTER } from '../lib/start-footers';

/** Tabs of the settings sidebar. */
const SETTINGS_TABS = ['zip', 'statuses', 'company', 'columns'] as const;

/** Tabs of the page: its dashboard, the documents by type, then the others. */
const PAGE_TABS = ['dashboard', ...DOCUMENT_TABS.map((item) => item.value), 'toSend', 'overdue', 'recurring', 'catalog'] as const;

/** Former tabs of the page: the tracking statuses, in the settings sidebar. */
const ACCOUNTING_MOVED_TABS = { tracking: { changes: { [SETTINGS_PARAM]: '1' } } };

/**
 * Recurring invoices: schedule, next issue (« À émettre » once due, issued by « Émettre »), model; edit, archive (nothing
 * to issue any more, read only) or delete.
 * @returns {JSX.Element} List.
 */
function RecurringList() {
  const { data: recurring, isPending } = useRecurringInvoices();
  const { update } = useRecurringMutations();
  const deleteRecurring = useDeleteRecurringInvoices();
  const issueEntry = useIssueRecurringEntry();
  const setArchived = useSetArchived('RECURRING_INVOICE', [accountingQueryKey]);
  const setDraft = useSetDraft('RECURRING_INVOICE');

  /**
   * Saves the fields of a recurring invoice changed in their cells, those alone.
   * @param {RecurringInvoice} item Recurring invoice.
   * @param {RecurringChanges} change Change.
   * @returns {void}
   */
  const saveRecurring = (item: RecurringInvoice, change: RecurringChanges) => update.mutate({ id: item.id, input: change }, ON_ERROR);
  const view = useDataView({
    tableKey: 'recurring-invoices',
    getKey: (item) => item.id,
    columns: RECURRING_COLUMNS,
    rows: recurring ?? [],
    title: 'Factures récurrentes',
    startFooter: RECURRING_INVOICES_START_FOOTER,
    archived: (item) => item.archived,
  });
  // An archived one is read only: left out of the changes of several rows.
  const cellLabelOf = bulkCellLabels(view, (item: RecurringInvoice) => item.label);
  const bulk = bulkSaver(view, (item: RecurringInvoice, change: RecurringChanges) => !item.archived && saveRecurring(item, change));
  if (isPending) return <TableSkeleton rows={3} />;

  return (
    <DataTable
      framed
      view={view}
      selectionLabel={(count) => selectedLabel(count, ['facture récurrente', 'factures récurrentes'])}
      isArchived={(item) => item.archived}
      selectionActions={(rows, clear) => [
        draftRowsAction(rows, setDraft, { label: (count) => countOf(count, 'facture récurrente', 'factures récurrentes'), feminine: true, clear }),
        archiveItemsAction(rows, setArchived, { noun: 'facture récurrente', many: 'factures récurrentes', feminine: true, clear }),
        deleteRecurring(rows, clear),
      ]}
      verticalSpacing="xs"
      empty={<EmptyState compact message="Aucune facture récurrente. Ouvrez une facture et choisissez « Rendre récurrente »." />}
      getKey={(item) => item.id}
      cells={(item) => {
        return {
          label: (
            <>
              <Group gap={6} wrap="nowrap">
                <EditableText value={item.label} label={cellLabelOf('label', item, 'Libellé')} strong readOnly={item.archived} onSave={(label) => label && bulk('label')(item, { label })} />
                {item.archived && <ArchivedBadge feminine size="xs" />}
                {item.draft && <DraftBadge size="xs" />}
                {!item.active && (
                  <Badge size="xs" color="gray" variant="light">
                    En pause
                  </Badge>
                )}
                {item.toIssue && (
                  <Badge size="xs" color="blue" variant="light">
                    À émettre
                  </Badge>
                )}
              </Group>
              <Text size="xs" c="dimmed">
                {countOf(item.issuedCount, 'facture')} {plural(item.issuedCount, 'émise')}
              </Text>
            </>
          ),
          client: item.template.clientName,
          repetition: <Text size="sm">{repetitionText(item) || '—'}</Text>,
          next: item.nextDate ? fmt.day(item.nextDate) : 'Terminée',
          state: (
            <ChipChoiceCell
              value={item.active ? 'active' : 'paused'}
              items={RECURRING_STATES}
              label={cellLabelOf('state', item, 'État')}
              readOnly={item.archived}
              onChoose={(state) => state && bulk('state')(item, { active: state === 'active' })}
            />
          ),
          issued: item.issuedCount,
          amount: fmt.money(item.template.totalGross, item.template.currency),
        };
      }}
      actions={(item) => {
        const edit = !item.archived && { label: 'Modifier la planification', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openRecurringForm({ recurring: item }) };
        // « Émettre » is the main action while there is something to issue.
        const issue = issueEntry(item);
        return (
          <RowActions
            name={item.label}
            primary={issue ?? edit}
            items={[
              issue && edit,
              { label: 'Ouvrir le modèle', icon: <FileTextIcon aria-hidden />, to: documentPath(item.templateId) },
              archiveEntry({ archived: item.archived, draft: item.draft, type: 'Facture récurrente', label: item.label, feminine: true }, setArchived, item.id),
              rowMenuEntry(deleteRecurring([item])),
            ]}
          />
        );
      }}
    />
  );
}

/**
 * Accounting: its dashboard (key figures, dashboards of the accounting), quotes, invoices, deposit invoices and credit notes (imported ones listed with their type), the
 * documents to send (or deposit),
 * invoices to follow up, recurring invoices, catalogue; the tracking statuses of the documents in the settings sidebar.
 * @returns {JSX.Element} Page.
 */
export function AccountingPage() {
  const [params] = useSearchParams();
  const setParams = useSetParams();
  // Imported documents are now listed with their type (the former tab shows the quotes).
  // The old tab of the tracking statuses: its settings, in the sidebar.
  const [tab, setTab] = usePageTab(PAGE_TABS, 'dashboard', ACCOUNTING_MOVED_TABS);
  const { data: documents, isPending } = useAccountingDocuments();
  const imported = useImportedDocuments();
  const overdue = useOverdueInvoices(parisToday());
  const [settingsTab, setSettingsTab] = useSettingsTab(SETTINGS_TABS);
  // The former parameter of the tab of the settings (links, bookmarks): the one of every page.
  useEffect(() => {
    const asked = params.get('settingsTab');
    if (asked) setParams({ settingsTab: null, [SETTINGS_TAB_PARAM]: asked });
  }, [params, setParams]);
  // Documents to send (or to deposit…): final ones, and imported ones, whose status is of the "to send" category,
  // of every type and year.
  // Years of the documents, offered by the download of a period.
  const yearOf = (date: string) => String(yearOfDay(date));
  const years = [...new Set([...(documents ?? []).map((document) => yearOf(document.issueDate)), ...(imported.data ?? []).map((document) => yearOf(document.issueDate)), yearOf(parisToday())])]
    .sort()
    .reverse();
  // Archived ones are not to do any more.
  const toSend = unarchived(documents ?? []).filter((document) => document.status === 'FINAL' && document.trackingStatus?.category === 'TO_SEND');
  const importedToSend = unarchived(imported.data ?? []).filter((document) => document.trackingStatus?.category === 'TO_SEND');
  const toSendCount = toSend.length + importedToSend.length;

  // A new document: in the bar of the tables of documents, where they are listed.
  const newDocument = (
    <ActionButton icon={<PlusIcon aria-hidden />} menu={newDocumentMenu()}>
      Nouveau document
    </ActionButton>
  );

  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.accounting.label} />
      <PageTabs value={tab} onChange={(value) => setTab(value)} keepMounted={false}>
        <PageTabs.List>
          <PageTabs.Tab value="dashboard" leftSection={<ChartBarIcon aria-hidden />}>
            Tableau de bord
          </PageTabs.Tab>
          {DOCUMENT_TABS.map((item) => (
            <PageTabs.Tab key={item.value} value={item.value}>
              {item.label}
            </PageTabs.Tab>
          ))}
          <PageTabs.Tab value="toSend" leftSection={<PaperPlaneTiltIcon aria-hidden />} rightSection={toSendCount ? <CountBadge count={toSendCount} color="blue" /> : undefined}>
            À envoyer
          </PageTabs.Tab>
          <PageTabs.Tab value="overdue" leftSection={<BellRingingIcon aria-hidden />} rightSection={overdue.data?.length ? <CountBadge count={overdue.data.length} color={LATE_COLOR} /> : undefined}>
            À relancer
          </PageTabs.Tab>
          <PageTabs.Tab value="recurring" leftSection={<ArrowsClockwiseIcon aria-hidden />}>
            Récurrentes
          </PageTabs.Tab>
          <PageTabs.Tab value="catalog" leftSection={<PackageIcon aria-hidden />}>
            Catalogue
          </PageTabs.Tab>
        </PageTabs.List>
        <PageTabs.Panel value="dashboard">
          <AccountingDashboard />
        </PageTabs.Panel>
        {DOCUMENT_TABS.map((item) => (
          <PageTabs.Panel key={item.value} value={item.value}>
            {isPending || imported.isPending ? (
              <TableSkeleton rows={5} />
            ) : (
              <DocumentsTable
                tableKey={documentsTableKey(item.value)}
                title={item.label}
                documents={(documents ?? []).filter((document) => document.type === item.value)}
                imported={(imported.data ?? []).filter((document) => document.type === item.value)}
                empty={EMPTY_DOCUMENTS[item.value]}
                actions={newDocument}
              />
            )}
          </PageTabs.Panel>
        ))}
        <PageTabs.Panel value="toSend">
          {isPending || imported.isPending ? (
            <TableSkeleton rows={5} />
          ) : (
            <DocumentsTable
              tableKey="documents-to-send"
              title="Documents à envoyer"
              first={[{ label: 'À envoyer' }]}
              documents={toSend}
              imported={importedToSend}
              showType
              empty="Aucun document à envoyer ni à déposer."
              actions={newDocument}
            />
          )}
        </PageTabs.Panel>
        <PageTabs.Panel value="overdue">
          <OverdueInvoicesPanel />
        </PageTabs.Panel>
        <PageTabs.Panel value="recurring">
          <RecurringList />
        </PageTabs.Panel>
        <PageTabs.Panel value="catalog">
          <CatalogPanel />
        </PageTabs.Panel>
      </PageTabs>
      {/* In the settings sidebar: the download of a period as a ZIP, the tracking statuses of the documents, the company, then the columns of new views of its tables. */}
      <PageSettings title="Paramètres de la facturation">
        <SettingsTabs
          value={settingsTab}
          onChange={setSettingsTab}
          tabs={[
            { value: 'zip', label: 'Export ZIP', icon: <FileZipIcon aria-hidden /> },
            { value: 'statuses', label: 'Suivi' },
            { value: 'company', label: 'Ma société', icon: <BuildingsIcon aria-hidden /> },
            { value: 'columns', label: 'Colonnes', icon: <ColumnsIcon aria-hidden /> },
          ]}
        >
          <SettingsTabPanel value="statuses">
            <DocumentStatusSettings />
          </SettingsTabPanel>
          <SettingsTabPanel value="company">
            <CompanySettings />
          </SettingsTabPanel>
          <SettingsTabPanel value="columns">
            <AccountingColumnDefaults />
          </SettingsTabPanel>
          <SettingsTabPanel value="zip">
            <SettingsSection title="Télécharger les documents d’une période">
              <DocumentsZipForm years={years} />
            </SettingsSection>
          </SettingsTabPanel>
        </SettingsTabs>
      </PageSettings>
    </Stack>
  );
}
