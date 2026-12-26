/* eslint-disable */
import * as types from './graphql';



/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  mutation SetArchived($kind: ArchivableKind!, $ids: [ID!]!, $archived: Boolean!, $confirmLoss: Boolean) {\n    setArchived(kind: $kind, ids: $ids, archived: $archived, confirmLoss: $confirmLoss)\n  }\n": typeof types.SetArchivedDocument,
    "\n  mutation SetDraft($kind: DraftableKind!, $ids: [ID!]!, $draft: Boolean!, $ownDrafts: [ID!], $leaveRefused: Boolean) {\n    setDraft(kind: $kind, ids: $ids, draft: $draft, ownDrafts: $ownDrafts, leaveRefused: $leaveRefused) {\n      left {\n        id\n        message\n      }\n    }\n  }\n": typeof types.SetDraftDocument,
    "\n  query DraftRefusal($kind: DraftableKind!, $id: ID!) {\n    draftRefusal(kind: $kind, id: $id)\n  }\n": typeof types.DraftRefusalDocument,
    "\n  query TaskViews($projectId: ID, $kind: ViewKind, $tableKey: String) {\n    taskViews(projectId: $projectId, kind: $kind, tableKey: $tableKey) {\n      id\n      label\n      config\n      isDefault\n      position\n    }\n  }\n": typeof types.TaskViewsDocument,
    "\n  mutation CreateTaskView($input: TaskViewInput!) {\n    createTaskView(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateTaskViewDocument,
    "\n  mutation UpdateTaskView($id: ID!, $input: TaskViewUpdateInput!) {\n    updateTaskView(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateTaskViewDocument,
    "\n  mutation DuplicateTaskView($id: ID!, $label: String!) {\n    duplicateTaskView(id: $id, label: $label) {\n      id\n    }\n  }\n": typeof types.DuplicateTaskViewDocument,
    "\n  mutation DeleteTaskView($id: ID!) {\n    deleteTaskView(id: $id)\n  }\n": typeof types.DeleteTaskViewDocument,
    "\n  mutation SetDefaultTaskView($id: ID!) {\n    setDefaultTaskView(id: $id)\n  }\n": typeof types.SetDefaultTaskViewDocument,
    "\n  mutation MoveTaskView($id: ID!, $index: Int!) {\n    moveTaskView(id: $id, index: $index)\n  }\n": typeof types.MoveTaskViewDocument,
    "\n  query TableColumnDefaults($tableKey: String!) {\n    tableColumnDefaults(tableKey: $tableKey) {\n      columnOrder\n      hiddenColumns\n      pinnedColumns\n      treeColumn\n    }\n  }\n": typeof types.TableColumnDefaultsDocument,
    "\n  mutation SetTableColumnDefaults($tableKey: String!, $layout: TableColumnLayoutInput) {\n    setTableColumnDefaults(tableKey: $tableKey, layout: $layout) {\n      columnOrder\n      hiddenColumns\n      pinnedColumns\n      treeColumn\n    }\n  }\n": typeof types.SetTableColumnDefaultsDocument,
    "\n  mutation UploadAttachment($file: File!) {\n    uploadAttachment(file: $file) {\n      id\n      filename\n      url\n      isImage\n    }\n  }\n": typeof types.UploadAttachmentDocument,
    "\n  mutation SetSettingsItemLook($kind: SettingsListKind!, $id: ID!, $input: SettingsItemLookInput!) {\n    setSettingsItemLook(kind: $kind, id: $id, input: $input)\n  }\n": typeof types.SetSettingsItemLookDocument,
    "\n  mutation ReorderSettingsItems($kind: SettingsListKind!, $ids: [ID!]!) {\n    reorderSettingsItems(kind: $kind, ids: $ids)\n  }\n": typeof types.ReorderSettingsItemsDocument,
    "\n  fragment CatalogItemFields on CatalogItem {\n    id\n    kind\n    label\n    description\n    unit\n    unitPrice\n    vatRate\n    archived\n  }\n": typeof types.CatalogItemFieldsFragmentDoc,
    "\n  query CatalogItems {\n    catalogItems {\n      ...CatalogItemFields\n    }\n  }\n": typeof types.CatalogItemsDocument,
    "\n  mutation CreateCatalogItem($input: CatalogItemInput!) {\n    createCatalogItem(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateCatalogItemDocument,
    "\n  mutation UpdateCatalogItem($id: ID!, $input: CatalogItemPatch!) {\n    updateCatalogItem(id: $id, input: $input) {\n      ...CatalogItemFields\n    }\n  }\n": typeof types.UpdateCatalogItemDocument,
    "\n  mutation DeleteCatalogItem($id: ID!) {\n    deleteCatalogItem(id: $id)\n  }\n": typeof types.DeleteCatalogItemDocument,
    "\n  fragment AccountingDocumentListFields on AccountingDocument {\n    id\n    archived\n    type\n    status\n    number\n    issueDate\n    dueDate\n    clientId\n    clientName\n    projectId\n    collectionAccountId\n    label\n    totalNet\n    totalGross\n    currency\n    invoicedNet\n    sourceNumber\n    recurringId\n    trackingStatus {\n      id\n      archived\n      label\n      color\n      category\n    }\n    paymentMethods\n    balance\n    paid\n    overdue\n    sentAt\n    sentVia\n    acceptedAt\n    depositType\n    depositValue\n    attachments {\n      id\n      filename\n      url\n    }\n  }\n": typeof types.AccountingDocumentListFieldsFragmentDoc,
    "\n  fragment AccountingDocumentFields on AccountingDocument {\n    ...AccountingDocumentListFields\n    serviceStart\n    serviceEnd\n    serviceId\n    contactId\n    sourceId\n    importedSourceId\n    importedSourceNumber\n    derived {\n      id\n      type\n      status\n      number\n      totalGross\n    }\n    seller\n    buyer\n    introduction\n    referenceLabel\n    referenceValue\n    conclusion\n    paymentTerms\n    paymentMethods\n    lateInterest\n    depositType\n    depositValue\n    billingSchedule\n    otherMentions\n    timeEntries {\n      id\n      projectId\n      description\n      startedAt\n      duration\n    }\n    showBankDetails\n    vatApplicable\n    vatExemptionText\n    globalDiscountType\n    globalDiscountValue\n    totalVat\n    frozenTotals {\n      lines {\n        gross\n        discount\n        net\n      }\n      itemsNet\n      globalDiscount\n      deductions\n      totalNet\n      vat {\n        rate\n        base\n        vat\n      }\n      totalVat\n      disbursements\n      totalGross\n    }\n    finalizedAt\n    updatedAt\n    sentAt\n    sentVia\n    acceptedAt\n    signedFileUrl\n    signedFilename\n    paid\n    credited\n    reminders {\n      id\n      date\n      note\n    }\n    payments {\n      id\n      amount\n      entry {\n        id\n        date\n        accountLabel\n        methodLabel\n      }\n    }\n    lines {\n      id\n      kind\n      label\n      description\n      quantity\n      unit\n      unitPrice\n      vatRate\n      discountType\n      discountValue\n      deductedDocumentId\n    }\n    attachments {\n      id\n      filename\n      size\n      url\n    }\n  }\n": typeof types.AccountingDocumentFieldsFragmentDoc,
    "\n  query AccountingDocuments($clientId: ID, $projectId: ID) {\n    accountingDocuments(clientId: $clientId, projectId: $projectId) {\n      ...AccountingDocumentListFields\n    }\n  }\n": typeof types.AccountingDocumentsDocument,
    "\n  query AccountingDocument($id: ID!) {\n    accountingDocument(id: $id) {\n      ...AccountingDocumentFields\n    }\n  }\n": typeof types.AccountingDocumentDocument,
    "\n  query NewDocumentDefaults($type: AccountingDocumentType!, $clientId: ID!, $issueDate: Date!) {\n    newDocumentDefaults(type: $type, clientId: $clientId, issueDate: $issueDate)\n  }\n": typeof types.NewDocumentDefaultsDocument,
    "\n  fragment RecurringInvoiceFields on RecurringInvoice {\n    id\n    archived\n    draft\n    label\n    templateId\n    recurrence\n    exceptions\n    startDate\n    nextDate\n    toIssue\n    active\n    issuedCount\n    template {\n      clientName\n      totalGross\n      currency\n    }\n  }\n": typeof types.RecurringInvoiceFieldsFragmentDoc,
    "\n  query RecurringInvoices {\n    recurringInvoices {\n      ...RecurringInvoiceFields\n    }\n  }\n": typeof types.RecurringInvoicesDocument,
    "\n  query ProjectResources($projectId: ID!) {\n    projectResources(projectId: $projectId) {\n      id\n      kind\n      label\n      note\n      url\n      size\n      createdAt\n    }\n  }\n": typeof types.ProjectResourcesDocument,
    "\n  query DeductibleDeposits($clientId: ID!, $documentId: ID) {\n    deductibleDeposits(clientId: $clientId, documentId: $documentId) {\n      id\n      number\n      issueDate\n      totalGross\n      remaining {\n        rate\n        amount\n      }\n    }\n  }\n": typeof types.DeductibleDepositsDocument,
    "\n  query LatestDocumentDate($type: AccountingDocumentType!, $documentId: ID) {\n    latestDocumentDate(type: $type, documentId: $documentId)\n  }\n": typeof types.LatestDocumentDateDocument,
    "\n  mutation CreateAccountingDocument($type: AccountingDocumentType!, $input: AccountingDocumentInput!) {\n    createAccountingDocument(type: $type, input: $input) {\n      id\n    }\n  }\n": typeof types.CreateAccountingDocumentDocument,
    "\n  mutation UpdateAccountingDocument($id: ID!, $input: AccountingDocumentPatch!) {\n    updateAccountingDocument(id: $id, input: $input) {\n      ...AccountingDocumentFields\n    }\n  }\n": typeof types.UpdateAccountingDocumentDocument,
    "\n  mutation DeleteAccountingDocument($id: ID!) {\n    deleteAccountingDocument(id: $id)\n  }\n": typeof types.DeleteAccountingDocumentDocument,
    "\n  mutation FinalizeAccountingDocument($id: ID!) {\n    finalizeAccountingDocument(id: $id) {\n      id\n      number\n    }\n  }\n": typeof types.FinalizeAccountingDocumentDocument,
    "\n  mutation CreateDocumentFrom($sourceId: ID!, $type: AccountingDocumentType!, $depositPercent: Float, $issueDate: Date!) {\n    createDocumentFrom(sourceId: $sourceId, type: $type, depositPercent: $depositPercent, issueDate: $issueDate) {\n      id\n    }\n  }\n": typeof types.CreateDocumentFromDocument,
    "\n  mutation CreateDepositInvoice($quoteId: ID, $importedQuoteId: ID, $percent: Float!, $issueDate: Date!) {\n    createDepositInvoice(quoteId: $quoteId, importedQuoteId: $importedQuoteId, percent: $percent, issueDate: $issueDate) {\n      id\n    }\n  }\n": typeof types.CreateDepositInvoiceDocument,
    "\n  mutation DuplicateAccountingDocument($id: ID!, $issueDate: Date!) {\n    duplicateAccountingDocument(id: $id, issueDate: $issueDate) {\n      id\n    }\n  }\n": typeof types.DuplicateAccountingDocumentDocument,
    "\n  mutation AddAccountingAttachments($id: ID!, $files: [File!]!) {\n    addAccountingAttachments(id: $id, files: $files) {\n      id\n    }\n  }\n": typeof types.AddAccountingAttachmentsDocument,
    "\n  mutation SetAccountingDocumentProject($id: ID!, $projectId: ID) {\n    setAccountingDocumentProject(id: $id, projectId: $projectId)\n  }\n": typeof types.SetAccountingDocumentProjectDocument,
    "\n  mutation SetAccountingDocumentCollectionAccount($id: ID!, $accountId: ID) {\n    setAccountingDocumentCollectionAccount(id: $id, accountId: $accountId)\n  }\n": typeof types.SetAccountingDocumentCollectionAccountDocument,
    "\n  mutation SetImportedDocumentCollectionAccount($id: ID!, $accountId: ID) {\n    setImportedDocumentCollectionAccount(id: $id, accountId: $accountId)\n  }\n": typeof types.SetImportedDocumentCollectionAccountDocument,
    "\n  mutation SetImportedDocumentProject($id: ID!, $projectId: ID) {\n    setImportedDocumentProject(id: $id, projectId: $projectId)\n  }\n": typeof types.SetImportedDocumentProjectDocument,
    "\n  mutation RemoveAccountingAttachment($attachmentId: ID!) {\n    removeAccountingAttachment(attachmentId: $attachmentId)\n  }\n": typeof types.RemoveAccountingAttachmentDocument,
    "\n  mutation CreateRecurringInvoice($documentId: ID!, $input: RecurringInvoiceInput!, $draft: Boolean) {\n    createRecurringInvoice(documentId: $documentId, input: $input, draft: $draft) {\n      id\n    }\n  }\n": typeof types.CreateRecurringInvoiceDocument,
    "\n  mutation UpdateRecurringInvoice($id: ID!, $input: RecurringInvoiceChanges!) {\n    updateRecurringInvoice(id: $id, input: $input) {\n      ...RecurringInvoiceFields\n    }\n  }\n": typeof types.UpdateRecurringInvoiceDocument,
    "\n  mutation IssueRecurringInvoice($id: ID!, $issueDate: Date!) {\n    issueRecurringInvoice(id: $id, issueDate: $issueDate) {\n      id\n      issueDate\n    }\n  }\n": typeof types.IssueRecurringInvoiceDocument,
    "\n  mutation DeleteRecurringInvoice($id: ID!) {\n    deleteRecurringInvoice(id: $id)\n  }\n": typeof types.DeleteRecurringInvoiceDocument,
    "\n  mutation AddProjectLink($projectId: ID!, $label: String!, $url: String!, $note: String) {\n    addProjectLink(projectId: $projectId, label: $label, url: $url, note: $note) {\n      id\n    }\n  }\n": typeof types.AddProjectLinkDocument,
    "\n  mutation AddProjectFiles($projectId: ID!, $files: [File!]!) {\n    addProjectFiles(projectId: $projectId, files: $files) {\n      id\n    }\n  }\n": typeof types.AddProjectFilesDocument,
    "\n  mutation UpdateProjectResource($id: ID!, $label: String, $url: String, $note: String) {\n    updateProjectResource(id: $id, label: $label, url: $url, note: $note) {\n      id\n    }\n  }\n": typeof types.UpdateProjectResourceDocument,
    "\n  mutation DeleteProjectResource($id: ID!) {\n    deleteProjectResource(id: $id)\n  }\n": typeof types.DeleteProjectResourceDocument,
    "\n  mutation MoveProjectResource($id: ID!, $index: Int!) {\n    moveProjectResource(id: $id, index: $index)\n  }\n": typeof types.MoveProjectResourceDocument,
    "\n  fragment ImportedDocumentFields on ImportedDocument {\n    id\n    archived\n    type\n    number\n    issueDate\n    dueDate\n    clientId\n    clientName\n    projectId\n    collectionAccountId\n    label\n    totalNet\n    totalVat\n    totalGross\n    currency\n    note\n    fileUrl\n    filename\n    settled\n    paid\n    balance\n    overdue\n    trackingStatus {\n      id\n      archived\n      label\n      color\n      category\n    }\n    fileMimeType\n    sentAt\n    sentVia\n  }\n": typeof types.ImportedDocumentFieldsFragmentDoc,
    "\n  query ImportedDocuments($clientId: ID, $projectId: ID) {\n    importedDocuments(clientId: $clientId, projectId: $projectId) {\n      ...ImportedDocumentFields\n    }\n  }\n": typeof types.ImportedDocumentsDocument,
    "\n  query ImportedDocument($id: ID!) {\n    importedDocument(id: $id) {\n      ...ImportedDocumentFields\n    }\n  }\n": typeof types.ImportedDocumentDocument,
    "\n  mutation MarkImportedDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID!) {\n    markImportedDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)\n  }\n": typeof types.MarkImportedDocumentSentDocument,
    "\n  mutation SetImportedDocumentTrackingStatus($id: ID!, $statusId: ID) {\n    setImportedDocumentTrackingStatus(id: $id, statusId: $statusId)\n  }\n": typeof types.SetImportedDocumentTrackingStatusDocument,
    "\n  mutation ImportDocument($input: ImportedDocumentInput!, $file: File) {\n    importDocument(input: $input, file: $file) {\n      id\n    }\n  }\n": typeof types.ImportDocumentDocument,
    "\n  mutation UpdateImportedDocument($id: ID!, $input: ImportedDocumentPatch!, $file: File) {\n    updateImportedDocument(id: $id, input: $input, file: $file) {\n      ...ImportedDocumentFields\n    }\n  }\n": typeof types.UpdateImportedDocumentDocument,
    "\n  mutation DeleteImportedDocument($id: ID!) {\n    deleteImportedDocument(id: $id)\n  }\n": typeof types.DeleteImportedDocumentDocument,
    "\n  fragment CompanyProfileFields on CompanyProfile {\n    name\n    contact\n    legalForm\n    capital\n    registration\n    siren\n    siret\n    activityCode\n    vatNumber\n    vatApplicable\n    vatExemptionText\n    address\n    email\n    phone\n    website\n    logoUrl\n    bankName\n    accountHolder\n    iban\n    bic\n    paymentTerms\n    paymentDays\n    paymentMethods\n    lateInterest\n    otherMentions\n    referenceLabel\n    quoteValidityDays\n  }\n": typeof types.CompanyProfileFieldsFragmentDoc,
    "\n  query CompanyProfile {\n    companyProfile {\n      ...CompanyProfileFields\n    }\n  }\n": typeof types.CompanyProfileDocument,
    "\n  query DocumentSequences($year: Int!) {\n    documentSequences(year: $year) {\n      type\n      year\n      nextNumber\n      minimum\n    }\n  }\n": typeof types.DocumentSequencesDocument,
    "\n  fragment ClientServiceFields on ClientService {\n    id\n    label\n    address\n    email\n    phones\n  }\n": typeof types.ClientServiceFieldsFragmentDoc,
    "\n  fragment ClientContactFields on ClientContact {\n    id\n    serviceId\n    firstName\n    lastName\n    email\n    jobTitle\n    phones\n    archived\n  }\n": typeof types.ClientContactFieldsFragmentDoc,
    "\n  fragment ClientDetailsFields on Client {\n    id\n    name\n    archived\n    kind\n    firstName\n    lastName\n    address\n    email\n    phones\n    website\n    vatNumber\n    siren\n    siret\n    activityCode\n  }\n": typeof types.ClientDetailsFieldsFragmentDoc,
    "\n  query ClientBilling($id: ID!) {\n    client(id: $id) {\n      ...ClientDetailsFields\n      services {\n        ...ClientServiceFields\n      }\n      contacts {\n        ...ClientContactFields\n      }\n    }\n  }\n": typeof types.ClientBillingDocument,
    "\n  query ClientContacts {\n    clientContacts {\n      id\n      firstName\n      lastName\n      email\n      phones\n      archived\n      client {\n        id\n        name\n        archived\n      }\n    }\n  }\n": typeof types.ClientContactsDocument,
    "\n  mutation UpdateCompanyProfile($input: CompanyProfilePatch!) {\n    updateCompanyProfile(input: $input) {\n      ...CompanyProfileFields\n    }\n  }\n": typeof types.UpdateCompanyProfileDocument,
    "\n  mutation SetCompanyLogo($file: File) {\n    setCompanyLogo(file: $file) {\n      logoUrl\n    }\n  }\n": typeof types.SetCompanyLogoDocument,
    "\n  mutation SetDocumentSequence($type: AccountingDocumentType!, $year: Int!, $nextNumber: Int!) {\n    setDocumentSequence(type: $type, year: $year, nextNumber: $nextNumber)\n  }\n": typeof types.SetDocumentSequenceDocument,
    "\n  mutation UpdateClientDetails($id: ID!, $input: ClientDetailsPatch!) {\n    updateClientDetails(id: $id, input: $input) {\n      ...ClientDetailsFields\n    }\n  }\n": typeof types.UpdateClientDetailsDocument,
    "\n  mutation CreateClientService($clientId: ID!, $input: ClientServiceInput!) {\n    createClientService(clientId: $clientId, input: $input) {\n      id\n    }\n  }\n": typeof types.CreateClientServiceDocument,
    "\n  mutation UpdateClientService($id: ID!, $input: ClientServicePatch!) {\n    updateClientService(id: $id, input: $input) {\n      clientId\n      ...ClientServiceFields\n    }\n  }\n": typeof types.UpdateClientServiceDocument,
    "\n  mutation DeleteClientService($id: ID!) {\n    deleteClientService(id: $id)\n  }\n": typeof types.DeleteClientServiceDocument,
    "\n  mutation CreateClientContact($clientId: ID!, $input: ClientContactInput!) {\n    createClientContact(clientId: $clientId, input: $input) {\n      id\n    }\n  }\n": typeof types.CreateClientContactDocument,
    "\n  mutation UpdateClientContact($id: ID!, $input: ClientContactPatch!) {\n    updateClientContact(id: $id, input: $input) {\n      clientId\n      ...ClientContactFields\n    }\n  }\n": typeof types.UpdateClientContactDocument,
    "\n  mutation DeleteClientContact($id: ID!) {\n    deleteClientContact(id: $id)\n  }\n": typeof types.DeleteClientContactDocument,
    "\n  query DocumentStatuses {\n    documentStatuses {\n      id\n      archived\n      scope\n      label\n      color\n      iconUrl\n      category\n      position\n      documentCount\n    }\n  }\n": typeof types.DocumentStatusesDocument,
    "\n  query OverdueInvoices {\n    overdueInvoices {\n      id\n      archived\n      type\n      number\n      clientId\n      clientName\n      projectId\n      contactId\n      serviceId\n      issueDate\n      dueDate\n      sentAt\n      sentVia\n      totalGross\n      currency\n      balance\n      billingEmail\n      reminderCount\n      lastReminderAt\n    }\n  }\n": typeof types.OverdueInvoicesDocument,
    "\n  mutation SendDocumentReminders($accountId: ID!, $documentIds: [ID!]!) {\n    sendDocumentReminders(accountId: $accountId, documentIds: $documentIds) {\n      documentId\n      number\n      error\n    }\n  }\n": typeof types.SendDocumentRemindersDocument,
    "\n  mutation CreateDocumentStatus($scope: DocumentStatusScope!, $label: String!, $color: String!, $category: DocumentStatusCategory!) {\n    createDocumentStatus(scope: $scope, label: $label, color: $color, category: $category) {\n      id\n    }\n  }\n": typeof types.CreateDocumentStatusDocument,
    "\n  mutation UpdateDocumentStatus($id: ID!, $label: String, $color: String, $category: DocumentStatusCategory) {\n    updateDocumentStatus(id: $id, label: $label, color: $color, category: $category) {\n      id\n    }\n  }\n": typeof types.UpdateDocumentStatusDocument,
    "\n  mutation DeleteDocumentStatus($id: ID!) {\n    deleteDocumentStatus(id: $id)\n  }\n": typeof types.DeleteDocumentStatusDocument,
    "\n  mutation SetDocumentTrackingStatus($id: ID!, $statusId: ID!) {\n    setDocumentTrackingStatus(id: $id, statusId: $statusId)\n  }\n": typeof types.SetDocumentTrackingStatusDocument,
    "\n  mutation MarkDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID) {\n    markDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)\n  }\n": typeof types.MarkDocumentSentDocument,
    "\n  mutation AcceptQuote($id: ID!, $date: Date!, $file: File) {\n    acceptQuote(id: $id, date: $date, file: $file) {\n      id\n    }\n  }\n": typeof types.AcceptQuoteDocument,
    "\n  mutation RemoveSignedQuote($id: ID!) {\n    removeSignedQuote(id: $id)\n  }\n": typeof types.RemoveSignedQuoteDocument,
    "\n  mutation AddDocumentReminder($id: ID!, $note: String) {\n    addDocumentReminder(id: $id, note: $note) {\n      id\n    }\n  }\n": typeof types.AddDocumentReminderDocument,
    "\n  mutation DeleteDocumentReminder($id: ID!) {\n    deleteDocumentReminder(id: $id)\n  }\n": typeof types.DeleteDocumentReminderDocument,
    "\n  mutation RecordDocumentPayment($id: ID!, $input: DocumentPaymentInput!) {\n    recordDocumentPayment(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.RecordDocumentPaymentDocument,
    "\n  fragment ReminderFields on Reminder {\n    before\n    at\n    days\n    anchor\n    ringtone\n  }\n": typeof types.ReminderFieldsFragmentDoc,
    "\n  fragment AlarmRingFields on AlarmRing {\n    id\n    key\n    workspaceId\n    title\n    lines\n    path\n    linkLabel\n    ringtone\n    dueAt\n    ringingSince\n    nextAt\n    stoppedAt\n  }\n": typeof types.AlarmRingFieldsFragmentDoc,
    "\n  query AlarmRings {\n    alarmRings {\n      ...AlarmRingFields\n    }\n  }\n": typeof types.AlarmRingsDocument,
    "\n  mutation RingAlarm($input: AlarmRingInput!) {\n    ringAlarm(input: $input) {\n      ...AlarmRingFields\n    }\n  }\n": typeof types.RingAlarmDocument,
    "\n  mutation SnoozeAlarmRing($key: String!) {\n    snoozeAlarmRing(key: $key) {\n      ...AlarmRingFields\n    }\n  }\n": typeof types.SnoozeAlarmRingDocument,
    "\n  mutation StopAlarmRing($key: String!) {\n    stopAlarmRing(key: $key)\n  }\n": typeof types.StopAlarmRingDocument,
    "\n  fragment AlarmFields on Alarm {\n    id\n    label\n    note\n    type\n    startDate\n    time\n    recurrence\n    exceptions\n    minutes\n    projectId\n    taskId\n    enabled\n    lastFiredAt\n    createdAt\n  }\n": typeof types.AlarmFieldsFragmentDoc,
    "\n  query Alarms {\n    alarms {\n      ...AlarmFields\n    }\n  }\n": typeof types.AlarmsDocument,
    "\n  mutation CreateAlarm($input: AlarmInput!) {\n    createAlarm(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateAlarmDocument,
    "\n  mutation PatchAlarm($id: ID!, $input: AlarmPatch!) {\n    patchAlarm(id: $id, input: $input) {\n      ...AlarmFields\n    }\n  }\n": typeof types.PatchAlarmDocument,
    "\n  mutation SplitAlarm($id: ID!, $date: Date!) {\n    splitAlarm(id: $id, date: $date) {\n      id\n    }\n  }\n": typeof types.SplitAlarmDocument,
    "\n  mutation UndoAlarmSplit($id: ID!, $splitId: ID!, $date: Date!, $recurrence: JSON!, $exceptions: JSON!) {\n    undoAlarmSplit(id: $id, splitId: $splitId, date: $date, recurrence: $recurrence, exceptions: $exceptions) {\n      id\n    }\n  }\n": typeof types.UndoAlarmSplitDocument,
    "\n  mutation DeleteAlarm($id: ID!) {\n    deleteAlarm(id: $id)\n  }\n": typeof types.DeleteAlarmDocument,
    "\n  mutation MarkAlarmFired($id: ID!, $at: DateTime!) {\n    markAlarmFired(id: $id, at: $at)\n  }\n": typeof types.MarkAlarmFiredDocument,
    "\n  query PushConfig {\n    pushPublicKey\n    pushSubscriptions {\n      id\n      endpoint\n      label\n      createdAt\n      lastSuccessAt\n    }\n  }\n": typeof types.PushConfigDocument,
    "\n  mutation RegisterPushSubscription($input: PushSubscriptionInput!) {\n    registerPushSubscription(input: $input) {\n      id\n    }\n  }\n": typeof types.RegisterPushSubscriptionDocument,
    "\n  mutation RemovePushSubscription($id: ID!) {\n    removePushSubscription(id: $id)\n  }\n": typeof types.RemovePushSubscriptionDocument,
    "\n  mutation TestPushSubscription($id: ID!) {\n    testPushSubscription(id: $id)\n  }\n": typeof types.TestPushSubscriptionDocument,
    "\n  fragment AccountUser on User {\n    id\n    username\n    email\n    pendingEmail\n    contributorId\n    ringSettings {\n      ringMinutes\n      loop\n      repeatMinutes\n      ringtone\n      outside\n    }\n  }\n": typeof types.AccountUserFragmentDoc,
    "\n  query Me {\n    me {\n      ...AccountUser\n    }\n  }\n": typeof types.MeDocument,
    "\n  mutation Login($identifier: String!, $password: String!) {\n    login(identifier: $identifier, password: $password) {\n      ...AccountUser\n    }\n  }\n": typeof types.LoginDocument,
    "\n  mutation Logout {\n    logout\n  }\n": typeof types.LogoutDocument,
    "\n  mutation RequestPasswordReset($identifier: String!) {\n    requestPasswordReset(identifier: $identifier)\n  }\n": typeof types.RequestPasswordResetDocument,
    "\n  mutation ResetPassword($token: String!, $password: String!) {\n    resetPassword(token: $token, password: $password)\n  }\n": typeof types.ResetPasswordDocument,
    "\n  mutation ConfirmEmailChange($token: String!) {\n    confirmEmailChange(token: $token)\n  }\n": typeof types.ConfirmEmailChangeDocument,
    "\n  mutation ChangePassword($currentPassword: String!, $password: String!) {\n    changePassword(currentPassword: $currentPassword, password: $password)\n  }\n": typeof types.ChangePasswordDocument,
    "\n  mutation UpdateRingSettings($input: RingSettingsPatch!) {\n    updateRingSettings(input: $input) {\n      ...AccountUser\n    }\n  }\n": typeof types.UpdateRingSettingsDocument,
    "\n  mutation ChangeUsername($currentPassword: String!, $username: String!) {\n    changeUsername(currentPassword: $currentPassword, username: $username) {\n      ...AccountUser\n    }\n  }\n": typeof types.ChangeUsernameDocument,
    "\n  mutation RequestEmailChange($currentPassword: String!, $email: String!) {\n    requestEmailChange(currentPassword: $currentPassword, email: $email) {\n      ...AccountUser\n    }\n  }\n": typeof types.RequestEmailChangeDocument,
    "\n  mutation CancelEmailChange {\n    cancelEmailChange {\n      ...AccountUser\n    }\n  }\n": typeof types.CancelEmailChangeDocument,
    "\n  fragment CalendarEventOccurrenceFields on CalendarEventOccurrence {\n    key\n    eventId\n    occurrenceDate\n    modified\n    label\n    description\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    allDay\n    startDate\n    startTime\n    endDate\n    endTime\n    start\n    end\n    recurrence\n    seriesStartDate\n    seriesHours {\n      startTime\n      endTime\n      weekdayHours {\n        weekdays\n        startTime\n        endTime\n      }\n    }\n    reminders {\n      ...ReminderFields\n    }\n    travelBefore\n    travelAfter\n    projectId\n    calendarId\n    busy\n    archived\n    contributorIds\n    relationIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    categoryIds\n    taskIds\n    libraryDocumentIds\n    projectResourceIds\n    savedCountdownIds\n    routineLinks {\n      routineId\n      date\n      shownDate\n    }\n    calledOff\n    reason\n    postponedFrom {\n      eventId\n      date\n      label\n    }\n    postponedTo {\n      eventId\n      label\n      startDate\n      startTime\n    }\n    trackedSeconds\n    lastShownDate\n    firstShownDate\n    series {\n      label\n      description\n      location\n      locationLat\n      locationLon\n      links {\n        url\n        label\n      }\n      allDay\n      startDate\n      endDate\n      travelBefore\n      travelAfter\n    }\n  }\n": typeof types.CalendarEventOccurrenceFieldsFragmentDoc,
    "\n  query CalendarEventExceptions($id: ID!) {\n    calendarEventExceptions(id: $id) {\n      date\n      to\n      reason\n      cancelled\n      calledOff\n      postponedTo\n      allDay\n      startDate\n      startTime\n      endDate\n      endTime\n      otherHours\n      label\n      changed\n    }\n  }\n": typeof types.CalendarEventExceptionsDocument,
    "\n  fragment WorkScheduleFields on WorkSchedule {\n    id\n    archived\n    label\n    startDate\n    endDate\n    typeId\n    ephemeris\n    unavailable\n    cases\n    exceptions\n    reminders {\n      ...ReminderFields\n    }\n  }\n": typeof types.WorkScheduleFieldsFragmentDoc,
    "\n  query WorkSchedules {\n    workSchedules {\n      ...WorkScheduleFields\n    }\n    scheduleTypes {\n      id\n      archived\n      label\n      color\n      iconUrl\n      dayDisplay\n      dayBar\n      monthDisplay\n      ephemeris\n      unavailable\n      budgetContext\n      sharedContext\n      position\n      subscriberCount\n    }\n    defaultScheduleKind {\n      label\n      color\n      dayDisplay\n      dayBar\n      monthDisplay\n    }\n    birthdayLook {\n      shown\n      color\n    }\n  }\n": typeof types.WorkSchedulesDocument,
    "\n  query ForeignScheduleKinds {\n    foreignScheduleKinds {\n      workspaceId\n      workspaceLabel\n      typeId\n      label\n      color\n      sourceColor\n      dayDisplay\n      dayBar\n      monthDisplay\n      customized\n      scheduleCount\n      subscribed\n      archived\n      ephemeris\n      unavailable\n    }\n  }\n": typeof types.ForeignScheduleKindsDocument,
    "\n  query SubscribedWorkSchedules {\n    subscribedWorkSchedules {\n      id\n      archived\n      kindArchived\n      label\n      startDate\n      endDate\n      cases\n      exceptions\n      typeLabel\n      typeId\n      ephemeris\n      color\n      dayDisplay\n      dayBar\n      monthDisplay\n      unavailable\n      workspaceId\n      workspaceLabel\n    }\n  }\n": typeof types.SubscribedWorkSchedulesDocument,
    "\n  query OtherWorkspaceSchedules {\n    otherWorkspaceSchedules {\n      id\n      archived\n      label\n      startDate\n      endDate\n      cases\n      exceptions\n      typeId\n      ephemeris\n      unavailable\n      workspaceId\n      workspaceLabel\n    }\n  }\n": typeof types.OtherWorkspaceSchedulesDocument,
    "\n  mutation CreateScheduleType($input: ScheduleTypeInput!) {\n    createScheduleType(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateScheduleTypeDocument,
    "\n  mutation UpdateScheduleType($id: ID!, $input: ScheduleTypePatch!, $confirmLoss: Boolean) {\n    updateScheduleType(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": typeof types.UpdateScheduleTypeDocument,
    "\n  mutation DeleteScheduleType($id: ID!, $confirmLoss: Boolean) {\n    deleteScheduleType(id: $id, confirmLoss: $confirmLoss)\n  }\n": typeof types.DeleteScheduleTypeDocument,
    "\n  mutation SubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {\n    subscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId) {\n      typeId\n      workspaceId\n    }\n  }\n": typeof types.SubscribeScheduleKindDocument,
    "\n  mutation SaveDefaultScheduleKind($input: DefaultScheduleKindPatch!) {\n    saveDefaultScheduleKind(input: $input) {\n      label\n    }\n  }\n": typeof types.SaveDefaultScheduleKindDocument,
    "\n  mutation SaveBirthdayLook($input: BirthdayLookPatch!) {\n    saveBirthdayLook(input: $input) {\n      shown\n    }\n  }\n": typeof types.SaveBirthdayLookDocument,
    "\n  mutation SetScheduleSubscriptionLook($workspaceId: ID!, $typeId: ID, $input: ScheduleSubscriptionLookInput!) {\n    setScheduleSubscriptionLook(workspaceId: $workspaceId, typeId: $typeId, input: $input)\n  }\n": typeof types.SetScheduleSubscriptionLookDocument,
    "\n  mutation SetScheduleSubscriptionUnavailable($workspaceId: ID!, $typeId: ID, $unavailable: Boolean!, $confirmLoss: Boolean) {\n    setScheduleSubscriptionUnavailable(workspaceId: $workspaceId, typeId: $typeId, unavailable: $unavailable, confirmLoss: $confirmLoss)\n  }\n": typeof types.SetScheduleSubscriptionUnavailableDocument,
    "\n  mutation UnsubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {\n    unsubscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId)\n  }\n": typeof types.UnsubscribeScheduleKindDocument,
    "\n  mutation CreateWorkSchedule($input: WorkScheduleInput!, $confirmLoss: Boolean, $copyOf: ID) {\n    createWorkSchedule(input: $input, confirmLoss: $confirmLoss, copyOf: $copyOf) {\n      ...WorkScheduleFields\n    }\n  }\n": typeof types.CreateWorkScheduleDocument,
    "\n  mutation UpdateWorkSchedule($id: ID!, $input: WorkSchedulePatch!, $confirmLoss: Boolean) {\n    updateWorkSchedule(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...WorkScheduleFields\n    }\n  }\n": typeof types.UpdateWorkScheduleDocument,
    "\n  mutation SetWorkScheduleEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {\n    setWorkScheduleEphemeris(id: $id, ephemeris: $ephemeris, confirmLoss: $confirmLoss)\n  }\n": typeof types.SetWorkScheduleEphemerisDocument,
    "\n  mutation SetScheduleTypeEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {\n    setScheduleTypeEphemeris(id: $id, ephemeris: $ephemeris, confirmLoss: $confirmLoss)\n  }\n": typeof types.SetScheduleTypeEphemerisDocument,
    "\n  mutation DeleteWorkSchedule($id: ID!, $confirmLoss: Boolean) {\n    deleteWorkSchedule(id: $id, confirmLoss: $confirmLoss)\n  }\n": typeof types.DeleteWorkScheduleDocument,
    "\n  mutation SetCalendarEventCalledOff($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date, $calledOff: Boolean!, $confirmLoss: Boolean) {\n    setCalendarEventCalledOff(id: $id, scope: $scope, occurrenceDate: $occurrenceDate, calledOff: $calledOff, confirmLoss: $confirmLoss)\n  }\n": typeof types.SetCalendarEventCalledOffDocument,
    "\n  mutation PostponeCalendarEvent($id: ID!, $occurrenceDate: Date, $input: CalendarEventInput!) {\n    postponeCalendarEvent(id: $id, occurrenceDate: $occurrenceDate, input: $input) {\n      id\n    }\n  }\n": typeof types.PostponeCalendarEventDocument,
    "\n  query CalendarEvents($from: Date!, $to: Date!) {\n    calendarEvents(from: $from, to: $to) {\n      ...CalendarEventOccurrenceFields\n    }\n    calendars {\n      id\n      archived\n    }\n  }\n": typeof types.CalendarEventsDocument,
    "\n  query Calendars {\n    calendars {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n      subscriberCount\n    }\n    calendarSubscriptions {\n      id\n      calendarId\n      label\n      color\n      workspace {\n        id\n        label\n        kind\n      }\n    }\n  }\n": typeof types.CalendarsDocument,
    "\n  query SubscribableCalendars {\n    subscribableCalendars {\n      id\n      label\n      color\n      subscribed\n      workspace {\n        id\n        label\n        kind\n      }\n    }\n  }\n": typeof types.SubscribableCalendarsDocument,
    "\n  query SubscribedCalendarEvents($from: Date!, $to: Date!) {\n    subscribedCalendarEvents(from: $from, to: $to) {\n      ...CalendarEventOccurrenceFields\n    }\n  }\n": typeof types.SubscribedCalendarEventsDocument,
    "\n  mutation CreateCalendar($input: LabelColorInput!) {\n    createCalendar(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateCalendarDocument,
    "\n  mutation UpdateCalendar($id: ID!, $input: LabelColorPatch!) {\n    updateCalendar(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateCalendarDocument,
    "\n  mutation DeleteCalendar($id: ID!) {\n    deleteCalendar(id: $id)\n  }\n": typeof types.DeleteCalendarDocument,
    "\n  mutation SubscribeCalendar($calendarId: ID!) {\n    subscribeCalendar(calendarId: $calendarId) {\n      id\n    }\n  }\n": typeof types.SubscribeCalendarDocument,
    "\n  mutation UnsubscribeCalendar($calendarId: ID!) {\n    unsubscribeCalendar(calendarId: $calendarId)\n  }\n": typeof types.UnsubscribeCalendarDocument,
    "\n  mutation CreateCalendarEvent($input: CalendarEventInput!, $written: [CalendarEventExceptionWritten!], $copyOf: ID) {\n    createCalendarEvent(input: $input, written: $written, copyOf: $copyOf) {\n      id\n    }\n  }\n": typeof types.CreateCalendarEventDocument,
    "\n  mutation UpdateCalendarEvent($id: ID!, $input: CalendarEventInput!, $scope: CalendarEventScope!, $occurrenceDate: Date, $confirmLoss: Boolean, $movedRule: JSON, $exceptions: CalendarEventExceptionsChange) {\n    updateCalendarEvent(id: $id, input: $input, scope: $scope, occurrenceDate: $occurrenceDate, confirmLoss: $confirmLoss, movedRule: $movedRule, exceptions: $exceptions) {\n      id\n    }\n  }\n": typeof types.UpdateCalendarEventDocument,
    "\n  mutation DeleteCalendarEvent($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date) {\n    deleteCalendarEvent(id: $id, scope: $scope, occurrenceDate: $occurrenceDate)\n  }\n": typeof types.DeleteCalendarEventDocument,
    "\n  mutation PatchCalendarEvent($id: ID!, $input: CalendarEventPatch!, $confirmLoss: Boolean) {\n    patchCalendarEvent(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...CalendarEventOccurrenceFields\n    }\n  }\n": typeof types.PatchCalendarEventDocument,
    "\n  query Birthdays {\n    birthdays(archived: true) {\n      id\n      contributorId\n      relationId\n      name\n      birthDate\n      archived\n      aliases\n      reminders {\n        ...ReminderFields\n      }\n    }\n  }\n": typeof types.BirthdaysDocument,
    "\n  query BirthdayPersonNames {\n    birthdayPersonNames {\n      id\n      name\n      archived\n    }\n  }\n": typeof types.BirthdayPersonNamesDocument,
    "\n  fragment CategoryFields on Category {\n    id\n    archived\n    label\n    color\n    iconUrl\n    parentId\n    position\n    forEvents\n    forTasks\n    forRoutines\n    forProjects\n    forLists\n    forTreasury\n    forShopping\n  }\n": typeof types.CategoryFieldsFragmentDoc,
    "\n  query Categories {\n    categories {\n      ...CategoryFields\n    }\n  }\n": typeof types.CategoriesDocument,
    "\n  mutation CreateCategory($input: CategoryInput!, $usage: CategoryUsage) {\n    createCategory(input: $input, usage: $usage) {\n      id\n      label\n    }\n  }\n": typeof types.CreateCategoryDocument,
    "\n  mutation UpdateCategory($id: ID!, $input: CategoryPatch!) {\n    updateCategory(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateCategoryDocument,
    "\n  mutation RestoreCategoryUsage($usage: CategoryUsage!, $ids: [ID!]!) {\n    restoreCategoryUsage(usage: $usage, ids: $ids)\n  }\n": typeof types.RestoreCategoryUsageDocument,
    "\n  mutation MoveCategory($id: ID!, $parentId: ID, $index: Int) {\n    moveCategory(id: $id, parentId: $parentId, index: $index)\n  }\n": typeof types.MoveCategoryDocument,
    "\n  query CategoryUses($id: ID!) {\n    categoryUses(id: $id) {\n      events\n      tasks\n      routines\n      projects\n      lists\n      treasuryEntries\n      treasuryLines\n      treasuryBudgets\n      budgetsDeleted\n      invoiceSettings\n      products\n      shoppingItems\n      subCategories\n    }\n  }\n": typeof types.CategoryUsesDocument,
    "\n  mutation DeleteCategory($id: ID!) {\n    deleteCategory(id: $id)\n  }\n": typeof types.DeleteCategoryDocument,
    "\n  mutation MergeCategories($fromId: ID!, $intoId: ID!) {\n    mergeCategories(fromId: $fromId, intoId: $intoId) {\n      id\n    }\n  }\n": typeof types.MergeCategoriesDocument,
    "\n  query Comments($target: CommentTarget!, $id: String!, $occurrenceDate: Date) {\n    comments(target: $target, id: $id, occurrenceDate: $occurrenceDate) {\n      id\n      body\n      createdAt\n      githubAuthor\n    }\n  }\n": typeof types.CommentsDocument,
    "\n  query CommentCounts($target: CommentTarget!, $ids: [String!]!) {\n    commentCounts(target: $target, ids: $ids) {\n      id\n      count\n    }\n  }\n": typeof types.CommentCountsDocument,
    "\n  mutation AddComment($target: CommentTarget!, $id: String!, $body: String!, $occurrenceDate: Date, $mail: MailLocationInput, $mailCopyId: ID) {\n    addComment(target: $target, id: $id, body: $body, occurrenceDate: $occurrenceDate, mail: $mail, mailCopyId: $mailCopyId) {\n      id\n    }\n  }\n": typeof types.AddCommentDocument,
    "\n  mutation UpdateComment($id: ID!, $body: String!) {\n    updateComment(id: $id, body: $body) {\n      id\n    }\n  }\n": typeof types.UpdateCommentDocument,
    "\n  mutation DeleteComment($id: ID!) {\n    deleteComment(id: $id)\n  }\n": typeof types.DeleteCommentDocument,
    "\n  fragment DeadTimeFields on DeadTime {\n    label\n    minutes\n    ringtone\n  }\n": typeof types.DeadTimeFieldsFragmentDoc,
    "\n  fragment CountdownFields on Countdown {\n    id\n    label\n    durationSeconds\n    endsAt\n    remainingSeconds\n    ringtone\n    workspaceId\n    taskId\n    routineId\n    eventId\n    listId\n    occurrenceDate\n    subject\n    path\n    linkLabel\n    createdAt\n  }\n": typeof types.CountdownFieldsFragmentDoc,
    "\n  query Countdowns {\n    countdowns {\n      ...CountdownFields\n    }\n  }\n": typeof types.CountdownsDocument,
    "\n  mutation StartCountdown($input: CountdownInput!) {\n    startCountdown(input: $input) {\n      ...CountdownFields\n    }\n  }\n": typeof types.StartCountdownDocument,
    "\n  mutation SetCountdownPaused($id: ID!, $paused: Boolean!) {\n    setCountdownPaused(id: $id, paused: $paused) {\n      id\n    }\n  }\n": typeof types.SetCountdownPausedDocument,
    "\n  mutation ExtendCountdown($id: ID!, $minutes: Int!) {\n    extendCountdown(id: $id, minutes: $minutes) {\n      id\n    }\n  }\n": typeof types.ExtendCountdownDocument,
    "\n  mutation RingCountdown($id: ID!) {\n    ringCountdown(id: $id)\n  }\n": typeof types.RingCountdownDocument,
    "\n  mutation CancelCountdown($id: ID!) {\n    cancelCountdown(id: $id)\n  }\n": typeof types.CancelCountdownDocument,
    "\n  fragment SavedCountdownFields on SavedCountdown {\n    id\n    label\n    color\n    iconUrl\n    position\n    archived\n    minutes\n    ringtone\n  }\n": typeof types.SavedCountdownFieldsFragmentDoc,
    "\n  query SavedCountdowns {\n    savedCountdowns {\n      ...SavedCountdownFields\n    }\n  }\n": typeof types.SavedCountdownsDocument,
    "\n  mutation CreateSavedCountdown($input: SavedCountdownInput!) {\n    createSavedCountdown(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateSavedCountdownDocument,
    "\n  mutation UpdateSavedCountdown($id: ID!, $input: SavedCountdownPatch!) {\n    updateSavedCountdown(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateSavedCountdownDocument,
    "\n  mutation DeleteSavedCountdown($id: ID!) {\n    deleteSavedCountdown(id: $id)\n  }\n": typeof types.DeleteSavedCountdownDocument,
    "\n  mutation SetSavedCountdownLinks($target: SavedCountdownTarget!, $id: ID!, $savedCountdownIds: [ID!]!) {\n    setSavedCountdownLinks(target: $target, id: $id, savedCountdownIds: $savedCountdownIds)\n  }\n": typeof types.SetSavedCountdownLinksDocument,
    "\n  query SprintTaskStatuses($today: Date!) {\n    sprintTaskStatuses(today: $today) {\n      sprintId\n      taskId\n      statusId\n      closed\n    }\n  }\n": typeof types.SprintTaskStatusesDocument,
    "\n  fragment DashboardChartFields on DashboardChart {\n    id\n    dashboardId\n    label\n    config\n    wide\n    position\n  }\n": typeof types.DashboardChartFieldsFragmentDoc,
    "\n  query Dashboards($section: DashboardSection!, $projectId: ID) {\n    dashboards(section: $section, projectId: $projectId) {\n      id\n      projectId\n      section\n      archived\n      label\n      position\n      charts {\n        ...DashboardChartFields\n      }\n    }\n  }\n": typeof types.DashboardsDocument,
    "\n  mutation CreateDashboard($label: String!, $projectId: ID, $section: DashboardSection!) {\n    createDashboard(label: $label, projectId: $projectId, section: $section) {\n      id\n    }\n  }\n": typeof types.CreateDashboardDocument,
    "\n  mutation RenameDashboard($id: ID!, $label: String!) {\n    renameDashboard(id: $id, label: $label) {\n      id\n    }\n  }\n": typeof types.RenameDashboardDocument,
    "\n  mutation DeleteDashboard($id: ID!) {\n    deleteDashboard(id: $id)\n  }\n": typeof types.DeleteDashboardDocument,
    "\n  mutation MoveDashboard($id: ID!, $index: Int!) {\n    moveDashboard(id: $id, index: $index)\n  }\n": typeof types.MoveDashboardDocument,
    "\n  mutation CreateDashboardChart($dashboardId: ID!, $input: DashboardChartInput!) {\n    createDashboardChart(dashboardId: $dashboardId, input: $input) {\n      id\n    }\n  }\n": typeof types.CreateDashboardChartDocument,
    "\n  mutation UpdateDashboardChart($id: ID!, $input: DashboardChartPatch!) {\n    updateDashboardChart(id: $id, input: $input) {\n      ...DashboardChartFields\n    }\n  }\n": typeof types.UpdateDashboardChartDocument,
    "\n  mutation DuplicateDashboardChart($id: ID!) {\n    duplicateDashboardChart(id: $id) {\n      ...DashboardChartFields\n    }\n  }\n": typeof types.DuplicateDashboardChartDocument,
    "\n  mutation TransferDashboardChart($id: ID!, $dashboardId: ID, $projectId: ID) {\n    transferDashboardChart(id: $id, dashboardId: $dashboardId, projectId: $projectId) {\n      id\n    }\n  }\n": typeof types.TransferDashboardChartDocument,
    "\n  mutation DeleteDashboardChart($id: ID!) {\n    deleteDashboardChart(id: $id)\n  }\n": typeof types.DeleteDashboardChartDocument,
    "\n  mutation MoveDashboardChart($id: ID!, $index: Int!) {\n    moveDashboardChart(id: $id, index: $index)\n  }\n": typeof types.MoveDashboardChartDocument,
    "\n  fragment LinkedDocumentFields on LinkedDocument {\n    id\n    source\n    kind\n    label\n    url\n    projectId\n    place\n  }\n": typeof types.LinkedDocumentFieldsFragmentDoc,
    "\n  query DocumentOptions {\n    documentOptions {\n      ...LinkedDocumentFields\n    }\n  }\n": typeof types.DocumentOptionsDocument,
    "\n  query Places {\n    places {\n      id\n      archived\n      label\n      address\n      parentId\n      lat\n      lon\n      path\n      color\n      iconUrl\n      position\n    }\n  }\n": typeof types.PlacesDocument,
    "\n  query SearchAddresses($text: String!, $near: GeoPointInput) {\n    searchAddresses(text: $text, near: $near) {\n      address\n      label\n      lat\n      lon\n    }\n  }\n": typeof types.SearchAddressesDocument,
    "\n  query ReverseAddress($point: GeoPointInput!) {\n    reverseAddress(point: $point) {\n      address\n      label\n      lat\n      lon\n    }\n  }\n": typeof types.ReverseAddressDocument,
    "\n  query TravelTime($from: GeoPointInput!, $to: GeoPointInput!, $mode: TravelMode!) {\n    travelTime(from: $from, to: $to, mode: $mode) {\n      seconds\n      meters\n    }\n  }\n": typeof types.TravelTimeDocument,
    "\n  mutation SavePlace($id: ID, $input: PlaceInput!) {\n    savePlace(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.SavePlaceDocument,
    "\n  mutation UpdatePlace($id: ID!, $input: PlacePatch!) {\n    updatePlace(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdatePlaceDocument,
    "\n  mutation MovePlace($id: ID!, $parentId: ID, $index: Int!) {\n    movePlace(id: $id, parentId: $parentId, index: $index)\n  }\n": typeof types.MovePlaceDocument,
    "\n  mutation DeletePlace($id: ID!) {\n    deletePlace(id: $id)\n  }\n": typeof types.DeletePlaceDocument,
    "\n  query GithubLogin {\n    githubLogin\n  }\n": typeof types.GithubLoginDocument,
    "\n  query GithubContributors {\n    githubContributors {\n      id\n      name\n      githubLogin\n    }\n  }\n": typeof types.GithubContributorsDocument,
    "\n  query GithubPendingCommentDeletions {\n    githubPendingCommentDeletions {\n      count\n      oldestAt\n      lastError\n      attempts\n    }\n  }\n": typeof types.GithubPendingCommentDeletionsDocument,
    "\n  query GithubBoard($url: String!) {\n    githubBoard(url: $url) {\n      id\n      title\n      url\n      fields {\n        id\n        name\n        dataType\n        iterationCount\n        issueField\n        options {\n          id\n          name\n        }\n      }\n      issueTypes {\n        id\n        name\n      }\n    }\n  }\n": typeof types.GithubBoardDocument,
    "\n  fragment GithubLinkFields on GithubProjectLink {\n    id\n    projectId\n    url\n    label\n    statusFieldId\n    priorityFieldId\n    iterationFieldId\n    startFieldId\n    endFieldId\n    effortFieldId\n    deadlineFieldId\n    timeSpentFieldId\n    typeSource\n    typeFieldId\n    statusOptions\n    priorityOptions\n    typeOptions\n    syncAssignees\n    syncLabels\n    repositoryName\n    pushExisting\n    writeIterations\n    iterationWriteRefusal\n    enabled\n    lastSyncAt\n    lastSyncError\n    lastSyncSummary\n    iterationWriteError\n    linkedTaskCount\n  }\n": typeof types.GithubLinkFieldsFragmentDoc,
    "\n  query GithubProjectLink($projectId: ID!) {\n    githubProjectLink(projectId: $projectId) {\n      ...GithubLinkFields\n    }\n  }\n": typeof types.GithubProjectLinkDocument,
    "\n  mutation SetGithubToken($token: String!) {\n    setGithubToken(token: $token)\n  }\n": typeof types.SetGithubTokenDocument,
    "\n  mutation RemoveGithubToken {\n    removeGithubToken\n  }\n": typeof types.RemoveGithubTokenDocument,
    "\n  mutation SaveGithubLink($projectId: ID!, $input: GithubLinkInput!) {\n    saveGithubLink(projectId: $projectId, input: $input) {\n      id\n    }\n  }\n": typeof types.SaveGithubLinkDocument,
    "\n  mutation UpdateGithubLink($projectId: ID!, $input: GithubLinkPatch!) {\n    updateGithubLink(projectId: $projectId, input: $input) {\n      ...GithubLinkFields\n    }\n  }\n": typeof types.UpdateGithubLinkDocument,
    "\n  mutation ResumeGithubIterations($projectId: ID!) {\n    resumeGithubIterations(projectId: $projectId)\n  }\n": typeof types.ResumeGithubIterationsDocument,
    "\n  mutation UnlinkGithubProject($projectId: ID!) {\n    unlinkGithubProject(projectId: $projectId)\n  }\n": typeof types.UnlinkGithubProjectDocument,
    "\n  mutation SyncGithubProject($projectId: ID!) {\n    syncGithubProject(projectId: $projectId) {\n      pulledNew\n      pushedNew\n      pulled\n      pushed\n      unlinked\n      failed\n      sprints\n      sprintsPushed\n      sprintsSkipped\n      sprintsBlocked\n      sprintsUnpaired\n      renumbered\n      comments\n    }\n  }\n": typeof types.SyncGithubProjectDocument,
    "\n  mutation SendTasksToGithub($ids: [ID!]!) {\n    sendTasksToGithub(ids: $ids) {\n      sent\n      errors\n    }\n  }\n": typeof types.SendTasksToGithubDocument,
    "\n  mutation SetContributorGithubLogin($id: ID!, $login: String) {\n    setContributorGithubLogin(id: $id, login: $login)\n  }\n": typeof types.SetContributorGithubLoginDocument,
    "\n  query Library {\n    documentFolders {\n      id\n      name\n      parentId\n    }\n    libraryDocuments {\n      id\n      folderId\n      kind\n      title\n      note\n      url\n      fileName\n      mimeType\n      size\n      updatedAt\n    }\n  }\n": typeof types.LibraryDocument,
    "\n  mutation CreateDocumentFolder($name: String!, $parentId: ID) {\n    createDocumentFolder(name: $name, parentId: $parentId)\n  }\n": typeof types.CreateDocumentFolderDocument,
    "\n  mutation RenameDocumentFolder($id: ID!, $name: String!) {\n    renameDocumentFolder(id: $id, name: $name)\n  }\n": typeof types.RenameDocumentFolderDocument,
    "\n  mutation MoveDocumentFolder($id: ID!, $parentId: ID) {\n    moveDocumentFolder(id: $id, parentId: $parentId)\n  }\n": typeof types.MoveDocumentFolderDocument,
    "\n  mutation DeleteDocumentFolder($id: ID!) {\n    deleteDocumentFolder(id: $id)\n  }\n": typeof types.DeleteDocumentFolderDocument,
    "\n  mutation AddLibraryFiles($folderId: ID, $files: [File!]!) {\n    addLibraryFiles(folderId: $folderId, files: $files)\n  }\n": typeof types.AddLibraryFilesDocument,
    "\n  mutation AddLibraryLink($folderId: ID, $title: String!, $url: String!, $note: String) {\n    addLibraryLink(folderId: $folderId, title: $title, url: $url, note: $note)\n  }\n": typeof types.AddLibraryLinkDocument,
    "\n  mutation UpdateLibraryDocument($id: ID!, $title: String!, $url: String, $note: String, $file: File) {\n    updateLibraryDocument(id: $id, title: $title, url: $url, note: $note, file: $file)\n  }\n": typeof types.UpdateLibraryDocumentDocument,
    "\n  mutation MoveLibraryDocuments($ids: [ID!]!, $folderId: ID) {\n    moveLibraryDocuments(ids: $ids, folderId: $folderId)\n  }\n": typeof types.MoveLibraryDocumentsDocument,
    "\n  mutation ReorderDocumentFolder($id: ID!, $parentId: ID, $index: Int!) {\n    reorderDocumentFolder(id: $id, parentId: $parentId, index: $index)\n  }\n": typeof types.ReorderDocumentFolderDocument,
    "\n  mutation ReorderLibraryDocument($id: ID!, $folderId: ID, $index: Int!) {\n    reorderLibraryDocument(id: $id, folderId: $folderId, index: $index)\n  }\n": typeof types.ReorderLibraryDocumentDocument,
    "\n  mutation DeleteLibraryDocuments($ids: [ID!]!) {\n    deleteLibraryDocuments(ids: $ids)\n  }\n": typeof types.DeleteLibraryDocumentsDocument,
    "\n  query Lists($projectId: ID) {\n    lists(projectId: $projectId) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      position\n      createdAt\n      updatedAt\n      usedBy\n      containedBy\n      items {\n        id\n        productId\n        childListId\n        multiplier\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        storeId\n        url\n        perishable\n        storageId\n        memberIds\n        relationIds\n        optional\n        position\n      }\n    }\n  }\n": typeof types.ListsDocument,
    "\n  query List($id: ID!) {\n    list(id: $id) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      savedCountdownIds\n      usedBy\n      containedBy\n      updatedAt\n      items {\n        id\n        productId\n        childListId\n        multiplier\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        storeId\n        url\n        perishable\n        storageId\n        memberIds\n        relationIds\n        optional\n        position\n      }\n    }\n  }\n": typeof types.ListDocument,
    "\n  query ListLinks($routineId: ID, $eventId: ID, $taskId: ID) {\n    listLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId) {\n      id\n      listId\n      multiplier\n    }\n  }\n": typeof types.ListLinksDocument,
    "\n  query Checklist($routineId: ID, $eventId: ID, $taskId: ID, $occurrenceDate: Date) {\n    checklist(routineId: $routineId, eventId: $eventId, taskId: $taskId, occurrenceDate: $occurrenceDate) {\n      id\n      routineId\n      eventId\n      taskId\n      occurrenceDate\n      items {\n        id\n        productId\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        checkedAt\n        position\n        sources {\n          id\n          listId\n          label\n          quantity\n        }\n      }\n    }\n  }\n": typeof types.ChecklistDocument,
    "\n  mutation CreateList($input: ListInput!, $draft: Boolean) {\n    createList(input: $input, draft: $draft) {\n      id\n    }\n  }\n": typeof types.CreateListDocument,
    "\n  mutation UpdateList($id: ID!, $input: ListPatch!) {\n    updateList(id: $id, input: $input) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      updatedAt\n    }\n  }\n": typeof types.UpdateListDocument,
    "\n  mutation AddListItem($listId: ID!, $input: ListItemInput!) {\n    addListItem(listId: $listId, input: $input) {\n      id\n    }\n  }\n": typeof types.AddListItemDocument,
    "\n  mutation AddListProducts($listId: ID!, $productIds: [ID!]!) {\n    addListProducts(listId: $listId, productIds: $productIds) {\n      id\n    }\n  }\n": typeof types.AddListProductsDocument,
    "\n  mutation AddListChild($listId: ID!, $childListId: ID!, $multiplier: Float!) {\n    addListChild(listId: $listId, childListId: $childListId, multiplier: $multiplier) {\n      id\n    }\n  }\n": typeof types.AddListChildDocument,
    "\n  mutation SetListChildMultiplier($id: ID!, $multiplier: Float!) {\n    setListChildMultiplier(id: $id, multiplier: $multiplier)\n  }\n": typeof types.SetListChildMultiplierDocument,
    "\n  mutation UpdateListItem($id: ID!, $input: ListItemPatch!) {\n    updateListItem(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateListItemDocument,
    "\n  mutation DeleteListItems($ids: [ID!]!) {\n    deleteListItems(ids: $ids)\n  }\n": typeof types.DeleteListItemsDocument,
    "\n  mutation UseList($id: ID!, $multiplier: Float!) {\n    useList(id: $id, multiplier: $multiplier) {\n      taken\n      short\n    }\n  }\n": typeof types.UseListDocument,
    "\n  mutation DuplicateList($id: ID!) {\n    duplicateList(id: $id) {\n      id\n    }\n  }\n": typeof types.DuplicateListDocument,
    "\n  mutation DeleteList($id: ID!) {\n    deleteList(id: $id)\n  }\n": typeof types.DeleteListDocument,
    "\n  mutation AddListToShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!, $multiplier: Float!) {\n    addListToShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId, multiplier: $multiplier) {\n      added\n      covered\n    }\n  }\n": typeof types.AddListToShoppingListDocument,
    "\n  mutation RemoveListFromShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!) {\n    removeListFromShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId)\n  }\n": typeof types.RemoveListFromShoppingListDocument,
    "\n  mutation SetListLinks($routineId: ID, $eventId: ID, $taskId: ID, $links: [ListLinkInput!]!) {\n    setListLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId, links: $links)\n  }\n": typeof types.SetListLinksDocument,
    "\n  mutation ResetChecklist($id: ID!) {\n    resetChecklist(id: $id) {\n      id\n    }\n  }\n": typeof types.ResetChecklistDocument,
    "\n  mutation AddListToChecklist($id: ID!, $listId: ID!, $multiplier: Float!) {\n    addListToChecklist(id: $id, listId: $listId, multiplier: $multiplier)\n  }\n": typeof types.AddListToChecklistDocument,
    "\n  mutation AddChecklistItem($checklistId: ID!, $input: ListItemInput!) {\n    addChecklistItem(checklistId: $checklistId, input: $input) {\n      id\n    }\n  }\n": typeof types.AddChecklistItemDocument,
    "\n  mutation UpdateChecklistItem($id: ID!, $input: ListItemPatch!) {\n    updateChecklistItem(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateChecklistItemDocument,
    "\n  mutation SetChecklistItemsChecked($ids: [ID!]!, $checked: Boolean!) {\n    setChecklistItemsChecked(ids: $ids, checked: $checked)\n  }\n": typeof types.SetChecklistItemsCheckedDocument,
    "\n  mutation DeleteChecklistItem($id: ID!) {\n    deleteChecklistItem(id: $id)\n  }\n": typeof types.DeleteChecklistItemDocument,
    "\n  fragment MailAccountFields on MailAccount {\n    id\n    archived\n    label\n    email\n    displayName\n    imapHost\n    imapPort\n    imapSecure\n    imapUser\n    smtpHost\n    smtpPort\n    smtpSecure\n    smtpUser\n    saveSent\n    signature\n  }\n": typeof types.MailAccountFieldsFragmentDoc,
    "\n  fragment MailViewFields on MailView {\n    accountId\n    folder\n    uid\n    labelIds\n    done\n    messageId\n    inReplyTo\n    references\n    subject\n    from {\n      name\n      address\n    }\n    to {\n      name\n      address\n    }\n    cc {\n      name\n      address\n    }\n    replyTo {\n      name\n      address\n    }\n    date\n    html\n    text\n    attachments {\n      index\n      filename\n      contentType\n      size\n      inline\n    }\n    linkedProjectIds\n  }\n": typeof types.MailViewFieldsFragmentDoc,
    "\n  fragment LinkedMailFields on LinkedMail {\n    id\n    projectId\n    accountId\n    messageId\n    inReplyTo\n    references\n    subject\n    from {\n      name\n      address\n    }\n    to {\n      name\n      address\n    }\n    cc {\n      name\n      address\n    }\n    date\n    html\n    text\n    sent\n    attachments {\n      id\n      filename\n      size\n      inline\n      url\n    }\n  }\n": typeof types.LinkedMailFieldsFragmentDoc,
    "\n  query MailAccounts {\n    mailAccounts {\n      ...MailAccountFields\n    }\n  }\n": typeof types.MailAccountsDocument,
    "\n  query MailFolders($accountId: ID!) {\n    mailFolders(accountId: $accountId) {\n      path\n      name\n      specialUse\n      unseen\n      depth\n      parent\n      todo\n    }\n  }\n": typeof types.MailFoldersDocument,
    "\n  query MailMessages($accountId: ID!, $folder: String!, $page: Int!, $search: String, $unread: Boolean, $state: String, $sort: String, $ascending: Boolean) {\n    mailMessages(accountId: $accountId, folder: $folder, page: $page, search: $search, unread: $unread, state: $state, sort: $sort, ascending: $ascending) {\n      total\n      pageSize\n      messages {\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n": typeof types.MailMessagesDocument,
    "\n  query MailMessage($accountId: ID!, $folder: String!, $uid: Int!) {\n    mailMessage(accountId: $accountId, folder: $folder, uid: $uid) {\n      ...MailViewFields\n    }\n  }\n": typeof types.MailMessageDocument,
    "\n  query UnreadMailCount {\n    unreadMailCount\n  }\n": typeof types.UnreadMailCountDocument,
    "\n  query TodoMailCount {\n    todoMailCount\n  }\n": typeof types.TodoMailCountDocument,
    "\n  query ProjectMails($projectId: ID!) {\n    projectMails(projectId: $projectId) {\n      ...LinkedMailFields\n    }\n  }\n": typeof types.ProjectMailsDocument,
    "\n  query KeptProjectMails($projectId: ID!) {\n    keptProjectMails(projectId: $projectId)\n  }\n": typeof types.KeptProjectMailsDocument,
    "\n  mutation TestMailAccount($input: MailAccountInput!, $id: ID) {\n    testMailAccount(input: $input, id: $id)\n  }\n": typeof types.TestMailAccountDocument,
    "\n  mutation CreateMailAccount($input: MailAccountInput!) {\n    createMailAccount(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateMailAccountDocument,
    "\n  mutation UpdateMailAccount($id: ID!, $input: MailAccountPatch!) {\n    updateMailAccount(id: $id, input: $input) {\n      ...MailAccountFields\n    }\n  }\n": typeof types.UpdateMailAccountDocument,
    "\n  mutation SetMailSignature($id: ID!, $signature: String!) {\n    setMailSignature(id: $id, signature: $signature) {\n      ...MailAccountFields\n    }\n  }\n": typeof types.SetMailSignatureDocument,
    "\n  mutation DeleteMailAccount($id: ID!) {\n    deleteMailAccount(id: $id)\n  }\n": typeof types.DeleteMailAccountDocument,
    "\n  mutation MoveMailAccount($id: ID!, $index: Int!) {\n    moveMailAccount(id: $id, index: $index)\n  }\n": typeof types.MoveMailAccountDocument,
    "\n  mutation SetMailSeen($accountId: ID!, $folder: String!, $uids: [Int!]!, $seen: Boolean!) {\n    setMailSeen(accountId: $accountId, folder: $folder, uids: $uids, seen: $seen)\n  }\n": typeof types.SetMailSeenDocument,
    "\n  mutation DeleteMails($accountId: ID!, $folder: String!, $uids: [Int!]!) {\n    deleteMails(accountId: $accountId, folder: $folder, uids: $uids) {\n      count\n      uids\n      uidValidity\n      messageIds\n    }\n  }\n": typeof types.DeleteMailsDocument,
    "\n  mutation RestoreMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $uidValidity: String, $messageIds: [String!]!) {\n    restoreMails(accountId: $accountId, folder: $folder, uids: $uids, uidValidity: $uidValidity, messageIds: $messageIds)\n  }\n": typeof types.RestoreMailsDocument,
    "\n  query MailDeletion($accountId: ID!, $folder: String!, $uids: [Int!]!) {\n    mailDeletion(accountId: $accountId, folder: $folder, uids: $uids) {\n      forGood\n      lostComments\n    }\n  }\n": typeof types.MailDeletionDocument,
    "\n  query MailFolderLostComments($accountId: ID!, $path: String!) {\n    mailFolderLostComments(accountId: $accountId, path: $path)\n  }\n": typeof types.MailFolderLostCommentsDocument,
    "\n  mutation LinkMail($accountId: ID!, $folder: String!, $uid: Int!, $projectId: ID!) {\n    linkMail(accountId: $accountId, folder: $folder, uid: $uid, projectId: $projectId) {\n      id\n    }\n  }\n": typeof types.LinkMailDocument,
    "\n  mutation UnlinkMail($id: ID!) {\n    unlinkMail(id: $id)\n  }\n": typeof types.UnlinkMailDocument,
    "\n  query MailDraft($accountId: ID!, $folder: String!, $uid: Int!) {\n    mailDraft(accountId: $accountId, folder: $folder, uid: $uid) {\n      accountId\n      folder\n      uid\n      to {\n        address\n      }\n      cc {\n        address\n      }\n      bcc {\n        address\n      }\n      subject\n      html\n      text\n      inReplyTo\n      references\n      projectId\n      attachments {\n        index\n        filename\n        size\n        inline\n      }\n    }\n  }\n": typeof types.MailDraftDocument,
    "\n  mutation SaveMailDraft($input: SaveMailDraftInput!) {\n    saveMailDraft(input: $input) {\n      accountId\n      folder\n      uid\n      attachments {\n        index\n        filename\n        size\n        inline\n      }\n    }\n  }\n": typeof types.SaveMailDraftDocument,
    "\n  mutation DeleteMailDraft($location: MailLocationInput!) {\n    deleteMailDraft(location: $location)\n  }\n": typeof types.DeleteMailDraftDocument,
    "\n  mutation SendMail($input: SendMailInput!) {\n    sendMail(input: $input)\n  }\n": typeof types.SendMailDocument,
    "\n  query MailLabels {\n    mailLabels {\n      ...MailLabelFields\n    }\n  }\n": typeof types.MailLabelsDocument,
    "\n  fragment MailLabelFields on MailLabel {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n": typeof types.MailLabelFieldsFragmentDoc,
    "\n  query ScheduledMails {\n    scheduledMails {\n      id\n      accountId\n      sendAt\n      subject\n      to\n      status\n      error\n    }\n  }\n": typeof types.ScheduledMailsDocument,
    "\n  mutation MarkMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $labelId: ID, $on: Boolean, $done: Boolean) {\n    markMails(accountId: $accountId, folder: $folder, uids: $uids, labelId: $labelId, on: $on, done: $done)\n  }\n": typeof types.MarkMailsDocument,
    "\n  mutation ReportMailSpam($accountId: ID!, $folder: String!, $uids: [Int!]!, $spam: Boolean!) {\n    reportMailSpam(accountId: $accountId, folder: $folder, uids: $uids, spam: $spam)\n  }\n": typeof types.ReportMailSpamDocument,
    "\n  mutation MoveMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $target: String!) {\n    moveMails(accountId: $accountId, folder: $folder, uids: $uids, target: $target)\n  }\n": typeof types.MoveMailsDocument,
    "\n  mutation CreateMailFolder($accountId: ID!, $parent: String, $name: String!) {\n    createMailFolder(accountId: $accountId, parent: $parent, name: $name)\n  }\n": typeof types.CreateMailFolderDocument,
    "\n  mutation RenameMailFolder($accountId: ID!, $path: String!, $name: String!) {\n    renameMailFolder(accountId: $accountId, path: $path, name: $name)\n  }\n": typeof types.RenameMailFolderDocument,
    "\n  mutation DeleteMailFolder($accountId: ID!, $path: String!) {\n    deleteMailFolder(accountId: $accountId, path: $path)\n  }\n": typeof types.DeleteMailFolderDocument,
    "\n  mutation CreateMailLabel($input: LabelColorInput!) {\n    createMailLabel(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateMailLabelDocument,
    "\n  mutation UpdateMailLabel($id: ID!, $input: LabelColorPatch!) {\n    updateMailLabel(id: $id, input: $input) {\n      ...MailLabelFields\n    }\n  }\n": typeof types.UpdateMailLabelDocument,
    "\n  mutation DeleteMailLabel($id: ID!) {\n    deleteMailLabel(id: $id)\n  }\n": typeof types.DeleteMailLabelDocument,
    "\n  mutation ScheduleMail($input: SendMailInput!, $sendAt: DateTime!) {\n    scheduleMail(input: $input, sendAt: $sendAt) {\n      id\n    }\n  }\n": typeof types.ScheduleMailDocument,
    "\n  mutation SendScheduledMail($id: ID!) {\n    sendScheduledMail(id: $id)\n  }\n": typeof types.SendScheduledMailDocument,
    "\n  mutation CancelScheduledMail($id: ID!) {\n    cancelScheduledMail(id: $id)\n  }\n": typeof types.CancelScheduledMailDocument,
    "\n  fragment MailSearchFields on MailSearch {\n    id\n    label\n    criteria\n    position\n  }\n": typeof types.MailSearchFieldsFragmentDoc,
    "\n  query MailSearches {\n    mailSearches {\n      ...MailSearchFields\n    }\n  }\n": typeof types.MailSearchesDocument,
    "\n  query MailSearchResults($id: ID!, $page: Int!) {\n    mailSearchResults(id: $id, page: $page) {\n      total\n      pageSize\n      messages {\n        accountId\n        folder\n        folderName\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n": typeof types.MailSearchResultsDocument,
    "\n  query MailAdvancedSearch($criteria: JSON!, $page: Int!, $sort: String, $ascending: Boolean) {\n    mailAdvancedSearch(criteria: $criteria, page: $page, sort: $sort, ascending: $ascending) {\n      total\n      pageSize\n      messages {\n        accountId\n        folder\n        folderName\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n": typeof types.MailAdvancedSearchDocument,
    "\n  mutation MoveMailFolder($accountId: ID!, $path: String!, $parent: String) {\n    moveMailFolder(accountId: $accountId, path: $path, parent: $parent)\n  }\n": typeof types.MoveMailFolderDocument,
    "\n  mutation CreateMailSearch($input: MailSearchInput!) {\n    createMailSearch(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateMailSearchDocument,
    "\n  mutation UpdateMailSearch($id: ID!, $input: MailSearchPatch!) {\n    updateMailSearch(id: $id, input: $input) {\n      ...MailSearchFields\n    }\n  }\n": typeof types.UpdateMailSearchDocument,
    "\n  mutation DeleteMailSearch($id: ID!) {\n    deleteMailSearch(id: $id)\n  }\n": typeof types.DeleteMailSearchDocument,
    "\n  query WatchedMailAccounts {\n    mailAccounts {\n      id\n      archived\n    }\n  }\n": typeof types.WatchedMailAccountsDocument,
    "\n  query WatchedUnreadMails($accountId: ID!) {\n    mailMessages(accountId: $accountId, folder: \"INBOX\", page: 0, unread: true) {\n      messages {\n        uid\n        subject\n        from {\n          name\n          address\n        }\n      }\n    }\n  }\n": typeof types.WatchedUnreadMailsDocument,
    "\n  fragment MyDaySettingsFields on MyDaySettings {\n    tasks\n    routines\n    schedules\n    deliveries\n    hiddenCalendarIds\n    hiddenScheduleIds\n    filters\n    blockFields\n  }\n": typeof types.MyDaySettingsFieldsFragmentDoc,
    "\n  query MyDaySettings {\n    myDaySettings {\n      ...MyDaySettingsFields\n    }\n  }\n": typeof types.MyDaySettingsDocument,
    "\n  mutation UpdateMyDaySettings($input: MyDaySettingsPatch!) {\n    updateMyDaySettings(input: $input) {\n      ...MyDaySettingsFields\n    }\n  }\n": typeof types.UpdateMyDaySettingsDocument,
    "\n  fragment ContributorFields on Contributor {\n    id\n    archived\n    name\n    handle\n    avatarUrl\n    isMe\n    projectIds\n    link\n    relationId\n    contactId\n    linkName\n    birthDate\n    birthdayReminders {\n      ...ReminderFields\n    }\n    emails\n    phones\n    keptDetails\n  }\n": typeof types.ContributorFieldsFragmentDoc,
    "\n  mutation CreateContributor($input: ContributorInput!, $confirmLoss: Boolean) {\n    createContributor(input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n": typeof types.CreateContributorDocument,
    "\n  mutation UpdateContributor($id: ID!, $input: ContributorUpdateInput!, $confirmLoss: Boolean) {\n    updateContributor(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n": typeof types.UpdateContributorDocument,
    "\n  mutation SetProjectContributors($projectId: ID!, $contributorIds: [ID!]!) {\n    setProjectContributors(projectId: $projectId, contributorIds: $contributorIds)\n  }\n": typeof types.SetProjectContributorsDocument,
    "\n  mutation DeleteContributor($id: ID!, $confirmLoss: Boolean) {\n    deleteContributor(id: $id, confirmLoss: $confirmLoss)\n  }\n": typeof types.DeleteContributorDocument,
    "\n  fragment ClientFields on Client {\n    id\n    name\n    iconUrl\n    color\n    position\n    favorite\n    archived\n  }\n": typeof types.ClientFieldsFragmentDoc,
    "\n  fragment ProjectStatusFields on ProjectStatus {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n": typeof types.ProjectStatusFieldsFragmentDoc,
    "\n  fragment ProjectFields on Project {\n    id\n    label\n    clientId\n    parentId\n    iconUrl\n    description\n    statusId\n    startDate\n    endDate\n    color\n    position\n    favorite\n    archived\n    categories {\n      ...CategoryFields\n    }\n  }\n": typeof types.ProjectFieldsFragmentDoc,
    "\n  query ProjectTree {\n    clients {\n      ...ClientFields\n    }\n    projects {\n      ...ProjectFields\n    }\n    projectCategories: categories {\n      ...CategoryFields\n    }\n    projectStatuses {\n      ...ProjectStatusFields\n    }\n  }\n": typeof types.ProjectTreeDocument,
    "\n  mutation CreateClient($input: ClientInput!) {\n    createClient(input: $input) {\n      ...ClientFields\n    }\n  }\n": typeof types.CreateClientDocument,
    "\n  mutation UpdateClient($id: ID!, $input: ClientUpdateInput!) {\n    updateClient(id: $id, input: $input) {\n      ...ClientFields\n    }\n  }\n": typeof types.UpdateClientDocument,
    "\n  mutation SetClientFavorite($id: ID!, $favorite: Boolean!) {\n    setClientFavorite(id: $id, favorite: $favorite) {\n      ...ClientFields\n    }\n  }\n": typeof types.SetClientFavoriteDocument,
    "\n  mutation SetClientArchived($id: ID!, $archived: Boolean!) {\n    setClientArchived(id: $id, archived: $archived) {\n      ...ClientFields\n    }\n  }\n": typeof types.SetClientArchivedDocument,
    "\n  mutation DeleteClient($id: ID!, $deleteProjects: Boolean!) {\n    deleteClient(id: $id, deleteProjects: $deleteProjects)\n  }\n": typeof types.DeleteClientDocument,
    "\n  mutation MoveClient($id: ID!, $index: Int!) {\n    moveClient(id: $id, index: $index)\n  }\n": typeof types.MoveClientDocument,
    "\n  mutation CreateProject($input: ProjectInput!) {\n    createProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n": typeof types.CreateProjectDocument,
    "\n  mutation UpdateProject($id: ID!, $input: ProjectUpdateInput!) {\n    updateProject(id: $id, input: $input) {\n      ...ProjectFields\n    }\n  }\n": typeof types.UpdateProjectDocument,
    "\n  mutation SetProjectFavorite($id: ID!, $favorite: Boolean!) {\n    setProjectFavorite(id: $id, favorite: $favorite) {\n      ...ProjectFields\n    }\n  }\n": typeof types.SetProjectFavoriteDocument,
    "\n  mutation SetProjectArchived($id: ID!, $archived: Boolean!) {\n    setProjectArchived(id: $id, archived: $archived) {\n      ...ProjectFields\n    }\n  }\n": typeof types.SetProjectArchivedDocument,
    "\n  mutation DeleteProject($id: ID!) {\n    deleteProject(id: $id)\n  }\n": typeof types.DeleteProjectDocument,
    "\n  fragment ProjectLossesFields on ProjectLosses {\n    milestones\n    sprints\n    githubLinks\n    views\n    dashboards\n    resources\n    mails\n    mailSearches\n    times\n    comments\n    tasks\n    keptTimes\n    routines\n    events\n    alarms\n    lists\n    shoppingLists\n    shoppingOrders\n    documents\n    treasuryEntries\n    scheduledMails\n  }\n": typeof types.ProjectLossesFieldsFragmentDoc,
    "\n  query ProjectDeletionLosses($id: ID!) {\n    projectDeletionLosses(id: $id) {\n      ...ProjectLossesFields\n    }\n  }\n": typeof types.ProjectDeletionLossesDocument,
    "\n  query ClientProjectsLosses($id: ID!) {\n    clientProjectsLosses(id: $id) {\n      ...ProjectLossesFields\n    }\n  }\n": typeof types.ClientProjectsLossesDocument,
    "\n  query ClientDocumentCount($id: ID!) {\n    client(id: $id) {\n      id\n      documentCount\n    }\n  }\n": typeof types.ClientDocumentCountDocument,
    "\n  mutation MoveProject($id: ID!, $parentId: ID, $clientId: ID, $index: Int!) {\n    moveProject(id: $id, parentId: $parentId, clientId: $clientId, index: $index) {\n      id\n    }\n  }\n": typeof types.MoveProjectDocument,
    "\n  mutation CreateProjectStatus($input: LabelColorInput!) {\n    createProjectStatus(input: $input) {\n      ...ProjectStatusFields\n    }\n  }\n": typeof types.CreateProjectStatusDocument,
    "\n  mutation UpdateProjectStatus($id: ID!, $input: LabelColorPatch!) {\n    updateProjectStatus(id: $id, input: $input) {\n      ...ProjectStatusFields\n    }\n  }\n": typeof types.UpdateProjectStatusDocument,
    "\n  mutation DeleteProjectStatus($id: ID!) {\n    deleteProjectStatus(id: $id)\n  }\n": typeof types.DeleteProjectStatusDocument,
    "\n  fragment RoutineFields on Routine {\n    id\n    label\n    description\n    categoryIds\n    priorityId\n    typeId\n    parentId\n    startDate\n    recurrence\n    fromTime\n    dueTime\n    slotCondition\n    moments\n    reminders {\n      ...ReminderFields\n    }\n    deadTimes {\n      ...DeadTimeFields\n    }\n    savedCountdownIds\n    reminderOccurrences {\n      date\n      dueDate\n      day\n      firstDay\n      slots {\n        slot\n        fromTime\n        dueTime\n        endDays\n      }\n      openingSlots {\n        slot\n        fromTime\n        dueTime\n        endDays\n      }\n    }\n    cases\n    exceptions\n    done\n    hasSubRoutines\n    slots {\n      ...OccurrenceSlotFields\n    }\n    windowFrom\n    windowTo\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    travelBefore\n    travelAfter\n    projectId\n    position\n    archived\n    draft\n    draftByCascade\n    assigneeIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    libraryDocumentIds\n    projectResourceIds\n    requiredIds\n    relatedIds\n    currentDate\n    currentDueDate\n    currentLateFrom\n    currentRuleDueDate\n    firstDate\n    nextDate\n    nextDueDate\n    nextRuleDueDate\n    doneDates\n    lastDoneAt\n    trackedSeconds\n    opensOn\n    inheritedFields\n    inheritance {\n      ...FieldOriginFields\n    }\n    effective {\n      projectId\n      assigneeIds\n      beneficiaryIds\n      beneficiaryRelationIds\n      categoryIds\n      priorityId\n      slotCondition\n      opensOn\n      location\n      locationLat\n      locationLon\n      startDate\n      recurrence\n      cases\n      moments\n      exceptions\n    }\n  }\n": typeof types.RoutineFieldsFragmentDoc,
    "\n  query RoutinesData {\n    routineCategories: categories {\n      ...CategoryFields\n    }\n    routines {\n      ...RoutineFields\n    }\n  }\n": typeof types.RoutinesDataDocument,
    "\n  mutation CopySubRoutines($fromId: ID!, $toId: ID!) {\n    copySubRoutines(fromId: $fromId, toId: $toId) {\n      id\n    }\n  }\n": typeof types.CopySubRoutinesDocument,
    "\n  mutation ConvertTaskToRoutine($id: ID!, $confirm: Boolean) {\n    convertTaskToRoutine(id: $id, confirm: $confirm) {\n      ...RoutineFields\n    }\n  }\n": typeof types.ConvertTaskToRoutineDocument,
    "\n  mutation ConvertRoutineToTask($id: ID!, $confirm: Boolean) {\n    convertRoutineToTask(id: $id, confirm: $confirm) {\n      id\n    }\n  }\n": typeof types.ConvertRoutineToTaskDocument,
    "\n  mutation CreateRoutine($input: RoutineInput!, $copyOf: ID, $draft: Boolean) {\n    createRoutine(input: $input, copyOf: $copyOf, draft: $draft) {\n      id\n    }\n  }\n": typeof types.CreateRoutineDocument,
    "\n  mutation UpdateRoutine($id: ID!, $input: RoutineInput!, $restoring: Boolean, $confirmLoss: Boolean, $restoredExceptions: [String!], $draftByCascade: Boolean) {\n    updateRoutine(id: $id, input: $input, restoring: $restoring, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions, draftByCascade: $draftByCascade) {\n      removedLinks\n    }\n  }\n": typeof types.UpdateRoutineDocument,
    "\n  mutation PatchRoutine($id: ID!, $input: RoutinePatch!, $confirmLoss: Boolean, $restoredExceptions: [String!]) {\n    patchRoutine(id: $id, input: $input, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions) {\n      removedLinks\n      routines {\n        ...RoutineFields\n      }\n    }\n  }\n": typeof types.PatchRoutineDocument,
    "\n  mutation MoveRoutine($id: ID!, $beforeId: ID, $parentId: ID, $categoryIds: [ID!], $confirmLoss: Boolean) {\n    moveRoutine(id: $id, beforeId: $beforeId, parentId: $parentId, categoryIds: $categoryIds, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": typeof types.MoveRoutineDocument,
    "\n  mutation BulkUpdateRoutines($ids: [ID!]!, $changes: RoutineBulkChanges!, $confirmLoss: Boolean) {\n    bulkUpdateRoutines(ids: $ids, changes: $changes, confirmLoss: $confirmLoss) {\n      removedLinks\n    }\n  }\n": typeof types.BulkUpdateRoutinesDocument,
    "\n  mutation BulkSetRoutinesArchived($ids: [ID!]!, $archived: Boolean!) {\n    bulkSetRoutinesArchived(ids: $ids, archived: $archived)\n  }\n": typeof types.BulkSetRoutinesArchivedDocument,
    "\n  mutation BulkSetRoutinesDone($ids: [ID!]!, $done: Boolean!, $doneOn: Date, $dates: [Date!], $ticks: [RoutineSlotTick!]) {\n    bulkSetRoutinesDone(ids: $ids, done: $done, doneOn: $doneOn, dates: $dates, ticks: $ticks)\n  }\n": typeof types.BulkSetRoutinesDoneDocument,
    "\n  mutation BulkDeleteRoutines($ids: [ID!]!, $deleteSubRoutines: Boolean!) {\n    bulkDeleteRoutines(ids: $ids, deleteSubRoutines: $deleteSubRoutines)\n  }\n": typeof types.BulkDeleteRoutinesDocument,
    "\n  mutation SetRoutineDone($id: ID!, $done: Boolean!, $date: Date, $slot: Int, $doneAt: DateTime) {\n    setRoutineDone(id: $id, done: $done, date: $date, slot: $slot, doneAt: $doneAt)\n  }\n": typeof types.SetRoutineDoneDocument,
    "\n  mutation MoveRoutineOccurrence($id: ID!, $date: Date!, $to: Date!, $times: JSON, $sameDay: RoutineSameDayChoice) {\n    moveRoutineOccurrence(id: $id, date: $date, to: $to, times: $times, sameDay: $sameDay)\n  }\n": typeof types.MoveRoutineOccurrenceDocument,
    "\n  mutation ChangeRoutineOccurrence(\n    $id: ID!\n    $date: Date!\n    $scope: CalendarEventScope!\n    $to: Date!\n    $slot: Int!\n    $fromTime: String\n    $dueTime: String\n    $at: String\n    $confirmLoss: Boolean\n    $sameDay: RoutineSameDayChoice\n    $movedRule: JSON\n  ) {\n    changeRoutineOccurrence(\n      id: $id\n      date: $date\n      scope: $scope\n      to: $to\n      slot: $slot\n      fromTime: $fromTime\n      dueTime: $dueTime\n      at: $at\n      confirmLoss: $confirmLoss\n      sameDay: $sameDay\n      movedRule: $movedRule\n    ) {\n      date\n      slot\n    }\n  }\n": typeof types.ChangeRoutineOccurrenceDocument,
    "\n  mutation DeleteRoutineOccurrence($id: ID!, $date: Date!, $scope: CalendarEventScope!) {\n    deleteRoutineOccurrence(id: $id, date: $date, scope: $scope) {\n      comments {\n        body\n        createdAt\n        updatedAt\n      }\n    }\n  }\n": typeof types.DeleteRoutineOccurrenceDocument,
    "\n  mutation RemoveRoutineException($id: ID!, $from: Date!, $comments: [CommentSnapshotInput!], $undo: Boolean, $to: Date) {\n    removeRoutineException(id: $id, from: $from, comments: $comments, undo: $undo, to: $to) {\n      id\n    }\n  }\n": typeof types.RemoveRoutineExceptionDocument,
    "\n  query RoutineOccurrenceDays($routineId: ID!, $from: Date!, $to: Date!) {\n    routineOccurrenceDays(routineId: $routineId, from: $from, to: $to)\n  }\n": typeof types.RoutineOccurrenceDaysDocument,
    "\n  query RoutineOccurrences($from: Date!, $to: Date!, $doneInPeriod: Boolean, $dayList: Boolean) {\n    routineOccurrences(from: $from, to: $to, doneInPeriod: $doneInPeriod, dayList: $dayList) {\n      routineId\n      date\n      dueDate\n      ruleDueDate\n      startDate\n      lastDate\n      lateFrom\n      shownDate\n      movedFrom\n      cancelled\n      reason\n      archived\n      slots {\n        ...OccurrenceSlotFields\n      }\n      days {\n        date\n        slots {\n          ...OccurrenceSlotFields\n        }\n      }\n    }\n  }\n\n  fragment OccurrenceSlotFields on RoutineSlot {\n    index\n    fromTime\n    dueTime\n    optional\n    done\n    doneAt\n    windows\n    possible\n    endDays\n    endTime\n    duration\n    at\n    windowsOn\n  }\n": typeof types.RoutineOccurrencesDocument,
    "\n  fragment ShoppingProductFields on ShoppingProduct {\n    id\n    archived\n    label\n    categoryId\n    storeId\n    url\n    note\n    unitId\n    unit\n    unitPrice\n    perishable\n    storageId\n    renewal\n    missing\n    stockThreshold\n    lastPurchasedAt\n    lastPrice\n    memberIds\n    relationIds\n    stockTracked\n    consumable\n    autoStock\n    stockLocationId\n    updatedAt\n  }\n": typeof types.ShoppingProductFieldsFragmentDoc,
    "\n  fragment ShoppingItemFields on ShoppingItem {\n    id\n    shoppingListId\n    orderId\n    productId\n    label\n    categoryId\n    storeId\n    url\n    note\n    quantity\n    unitId\n    unit\n    unitPrice\n    perishable\n    storageId\n    expiresAt\n    purchasedAt\n    optional\n    deliveryId\n    missingFromDelivery\n    replacementId\n    returnedAt\n    returnedQuantity\n    refundEntryId\n    refundEntry {\n      id\n      date\n      label\n      amount\n    }\n    listSources {\n      id\n      listId\n      label\n      quantity\n      needed\n    }\n    covered\n    typedQuantity\n    computedQuantity\n    position\n    memberIds\n    relationIds\n  }\n": typeof types.ShoppingItemFieldsFragmentDoc,
    "\n  query ShoppingData {\n    shoppingCategories: categories {\n      ...CategoryFields\n    }\n    shoppingStorages {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    shoppingUnits {\n      id\n      archived\n      label\n      iconUrl\n      position\n    }\n    shoppingStores {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    shoppingProducts {\n      ...ShoppingProductFields\n    }\n  }\n": typeof types.ShoppingDataDocument,
    "\n  query ShoppingLists($taskId: ID) {\n    shoppingLists(taskId: $taskId) {\n      id\n      archived\n      draft\n      label\n      taskIds\n      projectId\n      projectIds\n      routineOccurrences {\n        routineId\n        date\n      }\n      closed\n      closedAt\n      createdAt\n      entryId\n      entry {\n        ...ShoppingPaidEntryFields\n      }\n      entryShared\n      payment\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n": typeof types.ShoppingListsDocument,
    "\n  mutation CreateShoppingUnit($input: LabelInput!) {\n    createShoppingUnit(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateShoppingUnitDocument,
    "\n  mutation UpdateShoppingUnit($id: ID!, $input: LabelPatch!) {\n    updateShoppingUnit(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateShoppingUnitDocument,
    "\n  mutation DeleteShoppingUnit($id: ID!) {\n    deleteShoppingUnit(id: $id)\n  }\n": typeof types.DeleteShoppingUnitDocument,
    "\n  mutation CreateShoppingStorage($input: LabelColorInput!) {\n    createShoppingStorage(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateShoppingStorageDocument,
    "\n  mutation UpdateShoppingStorage($id: ID!, $input: LabelColorPatch!) {\n    updateShoppingStorage(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateShoppingStorageDocument,
    "\n  mutation DeleteShoppingStorage($id: ID!) {\n    deleteShoppingStorage(id: $id)\n  }\n": typeof types.DeleteShoppingStorageDocument,
    "\n  mutation DuplicateShoppingItem($id: ID!) {\n    duplicateShoppingItem(id: $id) {\n      id\n    }\n  }\n": typeof types.DuplicateShoppingItemDocument,
    "\n  mutation CreateShoppingStore($input: LabelColorInput!) {\n    createShoppingStore(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateShoppingStoreDocument,
    "\n  mutation UpdateShoppingStore($id: ID!, $input: LabelColorPatch!) {\n    updateShoppingStore(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateShoppingStoreDocument,
    "\n  mutation DeleteShoppingStore($id: ID!) {\n    deleteShoppingStore(id: $id)\n  }\n": typeof types.DeleteShoppingStoreDocument,
    "\n  mutation CreateShoppingProduct($input: ShoppingProductInput!, $stock: ProductStockPatch) {\n    createShoppingProduct(input: $input, stock: $stock) {\n      id\n    }\n  }\n": typeof types.CreateShoppingProductDocument,
    "\n  mutation UpdateShoppingProduct($id: ID!, $input: ShoppingProductPatch!) {\n    updateShoppingProduct(id: $id, input: $input) {\n      ...ShoppingProductFields\n    }\n  }\n": typeof types.UpdateShoppingProductDocument,
    "\n  mutation SetShoppingProductsMissing($ids: [ID!]!, $missing: Boolean!) {\n    setShoppingProductsMissing(ids: $ids, missing: $missing)\n  }\n": typeof types.SetShoppingProductsMissingDocument,
    "\n  mutation DeleteShoppingProduct($id: ID!) {\n    deleteShoppingProduct(id: $id)\n  }\n": typeof types.DeleteShoppingProductDocument,
    "\n  mutation CreateShoppingList($label: String!, $taskIds: [ID!]!, $missing: Boolean!, $listIds: [ID!], $projectId: ID, $draft: Boolean) {\n    createShoppingList(label: $label, taskIds: $taskIds, missing: $missing, listIds: $listIds, projectId: $projectId, draft: $draft) {\n      shoppingList {\n        id\n      }\n      lists {\n        added\n        covered\n      }\n    }\n  }\n": typeof types.CreateShoppingListDocument,
    "\n  mutation UpdateShoppingList($id: ID!, $label: String, $taskIds: [ID!], $projectId: ID, $routineOccurrences: [ShoppingListRoutineOccurrenceInput!]) {\n    updateShoppingList(id: $id, label: $label, taskIds: $taskIds, projectId: $projectId, routineOccurrences: $routineOccurrences) {\n      id\n      label\n      taskIds\n      projectId\n      projectIds\n      routineOccurrences {\n        routineId\n        date\n      }\n      closed\n    }\n  }\n": typeof types.UpdateShoppingListDocument,
    "\n  mutation SetShoppingListClosed($id: ID!, $closed: Boolean!) {\n    setShoppingListClosed(id: $id, closed: $closed)\n  }\n": typeof types.SetShoppingListClosedDocument,
    "\n  mutation DuplicateShoppingList($id: ID!) {\n    duplicateShoppingList(id: $id) {\n      id\n    }\n  }\n": typeof types.DuplicateShoppingListDocument,
    "\n  mutation AttachShoppingListEntry($id: ID!, $entryId: ID) {\n    attachShoppingListEntry(id: $id, entryId: $entryId) {\n      id\n    }\n  }\n": typeof types.AttachShoppingListEntryDocument,
    "\n  mutation DeleteShoppingList($id: ID!) {\n    deleteShoppingList(id: $id)\n  }\n": typeof types.DeleteShoppingListDocument,
    "\n  mutation AddShoppingItem($shoppingListId: ID, $orderId: ID, $input: ShoppingItemInput!) {\n    addShoppingItem(shoppingListId: $shoppingListId, orderId: $orderId, input: $input) {\n      id\n    }\n  }\n": typeof types.AddShoppingItemDocument,
    "\n  mutation AddShoppingProducts($shoppingListId: ID, $orderId: ID, $productIds: [ID!]!) {\n    addShoppingProducts(shoppingListId: $shoppingListId, orderId: $orderId, productIds: $productIds) {\n      id\n    }\n  }\n": typeof types.AddShoppingProductsDocument,
    "\n  mutation UpdateShoppingItem($id: ID!, $input: ShoppingItemPatch!) {\n    updateShoppingItem(id: $id, input: $input) {\n      ...ShoppingItemFields\n    }\n  }\n": typeof types.UpdateShoppingItemDocument,
    "\n  mutation SetShoppingItemPurchased($id: ID!, $purchased: Boolean!) {\n    setShoppingItemPurchased(id: $id, purchased: $purchased)\n  }\n": typeof types.SetShoppingItemPurchasedDocument,
    "\n  mutation SaveShoppingItemAsProduct($id: ID!) {\n    saveShoppingItemAsProduct(id: $id) {\n      id\n    }\n  }\n": typeof types.SaveShoppingItemAsProductDocument,
    "\n  mutation DeleteShoppingItem($id: ID!) {\n    deleteShoppingItem(id: $id)\n  }\n": typeof types.DeleteShoppingItemDocument,
    "\n  query ShoppingUnitUsage {\n    shoppingUnitUsage {\n      id\n      count\n    }\n  }\n": typeof types.ShoppingUnitUsageDocument,
    "\n  query ShoppingCategoryUsage {\n    shoppingCategoryUsage {\n      id\n      count\n    }\n  }\n": typeof types.ShoppingCategoryUsageDocument,
    "\n  fragment ShoppingDeliveryFields on ShoppingDelivery {\n    id\n    orderId\n    label\n    trackingUrl\n    pickup\n    windowFrom\n    windowTo\n    address\n    lat\n    lon\n    receivedAt\n    position\n  }\n": typeof types.ShoppingDeliveryFieldsFragmentDoc,
    "\n  fragment ShoppingPaidEntryFields on TreasuryEntry {\n    id\n    date\n    label\n    amount\n  }\n": typeof types.ShoppingPaidEntryFieldsFragmentDoc,
    "\n  fragment ShoppingOrderFields on ShoppingOrder {\n    id\n    label\n    shoppingListId\n    storeId\n    date\n    number\n    url\n    projectId\n    entryId\n    entry {\n      ...ShoppingPaidEntryFields\n    }\n    entryShared\n    archived\n    createdAt\n  }\n": typeof types.ShoppingOrderFieldsFragmentDoc,
    "\n  query ShoppingOrders {\n    shoppingOrders {\n      ...ShoppingOrderFields\n      deliveries {\n        ...ShoppingDeliveryFields\n      }\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n": typeof types.ShoppingOrdersDocument,
    "\n  query ExpectedDeliveries($from: Date!, $to: Date!, $includeArchived: Boolean, $receivedInPeriod: Boolean) {\n    expectedDeliveries(from: $from, to: $to, includeArchived: $includeArchived, receivedInPeriod: $receivedInPeriod) {\n      ...ShoppingDeliveryFields\n      archived\n      order {\n        id\n        label\n        url\n      }\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n": typeof types.ExpectedDeliveriesDocument,
    "\n  mutation CreateShoppingOrder($shoppingListId: ID, $input: ShoppingOrderInput!) {\n    createShoppingOrder(shoppingListId: $shoppingListId, input: $input) {\n      id\n    }\n  }\n": typeof types.CreateShoppingOrderDocument,
    "\n  mutation UpdateShoppingOrder($id: ID!, $input: ShoppingOrderPatch!) {\n    updateShoppingOrder(id: $id, input: $input) {\n      ...ShoppingOrderFields\n    }\n  }\n": typeof types.UpdateShoppingOrderDocument,
    "\n  mutation DeleteShoppingOrder($id: ID!) {\n    deleteShoppingOrder(id: $id)\n  }\n": typeof types.DeleteShoppingOrderDocument,
    "\n  mutation SetShoppingOrderList($id: ID!, $shoppingListId: ID, $positions: [ShoppingItemPositionInput!]) {\n    setShoppingOrderList(id: $id, shoppingListId: $shoppingListId, positions: $positions) {\n      orderId\n      positions {\n        id\n        position\n      }\n    }\n  }\n": typeof types.SetShoppingOrderListDocument,
    "\n  mutation AttachShoppingOrderEntry($id: ID!, $entryId: ID) {\n    attachShoppingOrderEntry(id: $id, entryId: $entryId) {\n      id\n    }\n  }\n": typeof types.AttachShoppingOrderEntryDocument,
    "\n  mutation CreateShoppingDelivery($orderId: ID!, $input: ShoppingDeliveryInput!) {\n    createShoppingDelivery(orderId: $orderId, input: $input) {\n      id\n    }\n  }\n": typeof types.CreateShoppingDeliveryDocument,
    "\n  mutation UpdateShoppingDelivery($id: ID!, $input: ShoppingDeliveryPatch!) {\n    updateShoppingDelivery(id: $id, input: $input) {\n      ...ShoppingDeliveryFields\n    }\n  }\n": typeof types.UpdateShoppingDeliveryDocument,
    "\n  mutation DeleteShoppingDelivery($id: ID!) {\n    deleteShoppingDelivery(id: $id)\n  }\n": typeof types.DeleteShoppingDeliveryDocument,
    "\n  mutation SetShoppingDeliveryReceived($id: ID!, $received: Boolean!) {\n    setShoppingDeliveryReceived(id: $id, received: $received)\n  }\n": typeof types.SetShoppingDeliveryReceivedDocument,
    "\n  mutation SetShoppingItemMissing($id: ID!, $missing: Boolean!) {\n    setShoppingItemMissing(id: $id, missing: $missing)\n  }\n": typeof types.SetShoppingItemMissingDocument,
    "\n  mutation UpdateShoppingPurchase($id: ID!, $input: ShoppingPurchasePatch!) {\n    updateShoppingPurchase(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateShoppingPurchaseDocument,
    "\n  mutation SetShoppingItemReturn($id: ID!, $input: ShoppingReturnPatch!) {\n    setShoppingItemReturn(id: $id, input: $input)\n  }\n": typeof types.SetShoppingItemReturnDocument,
    "\n  mutation CancelShoppingItemReturn($id: ID!) {\n    cancelShoppingItemReturn(id: $id)\n  }\n": typeof types.CancelShoppingItemReturnDocument,
    "\n  query StockLocations {\n    stockLocations {\n      id\n      archived\n      label\n      color\n      iconUrl\n      parentId\n      position\n    }\n  }\n": typeof types.StockLocationsDocument,
    "\n  query StockLines {\n    stockLines {\n      id\n      productId\n      locationId\n      quantity\n      lots {\n        id\n        quantity\n        expiresAt\n        createdAt\n      }\n    }\n  }\n": typeof types.StockLinesDocument,
    "\n  query ExpiringLots($days: Int!) {\n    expiringLots(days: $days) {\n      id\n      locationId\n      quantity\n      expiresAt\n      product {\n        id\n        label\n        unit\n      }\n    }\n  }\n": typeof types.ExpiringLotsDocument,
    "\n  query StockMovements($productId: ID) {\n    stockMovements(productId: $productId) {\n      id\n      productId\n      productLabel\n      unit\n      locationId\n      lotId\n      kind\n      quantity\n      date\n      note\n      source\n      shoppingListId\n      listId\n    }\n  }\n": typeof types.StockMovementsDocument,
    "\n  query ProductStock {\n    productStock {\n      productId\n      quantity\n      history\n    }\n  }\n": typeof types.ProductStockDocument,
    "\n  mutation CreateStockLocation($input: StockLocationInput!) {\n    createStockLocation(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateStockLocationDocument,
    "\n  mutation UpdateStockLocation($id: ID!, $input: TreeItemPatch!) {\n    updateStockLocation(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateStockLocationDocument,
    "\n  mutation MoveStockLocation($id: ID!, $parentId: ID, $index: Int) {\n    moveStockLocation(id: $id, parentId: $parentId, index: $index)\n  }\n": typeof types.MoveStockLocationDocument,
    "\n  mutation DeleteStockLocation($id: ID!) {\n    deleteStockLocation(id: $id)\n  }\n": typeof types.DeleteStockLocationDocument,
    "\n  mutation AddToStock($input: StockAddInput!) {\n    addToStock(input: $input) {\n      id\n    }\n  }\n": typeof types.AddToStockDocument,
    "\n  mutation UpdateStockLot($id: ID!, $input: StockLotPatch!) {\n    updateStockLot(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateStockLotDocument,
    "\n  mutation SetStockLotQuantity($id: ID!, $quantity: Float!) {\n    setStockLotQuantity(id: $id, quantity: $quantity)\n  }\n": typeof types.SetStockLotQuantityDocument,
    "\n  mutation DeleteStockLot($id: ID!) {\n    deleteStockLot(id: $id)\n  }\n": typeof types.DeleteStockLotDocument,
    "\n  mutation MoveStock($input: StockMoveInput!) {\n    moveStock(input: $input) {\n      id\n    }\n  }\n": typeof types.MoveStockDocument,
    "\n  mutation SetProductStock($id: ID!, $input: ProductStockPatch!) {\n    setProductStock(id: $id, input: $input)\n  }\n": typeof types.SetProductStockDocument,
    "\n  mutation AddStockPurchase($input: StockPurchaseInput!) {\n    addStockPurchase(input: $input) {\n      id\n    }\n  }\n": typeof types.AddStockPurchaseDocument,
    "\n  fragment TaskAutomationFields on TaskAutomation {\n    id\n    label\n    color\n    iconUrl\n    position\n    archived\n    enabled\n    trigger\n    condition\n    actions\n  }\n": typeof types.TaskAutomationFieldsFragmentDoc,
    "\n  query TaskAutomations {\n    taskAutomations {\n      ...TaskAutomationFields\n    }\n  }\n": typeof types.TaskAutomationsDocument,
    "\n  mutation CreateTaskAutomation($input: TaskAutomationInput!) {\n    createTaskAutomation(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateTaskAutomationDocument,
    "\n  mutation UpdateTaskAutomation($id: ID!, $input: TaskAutomationPatch!) {\n    updateTaskAutomation(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateTaskAutomationDocument,
    "\n  mutation DeleteTaskAutomation($id: ID!) {\n    deleteTaskAutomation(id: $id)\n  }\n": typeof types.DeleteTaskAutomationDocument,
    "\n  fragment SprintFields on Sprint {\n    id\n    archived\n    projectId\n    label\n    goal\n    startDate\n    endDate\n  }\n": typeof types.SprintFieldsFragmentDoc,
    "\n  fragment MilestoneFields on Milestone {\n    id\n    archived\n    projectId\n    label\n    description\n    dueDate\n    position\n  }\n": typeof types.MilestoneFieldsFragmentDoc,
    "\n  fragment TaskLabelFields on TaskStatus {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n": typeof types.TaskLabelFieldsFragmentDoc,
    "\n  fragment FieldOriginFields on FieldOrigin {\n    field\n    state\n    source\n    sourceId\n  }\n": typeof types.FieldOriginFieldsFragmentDoc,
    "\n  fragment TaskFields on Task {\n    id\n    number\n    label\n    description\n    projectId\n    statusId\n    priorityId\n    typeId\n    effort\n    duration\n    startDate\n    endDate\n    parentId\n    milestoneId\n    sprintIds\n    deadline\n    minDate\n    effectiveDeadline\n    effectiveMinDate\n    dueDay\n    deadlineSource\n    minDateSource\n    inheritedFields\n    inheritance {\n      ...FieldOriginFields\n    }\n    effective {\n      projectId\n      priorityId\n      milestoneId\n      assigneeIds\n      beneficiaryIds\n      beneficiaryRelationIds\n      slotCondition\n      hours\n      location\n      locationLat\n      locationLon\n      minDate\n      deadline\n    }\n    cancelled\n    position\n    archived\n    draft\n    draftByCascade\n    createdAt\n    updatedAt\n    assigneeIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    libraryDocumentIds\n    projectResourceIds\n    categoryIds\n    blockingIds\n    blockedByIds\n    relatedIds\n    commentCount\n    trackedSeconds\n    closed\n    closedAt\n    closeReason\n    githubLinked\n    githubUrl\n    githubNumber\n    importRef\n    githubState\n    githubSendable\n    slotCondition\n    hours\n    # Its own « Horaires » as stored (taskRow puts those it goes by in hours): inheriting them, its own exceptions add to those of its parent.\n    ownHours: hours\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    reminders {\n      ...ReminderFields\n    }\n    deadTimes {\n      ...DeadTimeFields\n    }\n    savedCountdownIds\n  }\n": typeof types.TaskFieldsFragmentDoc,
    "\n  query TasksData {\n    tasks {\n      ...TaskFields\n    }\n    contributors {\n      ...ContributorFields\n    }\n    taskStatuses {\n      ...TaskLabelFields\n      category\n    }\n    taskPriorities {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    taskTypes {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    taskCategories: categories {\n      ...CategoryFields\n    }\n    milestones {\n      ...MilestoneFields\n    }\n    sprints {\n      ...SprintFields\n    }\n  }\n": typeof types.TasksDataDocument,
    "\n  mutation CreateTask($input: TaskInput!, $draft: Boolean) {\n    createTask(input: $input, draft: $draft) {\n      ...TaskFields\n    }\n  }\n": typeof types.CreateTaskDocument,
    "\n  mutation UpdateTask($id: ID!, $input: TaskUpdateInput!, $restoring: Boolean) {\n    updateTask(id: $id, input: $input, restoring: $restoring) {\n      ...TaskFields\n    }\n  }\n": typeof types.UpdateTaskDocument,
    "\n  mutation DuplicateTask($id: ID!, $includeSubtasks: Boolean!) {\n    duplicateTask(id: $id, includeSubtasks: $includeSubtasks) {\n      id\n      number\n    }\n  }\n": typeof types.DuplicateTaskDocument,
    "\n  mutation MoveTask($id: ID!, $beforeId: ID, $parentId: ID) {\n    moveTask(id: $id, beforeId: $beforeId, parentId: $parentId) {\n      id\n    }\n  }\n": typeof types.MoveTaskDocument,
    "\n  mutation AddTaskBlock($blockerId: ID!, $blockedId: ID!) {\n    addTaskBlock(blockerId: $blockerId, blockedId: $blockedId)\n  }\n": typeof types.AddTaskBlockDocument,
    "\n  mutation RemoveTaskBlock($blockerId: ID!, $blockedId: ID!) {\n    removeTaskBlock(blockerId: $blockerId, blockedId: $blockedId)\n  }\n": typeof types.RemoveTaskBlockDocument,
    "\n  mutation AddTaskRelation($taskId: ID!, $otherId: ID!) {\n    addTaskRelation(taskId: $taskId, otherId: $otherId)\n  }\n": typeof types.AddTaskRelationDocument,
    "\n  mutation RemoveTaskRelation($taskId: ID!, $otherId: ID!) {\n    removeTaskRelation(taskId: $taskId, otherId: $otherId)\n  }\n": typeof types.RemoveTaskRelationDocument,
    "\n      mutation CreateTaskStatus($input: TaskLabelInput!) {\n        createTaskStatus(input: $input) {\n          id\n        }\n      }\n    ": typeof types.CreateTaskStatusDocument,
    "\n      mutation UpdateTaskStatus($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskStatus(id: $id, input: $input) {\n          id\n        }\n      }\n    ": typeof types.UpdateTaskStatusDocument,
    "\n      mutation DeleteTaskStatus($id: ID!) {\n        deleteTaskStatus(id: $id)\n      }\n    ": typeof types.DeleteTaskStatusDocument,
    "\n      mutation CreateTaskPriority($input: TaskLabelInput!) {\n        createTaskPriority(input: $input) {\n          id\n        }\n      }\n    ": typeof types.CreateTaskPriorityDocument,
    "\n      mutation UpdateTaskPriority($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskPriority(id: $id, input: $input) {\n          id\n        }\n      }\n    ": typeof types.UpdateTaskPriorityDocument,
    "\n      mutation DeleteTaskPriority($id: ID!) {\n        deleteTaskPriority(id: $id)\n      }\n    ": typeof types.DeleteTaskPriorityDocument,
    "\n      mutation CreateTaskType($input: TaskLabelInput!) {\n        createTaskType(input: $input) {\n          id\n        }\n      }\n    ": typeof types.CreateTaskTypeDocument,
    "\n      mutation UpdateTaskType($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskType(id: $id, input: $input) {\n          id\n        }\n      }\n    ": typeof types.UpdateTaskTypeDocument,
    "\n      mutation DeleteTaskType($id: ID!) {\n        deleteTaskType(id: $id)\n      }\n    ": typeof types.DeleteTaskTypeDocument,
    "\n  mutation SetTasksClosed($ids: [ID!]!, $closed: Boolean!, $reason: TaskCloseReason, $restoring: Boolean) {\n    setTasksClosed(ids: $ids, closed: $closed, reason: $reason, restoring: $restoring)\n  }\n": typeof types.SetTasksClosedDocument,
    "\n  mutation BulkUpdateTasks($ids: [ID!]!, $changes: BulkTaskInput!, $restoring: Boolean) {\n    bulkUpdateTasks(ids: $ids, changes: $changes, restoring: $restoring)\n  }\n": typeof types.BulkUpdateTasksDocument,
    "\n  mutation BulkTransferTasks($ids: [ID!]!, $projectId: ID) {\n    bulkTransferTasks(ids: $ids, projectId: $projectId) {\n      removedLinks\n      lost\n    }\n  }\n": typeof types.BulkTransferTasksDocument,
    "\n  mutation UndoTaskTransfer($moves: [TaskProjectMoveInput!]!, $links: JSON!) {\n    undoTaskTransfer(moves: $moves, links: $links)\n  }\n": typeof types.UndoTaskTransferDocument,
    "\n  mutation BulkSetTasksArchived($ids: [ID!]!, $archived: Boolean!) {\n    bulkSetTasksArchived(ids: $ids, archived: $archived)\n  }\n": typeof types.BulkSetTasksArchivedDocument,
    "\n  mutation BulkDeleteTasks($ids: [ID!]!, $deleteSubtasks: Boolean!) {\n    bulkDeleteTasks(ids: $ids, deleteSubtasks: $deleteSubtasks)\n  }\n": typeof types.BulkDeleteTasksDocument,
    "\n  query DoableTasks {\n    doableTasks {\n      id\n      reason\n    }\n  }\n": typeof types.DoableTasksDocument,
    "\n  mutation CreateMilestone($input: MilestoneInput!) {\n    createMilestone(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateMilestoneDocument,
    "\n  mutation UpdateMilestone($id: ID!, $input: MilestoneUpdateInput!) {\n    updateMilestone(id: $id, input: $input) {\n      ...MilestoneFields\n    }\n  }\n": typeof types.UpdateMilestoneDocument,
    "\n  mutation DeleteMilestone($id: ID!) {\n    deleteMilestone(id: $id)\n  }\n": typeof types.DeleteMilestoneDocument,
    "\n  mutation MoveMilestone($id: ID!, $index: Int!) {\n    moveMilestone(id: $id, index: $index)\n  }\n": typeof types.MoveMilestoneDocument,
    "\n  mutation CreateSprint($projectId: ID!, $input: SprintInput!) {\n    createSprint(projectId: $projectId, input: $input) {\n      id\n    }\n  }\n": typeof types.CreateSprintDocument,
    "\n  mutation UpdateSprint($id: ID!, $input: SprintPatch!) {\n    updateSprint(id: $id, input: $input) {\n      ...SprintFields\n    }\n  }\n": typeof types.UpdateSprintDocument,
    "\n  mutation DeleteSprint($id: ID!) {\n    deleteSprint(id: $id)\n  }\n": typeof types.DeleteSprintDocument,
    "\n  query TaskImportCheck($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {\n    taskImportCheck(projectId: $projectId, text: $text, choices: $choices)\n  }\n": typeof types.TaskImportCheckDocument,
    "\n  mutation ImportTasks($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {\n    importTasks(projectId: $projectId, text: $text, choices: $choices)\n  }\n": typeof types.ImportTasksDocument,
    "\n  fragment TimeEntryFields on TimeEntry {\n    id\n    projectId\n    routines {\n      id\n      label\n    }\n    description\n    startedAt\n    endedAt\n    pausedAt\n    pausedSeconds\n    duration\n    taskIds\n    documentId\n    documentNumber\n    events {\n      eventId\n      occurrenceDate\n      label\n    }\n  }\n": typeof types.TimeEntryFieldsFragmentDoc,
    "\n  query TimeEntries($projectId: ID, $since: DateTime, $until: DateTime) {\n    timeEntries(projectId: $projectId, since: $since, until: $until) {\n      ...TimeEntryFields\n    }\n  }\n": typeof types.TimeEntriesDocument,
    "\n  query RunningTimeEntries {\n    runningTimeEntries {\n      ...TimeEntryFields\n    }\n  }\n": typeof types.RunningTimeEntriesDocument,
    "\n  mutation StartTimer($input: TimerInput!) {\n    startTimer(input: $input) {\n      id\n    }\n  }\n": typeof types.StartTimerDocument,
    "\n  mutation SetTimerPaused($id: ID!, $paused: Boolean!) {\n    setTimerPaused(id: $id, paused: $paused) {\n      id\n    }\n  }\n": typeof types.SetTimerPausedDocument,
    "\n  mutation StopTimer($id: ID!) {\n    stopTimer(id: $id) {\n      id\n      duration\n    }\n  }\n": typeof types.StopTimerDocument,
    "\n  mutation StopAllTimers {\n    stopAllTimers {\n      id\n      duration\n    }\n  }\n": typeof types.StopAllTimersDocument,
    "\n  mutation CreateTimeEntry($input: TimeEntryInput!) {\n    createTimeEntry(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateTimeEntryDocument,
    "\n  mutation UpdateTimeEntry($id: ID!, $input: TimeEntryUpdateInput!) {\n    updateTimeEntry(id: $id, input: $input) {\n      ...TimeEntryFields\n    }\n  }\n": typeof types.UpdateTimeEntryDocument,
    "\n  query LostOnDelete(\n    $taskIds: [ID!]\n    $routineIds: [ID!]\n    $withSubtree: Boolean\n    $eventId: ID\n    $scope: CalendarEventScope\n    $occurrenceDate: Date\n    $calendarId: ID\n    $routineOccurrence: RoutineOccurrenceGoneInput\n  ) {\n    lostOnDelete(\n      taskIds: $taskIds\n      routineIds: $routineIds\n      withSubtree: $withSubtree\n      eventId: $eventId\n      scope: $scope\n      occurrenceDate: $occurrenceDate\n      calendarId: $calendarId\n      routineOccurrence: $routineOccurrence\n    ) {\n      times\n      comments\n      checklists\n      links\n      shoppingLists\n    }\n  }\n": typeof types.LostOnDeleteDocument,
    "\n  mutation DeleteTimeEntry($id: ID!) {\n    deleteTimeEntry(id: $id)\n  }\n": typeof types.DeleteTimeEntryDocument,
    "\n  fragment TreasuryEntryFields on TreasuryEntry {\n    id\n    archived\n    draft\n    accountId\n    accountLabel\n    status\n    date\n    valueDate\n    label\n    amount\n    pointed\n    pointedOccurrences\n    categoryIds\n    contextId\n    methodId\n    methodLabel\n    cardId\n    debitMonth\n    clientId\n    counterpartyId\n    payerName\n    linkedEntries {\n      id\n      date\n      label\n      amount\n      status\n    }\n    projectId\n    note\n    url\n    recurrence\n    exceptions\n    realizedForecast {\n      id\n      label\n    }\n    realizedDate\n    realizedPartLabel\n    realizations {\n      id\n      date\n      occurrence\n      lineId\n      entryLabel\n      part\n      partLineId\n      partLabel\n      partExpected\n      partWithRest\n    }\n    lines {\n      id\n      label\n      mode\n      value\n      memberId\n      relationId\n      loan\n      pointed\n      pointedOccurrences\n      date\n      categoryIds\n      contextId\n      projectId\n      counterpartyId\n      url\n      realizedForecast {\n        id\n        label\n      }\n      realizedDate\n      realizedPartLabel\n      documents {\n        ...LinkedDocumentFields\n      }\n      linkedLines {\n        id\n        entryId\n        entryLabel\n        date\n        label\n        amount\n        status\n      }\n      linkedEntries {\n        id\n        date\n        label\n        amount\n        status\n        remainder\n      }\n    }\n    linkedByLines {\n      id\n      entryId\n      entryLabel\n      date\n      label\n      amount\n      status\n    }\n    allocations {\n      id\n      amount\n      documentId\n      importedDocumentId\n      documentLabel\n    }\n    documents {\n      ...LinkedDocumentFields\n    }\n  }\n": typeof types.TreasuryEntryFieldsFragmentDoc,
    "\n  query TreasuryAccounts {\n    treasuryAccounts {\n      id\n      label\n      color\n      iconUrl\n      openingBalance\n      openingDate\n      archived\n      csvMapping\n      entryCount\n      collectionCount\n      navBadge\n      defaultCollection\n      balance\n    }\n  }\n": typeof types.TreasuryAccountsDocument,
    "\n  query TreasuryEntries($from: Date!, $to: Date!, $accountId: ID) {\n    treasuryEntries(from: $from, to: $to, accountId: $accountId) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.TreasuryEntriesDocument,
    "\n  query TreasuryEntry($id: ID!) {\n    treasuryEntry(id: $id) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.TreasuryEntryDocument,
    "\n  query ForecastEntries {\n    forecastEntries {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.ForecastEntriesDocument,
    "\n  query TreasuryProjection($from: Date!, $until: Date!, $accountId: ID, $perAccount: Boolean) {\n    treasuryProjection(from: $from, until: $until, accountId: $accountId, perAccount: $perAccount) {\n      balance\n      series {\n        date\n        balance\n        forecast\n      }\n      accounts {\n        accountId\n        balance\n        series {\n          date\n          balance\n          forecast\n        }\n      }\n      items {\n        date\n        dueDate\n        label\n        payerName\n        amount\n        kind\n        overdue\n        entryId\n        documentId\n        importedDocumentId\n        recurringInvoiceId\n        occurrenceDate\n        accountId\n        archived\n        cardId\n        debitMonth\n        debitDoneOn\n        draft\n        parts {\n          amount\n          contextId\n        }\n      }\n    }\n  }\n": typeof types.TreasuryProjectionDocument,
    "\n  fragment TreasuryRelationFields on TreasuryRelation {\n    id\n    archived\n    name\n    note\n    contributorId\n    birthDate\n    birthdayReminders {\n      ...ReminderFields\n    }\n    emails\n    phones\n    lineCount\n    loanLineCount\n    budgetCount\n    commentCount\n  }\n": typeof types.TreasuryRelationFieldsFragmentDoc,
    "\n  query TreasurySettings {\n    treasuryCategories: categories {\n      ...CategoryFields\n      treasuryEntryCount\n      treasuryLineCount\n      treasuryBudgetCount\n    }\n    treasuryPaymentMethods {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n      incoming\n      outgoing\n      entryCount\n    }\n    treasuryCounterparties {\n      id\n      name\n      color\n      iconUrl\n      position\n      note\n      archived\n      entryCount\n    }\n    treasuryMembers {\n      id\n      name\n      handle\n      avatarUrl\n      isMe\n    }\n    treasuryContexts {\n      id\n      scheduleTypeId\n      archived\n      label\n      color\n      iconUrl\n      position\n      workspaceLabel\n      entryCount\n      lineCount\n      budgetCount\n    }\n    treasuryRelations {\n      ...TreasuryRelationFields\n    }\n  }\n": typeof types.TreasurySettingsDocument,
    "\n  query TreasuryEntrySearch($text: String!) {\n    treasuryEntrySearch(text: $text, limit: 20) {\n      id\n      date\n      label\n      amount\n      status\n      recurrence\n      archived\n      draft\n      accountLabel\n      lines {\n        id\n        label\n        mode\n        value\n      }\n    }\n  }\n": typeof types.TreasuryEntrySearchDocument,
    "\n  mutation CreateTreasuryPaymentMethod($input: TreasuryPaymentMethodInput!) {\n    createTreasuryPaymentMethod(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateTreasuryPaymentMethodDocument,
    "\n  mutation UpdateTreasuryPaymentMethod($id: ID!, $input: TreasuryPaymentMethodPatch!) {\n    updateTreasuryPaymentMethod(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateTreasuryPaymentMethodDocument,
    "\n  mutation DeleteTreasuryPaymentMethod($id: ID!) {\n    deleteTreasuryPaymentMethod(id: $id)\n  }\n": typeof types.DeleteTreasuryPaymentMethodDocument,
    "\n  mutation CreateTreasuryCounterparty($input: TreasuryCounterpartyInput!) {\n    createTreasuryCounterparty(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateTreasuryCounterpartyDocument,
    "\n  mutation UpdateTreasuryCounterparty($id: ID!, $input: TreasuryCounterpartyPatch!) {\n    updateTreasuryCounterparty(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateTreasuryCounterpartyDocument,
    "\n  mutation DeleteTreasuryCounterparty($id: ID!) {\n    deleteTreasuryCounterparty(id: $id)\n  }\n": typeof types.DeleteTreasuryCounterpartyDocument,
    "\n  mutation CreateTreasuryAccount($input: TreasuryAccountInput!) {\n    createTreasuryAccount(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateTreasuryAccountDocument,
    "\n  mutation UpdateTreasuryAccount($id: ID!, $input: TreasuryAccountPatch!) {\n    updateTreasuryAccount(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateTreasuryAccountDocument,
    "\n  mutation DeleteTreasuryAccount($id: ID!) {\n    deleteTreasuryAccount(id: $id)\n  }\n": typeof types.DeleteTreasuryAccountDocument,
    "\n  mutation CreateTreasuryEntry($input: TreasuryEntryInput!, $draft: Boolean) {\n    createTreasuryEntry(input: $input, draft: $draft) {\n      id\n    }\n  }\n": typeof types.CreateTreasuryEntryDocument,
    "\n  mutation UpdateTreasuryEntry($id: ID!, $input: TreasuryEntryPatch!) {\n    updateTreasuryEntry(id: $id, input: $input) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.UpdateTreasuryEntryDocument,
    "\n  mutation AddTreasuryEntryLine($entryId: ID!, $input: TreasuryEntryLineInput!) {\n    addTreasuryEntryLine(entryId: $entryId, input: $input) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.AddTreasuryEntryLineDocument,
    "\n  mutation DuplicateTreasuryEntryLines($lineIds: [ID!]!) {\n    duplicateTreasuryEntryLines(lineIds: $lineIds) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.DuplicateTreasuryEntryLinesDocument,
    "\n  mutation UpdateTreasuryEntryLine($id: ID!, $input: TreasuryEntryLinePatch!, $lists: TreasuryEntryLineLists) {\n    updateTreasuryEntryLine(id: $id, input: $input, lists: $lists) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.UpdateTreasuryEntryLineDocument,
    "\n  mutation RemoveTreasuryEntryLine($id: ID!) {\n    removeTreasuryEntryLine(id: $id) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.RemoveTreasuryEntryLineDocument,
    "\n  mutation PointTreasuryItems(\n    $entryIds: [ID!]\n    $lineIds: [ID!]\n    $occurrences: [TreasuryPointedOccurrenceInput!]\n    $lineOccurrences: [TreasuryPointedLineOccurrenceInput!]\n    $pointed: Boolean!\n  ) {\n    pointTreasuryItems(entryIds: $entryIds, lineIds: $lineIds, occurrences: $occurrences, lineOccurrences: $lineOccurrences, pointed: $pointed) {\n      ...TreasuryEntryFields\n    }\n  }\n": typeof types.PointTreasuryItemsDocument,
    "\n  mutation DeleteTreasuryEntry($id: ID!) {\n    deleteTreasuryEntry(id: $id)\n  }\n": typeof types.DeleteTreasuryEntryDocument,
    "\n  mutation RealizeTreasuryForecast($id: ID!, $occurrence: Date!, $date: Date!, $amount: Float!, $intoEntryId: ID, $partLineIds: [ID!], $partRest: Boolean) {\n    realizeTreasuryForecast(id: $id, occurrence: $occurrence, date: $date, amount: $amount, intoEntryId: $intoEntryId, partLineIds: $partLineIds, partRest: $partRest) {\n      id\n    }\n  }\n": typeof types.RealizeTreasuryForecastDocument,
    "\n  mutation MoveTreasuryEntriesIntoSplit($entryIds: [ID!]!, $targetId: ID!, $copy: Boolean) {\n    moveTreasuryEntriesIntoSplit(entryIds: $entryIds, targetId: $targetId, copy: $copy) {\n      id\n      label\n    }\n  }\n": typeof types.MoveTreasuryEntriesIntoSplitDocument,
    "\n  mutation TransferTreasuryEntryLines($lineIds: [ID!]!, $targetId: ID!) {\n    transferTreasuryEntryLines(lineIds: $lineIds, targetId: $targetId) {\n      id\n      label\n    }\n  }\n": typeof types.TransferTreasuryEntryLinesDocument,
    "\n  mutation TransferTreasuryEntryLinesToNewEntry($lineIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $cardId: ID, $debitMonth: String) {\n    transferTreasuryEntryLinesToNewEntry(lineIds: $lineIds, accountId: $accountId, date: $date, label: $label, cardId: $cardId, debitMonth: $debitMonth) {\n      id\n      label\n    }\n  }\n": typeof types.TransferTreasuryEntryLinesToNewEntryDocument,
    "\n  mutation GroupTreasuryEntries($entryIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $amount: Float!, $copy: Boolean) {\n    groupTreasuryEntries(entryIds: $entryIds, accountId: $accountId, date: $date, label: $label, amount: $amount, copy: $copy) {\n      id\n      label\n    }\n  }\n": typeof types.GroupTreasuryEntriesDocument,
    "\n  query TreasuryCards {\n    treasuryCards {\n      id\n      label\n      color\n      iconUrl\n      position\n      archived\n      accountId\n      methodId\n      debitDay\n      entryCount\n    }\n  }\n": typeof types.TreasuryCardsDocument,
    "\n  fragment TreasuryCardDebitFields on TreasuryCardDebit {\n    cardId\n    label\n    accountId\n    month\n    day\n    doneOn\n    date\n    status\n    amount\n    archived\n    entries {\n      id\n    }\n    occurrences {\n      entryId\n      occurrence\n      amount\n      counted\n    }\n  }\n": typeof types.TreasuryCardDebitFieldsFragmentDoc,
    "\n  query TreasuryCardDebits($toMonth: String!, $doneFrom: Date, $doneTo: Date, $drafts: Boolean) {\n    treasuryCardDebits(toMonth: $toMonth, doneFrom: $doneFrom, doneTo: $doneTo, drafts: $drafts) {\n      ...TreasuryCardDebitFields\n    }\n  }\n": typeof types.TreasuryCardDebitsDocument,
    "\n  mutation CreateTreasuryCard($input: TreasuryCardInput!) {\n    createTreasuryCard(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateTreasuryCardDocument,
    "\n  mutation UpdateTreasuryCard($id: ID!, $input: TreasuryCardPatch!) {\n    updateTreasuryCard(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateTreasuryCardDocument,
    "\n  mutation DeleteTreasuryCard($id: ID!) {\n    deleteTreasuryCard(id: $id)\n  }\n": typeof types.DeleteTreasuryCardDocument,
    "\n  mutation SetTreasuryCardDebitDone($cardId: ID!, $month: String!, $date: Date) {\n    setTreasuryCardDebitDone(cardId: $cardId, month: $month, date: $date) {\n      cardId\n    }\n  }\n": typeof types.SetTreasuryCardDebitDoneDocument,
    "\n  mutation SetTreasuryBadgeAccount($accountId: ID) {\n    setTreasuryBadgeAccount(accountId: $accountId)\n  }\n": typeof types.SetTreasuryBadgeAccountDocument,
    "\n  mutation SetDefaultCollectionAccount($accountId: ID) {\n    setDefaultCollectionAccount(accountId: $accountId)\n  }\n": typeof types.SetDefaultCollectionAccountDocument,
    "\n  query InvoiceTreasuryCategories {\n    invoiceTreasuryCategories {\n      invoiceCategoryIds\n      creditNoteCategoryIds\n    }\n  }\n": typeof types.InvoiceTreasuryCategoriesDocument,
    "\n  mutation SetInvoiceTreasuryCategories($invoiceCategoryIds: [ID!], $creditNoteCategoryIds: [ID!]) {\n    setInvoiceTreasuryCategories(invoiceCategoryIds: $invoiceCategoryIds, creditNoteCategoryIds: $creditNoteCategoryIds)\n  }\n": typeof types.SetInvoiceTreasuryCategoriesDocument,
    "\n  mutation AddTreasuryMember($contributorId: ID, $name: String, $confirmLoss: Boolean) {\n    addTreasuryMember(contributorId: $contributorId, name: $name, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": typeof types.AddTreasuryMemberDocument,
    "\n  mutation RemoveTreasuryMember($contributorId: ID!, $confirmLoss: Boolean) {\n    removeTreasuryMember(contributorId: $contributorId, confirmLoss: $confirmLoss)\n  }\n": typeof types.RemoveTreasuryMemberDocument,
    "\n  mutation UpdateTreasuryMember($contributorId: ID!, $input: TreasuryMemberDetailsInput!, $confirmLoss: Boolean) {\n    updateTreasuryMember(contributorId: $contributorId, input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n": typeof types.UpdateTreasuryMemberDocument,
    "\n  mutation CreateTreasuryRelation($input: TreasuryRelationInput!, $confirmLoss: Boolean) {\n    createTreasuryRelation(input: $input, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": typeof types.CreateTreasuryRelationDocument,
    "\n  mutation UpdateTreasuryRelation($id: ID!, $input: TreasuryRelationPatch!, $confirmLoss: Boolean) {\n    updateTreasuryRelation(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...TreasuryRelationFields\n    }\n  }\n": typeof types.UpdateTreasuryRelationDocument,
    "\n  mutation DeleteTreasuryRelation($id: ID!, $confirmLoss: Boolean) {\n    deleteTreasuryRelation(id: $id, confirmLoss: $confirmLoss)\n  }\n": typeof types.DeleteTreasuryRelationDocument,
    "\n  mutation TurnTreasuryMemberIntoRelation($contributorId: ID!, $confirmLoss: Boolean) {\n    turnTreasuryMemberIntoRelation(contributorId: $contributorId, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": typeof types.TurnTreasuryMemberIntoRelationDocument,
    "\n  mutation TurnTreasuryRelationIntoMember($id: ID!, $confirmLoss: Boolean) {\n    turnTreasuryRelationIntoMember(id: $id, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": typeof types.TurnTreasuryRelationIntoMemberDocument,
    "\n  mutation SaveTreasuryContext($id: ID, $input: LabelColorInput!) {\n    saveTreasuryContext(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.SaveTreasuryContextDocument,
    "\n  fragment TreasuryBudgetFields on TreasuryBudget {\n    id\n    archived\n    draft\n    month\n    memberId\n    relationId\n    contextId\n    categoryIds\n    amount\n    repeatEvery\n    repeatUntil\n  }\n": typeof types.TreasuryBudgetFieldsFragmentDoc,
    "\n  query TreasuryBudgets($from: String!, $to: String!) {\n    treasuryBudgets {\n      ...TreasuryBudgetFields\n    }\n    treasuryBudgetReport(from: $from, to: $to) {\n      month\n      memberId\n      relationId\n      contextId\n      categoryIds\n      budget\n      actual\n      forecast\n      budgeted\n    }\n  }\n": typeof types.TreasuryBudgetsDocument,
    "\n  mutation CreateTreasuryBudget($input: TreasuryBudgetInput!, $draft: Boolean) {\n    createTreasuryBudget(input: $input, draft: $draft) {\n      ...TreasuryBudgetFields\n    }\n  }\n": typeof types.CreateTreasuryBudgetDocument,
    "\n  mutation UpdateTreasuryBudget($id: ID!, $input: TreasuryBudgetPatch!) {\n    updateTreasuryBudget(id: $id, input: $input) {\n      ...TreasuryBudgetFields\n    }\n  }\n": typeof types.UpdateTreasuryBudgetDocument,
    "\n  mutation DeleteTreasuryBudget($id: ID!) {\n    deleteTreasuryBudget(id: $id)\n  }\n": typeof types.DeleteTreasuryBudgetDocument,
    "\n  query TreasuryBudgetChart($from: String, $to: String!) {\n    treasuryBudgetChart(from: $from, to: $to) {\n      kind\n      month\n      memberId\n      relationId\n      contextId\n      categoryIds\n      direction\n      budget\n      actual\n      forecast\n    }\n  }\n": typeof types.TreasuryBudgetChartDocument,
    "\n  query TreasuryLoans($until: Date!) {\n    treasuryLoans(until: $until) {\n      relationId\n      balance\n      forecastBalance\n      totalBalance\n      out\n      in\n      items {\n        lineId\n        entryId\n        status\n        date\n        label\n        amount\n      }\n    }\n  }\n": typeof types.TreasuryLoansDocument,
    "\n  mutation ImportTreasuryStatement($accountId: ID!, $mapping: JSON, $rows: [TreasuryStatementRowInput!]!) {\n    importTreasuryStatement(accountId: $accountId, mapping: $mapping, rows: $rows)\n  }\n": typeof types.ImportTreasuryStatementDocument,
    "\n  query Workspaces {\n    workspaces {\n      id\n      label\n      kind\n      position\n      notifyElsewhere\n      weekStart\n      weekEnd\n    }\n    currentWorkspaceId\n  }\n": typeof types.WorkspacesDocument,
    "\n  mutation CreateWorkspace($input: WorkspaceInput!) {\n    createWorkspace(input: $input) {\n      id\n    }\n  }\n": typeof types.CreateWorkspaceDocument,
    "\n  query PersonalSwitchLosses($id: ID!) {\n    personalSwitchLosses(id: $id) {\n      dashboards\n      charts\n      trimmedCharts\n    }\n  }\n": typeof types.PersonalSwitchLossesDocument,
    "\n  mutation UpdateWorkspace($id: ID!, $input: WorkspacePatch!) {\n    updateWorkspace(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateWorkspaceDocument,
    "\n  mutation SetWorkspaceNotifications($id: ID!, $sources: [NotificationSource!]!) {\n    setWorkspaceNotifications(id: $id, sources: $sources) {\n      id\n    }\n  }\n": typeof types.SetWorkspaceNotificationsDocument,
    "\n  mutation SetWorkspaceWeek($id: ID!, $start: Int!, $end: Int!) {\n    setWorkspaceWeek(id: $id, start: $start, end: $end) {\n      id\n    }\n  }\n": typeof types.SetWorkspaceWeekDocument,
    "\n  mutation MoveWorkspace($id: ID!, $index: Int!) {\n    moveWorkspace(id: $id, index: $index)\n  }\n": typeof types.MoveWorkspaceDocument,
    "\n  mutation DeleteWorkspace($id: ID!) {\n    deleteWorkspace(id: $id)\n  }\n": typeof types.DeleteWorkspaceDocument,
    "\n  query ElsewhereAlarms {\n    alarms {\n      ...AlarmFields\n      task {\n        id\n        number\n        label\n        projectId\n      }\n      project {\n        id\n        label\n      }\n    }\n    projects {\n      id\n      label\n      parentId\n    }\n    runningTimeEntries {\n      id\n      projectId\n      taskIds\n      startedAt\n      endedAt\n      pausedAt\n      pausedSeconds\n      duration\n    }\n  }\n": typeof types.ElsewhereAlarmsDocument,
    "\n  query ElsewhereReminders {\n    tasks {\n      id\n      number\n      label\n      projectId\n      closed\n      archived\n      draft\n      startDate\n      effectiveMinDate\n      effectiveDeadline\n      effective {\n        hours\n      }\n      reminders {\n        ...ReminderFields\n      }\n    }\n    routines {\n      id\n      label\n      archived\n      draft\n      location\n      currentDate\n      reminders {\n        ...ReminderFields\n      }\n      reminderOccurrences {\n        date\n        dueDate\n        day\n        firstDay\n        slots {\n          slot\n          fromTime\n          dueTime\n          endDays\n        }\n        openingSlots {\n          slot\n          fromTime\n          dueTime\n          endDays\n        }\n      }\n      slots {\n        ...OccurrenceSlotFields\n      }\n    }\n    workSchedules {\n      id\n      archived\n      label\n      startDate\n      endDate\n      typeId\n      ephemeris\n      cases\n      exceptions\n      reminders {\n        ...ReminderFields\n      }\n    }\n    birthdays {\n      id\n      name\n      birthDate\n      reminders {\n        ...ReminderFields\n      }\n    }\n  }\n": typeof types.ElsewhereRemindersDocument,
    "\n  mutation ElsewhereMarkAlarmFired($id: ID!, $at: DateTime!) {\n    markAlarmFired(id: $id, at: $at)\n  }\n": typeof types.ElsewhereMarkAlarmFiredDocument,
};
const documents: Documents = {
    "\n  mutation SetArchived($kind: ArchivableKind!, $ids: [ID!]!, $archived: Boolean!, $confirmLoss: Boolean) {\n    setArchived(kind: $kind, ids: $ids, archived: $archived, confirmLoss: $confirmLoss)\n  }\n": types.SetArchivedDocument,
    "\n  mutation SetDraft($kind: DraftableKind!, $ids: [ID!]!, $draft: Boolean!, $ownDrafts: [ID!], $leaveRefused: Boolean) {\n    setDraft(kind: $kind, ids: $ids, draft: $draft, ownDrafts: $ownDrafts, leaveRefused: $leaveRefused) {\n      left {\n        id\n        message\n      }\n    }\n  }\n": types.SetDraftDocument,
    "\n  query DraftRefusal($kind: DraftableKind!, $id: ID!) {\n    draftRefusal(kind: $kind, id: $id)\n  }\n": types.DraftRefusalDocument,
    "\n  query TaskViews($projectId: ID, $kind: ViewKind, $tableKey: String) {\n    taskViews(projectId: $projectId, kind: $kind, tableKey: $tableKey) {\n      id\n      label\n      config\n      isDefault\n      position\n    }\n  }\n": types.TaskViewsDocument,
    "\n  mutation CreateTaskView($input: TaskViewInput!) {\n    createTaskView(input: $input) {\n      id\n    }\n  }\n": types.CreateTaskViewDocument,
    "\n  mutation UpdateTaskView($id: ID!, $input: TaskViewUpdateInput!) {\n    updateTaskView(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateTaskViewDocument,
    "\n  mutation DuplicateTaskView($id: ID!, $label: String!) {\n    duplicateTaskView(id: $id, label: $label) {\n      id\n    }\n  }\n": types.DuplicateTaskViewDocument,
    "\n  mutation DeleteTaskView($id: ID!) {\n    deleteTaskView(id: $id)\n  }\n": types.DeleteTaskViewDocument,
    "\n  mutation SetDefaultTaskView($id: ID!) {\n    setDefaultTaskView(id: $id)\n  }\n": types.SetDefaultTaskViewDocument,
    "\n  mutation MoveTaskView($id: ID!, $index: Int!) {\n    moveTaskView(id: $id, index: $index)\n  }\n": types.MoveTaskViewDocument,
    "\n  query TableColumnDefaults($tableKey: String!) {\n    tableColumnDefaults(tableKey: $tableKey) {\n      columnOrder\n      hiddenColumns\n      pinnedColumns\n      treeColumn\n    }\n  }\n": types.TableColumnDefaultsDocument,
    "\n  mutation SetTableColumnDefaults($tableKey: String!, $layout: TableColumnLayoutInput) {\n    setTableColumnDefaults(tableKey: $tableKey, layout: $layout) {\n      columnOrder\n      hiddenColumns\n      pinnedColumns\n      treeColumn\n    }\n  }\n": types.SetTableColumnDefaultsDocument,
    "\n  mutation UploadAttachment($file: File!) {\n    uploadAttachment(file: $file) {\n      id\n      filename\n      url\n      isImage\n    }\n  }\n": types.UploadAttachmentDocument,
    "\n  mutation SetSettingsItemLook($kind: SettingsListKind!, $id: ID!, $input: SettingsItemLookInput!) {\n    setSettingsItemLook(kind: $kind, id: $id, input: $input)\n  }\n": types.SetSettingsItemLookDocument,
    "\n  mutation ReorderSettingsItems($kind: SettingsListKind!, $ids: [ID!]!) {\n    reorderSettingsItems(kind: $kind, ids: $ids)\n  }\n": types.ReorderSettingsItemsDocument,
    "\n  fragment CatalogItemFields on CatalogItem {\n    id\n    kind\n    label\n    description\n    unit\n    unitPrice\n    vatRate\n    archived\n  }\n": types.CatalogItemFieldsFragmentDoc,
    "\n  query CatalogItems {\n    catalogItems {\n      ...CatalogItemFields\n    }\n  }\n": types.CatalogItemsDocument,
    "\n  mutation CreateCatalogItem($input: CatalogItemInput!) {\n    createCatalogItem(input: $input) {\n      id\n    }\n  }\n": types.CreateCatalogItemDocument,
    "\n  mutation UpdateCatalogItem($id: ID!, $input: CatalogItemPatch!) {\n    updateCatalogItem(id: $id, input: $input) {\n      ...CatalogItemFields\n    }\n  }\n": types.UpdateCatalogItemDocument,
    "\n  mutation DeleteCatalogItem($id: ID!) {\n    deleteCatalogItem(id: $id)\n  }\n": types.DeleteCatalogItemDocument,
    "\n  fragment AccountingDocumentListFields on AccountingDocument {\n    id\n    archived\n    type\n    status\n    number\n    issueDate\n    dueDate\n    clientId\n    clientName\n    projectId\n    collectionAccountId\n    label\n    totalNet\n    totalGross\n    currency\n    invoicedNet\n    sourceNumber\n    recurringId\n    trackingStatus {\n      id\n      archived\n      label\n      color\n      category\n    }\n    paymentMethods\n    balance\n    paid\n    overdue\n    sentAt\n    sentVia\n    acceptedAt\n    depositType\n    depositValue\n    attachments {\n      id\n      filename\n      url\n    }\n  }\n": types.AccountingDocumentListFieldsFragmentDoc,
    "\n  fragment AccountingDocumentFields on AccountingDocument {\n    ...AccountingDocumentListFields\n    serviceStart\n    serviceEnd\n    serviceId\n    contactId\n    sourceId\n    importedSourceId\n    importedSourceNumber\n    derived {\n      id\n      type\n      status\n      number\n      totalGross\n    }\n    seller\n    buyer\n    introduction\n    referenceLabel\n    referenceValue\n    conclusion\n    paymentTerms\n    paymentMethods\n    lateInterest\n    depositType\n    depositValue\n    billingSchedule\n    otherMentions\n    timeEntries {\n      id\n      projectId\n      description\n      startedAt\n      duration\n    }\n    showBankDetails\n    vatApplicable\n    vatExemptionText\n    globalDiscountType\n    globalDiscountValue\n    totalVat\n    frozenTotals {\n      lines {\n        gross\n        discount\n        net\n      }\n      itemsNet\n      globalDiscount\n      deductions\n      totalNet\n      vat {\n        rate\n        base\n        vat\n      }\n      totalVat\n      disbursements\n      totalGross\n    }\n    finalizedAt\n    updatedAt\n    sentAt\n    sentVia\n    acceptedAt\n    signedFileUrl\n    signedFilename\n    paid\n    credited\n    reminders {\n      id\n      date\n      note\n    }\n    payments {\n      id\n      amount\n      entry {\n        id\n        date\n        accountLabel\n        methodLabel\n      }\n    }\n    lines {\n      id\n      kind\n      label\n      description\n      quantity\n      unit\n      unitPrice\n      vatRate\n      discountType\n      discountValue\n      deductedDocumentId\n    }\n    attachments {\n      id\n      filename\n      size\n      url\n    }\n  }\n": types.AccountingDocumentFieldsFragmentDoc,
    "\n  query AccountingDocuments($clientId: ID, $projectId: ID) {\n    accountingDocuments(clientId: $clientId, projectId: $projectId) {\n      ...AccountingDocumentListFields\n    }\n  }\n": types.AccountingDocumentsDocument,
    "\n  query AccountingDocument($id: ID!) {\n    accountingDocument(id: $id) {\n      ...AccountingDocumentFields\n    }\n  }\n": types.AccountingDocumentDocument,
    "\n  query NewDocumentDefaults($type: AccountingDocumentType!, $clientId: ID!, $issueDate: Date!) {\n    newDocumentDefaults(type: $type, clientId: $clientId, issueDate: $issueDate)\n  }\n": types.NewDocumentDefaultsDocument,
    "\n  fragment RecurringInvoiceFields on RecurringInvoice {\n    id\n    archived\n    draft\n    label\n    templateId\n    recurrence\n    exceptions\n    startDate\n    nextDate\n    toIssue\n    active\n    issuedCount\n    template {\n      clientName\n      totalGross\n      currency\n    }\n  }\n": types.RecurringInvoiceFieldsFragmentDoc,
    "\n  query RecurringInvoices {\n    recurringInvoices {\n      ...RecurringInvoiceFields\n    }\n  }\n": types.RecurringInvoicesDocument,
    "\n  query ProjectResources($projectId: ID!) {\n    projectResources(projectId: $projectId) {\n      id\n      kind\n      label\n      note\n      url\n      size\n      createdAt\n    }\n  }\n": types.ProjectResourcesDocument,
    "\n  query DeductibleDeposits($clientId: ID!, $documentId: ID) {\n    deductibleDeposits(clientId: $clientId, documentId: $documentId) {\n      id\n      number\n      issueDate\n      totalGross\n      remaining {\n        rate\n        amount\n      }\n    }\n  }\n": types.DeductibleDepositsDocument,
    "\n  query LatestDocumentDate($type: AccountingDocumentType!, $documentId: ID) {\n    latestDocumentDate(type: $type, documentId: $documentId)\n  }\n": types.LatestDocumentDateDocument,
    "\n  mutation CreateAccountingDocument($type: AccountingDocumentType!, $input: AccountingDocumentInput!) {\n    createAccountingDocument(type: $type, input: $input) {\n      id\n    }\n  }\n": types.CreateAccountingDocumentDocument,
    "\n  mutation UpdateAccountingDocument($id: ID!, $input: AccountingDocumentPatch!) {\n    updateAccountingDocument(id: $id, input: $input) {\n      ...AccountingDocumentFields\n    }\n  }\n": types.UpdateAccountingDocumentDocument,
    "\n  mutation DeleteAccountingDocument($id: ID!) {\n    deleteAccountingDocument(id: $id)\n  }\n": types.DeleteAccountingDocumentDocument,
    "\n  mutation FinalizeAccountingDocument($id: ID!) {\n    finalizeAccountingDocument(id: $id) {\n      id\n      number\n    }\n  }\n": types.FinalizeAccountingDocumentDocument,
    "\n  mutation CreateDocumentFrom($sourceId: ID!, $type: AccountingDocumentType!, $depositPercent: Float, $issueDate: Date!) {\n    createDocumentFrom(sourceId: $sourceId, type: $type, depositPercent: $depositPercent, issueDate: $issueDate) {\n      id\n    }\n  }\n": types.CreateDocumentFromDocument,
    "\n  mutation CreateDepositInvoice($quoteId: ID, $importedQuoteId: ID, $percent: Float!, $issueDate: Date!) {\n    createDepositInvoice(quoteId: $quoteId, importedQuoteId: $importedQuoteId, percent: $percent, issueDate: $issueDate) {\n      id\n    }\n  }\n": types.CreateDepositInvoiceDocument,
    "\n  mutation DuplicateAccountingDocument($id: ID!, $issueDate: Date!) {\n    duplicateAccountingDocument(id: $id, issueDate: $issueDate) {\n      id\n    }\n  }\n": types.DuplicateAccountingDocumentDocument,
    "\n  mutation AddAccountingAttachments($id: ID!, $files: [File!]!) {\n    addAccountingAttachments(id: $id, files: $files) {\n      id\n    }\n  }\n": types.AddAccountingAttachmentsDocument,
    "\n  mutation SetAccountingDocumentProject($id: ID!, $projectId: ID) {\n    setAccountingDocumentProject(id: $id, projectId: $projectId)\n  }\n": types.SetAccountingDocumentProjectDocument,
    "\n  mutation SetAccountingDocumentCollectionAccount($id: ID!, $accountId: ID) {\n    setAccountingDocumentCollectionAccount(id: $id, accountId: $accountId)\n  }\n": types.SetAccountingDocumentCollectionAccountDocument,
    "\n  mutation SetImportedDocumentCollectionAccount($id: ID!, $accountId: ID) {\n    setImportedDocumentCollectionAccount(id: $id, accountId: $accountId)\n  }\n": types.SetImportedDocumentCollectionAccountDocument,
    "\n  mutation SetImportedDocumentProject($id: ID!, $projectId: ID) {\n    setImportedDocumentProject(id: $id, projectId: $projectId)\n  }\n": types.SetImportedDocumentProjectDocument,
    "\n  mutation RemoveAccountingAttachment($attachmentId: ID!) {\n    removeAccountingAttachment(attachmentId: $attachmentId)\n  }\n": types.RemoveAccountingAttachmentDocument,
    "\n  mutation CreateRecurringInvoice($documentId: ID!, $input: RecurringInvoiceInput!, $draft: Boolean) {\n    createRecurringInvoice(documentId: $documentId, input: $input, draft: $draft) {\n      id\n    }\n  }\n": types.CreateRecurringInvoiceDocument,
    "\n  mutation UpdateRecurringInvoice($id: ID!, $input: RecurringInvoiceChanges!) {\n    updateRecurringInvoice(id: $id, input: $input) {\n      ...RecurringInvoiceFields\n    }\n  }\n": types.UpdateRecurringInvoiceDocument,
    "\n  mutation IssueRecurringInvoice($id: ID!, $issueDate: Date!) {\n    issueRecurringInvoice(id: $id, issueDate: $issueDate) {\n      id\n      issueDate\n    }\n  }\n": types.IssueRecurringInvoiceDocument,
    "\n  mutation DeleteRecurringInvoice($id: ID!) {\n    deleteRecurringInvoice(id: $id)\n  }\n": types.DeleteRecurringInvoiceDocument,
    "\n  mutation AddProjectLink($projectId: ID!, $label: String!, $url: String!, $note: String) {\n    addProjectLink(projectId: $projectId, label: $label, url: $url, note: $note) {\n      id\n    }\n  }\n": types.AddProjectLinkDocument,
    "\n  mutation AddProjectFiles($projectId: ID!, $files: [File!]!) {\n    addProjectFiles(projectId: $projectId, files: $files) {\n      id\n    }\n  }\n": types.AddProjectFilesDocument,
    "\n  mutation UpdateProjectResource($id: ID!, $label: String, $url: String, $note: String) {\n    updateProjectResource(id: $id, label: $label, url: $url, note: $note) {\n      id\n    }\n  }\n": types.UpdateProjectResourceDocument,
    "\n  mutation DeleteProjectResource($id: ID!) {\n    deleteProjectResource(id: $id)\n  }\n": types.DeleteProjectResourceDocument,
    "\n  mutation MoveProjectResource($id: ID!, $index: Int!) {\n    moveProjectResource(id: $id, index: $index)\n  }\n": types.MoveProjectResourceDocument,
    "\n  fragment ImportedDocumentFields on ImportedDocument {\n    id\n    archived\n    type\n    number\n    issueDate\n    dueDate\n    clientId\n    clientName\n    projectId\n    collectionAccountId\n    label\n    totalNet\n    totalVat\n    totalGross\n    currency\n    note\n    fileUrl\n    filename\n    settled\n    paid\n    balance\n    overdue\n    trackingStatus {\n      id\n      archived\n      label\n      color\n      category\n    }\n    fileMimeType\n    sentAt\n    sentVia\n  }\n": types.ImportedDocumentFieldsFragmentDoc,
    "\n  query ImportedDocuments($clientId: ID, $projectId: ID) {\n    importedDocuments(clientId: $clientId, projectId: $projectId) {\n      ...ImportedDocumentFields\n    }\n  }\n": types.ImportedDocumentsDocument,
    "\n  query ImportedDocument($id: ID!) {\n    importedDocument(id: $id) {\n      ...ImportedDocumentFields\n    }\n  }\n": types.ImportedDocumentDocument,
    "\n  mutation MarkImportedDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID!) {\n    markImportedDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)\n  }\n": types.MarkImportedDocumentSentDocument,
    "\n  mutation SetImportedDocumentTrackingStatus($id: ID!, $statusId: ID) {\n    setImportedDocumentTrackingStatus(id: $id, statusId: $statusId)\n  }\n": types.SetImportedDocumentTrackingStatusDocument,
    "\n  mutation ImportDocument($input: ImportedDocumentInput!, $file: File) {\n    importDocument(input: $input, file: $file) {\n      id\n    }\n  }\n": types.ImportDocumentDocument,
    "\n  mutation UpdateImportedDocument($id: ID!, $input: ImportedDocumentPatch!, $file: File) {\n    updateImportedDocument(id: $id, input: $input, file: $file) {\n      ...ImportedDocumentFields\n    }\n  }\n": types.UpdateImportedDocumentDocument,
    "\n  mutation DeleteImportedDocument($id: ID!) {\n    deleteImportedDocument(id: $id)\n  }\n": types.DeleteImportedDocumentDocument,
    "\n  fragment CompanyProfileFields on CompanyProfile {\n    name\n    contact\n    legalForm\n    capital\n    registration\n    siren\n    siret\n    activityCode\n    vatNumber\n    vatApplicable\n    vatExemptionText\n    address\n    email\n    phone\n    website\n    logoUrl\n    bankName\n    accountHolder\n    iban\n    bic\n    paymentTerms\n    paymentDays\n    paymentMethods\n    lateInterest\n    otherMentions\n    referenceLabel\n    quoteValidityDays\n  }\n": types.CompanyProfileFieldsFragmentDoc,
    "\n  query CompanyProfile {\n    companyProfile {\n      ...CompanyProfileFields\n    }\n  }\n": types.CompanyProfileDocument,
    "\n  query DocumentSequences($year: Int!) {\n    documentSequences(year: $year) {\n      type\n      year\n      nextNumber\n      minimum\n    }\n  }\n": types.DocumentSequencesDocument,
    "\n  fragment ClientServiceFields on ClientService {\n    id\n    label\n    address\n    email\n    phones\n  }\n": types.ClientServiceFieldsFragmentDoc,
    "\n  fragment ClientContactFields on ClientContact {\n    id\n    serviceId\n    firstName\n    lastName\n    email\n    jobTitle\n    phones\n    archived\n  }\n": types.ClientContactFieldsFragmentDoc,
    "\n  fragment ClientDetailsFields on Client {\n    id\n    name\n    archived\n    kind\n    firstName\n    lastName\n    address\n    email\n    phones\n    website\n    vatNumber\n    siren\n    siret\n    activityCode\n  }\n": types.ClientDetailsFieldsFragmentDoc,
    "\n  query ClientBilling($id: ID!) {\n    client(id: $id) {\n      ...ClientDetailsFields\n      services {\n        ...ClientServiceFields\n      }\n      contacts {\n        ...ClientContactFields\n      }\n    }\n  }\n": types.ClientBillingDocument,
    "\n  query ClientContacts {\n    clientContacts {\n      id\n      firstName\n      lastName\n      email\n      phones\n      archived\n      client {\n        id\n        name\n        archived\n      }\n    }\n  }\n": types.ClientContactsDocument,
    "\n  mutation UpdateCompanyProfile($input: CompanyProfilePatch!) {\n    updateCompanyProfile(input: $input) {\n      ...CompanyProfileFields\n    }\n  }\n": types.UpdateCompanyProfileDocument,
    "\n  mutation SetCompanyLogo($file: File) {\n    setCompanyLogo(file: $file) {\n      logoUrl\n    }\n  }\n": types.SetCompanyLogoDocument,
    "\n  mutation SetDocumentSequence($type: AccountingDocumentType!, $year: Int!, $nextNumber: Int!) {\n    setDocumentSequence(type: $type, year: $year, nextNumber: $nextNumber)\n  }\n": types.SetDocumentSequenceDocument,
    "\n  mutation UpdateClientDetails($id: ID!, $input: ClientDetailsPatch!) {\n    updateClientDetails(id: $id, input: $input) {\n      ...ClientDetailsFields\n    }\n  }\n": types.UpdateClientDetailsDocument,
    "\n  mutation CreateClientService($clientId: ID!, $input: ClientServiceInput!) {\n    createClientService(clientId: $clientId, input: $input) {\n      id\n    }\n  }\n": types.CreateClientServiceDocument,
    "\n  mutation UpdateClientService($id: ID!, $input: ClientServicePatch!) {\n    updateClientService(id: $id, input: $input) {\n      clientId\n      ...ClientServiceFields\n    }\n  }\n": types.UpdateClientServiceDocument,
    "\n  mutation DeleteClientService($id: ID!) {\n    deleteClientService(id: $id)\n  }\n": types.DeleteClientServiceDocument,
    "\n  mutation CreateClientContact($clientId: ID!, $input: ClientContactInput!) {\n    createClientContact(clientId: $clientId, input: $input) {\n      id\n    }\n  }\n": types.CreateClientContactDocument,
    "\n  mutation UpdateClientContact($id: ID!, $input: ClientContactPatch!) {\n    updateClientContact(id: $id, input: $input) {\n      clientId\n      ...ClientContactFields\n    }\n  }\n": types.UpdateClientContactDocument,
    "\n  mutation DeleteClientContact($id: ID!) {\n    deleteClientContact(id: $id)\n  }\n": types.DeleteClientContactDocument,
    "\n  query DocumentStatuses {\n    documentStatuses {\n      id\n      archived\n      scope\n      label\n      color\n      iconUrl\n      category\n      position\n      documentCount\n    }\n  }\n": types.DocumentStatusesDocument,
    "\n  query OverdueInvoices {\n    overdueInvoices {\n      id\n      archived\n      type\n      number\n      clientId\n      clientName\n      projectId\n      contactId\n      serviceId\n      issueDate\n      dueDate\n      sentAt\n      sentVia\n      totalGross\n      currency\n      balance\n      billingEmail\n      reminderCount\n      lastReminderAt\n    }\n  }\n": types.OverdueInvoicesDocument,
    "\n  mutation SendDocumentReminders($accountId: ID!, $documentIds: [ID!]!) {\n    sendDocumentReminders(accountId: $accountId, documentIds: $documentIds) {\n      documentId\n      number\n      error\n    }\n  }\n": types.SendDocumentRemindersDocument,
    "\n  mutation CreateDocumentStatus($scope: DocumentStatusScope!, $label: String!, $color: String!, $category: DocumentStatusCategory!) {\n    createDocumentStatus(scope: $scope, label: $label, color: $color, category: $category) {\n      id\n    }\n  }\n": types.CreateDocumentStatusDocument,
    "\n  mutation UpdateDocumentStatus($id: ID!, $label: String, $color: String, $category: DocumentStatusCategory) {\n    updateDocumentStatus(id: $id, label: $label, color: $color, category: $category) {\n      id\n    }\n  }\n": types.UpdateDocumentStatusDocument,
    "\n  mutation DeleteDocumentStatus($id: ID!) {\n    deleteDocumentStatus(id: $id)\n  }\n": types.DeleteDocumentStatusDocument,
    "\n  mutation SetDocumentTrackingStatus($id: ID!, $statusId: ID!) {\n    setDocumentTrackingStatus(id: $id, statusId: $statusId)\n  }\n": types.SetDocumentTrackingStatusDocument,
    "\n  mutation MarkDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID) {\n    markDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)\n  }\n": types.MarkDocumentSentDocument,
    "\n  mutation AcceptQuote($id: ID!, $date: Date!, $file: File) {\n    acceptQuote(id: $id, date: $date, file: $file) {\n      id\n    }\n  }\n": types.AcceptQuoteDocument,
    "\n  mutation RemoveSignedQuote($id: ID!) {\n    removeSignedQuote(id: $id)\n  }\n": types.RemoveSignedQuoteDocument,
    "\n  mutation AddDocumentReminder($id: ID!, $note: String) {\n    addDocumentReminder(id: $id, note: $note) {\n      id\n    }\n  }\n": types.AddDocumentReminderDocument,
    "\n  mutation DeleteDocumentReminder($id: ID!) {\n    deleteDocumentReminder(id: $id)\n  }\n": types.DeleteDocumentReminderDocument,
    "\n  mutation RecordDocumentPayment($id: ID!, $input: DocumentPaymentInput!) {\n    recordDocumentPayment(id: $id, input: $input) {\n      id\n    }\n  }\n": types.RecordDocumentPaymentDocument,
    "\n  fragment ReminderFields on Reminder {\n    before\n    at\n    days\n    anchor\n    ringtone\n  }\n": types.ReminderFieldsFragmentDoc,
    "\n  fragment AlarmRingFields on AlarmRing {\n    id\n    key\n    workspaceId\n    title\n    lines\n    path\n    linkLabel\n    ringtone\n    dueAt\n    ringingSince\n    nextAt\n    stoppedAt\n  }\n": types.AlarmRingFieldsFragmentDoc,
    "\n  query AlarmRings {\n    alarmRings {\n      ...AlarmRingFields\n    }\n  }\n": types.AlarmRingsDocument,
    "\n  mutation RingAlarm($input: AlarmRingInput!) {\n    ringAlarm(input: $input) {\n      ...AlarmRingFields\n    }\n  }\n": types.RingAlarmDocument,
    "\n  mutation SnoozeAlarmRing($key: String!) {\n    snoozeAlarmRing(key: $key) {\n      ...AlarmRingFields\n    }\n  }\n": types.SnoozeAlarmRingDocument,
    "\n  mutation StopAlarmRing($key: String!) {\n    stopAlarmRing(key: $key)\n  }\n": types.StopAlarmRingDocument,
    "\n  fragment AlarmFields on Alarm {\n    id\n    label\n    note\n    type\n    startDate\n    time\n    recurrence\n    exceptions\n    minutes\n    projectId\n    taskId\n    enabled\n    lastFiredAt\n    createdAt\n  }\n": types.AlarmFieldsFragmentDoc,
    "\n  query Alarms {\n    alarms {\n      ...AlarmFields\n    }\n  }\n": types.AlarmsDocument,
    "\n  mutation CreateAlarm($input: AlarmInput!) {\n    createAlarm(input: $input) {\n      id\n    }\n  }\n": types.CreateAlarmDocument,
    "\n  mutation PatchAlarm($id: ID!, $input: AlarmPatch!) {\n    patchAlarm(id: $id, input: $input) {\n      ...AlarmFields\n    }\n  }\n": types.PatchAlarmDocument,
    "\n  mutation SplitAlarm($id: ID!, $date: Date!) {\n    splitAlarm(id: $id, date: $date) {\n      id\n    }\n  }\n": types.SplitAlarmDocument,
    "\n  mutation UndoAlarmSplit($id: ID!, $splitId: ID!, $date: Date!, $recurrence: JSON!, $exceptions: JSON!) {\n    undoAlarmSplit(id: $id, splitId: $splitId, date: $date, recurrence: $recurrence, exceptions: $exceptions) {\n      id\n    }\n  }\n": types.UndoAlarmSplitDocument,
    "\n  mutation DeleteAlarm($id: ID!) {\n    deleteAlarm(id: $id)\n  }\n": types.DeleteAlarmDocument,
    "\n  mutation MarkAlarmFired($id: ID!, $at: DateTime!) {\n    markAlarmFired(id: $id, at: $at)\n  }\n": types.MarkAlarmFiredDocument,
    "\n  query PushConfig {\n    pushPublicKey\n    pushSubscriptions {\n      id\n      endpoint\n      label\n      createdAt\n      lastSuccessAt\n    }\n  }\n": types.PushConfigDocument,
    "\n  mutation RegisterPushSubscription($input: PushSubscriptionInput!) {\n    registerPushSubscription(input: $input) {\n      id\n    }\n  }\n": types.RegisterPushSubscriptionDocument,
    "\n  mutation RemovePushSubscription($id: ID!) {\n    removePushSubscription(id: $id)\n  }\n": types.RemovePushSubscriptionDocument,
    "\n  mutation TestPushSubscription($id: ID!) {\n    testPushSubscription(id: $id)\n  }\n": types.TestPushSubscriptionDocument,
    "\n  fragment AccountUser on User {\n    id\n    username\n    email\n    pendingEmail\n    contributorId\n    ringSettings {\n      ringMinutes\n      loop\n      repeatMinutes\n      ringtone\n      outside\n    }\n  }\n": types.AccountUserFragmentDoc,
    "\n  query Me {\n    me {\n      ...AccountUser\n    }\n  }\n": types.MeDocument,
    "\n  mutation Login($identifier: String!, $password: String!) {\n    login(identifier: $identifier, password: $password) {\n      ...AccountUser\n    }\n  }\n": types.LoginDocument,
    "\n  mutation Logout {\n    logout\n  }\n": types.LogoutDocument,
    "\n  mutation RequestPasswordReset($identifier: String!) {\n    requestPasswordReset(identifier: $identifier)\n  }\n": types.RequestPasswordResetDocument,
    "\n  mutation ResetPassword($token: String!, $password: String!) {\n    resetPassword(token: $token, password: $password)\n  }\n": types.ResetPasswordDocument,
    "\n  mutation ConfirmEmailChange($token: String!) {\n    confirmEmailChange(token: $token)\n  }\n": types.ConfirmEmailChangeDocument,
    "\n  mutation ChangePassword($currentPassword: String!, $password: String!) {\n    changePassword(currentPassword: $currentPassword, password: $password)\n  }\n": types.ChangePasswordDocument,
    "\n  mutation UpdateRingSettings($input: RingSettingsPatch!) {\n    updateRingSettings(input: $input) {\n      ...AccountUser\n    }\n  }\n": types.UpdateRingSettingsDocument,
    "\n  mutation ChangeUsername($currentPassword: String!, $username: String!) {\n    changeUsername(currentPassword: $currentPassword, username: $username) {\n      ...AccountUser\n    }\n  }\n": types.ChangeUsernameDocument,
    "\n  mutation RequestEmailChange($currentPassword: String!, $email: String!) {\n    requestEmailChange(currentPassword: $currentPassword, email: $email) {\n      ...AccountUser\n    }\n  }\n": types.RequestEmailChangeDocument,
    "\n  mutation CancelEmailChange {\n    cancelEmailChange {\n      ...AccountUser\n    }\n  }\n": types.CancelEmailChangeDocument,
    "\n  fragment CalendarEventOccurrenceFields on CalendarEventOccurrence {\n    key\n    eventId\n    occurrenceDate\n    modified\n    label\n    description\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    allDay\n    startDate\n    startTime\n    endDate\n    endTime\n    start\n    end\n    recurrence\n    seriesStartDate\n    seriesHours {\n      startTime\n      endTime\n      weekdayHours {\n        weekdays\n        startTime\n        endTime\n      }\n    }\n    reminders {\n      ...ReminderFields\n    }\n    travelBefore\n    travelAfter\n    projectId\n    calendarId\n    busy\n    archived\n    contributorIds\n    relationIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    categoryIds\n    taskIds\n    libraryDocumentIds\n    projectResourceIds\n    savedCountdownIds\n    routineLinks {\n      routineId\n      date\n      shownDate\n    }\n    calledOff\n    reason\n    postponedFrom {\n      eventId\n      date\n      label\n    }\n    postponedTo {\n      eventId\n      label\n      startDate\n      startTime\n    }\n    trackedSeconds\n    lastShownDate\n    firstShownDate\n    series {\n      label\n      description\n      location\n      locationLat\n      locationLon\n      links {\n        url\n        label\n      }\n      allDay\n      startDate\n      endDate\n      travelBefore\n      travelAfter\n    }\n  }\n": types.CalendarEventOccurrenceFieldsFragmentDoc,
    "\n  query CalendarEventExceptions($id: ID!) {\n    calendarEventExceptions(id: $id) {\n      date\n      to\n      reason\n      cancelled\n      calledOff\n      postponedTo\n      allDay\n      startDate\n      startTime\n      endDate\n      endTime\n      otherHours\n      label\n      changed\n    }\n  }\n": types.CalendarEventExceptionsDocument,
    "\n  fragment WorkScheduleFields on WorkSchedule {\n    id\n    archived\n    label\n    startDate\n    endDate\n    typeId\n    ephemeris\n    unavailable\n    cases\n    exceptions\n    reminders {\n      ...ReminderFields\n    }\n  }\n": types.WorkScheduleFieldsFragmentDoc,
    "\n  query WorkSchedules {\n    workSchedules {\n      ...WorkScheduleFields\n    }\n    scheduleTypes {\n      id\n      archived\n      label\n      color\n      iconUrl\n      dayDisplay\n      dayBar\n      monthDisplay\n      ephemeris\n      unavailable\n      budgetContext\n      sharedContext\n      position\n      subscriberCount\n    }\n    defaultScheduleKind {\n      label\n      color\n      dayDisplay\n      dayBar\n      monthDisplay\n    }\n    birthdayLook {\n      shown\n      color\n    }\n  }\n": types.WorkSchedulesDocument,
    "\n  query ForeignScheduleKinds {\n    foreignScheduleKinds {\n      workspaceId\n      workspaceLabel\n      typeId\n      label\n      color\n      sourceColor\n      dayDisplay\n      dayBar\n      monthDisplay\n      customized\n      scheduleCount\n      subscribed\n      archived\n      ephemeris\n      unavailable\n    }\n  }\n": types.ForeignScheduleKindsDocument,
    "\n  query SubscribedWorkSchedules {\n    subscribedWorkSchedules {\n      id\n      archived\n      kindArchived\n      label\n      startDate\n      endDate\n      cases\n      exceptions\n      typeLabel\n      typeId\n      ephemeris\n      color\n      dayDisplay\n      dayBar\n      monthDisplay\n      unavailable\n      workspaceId\n      workspaceLabel\n    }\n  }\n": types.SubscribedWorkSchedulesDocument,
    "\n  query OtherWorkspaceSchedules {\n    otherWorkspaceSchedules {\n      id\n      archived\n      label\n      startDate\n      endDate\n      cases\n      exceptions\n      typeId\n      ephemeris\n      unavailable\n      workspaceId\n      workspaceLabel\n    }\n  }\n": types.OtherWorkspaceSchedulesDocument,
    "\n  mutation CreateScheduleType($input: ScheduleTypeInput!) {\n    createScheduleType(input: $input) {\n      id\n    }\n  }\n": types.CreateScheduleTypeDocument,
    "\n  mutation UpdateScheduleType($id: ID!, $input: ScheduleTypePatch!, $confirmLoss: Boolean) {\n    updateScheduleType(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": types.UpdateScheduleTypeDocument,
    "\n  mutation DeleteScheduleType($id: ID!, $confirmLoss: Boolean) {\n    deleteScheduleType(id: $id, confirmLoss: $confirmLoss)\n  }\n": types.DeleteScheduleTypeDocument,
    "\n  mutation SubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {\n    subscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId) {\n      typeId\n      workspaceId\n    }\n  }\n": types.SubscribeScheduleKindDocument,
    "\n  mutation SaveDefaultScheduleKind($input: DefaultScheduleKindPatch!) {\n    saveDefaultScheduleKind(input: $input) {\n      label\n    }\n  }\n": types.SaveDefaultScheduleKindDocument,
    "\n  mutation SaveBirthdayLook($input: BirthdayLookPatch!) {\n    saveBirthdayLook(input: $input) {\n      shown\n    }\n  }\n": types.SaveBirthdayLookDocument,
    "\n  mutation SetScheduleSubscriptionLook($workspaceId: ID!, $typeId: ID, $input: ScheduleSubscriptionLookInput!) {\n    setScheduleSubscriptionLook(workspaceId: $workspaceId, typeId: $typeId, input: $input)\n  }\n": types.SetScheduleSubscriptionLookDocument,
    "\n  mutation SetScheduleSubscriptionUnavailable($workspaceId: ID!, $typeId: ID, $unavailable: Boolean!, $confirmLoss: Boolean) {\n    setScheduleSubscriptionUnavailable(workspaceId: $workspaceId, typeId: $typeId, unavailable: $unavailable, confirmLoss: $confirmLoss)\n  }\n": types.SetScheduleSubscriptionUnavailableDocument,
    "\n  mutation UnsubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {\n    unsubscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId)\n  }\n": types.UnsubscribeScheduleKindDocument,
    "\n  mutation CreateWorkSchedule($input: WorkScheduleInput!, $confirmLoss: Boolean, $copyOf: ID) {\n    createWorkSchedule(input: $input, confirmLoss: $confirmLoss, copyOf: $copyOf) {\n      ...WorkScheduleFields\n    }\n  }\n": types.CreateWorkScheduleDocument,
    "\n  mutation UpdateWorkSchedule($id: ID!, $input: WorkSchedulePatch!, $confirmLoss: Boolean) {\n    updateWorkSchedule(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...WorkScheduleFields\n    }\n  }\n": types.UpdateWorkScheduleDocument,
    "\n  mutation SetWorkScheduleEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {\n    setWorkScheduleEphemeris(id: $id, ephemeris: $ephemeris, confirmLoss: $confirmLoss)\n  }\n": types.SetWorkScheduleEphemerisDocument,
    "\n  mutation SetScheduleTypeEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {\n    setScheduleTypeEphemeris(id: $id, ephemeris: $ephemeris, confirmLoss: $confirmLoss)\n  }\n": types.SetScheduleTypeEphemerisDocument,
    "\n  mutation DeleteWorkSchedule($id: ID!, $confirmLoss: Boolean) {\n    deleteWorkSchedule(id: $id, confirmLoss: $confirmLoss)\n  }\n": types.DeleteWorkScheduleDocument,
    "\n  mutation SetCalendarEventCalledOff($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date, $calledOff: Boolean!, $confirmLoss: Boolean) {\n    setCalendarEventCalledOff(id: $id, scope: $scope, occurrenceDate: $occurrenceDate, calledOff: $calledOff, confirmLoss: $confirmLoss)\n  }\n": types.SetCalendarEventCalledOffDocument,
    "\n  mutation PostponeCalendarEvent($id: ID!, $occurrenceDate: Date, $input: CalendarEventInput!) {\n    postponeCalendarEvent(id: $id, occurrenceDate: $occurrenceDate, input: $input) {\n      id\n    }\n  }\n": types.PostponeCalendarEventDocument,
    "\n  query CalendarEvents($from: Date!, $to: Date!) {\n    calendarEvents(from: $from, to: $to) {\n      ...CalendarEventOccurrenceFields\n    }\n    calendars {\n      id\n      archived\n    }\n  }\n": types.CalendarEventsDocument,
    "\n  query Calendars {\n    calendars {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n      subscriberCount\n    }\n    calendarSubscriptions {\n      id\n      calendarId\n      label\n      color\n      workspace {\n        id\n        label\n        kind\n      }\n    }\n  }\n": types.CalendarsDocument,
    "\n  query SubscribableCalendars {\n    subscribableCalendars {\n      id\n      label\n      color\n      subscribed\n      workspace {\n        id\n        label\n        kind\n      }\n    }\n  }\n": types.SubscribableCalendarsDocument,
    "\n  query SubscribedCalendarEvents($from: Date!, $to: Date!) {\n    subscribedCalendarEvents(from: $from, to: $to) {\n      ...CalendarEventOccurrenceFields\n    }\n  }\n": types.SubscribedCalendarEventsDocument,
    "\n  mutation CreateCalendar($input: LabelColorInput!) {\n    createCalendar(input: $input) {\n      id\n    }\n  }\n": types.CreateCalendarDocument,
    "\n  mutation UpdateCalendar($id: ID!, $input: LabelColorPatch!) {\n    updateCalendar(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateCalendarDocument,
    "\n  mutation DeleteCalendar($id: ID!) {\n    deleteCalendar(id: $id)\n  }\n": types.DeleteCalendarDocument,
    "\n  mutation SubscribeCalendar($calendarId: ID!) {\n    subscribeCalendar(calendarId: $calendarId) {\n      id\n    }\n  }\n": types.SubscribeCalendarDocument,
    "\n  mutation UnsubscribeCalendar($calendarId: ID!) {\n    unsubscribeCalendar(calendarId: $calendarId)\n  }\n": types.UnsubscribeCalendarDocument,
    "\n  mutation CreateCalendarEvent($input: CalendarEventInput!, $written: [CalendarEventExceptionWritten!], $copyOf: ID) {\n    createCalendarEvent(input: $input, written: $written, copyOf: $copyOf) {\n      id\n    }\n  }\n": types.CreateCalendarEventDocument,
    "\n  mutation UpdateCalendarEvent($id: ID!, $input: CalendarEventInput!, $scope: CalendarEventScope!, $occurrenceDate: Date, $confirmLoss: Boolean, $movedRule: JSON, $exceptions: CalendarEventExceptionsChange) {\n    updateCalendarEvent(id: $id, input: $input, scope: $scope, occurrenceDate: $occurrenceDate, confirmLoss: $confirmLoss, movedRule: $movedRule, exceptions: $exceptions) {\n      id\n    }\n  }\n": types.UpdateCalendarEventDocument,
    "\n  mutation DeleteCalendarEvent($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date) {\n    deleteCalendarEvent(id: $id, scope: $scope, occurrenceDate: $occurrenceDate)\n  }\n": types.DeleteCalendarEventDocument,
    "\n  mutation PatchCalendarEvent($id: ID!, $input: CalendarEventPatch!, $confirmLoss: Boolean) {\n    patchCalendarEvent(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...CalendarEventOccurrenceFields\n    }\n  }\n": types.PatchCalendarEventDocument,
    "\n  query Birthdays {\n    birthdays(archived: true) {\n      id\n      contributorId\n      relationId\n      name\n      birthDate\n      archived\n      aliases\n      reminders {\n        ...ReminderFields\n      }\n    }\n  }\n": types.BirthdaysDocument,
    "\n  query BirthdayPersonNames {\n    birthdayPersonNames {\n      id\n      name\n      archived\n    }\n  }\n": types.BirthdayPersonNamesDocument,
    "\n  fragment CategoryFields on Category {\n    id\n    archived\n    label\n    color\n    iconUrl\n    parentId\n    position\n    forEvents\n    forTasks\n    forRoutines\n    forProjects\n    forLists\n    forTreasury\n    forShopping\n  }\n": types.CategoryFieldsFragmentDoc,
    "\n  query Categories {\n    categories {\n      ...CategoryFields\n    }\n  }\n": types.CategoriesDocument,
    "\n  mutation CreateCategory($input: CategoryInput!, $usage: CategoryUsage) {\n    createCategory(input: $input, usage: $usage) {\n      id\n      label\n    }\n  }\n": types.CreateCategoryDocument,
    "\n  mutation UpdateCategory($id: ID!, $input: CategoryPatch!) {\n    updateCategory(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateCategoryDocument,
    "\n  mutation RestoreCategoryUsage($usage: CategoryUsage!, $ids: [ID!]!) {\n    restoreCategoryUsage(usage: $usage, ids: $ids)\n  }\n": types.RestoreCategoryUsageDocument,
    "\n  mutation MoveCategory($id: ID!, $parentId: ID, $index: Int) {\n    moveCategory(id: $id, parentId: $parentId, index: $index)\n  }\n": types.MoveCategoryDocument,
    "\n  query CategoryUses($id: ID!) {\n    categoryUses(id: $id) {\n      events\n      tasks\n      routines\n      projects\n      lists\n      treasuryEntries\n      treasuryLines\n      treasuryBudgets\n      budgetsDeleted\n      invoiceSettings\n      products\n      shoppingItems\n      subCategories\n    }\n  }\n": types.CategoryUsesDocument,
    "\n  mutation DeleteCategory($id: ID!) {\n    deleteCategory(id: $id)\n  }\n": types.DeleteCategoryDocument,
    "\n  mutation MergeCategories($fromId: ID!, $intoId: ID!) {\n    mergeCategories(fromId: $fromId, intoId: $intoId) {\n      id\n    }\n  }\n": types.MergeCategoriesDocument,
    "\n  query Comments($target: CommentTarget!, $id: String!, $occurrenceDate: Date) {\n    comments(target: $target, id: $id, occurrenceDate: $occurrenceDate) {\n      id\n      body\n      createdAt\n      githubAuthor\n    }\n  }\n": types.CommentsDocument,
    "\n  query CommentCounts($target: CommentTarget!, $ids: [String!]!) {\n    commentCounts(target: $target, ids: $ids) {\n      id\n      count\n    }\n  }\n": types.CommentCountsDocument,
    "\n  mutation AddComment($target: CommentTarget!, $id: String!, $body: String!, $occurrenceDate: Date, $mail: MailLocationInput, $mailCopyId: ID) {\n    addComment(target: $target, id: $id, body: $body, occurrenceDate: $occurrenceDate, mail: $mail, mailCopyId: $mailCopyId) {\n      id\n    }\n  }\n": types.AddCommentDocument,
    "\n  mutation UpdateComment($id: ID!, $body: String!) {\n    updateComment(id: $id, body: $body) {\n      id\n    }\n  }\n": types.UpdateCommentDocument,
    "\n  mutation DeleteComment($id: ID!) {\n    deleteComment(id: $id)\n  }\n": types.DeleteCommentDocument,
    "\n  fragment DeadTimeFields on DeadTime {\n    label\n    minutes\n    ringtone\n  }\n": types.DeadTimeFieldsFragmentDoc,
    "\n  fragment CountdownFields on Countdown {\n    id\n    label\n    durationSeconds\n    endsAt\n    remainingSeconds\n    ringtone\n    workspaceId\n    taskId\n    routineId\n    eventId\n    listId\n    occurrenceDate\n    subject\n    path\n    linkLabel\n    createdAt\n  }\n": types.CountdownFieldsFragmentDoc,
    "\n  query Countdowns {\n    countdowns {\n      ...CountdownFields\n    }\n  }\n": types.CountdownsDocument,
    "\n  mutation StartCountdown($input: CountdownInput!) {\n    startCountdown(input: $input) {\n      ...CountdownFields\n    }\n  }\n": types.StartCountdownDocument,
    "\n  mutation SetCountdownPaused($id: ID!, $paused: Boolean!) {\n    setCountdownPaused(id: $id, paused: $paused) {\n      id\n    }\n  }\n": types.SetCountdownPausedDocument,
    "\n  mutation ExtendCountdown($id: ID!, $minutes: Int!) {\n    extendCountdown(id: $id, minutes: $minutes) {\n      id\n    }\n  }\n": types.ExtendCountdownDocument,
    "\n  mutation RingCountdown($id: ID!) {\n    ringCountdown(id: $id)\n  }\n": types.RingCountdownDocument,
    "\n  mutation CancelCountdown($id: ID!) {\n    cancelCountdown(id: $id)\n  }\n": types.CancelCountdownDocument,
    "\n  fragment SavedCountdownFields on SavedCountdown {\n    id\n    label\n    color\n    iconUrl\n    position\n    archived\n    minutes\n    ringtone\n  }\n": types.SavedCountdownFieldsFragmentDoc,
    "\n  query SavedCountdowns {\n    savedCountdowns {\n      ...SavedCountdownFields\n    }\n  }\n": types.SavedCountdownsDocument,
    "\n  mutation CreateSavedCountdown($input: SavedCountdownInput!) {\n    createSavedCountdown(input: $input) {\n      id\n    }\n  }\n": types.CreateSavedCountdownDocument,
    "\n  mutation UpdateSavedCountdown($id: ID!, $input: SavedCountdownPatch!) {\n    updateSavedCountdown(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateSavedCountdownDocument,
    "\n  mutation DeleteSavedCountdown($id: ID!) {\n    deleteSavedCountdown(id: $id)\n  }\n": types.DeleteSavedCountdownDocument,
    "\n  mutation SetSavedCountdownLinks($target: SavedCountdownTarget!, $id: ID!, $savedCountdownIds: [ID!]!) {\n    setSavedCountdownLinks(target: $target, id: $id, savedCountdownIds: $savedCountdownIds)\n  }\n": types.SetSavedCountdownLinksDocument,
    "\n  query SprintTaskStatuses($today: Date!) {\n    sprintTaskStatuses(today: $today) {\n      sprintId\n      taskId\n      statusId\n      closed\n    }\n  }\n": types.SprintTaskStatusesDocument,
    "\n  fragment DashboardChartFields on DashboardChart {\n    id\n    dashboardId\n    label\n    config\n    wide\n    position\n  }\n": types.DashboardChartFieldsFragmentDoc,
    "\n  query Dashboards($section: DashboardSection!, $projectId: ID) {\n    dashboards(section: $section, projectId: $projectId) {\n      id\n      projectId\n      section\n      archived\n      label\n      position\n      charts {\n        ...DashboardChartFields\n      }\n    }\n  }\n": types.DashboardsDocument,
    "\n  mutation CreateDashboard($label: String!, $projectId: ID, $section: DashboardSection!) {\n    createDashboard(label: $label, projectId: $projectId, section: $section) {\n      id\n    }\n  }\n": types.CreateDashboardDocument,
    "\n  mutation RenameDashboard($id: ID!, $label: String!) {\n    renameDashboard(id: $id, label: $label) {\n      id\n    }\n  }\n": types.RenameDashboardDocument,
    "\n  mutation DeleteDashboard($id: ID!) {\n    deleteDashboard(id: $id)\n  }\n": types.DeleteDashboardDocument,
    "\n  mutation MoveDashboard($id: ID!, $index: Int!) {\n    moveDashboard(id: $id, index: $index)\n  }\n": types.MoveDashboardDocument,
    "\n  mutation CreateDashboardChart($dashboardId: ID!, $input: DashboardChartInput!) {\n    createDashboardChart(dashboardId: $dashboardId, input: $input) {\n      id\n    }\n  }\n": types.CreateDashboardChartDocument,
    "\n  mutation UpdateDashboardChart($id: ID!, $input: DashboardChartPatch!) {\n    updateDashboardChart(id: $id, input: $input) {\n      ...DashboardChartFields\n    }\n  }\n": types.UpdateDashboardChartDocument,
    "\n  mutation DuplicateDashboardChart($id: ID!) {\n    duplicateDashboardChart(id: $id) {\n      ...DashboardChartFields\n    }\n  }\n": types.DuplicateDashboardChartDocument,
    "\n  mutation TransferDashboardChart($id: ID!, $dashboardId: ID, $projectId: ID) {\n    transferDashboardChart(id: $id, dashboardId: $dashboardId, projectId: $projectId) {\n      id\n    }\n  }\n": types.TransferDashboardChartDocument,
    "\n  mutation DeleteDashboardChart($id: ID!) {\n    deleteDashboardChart(id: $id)\n  }\n": types.DeleteDashboardChartDocument,
    "\n  mutation MoveDashboardChart($id: ID!, $index: Int!) {\n    moveDashboardChart(id: $id, index: $index)\n  }\n": types.MoveDashboardChartDocument,
    "\n  fragment LinkedDocumentFields on LinkedDocument {\n    id\n    source\n    kind\n    label\n    url\n    projectId\n    place\n  }\n": types.LinkedDocumentFieldsFragmentDoc,
    "\n  query DocumentOptions {\n    documentOptions {\n      ...LinkedDocumentFields\n    }\n  }\n": types.DocumentOptionsDocument,
    "\n  query Places {\n    places {\n      id\n      archived\n      label\n      address\n      parentId\n      lat\n      lon\n      path\n      color\n      iconUrl\n      position\n    }\n  }\n": types.PlacesDocument,
    "\n  query SearchAddresses($text: String!, $near: GeoPointInput) {\n    searchAddresses(text: $text, near: $near) {\n      address\n      label\n      lat\n      lon\n    }\n  }\n": types.SearchAddressesDocument,
    "\n  query ReverseAddress($point: GeoPointInput!) {\n    reverseAddress(point: $point) {\n      address\n      label\n      lat\n      lon\n    }\n  }\n": types.ReverseAddressDocument,
    "\n  query TravelTime($from: GeoPointInput!, $to: GeoPointInput!, $mode: TravelMode!) {\n    travelTime(from: $from, to: $to, mode: $mode) {\n      seconds\n      meters\n    }\n  }\n": types.TravelTimeDocument,
    "\n  mutation SavePlace($id: ID, $input: PlaceInput!) {\n    savePlace(id: $id, input: $input) {\n      id\n    }\n  }\n": types.SavePlaceDocument,
    "\n  mutation UpdatePlace($id: ID!, $input: PlacePatch!) {\n    updatePlace(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdatePlaceDocument,
    "\n  mutation MovePlace($id: ID!, $parentId: ID, $index: Int!) {\n    movePlace(id: $id, parentId: $parentId, index: $index)\n  }\n": types.MovePlaceDocument,
    "\n  mutation DeletePlace($id: ID!) {\n    deletePlace(id: $id)\n  }\n": types.DeletePlaceDocument,
    "\n  query GithubLogin {\n    githubLogin\n  }\n": types.GithubLoginDocument,
    "\n  query GithubContributors {\n    githubContributors {\n      id\n      name\n      githubLogin\n    }\n  }\n": types.GithubContributorsDocument,
    "\n  query GithubPendingCommentDeletions {\n    githubPendingCommentDeletions {\n      count\n      oldestAt\n      lastError\n      attempts\n    }\n  }\n": types.GithubPendingCommentDeletionsDocument,
    "\n  query GithubBoard($url: String!) {\n    githubBoard(url: $url) {\n      id\n      title\n      url\n      fields {\n        id\n        name\n        dataType\n        iterationCount\n        issueField\n        options {\n          id\n          name\n        }\n      }\n      issueTypes {\n        id\n        name\n      }\n    }\n  }\n": types.GithubBoardDocument,
    "\n  fragment GithubLinkFields on GithubProjectLink {\n    id\n    projectId\n    url\n    label\n    statusFieldId\n    priorityFieldId\n    iterationFieldId\n    startFieldId\n    endFieldId\n    effortFieldId\n    deadlineFieldId\n    timeSpentFieldId\n    typeSource\n    typeFieldId\n    statusOptions\n    priorityOptions\n    typeOptions\n    syncAssignees\n    syncLabels\n    repositoryName\n    pushExisting\n    writeIterations\n    iterationWriteRefusal\n    enabled\n    lastSyncAt\n    lastSyncError\n    lastSyncSummary\n    iterationWriteError\n    linkedTaskCount\n  }\n": types.GithubLinkFieldsFragmentDoc,
    "\n  query GithubProjectLink($projectId: ID!) {\n    githubProjectLink(projectId: $projectId) {\n      ...GithubLinkFields\n    }\n  }\n": types.GithubProjectLinkDocument,
    "\n  mutation SetGithubToken($token: String!) {\n    setGithubToken(token: $token)\n  }\n": types.SetGithubTokenDocument,
    "\n  mutation RemoveGithubToken {\n    removeGithubToken\n  }\n": types.RemoveGithubTokenDocument,
    "\n  mutation SaveGithubLink($projectId: ID!, $input: GithubLinkInput!) {\n    saveGithubLink(projectId: $projectId, input: $input) {\n      id\n    }\n  }\n": types.SaveGithubLinkDocument,
    "\n  mutation UpdateGithubLink($projectId: ID!, $input: GithubLinkPatch!) {\n    updateGithubLink(projectId: $projectId, input: $input) {\n      ...GithubLinkFields\n    }\n  }\n": types.UpdateGithubLinkDocument,
    "\n  mutation ResumeGithubIterations($projectId: ID!) {\n    resumeGithubIterations(projectId: $projectId)\n  }\n": types.ResumeGithubIterationsDocument,
    "\n  mutation UnlinkGithubProject($projectId: ID!) {\n    unlinkGithubProject(projectId: $projectId)\n  }\n": types.UnlinkGithubProjectDocument,
    "\n  mutation SyncGithubProject($projectId: ID!) {\n    syncGithubProject(projectId: $projectId) {\n      pulledNew\n      pushedNew\n      pulled\n      pushed\n      unlinked\n      failed\n      sprints\n      sprintsPushed\n      sprintsSkipped\n      sprintsBlocked\n      sprintsUnpaired\n      renumbered\n      comments\n    }\n  }\n": types.SyncGithubProjectDocument,
    "\n  mutation SendTasksToGithub($ids: [ID!]!) {\n    sendTasksToGithub(ids: $ids) {\n      sent\n      errors\n    }\n  }\n": types.SendTasksToGithubDocument,
    "\n  mutation SetContributorGithubLogin($id: ID!, $login: String) {\n    setContributorGithubLogin(id: $id, login: $login)\n  }\n": types.SetContributorGithubLoginDocument,
    "\n  query Library {\n    documentFolders {\n      id\n      name\n      parentId\n    }\n    libraryDocuments {\n      id\n      folderId\n      kind\n      title\n      note\n      url\n      fileName\n      mimeType\n      size\n      updatedAt\n    }\n  }\n": types.LibraryDocument,
    "\n  mutation CreateDocumentFolder($name: String!, $parentId: ID) {\n    createDocumentFolder(name: $name, parentId: $parentId)\n  }\n": types.CreateDocumentFolderDocument,
    "\n  mutation RenameDocumentFolder($id: ID!, $name: String!) {\n    renameDocumentFolder(id: $id, name: $name)\n  }\n": types.RenameDocumentFolderDocument,
    "\n  mutation MoveDocumentFolder($id: ID!, $parentId: ID) {\n    moveDocumentFolder(id: $id, parentId: $parentId)\n  }\n": types.MoveDocumentFolderDocument,
    "\n  mutation DeleteDocumentFolder($id: ID!) {\n    deleteDocumentFolder(id: $id)\n  }\n": types.DeleteDocumentFolderDocument,
    "\n  mutation AddLibraryFiles($folderId: ID, $files: [File!]!) {\n    addLibraryFiles(folderId: $folderId, files: $files)\n  }\n": types.AddLibraryFilesDocument,
    "\n  mutation AddLibraryLink($folderId: ID, $title: String!, $url: String!, $note: String) {\n    addLibraryLink(folderId: $folderId, title: $title, url: $url, note: $note)\n  }\n": types.AddLibraryLinkDocument,
    "\n  mutation UpdateLibraryDocument($id: ID!, $title: String!, $url: String, $note: String, $file: File) {\n    updateLibraryDocument(id: $id, title: $title, url: $url, note: $note, file: $file)\n  }\n": types.UpdateLibraryDocumentDocument,
    "\n  mutation MoveLibraryDocuments($ids: [ID!]!, $folderId: ID) {\n    moveLibraryDocuments(ids: $ids, folderId: $folderId)\n  }\n": types.MoveLibraryDocumentsDocument,
    "\n  mutation ReorderDocumentFolder($id: ID!, $parentId: ID, $index: Int!) {\n    reorderDocumentFolder(id: $id, parentId: $parentId, index: $index)\n  }\n": types.ReorderDocumentFolderDocument,
    "\n  mutation ReorderLibraryDocument($id: ID!, $folderId: ID, $index: Int!) {\n    reorderLibraryDocument(id: $id, folderId: $folderId, index: $index)\n  }\n": types.ReorderLibraryDocumentDocument,
    "\n  mutation DeleteLibraryDocuments($ids: [ID!]!) {\n    deleteLibraryDocuments(ids: $ids)\n  }\n": types.DeleteLibraryDocumentsDocument,
    "\n  query Lists($projectId: ID) {\n    lists(projectId: $projectId) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      position\n      createdAt\n      updatedAt\n      usedBy\n      containedBy\n      items {\n        id\n        productId\n        childListId\n        multiplier\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        storeId\n        url\n        perishable\n        storageId\n        memberIds\n        relationIds\n        optional\n        position\n      }\n    }\n  }\n": types.ListsDocument,
    "\n  query List($id: ID!) {\n    list(id: $id) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      savedCountdownIds\n      usedBy\n      containedBy\n      updatedAt\n      items {\n        id\n        productId\n        childListId\n        multiplier\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        storeId\n        url\n        perishable\n        storageId\n        memberIds\n        relationIds\n        optional\n        position\n      }\n    }\n  }\n": types.ListDocument,
    "\n  query ListLinks($routineId: ID, $eventId: ID, $taskId: ID) {\n    listLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId) {\n      id\n      listId\n      multiplier\n    }\n  }\n": types.ListLinksDocument,
    "\n  query Checklist($routineId: ID, $eventId: ID, $taskId: ID, $occurrenceDate: Date) {\n    checklist(routineId: $routineId, eventId: $eventId, taskId: $taskId, occurrenceDate: $occurrenceDate) {\n      id\n      routineId\n      eventId\n      taskId\n      occurrenceDate\n      items {\n        id\n        productId\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        checkedAt\n        position\n        sources {\n          id\n          listId\n          label\n          quantity\n        }\n      }\n    }\n  }\n": types.ChecklistDocument,
    "\n  mutation CreateList($input: ListInput!, $draft: Boolean) {\n    createList(input: $input, draft: $draft) {\n      id\n    }\n  }\n": types.CreateListDocument,
    "\n  mutation UpdateList($id: ID!, $input: ListPatch!) {\n    updateList(id: $id, input: $input) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      updatedAt\n    }\n  }\n": types.UpdateListDocument,
    "\n  mutation AddListItem($listId: ID!, $input: ListItemInput!) {\n    addListItem(listId: $listId, input: $input) {\n      id\n    }\n  }\n": types.AddListItemDocument,
    "\n  mutation AddListProducts($listId: ID!, $productIds: [ID!]!) {\n    addListProducts(listId: $listId, productIds: $productIds) {\n      id\n    }\n  }\n": types.AddListProductsDocument,
    "\n  mutation AddListChild($listId: ID!, $childListId: ID!, $multiplier: Float!) {\n    addListChild(listId: $listId, childListId: $childListId, multiplier: $multiplier) {\n      id\n    }\n  }\n": types.AddListChildDocument,
    "\n  mutation SetListChildMultiplier($id: ID!, $multiplier: Float!) {\n    setListChildMultiplier(id: $id, multiplier: $multiplier)\n  }\n": types.SetListChildMultiplierDocument,
    "\n  mutation UpdateListItem($id: ID!, $input: ListItemPatch!) {\n    updateListItem(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateListItemDocument,
    "\n  mutation DeleteListItems($ids: [ID!]!) {\n    deleteListItems(ids: $ids)\n  }\n": types.DeleteListItemsDocument,
    "\n  mutation UseList($id: ID!, $multiplier: Float!) {\n    useList(id: $id, multiplier: $multiplier) {\n      taken\n      short\n    }\n  }\n": types.UseListDocument,
    "\n  mutation DuplicateList($id: ID!) {\n    duplicateList(id: $id) {\n      id\n    }\n  }\n": types.DuplicateListDocument,
    "\n  mutation DeleteList($id: ID!) {\n    deleteList(id: $id)\n  }\n": types.DeleteListDocument,
    "\n  mutation AddListToShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!, $multiplier: Float!) {\n    addListToShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId, multiplier: $multiplier) {\n      added\n      covered\n    }\n  }\n": types.AddListToShoppingListDocument,
    "\n  mutation RemoveListFromShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!) {\n    removeListFromShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId)\n  }\n": types.RemoveListFromShoppingListDocument,
    "\n  mutation SetListLinks($routineId: ID, $eventId: ID, $taskId: ID, $links: [ListLinkInput!]!) {\n    setListLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId, links: $links)\n  }\n": types.SetListLinksDocument,
    "\n  mutation ResetChecklist($id: ID!) {\n    resetChecklist(id: $id) {\n      id\n    }\n  }\n": types.ResetChecklistDocument,
    "\n  mutation AddListToChecklist($id: ID!, $listId: ID!, $multiplier: Float!) {\n    addListToChecklist(id: $id, listId: $listId, multiplier: $multiplier)\n  }\n": types.AddListToChecklistDocument,
    "\n  mutation AddChecklistItem($checklistId: ID!, $input: ListItemInput!) {\n    addChecklistItem(checklistId: $checklistId, input: $input) {\n      id\n    }\n  }\n": types.AddChecklistItemDocument,
    "\n  mutation UpdateChecklistItem($id: ID!, $input: ListItemPatch!) {\n    updateChecklistItem(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateChecklistItemDocument,
    "\n  mutation SetChecklistItemsChecked($ids: [ID!]!, $checked: Boolean!) {\n    setChecklistItemsChecked(ids: $ids, checked: $checked)\n  }\n": types.SetChecklistItemsCheckedDocument,
    "\n  mutation DeleteChecklistItem($id: ID!) {\n    deleteChecklistItem(id: $id)\n  }\n": types.DeleteChecklistItemDocument,
    "\n  fragment MailAccountFields on MailAccount {\n    id\n    archived\n    label\n    email\n    displayName\n    imapHost\n    imapPort\n    imapSecure\n    imapUser\n    smtpHost\n    smtpPort\n    smtpSecure\n    smtpUser\n    saveSent\n    signature\n  }\n": types.MailAccountFieldsFragmentDoc,
    "\n  fragment MailViewFields on MailView {\n    accountId\n    folder\n    uid\n    labelIds\n    done\n    messageId\n    inReplyTo\n    references\n    subject\n    from {\n      name\n      address\n    }\n    to {\n      name\n      address\n    }\n    cc {\n      name\n      address\n    }\n    replyTo {\n      name\n      address\n    }\n    date\n    html\n    text\n    attachments {\n      index\n      filename\n      contentType\n      size\n      inline\n    }\n    linkedProjectIds\n  }\n": types.MailViewFieldsFragmentDoc,
    "\n  fragment LinkedMailFields on LinkedMail {\n    id\n    projectId\n    accountId\n    messageId\n    inReplyTo\n    references\n    subject\n    from {\n      name\n      address\n    }\n    to {\n      name\n      address\n    }\n    cc {\n      name\n      address\n    }\n    date\n    html\n    text\n    sent\n    attachments {\n      id\n      filename\n      size\n      inline\n      url\n    }\n  }\n": types.LinkedMailFieldsFragmentDoc,
    "\n  query MailAccounts {\n    mailAccounts {\n      ...MailAccountFields\n    }\n  }\n": types.MailAccountsDocument,
    "\n  query MailFolders($accountId: ID!) {\n    mailFolders(accountId: $accountId) {\n      path\n      name\n      specialUse\n      unseen\n      depth\n      parent\n      todo\n    }\n  }\n": types.MailFoldersDocument,
    "\n  query MailMessages($accountId: ID!, $folder: String!, $page: Int!, $search: String, $unread: Boolean, $state: String, $sort: String, $ascending: Boolean) {\n    mailMessages(accountId: $accountId, folder: $folder, page: $page, search: $search, unread: $unread, state: $state, sort: $sort, ascending: $ascending) {\n      total\n      pageSize\n      messages {\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n": types.MailMessagesDocument,
    "\n  query MailMessage($accountId: ID!, $folder: String!, $uid: Int!) {\n    mailMessage(accountId: $accountId, folder: $folder, uid: $uid) {\n      ...MailViewFields\n    }\n  }\n": types.MailMessageDocument,
    "\n  query UnreadMailCount {\n    unreadMailCount\n  }\n": types.UnreadMailCountDocument,
    "\n  query TodoMailCount {\n    todoMailCount\n  }\n": types.TodoMailCountDocument,
    "\n  query ProjectMails($projectId: ID!) {\n    projectMails(projectId: $projectId) {\n      ...LinkedMailFields\n    }\n  }\n": types.ProjectMailsDocument,
    "\n  query KeptProjectMails($projectId: ID!) {\n    keptProjectMails(projectId: $projectId)\n  }\n": types.KeptProjectMailsDocument,
    "\n  mutation TestMailAccount($input: MailAccountInput!, $id: ID) {\n    testMailAccount(input: $input, id: $id)\n  }\n": types.TestMailAccountDocument,
    "\n  mutation CreateMailAccount($input: MailAccountInput!) {\n    createMailAccount(input: $input) {\n      id\n    }\n  }\n": types.CreateMailAccountDocument,
    "\n  mutation UpdateMailAccount($id: ID!, $input: MailAccountPatch!) {\n    updateMailAccount(id: $id, input: $input) {\n      ...MailAccountFields\n    }\n  }\n": types.UpdateMailAccountDocument,
    "\n  mutation SetMailSignature($id: ID!, $signature: String!) {\n    setMailSignature(id: $id, signature: $signature) {\n      ...MailAccountFields\n    }\n  }\n": types.SetMailSignatureDocument,
    "\n  mutation DeleteMailAccount($id: ID!) {\n    deleteMailAccount(id: $id)\n  }\n": types.DeleteMailAccountDocument,
    "\n  mutation MoveMailAccount($id: ID!, $index: Int!) {\n    moveMailAccount(id: $id, index: $index)\n  }\n": types.MoveMailAccountDocument,
    "\n  mutation SetMailSeen($accountId: ID!, $folder: String!, $uids: [Int!]!, $seen: Boolean!) {\n    setMailSeen(accountId: $accountId, folder: $folder, uids: $uids, seen: $seen)\n  }\n": types.SetMailSeenDocument,
    "\n  mutation DeleteMails($accountId: ID!, $folder: String!, $uids: [Int!]!) {\n    deleteMails(accountId: $accountId, folder: $folder, uids: $uids) {\n      count\n      uids\n      uidValidity\n      messageIds\n    }\n  }\n": types.DeleteMailsDocument,
    "\n  mutation RestoreMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $uidValidity: String, $messageIds: [String!]!) {\n    restoreMails(accountId: $accountId, folder: $folder, uids: $uids, uidValidity: $uidValidity, messageIds: $messageIds)\n  }\n": types.RestoreMailsDocument,
    "\n  query MailDeletion($accountId: ID!, $folder: String!, $uids: [Int!]!) {\n    mailDeletion(accountId: $accountId, folder: $folder, uids: $uids) {\n      forGood\n      lostComments\n    }\n  }\n": types.MailDeletionDocument,
    "\n  query MailFolderLostComments($accountId: ID!, $path: String!) {\n    mailFolderLostComments(accountId: $accountId, path: $path)\n  }\n": types.MailFolderLostCommentsDocument,
    "\n  mutation LinkMail($accountId: ID!, $folder: String!, $uid: Int!, $projectId: ID!) {\n    linkMail(accountId: $accountId, folder: $folder, uid: $uid, projectId: $projectId) {\n      id\n    }\n  }\n": types.LinkMailDocument,
    "\n  mutation UnlinkMail($id: ID!) {\n    unlinkMail(id: $id)\n  }\n": types.UnlinkMailDocument,
    "\n  query MailDraft($accountId: ID!, $folder: String!, $uid: Int!) {\n    mailDraft(accountId: $accountId, folder: $folder, uid: $uid) {\n      accountId\n      folder\n      uid\n      to {\n        address\n      }\n      cc {\n        address\n      }\n      bcc {\n        address\n      }\n      subject\n      html\n      text\n      inReplyTo\n      references\n      projectId\n      attachments {\n        index\n        filename\n        size\n        inline\n      }\n    }\n  }\n": types.MailDraftDocument,
    "\n  mutation SaveMailDraft($input: SaveMailDraftInput!) {\n    saveMailDraft(input: $input) {\n      accountId\n      folder\n      uid\n      attachments {\n        index\n        filename\n        size\n        inline\n      }\n    }\n  }\n": types.SaveMailDraftDocument,
    "\n  mutation DeleteMailDraft($location: MailLocationInput!) {\n    deleteMailDraft(location: $location)\n  }\n": types.DeleteMailDraftDocument,
    "\n  mutation SendMail($input: SendMailInput!) {\n    sendMail(input: $input)\n  }\n": types.SendMailDocument,
    "\n  query MailLabels {\n    mailLabels {\n      ...MailLabelFields\n    }\n  }\n": types.MailLabelsDocument,
    "\n  fragment MailLabelFields on MailLabel {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n": types.MailLabelFieldsFragmentDoc,
    "\n  query ScheduledMails {\n    scheduledMails {\n      id\n      accountId\n      sendAt\n      subject\n      to\n      status\n      error\n    }\n  }\n": types.ScheduledMailsDocument,
    "\n  mutation MarkMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $labelId: ID, $on: Boolean, $done: Boolean) {\n    markMails(accountId: $accountId, folder: $folder, uids: $uids, labelId: $labelId, on: $on, done: $done)\n  }\n": types.MarkMailsDocument,
    "\n  mutation ReportMailSpam($accountId: ID!, $folder: String!, $uids: [Int!]!, $spam: Boolean!) {\n    reportMailSpam(accountId: $accountId, folder: $folder, uids: $uids, spam: $spam)\n  }\n": types.ReportMailSpamDocument,
    "\n  mutation MoveMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $target: String!) {\n    moveMails(accountId: $accountId, folder: $folder, uids: $uids, target: $target)\n  }\n": types.MoveMailsDocument,
    "\n  mutation CreateMailFolder($accountId: ID!, $parent: String, $name: String!) {\n    createMailFolder(accountId: $accountId, parent: $parent, name: $name)\n  }\n": types.CreateMailFolderDocument,
    "\n  mutation RenameMailFolder($accountId: ID!, $path: String!, $name: String!) {\n    renameMailFolder(accountId: $accountId, path: $path, name: $name)\n  }\n": types.RenameMailFolderDocument,
    "\n  mutation DeleteMailFolder($accountId: ID!, $path: String!) {\n    deleteMailFolder(accountId: $accountId, path: $path)\n  }\n": types.DeleteMailFolderDocument,
    "\n  mutation CreateMailLabel($input: LabelColorInput!) {\n    createMailLabel(input: $input) {\n      id\n    }\n  }\n": types.CreateMailLabelDocument,
    "\n  mutation UpdateMailLabel($id: ID!, $input: LabelColorPatch!) {\n    updateMailLabel(id: $id, input: $input) {\n      ...MailLabelFields\n    }\n  }\n": types.UpdateMailLabelDocument,
    "\n  mutation DeleteMailLabel($id: ID!) {\n    deleteMailLabel(id: $id)\n  }\n": types.DeleteMailLabelDocument,
    "\n  mutation ScheduleMail($input: SendMailInput!, $sendAt: DateTime!) {\n    scheduleMail(input: $input, sendAt: $sendAt) {\n      id\n    }\n  }\n": types.ScheduleMailDocument,
    "\n  mutation SendScheduledMail($id: ID!) {\n    sendScheduledMail(id: $id)\n  }\n": types.SendScheduledMailDocument,
    "\n  mutation CancelScheduledMail($id: ID!) {\n    cancelScheduledMail(id: $id)\n  }\n": types.CancelScheduledMailDocument,
    "\n  fragment MailSearchFields on MailSearch {\n    id\n    label\n    criteria\n    position\n  }\n": types.MailSearchFieldsFragmentDoc,
    "\n  query MailSearches {\n    mailSearches {\n      ...MailSearchFields\n    }\n  }\n": types.MailSearchesDocument,
    "\n  query MailSearchResults($id: ID!, $page: Int!) {\n    mailSearchResults(id: $id, page: $page) {\n      total\n      pageSize\n      messages {\n        accountId\n        folder\n        folderName\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n": types.MailSearchResultsDocument,
    "\n  query MailAdvancedSearch($criteria: JSON!, $page: Int!, $sort: String, $ascending: Boolean) {\n    mailAdvancedSearch(criteria: $criteria, page: $page, sort: $sort, ascending: $ascending) {\n      total\n      pageSize\n      messages {\n        accountId\n        folder\n        folderName\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n": types.MailAdvancedSearchDocument,
    "\n  mutation MoveMailFolder($accountId: ID!, $path: String!, $parent: String) {\n    moveMailFolder(accountId: $accountId, path: $path, parent: $parent)\n  }\n": types.MoveMailFolderDocument,
    "\n  mutation CreateMailSearch($input: MailSearchInput!) {\n    createMailSearch(input: $input) {\n      id\n    }\n  }\n": types.CreateMailSearchDocument,
    "\n  mutation UpdateMailSearch($id: ID!, $input: MailSearchPatch!) {\n    updateMailSearch(id: $id, input: $input) {\n      ...MailSearchFields\n    }\n  }\n": types.UpdateMailSearchDocument,
    "\n  mutation DeleteMailSearch($id: ID!) {\n    deleteMailSearch(id: $id)\n  }\n": types.DeleteMailSearchDocument,
    "\n  query WatchedMailAccounts {\n    mailAccounts {\n      id\n      archived\n    }\n  }\n": types.WatchedMailAccountsDocument,
    "\n  query WatchedUnreadMails($accountId: ID!) {\n    mailMessages(accountId: $accountId, folder: \"INBOX\", page: 0, unread: true) {\n      messages {\n        uid\n        subject\n        from {\n          name\n          address\n        }\n      }\n    }\n  }\n": types.WatchedUnreadMailsDocument,
    "\n  fragment MyDaySettingsFields on MyDaySettings {\n    tasks\n    routines\n    schedules\n    deliveries\n    hiddenCalendarIds\n    hiddenScheduleIds\n    filters\n    blockFields\n  }\n": types.MyDaySettingsFieldsFragmentDoc,
    "\n  query MyDaySettings {\n    myDaySettings {\n      ...MyDaySettingsFields\n    }\n  }\n": types.MyDaySettingsDocument,
    "\n  mutation UpdateMyDaySettings($input: MyDaySettingsPatch!) {\n    updateMyDaySettings(input: $input) {\n      ...MyDaySettingsFields\n    }\n  }\n": types.UpdateMyDaySettingsDocument,
    "\n  fragment ContributorFields on Contributor {\n    id\n    archived\n    name\n    handle\n    avatarUrl\n    isMe\n    projectIds\n    link\n    relationId\n    contactId\n    linkName\n    birthDate\n    birthdayReminders {\n      ...ReminderFields\n    }\n    emails\n    phones\n    keptDetails\n  }\n": types.ContributorFieldsFragmentDoc,
    "\n  mutation CreateContributor($input: ContributorInput!, $confirmLoss: Boolean) {\n    createContributor(input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n": types.CreateContributorDocument,
    "\n  mutation UpdateContributor($id: ID!, $input: ContributorUpdateInput!, $confirmLoss: Boolean) {\n    updateContributor(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n": types.UpdateContributorDocument,
    "\n  mutation SetProjectContributors($projectId: ID!, $contributorIds: [ID!]!) {\n    setProjectContributors(projectId: $projectId, contributorIds: $contributorIds)\n  }\n": types.SetProjectContributorsDocument,
    "\n  mutation DeleteContributor($id: ID!, $confirmLoss: Boolean) {\n    deleteContributor(id: $id, confirmLoss: $confirmLoss)\n  }\n": types.DeleteContributorDocument,
    "\n  fragment ClientFields on Client {\n    id\n    name\n    iconUrl\n    color\n    position\n    favorite\n    archived\n  }\n": types.ClientFieldsFragmentDoc,
    "\n  fragment ProjectStatusFields on ProjectStatus {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n": types.ProjectStatusFieldsFragmentDoc,
    "\n  fragment ProjectFields on Project {\n    id\n    label\n    clientId\n    parentId\n    iconUrl\n    description\n    statusId\n    startDate\n    endDate\n    color\n    position\n    favorite\n    archived\n    categories {\n      ...CategoryFields\n    }\n  }\n": types.ProjectFieldsFragmentDoc,
    "\n  query ProjectTree {\n    clients {\n      ...ClientFields\n    }\n    projects {\n      ...ProjectFields\n    }\n    projectCategories: categories {\n      ...CategoryFields\n    }\n    projectStatuses {\n      ...ProjectStatusFields\n    }\n  }\n": types.ProjectTreeDocument,
    "\n  mutation CreateClient($input: ClientInput!) {\n    createClient(input: $input) {\n      ...ClientFields\n    }\n  }\n": types.CreateClientDocument,
    "\n  mutation UpdateClient($id: ID!, $input: ClientUpdateInput!) {\n    updateClient(id: $id, input: $input) {\n      ...ClientFields\n    }\n  }\n": types.UpdateClientDocument,
    "\n  mutation SetClientFavorite($id: ID!, $favorite: Boolean!) {\n    setClientFavorite(id: $id, favorite: $favorite) {\n      ...ClientFields\n    }\n  }\n": types.SetClientFavoriteDocument,
    "\n  mutation SetClientArchived($id: ID!, $archived: Boolean!) {\n    setClientArchived(id: $id, archived: $archived) {\n      ...ClientFields\n    }\n  }\n": types.SetClientArchivedDocument,
    "\n  mutation DeleteClient($id: ID!, $deleteProjects: Boolean!) {\n    deleteClient(id: $id, deleteProjects: $deleteProjects)\n  }\n": types.DeleteClientDocument,
    "\n  mutation MoveClient($id: ID!, $index: Int!) {\n    moveClient(id: $id, index: $index)\n  }\n": types.MoveClientDocument,
    "\n  mutation CreateProject($input: ProjectInput!) {\n    createProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n": types.CreateProjectDocument,
    "\n  mutation UpdateProject($id: ID!, $input: ProjectUpdateInput!) {\n    updateProject(id: $id, input: $input) {\n      ...ProjectFields\n    }\n  }\n": types.UpdateProjectDocument,
    "\n  mutation SetProjectFavorite($id: ID!, $favorite: Boolean!) {\n    setProjectFavorite(id: $id, favorite: $favorite) {\n      ...ProjectFields\n    }\n  }\n": types.SetProjectFavoriteDocument,
    "\n  mutation SetProjectArchived($id: ID!, $archived: Boolean!) {\n    setProjectArchived(id: $id, archived: $archived) {\n      ...ProjectFields\n    }\n  }\n": types.SetProjectArchivedDocument,
    "\n  mutation DeleteProject($id: ID!) {\n    deleteProject(id: $id)\n  }\n": types.DeleteProjectDocument,
    "\n  fragment ProjectLossesFields on ProjectLosses {\n    milestones\n    sprints\n    githubLinks\n    views\n    dashboards\n    resources\n    mails\n    mailSearches\n    times\n    comments\n    tasks\n    keptTimes\n    routines\n    events\n    alarms\n    lists\n    shoppingLists\n    shoppingOrders\n    documents\n    treasuryEntries\n    scheduledMails\n  }\n": types.ProjectLossesFieldsFragmentDoc,
    "\n  query ProjectDeletionLosses($id: ID!) {\n    projectDeletionLosses(id: $id) {\n      ...ProjectLossesFields\n    }\n  }\n": types.ProjectDeletionLossesDocument,
    "\n  query ClientProjectsLosses($id: ID!) {\n    clientProjectsLosses(id: $id) {\n      ...ProjectLossesFields\n    }\n  }\n": types.ClientProjectsLossesDocument,
    "\n  query ClientDocumentCount($id: ID!) {\n    client(id: $id) {\n      id\n      documentCount\n    }\n  }\n": types.ClientDocumentCountDocument,
    "\n  mutation MoveProject($id: ID!, $parentId: ID, $clientId: ID, $index: Int!) {\n    moveProject(id: $id, parentId: $parentId, clientId: $clientId, index: $index) {\n      id\n    }\n  }\n": types.MoveProjectDocument,
    "\n  mutation CreateProjectStatus($input: LabelColorInput!) {\n    createProjectStatus(input: $input) {\n      ...ProjectStatusFields\n    }\n  }\n": types.CreateProjectStatusDocument,
    "\n  mutation UpdateProjectStatus($id: ID!, $input: LabelColorPatch!) {\n    updateProjectStatus(id: $id, input: $input) {\n      ...ProjectStatusFields\n    }\n  }\n": types.UpdateProjectStatusDocument,
    "\n  mutation DeleteProjectStatus($id: ID!) {\n    deleteProjectStatus(id: $id)\n  }\n": types.DeleteProjectStatusDocument,
    "\n  fragment RoutineFields on Routine {\n    id\n    label\n    description\n    categoryIds\n    priorityId\n    typeId\n    parentId\n    startDate\n    recurrence\n    fromTime\n    dueTime\n    slotCondition\n    moments\n    reminders {\n      ...ReminderFields\n    }\n    deadTimes {\n      ...DeadTimeFields\n    }\n    savedCountdownIds\n    reminderOccurrences {\n      date\n      dueDate\n      day\n      firstDay\n      slots {\n        slot\n        fromTime\n        dueTime\n        endDays\n      }\n      openingSlots {\n        slot\n        fromTime\n        dueTime\n        endDays\n      }\n    }\n    cases\n    exceptions\n    done\n    hasSubRoutines\n    slots {\n      ...OccurrenceSlotFields\n    }\n    windowFrom\n    windowTo\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    travelBefore\n    travelAfter\n    projectId\n    position\n    archived\n    draft\n    draftByCascade\n    assigneeIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    libraryDocumentIds\n    projectResourceIds\n    requiredIds\n    relatedIds\n    currentDate\n    currentDueDate\n    currentLateFrom\n    currentRuleDueDate\n    firstDate\n    nextDate\n    nextDueDate\n    nextRuleDueDate\n    doneDates\n    lastDoneAt\n    trackedSeconds\n    opensOn\n    inheritedFields\n    inheritance {\n      ...FieldOriginFields\n    }\n    effective {\n      projectId\n      assigneeIds\n      beneficiaryIds\n      beneficiaryRelationIds\n      categoryIds\n      priorityId\n      slotCondition\n      opensOn\n      location\n      locationLat\n      locationLon\n      startDate\n      recurrence\n      cases\n      moments\n      exceptions\n    }\n  }\n": types.RoutineFieldsFragmentDoc,
    "\n  query RoutinesData {\n    routineCategories: categories {\n      ...CategoryFields\n    }\n    routines {\n      ...RoutineFields\n    }\n  }\n": types.RoutinesDataDocument,
    "\n  mutation CopySubRoutines($fromId: ID!, $toId: ID!) {\n    copySubRoutines(fromId: $fromId, toId: $toId) {\n      id\n    }\n  }\n": types.CopySubRoutinesDocument,
    "\n  mutation ConvertTaskToRoutine($id: ID!, $confirm: Boolean) {\n    convertTaskToRoutine(id: $id, confirm: $confirm) {\n      ...RoutineFields\n    }\n  }\n": types.ConvertTaskToRoutineDocument,
    "\n  mutation ConvertRoutineToTask($id: ID!, $confirm: Boolean) {\n    convertRoutineToTask(id: $id, confirm: $confirm) {\n      id\n    }\n  }\n": types.ConvertRoutineToTaskDocument,
    "\n  mutation CreateRoutine($input: RoutineInput!, $copyOf: ID, $draft: Boolean) {\n    createRoutine(input: $input, copyOf: $copyOf, draft: $draft) {\n      id\n    }\n  }\n": types.CreateRoutineDocument,
    "\n  mutation UpdateRoutine($id: ID!, $input: RoutineInput!, $restoring: Boolean, $confirmLoss: Boolean, $restoredExceptions: [String!], $draftByCascade: Boolean) {\n    updateRoutine(id: $id, input: $input, restoring: $restoring, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions, draftByCascade: $draftByCascade) {\n      removedLinks\n    }\n  }\n": types.UpdateRoutineDocument,
    "\n  mutation PatchRoutine($id: ID!, $input: RoutinePatch!, $confirmLoss: Boolean, $restoredExceptions: [String!]) {\n    patchRoutine(id: $id, input: $input, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions) {\n      removedLinks\n      routines {\n        ...RoutineFields\n      }\n    }\n  }\n": types.PatchRoutineDocument,
    "\n  mutation MoveRoutine($id: ID!, $beforeId: ID, $parentId: ID, $categoryIds: [ID!], $confirmLoss: Boolean) {\n    moveRoutine(id: $id, beforeId: $beforeId, parentId: $parentId, categoryIds: $categoryIds, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": types.MoveRoutineDocument,
    "\n  mutation BulkUpdateRoutines($ids: [ID!]!, $changes: RoutineBulkChanges!, $confirmLoss: Boolean) {\n    bulkUpdateRoutines(ids: $ids, changes: $changes, confirmLoss: $confirmLoss) {\n      removedLinks\n    }\n  }\n": types.BulkUpdateRoutinesDocument,
    "\n  mutation BulkSetRoutinesArchived($ids: [ID!]!, $archived: Boolean!) {\n    bulkSetRoutinesArchived(ids: $ids, archived: $archived)\n  }\n": types.BulkSetRoutinesArchivedDocument,
    "\n  mutation BulkSetRoutinesDone($ids: [ID!]!, $done: Boolean!, $doneOn: Date, $dates: [Date!], $ticks: [RoutineSlotTick!]) {\n    bulkSetRoutinesDone(ids: $ids, done: $done, doneOn: $doneOn, dates: $dates, ticks: $ticks)\n  }\n": types.BulkSetRoutinesDoneDocument,
    "\n  mutation BulkDeleteRoutines($ids: [ID!]!, $deleteSubRoutines: Boolean!) {\n    bulkDeleteRoutines(ids: $ids, deleteSubRoutines: $deleteSubRoutines)\n  }\n": types.BulkDeleteRoutinesDocument,
    "\n  mutation SetRoutineDone($id: ID!, $done: Boolean!, $date: Date, $slot: Int, $doneAt: DateTime) {\n    setRoutineDone(id: $id, done: $done, date: $date, slot: $slot, doneAt: $doneAt)\n  }\n": types.SetRoutineDoneDocument,
    "\n  mutation MoveRoutineOccurrence($id: ID!, $date: Date!, $to: Date!, $times: JSON, $sameDay: RoutineSameDayChoice) {\n    moveRoutineOccurrence(id: $id, date: $date, to: $to, times: $times, sameDay: $sameDay)\n  }\n": types.MoveRoutineOccurrenceDocument,
    "\n  mutation ChangeRoutineOccurrence(\n    $id: ID!\n    $date: Date!\n    $scope: CalendarEventScope!\n    $to: Date!\n    $slot: Int!\n    $fromTime: String\n    $dueTime: String\n    $at: String\n    $confirmLoss: Boolean\n    $sameDay: RoutineSameDayChoice\n    $movedRule: JSON\n  ) {\n    changeRoutineOccurrence(\n      id: $id\n      date: $date\n      scope: $scope\n      to: $to\n      slot: $slot\n      fromTime: $fromTime\n      dueTime: $dueTime\n      at: $at\n      confirmLoss: $confirmLoss\n      sameDay: $sameDay\n      movedRule: $movedRule\n    ) {\n      date\n      slot\n    }\n  }\n": types.ChangeRoutineOccurrenceDocument,
    "\n  mutation DeleteRoutineOccurrence($id: ID!, $date: Date!, $scope: CalendarEventScope!) {\n    deleteRoutineOccurrence(id: $id, date: $date, scope: $scope) {\n      comments {\n        body\n        createdAt\n        updatedAt\n      }\n    }\n  }\n": types.DeleteRoutineOccurrenceDocument,
    "\n  mutation RemoveRoutineException($id: ID!, $from: Date!, $comments: [CommentSnapshotInput!], $undo: Boolean, $to: Date) {\n    removeRoutineException(id: $id, from: $from, comments: $comments, undo: $undo, to: $to) {\n      id\n    }\n  }\n": types.RemoveRoutineExceptionDocument,
    "\n  query RoutineOccurrenceDays($routineId: ID!, $from: Date!, $to: Date!) {\n    routineOccurrenceDays(routineId: $routineId, from: $from, to: $to)\n  }\n": types.RoutineOccurrenceDaysDocument,
    "\n  query RoutineOccurrences($from: Date!, $to: Date!, $doneInPeriod: Boolean, $dayList: Boolean) {\n    routineOccurrences(from: $from, to: $to, doneInPeriod: $doneInPeriod, dayList: $dayList) {\n      routineId\n      date\n      dueDate\n      ruleDueDate\n      startDate\n      lastDate\n      lateFrom\n      shownDate\n      movedFrom\n      cancelled\n      reason\n      archived\n      slots {\n        ...OccurrenceSlotFields\n      }\n      days {\n        date\n        slots {\n          ...OccurrenceSlotFields\n        }\n      }\n    }\n  }\n\n  fragment OccurrenceSlotFields on RoutineSlot {\n    index\n    fromTime\n    dueTime\n    optional\n    done\n    doneAt\n    windows\n    possible\n    endDays\n    endTime\n    duration\n    at\n    windowsOn\n  }\n": types.RoutineOccurrencesDocument,
    "\n  fragment ShoppingProductFields on ShoppingProduct {\n    id\n    archived\n    label\n    categoryId\n    storeId\n    url\n    note\n    unitId\n    unit\n    unitPrice\n    perishable\n    storageId\n    renewal\n    missing\n    stockThreshold\n    lastPurchasedAt\n    lastPrice\n    memberIds\n    relationIds\n    stockTracked\n    consumable\n    autoStock\n    stockLocationId\n    updatedAt\n  }\n": types.ShoppingProductFieldsFragmentDoc,
    "\n  fragment ShoppingItemFields on ShoppingItem {\n    id\n    shoppingListId\n    orderId\n    productId\n    label\n    categoryId\n    storeId\n    url\n    note\n    quantity\n    unitId\n    unit\n    unitPrice\n    perishable\n    storageId\n    expiresAt\n    purchasedAt\n    optional\n    deliveryId\n    missingFromDelivery\n    replacementId\n    returnedAt\n    returnedQuantity\n    refundEntryId\n    refundEntry {\n      id\n      date\n      label\n      amount\n    }\n    listSources {\n      id\n      listId\n      label\n      quantity\n      needed\n    }\n    covered\n    typedQuantity\n    computedQuantity\n    position\n    memberIds\n    relationIds\n  }\n": types.ShoppingItemFieldsFragmentDoc,
    "\n  query ShoppingData {\n    shoppingCategories: categories {\n      ...CategoryFields\n    }\n    shoppingStorages {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    shoppingUnits {\n      id\n      archived\n      label\n      iconUrl\n      position\n    }\n    shoppingStores {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    shoppingProducts {\n      ...ShoppingProductFields\n    }\n  }\n": types.ShoppingDataDocument,
    "\n  query ShoppingLists($taskId: ID) {\n    shoppingLists(taskId: $taskId) {\n      id\n      archived\n      draft\n      label\n      taskIds\n      projectId\n      projectIds\n      routineOccurrences {\n        routineId\n        date\n      }\n      closed\n      closedAt\n      createdAt\n      entryId\n      entry {\n        ...ShoppingPaidEntryFields\n      }\n      entryShared\n      payment\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n": types.ShoppingListsDocument,
    "\n  mutation CreateShoppingUnit($input: LabelInput!) {\n    createShoppingUnit(input: $input) {\n      id\n    }\n  }\n": types.CreateShoppingUnitDocument,
    "\n  mutation UpdateShoppingUnit($id: ID!, $input: LabelPatch!) {\n    updateShoppingUnit(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateShoppingUnitDocument,
    "\n  mutation DeleteShoppingUnit($id: ID!) {\n    deleteShoppingUnit(id: $id)\n  }\n": types.DeleteShoppingUnitDocument,
    "\n  mutation CreateShoppingStorage($input: LabelColorInput!) {\n    createShoppingStorage(input: $input) {\n      id\n    }\n  }\n": types.CreateShoppingStorageDocument,
    "\n  mutation UpdateShoppingStorage($id: ID!, $input: LabelColorPatch!) {\n    updateShoppingStorage(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateShoppingStorageDocument,
    "\n  mutation DeleteShoppingStorage($id: ID!) {\n    deleteShoppingStorage(id: $id)\n  }\n": types.DeleteShoppingStorageDocument,
    "\n  mutation DuplicateShoppingItem($id: ID!) {\n    duplicateShoppingItem(id: $id) {\n      id\n    }\n  }\n": types.DuplicateShoppingItemDocument,
    "\n  mutation CreateShoppingStore($input: LabelColorInput!) {\n    createShoppingStore(input: $input) {\n      id\n    }\n  }\n": types.CreateShoppingStoreDocument,
    "\n  mutation UpdateShoppingStore($id: ID!, $input: LabelColorPatch!) {\n    updateShoppingStore(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateShoppingStoreDocument,
    "\n  mutation DeleteShoppingStore($id: ID!) {\n    deleteShoppingStore(id: $id)\n  }\n": types.DeleteShoppingStoreDocument,
    "\n  mutation CreateShoppingProduct($input: ShoppingProductInput!, $stock: ProductStockPatch) {\n    createShoppingProduct(input: $input, stock: $stock) {\n      id\n    }\n  }\n": types.CreateShoppingProductDocument,
    "\n  mutation UpdateShoppingProduct($id: ID!, $input: ShoppingProductPatch!) {\n    updateShoppingProduct(id: $id, input: $input) {\n      ...ShoppingProductFields\n    }\n  }\n": types.UpdateShoppingProductDocument,
    "\n  mutation SetShoppingProductsMissing($ids: [ID!]!, $missing: Boolean!) {\n    setShoppingProductsMissing(ids: $ids, missing: $missing)\n  }\n": types.SetShoppingProductsMissingDocument,
    "\n  mutation DeleteShoppingProduct($id: ID!) {\n    deleteShoppingProduct(id: $id)\n  }\n": types.DeleteShoppingProductDocument,
    "\n  mutation CreateShoppingList($label: String!, $taskIds: [ID!]!, $missing: Boolean!, $listIds: [ID!], $projectId: ID, $draft: Boolean) {\n    createShoppingList(label: $label, taskIds: $taskIds, missing: $missing, listIds: $listIds, projectId: $projectId, draft: $draft) {\n      shoppingList {\n        id\n      }\n      lists {\n        added\n        covered\n      }\n    }\n  }\n": types.CreateShoppingListDocument,
    "\n  mutation UpdateShoppingList($id: ID!, $label: String, $taskIds: [ID!], $projectId: ID, $routineOccurrences: [ShoppingListRoutineOccurrenceInput!]) {\n    updateShoppingList(id: $id, label: $label, taskIds: $taskIds, projectId: $projectId, routineOccurrences: $routineOccurrences) {\n      id\n      label\n      taskIds\n      projectId\n      projectIds\n      routineOccurrences {\n        routineId\n        date\n      }\n      closed\n    }\n  }\n": types.UpdateShoppingListDocument,
    "\n  mutation SetShoppingListClosed($id: ID!, $closed: Boolean!) {\n    setShoppingListClosed(id: $id, closed: $closed)\n  }\n": types.SetShoppingListClosedDocument,
    "\n  mutation DuplicateShoppingList($id: ID!) {\n    duplicateShoppingList(id: $id) {\n      id\n    }\n  }\n": types.DuplicateShoppingListDocument,
    "\n  mutation AttachShoppingListEntry($id: ID!, $entryId: ID) {\n    attachShoppingListEntry(id: $id, entryId: $entryId) {\n      id\n    }\n  }\n": types.AttachShoppingListEntryDocument,
    "\n  mutation DeleteShoppingList($id: ID!) {\n    deleteShoppingList(id: $id)\n  }\n": types.DeleteShoppingListDocument,
    "\n  mutation AddShoppingItem($shoppingListId: ID, $orderId: ID, $input: ShoppingItemInput!) {\n    addShoppingItem(shoppingListId: $shoppingListId, orderId: $orderId, input: $input) {\n      id\n    }\n  }\n": types.AddShoppingItemDocument,
    "\n  mutation AddShoppingProducts($shoppingListId: ID, $orderId: ID, $productIds: [ID!]!) {\n    addShoppingProducts(shoppingListId: $shoppingListId, orderId: $orderId, productIds: $productIds) {\n      id\n    }\n  }\n": types.AddShoppingProductsDocument,
    "\n  mutation UpdateShoppingItem($id: ID!, $input: ShoppingItemPatch!) {\n    updateShoppingItem(id: $id, input: $input) {\n      ...ShoppingItemFields\n    }\n  }\n": types.UpdateShoppingItemDocument,
    "\n  mutation SetShoppingItemPurchased($id: ID!, $purchased: Boolean!) {\n    setShoppingItemPurchased(id: $id, purchased: $purchased)\n  }\n": types.SetShoppingItemPurchasedDocument,
    "\n  mutation SaveShoppingItemAsProduct($id: ID!) {\n    saveShoppingItemAsProduct(id: $id) {\n      id\n    }\n  }\n": types.SaveShoppingItemAsProductDocument,
    "\n  mutation DeleteShoppingItem($id: ID!) {\n    deleteShoppingItem(id: $id)\n  }\n": types.DeleteShoppingItemDocument,
    "\n  query ShoppingUnitUsage {\n    shoppingUnitUsage {\n      id\n      count\n    }\n  }\n": types.ShoppingUnitUsageDocument,
    "\n  query ShoppingCategoryUsage {\n    shoppingCategoryUsage {\n      id\n      count\n    }\n  }\n": types.ShoppingCategoryUsageDocument,
    "\n  fragment ShoppingDeliveryFields on ShoppingDelivery {\n    id\n    orderId\n    label\n    trackingUrl\n    pickup\n    windowFrom\n    windowTo\n    address\n    lat\n    lon\n    receivedAt\n    position\n  }\n": types.ShoppingDeliveryFieldsFragmentDoc,
    "\n  fragment ShoppingPaidEntryFields on TreasuryEntry {\n    id\n    date\n    label\n    amount\n  }\n": types.ShoppingPaidEntryFieldsFragmentDoc,
    "\n  fragment ShoppingOrderFields on ShoppingOrder {\n    id\n    label\n    shoppingListId\n    storeId\n    date\n    number\n    url\n    projectId\n    entryId\n    entry {\n      ...ShoppingPaidEntryFields\n    }\n    entryShared\n    archived\n    createdAt\n  }\n": types.ShoppingOrderFieldsFragmentDoc,
    "\n  query ShoppingOrders {\n    shoppingOrders {\n      ...ShoppingOrderFields\n      deliveries {\n        ...ShoppingDeliveryFields\n      }\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n": types.ShoppingOrdersDocument,
    "\n  query ExpectedDeliveries($from: Date!, $to: Date!, $includeArchived: Boolean, $receivedInPeriod: Boolean) {\n    expectedDeliveries(from: $from, to: $to, includeArchived: $includeArchived, receivedInPeriod: $receivedInPeriod) {\n      ...ShoppingDeliveryFields\n      archived\n      order {\n        id\n        label\n        url\n      }\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n": types.ExpectedDeliveriesDocument,
    "\n  mutation CreateShoppingOrder($shoppingListId: ID, $input: ShoppingOrderInput!) {\n    createShoppingOrder(shoppingListId: $shoppingListId, input: $input) {\n      id\n    }\n  }\n": types.CreateShoppingOrderDocument,
    "\n  mutation UpdateShoppingOrder($id: ID!, $input: ShoppingOrderPatch!) {\n    updateShoppingOrder(id: $id, input: $input) {\n      ...ShoppingOrderFields\n    }\n  }\n": types.UpdateShoppingOrderDocument,
    "\n  mutation DeleteShoppingOrder($id: ID!) {\n    deleteShoppingOrder(id: $id)\n  }\n": types.DeleteShoppingOrderDocument,
    "\n  mutation SetShoppingOrderList($id: ID!, $shoppingListId: ID, $positions: [ShoppingItemPositionInput!]) {\n    setShoppingOrderList(id: $id, shoppingListId: $shoppingListId, positions: $positions) {\n      orderId\n      positions {\n        id\n        position\n      }\n    }\n  }\n": types.SetShoppingOrderListDocument,
    "\n  mutation AttachShoppingOrderEntry($id: ID!, $entryId: ID) {\n    attachShoppingOrderEntry(id: $id, entryId: $entryId) {\n      id\n    }\n  }\n": types.AttachShoppingOrderEntryDocument,
    "\n  mutation CreateShoppingDelivery($orderId: ID!, $input: ShoppingDeliveryInput!) {\n    createShoppingDelivery(orderId: $orderId, input: $input) {\n      id\n    }\n  }\n": types.CreateShoppingDeliveryDocument,
    "\n  mutation UpdateShoppingDelivery($id: ID!, $input: ShoppingDeliveryPatch!) {\n    updateShoppingDelivery(id: $id, input: $input) {\n      ...ShoppingDeliveryFields\n    }\n  }\n": types.UpdateShoppingDeliveryDocument,
    "\n  mutation DeleteShoppingDelivery($id: ID!) {\n    deleteShoppingDelivery(id: $id)\n  }\n": types.DeleteShoppingDeliveryDocument,
    "\n  mutation SetShoppingDeliveryReceived($id: ID!, $received: Boolean!) {\n    setShoppingDeliveryReceived(id: $id, received: $received)\n  }\n": types.SetShoppingDeliveryReceivedDocument,
    "\n  mutation SetShoppingItemMissing($id: ID!, $missing: Boolean!) {\n    setShoppingItemMissing(id: $id, missing: $missing)\n  }\n": types.SetShoppingItemMissingDocument,
    "\n  mutation UpdateShoppingPurchase($id: ID!, $input: ShoppingPurchasePatch!) {\n    updateShoppingPurchase(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateShoppingPurchaseDocument,
    "\n  mutation SetShoppingItemReturn($id: ID!, $input: ShoppingReturnPatch!) {\n    setShoppingItemReturn(id: $id, input: $input)\n  }\n": types.SetShoppingItemReturnDocument,
    "\n  mutation CancelShoppingItemReturn($id: ID!) {\n    cancelShoppingItemReturn(id: $id)\n  }\n": types.CancelShoppingItemReturnDocument,
    "\n  query StockLocations {\n    stockLocations {\n      id\n      archived\n      label\n      color\n      iconUrl\n      parentId\n      position\n    }\n  }\n": types.StockLocationsDocument,
    "\n  query StockLines {\n    stockLines {\n      id\n      productId\n      locationId\n      quantity\n      lots {\n        id\n        quantity\n        expiresAt\n        createdAt\n      }\n    }\n  }\n": types.StockLinesDocument,
    "\n  query ExpiringLots($days: Int!) {\n    expiringLots(days: $days) {\n      id\n      locationId\n      quantity\n      expiresAt\n      product {\n        id\n        label\n        unit\n      }\n    }\n  }\n": types.ExpiringLotsDocument,
    "\n  query StockMovements($productId: ID) {\n    stockMovements(productId: $productId) {\n      id\n      productId\n      productLabel\n      unit\n      locationId\n      lotId\n      kind\n      quantity\n      date\n      note\n      source\n      shoppingListId\n      listId\n    }\n  }\n": types.StockMovementsDocument,
    "\n  query ProductStock {\n    productStock {\n      productId\n      quantity\n      history\n    }\n  }\n": types.ProductStockDocument,
    "\n  mutation CreateStockLocation($input: StockLocationInput!) {\n    createStockLocation(input: $input) {\n      id\n    }\n  }\n": types.CreateStockLocationDocument,
    "\n  mutation UpdateStockLocation($id: ID!, $input: TreeItemPatch!) {\n    updateStockLocation(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateStockLocationDocument,
    "\n  mutation MoveStockLocation($id: ID!, $parentId: ID, $index: Int) {\n    moveStockLocation(id: $id, parentId: $parentId, index: $index)\n  }\n": types.MoveStockLocationDocument,
    "\n  mutation DeleteStockLocation($id: ID!) {\n    deleteStockLocation(id: $id)\n  }\n": types.DeleteStockLocationDocument,
    "\n  mutation AddToStock($input: StockAddInput!) {\n    addToStock(input: $input) {\n      id\n    }\n  }\n": types.AddToStockDocument,
    "\n  mutation UpdateStockLot($id: ID!, $input: StockLotPatch!) {\n    updateStockLot(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateStockLotDocument,
    "\n  mutation SetStockLotQuantity($id: ID!, $quantity: Float!) {\n    setStockLotQuantity(id: $id, quantity: $quantity)\n  }\n": types.SetStockLotQuantityDocument,
    "\n  mutation DeleteStockLot($id: ID!) {\n    deleteStockLot(id: $id)\n  }\n": types.DeleteStockLotDocument,
    "\n  mutation MoveStock($input: StockMoveInput!) {\n    moveStock(input: $input) {\n      id\n    }\n  }\n": types.MoveStockDocument,
    "\n  mutation SetProductStock($id: ID!, $input: ProductStockPatch!) {\n    setProductStock(id: $id, input: $input)\n  }\n": types.SetProductStockDocument,
    "\n  mutation AddStockPurchase($input: StockPurchaseInput!) {\n    addStockPurchase(input: $input) {\n      id\n    }\n  }\n": types.AddStockPurchaseDocument,
    "\n  fragment TaskAutomationFields on TaskAutomation {\n    id\n    label\n    color\n    iconUrl\n    position\n    archived\n    enabled\n    trigger\n    condition\n    actions\n  }\n": types.TaskAutomationFieldsFragmentDoc,
    "\n  query TaskAutomations {\n    taskAutomations {\n      ...TaskAutomationFields\n    }\n  }\n": types.TaskAutomationsDocument,
    "\n  mutation CreateTaskAutomation($input: TaskAutomationInput!) {\n    createTaskAutomation(input: $input) {\n      id\n    }\n  }\n": types.CreateTaskAutomationDocument,
    "\n  mutation UpdateTaskAutomation($id: ID!, $input: TaskAutomationPatch!) {\n    updateTaskAutomation(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateTaskAutomationDocument,
    "\n  mutation DeleteTaskAutomation($id: ID!) {\n    deleteTaskAutomation(id: $id)\n  }\n": types.DeleteTaskAutomationDocument,
    "\n  fragment SprintFields on Sprint {\n    id\n    archived\n    projectId\n    label\n    goal\n    startDate\n    endDate\n  }\n": types.SprintFieldsFragmentDoc,
    "\n  fragment MilestoneFields on Milestone {\n    id\n    archived\n    projectId\n    label\n    description\n    dueDate\n    position\n  }\n": types.MilestoneFieldsFragmentDoc,
    "\n  fragment TaskLabelFields on TaskStatus {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n": types.TaskLabelFieldsFragmentDoc,
    "\n  fragment FieldOriginFields on FieldOrigin {\n    field\n    state\n    source\n    sourceId\n  }\n": types.FieldOriginFieldsFragmentDoc,
    "\n  fragment TaskFields on Task {\n    id\n    number\n    label\n    description\n    projectId\n    statusId\n    priorityId\n    typeId\n    effort\n    duration\n    startDate\n    endDate\n    parentId\n    milestoneId\n    sprintIds\n    deadline\n    minDate\n    effectiveDeadline\n    effectiveMinDate\n    dueDay\n    deadlineSource\n    minDateSource\n    inheritedFields\n    inheritance {\n      ...FieldOriginFields\n    }\n    effective {\n      projectId\n      priorityId\n      milestoneId\n      assigneeIds\n      beneficiaryIds\n      beneficiaryRelationIds\n      slotCondition\n      hours\n      location\n      locationLat\n      locationLon\n      minDate\n      deadline\n    }\n    cancelled\n    position\n    archived\n    draft\n    draftByCascade\n    createdAt\n    updatedAt\n    assigneeIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    libraryDocumentIds\n    projectResourceIds\n    categoryIds\n    blockingIds\n    blockedByIds\n    relatedIds\n    commentCount\n    trackedSeconds\n    closed\n    closedAt\n    closeReason\n    githubLinked\n    githubUrl\n    githubNumber\n    importRef\n    githubState\n    githubSendable\n    slotCondition\n    hours\n    # Its own « Horaires » as stored (taskRow puts those it goes by in hours): inheriting them, its own exceptions add to those of its parent.\n    ownHours: hours\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    reminders {\n      ...ReminderFields\n    }\n    deadTimes {\n      ...DeadTimeFields\n    }\n    savedCountdownIds\n  }\n": types.TaskFieldsFragmentDoc,
    "\n  query TasksData {\n    tasks {\n      ...TaskFields\n    }\n    contributors {\n      ...ContributorFields\n    }\n    taskStatuses {\n      ...TaskLabelFields\n      category\n    }\n    taskPriorities {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    taskTypes {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    taskCategories: categories {\n      ...CategoryFields\n    }\n    milestones {\n      ...MilestoneFields\n    }\n    sprints {\n      ...SprintFields\n    }\n  }\n": types.TasksDataDocument,
    "\n  mutation CreateTask($input: TaskInput!, $draft: Boolean) {\n    createTask(input: $input, draft: $draft) {\n      ...TaskFields\n    }\n  }\n": types.CreateTaskDocument,
    "\n  mutation UpdateTask($id: ID!, $input: TaskUpdateInput!, $restoring: Boolean) {\n    updateTask(id: $id, input: $input, restoring: $restoring) {\n      ...TaskFields\n    }\n  }\n": types.UpdateTaskDocument,
    "\n  mutation DuplicateTask($id: ID!, $includeSubtasks: Boolean!) {\n    duplicateTask(id: $id, includeSubtasks: $includeSubtasks) {\n      id\n      number\n    }\n  }\n": types.DuplicateTaskDocument,
    "\n  mutation MoveTask($id: ID!, $beforeId: ID, $parentId: ID) {\n    moveTask(id: $id, beforeId: $beforeId, parentId: $parentId) {\n      id\n    }\n  }\n": types.MoveTaskDocument,
    "\n  mutation AddTaskBlock($blockerId: ID!, $blockedId: ID!) {\n    addTaskBlock(blockerId: $blockerId, blockedId: $blockedId)\n  }\n": types.AddTaskBlockDocument,
    "\n  mutation RemoveTaskBlock($blockerId: ID!, $blockedId: ID!) {\n    removeTaskBlock(blockerId: $blockerId, blockedId: $blockedId)\n  }\n": types.RemoveTaskBlockDocument,
    "\n  mutation AddTaskRelation($taskId: ID!, $otherId: ID!) {\n    addTaskRelation(taskId: $taskId, otherId: $otherId)\n  }\n": types.AddTaskRelationDocument,
    "\n  mutation RemoveTaskRelation($taskId: ID!, $otherId: ID!) {\n    removeTaskRelation(taskId: $taskId, otherId: $otherId)\n  }\n": types.RemoveTaskRelationDocument,
    "\n      mutation CreateTaskStatus($input: TaskLabelInput!) {\n        createTaskStatus(input: $input) {\n          id\n        }\n      }\n    ": types.CreateTaskStatusDocument,
    "\n      mutation UpdateTaskStatus($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskStatus(id: $id, input: $input) {\n          id\n        }\n      }\n    ": types.UpdateTaskStatusDocument,
    "\n      mutation DeleteTaskStatus($id: ID!) {\n        deleteTaskStatus(id: $id)\n      }\n    ": types.DeleteTaskStatusDocument,
    "\n      mutation CreateTaskPriority($input: TaskLabelInput!) {\n        createTaskPriority(input: $input) {\n          id\n        }\n      }\n    ": types.CreateTaskPriorityDocument,
    "\n      mutation UpdateTaskPriority($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskPriority(id: $id, input: $input) {\n          id\n        }\n      }\n    ": types.UpdateTaskPriorityDocument,
    "\n      mutation DeleteTaskPriority($id: ID!) {\n        deleteTaskPriority(id: $id)\n      }\n    ": types.DeleteTaskPriorityDocument,
    "\n      mutation CreateTaskType($input: TaskLabelInput!) {\n        createTaskType(input: $input) {\n          id\n        }\n      }\n    ": types.CreateTaskTypeDocument,
    "\n      mutation UpdateTaskType($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskType(id: $id, input: $input) {\n          id\n        }\n      }\n    ": types.UpdateTaskTypeDocument,
    "\n      mutation DeleteTaskType($id: ID!) {\n        deleteTaskType(id: $id)\n      }\n    ": types.DeleteTaskTypeDocument,
    "\n  mutation SetTasksClosed($ids: [ID!]!, $closed: Boolean!, $reason: TaskCloseReason, $restoring: Boolean) {\n    setTasksClosed(ids: $ids, closed: $closed, reason: $reason, restoring: $restoring)\n  }\n": types.SetTasksClosedDocument,
    "\n  mutation BulkUpdateTasks($ids: [ID!]!, $changes: BulkTaskInput!, $restoring: Boolean) {\n    bulkUpdateTasks(ids: $ids, changes: $changes, restoring: $restoring)\n  }\n": types.BulkUpdateTasksDocument,
    "\n  mutation BulkTransferTasks($ids: [ID!]!, $projectId: ID) {\n    bulkTransferTasks(ids: $ids, projectId: $projectId) {\n      removedLinks\n      lost\n    }\n  }\n": types.BulkTransferTasksDocument,
    "\n  mutation UndoTaskTransfer($moves: [TaskProjectMoveInput!]!, $links: JSON!) {\n    undoTaskTransfer(moves: $moves, links: $links)\n  }\n": types.UndoTaskTransferDocument,
    "\n  mutation BulkSetTasksArchived($ids: [ID!]!, $archived: Boolean!) {\n    bulkSetTasksArchived(ids: $ids, archived: $archived)\n  }\n": types.BulkSetTasksArchivedDocument,
    "\n  mutation BulkDeleteTasks($ids: [ID!]!, $deleteSubtasks: Boolean!) {\n    bulkDeleteTasks(ids: $ids, deleteSubtasks: $deleteSubtasks)\n  }\n": types.BulkDeleteTasksDocument,
    "\n  query DoableTasks {\n    doableTasks {\n      id\n      reason\n    }\n  }\n": types.DoableTasksDocument,
    "\n  mutation CreateMilestone($input: MilestoneInput!) {\n    createMilestone(input: $input) {\n      id\n    }\n  }\n": types.CreateMilestoneDocument,
    "\n  mutation UpdateMilestone($id: ID!, $input: MilestoneUpdateInput!) {\n    updateMilestone(id: $id, input: $input) {\n      ...MilestoneFields\n    }\n  }\n": types.UpdateMilestoneDocument,
    "\n  mutation DeleteMilestone($id: ID!) {\n    deleteMilestone(id: $id)\n  }\n": types.DeleteMilestoneDocument,
    "\n  mutation MoveMilestone($id: ID!, $index: Int!) {\n    moveMilestone(id: $id, index: $index)\n  }\n": types.MoveMilestoneDocument,
    "\n  mutation CreateSprint($projectId: ID!, $input: SprintInput!) {\n    createSprint(projectId: $projectId, input: $input) {\n      id\n    }\n  }\n": types.CreateSprintDocument,
    "\n  mutation UpdateSprint($id: ID!, $input: SprintPatch!) {\n    updateSprint(id: $id, input: $input) {\n      ...SprintFields\n    }\n  }\n": types.UpdateSprintDocument,
    "\n  mutation DeleteSprint($id: ID!) {\n    deleteSprint(id: $id)\n  }\n": types.DeleteSprintDocument,
    "\n  query TaskImportCheck($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {\n    taskImportCheck(projectId: $projectId, text: $text, choices: $choices)\n  }\n": types.TaskImportCheckDocument,
    "\n  mutation ImportTasks($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {\n    importTasks(projectId: $projectId, text: $text, choices: $choices)\n  }\n": types.ImportTasksDocument,
    "\n  fragment TimeEntryFields on TimeEntry {\n    id\n    projectId\n    routines {\n      id\n      label\n    }\n    description\n    startedAt\n    endedAt\n    pausedAt\n    pausedSeconds\n    duration\n    taskIds\n    documentId\n    documentNumber\n    events {\n      eventId\n      occurrenceDate\n      label\n    }\n  }\n": types.TimeEntryFieldsFragmentDoc,
    "\n  query TimeEntries($projectId: ID, $since: DateTime, $until: DateTime) {\n    timeEntries(projectId: $projectId, since: $since, until: $until) {\n      ...TimeEntryFields\n    }\n  }\n": types.TimeEntriesDocument,
    "\n  query RunningTimeEntries {\n    runningTimeEntries {\n      ...TimeEntryFields\n    }\n  }\n": types.RunningTimeEntriesDocument,
    "\n  mutation StartTimer($input: TimerInput!) {\n    startTimer(input: $input) {\n      id\n    }\n  }\n": types.StartTimerDocument,
    "\n  mutation SetTimerPaused($id: ID!, $paused: Boolean!) {\n    setTimerPaused(id: $id, paused: $paused) {\n      id\n    }\n  }\n": types.SetTimerPausedDocument,
    "\n  mutation StopTimer($id: ID!) {\n    stopTimer(id: $id) {\n      id\n      duration\n    }\n  }\n": types.StopTimerDocument,
    "\n  mutation StopAllTimers {\n    stopAllTimers {\n      id\n      duration\n    }\n  }\n": types.StopAllTimersDocument,
    "\n  mutation CreateTimeEntry($input: TimeEntryInput!) {\n    createTimeEntry(input: $input) {\n      id\n    }\n  }\n": types.CreateTimeEntryDocument,
    "\n  mutation UpdateTimeEntry($id: ID!, $input: TimeEntryUpdateInput!) {\n    updateTimeEntry(id: $id, input: $input) {\n      ...TimeEntryFields\n    }\n  }\n": types.UpdateTimeEntryDocument,
    "\n  query LostOnDelete(\n    $taskIds: [ID!]\n    $routineIds: [ID!]\n    $withSubtree: Boolean\n    $eventId: ID\n    $scope: CalendarEventScope\n    $occurrenceDate: Date\n    $calendarId: ID\n    $routineOccurrence: RoutineOccurrenceGoneInput\n  ) {\n    lostOnDelete(\n      taskIds: $taskIds\n      routineIds: $routineIds\n      withSubtree: $withSubtree\n      eventId: $eventId\n      scope: $scope\n      occurrenceDate: $occurrenceDate\n      calendarId: $calendarId\n      routineOccurrence: $routineOccurrence\n    ) {\n      times\n      comments\n      checklists\n      links\n      shoppingLists\n    }\n  }\n": types.LostOnDeleteDocument,
    "\n  mutation DeleteTimeEntry($id: ID!) {\n    deleteTimeEntry(id: $id)\n  }\n": types.DeleteTimeEntryDocument,
    "\n  fragment TreasuryEntryFields on TreasuryEntry {\n    id\n    archived\n    draft\n    accountId\n    accountLabel\n    status\n    date\n    valueDate\n    label\n    amount\n    pointed\n    pointedOccurrences\n    categoryIds\n    contextId\n    methodId\n    methodLabel\n    cardId\n    debitMonth\n    clientId\n    counterpartyId\n    payerName\n    linkedEntries {\n      id\n      date\n      label\n      amount\n      status\n    }\n    projectId\n    note\n    url\n    recurrence\n    exceptions\n    realizedForecast {\n      id\n      label\n    }\n    realizedDate\n    realizedPartLabel\n    realizations {\n      id\n      date\n      occurrence\n      lineId\n      entryLabel\n      part\n      partLineId\n      partLabel\n      partExpected\n      partWithRest\n    }\n    lines {\n      id\n      label\n      mode\n      value\n      memberId\n      relationId\n      loan\n      pointed\n      pointedOccurrences\n      date\n      categoryIds\n      contextId\n      projectId\n      counterpartyId\n      url\n      realizedForecast {\n        id\n        label\n      }\n      realizedDate\n      realizedPartLabel\n      documents {\n        ...LinkedDocumentFields\n      }\n      linkedLines {\n        id\n        entryId\n        entryLabel\n        date\n        label\n        amount\n        status\n      }\n      linkedEntries {\n        id\n        date\n        label\n        amount\n        status\n        remainder\n      }\n    }\n    linkedByLines {\n      id\n      entryId\n      entryLabel\n      date\n      label\n      amount\n      status\n    }\n    allocations {\n      id\n      amount\n      documentId\n      importedDocumentId\n      documentLabel\n    }\n    documents {\n      ...LinkedDocumentFields\n    }\n  }\n": types.TreasuryEntryFieldsFragmentDoc,
    "\n  query TreasuryAccounts {\n    treasuryAccounts {\n      id\n      label\n      color\n      iconUrl\n      openingBalance\n      openingDate\n      archived\n      csvMapping\n      entryCount\n      collectionCount\n      navBadge\n      defaultCollection\n      balance\n    }\n  }\n": types.TreasuryAccountsDocument,
    "\n  query TreasuryEntries($from: Date!, $to: Date!, $accountId: ID) {\n    treasuryEntries(from: $from, to: $to, accountId: $accountId) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.TreasuryEntriesDocument,
    "\n  query TreasuryEntry($id: ID!) {\n    treasuryEntry(id: $id) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.TreasuryEntryDocument,
    "\n  query ForecastEntries {\n    forecastEntries {\n      ...TreasuryEntryFields\n    }\n  }\n": types.ForecastEntriesDocument,
    "\n  query TreasuryProjection($from: Date!, $until: Date!, $accountId: ID, $perAccount: Boolean) {\n    treasuryProjection(from: $from, until: $until, accountId: $accountId, perAccount: $perAccount) {\n      balance\n      series {\n        date\n        balance\n        forecast\n      }\n      accounts {\n        accountId\n        balance\n        series {\n          date\n          balance\n          forecast\n        }\n      }\n      items {\n        date\n        dueDate\n        label\n        payerName\n        amount\n        kind\n        overdue\n        entryId\n        documentId\n        importedDocumentId\n        recurringInvoiceId\n        occurrenceDate\n        accountId\n        archived\n        cardId\n        debitMonth\n        debitDoneOn\n        draft\n        parts {\n          amount\n          contextId\n        }\n      }\n    }\n  }\n": types.TreasuryProjectionDocument,
    "\n  fragment TreasuryRelationFields on TreasuryRelation {\n    id\n    archived\n    name\n    note\n    contributorId\n    birthDate\n    birthdayReminders {\n      ...ReminderFields\n    }\n    emails\n    phones\n    lineCount\n    loanLineCount\n    budgetCount\n    commentCount\n  }\n": types.TreasuryRelationFieldsFragmentDoc,
    "\n  query TreasurySettings {\n    treasuryCategories: categories {\n      ...CategoryFields\n      treasuryEntryCount\n      treasuryLineCount\n      treasuryBudgetCount\n    }\n    treasuryPaymentMethods {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n      incoming\n      outgoing\n      entryCount\n    }\n    treasuryCounterparties {\n      id\n      name\n      color\n      iconUrl\n      position\n      note\n      archived\n      entryCount\n    }\n    treasuryMembers {\n      id\n      name\n      handle\n      avatarUrl\n      isMe\n    }\n    treasuryContexts {\n      id\n      scheduleTypeId\n      archived\n      label\n      color\n      iconUrl\n      position\n      workspaceLabel\n      entryCount\n      lineCount\n      budgetCount\n    }\n    treasuryRelations {\n      ...TreasuryRelationFields\n    }\n  }\n": types.TreasurySettingsDocument,
    "\n  query TreasuryEntrySearch($text: String!) {\n    treasuryEntrySearch(text: $text, limit: 20) {\n      id\n      date\n      label\n      amount\n      status\n      recurrence\n      archived\n      draft\n      accountLabel\n      lines {\n        id\n        label\n        mode\n        value\n      }\n    }\n  }\n": types.TreasuryEntrySearchDocument,
    "\n  mutation CreateTreasuryPaymentMethod($input: TreasuryPaymentMethodInput!) {\n    createTreasuryPaymentMethod(input: $input) {\n      id\n    }\n  }\n": types.CreateTreasuryPaymentMethodDocument,
    "\n  mutation UpdateTreasuryPaymentMethod($id: ID!, $input: TreasuryPaymentMethodPatch!) {\n    updateTreasuryPaymentMethod(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateTreasuryPaymentMethodDocument,
    "\n  mutation DeleteTreasuryPaymentMethod($id: ID!) {\n    deleteTreasuryPaymentMethod(id: $id)\n  }\n": types.DeleteTreasuryPaymentMethodDocument,
    "\n  mutation CreateTreasuryCounterparty($input: TreasuryCounterpartyInput!) {\n    createTreasuryCounterparty(input: $input) {\n      id\n    }\n  }\n": types.CreateTreasuryCounterpartyDocument,
    "\n  mutation UpdateTreasuryCounterparty($id: ID!, $input: TreasuryCounterpartyPatch!) {\n    updateTreasuryCounterparty(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateTreasuryCounterpartyDocument,
    "\n  mutation DeleteTreasuryCounterparty($id: ID!) {\n    deleteTreasuryCounterparty(id: $id)\n  }\n": types.DeleteTreasuryCounterpartyDocument,
    "\n  mutation CreateTreasuryAccount($input: TreasuryAccountInput!) {\n    createTreasuryAccount(input: $input) {\n      id\n    }\n  }\n": types.CreateTreasuryAccountDocument,
    "\n  mutation UpdateTreasuryAccount($id: ID!, $input: TreasuryAccountPatch!) {\n    updateTreasuryAccount(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateTreasuryAccountDocument,
    "\n  mutation DeleteTreasuryAccount($id: ID!) {\n    deleteTreasuryAccount(id: $id)\n  }\n": types.DeleteTreasuryAccountDocument,
    "\n  mutation CreateTreasuryEntry($input: TreasuryEntryInput!, $draft: Boolean) {\n    createTreasuryEntry(input: $input, draft: $draft) {\n      id\n    }\n  }\n": types.CreateTreasuryEntryDocument,
    "\n  mutation UpdateTreasuryEntry($id: ID!, $input: TreasuryEntryPatch!) {\n    updateTreasuryEntry(id: $id, input: $input) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.UpdateTreasuryEntryDocument,
    "\n  mutation AddTreasuryEntryLine($entryId: ID!, $input: TreasuryEntryLineInput!) {\n    addTreasuryEntryLine(entryId: $entryId, input: $input) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.AddTreasuryEntryLineDocument,
    "\n  mutation DuplicateTreasuryEntryLines($lineIds: [ID!]!) {\n    duplicateTreasuryEntryLines(lineIds: $lineIds) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.DuplicateTreasuryEntryLinesDocument,
    "\n  mutation UpdateTreasuryEntryLine($id: ID!, $input: TreasuryEntryLinePatch!, $lists: TreasuryEntryLineLists) {\n    updateTreasuryEntryLine(id: $id, input: $input, lists: $lists) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.UpdateTreasuryEntryLineDocument,
    "\n  mutation RemoveTreasuryEntryLine($id: ID!) {\n    removeTreasuryEntryLine(id: $id) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.RemoveTreasuryEntryLineDocument,
    "\n  mutation PointTreasuryItems(\n    $entryIds: [ID!]\n    $lineIds: [ID!]\n    $occurrences: [TreasuryPointedOccurrenceInput!]\n    $lineOccurrences: [TreasuryPointedLineOccurrenceInput!]\n    $pointed: Boolean!\n  ) {\n    pointTreasuryItems(entryIds: $entryIds, lineIds: $lineIds, occurrences: $occurrences, lineOccurrences: $lineOccurrences, pointed: $pointed) {\n      ...TreasuryEntryFields\n    }\n  }\n": types.PointTreasuryItemsDocument,
    "\n  mutation DeleteTreasuryEntry($id: ID!) {\n    deleteTreasuryEntry(id: $id)\n  }\n": types.DeleteTreasuryEntryDocument,
    "\n  mutation RealizeTreasuryForecast($id: ID!, $occurrence: Date!, $date: Date!, $amount: Float!, $intoEntryId: ID, $partLineIds: [ID!], $partRest: Boolean) {\n    realizeTreasuryForecast(id: $id, occurrence: $occurrence, date: $date, amount: $amount, intoEntryId: $intoEntryId, partLineIds: $partLineIds, partRest: $partRest) {\n      id\n    }\n  }\n": types.RealizeTreasuryForecastDocument,
    "\n  mutation MoveTreasuryEntriesIntoSplit($entryIds: [ID!]!, $targetId: ID!, $copy: Boolean) {\n    moveTreasuryEntriesIntoSplit(entryIds: $entryIds, targetId: $targetId, copy: $copy) {\n      id\n      label\n    }\n  }\n": types.MoveTreasuryEntriesIntoSplitDocument,
    "\n  mutation TransferTreasuryEntryLines($lineIds: [ID!]!, $targetId: ID!) {\n    transferTreasuryEntryLines(lineIds: $lineIds, targetId: $targetId) {\n      id\n      label\n    }\n  }\n": types.TransferTreasuryEntryLinesDocument,
    "\n  mutation TransferTreasuryEntryLinesToNewEntry($lineIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $cardId: ID, $debitMonth: String) {\n    transferTreasuryEntryLinesToNewEntry(lineIds: $lineIds, accountId: $accountId, date: $date, label: $label, cardId: $cardId, debitMonth: $debitMonth) {\n      id\n      label\n    }\n  }\n": types.TransferTreasuryEntryLinesToNewEntryDocument,
    "\n  mutation GroupTreasuryEntries($entryIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $amount: Float!, $copy: Boolean) {\n    groupTreasuryEntries(entryIds: $entryIds, accountId: $accountId, date: $date, label: $label, amount: $amount, copy: $copy) {\n      id\n      label\n    }\n  }\n": types.GroupTreasuryEntriesDocument,
    "\n  query TreasuryCards {\n    treasuryCards {\n      id\n      label\n      color\n      iconUrl\n      position\n      archived\n      accountId\n      methodId\n      debitDay\n      entryCount\n    }\n  }\n": types.TreasuryCardsDocument,
    "\n  fragment TreasuryCardDebitFields on TreasuryCardDebit {\n    cardId\n    label\n    accountId\n    month\n    day\n    doneOn\n    date\n    status\n    amount\n    archived\n    entries {\n      id\n    }\n    occurrences {\n      entryId\n      occurrence\n      amount\n      counted\n    }\n  }\n": types.TreasuryCardDebitFieldsFragmentDoc,
    "\n  query TreasuryCardDebits($toMonth: String!, $doneFrom: Date, $doneTo: Date, $drafts: Boolean) {\n    treasuryCardDebits(toMonth: $toMonth, doneFrom: $doneFrom, doneTo: $doneTo, drafts: $drafts) {\n      ...TreasuryCardDebitFields\n    }\n  }\n": types.TreasuryCardDebitsDocument,
    "\n  mutation CreateTreasuryCard($input: TreasuryCardInput!) {\n    createTreasuryCard(input: $input) {\n      id\n    }\n  }\n": types.CreateTreasuryCardDocument,
    "\n  mutation UpdateTreasuryCard($id: ID!, $input: TreasuryCardPatch!) {\n    updateTreasuryCard(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateTreasuryCardDocument,
    "\n  mutation DeleteTreasuryCard($id: ID!) {\n    deleteTreasuryCard(id: $id)\n  }\n": types.DeleteTreasuryCardDocument,
    "\n  mutation SetTreasuryCardDebitDone($cardId: ID!, $month: String!, $date: Date) {\n    setTreasuryCardDebitDone(cardId: $cardId, month: $month, date: $date) {\n      cardId\n    }\n  }\n": types.SetTreasuryCardDebitDoneDocument,
    "\n  mutation SetTreasuryBadgeAccount($accountId: ID) {\n    setTreasuryBadgeAccount(accountId: $accountId)\n  }\n": types.SetTreasuryBadgeAccountDocument,
    "\n  mutation SetDefaultCollectionAccount($accountId: ID) {\n    setDefaultCollectionAccount(accountId: $accountId)\n  }\n": types.SetDefaultCollectionAccountDocument,
    "\n  query InvoiceTreasuryCategories {\n    invoiceTreasuryCategories {\n      invoiceCategoryIds\n      creditNoteCategoryIds\n    }\n  }\n": types.InvoiceTreasuryCategoriesDocument,
    "\n  mutation SetInvoiceTreasuryCategories($invoiceCategoryIds: [ID!], $creditNoteCategoryIds: [ID!]) {\n    setInvoiceTreasuryCategories(invoiceCategoryIds: $invoiceCategoryIds, creditNoteCategoryIds: $creditNoteCategoryIds)\n  }\n": types.SetInvoiceTreasuryCategoriesDocument,
    "\n  mutation AddTreasuryMember($contributorId: ID, $name: String, $confirmLoss: Boolean) {\n    addTreasuryMember(contributorId: $contributorId, name: $name, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": types.AddTreasuryMemberDocument,
    "\n  mutation RemoveTreasuryMember($contributorId: ID!, $confirmLoss: Boolean) {\n    removeTreasuryMember(contributorId: $contributorId, confirmLoss: $confirmLoss)\n  }\n": types.RemoveTreasuryMemberDocument,
    "\n  mutation UpdateTreasuryMember($contributorId: ID!, $input: TreasuryMemberDetailsInput!, $confirmLoss: Boolean) {\n    updateTreasuryMember(contributorId: $contributorId, input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n": types.UpdateTreasuryMemberDocument,
    "\n  mutation CreateTreasuryRelation($input: TreasuryRelationInput!, $confirmLoss: Boolean) {\n    createTreasuryRelation(input: $input, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": types.CreateTreasuryRelationDocument,
    "\n  mutation UpdateTreasuryRelation($id: ID!, $input: TreasuryRelationPatch!, $confirmLoss: Boolean) {\n    updateTreasuryRelation(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...TreasuryRelationFields\n    }\n  }\n": types.UpdateTreasuryRelationDocument,
    "\n  mutation DeleteTreasuryRelation($id: ID!, $confirmLoss: Boolean) {\n    deleteTreasuryRelation(id: $id, confirmLoss: $confirmLoss)\n  }\n": types.DeleteTreasuryRelationDocument,
    "\n  mutation TurnTreasuryMemberIntoRelation($contributorId: ID!, $confirmLoss: Boolean) {\n    turnTreasuryMemberIntoRelation(contributorId: $contributorId, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": types.TurnTreasuryMemberIntoRelationDocument,
    "\n  mutation TurnTreasuryRelationIntoMember($id: ID!, $confirmLoss: Boolean) {\n    turnTreasuryRelationIntoMember(id: $id, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n": types.TurnTreasuryRelationIntoMemberDocument,
    "\n  mutation SaveTreasuryContext($id: ID, $input: LabelColorInput!) {\n    saveTreasuryContext(id: $id, input: $input) {\n      id\n    }\n  }\n": types.SaveTreasuryContextDocument,
    "\n  fragment TreasuryBudgetFields on TreasuryBudget {\n    id\n    archived\n    draft\n    month\n    memberId\n    relationId\n    contextId\n    categoryIds\n    amount\n    repeatEvery\n    repeatUntil\n  }\n": types.TreasuryBudgetFieldsFragmentDoc,
    "\n  query TreasuryBudgets($from: String!, $to: String!) {\n    treasuryBudgets {\n      ...TreasuryBudgetFields\n    }\n    treasuryBudgetReport(from: $from, to: $to) {\n      month\n      memberId\n      relationId\n      contextId\n      categoryIds\n      budget\n      actual\n      forecast\n      budgeted\n    }\n  }\n": types.TreasuryBudgetsDocument,
    "\n  mutation CreateTreasuryBudget($input: TreasuryBudgetInput!, $draft: Boolean) {\n    createTreasuryBudget(input: $input, draft: $draft) {\n      ...TreasuryBudgetFields\n    }\n  }\n": types.CreateTreasuryBudgetDocument,
    "\n  mutation UpdateTreasuryBudget($id: ID!, $input: TreasuryBudgetPatch!) {\n    updateTreasuryBudget(id: $id, input: $input) {\n      ...TreasuryBudgetFields\n    }\n  }\n": types.UpdateTreasuryBudgetDocument,
    "\n  mutation DeleteTreasuryBudget($id: ID!) {\n    deleteTreasuryBudget(id: $id)\n  }\n": types.DeleteTreasuryBudgetDocument,
    "\n  query TreasuryBudgetChart($from: String, $to: String!) {\n    treasuryBudgetChart(from: $from, to: $to) {\n      kind\n      month\n      memberId\n      relationId\n      contextId\n      categoryIds\n      direction\n      budget\n      actual\n      forecast\n    }\n  }\n": types.TreasuryBudgetChartDocument,
    "\n  query TreasuryLoans($until: Date!) {\n    treasuryLoans(until: $until) {\n      relationId\n      balance\n      forecastBalance\n      totalBalance\n      out\n      in\n      items {\n        lineId\n        entryId\n        status\n        date\n        label\n        amount\n      }\n    }\n  }\n": types.TreasuryLoansDocument,
    "\n  mutation ImportTreasuryStatement($accountId: ID!, $mapping: JSON, $rows: [TreasuryStatementRowInput!]!) {\n    importTreasuryStatement(accountId: $accountId, mapping: $mapping, rows: $rows)\n  }\n": types.ImportTreasuryStatementDocument,
    "\n  query Workspaces {\n    workspaces {\n      id\n      label\n      kind\n      position\n      notifyElsewhere\n      weekStart\n      weekEnd\n    }\n    currentWorkspaceId\n  }\n": types.WorkspacesDocument,
    "\n  mutation CreateWorkspace($input: WorkspaceInput!) {\n    createWorkspace(input: $input) {\n      id\n    }\n  }\n": types.CreateWorkspaceDocument,
    "\n  query PersonalSwitchLosses($id: ID!) {\n    personalSwitchLosses(id: $id) {\n      dashboards\n      charts\n      trimmedCharts\n    }\n  }\n": types.PersonalSwitchLossesDocument,
    "\n  mutation UpdateWorkspace($id: ID!, $input: WorkspacePatch!) {\n    updateWorkspace(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateWorkspaceDocument,
    "\n  mutation SetWorkspaceNotifications($id: ID!, $sources: [NotificationSource!]!) {\n    setWorkspaceNotifications(id: $id, sources: $sources) {\n      id\n    }\n  }\n": types.SetWorkspaceNotificationsDocument,
    "\n  mutation SetWorkspaceWeek($id: ID!, $start: Int!, $end: Int!) {\n    setWorkspaceWeek(id: $id, start: $start, end: $end) {\n      id\n    }\n  }\n": types.SetWorkspaceWeekDocument,
    "\n  mutation MoveWorkspace($id: ID!, $index: Int!) {\n    moveWorkspace(id: $id, index: $index)\n  }\n": types.MoveWorkspaceDocument,
    "\n  mutation DeleteWorkspace($id: ID!) {\n    deleteWorkspace(id: $id)\n  }\n": types.DeleteWorkspaceDocument,
    "\n  query ElsewhereAlarms {\n    alarms {\n      ...AlarmFields\n      task {\n        id\n        number\n        label\n        projectId\n      }\n      project {\n        id\n        label\n      }\n    }\n    projects {\n      id\n      label\n      parentId\n    }\n    runningTimeEntries {\n      id\n      projectId\n      taskIds\n      startedAt\n      endedAt\n      pausedAt\n      pausedSeconds\n      duration\n    }\n  }\n": types.ElsewhereAlarmsDocument,
    "\n  query ElsewhereReminders {\n    tasks {\n      id\n      number\n      label\n      projectId\n      closed\n      archived\n      draft\n      startDate\n      effectiveMinDate\n      effectiveDeadline\n      effective {\n        hours\n      }\n      reminders {\n        ...ReminderFields\n      }\n    }\n    routines {\n      id\n      label\n      archived\n      draft\n      location\n      currentDate\n      reminders {\n        ...ReminderFields\n      }\n      reminderOccurrences {\n        date\n        dueDate\n        day\n        firstDay\n        slots {\n          slot\n          fromTime\n          dueTime\n          endDays\n        }\n        openingSlots {\n          slot\n          fromTime\n          dueTime\n          endDays\n        }\n      }\n      slots {\n        ...OccurrenceSlotFields\n      }\n    }\n    workSchedules {\n      id\n      archived\n      label\n      startDate\n      endDate\n      typeId\n      ephemeris\n      cases\n      exceptions\n      reminders {\n        ...ReminderFields\n      }\n    }\n    birthdays {\n      id\n      name\n      birthDate\n      reminders {\n        ...ReminderFields\n      }\n    }\n  }\n": types.ElsewhereRemindersDocument,
    "\n  mutation ElsewhereMarkAlarmFired($id: ID!, $at: DateTime!) {\n    markAlarmFired(id: $id, at: $at)\n  }\n": types.ElsewhereMarkAlarmFiredDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetArchived($kind: ArchivableKind!, $ids: [ID!]!, $archived: Boolean!, $confirmLoss: Boolean) {\n    setArchived(kind: $kind, ids: $ids, archived: $archived, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').SetArchivedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetDraft($kind: DraftableKind!, $ids: [ID!]!, $draft: Boolean!, $ownDrafts: [ID!], $leaveRefused: Boolean) {\n    setDraft(kind: $kind, ids: $ids, draft: $draft, ownDrafts: $ownDrafts, leaveRefused: $leaveRefused) {\n      left {\n        id\n        message\n      }\n    }\n  }\n"): typeof import('./graphql').SetDraftDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query DraftRefusal($kind: DraftableKind!, $id: ID!) {\n    draftRefusal(kind: $kind, id: $id)\n  }\n"): typeof import('./graphql').DraftRefusalDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TaskViews($projectId: ID, $kind: ViewKind, $tableKey: String) {\n    taskViews(projectId: $projectId, kind: $kind, tableKey: $tableKey) {\n      id\n      label\n      config\n      isDefault\n      position\n    }\n  }\n"): typeof import('./graphql').TaskViewsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTaskView($input: TaskViewInput!) {\n    createTaskView(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTaskViewDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTaskView($id: ID!, $input: TaskViewUpdateInput!) {\n    updateTaskView(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateTaskViewDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateTaskView($id: ID!, $label: String!) {\n    duplicateTaskView(id: $id, label: $label) {\n      id\n    }\n  }\n"): typeof import('./graphql').DuplicateTaskViewDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTaskView($id: ID!) {\n    deleteTaskView(id: $id)\n  }\n"): typeof import('./graphql').DeleteTaskViewDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetDefaultTaskView($id: ID!) {\n    setDefaultTaskView(id: $id)\n  }\n"): typeof import('./graphql').SetDefaultTaskViewDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveTaskView($id: ID!, $index: Int!) {\n    moveTaskView(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveTaskViewDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TableColumnDefaults($tableKey: String!) {\n    tableColumnDefaults(tableKey: $tableKey) {\n      columnOrder\n      hiddenColumns\n      pinnedColumns\n      treeColumn\n    }\n  }\n"): typeof import('./graphql').TableColumnDefaultsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetTableColumnDefaults($tableKey: String!, $layout: TableColumnLayoutInput) {\n    setTableColumnDefaults(tableKey: $tableKey, layout: $layout) {\n      columnOrder\n      hiddenColumns\n      pinnedColumns\n      treeColumn\n    }\n  }\n"): typeof import('./graphql').SetTableColumnDefaultsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UploadAttachment($file: File!) {\n    uploadAttachment(file: $file) {\n      id\n      filename\n      url\n      isImage\n    }\n  }\n"): typeof import('./graphql').UploadAttachmentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetSettingsItemLook($kind: SettingsListKind!, $id: ID!, $input: SettingsItemLookInput!) {\n    setSettingsItemLook(kind: $kind, id: $id, input: $input)\n  }\n"): typeof import('./graphql').SetSettingsItemLookDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ReorderSettingsItems($kind: SettingsListKind!, $ids: [ID!]!) {\n    reorderSettingsItems(kind: $kind, ids: $ids)\n  }\n"): typeof import('./graphql').ReorderSettingsItemsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment CatalogItemFields on CatalogItem {\n    id\n    kind\n    label\n    description\n    unit\n    unitPrice\n    vatRate\n    archived\n  }\n"): typeof import('./graphql').CatalogItemFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CatalogItems {\n    catalogItems {\n      ...CatalogItemFields\n    }\n  }\n"): typeof import('./graphql').CatalogItemsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateCatalogItem($input: CatalogItemInput!) {\n    createCatalogItem(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateCatalogItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateCatalogItem($id: ID!, $input: CatalogItemPatch!) {\n    updateCatalogItem(id: $id, input: $input) {\n      ...CatalogItemFields\n    }\n  }\n"): typeof import('./graphql').UpdateCatalogItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteCatalogItem($id: ID!) {\n    deleteCatalogItem(id: $id)\n  }\n"): typeof import('./graphql').DeleteCatalogItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AccountingDocumentListFields on AccountingDocument {\n    id\n    archived\n    type\n    status\n    number\n    issueDate\n    dueDate\n    clientId\n    clientName\n    projectId\n    collectionAccountId\n    label\n    totalNet\n    totalGross\n    currency\n    invoicedNet\n    sourceNumber\n    recurringId\n    trackingStatus {\n      id\n      archived\n      label\n      color\n      category\n    }\n    paymentMethods\n    balance\n    paid\n    overdue\n    sentAt\n    sentVia\n    acceptedAt\n    depositType\n    depositValue\n    attachments {\n      id\n      filename\n      url\n    }\n  }\n"): typeof import('./graphql').AccountingDocumentListFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AccountingDocumentFields on AccountingDocument {\n    ...AccountingDocumentListFields\n    serviceStart\n    serviceEnd\n    serviceId\n    contactId\n    sourceId\n    importedSourceId\n    importedSourceNumber\n    derived {\n      id\n      type\n      status\n      number\n      totalGross\n    }\n    seller\n    buyer\n    introduction\n    referenceLabel\n    referenceValue\n    conclusion\n    paymentTerms\n    paymentMethods\n    lateInterest\n    depositType\n    depositValue\n    billingSchedule\n    otherMentions\n    timeEntries {\n      id\n      projectId\n      description\n      startedAt\n      duration\n    }\n    showBankDetails\n    vatApplicable\n    vatExemptionText\n    globalDiscountType\n    globalDiscountValue\n    totalVat\n    frozenTotals {\n      lines {\n        gross\n        discount\n        net\n      }\n      itemsNet\n      globalDiscount\n      deductions\n      totalNet\n      vat {\n        rate\n        base\n        vat\n      }\n      totalVat\n      disbursements\n      totalGross\n    }\n    finalizedAt\n    updatedAt\n    sentAt\n    sentVia\n    acceptedAt\n    signedFileUrl\n    signedFilename\n    paid\n    credited\n    reminders {\n      id\n      date\n      note\n    }\n    payments {\n      id\n      amount\n      entry {\n        id\n        date\n        accountLabel\n        methodLabel\n      }\n    }\n    lines {\n      id\n      kind\n      label\n      description\n      quantity\n      unit\n      unitPrice\n      vatRate\n      discountType\n      discountValue\n      deductedDocumentId\n    }\n    attachments {\n      id\n      filename\n      size\n      url\n    }\n  }\n"): typeof import('./graphql').AccountingDocumentFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query AccountingDocuments($clientId: ID, $projectId: ID) {\n    accountingDocuments(clientId: $clientId, projectId: $projectId) {\n      ...AccountingDocumentListFields\n    }\n  }\n"): typeof import('./graphql').AccountingDocumentsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query AccountingDocument($id: ID!) {\n    accountingDocument(id: $id) {\n      ...AccountingDocumentFields\n    }\n  }\n"): typeof import('./graphql').AccountingDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query NewDocumentDefaults($type: AccountingDocumentType!, $clientId: ID!, $issueDate: Date!) {\n    newDocumentDefaults(type: $type, clientId: $clientId, issueDate: $issueDate)\n  }\n"): typeof import('./graphql').NewDocumentDefaultsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecurringInvoiceFields on RecurringInvoice {\n    id\n    archived\n    draft\n    label\n    templateId\n    recurrence\n    exceptions\n    startDate\n    nextDate\n    toIssue\n    active\n    issuedCount\n    template {\n      clientName\n      totalGross\n      currency\n    }\n  }\n"): typeof import('./graphql').RecurringInvoiceFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query RecurringInvoices {\n    recurringInvoices {\n      ...RecurringInvoiceFields\n    }\n  }\n"): typeof import('./graphql').RecurringInvoicesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ProjectResources($projectId: ID!) {\n    projectResources(projectId: $projectId) {\n      id\n      kind\n      label\n      note\n      url\n      size\n      createdAt\n    }\n  }\n"): typeof import('./graphql').ProjectResourcesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query DeductibleDeposits($clientId: ID!, $documentId: ID) {\n    deductibleDeposits(clientId: $clientId, documentId: $documentId) {\n      id\n      number\n      issueDate\n      totalGross\n      remaining {\n        rate\n        amount\n      }\n    }\n  }\n"): typeof import('./graphql').DeductibleDepositsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query LatestDocumentDate($type: AccountingDocumentType!, $documentId: ID) {\n    latestDocumentDate(type: $type, documentId: $documentId)\n  }\n"): typeof import('./graphql').LatestDocumentDateDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateAccountingDocument($type: AccountingDocumentType!, $input: AccountingDocumentInput!) {\n    createAccountingDocument(type: $type, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateAccountingDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateAccountingDocument($id: ID!, $input: AccountingDocumentPatch!) {\n    updateAccountingDocument(id: $id, input: $input) {\n      ...AccountingDocumentFields\n    }\n  }\n"): typeof import('./graphql').UpdateAccountingDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteAccountingDocument($id: ID!) {\n    deleteAccountingDocument(id: $id)\n  }\n"): typeof import('./graphql').DeleteAccountingDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation FinalizeAccountingDocument($id: ID!) {\n    finalizeAccountingDocument(id: $id) {\n      id\n      number\n    }\n  }\n"): typeof import('./graphql').FinalizeAccountingDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDocumentFrom($sourceId: ID!, $type: AccountingDocumentType!, $depositPercent: Float, $issueDate: Date!) {\n    createDocumentFrom(sourceId: $sourceId, type: $type, depositPercent: $depositPercent, issueDate: $issueDate) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateDocumentFromDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDepositInvoice($quoteId: ID, $importedQuoteId: ID, $percent: Float!, $issueDate: Date!) {\n    createDepositInvoice(quoteId: $quoteId, importedQuoteId: $importedQuoteId, percent: $percent, issueDate: $issueDate) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateDepositInvoiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateAccountingDocument($id: ID!, $issueDate: Date!) {\n    duplicateAccountingDocument(id: $id, issueDate: $issueDate) {\n      id\n    }\n  }\n"): typeof import('./graphql').DuplicateAccountingDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddAccountingAttachments($id: ID!, $files: [File!]!) {\n    addAccountingAttachments(id: $id, files: $files) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddAccountingAttachmentsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetAccountingDocumentProject($id: ID!, $projectId: ID) {\n    setAccountingDocumentProject(id: $id, projectId: $projectId)\n  }\n"): typeof import('./graphql').SetAccountingDocumentProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetAccountingDocumentCollectionAccount($id: ID!, $accountId: ID) {\n    setAccountingDocumentCollectionAccount(id: $id, accountId: $accountId)\n  }\n"): typeof import('./graphql').SetAccountingDocumentCollectionAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetImportedDocumentCollectionAccount($id: ID!, $accountId: ID) {\n    setImportedDocumentCollectionAccount(id: $id, accountId: $accountId)\n  }\n"): typeof import('./graphql').SetImportedDocumentCollectionAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetImportedDocumentProject($id: ID!, $projectId: ID) {\n    setImportedDocumentProject(id: $id, projectId: $projectId)\n  }\n"): typeof import('./graphql').SetImportedDocumentProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveAccountingAttachment($attachmentId: ID!) {\n    removeAccountingAttachment(attachmentId: $attachmentId)\n  }\n"): typeof import('./graphql').RemoveAccountingAttachmentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateRecurringInvoice($documentId: ID!, $input: RecurringInvoiceInput!, $draft: Boolean) {\n    createRecurringInvoice(documentId: $documentId, input: $input, draft: $draft) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateRecurringInvoiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateRecurringInvoice($id: ID!, $input: RecurringInvoiceChanges!) {\n    updateRecurringInvoice(id: $id, input: $input) {\n      ...RecurringInvoiceFields\n    }\n  }\n"): typeof import('./graphql').UpdateRecurringInvoiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation IssueRecurringInvoice($id: ID!, $issueDate: Date!) {\n    issueRecurringInvoice(id: $id, issueDate: $issueDate) {\n      id\n      issueDate\n    }\n  }\n"): typeof import('./graphql').IssueRecurringInvoiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteRecurringInvoice($id: ID!) {\n    deleteRecurringInvoice(id: $id)\n  }\n"): typeof import('./graphql').DeleteRecurringInvoiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddProjectLink($projectId: ID!, $label: String!, $url: String!, $note: String) {\n    addProjectLink(projectId: $projectId, label: $label, url: $url, note: $note) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddProjectLinkDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddProjectFiles($projectId: ID!, $files: [File!]!) {\n    addProjectFiles(projectId: $projectId, files: $files) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddProjectFilesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateProjectResource($id: ID!, $label: String, $url: String, $note: String) {\n    updateProjectResource(id: $id, label: $label, url: $url, note: $note) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateProjectResourceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteProjectResource($id: ID!) {\n    deleteProjectResource(id: $id)\n  }\n"): typeof import('./graphql').DeleteProjectResourceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveProjectResource($id: ID!, $index: Int!) {\n    moveProjectResource(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveProjectResourceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ImportedDocumentFields on ImportedDocument {\n    id\n    archived\n    type\n    number\n    issueDate\n    dueDate\n    clientId\n    clientName\n    projectId\n    collectionAccountId\n    label\n    totalNet\n    totalVat\n    totalGross\n    currency\n    note\n    fileUrl\n    filename\n    settled\n    paid\n    balance\n    overdue\n    trackingStatus {\n      id\n      archived\n      label\n      color\n      category\n    }\n    fileMimeType\n    sentAt\n    sentVia\n  }\n"): typeof import('./graphql').ImportedDocumentFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ImportedDocuments($clientId: ID, $projectId: ID) {\n    importedDocuments(clientId: $clientId, projectId: $projectId) {\n      ...ImportedDocumentFields\n    }\n  }\n"): typeof import('./graphql').ImportedDocumentsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ImportedDocument($id: ID!) {\n    importedDocument(id: $id) {\n      ...ImportedDocumentFields\n    }\n  }\n"): typeof import('./graphql').ImportedDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MarkImportedDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID!) {\n    markImportedDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)\n  }\n"): typeof import('./graphql').MarkImportedDocumentSentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetImportedDocumentTrackingStatus($id: ID!, $statusId: ID) {\n    setImportedDocumentTrackingStatus(id: $id, statusId: $statusId)\n  }\n"): typeof import('./graphql').SetImportedDocumentTrackingStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ImportDocument($input: ImportedDocumentInput!, $file: File) {\n    importDocument(input: $input, file: $file) {\n      id\n    }\n  }\n"): typeof import('./graphql').ImportDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateImportedDocument($id: ID!, $input: ImportedDocumentPatch!, $file: File) {\n    updateImportedDocument(id: $id, input: $input, file: $file) {\n      ...ImportedDocumentFields\n    }\n  }\n"): typeof import('./graphql').UpdateImportedDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteImportedDocument($id: ID!) {\n    deleteImportedDocument(id: $id)\n  }\n"): typeof import('./graphql').DeleteImportedDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment CompanyProfileFields on CompanyProfile {\n    name\n    contact\n    legalForm\n    capital\n    registration\n    siren\n    siret\n    activityCode\n    vatNumber\n    vatApplicable\n    vatExemptionText\n    address\n    email\n    phone\n    website\n    logoUrl\n    bankName\n    accountHolder\n    iban\n    bic\n    paymentTerms\n    paymentDays\n    paymentMethods\n    lateInterest\n    otherMentions\n    referenceLabel\n    quoteValidityDays\n  }\n"): typeof import('./graphql').CompanyProfileFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CompanyProfile {\n    companyProfile {\n      ...CompanyProfileFields\n    }\n  }\n"): typeof import('./graphql').CompanyProfileDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query DocumentSequences($year: Int!) {\n    documentSequences(year: $year) {\n      type\n      year\n      nextNumber\n      minimum\n    }\n  }\n"): typeof import('./graphql').DocumentSequencesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ClientServiceFields on ClientService {\n    id\n    label\n    address\n    email\n    phones\n  }\n"): typeof import('./graphql').ClientServiceFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ClientContactFields on ClientContact {\n    id\n    serviceId\n    firstName\n    lastName\n    email\n    jobTitle\n    phones\n    archived\n  }\n"): typeof import('./graphql').ClientContactFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ClientDetailsFields on Client {\n    id\n    name\n    archived\n    kind\n    firstName\n    lastName\n    address\n    email\n    phones\n    website\n    vatNumber\n    siren\n    siret\n    activityCode\n  }\n"): typeof import('./graphql').ClientDetailsFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ClientBilling($id: ID!) {\n    client(id: $id) {\n      ...ClientDetailsFields\n      services {\n        ...ClientServiceFields\n      }\n      contacts {\n        ...ClientContactFields\n      }\n    }\n  }\n"): typeof import('./graphql').ClientBillingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ClientContacts {\n    clientContacts {\n      id\n      firstName\n      lastName\n      email\n      phones\n      archived\n      client {\n        id\n        name\n        archived\n      }\n    }\n  }\n"): typeof import('./graphql').ClientContactsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateCompanyProfile($input: CompanyProfilePatch!) {\n    updateCompanyProfile(input: $input) {\n      ...CompanyProfileFields\n    }\n  }\n"): typeof import('./graphql').UpdateCompanyProfileDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetCompanyLogo($file: File) {\n    setCompanyLogo(file: $file) {\n      logoUrl\n    }\n  }\n"): typeof import('./graphql').SetCompanyLogoDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetDocumentSequence($type: AccountingDocumentType!, $year: Int!, $nextNumber: Int!) {\n    setDocumentSequence(type: $type, year: $year, nextNumber: $nextNumber)\n  }\n"): typeof import('./graphql').SetDocumentSequenceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateClientDetails($id: ID!, $input: ClientDetailsPatch!) {\n    updateClientDetails(id: $id, input: $input) {\n      ...ClientDetailsFields\n    }\n  }\n"): typeof import('./graphql').UpdateClientDetailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateClientService($clientId: ID!, $input: ClientServiceInput!) {\n    createClientService(clientId: $clientId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateClientServiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateClientService($id: ID!, $input: ClientServicePatch!) {\n    updateClientService(id: $id, input: $input) {\n      clientId\n      ...ClientServiceFields\n    }\n  }\n"): typeof import('./graphql').UpdateClientServiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteClientService($id: ID!) {\n    deleteClientService(id: $id)\n  }\n"): typeof import('./graphql').DeleteClientServiceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateClientContact($clientId: ID!, $input: ClientContactInput!) {\n    createClientContact(clientId: $clientId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateClientContactDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateClientContact($id: ID!, $input: ClientContactPatch!) {\n    updateClientContact(id: $id, input: $input) {\n      clientId\n      ...ClientContactFields\n    }\n  }\n"): typeof import('./graphql').UpdateClientContactDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteClientContact($id: ID!) {\n    deleteClientContact(id: $id)\n  }\n"): typeof import('./graphql').DeleteClientContactDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query DocumentStatuses {\n    documentStatuses {\n      id\n      archived\n      scope\n      label\n      color\n      iconUrl\n      category\n      position\n      documentCount\n    }\n  }\n"): typeof import('./graphql').DocumentStatusesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query OverdueInvoices {\n    overdueInvoices {\n      id\n      archived\n      type\n      number\n      clientId\n      clientName\n      projectId\n      contactId\n      serviceId\n      issueDate\n      dueDate\n      sentAt\n      sentVia\n      totalGross\n      currency\n      balance\n      billingEmail\n      reminderCount\n      lastReminderAt\n    }\n  }\n"): typeof import('./graphql').OverdueInvoicesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SendDocumentReminders($accountId: ID!, $documentIds: [ID!]!) {\n    sendDocumentReminders(accountId: $accountId, documentIds: $documentIds) {\n      documentId\n      number\n      error\n    }\n  }\n"): typeof import('./graphql').SendDocumentRemindersDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDocumentStatus($scope: DocumentStatusScope!, $label: String!, $color: String!, $category: DocumentStatusCategory!) {\n    createDocumentStatus(scope: $scope, label: $label, color: $color, category: $category) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateDocumentStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateDocumentStatus($id: ID!, $label: String, $color: String, $category: DocumentStatusCategory) {\n    updateDocumentStatus(id: $id, label: $label, color: $color, category: $category) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateDocumentStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteDocumentStatus($id: ID!) {\n    deleteDocumentStatus(id: $id)\n  }\n"): typeof import('./graphql').DeleteDocumentStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetDocumentTrackingStatus($id: ID!, $statusId: ID!) {\n    setDocumentTrackingStatus(id: $id, statusId: $statusId)\n  }\n"): typeof import('./graphql').SetDocumentTrackingStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MarkDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID) {\n    markDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)\n  }\n"): typeof import('./graphql').MarkDocumentSentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AcceptQuote($id: ID!, $date: Date!, $file: File) {\n    acceptQuote(id: $id, date: $date, file: $file) {\n      id\n    }\n  }\n"): typeof import('./graphql').AcceptQuoteDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveSignedQuote($id: ID!) {\n    removeSignedQuote(id: $id)\n  }\n"): typeof import('./graphql').RemoveSignedQuoteDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddDocumentReminder($id: ID!, $note: String) {\n    addDocumentReminder(id: $id, note: $note) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddDocumentReminderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteDocumentReminder($id: ID!) {\n    deleteDocumentReminder(id: $id)\n  }\n"): typeof import('./graphql').DeleteDocumentReminderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RecordDocumentPayment($id: ID!, $input: DocumentPaymentInput!) {\n    recordDocumentPayment(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').RecordDocumentPaymentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ReminderFields on Reminder {\n    before\n    at\n    days\n    anchor\n    ringtone\n  }\n"): typeof import('./graphql').ReminderFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AlarmRingFields on AlarmRing {\n    id\n    key\n    workspaceId\n    title\n    lines\n    path\n    linkLabel\n    ringtone\n    dueAt\n    ringingSince\n    nextAt\n    stoppedAt\n  }\n"): typeof import('./graphql').AlarmRingFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query AlarmRings {\n    alarmRings {\n      ...AlarmRingFields\n    }\n  }\n"): typeof import('./graphql').AlarmRingsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RingAlarm($input: AlarmRingInput!) {\n    ringAlarm(input: $input) {\n      ...AlarmRingFields\n    }\n  }\n"): typeof import('./graphql').RingAlarmDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SnoozeAlarmRing($key: String!) {\n    snoozeAlarmRing(key: $key) {\n      ...AlarmRingFields\n    }\n  }\n"): typeof import('./graphql').SnoozeAlarmRingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation StopAlarmRing($key: String!) {\n    stopAlarmRing(key: $key)\n  }\n"): typeof import('./graphql').StopAlarmRingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AlarmFields on Alarm {\n    id\n    label\n    note\n    type\n    startDate\n    time\n    recurrence\n    exceptions\n    minutes\n    projectId\n    taskId\n    enabled\n    lastFiredAt\n    createdAt\n  }\n"): typeof import('./graphql').AlarmFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Alarms {\n    alarms {\n      ...AlarmFields\n    }\n  }\n"): typeof import('./graphql').AlarmsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateAlarm($input: AlarmInput!) {\n    createAlarm(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateAlarmDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PatchAlarm($id: ID!, $input: AlarmPatch!) {\n    patchAlarm(id: $id, input: $input) {\n      ...AlarmFields\n    }\n  }\n"): typeof import('./graphql').PatchAlarmDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SplitAlarm($id: ID!, $date: Date!) {\n    splitAlarm(id: $id, date: $date) {\n      id\n    }\n  }\n"): typeof import('./graphql').SplitAlarmDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UndoAlarmSplit($id: ID!, $splitId: ID!, $date: Date!, $recurrence: JSON!, $exceptions: JSON!) {\n    undoAlarmSplit(id: $id, splitId: $splitId, date: $date, recurrence: $recurrence, exceptions: $exceptions) {\n      id\n    }\n  }\n"): typeof import('./graphql').UndoAlarmSplitDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteAlarm($id: ID!) {\n    deleteAlarm(id: $id)\n  }\n"): typeof import('./graphql').DeleteAlarmDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MarkAlarmFired($id: ID!, $at: DateTime!) {\n    markAlarmFired(id: $id, at: $at)\n  }\n"): typeof import('./graphql').MarkAlarmFiredDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PushConfig {\n    pushPublicKey\n    pushSubscriptions {\n      id\n      endpoint\n      label\n      createdAt\n      lastSuccessAt\n    }\n  }\n"): typeof import('./graphql').PushConfigDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RegisterPushSubscription($input: PushSubscriptionInput!) {\n    registerPushSubscription(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').RegisterPushSubscriptionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemovePushSubscription($id: ID!) {\n    removePushSubscription(id: $id)\n  }\n"): typeof import('./graphql').RemovePushSubscriptionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation TestPushSubscription($id: ID!) {\n    testPushSubscription(id: $id)\n  }\n"): typeof import('./graphql').TestPushSubscriptionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AccountUser on User {\n    id\n    username\n    email\n    pendingEmail\n    contributorId\n    ringSettings {\n      ringMinutes\n      loop\n      repeatMinutes\n      ringtone\n      outside\n    }\n  }\n"): typeof import('./graphql').AccountUserFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Me {\n    me {\n      ...AccountUser\n    }\n  }\n"): typeof import('./graphql').MeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Login($identifier: String!, $password: String!) {\n    login(identifier: $identifier, password: $password) {\n      ...AccountUser\n    }\n  }\n"): typeof import('./graphql').LoginDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Logout {\n    logout\n  }\n"): typeof import('./graphql').LogoutDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RequestPasswordReset($identifier: String!) {\n    requestPasswordReset(identifier: $identifier)\n  }\n"): typeof import('./graphql').RequestPasswordResetDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ResetPassword($token: String!, $password: String!) {\n    resetPassword(token: $token, password: $password)\n  }\n"): typeof import('./graphql').ResetPasswordDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ConfirmEmailChange($token: String!) {\n    confirmEmailChange(token: $token)\n  }\n"): typeof import('./graphql').ConfirmEmailChangeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ChangePassword($currentPassword: String!, $password: String!) {\n    changePassword(currentPassword: $currentPassword, password: $password)\n  }\n"): typeof import('./graphql').ChangePasswordDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateRingSettings($input: RingSettingsPatch!) {\n    updateRingSettings(input: $input) {\n      ...AccountUser\n    }\n  }\n"): typeof import('./graphql').UpdateRingSettingsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ChangeUsername($currentPassword: String!, $username: String!) {\n    changeUsername(currentPassword: $currentPassword, username: $username) {\n      ...AccountUser\n    }\n  }\n"): typeof import('./graphql').ChangeUsernameDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RequestEmailChange($currentPassword: String!, $email: String!) {\n    requestEmailChange(currentPassword: $currentPassword, email: $email) {\n      ...AccountUser\n    }\n  }\n"): typeof import('./graphql').RequestEmailChangeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CancelEmailChange {\n    cancelEmailChange {\n      ...AccountUser\n    }\n  }\n"): typeof import('./graphql').CancelEmailChangeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment CalendarEventOccurrenceFields on CalendarEventOccurrence {\n    key\n    eventId\n    occurrenceDate\n    modified\n    label\n    description\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    allDay\n    startDate\n    startTime\n    endDate\n    endTime\n    start\n    end\n    recurrence\n    seriesStartDate\n    seriesHours {\n      startTime\n      endTime\n      weekdayHours {\n        weekdays\n        startTime\n        endTime\n      }\n    }\n    reminders {\n      ...ReminderFields\n    }\n    travelBefore\n    travelAfter\n    projectId\n    calendarId\n    busy\n    archived\n    contributorIds\n    relationIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    categoryIds\n    taskIds\n    libraryDocumentIds\n    projectResourceIds\n    savedCountdownIds\n    routineLinks {\n      routineId\n      date\n      shownDate\n    }\n    calledOff\n    reason\n    postponedFrom {\n      eventId\n      date\n      label\n    }\n    postponedTo {\n      eventId\n      label\n      startDate\n      startTime\n    }\n    trackedSeconds\n    lastShownDate\n    firstShownDate\n    series {\n      label\n      description\n      location\n      locationLat\n      locationLon\n      links {\n        url\n        label\n      }\n      allDay\n      startDate\n      endDate\n      travelBefore\n      travelAfter\n    }\n  }\n"): typeof import('./graphql').CalendarEventOccurrenceFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CalendarEventExceptions($id: ID!) {\n    calendarEventExceptions(id: $id) {\n      date\n      to\n      reason\n      cancelled\n      calledOff\n      postponedTo\n      allDay\n      startDate\n      startTime\n      endDate\n      endTime\n      otherHours\n      label\n      changed\n    }\n  }\n"): typeof import('./graphql').CalendarEventExceptionsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment WorkScheduleFields on WorkSchedule {\n    id\n    archived\n    label\n    startDate\n    endDate\n    typeId\n    ephemeris\n    unavailable\n    cases\n    exceptions\n    reminders {\n      ...ReminderFields\n    }\n  }\n"): typeof import('./graphql').WorkScheduleFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query WorkSchedules {\n    workSchedules {\n      ...WorkScheduleFields\n    }\n    scheduleTypes {\n      id\n      archived\n      label\n      color\n      iconUrl\n      dayDisplay\n      dayBar\n      monthDisplay\n      ephemeris\n      unavailable\n      budgetContext\n      sharedContext\n      position\n      subscriberCount\n    }\n    defaultScheduleKind {\n      label\n      color\n      dayDisplay\n      dayBar\n      monthDisplay\n    }\n    birthdayLook {\n      shown\n      color\n    }\n  }\n"): typeof import('./graphql').WorkSchedulesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ForeignScheduleKinds {\n    foreignScheduleKinds {\n      workspaceId\n      workspaceLabel\n      typeId\n      label\n      color\n      sourceColor\n      dayDisplay\n      dayBar\n      monthDisplay\n      customized\n      scheduleCount\n      subscribed\n      archived\n      ephemeris\n      unavailable\n    }\n  }\n"): typeof import('./graphql').ForeignScheduleKindsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SubscribedWorkSchedules {\n    subscribedWorkSchedules {\n      id\n      archived\n      kindArchived\n      label\n      startDate\n      endDate\n      cases\n      exceptions\n      typeLabel\n      typeId\n      ephemeris\n      color\n      dayDisplay\n      dayBar\n      monthDisplay\n      unavailable\n      workspaceId\n      workspaceLabel\n    }\n  }\n"): typeof import('./graphql').SubscribedWorkSchedulesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query OtherWorkspaceSchedules {\n    otherWorkspaceSchedules {\n      id\n      archived\n      label\n      startDate\n      endDate\n      cases\n      exceptions\n      typeId\n      ephemeris\n      unavailable\n      workspaceId\n      workspaceLabel\n    }\n  }\n"): typeof import('./graphql').OtherWorkspaceSchedulesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateScheduleType($input: ScheduleTypeInput!) {\n    createScheduleType(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateScheduleTypeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateScheduleType($id: ID!, $input: ScheduleTypePatch!, $confirmLoss: Boolean) {\n    updateScheduleType(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateScheduleTypeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteScheduleType($id: ID!, $confirmLoss: Boolean) {\n    deleteScheduleType(id: $id, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').DeleteScheduleTypeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {\n    subscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId) {\n      typeId\n      workspaceId\n    }\n  }\n"): typeof import('./graphql').SubscribeScheduleKindDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveDefaultScheduleKind($input: DefaultScheduleKindPatch!) {\n    saveDefaultScheduleKind(input: $input) {\n      label\n    }\n  }\n"): typeof import('./graphql').SaveDefaultScheduleKindDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveBirthdayLook($input: BirthdayLookPatch!) {\n    saveBirthdayLook(input: $input) {\n      shown\n    }\n  }\n"): typeof import('./graphql').SaveBirthdayLookDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetScheduleSubscriptionLook($workspaceId: ID!, $typeId: ID, $input: ScheduleSubscriptionLookInput!) {\n    setScheduleSubscriptionLook(workspaceId: $workspaceId, typeId: $typeId, input: $input)\n  }\n"): typeof import('./graphql').SetScheduleSubscriptionLookDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetScheduleSubscriptionUnavailable($workspaceId: ID!, $typeId: ID, $unavailable: Boolean!, $confirmLoss: Boolean) {\n    setScheduleSubscriptionUnavailable(workspaceId: $workspaceId, typeId: $typeId, unavailable: $unavailable, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').SetScheduleSubscriptionUnavailableDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UnsubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {\n    unsubscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId)\n  }\n"): typeof import('./graphql').UnsubscribeScheduleKindDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateWorkSchedule($input: WorkScheduleInput!, $confirmLoss: Boolean, $copyOf: ID) {\n    createWorkSchedule(input: $input, confirmLoss: $confirmLoss, copyOf: $copyOf) {\n      ...WorkScheduleFields\n    }\n  }\n"): typeof import('./graphql').CreateWorkScheduleDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateWorkSchedule($id: ID!, $input: WorkSchedulePatch!, $confirmLoss: Boolean) {\n    updateWorkSchedule(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...WorkScheduleFields\n    }\n  }\n"): typeof import('./graphql').UpdateWorkScheduleDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetWorkScheduleEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {\n    setWorkScheduleEphemeris(id: $id, ephemeris: $ephemeris, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').SetWorkScheduleEphemerisDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetScheduleTypeEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {\n    setScheduleTypeEphemeris(id: $id, ephemeris: $ephemeris, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').SetScheduleTypeEphemerisDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteWorkSchedule($id: ID!, $confirmLoss: Boolean) {\n    deleteWorkSchedule(id: $id, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').DeleteWorkScheduleDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetCalendarEventCalledOff($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date, $calledOff: Boolean!, $confirmLoss: Boolean) {\n    setCalendarEventCalledOff(id: $id, scope: $scope, occurrenceDate: $occurrenceDate, calledOff: $calledOff, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').SetCalendarEventCalledOffDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PostponeCalendarEvent($id: ID!, $occurrenceDate: Date, $input: CalendarEventInput!) {\n    postponeCalendarEvent(id: $id, occurrenceDate: $occurrenceDate, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').PostponeCalendarEventDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CalendarEvents($from: Date!, $to: Date!) {\n    calendarEvents(from: $from, to: $to) {\n      ...CalendarEventOccurrenceFields\n    }\n    calendars {\n      id\n      archived\n    }\n  }\n"): typeof import('./graphql').CalendarEventsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Calendars {\n    calendars {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n      subscriberCount\n    }\n    calendarSubscriptions {\n      id\n      calendarId\n      label\n      color\n      workspace {\n        id\n        label\n        kind\n      }\n    }\n  }\n"): typeof import('./graphql').CalendarsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SubscribableCalendars {\n    subscribableCalendars {\n      id\n      label\n      color\n      subscribed\n      workspace {\n        id\n        label\n        kind\n      }\n    }\n  }\n"): typeof import('./graphql').SubscribableCalendarsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SubscribedCalendarEvents($from: Date!, $to: Date!) {\n    subscribedCalendarEvents(from: $from, to: $to) {\n      ...CalendarEventOccurrenceFields\n    }\n  }\n"): typeof import('./graphql').SubscribedCalendarEventsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateCalendar($input: LabelColorInput!) {\n    createCalendar(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateCalendarDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateCalendar($id: ID!, $input: LabelColorPatch!) {\n    updateCalendar(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateCalendarDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteCalendar($id: ID!) {\n    deleteCalendar(id: $id)\n  }\n"): typeof import('./graphql').DeleteCalendarDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SubscribeCalendar($calendarId: ID!) {\n    subscribeCalendar(calendarId: $calendarId) {\n      id\n    }\n  }\n"): typeof import('./graphql').SubscribeCalendarDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UnsubscribeCalendar($calendarId: ID!) {\n    unsubscribeCalendar(calendarId: $calendarId)\n  }\n"): typeof import('./graphql').UnsubscribeCalendarDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateCalendarEvent($input: CalendarEventInput!, $written: [CalendarEventExceptionWritten!], $copyOf: ID) {\n    createCalendarEvent(input: $input, written: $written, copyOf: $copyOf) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateCalendarEventDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateCalendarEvent($id: ID!, $input: CalendarEventInput!, $scope: CalendarEventScope!, $occurrenceDate: Date, $confirmLoss: Boolean, $movedRule: JSON, $exceptions: CalendarEventExceptionsChange) {\n    updateCalendarEvent(id: $id, input: $input, scope: $scope, occurrenceDate: $occurrenceDate, confirmLoss: $confirmLoss, movedRule: $movedRule, exceptions: $exceptions) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateCalendarEventDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteCalendarEvent($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date) {\n    deleteCalendarEvent(id: $id, scope: $scope, occurrenceDate: $occurrenceDate)\n  }\n"): typeof import('./graphql').DeleteCalendarEventDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PatchCalendarEvent($id: ID!, $input: CalendarEventPatch!, $confirmLoss: Boolean) {\n    patchCalendarEvent(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...CalendarEventOccurrenceFields\n    }\n  }\n"): typeof import('./graphql').PatchCalendarEventDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Birthdays {\n    birthdays(archived: true) {\n      id\n      contributorId\n      relationId\n      name\n      birthDate\n      archived\n      aliases\n      reminders {\n        ...ReminderFields\n      }\n    }\n  }\n"): typeof import('./graphql').BirthdaysDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query BirthdayPersonNames {\n    birthdayPersonNames {\n      id\n      name\n      archived\n    }\n  }\n"): typeof import('./graphql').BirthdayPersonNamesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment CategoryFields on Category {\n    id\n    archived\n    label\n    color\n    iconUrl\n    parentId\n    position\n    forEvents\n    forTasks\n    forRoutines\n    forProjects\n    forLists\n    forTreasury\n    forShopping\n  }\n"): typeof import('./graphql').CategoryFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Categories {\n    categories {\n      ...CategoryFields\n    }\n  }\n"): typeof import('./graphql').CategoriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateCategory($input: CategoryInput!, $usage: CategoryUsage) {\n    createCategory(input: $input, usage: $usage) {\n      id\n      label\n    }\n  }\n"): typeof import('./graphql').CreateCategoryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateCategory($id: ID!, $input: CategoryPatch!) {\n    updateCategory(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateCategoryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RestoreCategoryUsage($usage: CategoryUsage!, $ids: [ID!]!) {\n    restoreCategoryUsage(usage: $usage, ids: $ids)\n  }\n"): typeof import('./graphql').RestoreCategoryUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveCategory($id: ID!, $parentId: ID, $index: Int) {\n    moveCategory(id: $id, parentId: $parentId, index: $index)\n  }\n"): typeof import('./graphql').MoveCategoryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CategoryUses($id: ID!) {\n    categoryUses(id: $id) {\n      events\n      tasks\n      routines\n      projects\n      lists\n      treasuryEntries\n      treasuryLines\n      treasuryBudgets\n      budgetsDeleted\n      invoiceSettings\n      products\n      shoppingItems\n      subCategories\n    }\n  }\n"): typeof import('./graphql').CategoryUsesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteCategory($id: ID!) {\n    deleteCategory(id: $id)\n  }\n"): typeof import('./graphql').DeleteCategoryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MergeCategories($fromId: ID!, $intoId: ID!) {\n    mergeCategories(fromId: $fromId, intoId: $intoId) {\n      id\n    }\n  }\n"): typeof import('./graphql').MergeCategoriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Comments($target: CommentTarget!, $id: String!, $occurrenceDate: Date) {\n    comments(target: $target, id: $id, occurrenceDate: $occurrenceDate) {\n      id\n      body\n      createdAt\n      githubAuthor\n    }\n  }\n"): typeof import('./graphql').CommentsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CommentCounts($target: CommentTarget!, $ids: [String!]!) {\n    commentCounts(target: $target, ids: $ids) {\n      id\n      count\n    }\n  }\n"): typeof import('./graphql').CommentCountsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddComment($target: CommentTarget!, $id: String!, $body: String!, $occurrenceDate: Date, $mail: MailLocationInput, $mailCopyId: ID) {\n    addComment(target: $target, id: $id, body: $body, occurrenceDate: $occurrenceDate, mail: $mail, mailCopyId: $mailCopyId) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddCommentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateComment($id: ID!, $body: String!) {\n    updateComment(id: $id, body: $body) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateCommentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteComment($id: ID!) {\n    deleteComment(id: $id)\n  }\n"): typeof import('./graphql').DeleteCommentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment DeadTimeFields on DeadTime {\n    label\n    minutes\n    ringtone\n  }\n"): typeof import('./graphql').DeadTimeFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment CountdownFields on Countdown {\n    id\n    label\n    durationSeconds\n    endsAt\n    remainingSeconds\n    ringtone\n    workspaceId\n    taskId\n    routineId\n    eventId\n    listId\n    occurrenceDate\n    subject\n    path\n    linkLabel\n    createdAt\n  }\n"): typeof import('./graphql').CountdownFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Countdowns {\n    countdowns {\n      ...CountdownFields\n    }\n  }\n"): typeof import('./graphql').CountdownsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation StartCountdown($input: CountdownInput!) {\n    startCountdown(input: $input) {\n      ...CountdownFields\n    }\n  }\n"): typeof import('./graphql').StartCountdownDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetCountdownPaused($id: ID!, $paused: Boolean!) {\n    setCountdownPaused(id: $id, paused: $paused) {\n      id\n    }\n  }\n"): typeof import('./graphql').SetCountdownPausedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ExtendCountdown($id: ID!, $minutes: Int!) {\n    extendCountdown(id: $id, minutes: $minutes) {\n      id\n    }\n  }\n"): typeof import('./graphql').ExtendCountdownDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RingCountdown($id: ID!) {\n    ringCountdown(id: $id)\n  }\n"): typeof import('./graphql').RingCountdownDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CancelCountdown($id: ID!) {\n    cancelCountdown(id: $id)\n  }\n"): typeof import('./graphql').CancelCountdownDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SavedCountdownFields on SavedCountdown {\n    id\n    label\n    color\n    iconUrl\n    position\n    archived\n    minutes\n    ringtone\n  }\n"): typeof import('./graphql').SavedCountdownFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SavedCountdowns {\n    savedCountdowns {\n      ...SavedCountdownFields\n    }\n  }\n"): typeof import('./graphql').SavedCountdownsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateSavedCountdown($input: SavedCountdownInput!) {\n    createSavedCountdown(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateSavedCountdownDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateSavedCountdown($id: ID!, $input: SavedCountdownPatch!) {\n    updateSavedCountdown(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateSavedCountdownDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteSavedCountdown($id: ID!) {\n    deleteSavedCountdown(id: $id)\n  }\n"): typeof import('./graphql').DeleteSavedCountdownDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetSavedCountdownLinks($target: SavedCountdownTarget!, $id: ID!, $savedCountdownIds: [ID!]!) {\n    setSavedCountdownLinks(target: $target, id: $id, savedCountdownIds: $savedCountdownIds)\n  }\n"): typeof import('./graphql').SetSavedCountdownLinksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SprintTaskStatuses($today: Date!) {\n    sprintTaskStatuses(today: $today) {\n      sprintId\n      taskId\n      statusId\n      closed\n    }\n  }\n"): typeof import('./graphql').SprintTaskStatusesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment DashboardChartFields on DashboardChart {\n    id\n    dashboardId\n    label\n    config\n    wide\n    position\n  }\n"): typeof import('./graphql').DashboardChartFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Dashboards($section: DashboardSection!, $projectId: ID) {\n    dashboards(section: $section, projectId: $projectId) {\n      id\n      projectId\n      section\n      archived\n      label\n      position\n      charts {\n        ...DashboardChartFields\n      }\n    }\n  }\n"): typeof import('./graphql').DashboardsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDashboard($label: String!, $projectId: ID, $section: DashboardSection!) {\n    createDashboard(label: $label, projectId: $projectId, section: $section) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateDashboardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RenameDashboard($id: ID!, $label: String!) {\n    renameDashboard(id: $id, label: $label) {\n      id\n    }\n  }\n"): typeof import('./graphql').RenameDashboardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteDashboard($id: ID!) {\n    deleteDashboard(id: $id)\n  }\n"): typeof import('./graphql').DeleteDashboardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveDashboard($id: ID!, $index: Int!) {\n    moveDashboard(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveDashboardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDashboardChart($dashboardId: ID!, $input: DashboardChartInput!) {\n    createDashboardChart(dashboardId: $dashboardId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateDashboardChartDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateDashboardChart($id: ID!, $input: DashboardChartPatch!) {\n    updateDashboardChart(id: $id, input: $input) {\n      ...DashboardChartFields\n    }\n  }\n"): typeof import('./graphql').UpdateDashboardChartDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateDashboardChart($id: ID!) {\n    duplicateDashboardChart(id: $id) {\n      ...DashboardChartFields\n    }\n  }\n"): typeof import('./graphql').DuplicateDashboardChartDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation TransferDashboardChart($id: ID!, $dashboardId: ID, $projectId: ID) {\n    transferDashboardChart(id: $id, dashboardId: $dashboardId, projectId: $projectId) {\n      id\n    }\n  }\n"): typeof import('./graphql').TransferDashboardChartDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteDashboardChart($id: ID!) {\n    deleteDashboardChart(id: $id)\n  }\n"): typeof import('./graphql').DeleteDashboardChartDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveDashboardChart($id: ID!, $index: Int!) {\n    moveDashboardChart(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveDashboardChartDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment LinkedDocumentFields on LinkedDocument {\n    id\n    source\n    kind\n    label\n    url\n    projectId\n    place\n  }\n"): typeof import('./graphql').LinkedDocumentFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query DocumentOptions {\n    documentOptions {\n      ...LinkedDocumentFields\n    }\n  }\n"): typeof import('./graphql').DocumentOptionsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Places {\n    places {\n      id\n      archived\n      label\n      address\n      parentId\n      lat\n      lon\n      path\n      color\n      iconUrl\n      position\n    }\n  }\n"): typeof import('./graphql').PlacesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SearchAddresses($text: String!, $near: GeoPointInput) {\n    searchAddresses(text: $text, near: $near) {\n      address\n      label\n      lat\n      lon\n    }\n  }\n"): typeof import('./graphql').SearchAddressesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ReverseAddress($point: GeoPointInput!) {\n    reverseAddress(point: $point) {\n      address\n      label\n      lat\n      lon\n    }\n  }\n"): typeof import('./graphql').ReverseAddressDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TravelTime($from: GeoPointInput!, $to: GeoPointInput!, $mode: TravelMode!) {\n    travelTime(from: $from, to: $to, mode: $mode) {\n      seconds\n      meters\n    }\n  }\n"): typeof import('./graphql').TravelTimeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SavePlace($id: ID, $input: PlaceInput!) {\n    savePlace(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').SavePlaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdatePlace($id: ID!, $input: PlacePatch!) {\n    updatePlace(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdatePlaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MovePlace($id: ID!, $parentId: ID, $index: Int!) {\n    movePlace(id: $id, parentId: $parentId, index: $index)\n  }\n"): typeof import('./graphql').MovePlaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeletePlace($id: ID!) {\n    deletePlace(id: $id)\n  }\n"): typeof import('./graphql').DeletePlaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query GithubLogin {\n    githubLogin\n  }\n"): typeof import('./graphql').GithubLoginDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query GithubContributors {\n    githubContributors {\n      id\n      name\n      githubLogin\n    }\n  }\n"): typeof import('./graphql').GithubContributorsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query GithubPendingCommentDeletions {\n    githubPendingCommentDeletions {\n      count\n      oldestAt\n      lastError\n      attempts\n    }\n  }\n"): typeof import('./graphql').GithubPendingCommentDeletionsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query GithubBoard($url: String!) {\n    githubBoard(url: $url) {\n      id\n      title\n      url\n      fields {\n        id\n        name\n        dataType\n        iterationCount\n        issueField\n        options {\n          id\n          name\n        }\n      }\n      issueTypes {\n        id\n        name\n      }\n    }\n  }\n"): typeof import('./graphql').GithubBoardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment GithubLinkFields on GithubProjectLink {\n    id\n    projectId\n    url\n    label\n    statusFieldId\n    priorityFieldId\n    iterationFieldId\n    startFieldId\n    endFieldId\n    effortFieldId\n    deadlineFieldId\n    timeSpentFieldId\n    typeSource\n    typeFieldId\n    statusOptions\n    priorityOptions\n    typeOptions\n    syncAssignees\n    syncLabels\n    repositoryName\n    pushExisting\n    writeIterations\n    iterationWriteRefusal\n    enabled\n    lastSyncAt\n    lastSyncError\n    lastSyncSummary\n    iterationWriteError\n    linkedTaskCount\n  }\n"): typeof import('./graphql').GithubLinkFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query GithubProjectLink($projectId: ID!) {\n    githubProjectLink(projectId: $projectId) {\n      ...GithubLinkFields\n    }\n  }\n"): typeof import('./graphql').GithubProjectLinkDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetGithubToken($token: String!) {\n    setGithubToken(token: $token)\n  }\n"): typeof import('./graphql').SetGithubTokenDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveGithubToken {\n    removeGithubToken\n  }\n"): typeof import('./graphql').RemoveGithubTokenDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveGithubLink($projectId: ID!, $input: GithubLinkInput!) {\n    saveGithubLink(projectId: $projectId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').SaveGithubLinkDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateGithubLink($projectId: ID!, $input: GithubLinkPatch!) {\n    updateGithubLink(projectId: $projectId, input: $input) {\n      ...GithubLinkFields\n    }\n  }\n"): typeof import('./graphql').UpdateGithubLinkDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ResumeGithubIterations($projectId: ID!) {\n    resumeGithubIterations(projectId: $projectId)\n  }\n"): typeof import('./graphql').ResumeGithubIterationsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UnlinkGithubProject($projectId: ID!) {\n    unlinkGithubProject(projectId: $projectId)\n  }\n"): typeof import('./graphql').UnlinkGithubProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SyncGithubProject($projectId: ID!) {\n    syncGithubProject(projectId: $projectId) {\n      pulledNew\n      pushedNew\n      pulled\n      pushed\n      unlinked\n      failed\n      sprints\n      sprintsPushed\n      sprintsSkipped\n      sprintsBlocked\n      sprintsUnpaired\n      renumbered\n      comments\n    }\n  }\n"): typeof import('./graphql').SyncGithubProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SendTasksToGithub($ids: [ID!]!) {\n    sendTasksToGithub(ids: $ids) {\n      sent\n      errors\n    }\n  }\n"): typeof import('./graphql').SendTasksToGithubDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetContributorGithubLogin($id: ID!, $login: String) {\n    setContributorGithubLogin(id: $id, login: $login)\n  }\n"): typeof import('./graphql').SetContributorGithubLoginDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Library {\n    documentFolders {\n      id\n      name\n      parentId\n    }\n    libraryDocuments {\n      id\n      folderId\n      kind\n      title\n      note\n      url\n      fileName\n      mimeType\n      size\n      updatedAt\n    }\n  }\n"): typeof import('./graphql').LibraryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDocumentFolder($name: String!, $parentId: ID) {\n    createDocumentFolder(name: $name, parentId: $parentId)\n  }\n"): typeof import('./graphql').CreateDocumentFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RenameDocumentFolder($id: ID!, $name: String!) {\n    renameDocumentFolder(id: $id, name: $name)\n  }\n"): typeof import('./graphql').RenameDocumentFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveDocumentFolder($id: ID!, $parentId: ID) {\n    moveDocumentFolder(id: $id, parentId: $parentId)\n  }\n"): typeof import('./graphql').MoveDocumentFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteDocumentFolder($id: ID!) {\n    deleteDocumentFolder(id: $id)\n  }\n"): typeof import('./graphql').DeleteDocumentFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddLibraryFiles($folderId: ID, $files: [File!]!) {\n    addLibraryFiles(folderId: $folderId, files: $files)\n  }\n"): typeof import('./graphql').AddLibraryFilesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddLibraryLink($folderId: ID, $title: String!, $url: String!, $note: String) {\n    addLibraryLink(folderId: $folderId, title: $title, url: $url, note: $note)\n  }\n"): typeof import('./graphql').AddLibraryLinkDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateLibraryDocument($id: ID!, $title: String!, $url: String, $note: String, $file: File) {\n    updateLibraryDocument(id: $id, title: $title, url: $url, note: $note, file: $file)\n  }\n"): typeof import('./graphql').UpdateLibraryDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveLibraryDocuments($ids: [ID!]!, $folderId: ID) {\n    moveLibraryDocuments(ids: $ids, folderId: $folderId)\n  }\n"): typeof import('./graphql').MoveLibraryDocumentsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ReorderDocumentFolder($id: ID!, $parentId: ID, $index: Int!) {\n    reorderDocumentFolder(id: $id, parentId: $parentId, index: $index)\n  }\n"): typeof import('./graphql').ReorderDocumentFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ReorderLibraryDocument($id: ID!, $folderId: ID, $index: Int!) {\n    reorderLibraryDocument(id: $id, folderId: $folderId, index: $index)\n  }\n"): typeof import('./graphql').ReorderLibraryDocumentDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteLibraryDocuments($ids: [ID!]!) {\n    deleteLibraryDocuments(ids: $ids)\n  }\n"): typeof import('./graphql').DeleteLibraryDocumentsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Lists($projectId: ID) {\n    lists(projectId: $projectId) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      position\n      createdAt\n      updatedAt\n      usedBy\n      containedBy\n      items {\n        id\n        productId\n        childListId\n        multiplier\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        storeId\n        url\n        perishable\n        storageId\n        memberIds\n        relationIds\n        optional\n        position\n      }\n    }\n  }\n"): typeof import('./graphql').ListsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query List($id: ID!) {\n    list(id: $id) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      savedCountdownIds\n      usedBy\n      containedBy\n      updatedAt\n      items {\n        id\n        productId\n        childListId\n        multiplier\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        storeId\n        url\n        perishable\n        storageId\n        memberIds\n        relationIds\n        optional\n        position\n      }\n    }\n  }\n"): typeof import('./graphql').ListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ListLinks($routineId: ID, $eventId: ID, $taskId: ID) {\n    listLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId) {\n      id\n      listId\n      multiplier\n    }\n  }\n"): typeof import('./graphql').ListLinksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Checklist($routineId: ID, $eventId: ID, $taskId: ID, $occurrenceDate: Date) {\n    checklist(routineId: $routineId, eventId: $eventId, taskId: $taskId, occurrenceDate: $occurrenceDate) {\n      id\n      routineId\n      eventId\n      taskId\n      occurrenceDate\n      items {\n        id\n        productId\n        label\n        categoryId\n        quantity\n        unitId\n        unit\n        note\n        consumable\n        checkedAt\n        position\n        sources {\n          id\n          listId\n          label\n          quantity\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').ChecklistDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateList($input: ListInput!, $draft: Boolean) {\n    createList(input: $input, draft: $draft) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateList($id: ID!, $input: ListPatch!) {\n    updateList(id: $id, input: $input) {\n      id\n      archived\n      draft\n      label\n      color\n      iconUrl\n      note\n      portions\n      projectId\n      categoryIds\n      updatedAt\n    }\n  }\n"): typeof import('./graphql').UpdateListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddListItem($listId: ID!, $input: ListItemInput!) {\n    addListItem(listId: $listId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddListItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddListProducts($listId: ID!, $productIds: [ID!]!) {\n    addListProducts(listId: $listId, productIds: $productIds) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddListProductsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddListChild($listId: ID!, $childListId: ID!, $multiplier: Float!) {\n    addListChild(listId: $listId, childListId: $childListId, multiplier: $multiplier) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddListChildDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetListChildMultiplier($id: ID!, $multiplier: Float!) {\n    setListChildMultiplier(id: $id, multiplier: $multiplier)\n  }\n"): typeof import('./graphql').SetListChildMultiplierDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateListItem($id: ID!, $input: ListItemPatch!) {\n    updateListItem(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateListItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteListItems($ids: [ID!]!) {\n    deleteListItems(ids: $ids)\n  }\n"): typeof import('./graphql').DeleteListItemsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UseList($id: ID!, $multiplier: Float!) {\n    useList(id: $id, multiplier: $multiplier) {\n      taken\n      short\n    }\n  }\n"): typeof import('./graphql').UseListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateList($id: ID!) {\n    duplicateList(id: $id) {\n      id\n    }\n  }\n"): typeof import('./graphql').DuplicateListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteList($id: ID!) {\n    deleteList(id: $id)\n  }\n"): typeof import('./graphql').DeleteListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddListToShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!, $multiplier: Float!) {\n    addListToShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId, multiplier: $multiplier) {\n      added\n      covered\n    }\n  }\n"): typeof import('./graphql').AddListToShoppingListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveListFromShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!) {\n    removeListFromShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId)\n  }\n"): typeof import('./graphql').RemoveListFromShoppingListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetListLinks($routineId: ID, $eventId: ID, $taskId: ID, $links: [ListLinkInput!]!) {\n    setListLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId, links: $links)\n  }\n"): typeof import('./graphql').SetListLinksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ResetChecklist($id: ID!) {\n    resetChecklist(id: $id) {\n      id\n    }\n  }\n"): typeof import('./graphql').ResetChecklistDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddListToChecklist($id: ID!, $listId: ID!, $multiplier: Float!) {\n    addListToChecklist(id: $id, listId: $listId, multiplier: $multiplier)\n  }\n"): typeof import('./graphql').AddListToChecklistDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddChecklistItem($checklistId: ID!, $input: ListItemInput!) {\n    addChecklistItem(checklistId: $checklistId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddChecklistItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateChecklistItem($id: ID!, $input: ListItemPatch!) {\n    updateChecklistItem(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateChecklistItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetChecklistItemsChecked($ids: [ID!]!, $checked: Boolean!) {\n    setChecklistItemsChecked(ids: $ids, checked: $checked)\n  }\n"): typeof import('./graphql').SetChecklistItemsCheckedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteChecklistItem($id: ID!) {\n    deleteChecklistItem(id: $id)\n  }\n"): typeof import('./graphql').DeleteChecklistItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment MailAccountFields on MailAccount {\n    id\n    archived\n    label\n    email\n    displayName\n    imapHost\n    imapPort\n    imapSecure\n    imapUser\n    smtpHost\n    smtpPort\n    smtpSecure\n    smtpUser\n    saveSent\n    signature\n  }\n"): typeof import('./graphql').MailAccountFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment MailViewFields on MailView {\n    accountId\n    folder\n    uid\n    labelIds\n    done\n    messageId\n    inReplyTo\n    references\n    subject\n    from {\n      name\n      address\n    }\n    to {\n      name\n      address\n    }\n    cc {\n      name\n      address\n    }\n    replyTo {\n      name\n      address\n    }\n    date\n    html\n    text\n    attachments {\n      index\n      filename\n      contentType\n      size\n      inline\n    }\n    linkedProjectIds\n  }\n"): typeof import('./graphql').MailViewFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment LinkedMailFields on LinkedMail {\n    id\n    projectId\n    accountId\n    messageId\n    inReplyTo\n    references\n    subject\n    from {\n      name\n      address\n    }\n    to {\n      name\n      address\n    }\n    cc {\n      name\n      address\n    }\n    date\n    html\n    text\n    sent\n    attachments {\n      id\n      filename\n      size\n      inline\n      url\n    }\n  }\n"): typeof import('./graphql').LinkedMailFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailAccounts {\n    mailAccounts {\n      ...MailAccountFields\n    }\n  }\n"): typeof import('./graphql').MailAccountsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailFolders($accountId: ID!) {\n    mailFolders(accountId: $accountId) {\n      path\n      name\n      specialUse\n      unseen\n      depth\n      parent\n      todo\n    }\n  }\n"): typeof import('./graphql').MailFoldersDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailMessages($accountId: ID!, $folder: String!, $page: Int!, $search: String, $unread: Boolean, $state: String, $sort: String, $ascending: Boolean) {\n    mailMessages(accountId: $accountId, folder: $folder, page: $page, search: $search, unread: $unread, state: $state, sort: $sort, ascending: $ascending) {\n      total\n      pageSize\n      messages {\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n"): typeof import('./graphql').MailMessagesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailMessage($accountId: ID!, $folder: String!, $uid: Int!) {\n    mailMessage(accountId: $accountId, folder: $folder, uid: $uid) {\n      ...MailViewFields\n    }\n  }\n"): typeof import('./graphql').MailMessageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query UnreadMailCount {\n    unreadMailCount\n  }\n"): typeof import('./graphql').UnreadMailCountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TodoMailCount {\n    todoMailCount\n  }\n"): typeof import('./graphql').TodoMailCountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ProjectMails($projectId: ID!) {\n    projectMails(projectId: $projectId) {\n      ...LinkedMailFields\n    }\n  }\n"): typeof import('./graphql').ProjectMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query KeptProjectMails($projectId: ID!) {\n    keptProjectMails(projectId: $projectId)\n  }\n"): typeof import('./graphql').KeptProjectMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation TestMailAccount($input: MailAccountInput!, $id: ID) {\n    testMailAccount(input: $input, id: $id)\n  }\n"): typeof import('./graphql').TestMailAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateMailAccount($input: MailAccountInput!) {\n    createMailAccount(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateMailAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateMailAccount($id: ID!, $input: MailAccountPatch!) {\n    updateMailAccount(id: $id, input: $input) {\n      ...MailAccountFields\n    }\n  }\n"): typeof import('./graphql').UpdateMailAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetMailSignature($id: ID!, $signature: String!) {\n    setMailSignature(id: $id, signature: $signature) {\n      ...MailAccountFields\n    }\n  }\n"): typeof import('./graphql').SetMailSignatureDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteMailAccount($id: ID!) {\n    deleteMailAccount(id: $id)\n  }\n"): typeof import('./graphql').DeleteMailAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveMailAccount($id: ID!, $index: Int!) {\n    moveMailAccount(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveMailAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetMailSeen($accountId: ID!, $folder: String!, $uids: [Int!]!, $seen: Boolean!) {\n    setMailSeen(accountId: $accountId, folder: $folder, uids: $uids, seen: $seen)\n  }\n"): typeof import('./graphql').SetMailSeenDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteMails($accountId: ID!, $folder: String!, $uids: [Int!]!) {\n    deleteMails(accountId: $accountId, folder: $folder, uids: $uids) {\n      count\n      uids\n      uidValidity\n      messageIds\n    }\n  }\n"): typeof import('./graphql').DeleteMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RestoreMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $uidValidity: String, $messageIds: [String!]!) {\n    restoreMails(accountId: $accountId, folder: $folder, uids: $uids, uidValidity: $uidValidity, messageIds: $messageIds)\n  }\n"): typeof import('./graphql').RestoreMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailDeletion($accountId: ID!, $folder: String!, $uids: [Int!]!) {\n    mailDeletion(accountId: $accountId, folder: $folder, uids: $uids) {\n      forGood\n      lostComments\n    }\n  }\n"): typeof import('./graphql').MailDeletionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailFolderLostComments($accountId: ID!, $path: String!) {\n    mailFolderLostComments(accountId: $accountId, path: $path)\n  }\n"): typeof import('./graphql').MailFolderLostCommentsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation LinkMail($accountId: ID!, $folder: String!, $uid: Int!, $projectId: ID!) {\n    linkMail(accountId: $accountId, folder: $folder, uid: $uid, projectId: $projectId) {\n      id\n    }\n  }\n"): typeof import('./graphql').LinkMailDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UnlinkMail($id: ID!) {\n    unlinkMail(id: $id)\n  }\n"): typeof import('./graphql').UnlinkMailDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailDraft($accountId: ID!, $folder: String!, $uid: Int!) {\n    mailDraft(accountId: $accountId, folder: $folder, uid: $uid) {\n      accountId\n      folder\n      uid\n      to {\n        address\n      }\n      cc {\n        address\n      }\n      bcc {\n        address\n      }\n      subject\n      html\n      text\n      inReplyTo\n      references\n      projectId\n      attachments {\n        index\n        filename\n        size\n        inline\n      }\n    }\n  }\n"): typeof import('./graphql').MailDraftDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveMailDraft($input: SaveMailDraftInput!) {\n    saveMailDraft(input: $input) {\n      accountId\n      folder\n      uid\n      attachments {\n        index\n        filename\n        size\n        inline\n      }\n    }\n  }\n"): typeof import('./graphql').SaveMailDraftDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteMailDraft($location: MailLocationInput!) {\n    deleteMailDraft(location: $location)\n  }\n"): typeof import('./graphql').DeleteMailDraftDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SendMail($input: SendMailInput!) {\n    sendMail(input: $input)\n  }\n"): typeof import('./graphql').SendMailDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailLabels {\n    mailLabels {\n      ...MailLabelFields\n    }\n  }\n"): typeof import('./graphql').MailLabelsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment MailLabelFields on MailLabel {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n"): typeof import('./graphql').MailLabelFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ScheduledMails {\n    scheduledMails {\n      id\n      accountId\n      sendAt\n      subject\n      to\n      status\n      error\n    }\n  }\n"): typeof import('./graphql').ScheduledMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MarkMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $labelId: ID, $on: Boolean, $done: Boolean) {\n    markMails(accountId: $accountId, folder: $folder, uids: $uids, labelId: $labelId, on: $on, done: $done)\n  }\n"): typeof import('./graphql').MarkMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ReportMailSpam($accountId: ID!, $folder: String!, $uids: [Int!]!, $spam: Boolean!) {\n    reportMailSpam(accountId: $accountId, folder: $folder, uids: $uids, spam: $spam)\n  }\n"): typeof import('./graphql').ReportMailSpamDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $target: String!) {\n    moveMails(accountId: $accountId, folder: $folder, uids: $uids, target: $target)\n  }\n"): typeof import('./graphql').MoveMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateMailFolder($accountId: ID!, $parent: String, $name: String!) {\n    createMailFolder(accountId: $accountId, parent: $parent, name: $name)\n  }\n"): typeof import('./graphql').CreateMailFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RenameMailFolder($accountId: ID!, $path: String!, $name: String!) {\n    renameMailFolder(accountId: $accountId, path: $path, name: $name)\n  }\n"): typeof import('./graphql').RenameMailFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteMailFolder($accountId: ID!, $path: String!) {\n    deleteMailFolder(accountId: $accountId, path: $path)\n  }\n"): typeof import('./graphql').DeleteMailFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateMailLabel($input: LabelColorInput!) {\n    createMailLabel(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateMailLabelDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateMailLabel($id: ID!, $input: LabelColorPatch!) {\n    updateMailLabel(id: $id, input: $input) {\n      ...MailLabelFields\n    }\n  }\n"): typeof import('./graphql').UpdateMailLabelDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteMailLabel($id: ID!) {\n    deleteMailLabel(id: $id)\n  }\n"): typeof import('./graphql').DeleteMailLabelDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ScheduleMail($input: SendMailInput!, $sendAt: DateTime!) {\n    scheduleMail(input: $input, sendAt: $sendAt) {\n      id\n    }\n  }\n"): typeof import('./graphql').ScheduleMailDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SendScheduledMail($id: ID!) {\n    sendScheduledMail(id: $id)\n  }\n"): typeof import('./graphql').SendScheduledMailDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CancelScheduledMail($id: ID!) {\n    cancelScheduledMail(id: $id)\n  }\n"): typeof import('./graphql').CancelScheduledMailDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment MailSearchFields on MailSearch {\n    id\n    label\n    criteria\n    position\n  }\n"): typeof import('./graphql').MailSearchFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailSearches {\n    mailSearches {\n      ...MailSearchFields\n    }\n  }\n"): typeof import('./graphql').MailSearchesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailSearchResults($id: ID!, $page: Int!) {\n    mailSearchResults(id: $id, page: $page) {\n      total\n      pageSize\n      messages {\n        accountId\n        folder\n        folderName\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n"): typeof import('./graphql').MailSearchResultsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MailAdvancedSearch($criteria: JSON!, $page: Int!, $sort: String, $ascending: Boolean) {\n    mailAdvancedSearch(criteria: $criteria, page: $page, sort: $sort, ascending: $ascending) {\n      total\n      pageSize\n      messages {\n        accountId\n        folder\n        folderName\n        uid\n        subject\n        from {\n          name\n          address\n        }\n        to {\n          name\n          address\n        }\n        date\n        seen\n        flagged\n        hasAttachments\n        labelIds\n        done\n      }\n    }\n  }\n"): typeof import('./graphql').MailAdvancedSearchDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveMailFolder($accountId: ID!, $path: String!, $parent: String) {\n    moveMailFolder(accountId: $accountId, path: $path, parent: $parent)\n  }\n"): typeof import('./graphql').MoveMailFolderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateMailSearch($input: MailSearchInput!) {\n    createMailSearch(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateMailSearchDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateMailSearch($id: ID!, $input: MailSearchPatch!) {\n    updateMailSearch(id: $id, input: $input) {\n      ...MailSearchFields\n    }\n  }\n"): typeof import('./graphql').UpdateMailSearchDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteMailSearch($id: ID!) {\n    deleteMailSearch(id: $id)\n  }\n"): typeof import('./graphql').DeleteMailSearchDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query WatchedMailAccounts {\n    mailAccounts {\n      id\n      archived\n    }\n  }\n"): typeof import('./graphql').WatchedMailAccountsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query WatchedUnreadMails($accountId: ID!) {\n    mailMessages(accountId: $accountId, folder: \"INBOX\", page: 0, unread: true) {\n      messages {\n        uid\n        subject\n        from {\n          name\n          address\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').WatchedUnreadMailsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment MyDaySettingsFields on MyDaySettings {\n    tasks\n    routines\n    schedules\n    deliveries\n    hiddenCalendarIds\n    hiddenScheduleIds\n    filters\n    blockFields\n  }\n"): typeof import('./graphql').MyDaySettingsFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyDaySettings {\n    myDaySettings {\n      ...MyDaySettingsFields\n    }\n  }\n"): typeof import('./graphql').MyDaySettingsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateMyDaySettings($input: MyDaySettingsPatch!) {\n    updateMyDaySettings(input: $input) {\n      ...MyDaySettingsFields\n    }\n  }\n"): typeof import('./graphql').UpdateMyDaySettingsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ContributorFields on Contributor {\n    id\n    archived\n    name\n    handle\n    avatarUrl\n    isMe\n    projectIds\n    link\n    relationId\n    contactId\n    linkName\n    birthDate\n    birthdayReminders {\n      ...ReminderFields\n    }\n    emails\n    phones\n    keptDetails\n  }\n"): typeof import('./graphql').ContributorFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateContributor($input: ContributorInput!, $confirmLoss: Boolean) {\n    createContributor(input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n"): typeof import('./graphql').CreateContributorDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateContributor($id: ID!, $input: ContributorUpdateInput!, $confirmLoss: Boolean) {\n    updateContributor(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n"): typeof import('./graphql').UpdateContributorDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetProjectContributors($projectId: ID!, $contributorIds: [ID!]!) {\n    setProjectContributors(projectId: $projectId, contributorIds: $contributorIds)\n  }\n"): typeof import('./graphql').SetProjectContributorsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteContributor($id: ID!, $confirmLoss: Boolean) {\n    deleteContributor(id: $id, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').DeleteContributorDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ClientFields on Client {\n    id\n    name\n    iconUrl\n    color\n    position\n    favorite\n    archived\n  }\n"): typeof import('./graphql').ClientFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ProjectStatusFields on ProjectStatus {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n"): typeof import('./graphql').ProjectStatusFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ProjectFields on Project {\n    id\n    label\n    clientId\n    parentId\n    iconUrl\n    description\n    statusId\n    startDate\n    endDate\n    color\n    position\n    favorite\n    archived\n    categories {\n      ...CategoryFields\n    }\n  }\n"): typeof import('./graphql').ProjectFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ProjectTree {\n    clients {\n      ...ClientFields\n    }\n    projects {\n      ...ProjectFields\n    }\n    projectCategories: categories {\n      ...CategoryFields\n    }\n    projectStatuses {\n      ...ProjectStatusFields\n    }\n  }\n"): typeof import('./graphql').ProjectTreeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateClient($input: ClientInput!) {\n    createClient(input: $input) {\n      ...ClientFields\n    }\n  }\n"): typeof import('./graphql').CreateClientDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateClient($id: ID!, $input: ClientUpdateInput!) {\n    updateClient(id: $id, input: $input) {\n      ...ClientFields\n    }\n  }\n"): typeof import('./graphql').UpdateClientDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetClientFavorite($id: ID!, $favorite: Boolean!) {\n    setClientFavorite(id: $id, favorite: $favorite) {\n      ...ClientFields\n    }\n  }\n"): typeof import('./graphql').SetClientFavoriteDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetClientArchived($id: ID!, $archived: Boolean!) {\n    setClientArchived(id: $id, archived: $archived) {\n      ...ClientFields\n    }\n  }\n"): typeof import('./graphql').SetClientArchivedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteClient($id: ID!, $deleteProjects: Boolean!) {\n    deleteClient(id: $id, deleteProjects: $deleteProjects)\n  }\n"): typeof import('./graphql').DeleteClientDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveClient($id: ID!, $index: Int!) {\n    moveClient(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveClientDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateProject($input: ProjectInput!) {\n    createProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n"): typeof import('./graphql').CreateProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateProject($id: ID!, $input: ProjectUpdateInput!) {\n    updateProject(id: $id, input: $input) {\n      ...ProjectFields\n    }\n  }\n"): typeof import('./graphql').UpdateProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetProjectFavorite($id: ID!, $favorite: Boolean!) {\n    setProjectFavorite(id: $id, favorite: $favorite) {\n      ...ProjectFields\n    }\n  }\n"): typeof import('./graphql').SetProjectFavoriteDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetProjectArchived($id: ID!, $archived: Boolean!) {\n    setProjectArchived(id: $id, archived: $archived) {\n      ...ProjectFields\n    }\n  }\n"): typeof import('./graphql').SetProjectArchivedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteProject($id: ID!) {\n    deleteProject(id: $id)\n  }\n"): typeof import('./graphql').DeleteProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ProjectLossesFields on ProjectLosses {\n    milestones\n    sprints\n    githubLinks\n    views\n    dashboards\n    resources\n    mails\n    mailSearches\n    times\n    comments\n    tasks\n    keptTimes\n    routines\n    events\n    alarms\n    lists\n    shoppingLists\n    shoppingOrders\n    documents\n    treasuryEntries\n    scheduledMails\n  }\n"): typeof import('./graphql').ProjectLossesFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ProjectDeletionLosses($id: ID!) {\n    projectDeletionLosses(id: $id) {\n      ...ProjectLossesFields\n    }\n  }\n"): typeof import('./graphql').ProjectDeletionLossesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ClientProjectsLosses($id: ID!) {\n    clientProjectsLosses(id: $id) {\n      ...ProjectLossesFields\n    }\n  }\n"): typeof import('./graphql').ClientProjectsLossesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ClientDocumentCount($id: ID!) {\n    client(id: $id) {\n      id\n      documentCount\n    }\n  }\n"): typeof import('./graphql').ClientDocumentCountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveProject($id: ID!, $parentId: ID, $clientId: ID, $index: Int!) {\n    moveProject(id: $id, parentId: $parentId, clientId: $clientId, index: $index) {\n      id\n    }\n  }\n"): typeof import('./graphql').MoveProjectDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateProjectStatus($input: LabelColorInput!) {\n    createProjectStatus(input: $input) {\n      ...ProjectStatusFields\n    }\n  }\n"): typeof import('./graphql').CreateProjectStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateProjectStatus($id: ID!, $input: LabelColorPatch!) {\n    updateProjectStatus(id: $id, input: $input) {\n      ...ProjectStatusFields\n    }\n  }\n"): typeof import('./graphql').UpdateProjectStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteProjectStatus($id: ID!) {\n    deleteProjectStatus(id: $id)\n  }\n"): typeof import('./graphql').DeleteProjectStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RoutineFields on Routine {\n    id\n    label\n    description\n    categoryIds\n    priorityId\n    typeId\n    parentId\n    startDate\n    recurrence\n    fromTime\n    dueTime\n    slotCondition\n    moments\n    reminders {\n      ...ReminderFields\n    }\n    deadTimes {\n      ...DeadTimeFields\n    }\n    savedCountdownIds\n    reminderOccurrences {\n      date\n      dueDate\n      day\n      firstDay\n      slots {\n        slot\n        fromTime\n        dueTime\n        endDays\n      }\n      openingSlots {\n        slot\n        fromTime\n        dueTime\n        endDays\n      }\n    }\n    cases\n    exceptions\n    done\n    hasSubRoutines\n    slots {\n      ...OccurrenceSlotFields\n    }\n    windowFrom\n    windowTo\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    travelBefore\n    travelAfter\n    projectId\n    position\n    archived\n    draft\n    draftByCascade\n    assigneeIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    libraryDocumentIds\n    projectResourceIds\n    requiredIds\n    relatedIds\n    currentDate\n    currentDueDate\n    currentLateFrom\n    currentRuleDueDate\n    firstDate\n    nextDate\n    nextDueDate\n    nextRuleDueDate\n    doneDates\n    lastDoneAt\n    trackedSeconds\n    opensOn\n    inheritedFields\n    inheritance {\n      ...FieldOriginFields\n    }\n    effective {\n      projectId\n      assigneeIds\n      beneficiaryIds\n      beneficiaryRelationIds\n      categoryIds\n      priorityId\n      slotCondition\n      opensOn\n      location\n      locationLat\n      locationLon\n      startDate\n      recurrence\n      cases\n      moments\n      exceptions\n    }\n  }\n"): typeof import('./graphql').RoutineFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query RoutinesData {\n    routineCategories: categories {\n      ...CategoryFields\n    }\n    routines {\n      ...RoutineFields\n    }\n  }\n"): typeof import('./graphql').RoutinesDataDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CopySubRoutines($fromId: ID!, $toId: ID!) {\n    copySubRoutines(fromId: $fromId, toId: $toId) {\n      id\n    }\n  }\n"): typeof import('./graphql').CopySubRoutinesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ConvertTaskToRoutine($id: ID!, $confirm: Boolean) {\n    convertTaskToRoutine(id: $id, confirm: $confirm) {\n      ...RoutineFields\n    }\n  }\n"): typeof import('./graphql').ConvertTaskToRoutineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ConvertRoutineToTask($id: ID!, $confirm: Boolean) {\n    convertRoutineToTask(id: $id, confirm: $confirm) {\n      id\n    }\n  }\n"): typeof import('./graphql').ConvertRoutineToTaskDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateRoutine($input: RoutineInput!, $copyOf: ID, $draft: Boolean) {\n    createRoutine(input: $input, copyOf: $copyOf, draft: $draft) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateRoutineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateRoutine($id: ID!, $input: RoutineInput!, $restoring: Boolean, $confirmLoss: Boolean, $restoredExceptions: [String!], $draftByCascade: Boolean) {\n    updateRoutine(id: $id, input: $input, restoring: $restoring, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions, draftByCascade: $draftByCascade) {\n      removedLinks\n    }\n  }\n"): typeof import('./graphql').UpdateRoutineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PatchRoutine($id: ID!, $input: RoutinePatch!, $confirmLoss: Boolean, $restoredExceptions: [String!]) {\n    patchRoutine(id: $id, input: $input, confirmLoss: $confirmLoss, restoredExceptions: $restoredExceptions) {\n      removedLinks\n      routines {\n        ...RoutineFields\n      }\n    }\n  }\n"): typeof import('./graphql').PatchRoutineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveRoutine($id: ID!, $beforeId: ID, $parentId: ID, $categoryIds: [ID!], $confirmLoss: Boolean) {\n    moveRoutine(id: $id, beforeId: $beforeId, parentId: $parentId, categoryIds: $categoryIds, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n"): typeof import('./graphql').MoveRoutineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkUpdateRoutines($ids: [ID!]!, $changes: RoutineBulkChanges!, $confirmLoss: Boolean) {\n    bulkUpdateRoutines(ids: $ids, changes: $changes, confirmLoss: $confirmLoss) {\n      removedLinks\n    }\n  }\n"): typeof import('./graphql').BulkUpdateRoutinesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkSetRoutinesArchived($ids: [ID!]!, $archived: Boolean!) {\n    bulkSetRoutinesArchived(ids: $ids, archived: $archived)\n  }\n"): typeof import('./graphql').BulkSetRoutinesArchivedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkSetRoutinesDone($ids: [ID!]!, $done: Boolean!, $doneOn: Date, $dates: [Date!], $ticks: [RoutineSlotTick!]) {\n    bulkSetRoutinesDone(ids: $ids, done: $done, doneOn: $doneOn, dates: $dates, ticks: $ticks)\n  }\n"): typeof import('./graphql').BulkSetRoutinesDoneDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkDeleteRoutines($ids: [ID!]!, $deleteSubRoutines: Boolean!) {\n    bulkDeleteRoutines(ids: $ids, deleteSubRoutines: $deleteSubRoutines)\n  }\n"): typeof import('./graphql').BulkDeleteRoutinesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetRoutineDone($id: ID!, $done: Boolean!, $date: Date, $slot: Int, $doneAt: DateTime) {\n    setRoutineDone(id: $id, done: $done, date: $date, slot: $slot, doneAt: $doneAt)\n  }\n"): typeof import('./graphql').SetRoutineDoneDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveRoutineOccurrence($id: ID!, $date: Date!, $to: Date!, $times: JSON, $sameDay: RoutineSameDayChoice) {\n    moveRoutineOccurrence(id: $id, date: $date, to: $to, times: $times, sameDay: $sameDay)\n  }\n"): typeof import('./graphql').MoveRoutineOccurrenceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ChangeRoutineOccurrence(\n    $id: ID!\n    $date: Date!\n    $scope: CalendarEventScope!\n    $to: Date!\n    $slot: Int!\n    $fromTime: String\n    $dueTime: String\n    $at: String\n    $confirmLoss: Boolean\n    $sameDay: RoutineSameDayChoice\n    $movedRule: JSON\n  ) {\n    changeRoutineOccurrence(\n      id: $id\n      date: $date\n      scope: $scope\n      to: $to\n      slot: $slot\n      fromTime: $fromTime\n      dueTime: $dueTime\n      at: $at\n      confirmLoss: $confirmLoss\n      sameDay: $sameDay\n      movedRule: $movedRule\n    ) {\n      date\n      slot\n    }\n  }\n"): typeof import('./graphql').ChangeRoutineOccurrenceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteRoutineOccurrence($id: ID!, $date: Date!, $scope: CalendarEventScope!) {\n    deleteRoutineOccurrence(id: $id, date: $date, scope: $scope) {\n      comments {\n        body\n        createdAt\n        updatedAt\n      }\n    }\n  }\n"): typeof import('./graphql').DeleteRoutineOccurrenceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveRoutineException($id: ID!, $from: Date!, $comments: [CommentSnapshotInput!], $undo: Boolean, $to: Date) {\n    removeRoutineException(id: $id, from: $from, comments: $comments, undo: $undo, to: $to) {\n      id\n    }\n  }\n"): typeof import('./graphql').RemoveRoutineExceptionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query RoutineOccurrenceDays($routineId: ID!, $from: Date!, $to: Date!) {\n    routineOccurrenceDays(routineId: $routineId, from: $from, to: $to)\n  }\n"): typeof import('./graphql').RoutineOccurrenceDaysDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query RoutineOccurrences($from: Date!, $to: Date!, $doneInPeriod: Boolean, $dayList: Boolean) {\n    routineOccurrences(from: $from, to: $to, doneInPeriod: $doneInPeriod, dayList: $dayList) {\n      routineId\n      date\n      dueDate\n      ruleDueDate\n      startDate\n      lastDate\n      lateFrom\n      shownDate\n      movedFrom\n      cancelled\n      reason\n      archived\n      slots {\n        ...OccurrenceSlotFields\n      }\n      days {\n        date\n        slots {\n          ...OccurrenceSlotFields\n        }\n      }\n    }\n  }\n\n  fragment OccurrenceSlotFields on RoutineSlot {\n    index\n    fromTime\n    dueTime\n    optional\n    done\n    doneAt\n    windows\n    possible\n    endDays\n    endTime\n    duration\n    at\n    windowsOn\n  }\n"): typeof import('./graphql').RoutineOccurrencesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ShoppingProductFields on ShoppingProduct {\n    id\n    archived\n    label\n    categoryId\n    storeId\n    url\n    note\n    unitId\n    unit\n    unitPrice\n    perishable\n    storageId\n    renewal\n    missing\n    stockThreshold\n    lastPurchasedAt\n    lastPrice\n    memberIds\n    relationIds\n    stockTracked\n    consumable\n    autoStock\n    stockLocationId\n    updatedAt\n  }\n"): typeof import('./graphql').ShoppingProductFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ShoppingItemFields on ShoppingItem {\n    id\n    shoppingListId\n    orderId\n    productId\n    label\n    categoryId\n    storeId\n    url\n    note\n    quantity\n    unitId\n    unit\n    unitPrice\n    perishable\n    storageId\n    expiresAt\n    purchasedAt\n    optional\n    deliveryId\n    missingFromDelivery\n    replacementId\n    returnedAt\n    returnedQuantity\n    refundEntryId\n    refundEntry {\n      id\n      date\n      label\n      amount\n    }\n    listSources {\n      id\n      listId\n      label\n      quantity\n      needed\n    }\n    covered\n    typedQuantity\n    computedQuantity\n    position\n    memberIds\n    relationIds\n  }\n"): typeof import('./graphql').ShoppingItemFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ShoppingData {\n    shoppingCategories: categories {\n      ...CategoryFields\n    }\n    shoppingStorages {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    shoppingUnits {\n      id\n      archived\n      label\n      iconUrl\n      position\n    }\n    shoppingStores {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    shoppingProducts {\n      ...ShoppingProductFields\n    }\n  }\n"): typeof import('./graphql').ShoppingDataDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ShoppingLists($taskId: ID) {\n    shoppingLists(taskId: $taskId) {\n      id\n      archived\n      draft\n      label\n      taskIds\n      projectId\n      projectIds\n      routineOccurrences {\n        routineId\n        date\n      }\n      closed\n      closedAt\n      createdAt\n      entryId\n      entry {\n        ...ShoppingPaidEntryFields\n      }\n      entryShared\n      payment\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n"): typeof import('./graphql').ShoppingListsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateShoppingUnit($input: LabelInput!) {\n    createShoppingUnit(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateShoppingUnitDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingUnit($id: ID!, $input: LabelPatch!) {\n    updateShoppingUnit(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingUnitDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingUnit($id: ID!) {\n    deleteShoppingUnit(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingUnitDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateShoppingStorage($input: LabelColorInput!) {\n    createShoppingStorage(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateShoppingStorageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingStorage($id: ID!, $input: LabelColorPatch!) {\n    updateShoppingStorage(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingStorageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingStorage($id: ID!) {\n    deleteShoppingStorage(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingStorageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateShoppingItem($id: ID!) {\n    duplicateShoppingItem(id: $id) {\n      id\n    }\n  }\n"): typeof import('./graphql').DuplicateShoppingItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateShoppingStore($input: LabelColorInput!) {\n    createShoppingStore(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateShoppingStoreDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingStore($id: ID!, $input: LabelColorPatch!) {\n    updateShoppingStore(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingStoreDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingStore($id: ID!) {\n    deleteShoppingStore(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingStoreDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateShoppingProduct($input: ShoppingProductInput!, $stock: ProductStockPatch) {\n    createShoppingProduct(input: $input, stock: $stock) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateShoppingProductDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingProduct($id: ID!, $input: ShoppingProductPatch!) {\n    updateShoppingProduct(id: $id, input: $input) {\n      ...ShoppingProductFields\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingProductDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetShoppingProductsMissing($ids: [ID!]!, $missing: Boolean!) {\n    setShoppingProductsMissing(ids: $ids, missing: $missing)\n  }\n"): typeof import('./graphql').SetShoppingProductsMissingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingProduct($id: ID!) {\n    deleteShoppingProduct(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingProductDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateShoppingList($label: String!, $taskIds: [ID!]!, $missing: Boolean!, $listIds: [ID!], $projectId: ID, $draft: Boolean) {\n    createShoppingList(label: $label, taskIds: $taskIds, missing: $missing, listIds: $listIds, projectId: $projectId, draft: $draft) {\n      shoppingList {\n        id\n      }\n      lists {\n        added\n        covered\n      }\n    }\n  }\n"): typeof import('./graphql').CreateShoppingListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingList($id: ID!, $label: String, $taskIds: [ID!], $projectId: ID, $routineOccurrences: [ShoppingListRoutineOccurrenceInput!]) {\n    updateShoppingList(id: $id, label: $label, taskIds: $taskIds, projectId: $projectId, routineOccurrences: $routineOccurrences) {\n      id\n      label\n      taskIds\n      projectId\n      projectIds\n      routineOccurrences {\n        routineId\n        date\n      }\n      closed\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetShoppingListClosed($id: ID!, $closed: Boolean!) {\n    setShoppingListClosed(id: $id, closed: $closed)\n  }\n"): typeof import('./graphql').SetShoppingListClosedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateShoppingList($id: ID!) {\n    duplicateShoppingList(id: $id) {\n      id\n    }\n  }\n"): typeof import('./graphql').DuplicateShoppingListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AttachShoppingListEntry($id: ID!, $entryId: ID) {\n    attachShoppingListEntry(id: $id, entryId: $entryId) {\n      id\n    }\n  }\n"): typeof import('./graphql').AttachShoppingListEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingList($id: ID!) {\n    deleteShoppingList(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddShoppingItem($shoppingListId: ID, $orderId: ID, $input: ShoppingItemInput!) {\n    addShoppingItem(shoppingListId: $shoppingListId, orderId: $orderId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddShoppingItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddShoppingProducts($shoppingListId: ID, $orderId: ID, $productIds: [ID!]!) {\n    addShoppingProducts(shoppingListId: $shoppingListId, orderId: $orderId, productIds: $productIds) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddShoppingProductsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingItem($id: ID!, $input: ShoppingItemPatch!) {\n    updateShoppingItem(id: $id, input: $input) {\n      ...ShoppingItemFields\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetShoppingItemPurchased($id: ID!, $purchased: Boolean!) {\n    setShoppingItemPurchased(id: $id, purchased: $purchased)\n  }\n"): typeof import('./graphql').SetShoppingItemPurchasedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveShoppingItemAsProduct($id: ID!) {\n    saveShoppingItemAsProduct(id: $id) {\n      id\n    }\n  }\n"): typeof import('./graphql').SaveShoppingItemAsProductDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingItem($id: ID!) {\n    deleteShoppingItem(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingItemDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ShoppingUnitUsage {\n    shoppingUnitUsage {\n      id\n      count\n    }\n  }\n"): typeof import('./graphql').ShoppingUnitUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ShoppingCategoryUsage {\n    shoppingCategoryUsage {\n      id\n      count\n    }\n  }\n"): typeof import('./graphql').ShoppingCategoryUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ShoppingDeliveryFields on ShoppingDelivery {\n    id\n    orderId\n    label\n    trackingUrl\n    pickup\n    windowFrom\n    windowTo\n    address\n    lat\n    lon\n    receivedAt\n    position\n  }\n"): typeof import('./graphql').ShoppingDeliveryFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ShoppingPaidEntryFields on TreasuryEntry {\n    id\n    date\n    label\n    amount\n  }\n"): typeof import('./graphql').ShoppingPaidEntryFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ShoppingOrderFields on ShoppingOrder {\n    id\n    label\n    shoppingListId\n    storeId\n    date\n    number\n    url\n    projectId\n    entryId\n    entry {\n      ...ShoppingPaidEntryFields\n    }\n    entryShared\n    archived\n    createdAt\n  }\n"): typeof import('./graphql').ShoppingOrderFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ShoppingOrders {\n    shoppingOrders {\n      ...ShoppingOrderFields\n      deliveries {\n        ...ShoppingDeliveryFields\n      }\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n"): typeof import('./graphql').ShoppingOrdersDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ExpectedDeliveries($from: Date!, $to: Date!, $includeArchived: Boolean, $receivedInPeriod: Boolean) {\n    expectedDeliveries(from: $from, to: $to, includeArchived: $includeArchived, receivedInPeriod: $receivedInPeriod) {\n      ...ShoppingDeliveryFields\n      archived\n      order {\n        id\n        label\n        url\n      }\n      items {\n        ...ShoppingItemFields\n      }\n    }\n  }\n"): typeof import('./graphql').ExpectedDeliveriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateShoppingOrder($shoppingListId: ID, $input: ShoppingOrderInput!) {\n    createShoppingOrder(shoppingListId: $shoppingListId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateShoppingOrderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingOrder($id: ID!, $input: ShoppingOrderPatch!) {\n    updateShoppingOrder(id: $id, input: $input) {\n      ...ShoppingOrderFields\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingOrderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingOrder($id: ID!) {\n    deleteShoppingOrder(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingOrderDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetShoppingOrderList($id: ID!, $shoppingListId: ID, $positions: [ShoppingItemPositionInput!]) {\n    setShoppingOrderList(id: $id, shoppingListId: $shoppingListId, positions: $positions) {\n      orderId\n      positions {\n        id\n        position\n      }\n    }\n  }\n"): typeof import('./graphql').SetShoppingOrderListDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AttachShoppingOrderEntry($id: ID!, $entryId: ID) {\n    attachShoppingOrderEntry(id: $id, entryId: $entryId) {\n      id\n    }\n  }\n"): typeof import('./graphql').AttachShoppingOrderEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateShoppingDelivery($orderId: ID!, $input: ShoppingDeliveryInput!) {\n    createShoppingDelivery(orderId: $orderId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateShoppingDeliveryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingDelivery($id: ID!, $input: ShoppingDeliveryPatch!) {\n    updateShoppingDelivery(id: $id, input: $input) {\n      ...ShoppingDeliveryFields\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingDeliveryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteShoppingDelivery($id: ID!) {\n    deleteShoppingDelivery(id: $id)\n  }\n"): typeof import('./graphql').DeleteShoppingDeliveryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetShoppingDeliveryReceived($id: ID!, $received: Boolean!) {\n    setShoppingDeliveryReceived(id: $id, received: $received)\n  }\n"): typeof import('./graphql').SetShoppingDeliveryReceivedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetShoppingItemMissing($id: ID!, $missing: Boolean!) {\n    setShoppingItemMissing(id: $id, missing: $missing)\n  }\n"): typeof import('./graphql').SetShoppingItemMissingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateShoppingPurchase($id: ID!, $input: ShoppingPurchasePatch!) {\n    updateShoppingPurchase(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateShoppingPurchaseDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetShoppingItemReturn($id: ID!, $input: ShoppingReturnPatch!) {\n    setShoppingItemReturn(id: $id, input: $input)\n  }\n"): typeof import('./graphql').SetShoppingItemReturnDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CancelShoppingItemReturn($id: ID!) {\n    cancelShoppingItemReturn(id: $id)\n  }\n"): typeof import('./graphql').CancelShoppingItemReturnDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query StockLocations {\n    stockLocations {\n      id\n      archived\n      label\n      color\n      iconUrl\n      parentId\n      position\n    }\n  }\n"): typeof import('./graphql').StockLocationsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query StockLines {\n    stockLines {\n      id\n      productId\n      locationId\n      quantity\n      lots {\n        id\n        quantity\n        expiresAt\n        createdAt\n      }\n    }\n  }\n"): typeof import('./graphql').StockLinesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ExpiringLots($days: Int!) {\n    expiringLots(days: $days) {\n      id\n      locationId\n      quantity\n      expiresAt\n      product {\n        id\n        label\n        unit\n      }\n    }\n  }\n"): typeof import('./graphql').ExpiringLotsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query StockMovements($productId: ID) {\n    stockMovements(productId: $productId) {\n      id\n      productId\n      productLabel\n      unit\n      locationId\n      lotId\n      kind\n      quantity\n      date\n      note\n      source\n      shoppingListId\n      listId\n    }\n  }\n"): typeof import('./graphql').StockMovementsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ProductStock {\n    productStock {\n      productId\n      quantity\n      history\n    }\n  }\n"): typeof import('./graphql').ProductStockDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateStockLocation($input: StockLocationInput!) {\n    createStockLocation(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateStockLocationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateStockLocation($id: ID!, $input: TreeItemPatch!) {\n    updateStockLocation(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateStockLocationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveStockLocation($id: ID!, $parentId: ID, $index: Int) {\n    moveStockLocation(id: $id, parentId: $parentId, index: $index)\n  }\n"): typeof import('./graphql').MoveStockLocationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteStockLocation($id: ID!) {\n    deleteStockLocation(id: $id)\n  }\n"): typeof import('./graphql').DeleteStockLocationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddToStock($input: StockAddInput!) {\n    addToStock(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddToStockDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateStockLot($id: ID!, $input: StockLotPatch!) {\n    updateStockLot(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateStockLotDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetStockLotQuantity($id: ID!, $quantity: Float!) {\n    setStockLotQuantity(id: $id, quantity: $quantity)\n  }\n"): typeof import('./graphql').SetStockLotQuantityDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteStockLot($id: ID!) {\n    deleteStockLot(id: $id)\n  }\n"): typeof import('./graphql').DeleteStockLotDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveStock($input: StockMoveInput!) {\n    moveStock(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').MoveStockDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetProductStock($id: ID!, $input: ProductStockPatch!) {\n    setProductStock(id: $id, input: $input)\n  }\n"): typeof import('./graphql').SetProductStockDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddStockPurchase($input: StockPurchaseInput!) {\n    addStockPurchase(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddStockPurchaseDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TaskAutomationFields on TaskAutomation {\n    id\n    label\n    color\n    iconUrl\n    position\n    archived\n    enabled\n    trigger\n    condition\n    actions\n  }\n"): typeof import('./graphql').TaskAutomationFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TaskAutomations {\n    taskAutomations {\n      ...TaskAutomationFields\n    }\n  }\n"): typeof import('./graphql').TaskAutomationsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTaskAutomation($input: TaskAutomationInput!) {\n    createTaskAutomation(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTaskAutomationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTaskAutomation($id: ID!, $input: TaskAutomationPatch!) {\n    updateTaskAutomation(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateTaskAutomationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTaskAutomation($id: ID!) {\n    deleteTaskAutomation(id: $id)\n  }\n"): typeof import('./graphql').DeleteTaskAutomationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SprintFields on Sprint {\n    id\n    archived\n    projectId\n    label\n    goal\n    startDate\n    endDate\n  }\n"): typeof import('./graphql').SprintFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment MilestoneFields on Milestone {\n    id\n    archived\n    projectId\n    label\n    description\n    dueDate\n    position\n  }\n"): typeof import('./graphql').MilestoneFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TaskLabelFields on TaskStatus {\n    id\n    archived\n    label\n    color\n    iconUrl\n    position\n  }\n"): typeof import('./graphql').TaskLabelFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment FieldOriginFields on FieldOrigin {\n    field\n    state\n    source\n    sourceId\n  }\n"): typeof import('./graphql').FieldOriginFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TaskFields on Task {\n    id\n    number\n    label\n    description\n    projectId\n    statusId\n    priorityId\n    typeId\n    effort\n    duration\n    startDate\n    endDate\n    parentId\n    milestoneId\n    sprintIds\n    deadline\n    minDate\n    effectiveDeadline\n    effectiveMinDate\n    dueDay\n    deadlineSource\n    minDateSource\n    inheritedFields\n    inheritance {\n      ...FieldOriginFields\n    }\n    effective {\n      projectId\n      priorityId\n      milestoneId\n      assigneeIds\n      beneficiaryIds\n      beneficiaryRelationIds\n      slotCondition\n      hours\n      location\n      locationLat\n      locationLon\n      minDate\n      deadline\n    }\n    cancelled\n    position\n    archived\n    draft\n    draftByCascade\n    createdAt\n    updatedAt\n    assigneeIds\n    beneficiaryIds\n    beneficiaryRelationIds\n    libraryDocumentIds\n    projectResourceIds\n    categoryIds\n    blockingIds\n    blockedByIds\n    relatedIds\n    commentCount\n    trackedSeconds\n    closed\n    closedAt\n    closeReason\n    githubLinked\n    githubUrl\n    githubNumber\n    importRef\n    githubState\n    githubSendable\n    slotCondition\n    hours\n    # Its own « Horaires » as stored (taskRow puts those it goes by in hours): inheriting them, its own exceptions add to those of its parent.\n    ownHours: hours\n    location\n    locationLat\n    locationLon\n    links {\n      url\n      label\n    }\n    reminders {\n      ...ReminderFields\n    }\n    deadTimes {\n      ...DeadTimeFields\n    }\n    savedCountdownIds\n  }\n"): typeof import('./graphql').TaskFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TasksData {\n    tasks {\n      ...TaskFields\n    }\n    contributors {\n      ...ContributorFields\n    }\n    taskStatuses {\n      ...TaskLabelFields\n      category\n    }\n    taskPriorities {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    taskTypes {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n    }\n    taskCategories: categories {\n      ...CategoryFields\n    }\n    milestones {\n      ...MilestoneFields\n    }\n    sprints {\n      ...SprintFields\n    }\n  }\n"): typeof import('./graphql').TasksDataDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTask($input: TaskInput!, $draft: Boolean) {\n    createTask(input: $input, draft: $draft) {\n      ...TaskFields\n    }\n  }\n"): typeof import('./graphql').CreateTaskDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTask($id: ID!, $input: TaskUpdateInput!, $restoring: Boolean) {\n    updateTask(id: $id, input: $input, restoring: $restoring) {\n      ...TaskFields\n    }\n  }\n"): typeof import('./graphql').UpdateTaskDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateTask($id: ID!, $includeSubtasks: Boolean!) {\n    duplicateTask(id: $id, includeSubtasks: $includeSubtasks) {\n      id\n      number\n    }\n  }\n"): typeof import('./graphql').DuplicateTaskDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveTask($id: ID!, $beforeId: ID, $parentId: ID) {\n    moveTask(id: $id, beforeId: $beforeId, parentId: $parentId) {\n      id\n    }\n  }\n"): typeof import('./graphql').MoveTaskDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddTaskBlock($blockerId: ID!, $blockedId: ID!) {\n    addTaskBlock(blockerId: $blockerId, blockedId: $blockedId)\n  }\n"): typeof import('./graphql').AddTaskBlockDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveTaskBlock($blockerId: ID!, $blockedId: ID!) {\n    removeTaskBlock(blockerId: $blockerId, blockedId: $blockedId)\n  }\n"): typeof import('./graphql').RemoveTaskBlockDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddTaskRelation($taskId: ID!, $otherId: ID!) {\n    addTaskRelation(taskId: $taskId, otherId: $otherId)\n  }\n"): typeof import('./graphql').AddTaskRelationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveTaskRelation($taskId: ID!, $otherId: ID!) {\n    removeTaskRelation(taskId: $taskId, otherId: $otherId)\n  }\n"): typeof import('./graphql').RemoveTaskRelationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation CreateTaskStatus($input: TaskLabelInput!) {\n        createTaskStatus(input: $input) {\n          id\n        }\n      }\n    "): typeof import('./graphql').CreateTaskStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation UpdateTaskStatus($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskStatus(id: $id, input: $input) {\n          id\n        }\n      }\n    "): typeof import('./graphql').UpdateTaskStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation DeleteTaskStatus($id: ID!) {\n        deleteTaskStatus(id: $id)\n      }\n    "): typeof import('./graphql').DeleteTaskStatusDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation CreateTaskPriority($input: TaskLabelInput!) {\n        createTaskPriority(input: $input) {\n          id\n        }\n      }\n    "): typeof import('./graphql').CreateTaskPriorityDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation UpdateTaskPriority($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskPriority(id: $id, input: $input) {\n          id\n        }\n      }\n    "): typeof import('./graphql').UpdateTaskPriorityDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation DeleteTaskPriority($id: ID!) {\n        deleteTaskPriority(id: $id)\n      }\n    "): typeof import('./graphql').DeleteTaskPriorityDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation CreateTaskType($input: TaskLabelInput!) {\n        createTaskType(input: $input) {\n          id\n        }\n      }\n    "): typeof import('./graphql').CreateTaskTypeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation UpdateTaskType($id: ID!, $input: TaskLabelUpdateInput!) {\n        updateTaskType(id: $id, input: $input) {\n          id\n        }\n      }\n    "): typeof import('./graphql').UpdateTaskTypeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n      mutation DeleteTaskType($id: ID!) {\n        deleteTaskType(id: $id)\n      }\n    "): typeof import('./graphql').DeleteTaskTypeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetTasksClosed($ids: [ID!]!, $closed: Boolean!, $reason: TaskCloseReason, $restoring: Boolean) {\n    setTasksClosed(ids: $ids, closed: $closed, reason: $reason, restoring: $restoring)\n  }\n"): typeof import('./graphql').SetTasksClosedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkUpdateTasks($ids: [ID!]!, $changes: BulkTaskInput!, $restoring: Boolean) {\n    bulkUpdateTasks(ids: $ids, changes: $changes, restoring: $restoring)\n  }\n"): typeof import('./graphql').BulkUpdateTasksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkTransferTasks($ids: [ID!]!, $projectId: ID) {\n    bulkTransferTasks(ids: $ids, projectId: $projectId) {\n      removedLinks\n      lost\n    }\n  }\n"): typeof import('./graphql').BulkTransferTasksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UndoTaskTransfer($moves: [TaskProjectMoveInput!]!, $links: JSON!) {\n    undoTaskTransfer(moves: $moves, links: $links)\n  }\n"): typeof import('./graphql').UndoTaskTransferDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkSetTasksArchived($ids: [ID!]!, $archived: Boolean!) {\n    bulkSetTasksArchived(ids: $ids, archived: $archived)\n  }\n"): typeof import('./graphql').BulkSetTasksArchivedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BulkDeleteTasks($ids: [ID!]!, $deleteSubtasks: Boolean!) {\n    bulkDeleteTasks(ids: $ids, deleteSubtasks: $deleteSubtasks)\n  }\n"): typeof import('./graphql').BulkDeleteTasksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query DoableTasks {\n    doableTasks {\n      id\n      reason\n    }\n  }\n"): typeof import('./graphql').DoableTasksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateMilestone($input: MilestoneInput!) {\n    createMilestone(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateMilestoneDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateMilestone($id: ID!, $input: MilestoneUpdateInput!) {\n    updateMilestone(id: $id, input: $input) {\n      ...MilestoneFields\n    }\n  }\n"): typeof import('./graphql').UpdateMilestoneDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteMilestone($id: ID!) {\n    deleteMilestone(id: $id)\n  }\n"): typeof import('./graphql').DeleteMilestoneDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveMilestone($id: ID!, $index: Int!) {\n    moveMilestone(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveMilestoneDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateSprint($projectId: ID!, $input: SprintInput!) {\n    createSprint(projectId: $projectId, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateSprintDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateSprint($id: ID!, $input: SprintPatch!) {\n    updateSprint(id: $id, input: $input) {\n      ...SprintFields\n    }\n  }\n"): typeof import('./graphql').UpdateSprintDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteSprint($id: ID!) {\n    deleteSprint(id: $id)\n  }\n"): typeof import('./graphql').DeleteSprintDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TaskImportCheck($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {\n    taskImportCheck(projectId: $projectId, text: $text, choices: $choices)\n  }\n"): typeof import('./graphql').TaskImportCheckDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ImportTasks($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {\n    importTasks(projectId: $projectId, text: $text, choices: $choices)\n  }\n"): typeof import('./graphql').ImportTasksDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TimeEntryFields on TimeEntry {\n    id\n    projectId\n    routines {\n      id\n      label\n    }\n    description\n    startedAt\n    endedAt\n    pausedAt\n    pausedSeconds\n    duration\n    taskIds\n    documentId\n    documentNumber\n    events {\n      eventId\n      occurrenceDate\n      label\n    }\n  }\n"): typeof import('./graphql').TimeEntryFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TimeEntries($projectId: ID, $since: DateTime, $until: DateTime) {\n    timeEntries(projectId: $projectId, since: $since, until: $until) {\n      ...TimeEntryFields\n    }\n  }\n"): typeof import('./graphql').TimeEntriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query RunningTimeEntries {\n    runningTimeEntries {\n      ...TimeEntryFields\n    }\n  }\n"): typeof import('./graphql').RunningTimeEntriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation StartTimer($input: TimerInput!) {\n    startTimer(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').StartTimerDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetTimerPaused($id: ID!, $paused: Boolean!) {\n    setTimerPaused(id: $id, paused: $paused) {\n      id\n    }\n  }\n"): typeof import('./graphql').SetTimerPausedDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation StopTimer($id: ID!) {\n    stopTimer(id: $id) {\n      id\n      duration\n    }\n  }\n"): typeof import('./graphql').StopTimerDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation StopAllTimers {\n    stopAllTimers {\n      id\n      duration\n    }\n  }\n"): typeof import('./graphql').StopAllTimersDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTimeEntry($input: TimeEntryInput!) {\n    createTimeEntry(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTimeEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTimeEntry($id: ID!, $input: TimeEntryUpdateInput!) {\n    updateTimeEntry(id: $id, input: $input) {\n      ...TimeEntryFields\n    }\n  }\n"): typeof import('./graphql').UpdateTimeEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query LostOnDelete(\n    $taskIds: [ID!]\n    $routineIds: [ID!]\n    $withSubtree: Boolean\n    $eventId: ID\n    $scope: CalendarEventScope\n    $occurrenceDate: Date\n    $calendarId: ID\n    $routineOccurrence: RoutineOccurrenceGoneInput\n  ) {\n    lostOnDelete(\n      taskIds: $taskIds\n      routineIds: $routineIds\n      withSubtree: $withSubtree\n      eventId: $eventId\n      scope: $scope\n      occurrenceDate: $occurrenceDate\n      calendarId: $calendarId\n      routineOccurrence: $routineOccurrence\n    ) {\n      times\n      comments\n      checklists\n      links\n      shoppingLists\n    }\n  }\n"): typeof import('./graphql').LostOnDeleteDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTimeEntry($id: ID!) {\n    deleteTimeEntry(id: $id)\n  }\n"): typeof import('./graphql').DeleteTimeEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TreasuryEntryFields on TreasuryEntry {\n    id\n    archived\n    draft\n    accountId\n    accountLabel\n    status\n    date\n    valueDate\n    label\n    amount\n    pointed\n    pointedOccurrences\n    categoryIds\n    contextId\n    methodId\n    methodLabel\n    cardId\n    debitMonth\n    clientId\n    counterpartyId\n    payerName\n    linkedEntries {\n      id\n      date\n      label\n      amount\n      status\n    }\n    projectId\n    note\n    url\n    recurrence\n    exceptions\n    realizedForecast {\n      id\n      label\n    }\n    realizedDate\n    realizedPartLabel\n    realizations {\n      id\n      date\n      occurrence\n      lineId\n      entryLabel\n      part\n      partLineId\n      partLabel\n      partExpected\n      partWithRest\n    }\n    lines {\n      id\n      label\n      mode\n      value\n      memberId\n      relationId\n      loan\n      pointed\n      pointedOccurrences\n      date\n      categoryIds\n      contextId\n      projectId\n      counterpartyId\n      url\n      realizedForecast {\n        id\n        label\n      }\n      realizedDate\n      realizedPartLabel\n      documents {\n        ...LinkedDocumentFields\n      }\n      linkedLines {\n        id\n        entryId\n        entryLabel\n        date\n        label\n        amount\n        status\n      }\n      linkedEntries {\n        id\n        date\n        label\n        amount\n        status\n        remainder\n      }\n    }\n    linkedByLines {\n      id\n      entryId\n      entryLabel\n      date\n      label\n      amount\n      status\n    }\n    allocations {\n      id\n      amount\n      documentId\n      importedDocumentId\n      documentLabel\n    }\n    documents {\n      ...LinkedDocumentFields\n    }\n  }\n"): typeof import('./graphql').TreasuryEntryFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryAccounts {\n    treasuryAccounts {\n      id\n      label\n      color\n      iconUrl\n      openingBalance\n      openingDate\n      archived\n      csvMapping\n      entryCount\n      collectionCount\n      navBadge\n      defaultCollection\n      balance\n    }\n  }\n"): typeof import('./graphql').TreasuryAccountsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryEntries($from: Date!, $to: Date!, $accountId: ID) {\n    treasuryEntries(from: $from, to: $to, accountId: $accountId) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').TreasuryEntriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryEntry($id: ID!) {\n    treasuryEntry(id: $id) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').TreasuryEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ForecastEntries {\n    forecastEntries {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').ForecastEntriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryProjection($from: Date!, $until: Date!, $accountId: ID, $perAccount: Boolean) {\n    treasuryProjection(from: $from, until: $until, accountId: $accountId, perAccount: $perAccount) {\n      balance\n      series {\n        date\n        balance\n        forecast\n      }\n      accounts {\n        accountId\n        balance\n        series {\n          date\n          balance\n          forecast\n        }\n      }\n      items {\n        date\n        dueDate\n        label\n        payerName\n        amount\n        kind\n        overdue\n        entryId\n        documentId\n        importedDocumentId\n        recurringInvoiceId\n        occurrenceDate\n        accountId\n        archived\n        cardId\n        debitMonth\n        debitDoneOn\n        draft\n        parts {\n          amount\n          contextId\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').TreasuryProjectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TreasuryRelationFields on TreasuryRelation {\n    id\n    archived\n    name\n    note\n    contributorId\n    birthDate\n    birthdayReminders {\n      ...ReminderFields\n    }\n    emails\n    phones\n    lineCount\n    loanLineCount\n    budgetCount\n    commentCount\n  }\n"): typeof import('./graphql').TreasuryRelationFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasurySettings {\n    treasuryCategories: categories {\n      ...CategoryFields\n      treasuryEntryCount\n      treasuryLineCount\n      treasuryBudgetCount\n    }\n    treasuryPaymentMethods {\n      id\n      archived\n      label\n      color\n      iconUrl\n      position\n      incoming\n      outgoing\n      entryCount\n    }\n    treasuryCounterparties {\n      id\n      name\n      color\n      iconUrl\n      position\n      note\n      archived\n      entryCount\n    }\n    treasuryMembers {\n      id\n      name\n      handle\n      avatarUrl\n      isMe\n    }\n    treasuryContexts {\n      id\n      scheduleTypeId\n      archived\n      label\n      color\n      iconUrl\n      position\n      workspaceLabel\n      entryCount\n      lineCount\n      budgetCount\n    }\n    treasuryRelations {\n      ...TreasuryRelationFields\n    }\n  }\n"): typeof import('./graphql').TreasurySettingsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryEntrySearch($text: String!) {\n    treasuryEntrySearch(text: $text, limit: 20) {\n      id\n      date\n      label\n      amount\n      status\n      recurrence\n      archived\n      draft\n      accountLabel\n      lines {\n        id\n        label\n        mode\n        value\n      }\n    }\n  }\n"): typeof import('./graphql').TreasuryEntrySearchDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTreasuryPaymentMethod($input: TreasuryPaymentMethodInput!) {\n    createTreasuryPaymentMethod(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTreasuryPaymentMethodDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryPaymentMethod($id: ID!, $input: TreasuryPaymentMethodPatch!) {\n    updateTreasuryPaymentMethod(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryPaymentMethodDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTreasuryPaymentMethod($id: ID!) {\n    deleteTreasuryPaymentMethod(id: $id)\n  }\n"): typeof import('./graphql').DeleteTreasuryPaymentMethodDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTreasuryCounterparty($input: TreasuryCounterpartyInput!) {\n    createTreasuryCounterparty(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTreasuryCounterpartyDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryCounterparty($id: ID!, $input: TreasuryCounterpartyPatch!) {\n    updateTreasuryCounterparty(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryCounterpartyDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTreasuryCounterparty($id: ID!) {\n    deleteTreasuryCounterparty(id: $id)\n  }\n"): typeof import('./graphql').DeleteTreasuryCounterpartyDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTreasuryAccount($input: TreasuryAccountInput!) {\n    createTreasuryAccount(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTreasuryAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryAccount($id: ID!, $input: TreasuryAccountPatch!) {\n    updateTreasuryAccount(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTreasuryAccount($id: ID!) {\n    deleteTreasuryAccount(id: $id)\n  }\n"): typeof import('./graphql').DeleteTreasuryAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTreasuryEntry($input: TreasuryEntryInput!, $draft: Boolean) {\n    createTreasuryEntry(input: $input, draft: $draft) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTreasuryEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryEntry($id: ID!, $input: TreasuryEntryPatch!) {\n    updateTreasuryEntry(id: $id, input: $input) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddTreasuryEntryLine($entryId: ID!, $input: TreasuryEntryLineInput!) {\n    addTreasuryEntryLine(entryId: $entryId, input: $input) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').AddTreasuryEntryLineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DuplicateTreasuryEntryLines($lineIds: [ID!]!) {\n    duplicateTreasuryEntryLines(lineIds: $lineIds) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').DuplicateTreasuryEntryLinesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryEntryLine($id: ID!, $input: TreasuryEntryLinePatch!, $lists: TreasuryEntryLineLists) {\n    updateTreasuryEntryLine(id: $id, input: $input, lists: $lists) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryEntryLineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveTreasuryEntryLine($id: ID!) {\n    removeTreasuryEntryLine(id: $id) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').RemoveTreasuryEntryLineDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PointTreasuryItems(\n    $entryIds: [ID!]\n    $lineIds: [ID!]\n    $occurrences: [TreasuryPointedOccurrenceInput!]\n    $lineOccurrences: [TreasuryPointedLineOccurrenceInput!]\n    $pointed: Boolean!\n  ) {\n    pointTreasuryItems(entryIds: $entryIds, lineIds: $lineIds, occurrences: $occurrences, lineOccurrences: $lineOccurrences, pointed: $pointed) {\n      ...TreasuryEntryFields\n    }\n  }\n"): typeof import('./graphql').PointTreasuryItemsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTreasuryEntry($id: ID!) {\n    deleteTreasuryEntry(id: $id)\n  }\n"): typeof import('./graphql').DeleteTreasuryEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RealizeTreasuryForecast($id: ID!, $occurrence: Date!, $date: Date!, $amount: Float!, $intoEntryId: ID, $partLineIds: [ID!], $partRest: Boolean) {\n    realizeTreasuryForecast(id: $id, occurrence: $occurrence, date: $date, amount: $amount, intoEntryId: $intoEntryId, partLineIds: $partLineIds, partRest: $partRest) {\n      id\n    }\n  }\n"): typeof import('./graphql').RealizeTreasuryForecastDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveTreasuryEntriesIntoSplit($entryIds: [ID!]!, $targetId: ID!, $copy: Boolean) {\n    moveTreasuryEntriesIntoSplit(entryIds: $entryIds, targetId: $targetId, copy: $copy) {\n      id\n      label\n    }\n  }\n"): typeof import('./graphql').MoveTreasuryEntriesIntoSplitDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation TransferTreasuryEntryLines($lineIds: [ID!]!, $targetId: ID!) {\n    transferTreasuryEntryLines(lineIds: $lineIds, targetId: $targetId) {\n      id\n      label\n    }\n  }\n"): typeof import('./graphql').TransferTreasuryEntryLinesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation TransferTreasuryEntryLinesToNewEntry($lineIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $cardId: ID, $debitMonth: String) {\n    transferTreasuryEntryLinesToNewEntry(lineIds: $lineIds, accountId: $accountId, date: $date, label: $label, cardId: $cardId, debitMonth: $debitMonth) {\n      id\n      label\n    }\n  }\n"): typeof import('./graphql').TransferTreasuryEntryLinesToNewEntryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation GroupTreasuryEntries($entryIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $amount: Float!, $copy: Boolean) {\n    groupTreasuryEntries(entryIds: $entryIds, accountId: $accountId, date: $date, label: $label, amount: $amount, copy: $copy) {\n      id\n      label\n    }\n  }\n"): typeof import('./graphql').GroupTreasuryEntriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryCards {\n    treasuryCards {\n      id\n      label\n      color\n      iconUrl\n      position\n      archived\n      accountId\n      methodId\n      debitDay\n      entryCount\n    }\n  }\n"): typeof import('./graphql').TreasuryCardsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TreasuryCardDebitFields on TreasuryCardDebit {\n    cardId\n    label\n    accountId\n    month\n    day\n    doneOn\n    date\n    status\n    amount\n    archived\n    entries {\n      id\n    }\n    occurrences {\n      entryId\n      occurrence\n      amount\n      counted\n    }\n  }\n"): typeof import('./graphql').TreasuryCardDebitFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryCardDebits($toMonth: String!, $doneFrom: Date, $doneTo: Date, $drafts: Boolean) {\n    treasuryCardDebits(toMonth: $toMonth, doneFrom: $doneFrom, doneTo: $doneTo, drafts: $drafts) {\n      ...TreasuryCardDebitFields\n    }\n  }\n"): typeof import('./graphql').TreasuryCardDebitsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTreasuryCard($input: TreasuryCardInput!) {\n    createTreasuryCard(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTreasuryCardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryCard($id: ID!, $input: TreasuryCardPatch!) {\n    updateTreasuryCard(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryCardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTreasuryCard($id: ID!) {\n    deleteTreasuryCard(id: $id)\n  }\n"): typeof import('./graphql').DeleteTreasuryCardDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetTreasuryCardDebitDone($cardId: ID!, $month: String!, $date: Date) {\n    setTreasuryCardDebitDone(cardId: $cardId, month: $month, date: $date) {\n      cardId\n    }\n  }\n"): typeof import('./graphql').SetTreasuryCardDebitDoneDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetTreasuryBadgeAccount($accountId: ID) {\n    setTreasuryBadgeAccount(accountId: $accountId)\n  }\n"): typeof import('./graphql').SetTreasuryBadgeAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetDefaultCollectionAccount($accountId: ID) {\n    setDefaultCollectionAccount(accountId: $accountId)\n  }\n"): typeof import('./graphql').SetDefaultCollectionAccountDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query InvoiceTreasuryCategories {\n    invoiceTreasuryCategories {\n      invoiceCategoryIds\n      creditNoteCategoryIds\n    }\n  }\n"): typeof import('./graphql').InvoiceTreasuryCategoriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetInvoiceTreasuryCategories($invoiceCategoryIds: [ID!], $creditNoteCategoryIds: [ID!]) {\n    setInvoiceTreasuryCategories(invoiceCategoryIds: $invoiceCategoryIds, creditNoteCategoryIds: $creditNoteCategoryIds)\n  }\n"): typeof import('./graphql').SetInvoiceTreasuryCategoriesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddTreasuryMember($contributorId: ID, $name: String, $confirmLoss: Boolean) {\n    addTreasuryMember(contributorId: $contributorId, name: $name, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddTreasuryMemberDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveTreasuryMember($contributorId: ID!, $confirmLoss: Boolean) {\n    removeTreasuryMember(contributorId: $contributorId, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').RemoveTreasuryMemberDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryMember($contributorId: ID!, $input: TreasuryMemberDetailsInput!, $confirmLoss: Boolean) {\n    updateTreasuryMember(contributorId: $contributorId, input: $input, confirmLoss: $confirmLoss) {\n      ...ContributorFields\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryMemberDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTreasuryRelation($input: TreasuryRelationInput!, $confirmLoss: Boolean) {\n    createTreasuryRelation(input: $input, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateTreasuryRelationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryRelation($id: ID!, $input: TreasuryRelationPatch!, $confirmLoss: Boolean) {\n    updateTreasuryRelation(id: $id, input: $input, confirmLoss: $confirmLoss) {\n      ...TreasuryRelationFields\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryRelationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTreasuryRelation($id: ID!, $confirmLoss: Boolean) {\n    deleteTreasuryRelation(id: $id, confirmLoss: $confirmLoss)\n  }\n"): typeof import('./graphql').DeleteTreasuryRelationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation TurnTreasuryMemberIntoRelation($contributorId: ID!, $confirmLoss: Boolean) {\n    turnTreasuryMemberIntoRelation(contributorId: $contributorId, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n"): typeof import('./graphql').TurnTreasuryMemberIntoRelationDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation TurnTreasuryRelationIntoMember($id: ID!, $confirmLoss: Boolean) {\n    turnTreasuryRelationIntoMember(id: $id, confirmLoss: $confirmLoss) {\n      id\n    }\n  }\n"): typeof import('./graphql').TurnTreasuryRelationIntoMemberDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveTreasuryContext($id: ID, $input: LabelColorInput!) {\n    saveTreasuryContext(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').SaveTreasuryContextDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TreasuryBudgetFields on TreasuryBudget {\n    id\n    archived\n    draft\n    month\n    memberId\n    relationId\n    contextId\n    categoryIds\n    amount\n    repeatEvery\n    repeatUntil\n  }\n"): typeof import('./graphql').TreasuryBudgetFieldsFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryBudgets($from: String!, $to: String!) {\n    treasuryBudgets {\n      ...TreasuryBudgetFields\n    }\n    treasuryBudgetReport(from: $from, to: $to) {\n      month\n      memberId\n      relationId\n      contextId\n      categoryIds\n      budget\n      actual\n      forecast\n      budgeted\n    }\n  }\n"): typeof import('./graphql').TreasuryBudgetsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateTreasuryBudget($input: TreasuryBudgetInput!, $draft: Boolean) {\n    createTreasuryBudget(input: $input, draft: $draft) {\n      ...TreasuryBudgetFields\n    }\n  }\n"): typeof import('./graphql').CreateTreasuryBudgetDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateTreasuryBudget($id: ID!, $input: TreasuryBudgetPatch!) {\n    updateTreasuryBudget(id: $id, input: $input) {\n      ...TreasuryBudgetFields\n    }\n  }\n"): typeof import('./graphql').UpdateTreasuryBudgetDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteTreasuryBudget($id: ID!) {\n    deleteTreasuryBudget(id: $id)\n  }\n"): typeof import('./graphql').DeleteTreasuryBudgetDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryBudgetChart($from: String, $to: String!) {\n    treasuryBudgetChart(from: $from, to: $to) {\n      kind\n      month\n      memberId\n      relationId\n      contextId\n      categoryIds\n      direction\n      budget\n      actual\n      forecast\n    }\n  }\n"): typeof import('./graphql').TreasuryBudgetChartDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query TreasuryLoans($until: Date!) {\n    treasuryLoans(until: $until) {\n      relationId\n      balance\n      forecastBalance\n      totalBalance\n      out\n      in\n      items {\n        lineId\n        entryId\n        status\n        date\n        label\n        amount\n      }\n    }\n  }\n"): typeof import('./graphql').TreasuryLoansDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ImportTreasuryStatement($accountId: ID!, $mapping: JSON, $rows: [TreasuryStatementRowInput!]!) {\n    importTreasuryStatement(accountId: $accountId, mapping: $mapping, rows: $rows)\n  }\n"): typeof import('./graphql').ImportTreasuryStatementDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Workspaces {\n    workspaces {\n      id\n      label\n      kind\n      position\n      notifyElsewhere\n      weekStart\n      weekEnd\n    }\n    currentWorkspaceId\n  }\n"): typeof import('./graphql').WorkspacesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateWorkspace($input: WorkspaceInput!) {\n    createWorkspace(input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').CreateWorkspaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PersonalSwitchLosses($id: ID!) {\n    personalSwitchLosses(id: $id) {\n      dashboards\n      charts\n      trimmedCharts\n    }\n  }\n"): typeof import('./graphql').PersonalSwitchLossesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateWorkspace($id: ID!, $input: WorkspacePatch!) {\n    updateWorkspace(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateWorkspaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetWorkspaceNotifications($id: ID!, $sources: [NotificationSource!]!) {\n    setWorkspaceNotifications(id: $id, sources: $sources) {\n      id\n    }\n  }\n"): typeof import('./graphql').SetWorkspaceNotificationsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetWorkspaceWeek($id: ID!, $start: Int!, $end: Int!) {\n    setWorkspaceWeek(id: $id, start: $start, end: $end) {\n      id\n    }\n  }\n"): typeof import('./graphql').SetWorkspaceWeekDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveWorkspace($id: ID!, $index: Int!) {\n    moveWorkspace(id: $id, index: $index)\n  }\n"): typeof import('./graphql').MoveWorkspaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteWorkspace($id: ID!) {\n    deleteWorkspace(id: $id)\n  }\n"): typeof import('./graphql').DeleteWorkspaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ElsewhereAlarms {\n    alarms {\n      ...AlarmFields\n      task {\n        id\n        number\n        label\n        projectId\n      }\n      project {\n        id\n        label\n      }\n    }\n    projects {\n      id\n      label\n      parentId\n    }\n    runningTimeEntries {\n      id\n      projectId\n      taskIds\n      startedAt\n      endedAt\n      pausedAt\n      pausedSeconds\n      duration\n    }\n  }\n"): typeof import('./graphql').ElsewhereAlarmsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ElsewhereReminders {\n    tasks {\n      id\n      number\n      label\n      projectId\n      closed\n      archived\n      draft\n      startDate\n      effectiveMinDate\n      effectiveDeadline\n      effective {\n        hours\n      }\n      reminders {\n        ...ReminderFields\n      }\n    }\n    routines {\n      id\n      label\n      archived\n      draft\n      location\n      currentDate\n      reminders {\n        ...ReminderFields\n      }\n      reminderOccurrences {\n        date\n        dueDate\n        day\n        firstDay\n        slots {\n          slot\n          fromTime\n          dueTime\n          endDays\n        }\n        openingSlots {\n          slot\n          fromTime\n          dueTime\n          endDays\n        }\n      }\n      slots {\n        ...OccurrenceSlotFields\n      }\n    }\n    workSchedules {\n      id\n      archived\n      label\n      startDate\n      endDate\n      typeId\n      ephemeris\n      cases\n      exceptions\n      reminders {\n        ...ReminderFields\n      }\n    }\n    birthdays {\n      id\n      name\n      birthDate\n      reminders {\n        ...ReminderFields\n      }\n    }\n  }\n"): typeof import('./graphql').ElsewhereRemindersDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ElsewhereMarkAlarmFired($id: ID!, $at: DateTime!) {\n    markAlarmFired(id: $id, at: $at)\n  }\n"): typeof import('./graphql').ElsewhereMarkAlarmFiredDocument;


export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}
