import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { patchQuery, touchedKeys, useInvalidatingMutation, writeInLists } from '../../../api/mutation';
import { documentTouchedKeys, importedTouchedKeys } from '../lib/document-patch';
import { replacedById } from '../../../lib/sets';
import type { AccountingDocumentInput } from '@ordo/shared';
import { graphql } from '../../../graphql';
import type {
  AccountingDocumentFieldsFragment,
  AccountingDocumentListFieldsFragment,
  AccountingDocumentType,
  ImportedDocumentInput,
  ImportedDocumentFieldsFragment,
  ProjectResourcesQuery,
  RecurringInvoicesQuery,
} from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';
import { useAccountingMutation } from './index';
import { accountingDocumentKey, accountingQueryKey, treasuryKey } from '../../../api/query-keys';

export type AccountingDocument = AccountingDocumentFieldsFragment;
export type AccountingDocumentSummary = AccountingDocumentListFieldsFragment;
export type RecurringInvoice = RecurringInvoicesQuery['recurringInvoices'][number];
export type ProjectResource = ProjectResourcesQuery['projectResources'][number];

graphql(`
  fragment AccountingDocumentListFields on AccountingDocument {
    id
    archived
    type
    status
    number
    issueDate
    dueDate
    clientId
    clientName
    projectId
    collectionAccountId
    label
    totalNet
    totalGross
    currency
    invoicedNet
    sourceNumber
    recurringId
    trackingStatus {
      id
      archived
      label
      color
      category
    }
    paymentMethods
    balance
    paid
    overdue
    sentAt
    sentVia
    acceptedAt
    depositType
    depositValue
    attachments {
      id
      filename
      url
    }
  }
`);

graphql(`
  fragment AccountingDocumentFields on AccountingDocument {
    ...AccountingDocumentListFields
    serviceStart
    serviceEnd
    serviceId
    contactId
    sourceId
    importedSourceId
    importedSourceNumber
    derived {
      id
      type
      status
      number
      totalGross
    }
    seller
    buyer
    introduction
    referenceLabel
    referenceValue
    conclusion
    paymentTerms
    paymentMethods
    lateInterest
    depositType
    depositValue
    billingSchedule
    otherMentions
    timeEntries {
      id
      projectId
      description
      startedAt
      duration
    }
    showBankDetails
    vatApplicable
    vatExemptionText
    globalDiscountType
    globalDiscountValue
    totalVat
    frozenTotals {
      lines {
        gross
        discount
        net
      }
      itemsNet
      globalDiscount
      deductions
      totalNet
      vat {
        rate
        base
        vat
      }
      totalVat
      disbursements
      totalGross
    }
    finalizedAt
    updatedAt
    sentAt
    sentVia
    acceptedAt
    signedFileUrl
    signedFilename
    paid
    credited
    reminders {
      id
      date
      note
    }
    payments {
      id
      amount
      entry {
        id
        date
        accountLabel
        methodLabel
      }
    }
    lines {
      id
      kind
      label
      description
      quantity
      unit
      unitPrice
      vatRate
      discountType
      discountValue
      deductedDocumentId
    }
    attachments {
      id
      filename
      size
      url
    }
  }
`);

const DocumentsDocument = graphql(`
  query AccountingDocuments($clientId: ID, $projectId: ID) {
    accountingDocuments(clientId: $clientId, projectId: $projectId) {
      ...AccountingDocumentListFields
    }
  }
`);

const DocumentDocument = graphql(`
  query AccountingDocument($id: ID!) {
    accountingDocument(id: $id) {
      ...AccountingDocumentFields
    }
  }
`);

const DefaultsDocument = graphql(`
  query NewDocumentDefaults($type: AccountingDocumentType!, $clientId: ID!, $issueDate: Date!) {
    newDocumentDefaults(type: $type, clientId: $clientId, issueDate: $issueDate)
  }
`);

graphql(`
  fragment RecurringInvoiceFields on RecurringInvoice {
    id
    archived
    draft
    label
    templateId
    recurrence
    exceptions
    startDate
    nextDate
    toIssue
    active
    issuedCount
    template {
      clientName
      totalGross
      currency
    }
  }
`);

/** Key of the lists of documents. */
const documentsKey = [...accountingQueryKey, 'documents'];

/** Key of the imported documents (their lists, one of them). */
const importedKey = [...accountingQueryKey, 'imported'];

/** Key of the recurring invoices. */
const recurringKey = [...accountingQueryKey, 'recurring'];

const RecurringInvoicesDocument = graphql(`
  query RecurringInvoices {
    recurringInvoices {
      ...RecurringInvoiceFields
    }
  }
`);

const ProjectResourcesDocument = graphql(`
  query ProjectResources($projectId: ID!) {
    projectResources(projectId: $projectId) {
      id
      kind
      label
      note
      url
      size
      createdAt
    }
  }
`);

const DeductibleDepositsDocument = graphql(`
  query DeductibleDeposits($clientId: ID!, $documentId: ID) {
    deductibleDeposits(clientId: $clientId, documentId: $documentId) {
      id
      number
      issueDate
      totalGross
      remaining {
        rate
        amount
      }
    }
  }
`);

const LatestDocumentDateDocument = graphql(`
  query LatestDocumentDate($type: AccountingDocumentType!, $documentId: ID) {
    latestDocumentDate(type: $type, documentId: $documentId)
  }
`);

const CreateDocument = graphql(`
  mutation CreateAccountingDocument($type: AccountingDocumentType!, $input: AccountingDocumentInput!) {
    createAccountingDocument(type: $type, input: $input) {
      id
    }
  }
`);
const UpdateDocument = graphql(`
  mutation UpdateAccountingDocument($id: ID!, $input: AccountingDocumentPatch!) {
    updateAccountingDocument(id: $id, input: $input) {
      ...AccountingDocumentFields
    }
  }
`);
const DeleteDocument = graphql(`
  mutation DeleteAccountingDocument($id: ID!) {
    deleteAccountingDocument(id: $id)
  }
`);
const FinalizeDocument = graphql(`
  mutation FinalizeAccountingDocument($id: ID!) {
    finalizeAccountingDocument(id: $id) {
      id
      number
    }
  }
`);
const CreateFromDocument = graphql(`
  mutation CreateDocumentFrom($sourceId: ID!, $type: AccountingDocumentType!, $depositPercent: Float, $issueDate: Date!) {
    createDocumentFrom(sourceId: $sourceId, type: $type, depositPercent: $depositPercent, issueDate: $issueDate) {
      id
    }
  }
`);
const CreateDepositInvoice = graphql(`
  mutation CreateDepositInvoice($quoteId: ID, $importedQuoteId: ID, $percent: Float!, $issueDate: Date!) {
    createDepositInvoice(quoteId: $quoteId, importedQuoteId: $importedQuoteId, percent: $percent, issueDate: $issueDate) {
      id
    }
  }
`);
const DuplicateDocument = graphql(`
  mutation DuplicateAccountingDocument($id: ID!, $issueDate: Date!) {
    duplicateAccountingDocument(id: $id, issueDate: $issueDate) {
      id
    }
  }
`);
const AddAttachments = graphql(`
  mutation AddAccountingAttachments($id: ID!, $files: [File!]!) {
    addAccountingAttachments(id: $id, files: $files) {
      id
    }
  }
`);
const SetDocumentProject = graphql(`
  mutation SetAccountingDocumentProject($id: ID!, $projectId: ID) {
    setAccountingDocumentProject(id: $id, projectId: $projectId)
  }
`);
const SetDocumentCollectionAccount = graphql(`
  mutation SetAccountingDocumentCollectionAccount($id: ID!, $accountId: ID) {
    setAccountingDocumentCollectionAccount(id: $id, accountId: $accountId)
  }
`);
const SetImportedCollectionAccount = graphql(`
  mutation SetImportedDocumentCollectionAccount($id: ID!, $accountId: ID) {
    setImportedDocumentCollectionAccount(id: $id, accountId: $accountId)
  }
`);
const SetImportedProject = graphql(`
  mutation SetImportedDocumentProject($id: ID!, $projectId: ID) {
    setImportedDocumentProject(id: $id, projectId: $projectId)
  }
`);
const RemoveAttachment = graphql(`
  mutation RemoveAccountingAttachment($attachmentId: ID!) {
    removeAccountingAttachment(attachmentId: $attachmentId)
  }
`);
const CreateRecurring = graphql(`
  mutation CreateRecurringInvoice($documentId: ID!, $input: RecurringInvoiceInput!, $draft: Boolean) {
    createRecurringInvoice(documentId: $documentId, input: $input, draft: $draft) {
      id
    }
  }
`);
const UpdateRecurring = graphql(`
  mutation UpdateRecurringInvoice($id: ID!, $input: RecurringInvoiceChanges!) {
    updateRecurringInvoice(id: $id, input: $input) {
      ...RecurringInvoiceFields
    }
  }
`);
const IssueRecurring = graphql(`
  mutation IssueRecurringInvoice($id: ID!, $issueDate: Date!) {
    issueRecurringInvoice(id: $id, issueDate: $issueDate) {
      id
      issueDate
    }
  }
`);
const DeleteRecurring = graphql(`
  mutation DeleteRecurringInvoice($id: ID!) {
    deleteRecurringInvoice(id: $id)
  }
`);
const AddProjectLink = graphql(`
  mutation AddProjectLink($projectId: ID!, $label: String!, $url: String!, $note: String) {
    addProjectLink(projectId: $projectId, label: $label, url: $url, note: $note) {
      id
    }
  }
`);
const AddProjectFiles = graphql(`
  mutation AddProjectFiles($projectId: ID!, $files: [File!]!) {
    addProjectFiles(projectId: $projectId, files: $files) {
      id
    }
  }
`);
const UpdateProjectResource = graphql(`
  mutation UpdateProjectResource($id: ID!, $label: String, $url: String, $note: String) {
    updateProjectResource(id: $id, label: $label, url: $url, note: $note) {
      id
    }
  }
`);
const DeleteProjectResource = graphql(`
  mutation DeleteProjectResource($id: ID!) {
    deleteProjectResource(id: $id)
  }
`);
const MoveProjectResource = graphql(`
  mutation MoveProjectResource($id: ID!, $index: Int!) {
    moveProjectResource(id: $id, index: $index)
  }
`);

/**
 * Date of the latest document of a type (final or imported, the document edited aside): none can be dated before.
 * @param {AccountingDocumentType} type Type.
 * @param {string | null} documentId Document edited.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state (YYYY-MM-DD or null).
 */
export function useLatestDocumentDate(type: AccountingDocumentType, documentId: string | null, enabled = true) {
  return useQuery({
    queryKey: [...accountingQueryKey, 'latest-date', type, documentId],
    queryFn: async () => (await execute(LatestDocumentDateDocument, { type, documentId })).latestDocumentDate ?? null,
    enabled,
  });
}

/**
 * Final deposit invoices of a client left to deduct (the deductions of the document edited aside).
 * @param {string | null} clientId Client.
 * @param {string | null} documentId Document edited.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useDeductibleDeposits(clientId: string | null, documentId: string | null, enabled = true) {
  return useQuery({
    queryKey: [...accountingQueryKey, 'deductible-deposits', clientId, documentId],
    queryFn: async () => (await execute(DeductibleDepositsDocument, { clientId: clientId!, documentId })).deductibleDeposits,
    enabled: enabled && Boolean(clientId),
  });
}

/**
 * Documents (recurring models excluded), latest first, optionally of a client or a project.
 * @param {{ clientId?: string, projectId?: string }} [filter] Filter. Optional.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useAccountingDocuments(filter: { clientId?: string; projectId?: string } = {}, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...documentsKey, filter],
    queryFn: async () => (await execute(DocumentsDocument, filter)).accountingDocuments,
  });
}

/**
 * One document with its lines.
 * @param {string} id Document.
 * @returns {UseQueryResult} Query state.
 */
export function useAccountingDocument(id: string) {
  return useQuery({ queryKey: [...accountingDocumentKey, id], queryFn: async () => (await execute(DocumentDocument, { id })).accountingDocument });
}

/**
 * Fields of a new document of a client.
 * @param {{ type: AccountingDocumentType, clientId: string, issueDate: string }} variables Type, client and date.
 * @returns {Promise<AccountingDocumentInput>} Fields.
 */
export async function fetchNewDocumentDefaults(variables: { type: AccountingDocumentType; clientId: string; issueDate: string }): Promise<AccountingDocumentInput> {
  return (await execute(DefaultsDocument, variables)).newDocumentDefaults as AccountingDocumentInput;
}

/**
 * Recurring invoices.
 * @returns {UseQueryResult} Query state.
 */
export function useRecurringInvoices() {
  return useQuery({ queryKey: recurringKey, queryFn: async () => (await execute(RecurringInvoicesDocument)).recurringInvoices });
}

/**
 * Files and links of a project.
 * @param {string} projectId Project.
 * @returns {UseQueryResult} Query state.
 */
export function useProjectResources(projectId: string) {
  return useQuery({
    queryKey: [...accountingQueryKey, 'resources', projectId],
    queryFn: async () => (await execute(ProjectResourcesDocument, { projectId })).projectResources,
  });
}

/**
 * Document actions.
 * @returns {object} Mutations.
 */
export function useDocumentMutations() {
  const queryClient = useQueryClient();
  return {
    create: useAccountingMutation(async (variables: { type: AccountingDocumentType; input: AccountingDocumentInput }) => (await execute(CreateDocument, variables as never)).createAccountingDocument),
    // Some fields: the document written from the answer (its page, the lists); those that change what is due, its
    // client, its project or its date reload the accounting (and the treasury); the time billed, the times too.
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<AccountingDocumentInput> }) => (await execute(UpdateDocument, variables as never)).updateAccountingDocument, {
      invalidate: ({ input }) => documentTouchedKeys(input),
      holds: [accountingDocumentKey, documentsKey],
      written: (queryClient, document) => {
        patchQuery<AccountingDocument>(queryClient, [...accountingDocumentKey, document.id], () => document);
        writeInLists(queryClient, documentsKey, document);
      },
    }),
    remove: useMutation<boolean, Error, string>({
      mutationFn: async (id) => (await execute(DeleteDocument, { id })).deleteAccountingDocument,
      // The deleted document is not fetched again: its page would show « introuvable » before leaving.
      // eslint-disable-next-line no-restricted-syntax -- a refresh leaving the deleted document out.
      onSettled: (_result, _error, id) => queryClient.invalidateQueries({ queryKey: accountingQueryKey, predicate: (query) => !(query.queryKey[1] === 'document' && query.queryKey[2] === id) }),
    }),
    finalize: useAccountingMutation(async (id: string) => (await execute(FinalizeDocument, { id })).finalizeAccountingDocument),
    createFrom: useAccountingMutation(
      async (variables: { sourceId: string; type: AccountingDocumentType; depositPercent?: number | null; issueDate: string }) => (await execute(CreateFromDocument, variables)).createDocumentFrom,
    ),
    createDeposit: useAccountingMutation(
      async (variables: { quoteId?: string | null; importedQuoteId?: string | null; percent: number; issueDate: string }) => (await execute(CreateDepositInvoice, variables)).createDepositInvoice,
    ),
    duplicate: useAccountingMutation(async (variables: { id: string; issueDate: string }) => (await execute(DuplicateDocument, variables)).duplicateAccountingDocument),
    addAttachments: useAccountingMutation(async (variables: { id: string; files: File[] }) => (await execute(AddAttachments, variables)).addAccountingAttachments),
    removeAttachment: useAccountingMutation(async (attachmentId: string) => (await execute(RemoveAttachment, { attachmentId })).removeAccountingAttachment),
    setProject: useAccountingMutation(async (variables: { id: string; projectId: string | null }) => (await execute(SetDocumentProject, variables)).setAccountingDocumentProject),
    // Its account of collection (« Compte d'encaissement »), final documents included; null: none.
    setCollectionAccount: useAccountingMutation(
      async (variables: { id: string; accountId: string | null }) => (await execute(SetDocumentCollectionAccount, variables)).setAccountingDocumentCollectionAccount,
    ),
  };
}

export interface RecurringSettings {
  label: string;
  /** Its repetition, its rhythm alone. */
  recurrence: unknown;
  /** Exceptions of its repetition, kept apart; omitted: those it has. */
  exceptions?: unknown;
  startDate: string;
  active: boolean;
}

/** Fields of a recurring invoice changed, saved alone (its repetition with its exceptions). */
export type RecurringChanges = Partial<RecurringSettings>;

/**
 * Recurring invoices edition: creation, change of the fields sent only, issue of its next invoices due (drafts), deletion.
 * @returns {object} Mutations.
 */
export function useRecurringMutations() {
  return {
    // Created as a draft with `draft`.
    create: useAccountingMutation(async (variables: { documentId: string; input: RecurringSettings; draft?: boolean }) => (await execute(CreateRecurring, variables)).createRecurringInvoice),
    // Written from the answer: its label touches the treasury forecast only (its forecast lines are named after it); its
    // schedule and state, the invoices it issues.
    update: useInvalidatingMutation(async (variables: { id: string; input: RecurringChanges }) => (await execute(UpdateRecurring, variables)).updateRecurringInvoice, {
      invalidate: ({ input }) => touchedKeys(input, { label: [treasuryKey] }, [accountingQueryKey]),
      holds: [recurringKey],
      written: (queryClient, saved) => patchQuery<RecurringInvoice[]>(queryClient, recurringKey, (list) => replacedById(list, saved)),
    }),
    issue: useAccountingMutation(async (variables: { id: string; issueDate: string }) => (await execute(IssueRecurring, variables)).issueRecurringInvoice),
    remove: useAccountingMutation(async (id: string) => (await execute(DeleteRecurring, { id })).deleteRecurringInvoice),
  };
}

/**
 * Project files and links.
 * @returns {object} Mutations.
 */
export function useProjectResourceMutations() {
  return {
    addLink: useAccountingMutation(async (variables: { projectId: string; label: string; url: string; note?: string | null }) => (await execute(AddProjectLink, variables)).addProjectLink),
    addFiles: useAccountingMutation(async (variables: { projectId: string; files: File[] }) => (await execute(AddProjectFiles, variables)).addProjectFiles),
    update: useAccountingMutation(
      async (variables: { id: string; label?: string; url?: string | null; note?: string | null }) => (await execute(UpdateProjectResource, variables)).updateProjectResource,
    ),
    remove: useAccountingMutation(async (id: string) => (await execute(DeleteProjectResource, { id })).deleteProjectResource),
    move: useAccountingMutation(async (variables: { id: string; index: number }) => (await execute(MoveProjectResource, variables)).moveProjectResource),
  };
}

graphql(`
  fragment ImportedDocumentFields on ImportedDocument {
    id
    archived
    type
    number
    issueDate
    dueDate
    clientId
    clientName
    projectId
    collectionAccountId
    label
    totalNet
    totalVat
    totalGross
    currency
    note
    fileUrl
    filename
    settled
    paid
    balance
    overdue
    trackingStatus {
      id
      archived
      label
      color
      category
    }
    fileMimeType
    sentAt
    sentVia
  }
`);

const ImportedDocumentsDocument = graphql(`
  query ImportedDocuments($clientId: ID, $projectId: ID) {
    importedDocuments(clientId: $clientId, projectId: $projectId) {
      ...ImportedDocumentFields
    }
  }
`);

const ImportedDocumentDocument = graphql(`
  query ImportedDocument($id: ID!) {
    importedDocument(id: $id) {
      ...ImportedDocumentFields
    }
  }
`);
const MarkImportedSent = graphql(`
  mutation MarkImportedDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID!) {
    markImportedDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)
  }
`);
const SetImportedTrackingStatus = graphql(`
  mutation SetImportedDocumentTrackingStatus($id: ID!, $statusId: ID) {
    setImportedDocumentTrackingStatus(id: $id, statusId: $statusId)
  }
`);
const ImportDocument = graphql(`
  mutation ImportDocument($input: ImportedDocumentInput!, $file: File) {
    importDocument(input: $input, file: $file) {
      id
    }
  }
`);
const UpdateImportedDocument = graphql(`
  mutation UpdateImportedDocument($id: ID!, $input: ImportedDocumentPatch!, $file: File) {
    updateImportedDocument(id: $id, input: $input, file: $file) {
      ...ImportedDocumentFields
    }
  }
`);
const DeleteImportedDocument = graphql(`
  mutation DeleteImportedDocument($id: ID!) {
    deleteImportedDocument(id: $id)
  }
`);

export type ImportedDocument = ImportedDocumentFieldsFragment;
export type { ImportedDocumentInput };

/**
 * One imported document.
 * @param {string} id Imported document.
 * @returns {UseQueryResult} Query state (null when not found).
 */
export function useImportedDocument(id: string) {
  return useQuery({ queryKey: [...importedKey, 'one', id], queryFn: async () => (await execute(ImportedDocumentDocument, { id })).importedDocument ?? null });
}

/**
 * Imported documents, latest first, optionally of a client or a project.
 * @param {{ clientId?: string, projectId?: string }} [filter] Filter. Optional.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useImportedDocuments(filter: { clientId?: string; projectId?: string } = {}, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...importedKey, filter],
    queryFn: async () => (await execute(ImportedDocumentsDocument, filter)).importedDocuments,
  });
}

/**
 * Imported documents edition.
 * @returns {object} Mutations.
 */
export function useImportedDocumentMutations() {
  return {
    create: useAccountingMutation(async (variables: { input: ImportedDocumentInput; file: File | null }) => (await execute(ImportDocument, variables)).importDocument),
    // Some fields: the document written from the answer; what its fields touch reloaded (`importedTouchedKeys`).
    update: useInvalidatingMutation(
      async (variables: { id: string; input: Partial<ImportedDocumentInput>; file: File | null }) => (await execute(UpdateImportedDocument, variables as never)).updateImportedDocument,
      {
        invalidate: ({ input }) => importedTouchedKeys(input),
        holds: [importedKey],
        written: (queryClient, document) => {
          writeInLists(queryClient, importedKey, document);
          patchQuery<ImportedDocument | null>(queryClient, [...importedKey, 'one', document.id], () => document);
        },
      },
    ),
    remove: useAccountingMutation(async (id: string) => (await execute(DeleteImportedDocument, { id })).deleteImportedDocument),
    setStatus: useAccountingMutation(async (variables: { id: string; statusId: string | null }) => (await execute(SetImportedTrackingStatus, variables)).setImportedDocumentTrackingStatus),
    markSent: useAccountingMutation(async (variables: { id: string; date: string; via: string; statusId: string }) => (await execute(MarkImportedSent, variables)).markImportedDocumentSent),
    setProject: useAccountingMutation(async (variables: { id: string; projectId: string | null }) => (await execute(SetImportedProject, variables)).setImportedDocumentProject),
    // Its account of collection (« Compte d'encaissement »); null: none.
    setCollectionAccount: useAccountingMutation(
      async (variables: { id: string; accountId: string | null }) => (await execute(SetImportedCollectionAccount, variables)).setImportedDocumentCollectionAccount,
    ),
  };
}
