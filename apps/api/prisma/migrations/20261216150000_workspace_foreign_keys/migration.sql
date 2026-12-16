-- A row and the row its foreign key points at belong to the same workspace: each such key holds the workspace,
-- (key, workspaceId) -> (id, workspaceId), on a unique (id, workspaceId) of the table pointed at. A key that empties
-- itself when the row pointed at is deleted (ON DELETE SET NULL) keeps its own key, and gets the one with the workspace
-- besides, checked at the end of the transaction (DEFERRABLE INITIALLY DEFERRED: by then the deletion has emptied it;
-- PostgreSQL before 15 cannot empty only some columns of a key). Keys that may point at another workspace stay simple:
-- a subscription to a calendar or a schedule type of another workspace, a budget context made from a schedule type
-- shared by another workspace.
-- A timer of the user launched for an item has a workspace, that of the item (`Countdown_item_workspace_check`).
-- Read-only check first: no row may point at a row of another workspace; the migration fails, naming each key and its
-- count, while one does (nothing is changed or removed).
BEGIN;

DO $$
DECLARE
  key record;
  found bigint;
  wrong text := '';
BEGIN
  FOR key IN SELECT * FROM (VALUES
    ('Countdown', 'Countdown_taskId_workspaceId_fkey', 'Task', ARRAY['taskId'], ARRAY['id']),
    ('Countdown', 'Countdown_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('Countdown', 'Countdown_eventId_workspaceId_fkey', 'CalendarEvent', ARRAY['eventId'], ARRAY['id']),
    ('Countdown', 'Countdown_listId_workspaceId_fkey', 'List', ARRAY['listId'], ARRAY['id']),
    ('SavedCountdown', 'SavedCountdown_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('TaskAutomation', 'TaskAutomation_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('Category', 'Category_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('Category', 'Category_parentId_workspaceId_fkey', 'Category', ARRAY['parentId'], ARRAY['id']),
    ('Client', 'Client_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('ClientService', 'ClientService_clientId_workspaceId_fkey', 'Client', ARRAY['clientId'], ARRAY['id']),
    ('ClientContact', 'ClientContact_clientId_workspaceId_fkey', 'Client', ARRAY['clientId'], ARRAY['id']),
    ('ClientContact', 'ClientContact_serviceId_workspaceId_fkey', 'ClientService', ARRAY['serviceId'], ARRAY['id']),
    ('Project', 'Project_clientId_workspaceId_fkey', 'Client', ARRAY['clientId'], ARRAY['id']),
    ('Project', 'Project_parentId_workspaceId_fkey', 'Project', ARRAY['parentId'], ARRAY['id']),
    ('Project', 'Project_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('Project', 'Project_statusId_workspaceId_fkey', 'ProjectStatus', ARRAY['statusId'], ARRAY['id']),
    ('ProjectStatus', 'ProjectStatus_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('Contributor', 'Contributor_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('Contributor', 'Contributor_contactId_workspaceId_fkey', 'ClientContact', ARRAY['contactId'], ARRAY['id']),
    ('TaskStatus', 'TaskStatus_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('TaskPriority', 'TaskPriority_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('TaskType', 'TaskType_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('Task', 'Task_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('Task', 'Task_statusId_workspaceId_fkey', 'TaskStatus', ARRAY['statusId'], ARRAY['id']),
    ('Task', 'Task_priorityId_workspaceId_fkey', 'TaskPriority', ARRAY['priorityId'], ARRAY['id']),
    ('Task', 'Task_typeId_workspaceId_fkey', 'TaskType', ARRAY['typeId'], ARRAY['id']),
    ('Task', 'Task_milestoneId_workspaceId_fkey', 'Milestone', ARRAY['milestoneId'], ARRAY['id']),
    ('Task', 'Task_parentId_workspaceId_fkey', 'Task', ARRAY['parentId'], ARRAY['id']),
    ('TaskStatusChange', 'TaskStatusChange_taskId_workspaceId_fkey', 'Task', ARRAY['taskId'], ARRAY['id']),
    ('TaskBlock', 'TaskBlock_blockerId_workspaceId_fkey', 'Task', ARRAY['blockerId'], ARRAY['id']),
    ('TaskBlock', 'TaskBlock_blockedId_workspaceId_fkey', 'Task', ARRAY['blockedId'], ARRAY['id']),
    ('TaskRelation', 'TaskRelation_taskAId_workspaceId_fkey', 'Task', ARRAY['taskAId'], ARRAY['id']),
    ('TaskRelation', 'TaskRelation_taskBId_workspaceId_fkey', 'Task', ARRAY['taskBId'], ARRAY['id']),
    ('Comment', 'Comment_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('Comment', 'Comment_eventId_workspaceId_fkey', 'CalendarEvent', ARRAY['eventId'], ARRAY['id']),
    ('Comment', 'Comment_scheduleId_workspaceId_fkey', 'WorkSchedule', ARRAY['scheduleId'], ARRAY['id']),
    ('Comment', 'Comment_timeEntryId_workspaceId_fkey', 'TimeEntry', ARRAY['timeEntryId'], ARRAY['id']),
    ('Comment', 'Comment_shoppingListId_workspaceId_fkey', 'ShoppingList', ARRAY['shoppingListId'], ARRAY['id']),
    ('Comment', 'Comment_shoppingProductId_workspaceId_fkey', 'ShoppingProduct', ARRAY['shoppingProductId'], ARRAY['id']),
    ('Comment', 'Comment_shoppingItemId_workspaceId_fkey', 'ShoppingItem', ARRAY['shoppingItemId'], ARRAY['id']),
    ('Comment', 'Comment_listItemId_workspaceId_fkey', 'ListItem', ARRAY['listItemId'], ARRAY['id']),
    ('Comment', 'Comment_documentId_workspaceId_fkey', 'AccountingDocument', ARRAY['documentId'], ARRAY['id']),
    ('Comment', 'Comment_importedDocumentId_workspaceId_fkey', 'ImportedDocument', ARRAY['importedDocumentId'], ARRAY['id']),
    ('Comment', 'Comment_catalogItemId_workspaceId_fkey', 'CatalogItem', ARRAY['catalogItemId'], ARRAY['id']),
    ('Comment', 'Comment_treasuryEntryId_workspaceId_fkey', 'TreasuryEntry', ARRAY['treasuryEntryId'], ARRAY['id']),
    ('Comment', 'Comment_budgetId_workspaceId_fkey', 'TreasuryBudget', ARRAY['budgetId'], ARRAY['id']),
    ('Comment', 'Comment_relationId_workspaceId_fkey', 'TreasuryRelation', ARRAY['relationId'], ARRAY['id']),
    ('Comment', 'Comment_libraryDocumentId_workspaceId_fkey', 'LibraryDocument', ARRAY['libraryDocumentId'], ARRAY['id']),
    ('Comment', 'Comment_taskId_workspaceId_fkey', 'Task', ARRAY['taskId'], ARRAY['id']),
    ('TaskView', 'TaskView_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('Milestone', 'Milestone_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('Sprint', 'Sprint_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('GithubProjectLink', 'GithubProjectLink_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('GithubStatusOption', 'GithubStatusOption_linkId_workspaceId_fkey', 'GithubProjectLink', ARRAY['linkId'], ARRAY['id']),
    ('GithubStatusOption', 'GithubStatusOption_statusId_workspaceId_fkey', 'TaskStatus', ARRAY['statusId'], ARRAY['id']),
    ('GithubPriorityOption', 'GithubPriorityOption_linkId_workspaceId_fkey', 'GithubProjectLink', ARRAY['linkId'], ARRAY['id']),
    ('GithubPriorityOption', 'GithubPriorityOption_priorityId_workspaceId_fkey', 'TaskPriority', ARRAY['priorityId'], ARRAY['id']),
    ('GithubTypeOption', 'GithubTypeOption_linkId_workspaceId_fkey', 'GithubProjectLink', ARRAY['linkId'], ARRAY['id']),
    ('GithubTypeOption', 'GithubTypeOption_typeId_workspaceId_fkey', 'TaskType', ARRAY['typeId'], ARRAY['id']),
    ('Dashboard', 'Dashboard_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('DashboardChart', 'DashboardChart_dashboardId_workspaceId_fkey', 'Dashboard', ARRAY['dashboardId'], ARRAY['id']),
    ('DocumentFolder', 'DocumentFolder_parentId_workspaceId_fkey', 'DocumentFolder', ARRAY['parentId'], ARRAY['id']),
    ('LibraryDocument', 'LibraryDocument_folderId_workspaceId_fkey', 'DocumentFolder', ARRAY['folderId'], ARRAY['id']),
    ('LibraryDocument', 'LibraryDocument_attachmentId_workspaceId_fkey', 'Attachment', ARRAY['attachmentId'], ARRAY['id']),
    ('Attachment', 'Attachment_mailMessageId_workspaceId_fkey', 'MailMessage', ARRAY['mailMessageId'], ARRAY['id']),
    ('Attachment', 'Attachment_accountingDocumentId_workspaceId_fkey', 'AccountingDocument', ARRAY['accountingDocumentId'], ARRAY['id']),
    ('TimeEntry', 'TimeEntry_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('TimeEntry', 'TimeEntry_documentId_workspaceId_fkey', 'AccountingDocument', ARRAY['documentId'], ARRAY['id']),
    ('TimeEntryEvent', 'TimeEntryEvent_timeEntryId_workspaceId_fkey', 'TimeEntry', ARRAY['timeEntryId'], ARRAY['id']),
    ('TimeEntryEvent', 'TimeEntryEvent_eventId_workspaceId_fkey', 'CalendarEvent', ARRAY['eventId'], ARRAY['id']),
    ('Alarm', 'Alarm_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('Alarm', 'Alarm_taskId_workspaceId_fkey', 'Task', ARRAY['taskId'], ARRAY['id']),
    ('MailMessage', 'MailMessage_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('MailMessage', 'MailMessage_accountId_workspaceId_fkey', 'MailAccount', ARRAY['accountId'], ARRAY['id']),
    ('MailLabel', 'MailLabel_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('MailSearch', 'MailSearch_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('MailMark', 'MailMark_accountId_workspaceId_fkey', 'MailAccount', ARRAY['accountId'], ARRAY['id']),
    ('MailMarkLabel', 'MailMarkLabel_accountId_messageId_workspaceId_fkey', 'MailMark', ARRAY['accountId', 'messageId'], ARRAY['accountId', 'messageId']),
    ('MailMarkLabel', 'MailMarkLabel_labelId_workspaceId_fkey', 'MailLabel', ARRAY['labelId'], ARRAY['id']),
    ('ScheduledMail', 'ScheduledMail_accountId_workspaceId_fkey', 'MailAccount', ARRAY['accountId'], ARRAY['id']),
    ('ScheduledMail', 'ScheduledMail_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('MailFolderCursor', 'MailFolderCursor_accountId_workspaceId_fkey', 'MailAccount', ARRAY['accountId'], ARRAY['id']),
    ('Calendar', 'Calendar_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('CalendarEvent', 'CalendarEvent_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('CalendarEvent', 'CalendarEvent_calendarId_workspaceId_fkey', 'Calendar', ARRAY['calendarId'], ARRAY['id']),
    ('CalendarEvent', 'CalendarEvent_postponedFromId_workspaceId_fkey', 'CalendarEvent', ARRAY['postponedFromId'], ARRAY['id']),
    ('CalendarEventRoutine', 'CalendarEventRoutine_eventId_workspaceId_fkey', 'CalendarEvent', ARRAY['eventId'], ARRAY['id']),
    ('CalendarEventRoutine', 'CalendarEventRoutine_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('CalendarEventException', 'CalendarEventException_eventId_workspaceId_fkey', 'CalendarEvent', ARRAY['eventId'], ARRAY['id']),
    ('ScheduleType', 'ScheduleType_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('WorkSchedule', 'WorkSchedule_typeId_workspaceId_fkey', 'ScheduleType', ARRAY['typeId'], ARRAY['id']),
    ('CompanyProfile', 'CompanyProfile_logoId_workspaceId_fkey', 'Attachment', ARRAY['logoId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_clientId_workspaceId_fkey', 'Client', ARRAY['clientId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_serviceId_workspaceId_fkey', 'ClientService', ARRAY['serviceId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_contactId_workspaceId_fkey', 'ClientContact', ARRAY['contactId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_sourceId_workspaceId_fkey', 'AccountingDocument', ARRAY['sourceId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_importedSourceId_workspaceId_fkey', 'ImportedDocument', ARRAY['importedSourceId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_logoId_workspaceId_fkey', 'Attachment', ARRAY['logoId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_trackingStatusId_workspaceId_fkey', 'DocumentStatus', ARRAY['trackingStatusId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_signedAttachmentId_workspaceId_fkey', 'Attachment', ARRAY['signedAttachmentId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_collectionAccountId_workspaceId_fkey', 'TreasuryAccount', ARRAY['collectionAccountId'], ARRAY['id']),
    ('AccountingDocument', 'AccountingDocument_recurringId_workspaceId_fkey', 'RecurringInvoice', ARRAY['recurringId'], ARRAY['id']),
    ('AccountingLine', 'AccountingLine_documentId_workspaceId_fkey', 'AccountingDocument', ARRAY['documentId'], ARRAY['id']),
    ('AccountingLine', 'AccountingLine_deductedDocumentId_workspaceId_fkey', 'AccountingDocument', ARRAY['deductedDocumentId'], ARRAY['id']),
    ('RecurringInvoice', 'RecurringInvoice_templateId_workspaceId_fkey', 'AccountingDocument', ARRAY['templateId'], ARRAY['id']),
    ('ProjectResource', 'ProjectResource_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('ProjectResource', 'ProjectResource_attachmentId_workspaceId_fkey', 'Attachment', ARRAY['attachmentId'], ARRAY['id']),
    ('ImportedDocument', 'ImportedDocument_clientId_workspaceId_fkey', 'Client', ARRAY['clientId'], ARRAY['id']),
    ('ImportedDocument', 'ImportedDocument_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('ImportedDocument', 'ImportedDocument_attachmentId_workspaceId_fkey', 'Attachment', ARRAY['attachmentId'], ARRAY['id']),
    ('ImportedDocument', 'ImportedDocument_trackingStatusId_workspaceId_fkey', 'DocumentStatus', ARRAY['trackingStatusId'], ARRAY['id']),
    ('ImportedDocument', 'ImportedDocument_collectionAccountId_workspaceId_fkey', 'TreasuryAccount', ARRAY['collectionAccountId'], ARRAY['id']),
    ('DocumentStatus', 'DocumentStatus_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('DocumentReminder', 'DocumentReminder_documentId_workspaceId_fkey', 'AccountingDocument', ARRAY['documentId'], ARRAY['id']),
    ('TreasuryAccount', 'TreasuryAccount_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_entryId_workspaceId_fkey', 'TreasuryEntry', ARRAY['entryId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_memberId_workspaceId_fkey', 'Contributor', ARRAY['memberId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_relationId_workspaceId_fkey', 'TreasuryRelation', ARRAY['relationId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_contextId_workspaceId_fkey', 'TreasuryContext', ARRAY['contextId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_counterpartyId_workspaceId_fkey', 'TreasuryCounterparty', ARRAY['counterpartyId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_realizedForecastId_workspaceId_fkey', 'TreasuryEntry', ARRAY['realizedForecastId'], ARRAY['id']),
    ('TreasuryEntryLine', 'TreasuryEntryLine_realizedLineId_workspaceId_fkey', 'TreasuryEntryLine', ARRAY['realizedLineId'], ARRAY['id']),
    ('TreasuryRelation', 'TreasuryRelation_contributorId_workspaceId_fkey', 'Contributor', ARRAY['contributorId'], ARRAY['id']),
    ('TreasuryBudget', 'TreasuryBudget_memberId_workspaceId_fkey', 'Contributor', ARRAY['memberId'], ARRAY['id']),
    ('TreasuryBudget', 'TreasuryBudget_relationId_workspaceId_fkey', 'TreasuryRelation', ARRAY['relationId'], ARRAY['id']),
    ('TreasuryBudget', 'TreasuryBudget_contextId_workspaceId_fkey', 'TreasuryContext', ARRAY['contextId'], ARRAY['id']),
    ('TreasuryPaymentMethod', 'TreasuryPaymentMethod_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('TreasuryCounterparty', 'TreasuryCounterparty_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_accountId_workspaceId_fkey', 'TreasuryAccount', ARRAY['accountId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_contextId_workspaceId_fkey', 'TreasuryContext', ARRAY['contextId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_methodId_workspaceId_fkey', 'TreasuryPaymentMethod', ARRAY['methodId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_clientId_workspaceId_fkey', 'Client', ARRAY['clientId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_counterpartyId_workspaceId_fkey', 'TreasuryCounterparty', ARRAY['counterpartyId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_realizedForecastId_workspaceId_fkey', 'TreasuryEntry', ARRAY['realizedForecastId'], ARRAY['id']),
    ('TreasuryEntry', 'TreasuryEntry_realizedLineId_workspaceId_fkey', 'TreasuryEntryLine', ARRAY['realizedLineId'], ARRAY['id']),
    ('TreasuryAllocation', 'TreasuryAllocation_entryId_workspaceId_fkey', 'TreasuryEntry', ARRAY['entryId'], ARRAY['id']),
    ('TreasuryAllocation', 'TreasuryAllocation_documentId_workspaceId_fkey', 'AccountingDocument', ARRAY['documentId'], ARRAY['id']),
    ('TreasuryAllocation', 'TreasuryAllocation_importedDocumentId_workspaceId_fkey', 'ImportedDocument', ARRAY['importedDocumentId'], ARRAY['id']),
    ('Place', 'Place_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('Place', 'Place_parentId_workspaceId_fkey', 'Place', ARRAY['parentId'], ARRAY['id']),
    ('ShoppingStore', 'ShoppingStore_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('ShoppingStorage', 'ShoppingStorage_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('ShoppingUnit', 'ShoppingUnit_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('ShoppingProduct', 'ShoppingProduct_categoryId_workspaceId_fkey', 'Category', ARRAY['categoryId'], ARRAY['id']),
    ('ShoppingProduct', 'ShoppingProduct_storeId_workspaceId_fkey', 'ShoppingStore', ARRAY['storeId'], ARRAY['id']),
    ('ShoppingProduct', 'ShoppingProduct_unitId_workspaceId_fkey', 'ShoppingUnit', ARRAY['unitId'], ARRAY['id']),
    ('ShoppingProduct', 'ShoppingProduct_storageId_workspaceId_fkey', 'ShoppingStorage', ARRAY['storageId'], ARRAY['id']),
    ('ShoppingProduct', 'ShoppingProduct_stockLocationId_workspaceId_fkey', 'StockLocation', ARRAY['stockLocationId'], ARRAY['id']),
    ('ShoppingList', 'ShoppingList_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('ShoppingList', 'ShoppingList_entryId_workspaceId_fkey', 'TreasuryEntry', ARRAY['entryId'], ARRAY['id']),
    ('ShoppingListRoutine', 'ShoppingListRoutine_shoppingListId_workspaceId_fkey', 'ShoppingList', ARRAY['shoppingListId'], ARRAY['id']),
    ('ShoppingListRoutine', 'ShoppingListRoutine_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('ShoppingListRoutineMerge', 'ShoppingListRoutineMerge_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('ShoppingListRoutineMerge', 'ShoppingListRoutineMerge_shoppingListId_workspaceId_fkey', 'ShoppingList', ARRAY['shoppingListId'], ARRAY['id']),
    ('ShoppingOrder', 'ShoppingOrder_shoppingListId_workspaceId_fkey', 'ShoppingList', ARRAY['shoppingListId'], ARRAY['id']),
    ('ShoppingOrder', 'ShoppingOrder_storeId_workspaceId_fkey', 'ShoppingStore', ARRAY['storeId'], ARRAY['id']),
    ('ShoppingOrder', 'ShoppingOrder_entryId_workspaceId_fkey', 'TreasuryEntry', ARRAY['entryId'], ARRAY['id']),
    ('ShoppingOrder', 'ShoppingOrder_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_shoppingListId_workspaceId_fkey', 'ShoppingList', ARRAY['shoppingListId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_orderId_holderId_workspaceId_fkey', 'ShoppingOrder', ARRAY['orderId', 'holderId'], ARRAY['id', 'holderId']),
    ('ShoppingItem', 'ShoppingItem_productId_workspaceId_fkey', 'ShoppingProduct', ARRAY['productId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_categoryId_workspaceId_fkey', 'Category', ARRAY['categoryId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_storeId_workspaceId_fkey', 'ShoppingStore', ARRAY['storeId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_unitId_workspaceId_fkey', 'ShoppingUnit', ARRAY['unitId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_storageId_workspaceId_fkey', 'ShoppingStorage', ARRAY['storageId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_deliveryId_workspaceId_fkey', 'ShoppingDelivery', ARRAY['deliveryId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_replacementId_workspaceId_fkey', 'ShoppingProduct', ARRAY['replacementId'], ARRAY['id']),
    ('ShoppingItem', 'ShoppingItem_refundEntryId_workspaceId_fkey', 'TreasuryEntry', ARRAY['refundEntryId'], ARRAY['id']),
    ('StockLocation', 'StockLocation_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('StockLocation', 'StockLocation_parentId_workspaceId_fkey', 'StockLocation', ARRAY['parentId'], ARRAY['id']),
    ('StockLot', 'StockLot_productId_workspaceId_fkey', 'ShoppingProduct', ARRAY['productId'], ARRAY['id']),
    ('StockLot', 'StockLot_locationId_workspaceId_fkey', 'StockLocation', ARRAY['locationId'], ARRAY['id']),
    ('StockMovement', 'StockMovement_productId_workspaceId_fkey', 'ShoppingProduct', ARRAY['productId'], ARRAY['id']),
    ('StockMovement', 'StockMovement_locationId_workspaceId_fkey', 'StockLocation', ARRAY['locationId'], ARRAY['id']),
    ('StockMovement', 'StockMovement_lotId_workspaceId_fkey', 'StockLot', ARRAY['lotId'], ARRAY['id']),
    ('StockMovement', 'StockMovement_shoppingItemId_workspaceId_fkey', 'ShoppingItem', ARRAY['shoppingItemId'], ARRAY['id']),
    ('StockMovement', 'StockMovement_listId_workspaceId_fkey', 'List', ARRAY['listId'], ARRAY['id']),
    ('StockMovement', 'StockMovement_checklistItemId_workspaceId_fkey', 'ChecklistItem', ARRAY['checklistItemId'], ARRAY['id']),
    ('ShoppingDelivery', 'ShoppingDelivery_orderId_workspaceId_fkey', 'ShoppingOrder', ARRAY['orderId'], ARRAY['id']),
    ('List', 'List_iconId_workspaceId_fkey', 'Icon', ARRAY['iconId'], ARRAY['id']),
    ('List', 'List_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('ListItem', 'ListItem_listId_workspaceId_fkey', 'List', ARRAY['listId'], ARRAY['id']),
    ('ListItem', 'ListItem_productId_workspaceId_fkey', 'ShoppingProduct', ARRAY['productId'], ARRAY['id']),
    ('ListItem', 'ListItem_childListId_workspaceId_fkey', 'List', ARRAY['childListId'], ARRAY['id']),
    ('ListItem', 'ListItem_categoryId_workspaceId_fkey', 'Category', ARRAY['categoryId'], ARRAY['id']),
    ('ListItem', 'ListItem_unitId_workspaceId_fkey', 'ShoppingUnit', ARRAY['unitId'], ARRAY['id']),
    ('ListItem', 'ListItem_storeId_workspaceId_fkey', 'ShoppingStore', ARRAY['storeId'], ARRAY['id']),
    ('ListItem', 'ListItem_storageId_workspaceId_fkey', 'ShoppingStorage', ARRAY['storageId'], ARRAY['id']),
    ('ShoppingItemSource', 'ShoppingItemSource_itemId_workspaceId_fkey', 'ShoppingItem', ARRAY['itemId'], ARRAY['id']),
    ('ShoppingItemSource', 'ShoppingItemSource_listId_workspaceId_fkey', 'List', ARRAY['listId'], ARRAY['id']),
    ('ChecklistItemSource', 'ChecklistItemSource_itemId_workspaceId_fkey', 'ChecklistItem', ARRAY['itemId'], ARRAY['id']),
    ('ChecklistItemSource', 'ChecklistItemSource_listId_workspaceId_fkey', 'List', ARRAY['listId'], ARRAY['id']),
    ('ListLink', 'ListLink_listId_workspaceId_fkey', 'List', ARRAY['listId'], ARRAY['id']),
    ('ListLink', 'ListLink_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('ListLink', 'ListLink_eventId_workspaceId_fkey', 'CalendarEvent', ARRAY['eventId'], ARRAY['id']),
    ('ListLink', 'ListLink_taskId_workspaceId_fkey', 'Task', ARRAY['taskId'], ARRAY['id']),
    ('Checklist', 'Checklist_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('Checklist', 'Checklist_eventId_workspaceId_fkey', 'CalendarEvent', ARRAY['eventId'], ARRAY['id']),
    ('Checklist', 'Checklist_taskId_workspaceId_fkey', 'Task', ARRAY['taskId'], ARRAY['id']),
    ('ChecklistItem', 'ChecklistItem_checklistId_workspaceId_fkey', 'Checklist', ARRAY['checklistId'], ARRAY['id']),
    ('ChecklistItem', 'ChecklistItem_productId_workspaceId_fkey', 'ShoppingProduct', ARRAY['productId'], ARRAY['id']),
    ('ChecklistItem', 'ChecklistItem_categoryId_workspaceId_fkey', 'Category', ARRAY['categoryId'], ARRAY['id']),
    ('ChecklistItem', 'ChecklistItem_unitId_workspaceId_fkey', 'ShoppingUnit', ARRAY['unitId'], ARRAY['id']),
    ('Routine', 'Routine_priorityId_workspaceId_fkey', 'TaskPriority', ARRAY['priorityId'], ARRAY['id']),
    ('Routine', 'Routine_typeId_workspaceId_fkey', 'TaskType', ARRAY['typeId'], ARRAY['id']),
    ('Routine', 'Routine_parentId_workspaceId_fkey', 'Routine', ARRAY['parentId'], ARRAY['id']),
    ('Routine', 'Routine_scheduleId_workspaceId_fkey', 'WorkSchedule', ARRAY['scheduleId'], ARRAY['id']),
    ('Routine', 'Routine_projectId_workspaceId_fkey', 'Project', ARRAY['projectId'], ARRAY['id']),
    ('RoutineDependency', 'RoutineDependency_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id']),
    ('RoutineDependency', 'RoutineDependency_requiredId_workspaceId_fkey', 'Routine', ARRAY['requiredId'], ARRAY['id']),
    ('RoutineRelation', 'RoutineRelation_routineAId_workspaceId_fkey', 'Routine', ARRAY['routineAId'], ARRAY['id']),
    ('RoutineRelation', 'RoutineRelation_routineBId_workspaceId_fkey', 'Routine', ARRAY['routineBId'], ARRAY['id']),
    ('RoutineCheck', 'RoutineCheck_routineId_workspaceId_fkey', 'Routine', ARRAY['routineId'], ARRAY['id'])
  ) AS keys (source, name, target, cols, refs)
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM %I AS s JOIN %I AS t ON %s WHERE t."workspaceId" <> s."workspaceId"',
      key.source,
      key.target,
      (SELECT string_agg(format('t.%I = s.%I', key.refs[i], key.cols[i]), ' AND ') FROM generate_subscripts(key.cols, 1) AS i)
    ) INTO found;
    IF found > 0 THEN
      wrong := wrong || format(E'\n%s : %s', key.name, found);
    END IF;
  END LOOP;
  -- A timer launched for an item has the workspace of that item (a key with an empty workspace would check nothing).
  SELECT count(*) INTO found FROM "Countdown"
  WHERE "workspaceId" IS NULL AND num_nonnulls("taskId", "routineId", "eventId", "listId") > 0;
  IF found > 0 THEN
    wrong := wrong || format(E'\nCountdown_item_workspace_check : %s', found);
  END IF;
  IF wrong <> '' THEN
    RAISE EXCEPTION 'Lignes qui pointent vers une ligne d’un autre espace (clé : nombre) :%', wrong;
  END IF;
END $$;

-- DropForeignKey
ALTER TABLE "AccountingDocument" DROP CONSTRAINT "AccountingDocument_clientId_fkey";

-- DropForeignKey
ALTER TABLE "AccountingDocument" DROP CONSTRAINT "AccountingDocument_collectionAccountId_fkey";

-- DropForeignKey
ALTER TABLE "AccountingDocument" DROP CONSTRAINT "AccountingDocument_sourceId_fkey";

-- DropForeignKey
ALTER TABLE "AccountingLine" DROP CONSTRAINT "AccountingLine_documentId_fkey";

-- DropForeignKey
ALTER TABLE "Alarm" DROP CONSTRAINT "Alarm_taskId_fkey";

-- DropForeignKey
ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_accountingDocumentId_fkey";

-- DropForeignKey
ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_mailMessageId_fkey";

-- DropForeignKey
ALTER TABLE "CalendarEvent" DROP CONSTRAINT "CalendarEvent_calendarId_fkey";

-- DropForeignKey
ALTER TABLE "CalendarEventException" DROP CONSTRAINT "CalendarEventException_eventId_fkey";

-- DropForeignKey
ALTER TABLE "CalendarEventRoutine" DROP CONSTRAINT "CalendarEventRoutine_eventId_fkey";

-- DropForeignKey
ALTER TABLE "CalendarEventRoutine" DROP CONSTRAINT "CalendarEventRoutine_routineId_fkey";

-- DropForeignKey
ALTER TABLE "Checklist" DROP CONSTRAINT "Checklist_eventId_fkey";

-- DropForeignKey
ALTER TABLE "Checklist" DROP CONSTRAINT "Checklist_routineId_fkey";

-- DropForeignKey
ALTER TABLE "Checklist" DROP CONSTRAINT "Checklist_taskId_fkey";

-- DropForeignKey
ALTER TABLE "ChecklistItem" DROP CONSTRAINT "ChecklistItem_checklistId_fkey";

-- DropForeignKey
ALTER TABLE "ChecklistItemSource" DROP CONSTRAINT "ChecklistItemSource_itemId_fkey";

-- DropForeignKey
ALTER TABLE "ClientContact" DROP CONSTRAINT "ClientContact_clientId_fkey";

-- DropForeignKey
ALTER TABLE "ClientService" DROP CONSTRAINT "ClientService_clientId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_budgetId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_catalogItemId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_documentId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_eventId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_importedDocumentId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_libraryDocumentId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_listItemId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_relationId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_routineId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_scheduleId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_shoppingItemId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_shoppingListId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_shoppingProductId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_taskId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_timeEntryId_fkey";

-- DropForeignKey
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_treasuryEntryId_fkey";

-- DropForeignKey
ALTER TABLE "Dashboard" DROP CONSTRAINT "Dashboard_projectId_fkey";

-- DropForeignKey
ALTER TABLE "DashboardChart" DROP CONSTRAINT "DashboardChart_dashboardId_fkey";

-- DropForeignKey
ALTER TABLE "DocumentFolder" DROP CONSTRAINT "DocumentFolder_parentId_fkey";

-- DropForeignKey
ALTER TABLE "DocumentReminder" DROP CONSTRAINT "DocumentReminder_documentId_fkey";

-- DropForeignKey
ALTER TABLE "GithubPriorityOption" DROP CONSTRAINT "GithubPriorityOption_linkId_fkey";

-- DropForeignKey
ALTER TABLE "GithubPriorityOption" DROP CONSTRAINT "GithubPriorityOption_priorityId_fkey";

-- DropForeignKey
ALTER TABLE "GithubProjectLink" DROP CONSTRAINT "GithubProjectLink_projectId_fkey";

-- DropForeignKey
ALTER TABLE "GithubStatusOption" DROP CONSTRAINT "GithubStatusOption_linkId_fkey";

-- DropForeignKey
ALTER TABLE "GithubStatusOption" DROP CONSTRAINT "GithubStatusOption_statusId_fkey";

-- DropForeignKey
ALTER TABLE "GithubTypeOption" DROP CONSTRAINT "GithubTypeOption_linkId_fkey";

-- DropForeignKey
ALTER TABLE "GithubTypeOption" DROP CONSTRAINT "GithubTypeOption_typeId_fkey";

-- DropForeignKey
ALTER TABLE "ImportedDocument" DROP CONSTRAINT "ImportedDocument_collectionAccountId_fkey";

-- DropForeignKey
ALTER TABLE "LibraryDocument" DROP CONSTRAINT "LibraryDocument_attachmentId_fkey";

-- DropForeignKey
ALTER TABLE "LibraryDocument" DROP CONSTRAINT "LibraryDocument_folderId_fkey";

-- DropForeignKey
ALTER TABLE "ListItem" DROP CONSTRAINT "ListItem_childListId_fkey";

-- DropForeignKey
ALTER TABLE "ListItem" DROP CONSTRAINT "ListItem_listId_fkey";

-- DropForeignKey
ALTER TABLE "ListLink" DROP CONSTRAINT "ListLink_eventId_fkey";

-- DropForeignKey
ALTER TABLE "ListLink" DROP CONSTRAINT "ListLink_listId_fkey";

-- DropForeignKey
ALTER TABLE "ListLink" DROP CONSTRAINT "ListLink_routineId_fkey";

-- DropForeignKey
ALTER TABLE "ListLink" DROP CONSTRAINT "ListLink_taskId_fkey";

-- DropForeignKey
ALTER TABLE "MailFolderCursor" DROP CONSTRAINT "MailFolderCursor_accountId_fkey";

-- DropForeignKey
ALTER TABLE "MailMark" DROP CONSTRAINT "MailMark_accountId_fkey";

-- DropForeignKey
ALTER TABLE "MailMarkLabel" DROP CONSTRAINT "MailMarkLabel_accountId_messageId_fkey";

-- DropForeignKey
ALTER TABLE "MailMarkLabel" DROP CONSTRAINT "MailMarkLabel_labelId_fkey";

-- DropForeignKey
ALTER TABLE "MailMessage" DROP CONSTRAINT "MailMessage_projectId_fkey";

-- DropForeignKey
ALTER TABLE "MailSearch" DROP CONSTRAINT "MailSearch_projectId_fkey";

-- DropForeignKey
ALTER TABLE "Milestone" DROP CONSTRAINT "Milestone_projectId_fkey";

-- DropForeignKey
ALTER TABLE "Place" DROP CONSTRAINT "Place_parentId_fkey";

-- DropForeignKey
ALTER TABLE "Project" DROP CONSTRAINT "Project_parentId_fkey";

-- DropForeignKey
ALTER TABLE "ProjectResource" DROP CONSTRAINT "ProjectResource_attachmentId_fkey";

-- DropForeignKey
ALTER TABLE "ProjectResource" DROP CONSTRAINT "ProjectResource_projectId_fkey";

-- DropForeignKey
ALTER TABLE "RecurringInvoice" DROP CONSTRAINT "RecurringInvoice_templateId_fkey";

-- DropForeignKey
ALTER TABLE "RoutineCheck" DROP CONSTRAINT "RoutineCheck_routineId_fkey";

-- DropForeignKey
ALTER TABLE "RoutineDependency" DROP CONSTRAINT "RoutineDependency_requiredId_fkey";

-- DropForeignKey
ALTER TABLE "RoutineDependency" DROP CONSTRAINT "RoutineDependency_routineId_fkey";

-- DropForeignKey
ALTER TABLE "RoutineRelation" DROP CONSTRAINT "RoutineRelation_routineAId_fkey";

-- DropForeignKey
ALTER TABLE "RoutineRelation" DROP CONSTRAINT "RoutineRelation_routineBId_fkey";

-- DropForeignKey
ALTER TABLE "ScheduledMail" DROP CONSTRAINT "ScheduledMail_accountId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingDelivery" DROP CONSTRAINT "ShoppingDelivery_orderId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingItem" DROP CONSTRAINT "ShoppingItem_orderId_holderId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingItem" DROP CONSTRAINT "ShoppingItem_shoppingListId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingItemSource" DROP CONSTRAINT "ShoppingItemSource_itemId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingListRoutine" DROP CONSTRAINT "ShoppingListRoutine_routineId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingListRoutine" DROP CONSTRAINT "ShoppingListRoutine_shoppingListId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingListRoutineMerge" DROP CONSTRAINT "ShoppingListRoutineMerge_routineId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingListRoutineMerge" DROP CONSTRAINT "ShoppingListRoutineMerge_shoppingListId_fkey";

-- DropForeignKey
ALTER TABLE "ShoppingOrder" DROP CONSTRAINT "ShoppingOrder_shoppingListId_fkey";

-- DropForeignKey
ALTER TABLE "Sprint" DROP CONSTRAINT "Sprint_projectId_fkey";

-- DropForeignKey
ALTER TABLE "StockLot" DROP CONSTRAINT "StockLot_productId_fkey";

-- DropForeignKey
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_productId_fkey";

-- DropForeignKey
ALTER TABLE "TaskBlock" DROP CONSTRAINT "TaskBlock_blockedId_fkey";

-- DropForeignKey
ALTER TABLE "TaskBlock" DROP CONSTRAINT "TaskBlock_blockerId_fkey";

-- DropForeignKey
ALTER TABLE "TaskRelation" DROP CONSTRAINT "TaskRelation_taskAId_fkey";

-- DropForeignKey
ALTER TABLE "TaskRelation" DROP CONSTRAINT "TaskRelation_taskBId_fkey";

-- DropForeignKey
ALTER TABLE "TaskStatusChange" DROP CONSTRAINT "TaskStatusChange_taskId_fkey";

-- DropForeignKey
ALTER TABLE "TaskView" DROP CONSTRAINT "TaskView_projectId_fkey";

-- DropForeignKey
ALTER TABLE "TimeEntryEvent" DROP CONSTRAINT "TimeEntryEvent_eventId_fkey";

-- DropForeignKey
ALTER TABLE "TimeEntryEvent" DROP CONSTRAINT "TimeEntryEvent_timeEntryId_fkey";

-- DropForeignKey
ALTER TABLE "TreasuryAllocation" DROP CONSTRAINT "TreasuryAllocation_documentId_fkey";

-- DropForeignKey
ALTER TABLE "TreasuryAllocation" DROP CONSTRAINT "TreasuryAllocation_entryId_fkey";

-- DropForeignKey
ALTER TABLE "TreasuryAllocation" DROP CONSTRAINT "TreasuryAllocation_importedDocumentId_fkey";

-- DropForeignKey
ALTER TABLE "TreasuryBudget" DROP CONSTRAINT "TreasuryBudget_contextId_fkey";

-- DropForeignKey
ALTER TABLE "TreasuryBudget" DROP CONSTRAINT "TreasuryBudget_relationId_fkey";

-- DropForeignKey
ALTER TABLE "TreasuryEntry" DROP CONSTRAINT "TreasuryEntry_accountId_fkey";

-- DropForeignKey
ALTER TABLE "TreasuryEntryLine" DROP CONSTRAINT "TreasuryEntryLine_entryId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "AccountingDocument_id_workspaceId_key" ON "AccountingDocument"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_id_workspaceId_key" ON "Attachment"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Calendar_id_workspaceId_key" ON "Calendar"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEvent_id_workspaceId_key" ON "CalendarEvent"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogItem_id_workspaceId_key" ON "CatalogItem"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_id_workspaceId_key" ON "Category"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Checklist_id_workspaceId_key" ON "Checklist"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistItem_id_workspaceId_key" ON "ChecklistItem"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Client_id_workspaceId_key" ON "Client"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientContact_id_workspaceId_key" ON "ClientContact"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientService_id_workspaceId_key" ON "ClientService"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Contributor_id_workspaceId_key" ON "Contributor"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Dashboard_id_workspaceId_key" ON "Dashboard"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentFolder_id_workspaceId_key" ON "DocumentFolder"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentStatus_id_workspaceId_key" ON "DocumentStatus"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "GithubProjectLink_id_workspaceId_key" ON "GithubProjectLink"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "GithubProjectLink_projectId_workspaceId_key" ON "GithubProjectLink"("projectId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Icon_id_workspaceId_key" ON "Icon"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ImportedDocument_id_workspaceId_key" ON "ImportedDocument"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryDocument_id_workspaceId_key" ON "LibraryDocument"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryDocument_attachmentId_workspaceId_key" ON "LibraryDocument"("attachmentId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "List_id_workspaceId_key" ON "List"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ListItem_id_workspaceId_key" ON "ListItem"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "MailAccount_id_workspaceId_key" ON "MailAccount"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "MailLabel_id_workspaceId_key" ON "MailLabel"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "MailMark_accountId_messageId_workspaceId_key" ON "MailMark"("accountId", "messageId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "MailMessage_id_workspaceId_key" ON "MailMessage"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Milestone_id_workspaceId_key" ON "Milestone"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Place_id_workspaceId_key" ON "Place"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Project_id_workspaceId_key" ON "Project"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectResource_attachmentId_workspaceId_key" ON "ProjectResource"("attachmentId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectStatus_id_workspaceId_key" ON "ProjectStatus"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "RecurringInvoice_id_workspaceId_key" ON "RecurringInvoice"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "RecurringInvoice_templateId_workspaceId_key" ON "RecurringInvoice"("templateId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Routine_id_workspaceId_key" ON "Routine"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduleType_id_workspaceId_key" ON "ScheduleType"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingDelivery_id_workspaceId_key" ON "ShoppingDelivery"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingItem_id_workspaceId_key" ON "ShoppingItem"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingList_id_workspaceId_key" ON "ShoppingList"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingOrder_id_workspaceId_key" ON "ShoppingOrder"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingOrder_id_holderId_workspaceId_key" ON "ShoppingOrder"("id", "holderId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingProduct_id_workspaceId_key" ON "ShoppingProduct"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingStorage_id_workspaceId_key" ON "ShoppingStorage"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingStore_id_workspaceId_key" ON "ShoppingStore"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingUnit_id_workspaceId_key" ON "ShoppingUnit"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "StockLocation_id_workspaceId_key" ON "StockLocation"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "StockLot_id_workspaceId_key" ON "StockLot"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Task_id_workspaceId_key" ON "Task"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskPriority_id_workspaceId_key" ON "TaskPriority"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskStatus_id_workspaceId_key" ON "TaskStatus"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskType_id_workspaceId_key" ON "TaskType"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TimeEntry_id_workspaceId_key" ON "TimeEntry"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryAccount_id_workspaceId_key" ON "TreasuryAccount"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryBudget_id_workspaceId_key" ON "TreasuryBudget"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryContext_id_workspaceId_key" ON "TreasuryContext"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryCounterparty_id_workspaceId_key" ON "TreasuryCounterparty"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryEntry_id_workspaceId_key" ON "TreasuryEntry"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryEntryLine_id_workspaceId_key" ON "TreasuryEntryLine"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryPaymentMethod_id_workspaceId_key" ON "TreasuryPaymentMethod"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryRelation_id_workspaceId_key" ON "TreasuryRelation"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkSchedule_id_workspaceId_key" ON "WorkSchedule"("id", "workspaceId");

-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "SavedCountdown" ADD CONSTRAINT "SavedCountdown_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TaskAutomation" ADD CONSTRAINT "TaskAutomation_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_workspaceId_fkey" FOREIGN KEY ("parentId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ClientService" ADD CONSTRAINT "ClientService_clientId_workspaceId_fkey" FOREIGN KEY ("clientId", "workspaceId") REFERENCES "Client"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_clientId_workspaceId_fkey" FOREIGN KEY ("clientId", "workspaceId") REFERENCES "Client"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_serviceId_workspaceId_fkey" FOREIGN KEY ("serviceId", "workspaceId") REFERENCES "ClientService"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_clientId_workspaceId_fkey" FOREIGN KEY ("clientId", "workspaceId") REFERENCES "Client"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_parentId_workspaceId_fkey" FOREIGN KEY ("parentId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_statusId_workspaceId_fkey" FOREIGN KEY ("statusId", "workspaceId") REFERENCES "ProjectStatus"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ProjectStatus" ADD CONSTRAINT "ProjectStatus_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Contributor" ADD CONSTRAINT "Contributor_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Contributor" ADD CONSTRAINT "Contributor_contactId_workspaceId_fkey" FOREIGN KEY ("contactId", "workspaceId") REFERENCES "ClientContact"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TaskStatus" ADD CONSTRAINT "TaskStatus_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TaskPriority" ADD CONSTRAINT "TaskPriority_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TaskType" ADD CONSTRAINT "TaskType_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_statusId_workspaceId_fkey" FOREIGN KEY ("statusId", "workspaceId") REFERENCES "TaskStatus"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_priorityId_workspaceId_fkey" FOREIGN KEY ("priorityId", "workspaceId") REFERENCES "TaskPriority"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_typeId_workspaceId_fkey" FOREIGN KEY ("typeId", "workspaceId") REFERENCES "TaskType"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_milestoneId_workspaceId_fkey" FOREIGN KEY ("milestoneId", "workspaceId") REFERENCES "Milestone"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_parentId_workspaceId_fkey" FOREIGN KEY ("parentId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TaskStatusChange" ADD CONSTRAINT "TaskStatusChange_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskBlock" ADD CONSTRAINT "TaskBlock_blockerId_workspaceId_fkey" FOREIGN KEY ("blockerId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskBlock" ADD CONSTRAINT "TaskBlock_blockedId_workspaceId_fkey" FOREIGN KEY ("blockedId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskRelation" ADD CONSTRAINT "TaskRelation_taskAId_workspaceId_fkey" FOREIGN KEY ("taskAId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskRelation" ADD CONSTRAINT "TaskRelation_taskBId_workspaceId_fkey" FOREIGN KEY ("taskBId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_scheduleId_workspaceId_fkey" FOREIGN KEY ("scheduleId", "workspaceId") REFERENCES "WorkSchedule"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_timeEntryId_workspaceId_fkey" FOREIGN KEY ("timeEntryId", "workspaceId") REFERENCES "TimeEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_shoppingListId_workspaceId_fkey" FOREIGN KEY ("shoppingListId", "workspaceId") REFERENCES "ShoppingList"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_shoppingProductId_workspaceId_fkey" FOREIGN KEY ("shoppingProductId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_shoppingItemId_workspaceId_fkey" FOREIGN KEY ("shoppingItemId", "workspaceId") REFERENCES "ShoppingItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_listItemId_workspaceId_fkey" FOREIGN KEY ("listItemId", "workspaceId") REFERENCES "ListItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_documentId_workspaceId_fkey" FOREIGN KEY ("documentId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_importedDocumentId_workspaceId_fkey" FOREIGN KEY ("importedDocumentId", "workspaceId") REFERENCES "ImportedDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_catalogItemId_workspaceId_fkey" FOREIGN KEY ("catalogItemId", "workspaceId") REFERENCES "CatalogItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_treasuryEntryId_workspaceId_fkey" FOREIGN KEY ("treasuryEntryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_budgetId_workspaceId_fkey" FOREIGN KEY ("budgetId", "workspaceId") REFERENCES "TreasuryBudget"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_libraryDocumentId_workspaceId_fkey" FOREIGN KEY ("libraryDocumentId", "workspaceId") REFERENCES "LibraryDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskView" ADD CONSTRAINT "TaskView_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Milestone" ADD CONSTRAINT "Milestone_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubProjectLink" ADD CONSTRAINT "GithubProjectLink_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubStatusOption" ADD CONSTRAINT "GithubStatusOption_linkId_workspaceId_fkey" FOREIGN KEY ("linkId", "workspaceId") REFERENCES "GithubProjectLink"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubStatusOption" ADD CONSTRAINT "GithubStatusOption_statusId_workspaceId_fkey" FOREIGN KEY ("statusId", "workspaceId") REFERENCES "TaskStatus"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubPriorityOption" ADD CONSTRAINT "GithubPriorityOption_linkId_workspaceId_fkey" FOREIGN KEY ("linkId", "workspaceId") REFERENCES "GithubProjectLink"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubPriorityOption" ADD CONSTRAINT "GithubPriorityOption_priorityId_workspaceId_fkey" FOREIGN KEY ("priorityId", "workspaceId") REFERENCES "TaskPriority"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubTypeOption" ADD CONSTRAINT "GithubTypeOption_linkId_workspaceId_fkey" FOREIGN KEY ("linkId", "workspaceId") REFERENCES "GithubProjectLink"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubTypeOption" ADD CONSTRAINT "GithubTypeOption_typeId_workspaceId_fkey" FOREIGN KEY ("typeId", "workspaceId") REFERENCES "TaskType"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dashboard" ADD CONSTRAINT "Dashboard_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DashboardChart" ADD CONSTRAINT "DashboardChart_dashboardId_workspaceId_fkey" FOREIGN KEY ("dashboardId", "workspaceId") REFERENCES "Dashboard"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentFolder" ADD CONSTRAINT "DocumentFolder_parentId_workspaceId_fkey" FOREIGN KEY ("parentId", "workspaceId") REFERENCES "DocumentFolder"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryDocument" ADD CONSTRAINT "LibraryDocument_folderId_workspaceId_fkey" FOREIGN KEY ("folderId", "workspaceId") REFERENCES "DocumentFolder"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryDocument" ADD CONSTRAINT "LibraryDocument_attachmentId_workspaceId_fkey" FOREIGN KEY ("attachmentId", "workspaceId") REFERENCES "Attachment"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_mailMessageId_workspaceId_fkey" FOREIGN KEY ("mailMessageId", "workspaceId") REFERENCES "MailMessage"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_accountingDocumentId_workspaceId_fkey" FOREIGN KEY ("accountingDocumentId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_documentId_workspaceId_fkey" FOREIGN KEY ("documentId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TimeEntryEvent" ADD CONSTRAINT "TimeEntryEvent_timeEntryId_workspaceId_fkey" FOREIGN KEY ("timeEntryId", "workspaceId") REFERENCES "TimeEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntryEvent" ADD CONSTRAINT "TimeEntryEvent_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alarm" ADD CONSTRAINT "Alarm_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Alarm" ADD CONSTRAINT "Alarm_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMessage" ADD CONSTRAINT "MailMessage_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMessage" ADD CONSTRAINT "MailMessage_accountId_workspaceId_fkey" FOREIGN KEY ("accountId", "workspaceId") REFERENCES "MailAccount"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "MailLabel" ADD CONSTRAINT "MailLabel_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "MailSearch" ADD CONSTRAINT "MailSearch_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMark" ADD CONSTRAINT "MailMark_accountId_workspaceId_fkey" FOREIGN KEY ("accountId", "workspaceId") REFERENCES "MailAccount"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMarkLabel" ADD CONSTRAINT "MailMarkLabel_accountId_messageId_workspaceId_fkey" FOREIGN KEY ("accountId", "messageId", "workspaceId") REFERENCES "MailMark"("accountId", "messageId", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMarkLabel" ADD CONSTRAINT "MailMarkLabel_labelId_workspaceId_fkey" FOREIGN KEY ("labelId", "workspaceId") REFERENCES "MailLabel"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledMail" ADD CONSTRAINT "ScheduledMail_accountId_workspaceId_fkey" FOREIGN KEY ("accountId", "workspaceId") REFERENCES "MailAccount"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledMail" ADD CONSTRAINT "ScheduledMail_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "MailFolderCursor" ADD CONSTRAINT "MailFolderCursor_accountId_workspaceId_fkey" FOREIGN KEY ("accountId", "workspaceId") REFERENCES "MailAccount"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Calendar" ADD CONSTRAINT "Calendar_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_calendarId_workspaceId_fkey" FOREIGN KEY ("calendarId", "workspaceId") REFERENCES "Calendar"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_postponedFromId_workspaceId_fkey" FOREIGN KEY ("postponedFromId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "CalendarEventRoutine" ADD CONSTRAINT "CalendarEventRoutine_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventRoutine" ADD CONSTRAINT "CalendarEventRoutine_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventException" ADD CONSTRAINT "CalendarEventException_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleType" ADD CONSTRAINT "ScheduleType_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "WorkSchedule" ADD CONSTRAINT "WorkSchedule_typeId_workspaceId_fkey" FOREIGN KEY ("typeId", "workspaceId") REFERENCES "ScheduleType"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "CompanyProfile" ADD CONSTRAINT "CompanyProfile_logoId_workspaceId_fkey" FOREIGN KEY ("logoId", "workspaceId") REFERENCES "Attachment"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_clientId_workspaceId_fkey" FOREIGN KEY ("clientId", "workspaceId") REFERENCES "Client"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_serviceId_workspaceId_fkey" FOREIGN KEY ("serviceId", "workspaceId") REFERENCES "ClientService"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_contactId_workspaceId_fkey" FOREIGN KEY ("contactId", "workspaceId") REFERENCES "ClientContact"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_sourceId_workspaceId_fkey" FOREIGN KEY ("sourceId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_importedSourceId_workspaceId_fkey" FOREIGN KEY ("importedSourceId", "workspaceId") REFERENCES "ImportedDocument"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_logoId_workspaceId_fkey" FOREIGN KEY ("logoId", "workspaceId") REFERENCES "Attachment"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_trackingStatusId_workspaceId_fkey" FOREIGN KEY ("trackingStatusId", "workspaceId") REFERENCES "DocumentStatus"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_signedAttachmentId_workspaceId_fkey" FOREIGN KEY ("signedAttachmentId", "workspaceId") REFERENCES "Attachment"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_collectionAccountId_workspaceId_fkey" FOREIGN KEY ("collectionAccountId", "workspaceId") REFERENCES "TreasuryAccount"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_recurringId_workspaceId_fkey" FOREIGN KEY ("recurringId", "workspaceId") REFERENCES "RecurringInvoice"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "AccountingLine" ADD CONSTRAINT "AccountingLine_documentId_workspaceId_fkey" FOREIGN KEY ("documentId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingLine" ADD CONSTRAINT "AccountingLine_deductedDocumentId_workspaceId_fkey" FOREIGN KEY ("deductedDocumentId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "RecurringInvoice" ADD CONSTRAINT "RecurringInvoice_templateId_workspaceId_fkey" FOREIGN KEY ("templateId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectResource" ADD CONSTRAINT "ProjectResource_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectResource" ADD CONSTRAINT "ProjectResource_attachmentId_workspaceId_fkey" FOREIGN KEY ("attachmentId", "workspaceId") REFERENCES "Attachment"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportedDocument" ADD CONSTRAINT "ImportedDocument_clientId_workspaceId_fkey" FOREIGN KEY ("clientId", "workspaceId") REFERENCES "Client"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ImportedDocument" ADD CONSTRAINT "ImportedDocument_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ImportedDocument" ADD CONSTRAINT "ImportedDocument_attachmentId_workspaceId_fkey" FOREIGN KEY ("attachmentId", "workspaceId") REFERENCES "Attachment"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ImportedDocument" ADD CONSTRAINT "ImportedDocument_trackingStatusId_workspaceId_fkey" FOREIGN KEY ("trackingStatusId", "workspaceId") REFERENCES "DocumentStatus"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ImportedDocument" ADD CONSTRAINT "ImportedDocument_collectionAccountId_workspaceId_fkey" FOREIGN KEY ("collectionAccountId", "workspaceId") REFERENCES "TreasuryAccount"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentStatus" ADD CONSTRAINT "DocumentStatus_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "DocumentReminder" ADD CONSTRAINT "DocumentReminder_documentId_workspaceId_fkey" FOREIGN KEY ("documentId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryAccount" ADD CONSTRAINT "TreasuryAccount_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_memberId_workspaceId_fkey" FOREIGN KEY ("memberId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_contextId_workspaceId_fkey" FOREIGN KEY ("contextId", "workspaceId") REFERENCES "TreasuryContext"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_counterpartyId_workspaceId_fkey" FOREIGN KEY ("counterpartyId", "workspaceId") REFERENCES "TreasuryCounterparty"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_realizedForecastId_workspaceId_fkey" FOREIGN KEY ("realizedForecastId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntryLine" ADD CONSTRAINT "TreasuryEntryLine_realizedLineId_workspaceId_fkey" FOREIGN KEY ("realizedLineId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryRelation" ADD CONSTRAINT "TreasuryRelation_contributorId_workspaceId_fkey" FOREIGN KEY ("contributorId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryBudget" ADD CONSTRAINT "TreasuryBudget_memberId_workspaceId_fkey" FOREIGN KEY ("memberId", "workspaceId") REFERENCES "Contributor"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryBudget" ADD CONSTRAINT "TreasuryBudget_relationId_workspaceId_fkey" FOREIGN KEY ("relationId", "workspaceId") REFERENCES "TreasuryRelation"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryBudget" ADD CONSTRAINT "TreasuryBudget_contextId_workspaceId_fkey" FOREIGN KEY ("contextId", "workspaceId") REFERENCES "TreasuryContext"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryPaymentMethod" ADD CONSTRAINT "TreasuryPaymentMethod_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryCounterparty" ADD CONSTRAINT "TreasuryCounterparty_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_accountId_workspaceId_fkey" FOREIGN KEY ("accountId", "workspaceId") REFERENCES "TreasuryAccount"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_contextId_workspaceId_fkey" FOREIGN KEY ("contextId", "workspaceId") REFERENCES "TreasuryContext"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_methodId_workspaceId_fkey" FOREIGN KEY ("methodId", "workspaceId") REFERENCES "TreasuryPaymentMethod"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_clientId_workspaceId_fkey" FOREIGN KEY ("clientId", "workspaceId") REFERENCES "Client"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_counterpartyId_workspaceId_fkey" FOREIGN KEY ("counterpartyId", "workspaceId") REFERENCES "TreasuryCounterparty"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_realizedForecastId_workspaceId_fkey" FOREIGN KEY ("realizedForecastId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_realizedLineId_workspaceId_fkey" FOREIGN KEY ("realizedLineId", "workspaceId") REFERENCES "TreasuryEntryLine"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "TreasuryAllocation" ADD CONSTRAINT "TreasuryAllocation_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryAllocation" ADD CONSTRAINT "TreasuryAllocation_documentId_workspaceId_fkey" FOREIGN KEY ("documentId", "workspaceId") REFERENCES "AccountingDocument"("id", "workspaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryAllocation" ADD CONSTRAINT "TreasuryAllocation_importedDocumentId_workspaceId_fkey" FOREIGN KEY ("importedDocumentId", "workspaceId") REFERENCES "ImportedDocument"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Place" ADD CONSTRAINT "Place_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Place" ADD CONSTRAINT "Place_parentId_workspaceId_fkey" FOREIGN KEY ("parentId", "workspaceId") REFERENCES "Place"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingStore" ADD CONSTRAINT "ShoppingStore_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingStorage" ADD CONSTRAINT "ShoppingStorage_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingUnit" ADD CONSTRAINT "ShoppingUnit_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_storeId_workspaceId_fkey" FOREIGN KEY ("storeId", "workspaceId") REFERENCES "ShoppingStore"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_unitId_workspaceId_fkey" FOREIGN KEY ("unitId", "workspaceId") REFERENCES "ShoppingUnit"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_storageId_workspaceId_fkey" FOREIGN KEY ("storageId", "workspaceId") REFERENCES "ShoppingStorage"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_stockLocationId_workspaceId_fkey" FOREIGN KEY ("stockLocationId", "workspaceId") REFERENCES "StockLocation"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingList" ADD CONSTRAINT "ShoppingList_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingList" ADD CONSTRAINT "ShoppingList_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingListRoutine" ADD CONSTRAINT "ShoppingListRoutine_shoppingListId_workspaceId_fkey" FOREIGN KEY ("shoppingListId", "workspaceId") REFERENCES "ShoppingList"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListRoutine" ADD CONSTRAINT "ShoppingListRoutine_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListRoutineMerge" ADD CONSTRAINT "ShoppingListRoutineMerge_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListRoutineMerge" ADD CONSTRAINT "ShoppingListRoutineMerge_shoppingListId_workspaceId_fkey" FOREIGN KEY ("shoppingListId", "workspaceId") REFERENCES "ShoppingList"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_shoppingListId_workspaceId_fkey" FOREIGN KEY ("shoppingListId", "workspaceId") REFERENCES "ShoppingList"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_storeId_workspaceId_fkey" FOREIGN KEY ("storeId", "workspaceId") REFERENCES "ShoppingStore"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_entryId_workspaceId_fkey" FOREIGN KEY ("entryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingOrder" ADD CONSTRAINT "ShoppingOrder_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_shoppingListId_workspaceId_fkey" FOREIGN KEY ("shoppingListId", "workspaceId") REFERENCES "ShoppingList"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_orderId_holderId_workspaceId_fkey" FOREIGN KEY ("orderId", "holderId", "workspaceId") REFERENCES "ShoppingOrder"("id", "holderId", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_productId_workspaceId_fkey" FOREIGN KEY ("productId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_storeId_workspaceId_fkey" FOREIGN KEY ("storeId", "workspaceId") REFERENCES "ShoppingStore"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_unitId_workspaceId_fkey" FOREIGN KEY ("unitId", "workspaceId") REFERENCES "ShoppingUnit"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_storageId_workspaceId_fkey" FOREIGN KEY ("storageId", "workspaceId") REFERENCES "ShoppingStorage"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_deliveryId_workspaceId_fkey" FOREIGN KEY ("deliveryId", "workspaceId") REFERENCES "ShoppingDelivery"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_replacementId_workspaceId_fkey" FOREIGN KEY ("replacementId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_refundEntryId_workspaceId_fkey" FOREIGN KEY ("refundEntryId", "workspaceId") REFERENCES "TreasuryEntry"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockLocation" ADD CONSTRAINT "StockLocation_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockLocation" ADD CONSTRAINT "StockLocation_parentId_workspaceId_fkey" FOREIGN KEY ("parentId", "workspaceId") REFERENCES "StockLocation"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_productId_workspaceId_fkey" FOREIGN KEY ("productId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLot" ADD CONSTRAINT "StockLot_locationId_workspaceId_fkey" FOREIGN KEY ("locationId", "workspaceId") REFERENCES "StockLocation"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_workspaceId_fkey" FOREIGN KEY ("productId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_locationId_workspaceId_fkey" FOREIGN KEY ("locationId", "workspaceId") REFERENCES "StockLocation"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_lotId_workspaceId_fkey" FOREIGN KEY ("lotId", "workspaceId") REFERENCES "StockLot"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_shoppingItemId_workspaceId_fkey" FOREIGN KEY ("shoppingItemId", "workspaceId") REFERENCES "ShoppingItem"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_checklistItemId_workspaceId_fkey" FOREIGN KEY ("checklistItemId", "workspaceId") REFERENCES "ChecklistItem"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingDelivery" ADD CONSTRAINT "ShoppingDelivery_orderId_workspaceId_fkey" FOREIGN KEY ("orderId", "workspaceId") REFERENCES "ShoppingOrder"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "List" ADD CONSTRAINT "List_iconId_workspaceId_fkey" FOREIGN KEY ("iconId", "workspaceId") REFERENCES "Icon"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "List" ADD CONSTRAINT "List_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_productId_workspaceId_fkey" FOREIGN KEY ("productId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_childListId_workspaceId_fkey" FOREIGN KEY ("childListId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_unitId_workspaceId_fkey" FOREIGN KEY ("unitId", "workspaceId") REFERENCES "ShoppingUnit"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_storeId_workspaceId_fkey" FOREIGN KEY ("storeId", "workspaceId") REFERENCES "ShoppingStore"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_storageId_workspaceId_fkey" FOREIGN KEY ("storageId", "workspaceId") REFERENCES "ShoppingStorage"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ShoppingItemSource" ADD CONSTRAINT "ShoppingItemSource_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "ShoppingItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItemSource" ADD CONSTRAINT "ShoppingItemSource_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ChecklistItemSource" ADD CONSTRAINT "ChecklistItemSource_itemId_workspaceId_fkey" FOREIGN KEY ("itemId", "workspaceId") REFERENCES "ChecklistItem"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistItemSource" ADD CONSTRAINT "ChecklistItemSource_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ListLink" ADD CONSTRAINT "ListLink_listId_workspaceId_fkey" FOREIGN KEY ("listId", "workspaceId") REFERENCES "List"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListLink" ADD CONSTRAINT "ListLink_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListLink" ADD CONSTRAINT "ListLink_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListLink" ADD CONSTRAINT "ListLink_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checklist" ADD CONSTRAINT "Checklist_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checklist" ADD CONSTRAINT "Checklist_eventId_workspaceId_fkey" FOREIGN KEY ("eventId", "workspaceId") REFERENCES "CalendarEvent"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checklist" ADD CONSTRAINT "Checklist_taskId_workspaceId_fkey" FOREIGN KEY ("taskId", "workspaceId") REFERENCES "Task"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_checklistId_workspaceId_fkey" FOREIGN KEY ("checklistId", "workspaceId") REFERENCES "Checklist"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_productId_workspaceId_fkey" FOREIGN KEY ("productId", "workspaceId") REFERENCES "ShoppingProduct"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_categoryId_workspaceId_fkey" FOREIGN KEY ("categoryId", "workspaceId") REFERENCES "Category"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_unitId_workspaceId_fkey" FOREIGN KEY ("unitId", "workspaceId") REFERENCES "ShoppingUnit"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_priorityId_workspaceId_fkey" FOREIGN KEY ("priorityId", "workspaceId") REFERENCES "TaskPriority"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_typeId_workspaceId_fkey" FOREIGN KEY ("typeId", "workspaceId") REFERENCES "TaskType"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_parentId_workspaceId_fkey" FOREIGN KEY ("parentId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_scheduleId_workspaceId_fkey" FOREIGN KEY ("scheduleId", "workspaceId") REFERENCES "WorkSchedule"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "Project"("id", "workspaceId") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;

-- AddForeignKey
ALTER TABLE "RoutineDependency" ADD CONSTRAINT "RoutineDependency_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineDependency" ADD CONSTRAINT "RoutineDependency_requiredId_workspaceId_fkey" FOREIGN KEY ("requiredId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRelation" ADD CONSTRAINT "RoutineRelation_routineAId_workspaceId_fkey" FOREIGN KEY ("routineAId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRelation" ADD CONSTRAINT "RoutineRelation_routineBId_workspaceId_fkey" FOREIGN KEY ("routineBId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineCheck" ADD CONSTRAINT "RoutineCheck_routineId_workspaceId_fkey" FOREIGN KEY ("routineId", "workspaceId") REFERENCES "Routine"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "Countdown" ADD CONSTRAINT "Countdown_item_workspace_check" CHECK ("workspaceId" IS NOT NULL OR num_nonnulls("taskId", "routineId", "eventId", "listId") = 0);

COMMIT;
