/* eslint-disable */
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
export type AccountingDocumentInput = {
  billingSchedule?: string | null | undefined;
  clientId: string | number;
  conclusion?: string | null | undefined;
  contactId?: string | number | null | undefined;
  depositType?: DiscountType | null | undefined;
  depositValue?: number | null | undefined;
  dueDate?: string | null | undefined;
  globalDiscountType?: DiscountType | null | undefined;
  globalDiscountValue?: number | null | undefined;
  introduction?: string | null | undefined;
  issueDate: string;
  label?: string | null | undefined;
  lateInterest?: string | null | undefined;
  /** One field: replaced as a whole. */
  lines: Array<AccountingLineInput>;
  otherMentions?: string | null | undefined;
  paymentMethods?: string | null | undefined;
  paymentTerms?: string | null | undefined;
  projectId?: string | number | null | undefined;
  referenceLabel?: string | null | undefined;
  referenceValue?: string | null | undefined;
  serviceEnd?: string | null | undefined;
  serviceId?: string | number | null | undefined;
  serviceStart?: string | null | undefined;
  showBankDetails: boolean;
  /** Tracked time billed on the document (replaces the previous ones); unchanged when omitted. */
  timeEntryIds?: Array<string | number> | null | undefined;
  vatApplicable: boolean;
};

/** Changes of a draft or of a recurring model (omitted fields unchanged; null empties the fields that may be empty). */
export type AccountingDocumentPatch = {
  billingSchedule?: string | null | undefined;
  clientId?: string | number | null | undefined;
  conclusion?: string | null | undefined;
  contactId?: string | number | null | undefined;
  depositType?: DiscountType | null | undefined;
  depositValue?: number | null | undefined;
  dueDate?: string | null | undefined;
  globalDiscountType?: DiscountType | null | undefined;
  globalDiscountValue?: number | null | undefined;
  introduction?: string | null | undefined;
  issueDate?: string | null | undefined;
  label?: string | null | undefined;
  lateInterest?: string | null | undefined;
  /** One field: replaced as a whole. */
  lines?: Array<AccountingLineInput> | null | undefined;
  otherMentions?: string | null | undefined;
  paymentMethods?: string | null | undefined;
  paymentTerms?: string | null | undefined;
  projectId?: string | number | null | undefined;
  referenceLabel?: string | null | undefined;
  referenceValue?: string | null | undefined;
  serviceEnd?: string | null | undefined;
  serviceId?: string | number | null | undefined;
  serviceStart?: string | null | undefined;
  showBankDetails?: boolean | null | undefined;
  /** Tracked time billed on the document (replaces the previous ones); unchanged when omitted. */
  timeEntryIds?: Array<string | number> | null | undefined;
  vatApplicable?: boolean | null | undefined;
};

export type AccountingDocumentStatus =
  | 'DRAFT'
  | 'FINAL'
  | 'TEMPLATE';

export type AccountingDocumentType =
  | 'CREDIT_NOTE'
  | 'DEPOSIT_INVOICE'
  | 'INVOICE'
  | 'QUOTE';

export type AccountingLineInput = {
  /** Deductions: deposit invoice whose amount the line takes off. */
  deductedDocumentId?: string | number | null | undefined;
  description?: string | null | undefined;
  discountType?: DiscountType | null | undefined;
  discountValue?: number | null | undefined;
  kind: AccountingLineKind;
  label: string;
  quantity: number;
  unit: AccountingUnit;
  unitPrice: number;
  vatRate: number;
};

export type AccountingLineKind =
  | 'DEDUCTION'
  | 'DISBURSEMENT'
  | 'ITEM'
  | 'TEXT';

export type AccountingUnit =
  | 'DAY'
  | 'DEPOSIT'
  | 'FLAT'
  | 'HOUR'
  | 'MONTH'
  | 'UNIT';

export type AlarmInput = {
  enabled: boolean;
  /** Exceptions of its repetition: [{ date, to?, kind, startDate?, time? }]; omitted: those it has (none for a new one). */
  exceptions?: unknown;
  label: string;
  minutes?: number | null | undefined;
  note?: string | null | undefined;
  projectId?: string | number | null | undefined;
  /** Repetition in the common form, its rhythm alone; null: it rings once. */
  recurrence?: unknown;
  startDate?: string | null | undefined;
  taskId?: string | number | null | undefined;
  /** HH:MM, local time. */
  time?: string | null | undefined;
  type: AlarmType;
};

/** Changes of an alarm (omitted fields unchanged; null empties the fields that may be empty). */
export type AlarmPatch = {
  enabled?: boolean | null | undefined;
  /** Exceptions of its repetition: [{ date, to?, kind, startDate?, time? }]; omitted: those it has. */
  exceptions?: unknown;
  label?: string | null | undefined;
  minutes?: number | null | undefined;
  note?: string | null | undefined;
  projectId?: string | number | null | undefined;
  /** Repetition in the common form, its rhythm alone; null: it rings once. */
  recurrence?: unknown;
  startDate?: string | null | undefined;
  taskId?: string | number | null | undefined;
  /** HH:MM, local time. */
  time?: string | null | undefined;
  type?: AlarmType | null | undefined;
};

export type AlarmRingInput = {
  dueAt: string;
  key: string;
  lines?: Array<string> | null | undefined;
  linkLabel?: string | null | undefined;
  path?: string | null | undefined;
  ringtone?: string | null | undefined;
  title: string;
  workspaceId?: string | number | null | undefined;
};

export type AlarmType =
  | 'NOT_TRACKING'
  | 'REMINDER'
  | 'TRACKING_DURATION';

/** Kind of element archived or restored by `setArchived`: main elements of the features and every settings list (clients, projects, tasks and routines have their own mutations). */
export type ArchivableKind =
  | 'ACCOUNTING_DOCUMENT'
  | 'CALENDAR'
  | 'CALENDAR_EVENT'
  | 'CATALOG_ITEM'
  | 'CATEGORY'
  | 'CLIENT_CONTACT'
  | 'CONTRIBUTOR'
  | 'DASHBOARD'
  | 'DOCUMENT_STATUS'
  | 'IMPORTED_DOCUMENT'
  | 'LIST'
  | 'MAIL_ACCOUNT'
  | 'MAIL_LABEL'
  | 'MILESTONE'
  | 'PLACE'
  | 'PROJECT_STATUS'
  | 'RECURRING_INVOICE'
  | 'SAVED_COUNTDOWN'
  | 'SCHEDULE_TYPE'
  | 'SHOPPING_LIST'
  | 'SHOPPING_ORDER'
  | 'SHOPPING_PRODUCT'
  | 'SHOPPING_STORAGE'
  | 'SHOPPING_STORE'
  | 'SHOPPING_UNIT'
  | 'SPRINT'
  | 'STOCK_LOCATION'
  | 'TASK_AUTOMATION'
  | 'TASK_PRIORITY'
  | 'TASK_STATUS'
  | 'TASK_TYPE'
  | 'TREASURY_ACCOUNT'
  | 'TREASURY_BUDGET'
  | 'TREASURY_CARD'
  | 'TREASURY_COUNTERPARTY'
  | 'TREASURY_ENTRY'
  | 'TREASURY_PAYMENT_METHOD'
  | 'TREASURY_RELATION'
  | 'WORK_SCHEDULE';

/** Changes of the birthdays display (omitted fields unchanged; a null leaves « shown » unchanged, but clears the color). */
export type BirthdayLookPatch = {
  /** Null: none (the gray of the éphémérides). */
  color?: string | null | undefined;
  shown?: boolean | null | undefined;
};

/** Omitted fields are left unchanged; null clears a field. */
export type BulkTaskInput = {
  addAssigneeIds?: Array<string | number> | null | undefined;
  addCategoryIds?: Array<string | number> | null | undefined;
  addSprintIds?: Array<string | number> | null | undefined;
  /** Fields emptied on purpose (« Vider »; PROJECT refused). A field given a value becomes their own. */
  clearFields?: Array<TaskInheritableField> | null | undefined;
  deadline?: string | null | undefined;
  effort?: number | null | undefined;
  endDate?: string | null | undefined;
  /** Fields made inherited from their parent again (« Rétablir l’héritage »); tasks without parent unchanged. */
  inheritFields?: Array<TaskInheritableField> | null | undefined;
  milestoneId?: string | number | null | undefined;
  minDate?: string | null | undefined;
  priorityId?: string | number | null | undefined;
  removeAssigneeIds?: Array<string | number> | null | undefined;
  removeCategoryIds?: Array<string | number> | null | undefined;
  removeSprintIds?: Array<string | number> | null | undefined;
  startDate?: string | null | undefined;
  statusId?: string | number | null | undefined;
  typeId?: string | number | null | undefined;
};

/** An occurrence of a series changed alone from the list of its exceptions: its label, days and hours. */
export type CalendarEventExceptionChange = {
  allDay: boolean;
  /** Day of its rule. */
  date: string;
  endDate: string;
  endTime?: string | null | undefined;
  label: string;
  /** « Motif » (empty: none); omitted: unchanged. */
  reason?: string | null | undefined;
  startDate: string;
  startTime?: string | null | undefined;
};

/** An exception written from the list of the exceptions of a series: a day or a period, its kind, its reason, and « modifiée » its hours. */
export type CalendarEventExceptionWritten = {
  /** « Modifiée »: the whole day. */
  allDay?: boolean | null | undefined;
  /** Its day (a period: its first day). */
  date: string;
  /** « Modifiée »: its end (HH:MM, Paris time). */
  endTime?: string | null | undefined;
  kind: RuleExceptionKind;
  /** « Motif » (empty: none). */
  reason?: string | null | undefined;
  /** « Modifiée »: its start (HH:MM, Paris time). */
  startTime?: string | null | undefined;
  /** A period: its last day, included. */
  to?: string | null | undefined;
};

/** Exceptions of a series restored, changed alone and written from its list with a save of it, all or nothing (kept in its table, never in its rule). */
export type CalendarEventExceptionsChange = {
  /** Occurrences changed alone (`THIS`). */
  changed?: Array<CalendarEventExceptionChange> | null | undefined;
  /** Days of the rule of the exceptions restored (their occurrence goes back to the series). */
  restored?: Array<string> | null | undefined;
  /** Exceptions written from the list (a day or a period), each replacing the one starting on its day. */
  written?: Array<CalendarEventExceptionWritten> | null | undefined;
};

/** Times are Paris times; all-day events have none. */
export type CalendarEventInput = {
  allDay: boolean;
  /** Contributors the event is for; none: none. */
  beneficiaryIds?: Array<string | number> | null | undefined;
  /** Relations the event is for; none: none. */
  beneficiaryRelationIds?: Array<string | number> | null | undefined;
  /** « Occupé(e) » (the whole series): keeps its contributors busy; false: it blocks nothing; true when omitted. */
  busy?: boolean | null | undefined;
  /** Calendar; the first one of the workspace when omitted. */
  calendarId?: string | number | null | undefined;
  categoryIds: Array<string | number>;
  contributorIds: Array<string | number>;
  description?: string | null | undefined;
  endDate: string;
  endTime?: string | null | undefined;
  label: string;
  /** Documents of the library linked to it (50 at most); none: none. */
  libraryDocumentIds?: Array<string | number> | null | undefined;
  links: Array<ItemLinkInput>;
  location?: string | null | undefined;
  /** Point of the location; none: unknown. */
  locationLat?: number | null | undefined;
  locationLon?: number | null | undefined;
  projectId?: string | number | null | undefined;
  /** Documents of projects linked to it, of its project tree (50 at most); none: none. */
  projectResourceIds?: Array<string | number> | null | undefined;
  recurrence?: unknown;
  /** Relations without contributor taking part; none: none. */
  relationIds?: Array<string | number> | null | undefined;
  /** Minutes before its start or its end (24 hours at most), a time of its first (or last) day, or that time 1 to 30 days before; each with its ringtone or none; 10 at most. */
  reminders: Array<ReminderInput>;
  /** Routines of a day of the occurrence it is about (its other days kept); none when omitted. */
  routineLinks?: Array<EventRoutineLinkInput> | null | undefined;
  startDate: string;
  startTime?: string | null | undefined;
  /** Tasks the event is about (none when omitted). */
  taskIds?: Array<string | number> | null | undefined;
  /** Travel time back, in minutes; none: 0. */
  travelAfter?: number | null | undefined;
  /** Travel time there, in minutes; none: 0. */
  travelBefore?: number | null | undefined;
  /** Other hours on some weekdays of a weekly series on a single day (« Horaires »); none when omitted: its hours every day. */
  weekdayHours?: Array<EventWeekdayHoursInput> | null | undefined;
};

/** Changes of a one-off event (omitted fields unchanged); times are Paris times, all-day events have none. */
export type CalendarEventPatch = {
  allDay?: boolean | null | undefined;
  beneficiaryIds?: Array<string | number> | null | undefined;
  beneficiaryRelationIds?: Array<string | number> | null | undefined;
  busy?: boolean | null | undefined;
  calendarId?: string | number | null | undefined;
  categoryIds?: Array<string | number> | null | undefined;
  contributorIds?: Array<string | number> | null | undefined;
  /** Empty: none. */
  description?: string | null | undefined;
  endDate?: string | null | undefined;
  /** Null: none. */
  endTime?: string | null | undefined;
  label?: string | null | undefined;
  libraryDocumentIds?: Array<string | number> | null | undefined;
  links?: Array<ItemLinkInput> | null | undefined;
  /** Null: none (its point too). */
  location?: string | null | undefined;
  /** Point of the location; none: unknown. */
  locationLat?: number | null | undefined;
  locationLon?: number | null | undefined;
  /** Null: none. */
  projectId?: string | number | null | undefined;
  projectResourceIds?: Array<string | number> | null | undefined;
  relationIds?: Array<string | number> | null | undefined;
  reminders?: Array<ReminderInput> | null | undefined;
  routineLinks?: Array<EventRoutineLinkInput> | null | undefined;
  startDate?: string | null | undefined;
  /** Null: none. */
  startTime?: string | null | undefined;
  taskIds?: Array<string | number> | null | undefined;
  /** Travel time back, in minutes; omitted: unchanged. */
  travelAfter?: number | null | undefined;
  /** Travel time there, in minutes; omitted: unchanged. */
  travelBefore?: number | null | undefined;
};

/** Scope of a change to a recurring event. */
export type CalendarEventScope =
  | 'ALL'
  | 'FOLLOWING'
  | 'THIS';

export type CatalogItemInput = {
  description?: string | null | undefined;
  /** ITEM or DISBURSEMENT. */
  kind: AccountingLineKind;
  label: string;
  unit: AccountingUnit;
  unitPrice: number;
  vatRate: number;
};

/** Changes of a catalogue item (omitted fields unchanged; a null description: none). */
export type CatalogItemPatch = {
  description?: string | null | undefined;
  /** ITEM or DISBURSEMENT. */
  kind?: AccountingLineKind | null | undefined;
  label?: string | null | undefined;
  unit?: AccountingUnit | null | undefined;
  unitPrice?: number | null | undefined;
  vatRate?: number | null | undefined;
};

/** A category: usable for the usages checked (a sub-category: those of its parent at most). */
export type CategoryInput = {
  /** None: the one of its parent. */
  color?: string | null | undefined;
  forEvents?: boolean | null | undefined;
  forLists?: boolean | null | undefined;
  forProjects?: boolean | null | undefined;
  forRoutines?: boolean | null | undefined;
  forShopping?: boolean | null | undefined;
  forTasks?: boolean | null | undefined;
  forTreasury?: boolean | null | undefined;
  label: string;
  /** None: the top level. */
  parentId?: string | number | null | undefined;
};

/** Changes of a category (omitted fields unchanged; a null color: none, the one of its parent; a null parent: the top level). A usage unchecked is unchecked on its sub-categories; under another parent, it keeps only the usages its parent has. */
export type CategoryPatch = {
  color?: string | null | undefined;
  forEvents?: boolean | null | undefined;
  forLists?: boolean | null | undefined;
  forProjects?: boolean | null | undefined;
  forRoutines?: boolean | null | undefined;
  forShopping?: boolean | null | undefined;
  forTasks?: boolean | null | undefined;
  forTreasury?: boolean | null | undefined;
  label?: string | null | undefined;
  parentId?: string | number | null | undefined;
};

/** What a category may be used for (« Utilisable pour »). */
export type CategoryUsage =
  | 'EVENTS'
  | 'LISTS'
  | 'PROJECTS'
  | 'ROUTINES'
  | 'SHOPPING'
  | 'TASKS'
  | 'TREASURY';

export type ClientContactInput = {
  email: string;
  firstName: string;
  jobTitle: string;
  lastName: string;
  phones: unknown;
  serviceId?: string | number | null | undefined;
};

/** Changes of a contact of a client (omitted fields unchanged; a null service: none). */
export type ClientContactPatch = {
  email?: string | null | undefined;
  firstName?: string | null | undefined;
  jobTitle?: string | null | undefined;
  lastName?: string | null | undefined;
  phones?: unknown;
  serviceId?: string | number | null | undefined;
};

/** Changes of the billing details of a client (omitted fields unchanged). */
export type ClientDetailsPatch = {
  activityCode?: string | null | undefined;
  address?: unknown;
  email?: string | null | undefined;
  firstName?: string | null | undefined;
  kind?: ClientKind | null | undefined;
  lastName?: string | null | undefined;
  phones?: unknown;
  siren?: string | null | undefined;
  siret?: string | null | undefined;
  vatNumber?: string | null | undefined;
  website?: string | null | undefined;
};

export type ClientInput = {
  color?: string | null | undefined;
  icon?: File | null | undefined;
  name: string;
};

export type ClientKind =
  | 'COMPANY'
  | 'INDIVIDUAL';

export type ClientServiceInput = {
  address?: unknown;
  email: string;
  label: string;
  phones: unknown;
};

/** Changes of a service of a client (omitted fields unchanged; a null address: none). */
export type ClientServicePatch = {
  address?: unknown;
  email?: string | null | undefined;
  label?: string | null | undefined;
  phones?: unknown;
};

export type ClientUpdateInput = {
  /** null clears the color. */
  color?: string | null | undefined;
  /** Replaces the current icon. */
  icon?: File | null | undefined;
  name?: string | null | undefined;
  removeIcon?: boolean | null | undefined;
};

export type CommentSnapshotInput = {
  body: string;
  createdAt: string;
  updatedAt: string;
};

/** Kind of item a comment goes on. */
export type CommentTarget =
  | 'BUDGET'
  | 'CATALOG_ITEM'
  | 'DOCUMENT'
  | 'EVENT'
  | 'IMPORTED_DOCUMENT'
  | 'LIBRARY_DOCUMENT'
  | 'LIST_ITEM'
  | 'MAIL'
  | 'RELATION'
  | 'ROUTINE'
  | 'SCHEDULE'
  | 'SHOPPING_ITEM'
  | 'SHOPPING_LIST'
  | 'SHOPPING_PRODUCT'
  | 'TASK'
  | 'TIME_ENTRY'
  | 'TREASURY_ENTRY';

/** Changes of the business profile (omitted fields unchanged). */
export type CompanyProfilePatch = {
  accountHolder?: string | null | undefined;
  activityCode?: string | null | undefined;
  address?: unknown;
  bankName?: string | null | undefined;
  bic?: string | null | undefined;
  capital?: string | null | undefined;
  contact?: string | null | undefined;
  email?: string | null | undefined;
  iban?: string | null | undefined;
  lateInterest?: string | null | undefined;
  legalForm?: string | null | undefined;
  name?: string | null | undefined;
  otherMentions?: string | null | undefined;
  paymentDays?: number | null | undefined;
  paymentMethods?: string | null | undefined;
  paymentTerms?: string | null | undefined;
  phone?: string | null | undefined;
  quoteValidityDays?: number | null | undefined;
  referenceLabel?: string | null | undefined;
  registration?: string | null | undefined;
  siren?: string | null | undefined;
  siret?: string | null | undefined;
  vatApplicable?: boolean | null | undefined;
  vatExemptionText?: string | null | undefined;
  vatNumber?: string | null | undefined;
  website?: string | null | undefined;
};

export type ContributorInput = {
  avatar?: File | null | undefined;
  handle: string;
  /** What its details come from (it has none of its own). */
  link?: ContributorLinkInput | null | undefined;
  name: string;
  /** Projects the contributor is directly attached to. */
  projectIds?: Array<string | number> | null | undefined;
};

/** What the details of a contributor come from, one at most; the link replaces the one it had. */
export type ContributorLinkInput = {
  /** Client contact (kind CONTACT), not linked to another contributor. */
  contactId?: string | number | null | undefined;
  kind: ContributorLinkKind;
  /** Relation (kind RELATION), not linked to another contributor. */
  relationId?: string | number | null | undefined;
};

export type ContributorLinkKind =
  | 'CONTACT'
  | 'MEMBER'
  | 'NONE'
  | 'RELATION';

export type ContributorUpdateInput = {
  avatar?: File | null | undefined;
  handle?: string | null | undefined;
  /** What its details come from (it has none of its own). */
  link?: ContributorLinkInput | null | undefined;
  name?: string | null | undefined;
  /** Projects the contributor is directly attached to. */
  projectIds?: Array<string | number> | null | undefined;
  removeAvatar?: boolean | null | undefined;
};

export type CountdownInput = {
  /** Event it is launched for. */
  eventId?: string | number | null | undefined;
  /** Its name; none: « Minuteur ». */
  label?: string | null | undefined;
  linkLabel?: string | null | undefined;
  /** List it is launched for. */
  listId?: string | number | null | undefined;
  /** Occurrence of that routine or recurring event. */
  occurrenceDate?: string | null | undefined;
  /** Page of the app its ring links to. */
  path?: string | null | undefined;
  /** Ringtone of the bank; none: the one of the settings. */
  ringtone?: string | null | undefined;
  /** Routine it is launched for. */
  routineId?: string | number | null | undefined;
  /** Duration, 1 minute to 24 hours. */
  seconds: number;
  /** Name of its item. */
  subject?: string | null | undefined;
  /** Task it is launched for (a dead time, a saved timer). */
  taskId?: string | number | null | undefined;
  /** Workspace of its item. */
  workspaceId?: string | number | null | undefined;
};

export type DashboardChartInput = {
  config: unknown;
  label: string;
  wide: boolean;
};

/** Changes of a chart (omitted fields unchanged). */
export type DashboardChartPatch = {
  config?: unknown;
  label?: string | null | undefined;
  wide?: boolean | null | undefined;
};

/** Where a dashboard is shown: general (page and projects), treasury page (treasury charts only), accounting documents page (invoicing charts only). */
export type DashboardSection =
  | 'ACCOUNTING'
  | 'GENERAL'
  | 'TREASURY';

export type DeadTimeInput = {
  label: string;
  /** 1 to 1 440. */
  minutes: number;
  /** Ringtone of the bank; none: the one of the settings. */
  ringtone?: string | null | undefined;
};

/** Changes of the schedules without kind (omitted fields unchanged; a null leaves a field unchanged, but clears the color). */
export type DefaultScheduleKindPatch = {
  /** Null: none (the green of working hours). */
  color?: string | null | undefined;
  dayBar?: boolean | null | undefined;
  dayDisplay?: string | null | undefined;
  /** Empty: "Travail". */
  label?: string | null | undefined;
  monthDisplay?: string | null | undefined;
};

export type DiscountType =
  | 'AMOUNT'
  | 'PERCENT';

export type DocumentPaymentInput = {
  accountId: string | number;
  amount: number;
  date: string;
  methodId?: string | number | null | undefined;
};

export type DocumentStatusCategory =
  | 'ACCEPTED'
  | 'CREDIT_DUE'
  | 'PAID'
  | 'REFUSED'
  | 'SENT'
  | 'TO_SEND';

export type DocumentStatusScope =
  | 'INVOICE'
  | 'QUOTE';

/** Kind of element made a draft or active by `setDraft`. */
export type DraftableKind =
  | 'LIST'
  | 'RECURRING_INVOICE'
  | 'ROUTINE'
  | 'SHOPPING_LIST'
  | 'TASK'
  | 'TREASURY_BUDGET'
  | 'TREASURY_ENTRY';

export type EventRoutineLinkInput = {
  /** Day that identifies the occurrence of the routine (YYYY-MM-DD). */
  date: string;
  routineId: string | number;
  /** Moved with the event: the day it shows on now (YYYY-MM-DD); the occurrence of that routine shown that day is linked, none there: the link is dropped. */
  shownDate?: string | null | undefined;
};

/** Other hours of an event on some weekdays (« Horaires »). */
export type EventWeekdayHoursInput = {
  endTime: string;
  startTime: string;
  /** 1 (Monday) to 7 (Sunday), each on one line at most. */
  weekdays: Array<number>;
};

export type GeoPointInput = {
  lat: number;
  lon: number;
};

export type GithubLinkInput = {
  deadlineFieldId?: string | null | undefined;
  effortFieldId?: string | null | undefined;
  enabled: boolean;
  endFieldId?: string | null | undefined;
  iterationFieldId?: string | null | undefined;
  priorityFieldId?: string | null | undefined;
  /** { [ordoPriorityId]: optionId } */
  priorityOptions: unknown;
  pushExisting: boolean;
  /** owner/name: new tasks become issues of it; drafts without it. */
  repositoryName?: string | null | undefined;
  startFieldId?: string | null | undefined;
  statusFieldId?: string | null | undefined;
  /** { [ordoStatusId]: optionId } */
  statusOptions: unknown;
  syncAssignees: boolean;
  syncLabels: boolean;
  /** Number field receiving the tracked time, in hours (Ordo → GitHub). */
  timeSpentFieldId?: string | null | undefined;
  typeFieldId?: string | null | undefined;
  /** { [ordoTypeId]: optionId or issue type id } */
  typeOptions: unknown;
  /** FIELD (typeFieldId), ISSUE_TYPE (issue types of the organization), or null. */
  typeSource?: string | null | undefined;
  url: string;
  /** Sprints written as iterations on GitHub. Default = false. */
  writeIterations?: boolean | null | undefined;
};

/** Changes of the settings of a link (omitted fields unchanged; a null field of the board: not synced; its board stays). */
export type GithubLinkPatch = {
  deadlineFieldId?: string | null | undefined;
  effortFieldId?: string | null | undefined;
  enabled?: boolean | null | undefined;
  endFieldId?: string | null | undefined;
  iterationFieldId?: string | null | undefined;
  priorityFieldId?: string | null | undefined;
  /** { [ordoPriorityId]: optionId } */
  priorityOptions?: unknown;
  pushExisting?: boolean | null | undefined;
  /** owner/name: new tasks become issues of it; drafts without it. */
  repositoryName?: string | null | undefined;
  startFieldId?: string | null | undefined;
  statusFieldId?: string | null | undefined;
  /** { [ordoStatusId]: optionId } */
  statusOptions?: unknown;
  syncAssignees?: boolean | null | undefined;
  syncLabels?: boolean | null | undefined;
  /** Number field receiving the tracked time, in hours (Ordo → GitHub). */
  timeSpentFieldId?: string | null | undefined;
  typeFieldId?: string | null | undefined;
  /** { [ordoTypeId]: optionId or issue type id } */
  typeOptions?: unknown;
  /** FIELD (typeFieldId), ISSUE_TYPE (issue types of the organization), or null. */
  typeSource?: string | null | undefined;
  /** Sprints written as iterations on GitHub. Default = false. */
  writeIterations?: boolean | null | undefined;
};

/** Where a task of a project tree linked to a GitHub board stands: on the board, not on GitHub, or removed from the board (not sent again by the sync). */
export type GithubTaskState =
  | 'NOT_SENT'
  | 'REMOVED'
  | 'SYNCED';

export type ImportedDocumentInput = {
  clientId?: string | number | null | undefined;
  clientName?: string | null | undefined;
  currency: string;
  dueDate?: string | null | undefined;
  issueDate: string;
  label?: string | null | undefined;
  note?: string | null | undefined;
  number: string;
  projectId?: string | number | null | undefined;
  settled: boolean;
  totalGross: number;
  totalNet: number;
  totalVat: number;
  type: AccountingDocumentType;
};

/** Changes of an imported document (omitted fields unchanged; null empties the fields that may be empty). */
export type ImportedDocumentPatch = {
  clientId?: string | number | null | undefined;
  clientName?: string | null | undefined;
  currency?: string | null | undefined;
  dueDate?: string | null | undefined;
  issueDate?: string | null | undefined;
  label?: string | null | undefined;
  note?: string | null | undefined;
  number?: string | null | undefined;
  projectId?: string | number | null | undefined;
  settled?: boolean | null | undefined;
  totalGross?: number | null | undefined;
  totalNet?: number | null | undefined;
  totalVat?: number | null | undefined;
  type?: AccountingDocumentType | null | undefined;
};

/** Where the value a field goes by comes from: OWN, PARENT (« (parent) »), and for the dates of a task MILESTONE (« (jalon) »), PROJECT (« (projet) »), SPRINT (« (sprint) »). */
export type InheritSource =
  | 'MILESTONE'
  | 'OWN'
  | 'PARENT'
  | 'PROJECT'
  | 'SPRINT';

/** State of an inherited field of a sub-task or sub-routine: INHERITED (its parent’s, live), OWN (its own value; a top-level item’s fields always are), CLEARED (emptied on purpose, « aucun », even when its parent has one). */
export type InheritState =
  | 'CLEARED'
  | 'INHERITED'
  | 'OWN';

export type ItemLinkInput = {
  label: string;
  url: string;
};

/** Label and color of an item of a simple list. */
export type LabelColorInput = {
  color: string;
  label: string;
};

/** Changes of an item of a simple list (omitted fields unchanged). */
export type LabelColorPatch = {
  color?: string | null | undefined;
  label?: string | null | undefined;
};

/** Label of an item of a simple list without color. */
export type LabelInput = {
  label: string;
};

/** Changes of an item of a simple list without color (omitted fields unchanged). */
export type LabelPatch = {
  label?: string | null | undefined;
};

export type ListInput = {
  categoryIds: Array<string | number>;
  color?: string | null | undefined;
  icon?: File | null | undefined;
  label: string;
  note?: string | null | undefined;
  portions?: number | null | undefined;
  projectId?: string | number | null | undefined;
};

export type ListItemInput = {
  categoryId?: string | number | null | undefined;
  consumable?: boolean | null | undefined;
  id?: string | number | null | undefined;
  label: string;
  memberIds?: Array<string | number> | null | undefined;
  note?: string | null | undefined;
  optional?: boolean | null | undefined;
  perishable?: boolean | null | undefined;
  productId?: string | number | null | undefined;
  quantity?: number | null | undefined;
  relationIds?: Array<string | number> | null | undefined;
  storageId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  /** Unit of its quantity (none: no unit). */
  unitId?: string | number | null | undefined;
  url?: string | null | undefined;
};

/** Changes of an item of a list or of a checklist (omitted fields unchanged; a null optional field: none). */
export type ListItemPatch = {
  categoryId?: string | number | null | undefined;
  consumable?: boolean | null | undefined;
  label?: string | null | undefined;
  memberIds?: Array<string | number> | null | undefined;
  note?: string | null | undefined;
  optional?: boolean | null | undefined;
  perishable?: boolean | null | undefined;
  productId?: string | number | null | undefined;
  quantity?: number | null | undefined;
  relationIds?: Array<string | number> | null | undefined;
  storageId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  /** Unit of its quantity (none: no unit). */
  unitId?: string | number | null | undefined;
  url?: string | null | undefined;
};

export type ListLinkInput = {
  listId: string | number;
  multiplier: number;
};

/** Changes of a list (omitted fields unchanged; a null color, note, portions or project: none). */
export type ListPatch = {
  categoryIds?: Array<string | number> | null | undefined;
  color?: string | null | undefined;
  /** Replaces the current image. */
  icon?: File | null | undefined;
  label?: string | null | undefined;
  note?: string | null | undefined;
  portions?: number | null | undefined;
  projectId?: string | number | null | undefined;
  removeIcon?: boolean | null | undefined;
};

/** Empty passwords keep the saved ones on edition. */
export type MailAccountInput = {
  displayName: string;
  email: string;
  imapHost: string;
  imapPassword: string;
  imapPort: number;
  imapSecure: boolean;
  imapUser: string;
  label: string;
  saveSent: boolean;
  smtpHost: string;
  smtpPassword: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
};

/** Changes of the settings of an account (omitted fields unchanged; an empty password keeps the saved one). */
export type MailAccountPatch = {
  displayName?: string | null | undefined;
  email?: string | null | undefined;
  imapHost?: string | null | undefined;
  imapPassword?: string | null | undefined;
  imapPort?: number | null | undefined;
  imapSecure?: boolean | null | undefined;
  imapUser?: string | null | undefined;
  label?: string | null | undefined;
  saveSent?: boolean | null | undefined;
  smtpHost?: string | null | undefined;
  smtpPassword?: string | null | undefined;
  smtpPort?: number | null | undefined;
  smtpSecure?: boolean | null | undefined;
  smtpUser?: string | null | undefined;
};

/** Files of another message to attach again (forward, or files kept from a draft). */
export type MailAttachmentsFromInput = {
  accountId: string | number;
  folder: string;
  /** Attachment numbers; omitted: every file that is not an inline image. */
  indexes?: Array<number> | null | undefined;
  uid: number;
};

export type MailLocationInput = {
  accountId: string | number;
  folder: string;
  uid: number;
};

export type MailSearchInput = {
  accountIds: Array<string | number>;
  attachments?: boolean | null | undefined;
  body?: string | null | undefined;
  /** Folder path, with the folder scope. */
  folder?: string | null | undefined;
  from?: string | null | undefined;
  label: string;
  labelIds: Array<string | number>;
  /** Only the mails linked to this project (the sent ones too). */
  projectId?: string | number | null | undefined;
  /** inbox, all or folder. */
  scope: string;
  since?: string | null | undefined;
  /** all, todo or done. */
  state: string;
  subject?: string | null | undefined;
  text: string;
  to?: string | null | undefined;
  unread: boolean;
  until?: string | null | undefined;
};

/** Changes of a search folder (omitted fields unchanged; a null optional criterion: none). */
export type MailSearchPatch = {
  accountIds?: Array<string | number> | null | undefined;
  attachments?: boolean | null | undefined;
  body?: string | null | undefined;
  /** Folder path, with the folder scope. */
  folder?: string | null | undefined;
  from?: string | null | undefined;
  label?: string | null | undefined;
  labelIds?: Array<string | number> | null | undefined;
  /** Only the mails linked to this project (the sent ones too). */
  projectId?: string | number | null | undefined;
  /** inbox, all or folder. */
  scope?: string | null | undefined;
  since?: string | null | undefined;
  /** all, todo or done. */
  state?: string | null | undefined;
  subject?: string | null | undefined;
  text?: string | null | undefined;
  to?: string | null | undefined;
  unread?: boolean | null | undefined;
  until?: string | null | undefined;
};

export type MilestoneInput = {
  description?: string | null | undefined;
  dueDate?: string | null | undefined;
  label: string;
  projectId: string | number;
};

/** Omitted fields are left unchanged; null clears a field. */
export type MilestoneUpdateInput = {
  description?: string | null | undefined;
  dueDate?: string | null | undefined;
  label?: string | null | undefined;
};

/** Changes of the settings of « Ma journée » (omitted or null fields unchanged), read as a view of the agenda (a field invalid takes its default); blockFields kind by kind ({ events?, routines?, tasks? }: the kinds sent, the others unchanged; an invalid value is refused). */
export type MyDaySettingsPatch = {
  blockFields?: unknown;
  deliveries?: boolean | null | undefined;
  filters?: unknown;
  hiddenCalendarIds?: Array<string> | null | undefined;
  hiddenScheduleIds?: Array<string> | null | undefined;
  routines?: boolean | null | undefined;
  schedules?: boolean | null | undefined;
  tasks?: boolean | null | undefined;
};

/** Kind of notification a workspace can give while another one is open. */
export type NotificationSource =
  | 'MAILS';

export type PlaceInput = {
  address?: string | null | undefined;
  label: string;
  /** None for a zone. */
  lat?: number | null | undefined;
  /** None for a zone. */
  lon?: number | null | undefined;
  /** Place a zone is in. */
  parentId?: string | number | null | undefined;
};

/** Changes of a place or a zone (omitted fields unchanged; a null point: none; a null parent: a place). */
export type PlacePatch = {
  address?: string | null | undefined;
  label?: string | null | undefined;
  /** None for a zone. */
  lat?: number | null | undefined;
  /** None for a zone. */
  lon?: number | null | undefined;
  /** Place a zone is in. */
  parentId?: string | number | null | undefined;
};

/** Changes of the stock settings of a product (omitted fields unchanged; a null place: none). */
export type ProductStockPatch = {
  autoStock?: boolean | null | undefined;
  consumable?: boolean | null | undefined;
  stockLocationId?: string | number | null | undefined;
  stockTracked?: boolean | null | undefined;
};

export type ProjectInput = {
  categoryIds?: Array<string | number> | null | undefined;
  /** Client of a root project; a sub-project inherits the client of its parent. */
  clientId?: string | number | null | undefined;
  color?: string | null | undefined;
  description?: string | null | undefined;
  endDate?: string | null | undefined;
  icon?: File | null | undefined;
  label: string;
  parentId?: string | number | null | undefined;
  startDate?: string | null | undefined;
  statusId?: string | number | null | undefined;
};

export type ProjectResourceKind =
  | 'FILE'
  | 'LINK';

export type ProjectUpdateInput = {
  categoryIds?: Array<string | number> | null | undefined;
  /** null detaches the project from its client; omitted leaves it unchanged. */
  clientId?: string | number | null | undefined;
  color?: string | null | undefined;
  description?: string | null | undefined;
  endDate?: string | null | undefined;
  /** Replaces the current icon. */
  icon?: File | null | undefined;
  label?: string | null | undefined;
  /** null makes it a root project; omitted leaves it unchanged. */
  parentId?: string | number | null | undefined;
  removeIcon?: boolean | null | undefined;
  startDate?: string | null | undefined;
  statusId?: string | number | null | undefined;
};

export type PushSubscriptionInput = {
  auth: string;
  endpoint: string;
  label: string;
  p256dh: string;
};

/** Fields of a recurring invoice changed, the others kept. */
export type RecurringInvoiceChanges = {
  active?: boolean | null | undefined;
  /** Exceptions of its repetition, [{ date, to?, kind, reason?, startDate? }]; omitted: those it has. */
  exceptions?: unknown;
  label?: string | null | undefined;
  /** Its repetition, its rhythm alone. */
  recurrence?: unknown;
  startDate?: string | null | undefined;
};

export type RecurringInvoiceInput = {
  active: boolean;
  /** Exceptions of its repetition, [{ date, to?, kind, reason?, startDate? }]; omitted: those it has. */
  exceptions?: unknown;
  label: string;
  /** Its repetition, its rhythm alone. */
  recurrence: unknown;
  startDate: string;
};

export type ReminderInput = {
  /** `start` (default) or `end` (events and routines); `openEnd`, `dueStart` (routines). */
  anchor?: string | null | undefined;
  /** HH:MM. */
  at?: string | null | undefined;
  /** Minutes before, 0 to 1 440. */
  before?: number | null | undefined;
  /** Days before, 1 to 30, with `at`. */
  days?: number | null | undefined;
  /** Ringtone of the bank; none: the one of the settings. */
  ringtone?: string | null | undefined;
};

/** Changes of how the alarms and reminders ring (omitted fields unchanged). */
export type RingSettingsPatch = {
  loop?: boolean | null | undefined;
  outside?: boolean | null | undefined;
  repeatMinutes?: number | null | undefined;
  ringMinutes?: number | null | undefined;
  ringtone?: string | null | undefined;
};

/** Same changes for several routines (omitted fields unchanged; null clears projectId, parentId, priorityId and typeId). */
export type RoutineBulkChanges = {
  addAssigneeIds?: Array<string | number> | null | undefined;
  addCategoryIds?: Array<string | number> | null | undefined;
  /** « Relative à » added (never to itself). */
  addRelatedIds?: Array<string | number> | null | undefined;
  addRequiredIds?: Array<string | number> | null | undefined;
  /** Cases (with recurrence: its whole repetition); empty: its rule. */
  cases?: unknown;
  /** Fields emptied on purpose (« Vider »; START_DATE and RECURRENCE refused). A field given a value becomes their own. */
  clearFields?: Array<RoutineInheritableField> | null | undefined;
  /** HH:MM; null: no limit. */
  dueTime?: string | null | undefined;
  /** HH:MM; null: no limit. */
  fromTime?: string | null | undefined;
  /** Fields made inherited from their parent again (« Rétablir l’héritage »); routines without parent unchanged. */
  inheritFields?: Array<RoutineInheritableField> | null | undefined;
  /** Times of the day following its rule. */
  moments?: unknown;
  /** « Ouverture » of its rule; null: none. */
  opensOn?: unknown;
  /** Parent routine of each (put under it as its sub-routines); null: top-level. */
  parentId?: string | number | null | undefined;
  priorityId?: string | number | null | undefined;
  projectId?: string | number | null | undefined;
  recurrence?: unknown;
  removeAssigneeIds?: Array<string | number> | null | undefined;
  removeCategoryIds?: Array<string | number> | null | undefined;
  removeRelatedIds?: Array<string | number> | null | undefined;
  removeRequiredIds?: Array<string | number> | null | undefined;
  /** On or out of calendar schedules, following its rule; null: any time. */
  slotCondition?: unknown;
  startDate?: string | null | undefined;
  typeId?: string | number | null | undefined;
};

/** Field a sub-routine inherits from its parent; START_DATE, RECURRENCE, CASES, MOMENTS, EXCEPTIONS and OPENS_ON make its « quand ». */
export type RoutineInheritableField =
  | 'ASSIGNEES'
  | 'BENEFICIARIES'
  | 'CASES'
  | 'CATEGORIES'
  | 'EXCEPTIONS'
  | 'LOCATION'
  | 'MOMENTS'
  | 'OPENS_ON'
  | 'PRIORITY'
  | 'PROJECT'
  | 'RECURRENCE'
  | 'SLOT_CONDITION'
  | 'START_DATE';

export type RoutineInput = {
  assigneeIds: Array<string | number>;
  /** Contributors it is for; none: none. */
  beneficiaryIds?: Array<string | number> | null | undefined;
  /** Relations it is for; none: none. */
  beneficiaryRelationIds?: Array<string | number> | null | undefined;
  /** Cases (days and times of the day); empty: the repetition. */
  cases?: unknown;
  categoryIds: Array<string | number>;
  /** « Temps morts », 20 at most; required, as links: an omitted field never wipes them. */
  deadTimes: Array<DeadTimeInput>;
  description?: string | null | undefined;
  /** HH:MM. */
  dueTime?: string | null | undefined;
  /** Its own exceptions in the common shape ([{ date, to?, kind, startDate?, times, … }], as the field exceptions gives them; a sub-routine inheriting its parent's, EXCEPTIONS, adds them to its parent's and keeps inheriting them); omitted: kept. Its occurrences « supprimées » (NONE) given replace those it has (a new routine, a copy, takes them); its occurrences « annulées » and « modifiées » (other times) of a day or a period written from the list of its exceptions replace those of the same day or period; those moved, merged or kept apart are written by their own actions (moveRoutineOccurrence, changeRoutineOccurrence, deleteRoutineOccurrence, removeRoutineException), given back by an undo only (restoring). */
  exceptions?: unknown;
  /** HH:MM. */
  fromTime?: string | null | undefined;
  /** Under a parent: the fields it inherits, live (their values given are not used, its project is its parent’s). Omitted: none for a new routine, unchanged for an update. */
  inheritedFields?: Array<RoutineInheritableField> | null | undefined;
  label: string;
  /** Documents of the library linked to it (50 at most); none: none. */
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** 20 at most, http or https; required, as relatedIds: an omitted field never wipes them. */
  links: Array<ItemLinkInput>;
  location?: string | null | undefined;
  /** Point of the location; none: unknown. */
  locationLat?: number | null | undefined;
  locationLon?: number | null | undefined;
  /** Moments, [{ fromTime, dueTime, minutes, duration?, optional, onWeekdays? }]: their range (start, end time, its length in minutes, over several days too), their « Durée » (`duration`: the time doing it takes, in minutes, within the range) and the weekdays they start on within each occurrence when the occurrences can fall on several weekdays (`onWeekdays`, 1 Monday to 7; none: every day; none of them in an occurrence: not possible in it, except an occurrence moved, which keeps the moments possible on its day of origin). */
  moments?: unknown;
  /** « Ouverture » of the occurrences of its rule: { mode: DAY | WEEKDAY | WEEK | BEFORE, … }; null: none. */
  opensOn?: unknown;
  parentId?: string | number | null | undefined;
  /** Priority (the list of the tasks); none: none. */
  priorityId?: string | number | null | undefined;
  projectId?: string | number | null | undefined;
  /** Documents of projects linked to it, of its project tree (50 at most); none: none. */
  projectResourceIds?: Array<string | number> | null | undefined;
  recurrence: unknown;
  /** « Relative à »: routines related to it (same project tree). */
  relatedIds: Array<string | number>;
  reminders?: Array<ReminderInput> | null | undefined;
  requiredIds: Array<string | number>;
  /** Following its rule: on or out of calendar schedules, in groups (and / or); null: any time. */
  slotCondition?: unknown;
  startDate: string;
  /** Travel time back, in minutes; none: 0. */
  travelAfter?: number | null | undefined;
  /** Travel time there, in minutes; none: 0. */
  travelBefore?: number | null | undefined;
  /** Type (the list of the tasks); none: none. */
  typeId?: string | number | null | undefined;
};

export type RoutineOccurrenceGoneInput = {
  /** Occurrence (its day now). */
  date: string;
  id: string | number;
  /** THIS or FOLLOWING. */
  scope: CalendarEventScope;
};

/** Changes of a routine (omitted fields unchanged). */
export type RoutinePatch = {
  assigneeIds?: Array<string | number> | null | undefined;
  beneficiaryIds?: Array<string | number> | null | undefined;
  beneficiaryRelationIds?: Array<string | number> | null | undefined;
  /** Cases (with recurrence: its whole repetition); empty: its rule. */
  cases?: unknown;
  categoryIds?: Array<string | number> | null | undefined;
  /** Fields emptied on purpose (« Vider »; START_DATE and RECURRENCE refused). A field given a value becomes its own. */
  clear?: Array<RoutineInheritableField> | null | undefined;
  /** « Temps morts », 20 at most. */
  deadTimes?: Array<DeadTimeInput> | null | undefined;
  /** Empty: none. */
  description?: string | null | undefined;
  /** HH:MM; null: no limit. */
  dueTime?: string | null | undefined;
  /** Its own exceptions in the common shape ([{ date, to?, kind, startDate?, times, … }], as the field exceptions gives them; a sub-routine inheriting its parent's, EXCEPTIONS, adds them to its parent's and keeps inheriting them); omitted: kept. Its occurrences « supprimées » (NONE) given replace those it has (a new routine, a copy, takes them); its occurrences « annulées » and « modifiées » (other times) of a day or a period written from the list of its exceptions replace those of the same day or period; those moved, merged or kept apart are written by their own actions (moveRoutineOccurrence, changeRoutineOccurrence, deleteRoutineOccurrence, removeRoutineException), given back by an undo only (restoring). */
  exceptions?: unknown;
  /** HH:MM; null: no limit. */
  fromTime?: string | null | undefined;
  /** Fields made inherited from its parent again (« Rétablir l’héritage »); a sub-routine only. */
  inherit?: Array<RoutineInheritableField> | null | undefined;
  label?: string | null | undefined;
  /** Documents of the library linked. */
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** 20 at most, http or https. */
  links?: Array<ItemLinkInput> | null | undefined;
  /** Null: none (its point too). */
  location?: string | null | undefined;
  /** Point of the location; none: unknown. */
  locationLat?: number | null | undefined;
  locationLon?: number | null | undefined;
  /** Times of the day following its rule. */
  moments?: unknown;
  /** « Ouverture »: { mode: DAY | WEEKDAY | WEEK | BEFORE, … }; null: none. */
  opensOn?: unknown;
  /** Null: top level. */
  parentId?: string | number | null | undefined;
  /** Null: none. */
  priorityId?: string | number | null | undefined;
  /** Null: none. */
  projectId?: string | number | null | undefined;
  /** Documents of its project tree linked. */
  projectResourceIds?: Array<string | number> | null | undefined;
  recurrence?: unknown;
  relatedIds?: Array<string | number> | null | undefined;
  /** Minutes (24 hours at most) before the lowest date and time of an occurrence, or a time of its first day. */
  reminders?: Array<ReminderInput> | null | undefined;
  requiredIds?: Array<string | number> | null | undefined;
  /** On or out of calendar schedules, following its rule; null: any time. */
  slotCondition?: unknown;
  startDate?: string | null | undefined;
  /** Travel time back, in minutes; omitted: unchanged. */
  travelAfter?: number | null | undefined;
  /** Travel time there, in minutes; omitted: unchanged. */
  travelBefore?: number | null | undefined;
  /** Null: none. */
  typeId?: string | number | null | undefined;
};

/** An occurrence moved onto a day that has its own: both kept apart (the moved one keeps the day of its rule as its identity), or merged into one. */
export type RoutineSameDayChoice =
  /** Both kept, apart. */
  | 'KEEP_BOTH'
  /** Merged into the occurrence of that day, with the ticks and comments of both. */
  | 'MERGE';

/** A time of the day of a routine ticked again at the time it was done (the undo of an untick). */
export type RoutineSlotTick = {
  doneAt: string;
  id: string | number;
  /** Time of the day (index). */
  slot: number;
};

/** « supprimée » (NONE), « annulée » (CANCELLED), « modifiée » (MOVED). */
export type RuleExceptionKind =
  | 'CANCELLED'
  | 'MOVED'
  | 'NONE';

export type SaveMailDraftInput = {
  accountId: string | number;
  attachments?: Array<File> | null | undefined;
  attachmentsFrom?: MailAttachmentsFromInput | null | undefined;
  bcc?: Array<string> | null | undefined;
  cc?: Array<string> | null | undefined;
  html: string;
  inReplyTo?: string | null | undefined;
  projectId?: string | number | null | undefined;
  references?: Array<string> | null | undefined;
  /** Previous version of the draft, replaced. */
  replace?: MailLocationInput | null | undefined;
  subject: string;
  to: Array<string>;
};

export type SavedCountdownInput = {
  color: string;
  /** Its name, unique in the workspace. */
  label: string;
  /** Duration, 1 to 1 440 minutes. */
  minutes: number;
  /** Ringtone of the bank; none: the one of the settings. */
  ringtone?: string | null | undefined;
};

/** Changes of a saved timer (omitted fields unchanged; a null ringtone: the one of the settings). */
export type SavedCountdownPatch = {
  color?: string | null | undefined;
  label?: string | null | undefined;
  minutes?: number | null | undefined;
  ringtone?: string | null | undefined;
};

/** Item saved timers are linked to. */
export type SavedCountdownTarget =
  | 'EVENT'
  | 'LIST'
  | 'ROUTINE'
  | 'TASK';

/** Color and display of a kind of schedules subscribed to, in this workspace; null: those of the kind. */
export type ScheduleSubscriptionLookInput = {
  color?: string | null | undefined;
  dayBar?: boolean | null | undefined;
  dayDisplay?: string | null | undefined;
  monthDisplay?: string | null | undefined;
};

export type ScheduleTypeInput = {
  /** Éphémérides only: « Sert de contexte au budget ». */
  budgetContext?: boolean | null | undefined;
  color: string;
  dayBar: boolean;
  dayDisplay: string;
  /** A kind of éphémérides; set at its creation only (a conversion changes it). */
  ephemeris?: boolean | null | undefined;
  label: string;
  monthDisplay: string;
  /** Budget context only: « Partagé entre espaces ». */
  sharedContext?: boolean | null | undefined;
  /** « Indisponible »: nothing is scheduled during the slots of its schedules (they take it). */
  unavailable?: boolean | null | undefined;
};

/** Changes of a kind of time slots (omitted fields unchanged; its nature changes by a conversion only). */
export type ScheduleTypePatch = {
  /** Éphémérides only: « Sert de contexte au budget ». */
  budgetContext?: boolean | null | undefined;
  color?: string | null | undefined;
  dayBar?: boolean | null | undefined;
  dayDisplay?: string | null | undefined;
  label?: string | null | undefined;
  monthDisplay?: string | null | undefined;
  /** Budget context only: « Partagé entre espaces ». */
  sharedContext?: boolean | null | undefined;
  /** « Indisponible »: nothing is scheduled during the slots of its schedules (they take it). */
  unavailable?: boolean | null | undefined;
};

export type SendMailInput = {
  accountId: string | number;
  attachments?: Array<File> | null | undefined;
  attachmentsFrom?: MailAttachmentsFromInput | null | undefined;
  bcc?: Array<string> | null | undefined;
  cc?: Array<string> | null | undefined;
  /** Draft the mail comes from, deleted once sent. */
  draft?: MailLocationInput | null | undefined;
  /** Body, signature and quote included. */
  html: string;
  inReplyTo?: string | null | undefined;
  /** Project the mail is written from: the sent mail is linked to it. */
  projectId?: string | number | null | undefined;
  references?: Array<string> | null | undefined;
  subject: string;
  to: Array<string>;
};

export type SettingsItemLookInput = {
  /** New color; null: none (where the list allows it). */
  color?: string | null | undefined;
  /** Replaces the current image. */
  icon?: File | null | undefined;
  removeIcon?: boolean | null | undefined;
};

/** Settings list sharing the same look (color, image, label) and manual order. */
export type SettingsListKind =
  | 'CALENDAR'
  | 'CATEGORY'
  | 'DOCUMENT_STATUS'
  | 'MAIL_LABEL'
  | 'PLACE'
  | 'PROJECT_STATUS'
  | 'SAVED_COUNTDOWN'
  | 'SCHEDULE_TYPE'
  | 'SHOPPING_STORAGE'
  | 'SHOPPING_STORE'
  | 'SHOPPING_UNIT'
  | 'STOCK_LOCATION'
  | 'TASK_AUTOMATION'
  | 'TASK_PRIORITY'
  | 'TASK_STATUS'
  | 'TASK_TYPE'
  | 'TREASURY_ACCOUNT'
  | 'TREASURY_CARD'
  | 'TREASURY_COUNTERPARTY'
  | 'TREASURY_PAYMENT_METHOD';

export type ShoppingDeliveryInput = {
  address?: string | null | undefined;
  itemIds: Array<string | number>;
  label?: string | null | undefined;
  lat?: number | null | undefined;
  lon?: number | null | undefined;
  pickup: boolean;
  trackingUrl?: string | null | undefined;
  windowFrom?: string | null | undefined;
  windowTo?: string | null | undefined;
};

/** Changes of a delivery (omitted fields unchanged; a null optional field: none). */
export type ShoppingDeliveryPatch = {
  address?: string | null | undefined;
  itemIds?: Array<string | number> | null | undefined;
  label?: string | null | undefined;
  lat?: number | null | undefined;
  lon?: number | null | undefined;
  pickup?: boolean | null | undefined;
  trackingUrl?: string | null | undefined;
  windowFrom?: string | null | undefined;
  windowTo?: string | null | undefined;
};

export type ShoppingItemInput = {
  categoryId?: string | number | null | undefined;
  expiresAt?: string | null | undefined;
  label: string;
  memberIds: Array<string | number>;
  note?: string | null | undefined;
  /** Not needed: bought if possible. */
  optional?: boolean | null | undefined;
  perishable?: boolean | null | undefined;
  relationIds: Array<string | number>;
  storageId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  /** Quantity typed by hand: to buy in place of the one computed from its lists and the stock (null: the computed one). */
  typedQuantity?: number | null | undefined;
  /** Unit of its quantity (none: no unit). */
  unitId?: string | number | null | undefined;
  unitPrice?: number | null | undefined;
  url?: string | null | undefined;
};

/** Changes of an item (omitted fields unchanged; a null optional field: none). */
export type ShoppingItemPatch = {
  categoryId?: string | number | null | undefined;
  expiresAt?: string | null | undefined;
  label?: string | null | undefined;
  memberIds?: Array<string | number> | null | undefined;
  note?: string | null | undefined;
  /** Not needed: bought if possible. */
  optional?: boolean | null | undefined;
  perishable?: boolean | null | undefined;
  relationIds?: Array<string | number> | null | undefined;
  storageId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  /** Quantity typed by hand: to buy in place of the one computed from its lists and the stock (null: the computed one). */
  typedQuantity?: number | null | undefined;
  /** Unit of its quantity (none: no unit). */
  unitId?: string | number | null | undefined;
  unitPrice?: number | null | undefined;
  url?: string | null | undefined;
};

export type ShoppingItemPositionInput = {
  id: string | number;
  position: number;
};

/** How much of a list is paid: all of it (« Payée »), part of it (« Partiellement payée »). */
export type ShoppingListPayment =
  | 'PAID'
  | 'PARTIAL';

/** Occurrence of a routine a shopping list is for: the routine, and the day that identifies the occurrence. */
export type ShoppingListRoutineOccurrenceInput = {
  date: string;
  routineId: string | number;
};

export type ShoppingOrderInput = {
  date: string;
  /** Items of its list it orders (an order without list: none, its items added one by one). */
  itemIds: Array<string | number>;
  number?: string | null | undefined;
  /** Project it is put in (none: none). */
  projectId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  url?: string | null | undefined;
};

/** Changes of an order (omitted fields unchanged; a null optional field: none). */
export type ShoppingOrderPatch = {
  date?: string | null | undefined;
  /** Items of its list it orders (an order without list: none, its items added one by one). */
  itemIds?: Array<string | number> | null | undefined;
  number?: string | null | undefined;
  /** Project it is put in (none: none). */
  projectId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  url?: string | null | undefined;
};

export type ShoppingProductInput = {
  categoryId?: string | number | null | undefined;
  label: string;
  memberIds: Array<string | number>;
  missing: boolean;
  note?: string | null | undefined;
  perishable?: boolean | null | undefined;
  relationIds: Array<string | number>;
  renewal?: ShoppingRenewal | null | undefined;
  stockThreshold?: number | null | undefined;
  storageId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  /** Unit of its quantity (none: no unit). */
  unitId?: string | number | null | undefined;
  unitPrice?: number | null | undefined;
  url?: string | null | undefined;
};

/** Changes of a product (omitted fields unchanged; a null optional field: none). */
export type ShoppingProductPatch = {
  categoryId?: string | number | null | undefined;
  label?: string | null | undefined;
  memberIds?: Array<string | number> | null | undefined;
  missing?: boolean | null | undefined;
  note?: string | null | undefined;
  perishable?: boolean | null | undefined;
  relationIds?: Array<string | number> | null | undefined;
  renewal?: ShoppingRenewal | null | undefined;
  stockThreshold?: number | null | undefined;
  storageId?: string | number | null | undefined;
  storeId?: string | number | null | undefined;
  /** Unit of its quantity (none: no unit). */
  unitId?: string | number | null | undefined;
  unitPrice?: number | null | undefined;
  url?: string | null | undefined;
};

/** Changes of the purchase of an item bought (omitted fields unchanged; null: none, its own product). */
export type ShoppingPurchasePatch = {
  /** Quantity bought (received). */
  quantity?: number | null | undefined;
  /** Product received instead of its own. */
  replacementId?: string | number | null | undefined;
};

/** How often a product is bought: renewed regularly (milk), or occasional (puff pastry, bought when a list asks for it). */
export type ShoppingRenewal =
  | 'OCCASIONAL'
  | 'REGULAR';

/** Return of an item bought, or changes of it (omitted fields unchanged; null: none). */
export type ShoppingReturnPatch = {
  /** Quantity sent back (none: all of it). */
  quantity?: number | null | undefined;
  /** Treasury entry of its refund. */
  refundEntryId?: string | number | null | undefined;
};

export type SprintInput = {
  endDate: string;
  goal?: string | null | undefined;
  label: string;
  startDate: string;
};

/** Changes of a sprint (omitted fields unchanged). */
export type SprintPatch = {
  endDate?: string | null | undefined;
  /** Empty or null: none. */
  goal?: string | null | undefined;
  label?: string | null | undefined;
  startDate?: string | null | undefined;
};

export type StockAddInput = {
  /** Date of the lot. */
  expiresAt?: string | null | undefined;
  locationId?: string | number | null | undefined;
  productId: string | number;
  /** Quantity of the lot (none: the product only followed in stock). */
  quantity?: number | null | undefined;
};

export type StockLocationInput = {
  color?: string | null | undefined;
  label: string;
  parentId?: string | number | null | undefined;
};

/** Changes of a lot (omitted fields unchanged; a null place: without place; a null date: none). */
export type StockLotPatch = {
  expiresAt?: string | null | undefined;
  locationId?: string | number | null | undefined;
};

export type StockMoveInput = {
  expiresAt?: string | null | undefined;
  kind: StockMovementKind;
  /** Place of its stock (none: without place). */
  locationId?: string | number | null | undefined;
  lotId?: string | number | null | undefined;
  note?: string | null | undefined;
  productId: string | number;
  quantity: number;
};

/** Why a quantity of the stock changed. */
export type StockMovementKind =
  | 'CONSUMPTION'
  | 'CORRECTION'
  | 'LOSS'
  | 'PURCHASE'
  | 'RETURN';

export type StockPurchaseInput = {
  expiresAt?: string | null | undefined;
  locationId?: string | number | null | undefined;
  quantity: number;
  shoppingItemId: string | number;
};

/** Order, hidden and pinned columns of a data table, and the column of its tree. */
export type TableColumnLayoutInput = {
  columnOrder: Array<string>;
  hiddenColumns: Array<string>;
  pinnedColumns: Array<string>;
  treeColumn?: string | null | undefined;
};

export type TaskAutomationInput = {
  /** [{ kind, field, value }], 1 to 20: checked by `taskAutomationActionSchema`. */
  actions: unknown;
  color: string;
  /** Filter of the task table (checked by `taskAutomationConditionSchema`); null or empty: every task. */
  condition?: unknown;
  /** On (default) or off. */
  enabled?: boolean | null | undefined;
  /** Its name, unique in the workspace. */
  label: string;
  /** { event, field, change, value }: checked by `taskAutomationTriggerSchema`. */
  trigger: unknown;
};

/** Changes of a rule (omitted fields unchanged; a null condition: every task). */
export type TaskAutomationPatch = {
  actions?: unknown;
  color?: string | null | undefined;
  condition?: unknown;
  enabled?: boolean | null | undefined;
  label?: string | null | undefined;
  trigger?: unknown;
};

/** How a task is closed: done (COMPLETED) or cancelled (NOT_PLANNED, « Annulée »), as the state reason of a GitHub issue. */
export type TaskCloseReason =
  | 'COMPLETED'
  | 'NOT_PLANNED';

/** Task a row of a table of tasks goes to, chosen by hand. */
export type TaskImportChoiceInput = {
  /** ID of the row in the table. */
  key: string;
  /** Task of the project (without another « ID d’import »); null: a new task. */
  taskId?: string | number | null | undefined;
};

/** Field a sub-task inherits from its parent. */
export type TaskInheritableField =
  | 'ASSIGNEES'
  | 'BENEFICIARIES'
  | 'DEADLINE'
  | 'HOURS'
  | 'LOCATION'
  | 'MILESTONE'
  | 'MIN_DATE'
  | 'PRIORITY'
  | 'PROJECT'
  | 'SLOT_CONDITION';

export type TaskInput = {
  assigneeIds?: Array<string | number> | null | undefined;
  beneficiaryIds?: Array<string | number> | null | undefined;
  beneficiaryRelationIds?: Array<string | number> | null | undefined;
  categoryIds?: Array<string | number> | null | undefined;
  /** « Temps morts », 20 at most; null: none. */
  deadTimes?: Array<DeadTimeInput> | null | undefined;
  deadline?: string | null | undefined;
  description?: string | null | undefined;
  /** « Durée »: the time doing it takes, in minutes, 1 to 1 440; null: none. */
  duration?: number | null | undefined;
  effort?: number | null | undefined;
  endDate?: string | null | undefined;
  /** « Horaires »: { cases, exceptions }, cases of days and hours as those of a schedule (20 at most, no overlapping hours), their exceptions as those of a schedule (occurrences « supprimées » only, one per day or per period); null or no case: any time. A list of cases (a page opened before an update) is refused. Given with inherit: [HOURS], the sub-task keeps inheriting them and saves its own exceptions only (they add to those of its parent). */
  hours?: unknown;
  /** Under a parent: the fields it inherits (their values given are ignored); omitted: every field left out of the input. Ignored without parent. */
  inheritedFields?: Array<TaskInheritableField> | null | undefined;
  label: string;
  /** Documents of the library linked to it (50 at most); omitted: unchanged. */
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** 20 at most, http or https; null: none. */
  links?: Array<ItemLinkInput> | null | undefined;
  /** Null: none (its point too). */
  location?: string | null | undefined;
  /** Point of the location; none: unknown. */
  locationLat?: number | null | undefined;
  locationLon?: number | null | undefined;
  milestoneId?: string | number | null | undefined;
  minDate?: string | null | undefined;
  parentId?: string | number | null | undefined;
  priorityId?: string | number | null | undefined;
  /** None: a task of no project (no number, sprint, milestone nor GitHub item). */
  projectId?: string | number | null | undefined;
  /** Documents of projects linked to it, of its project tree (50 at most); omitted: unchanged. */
  projectResourceIds?: Array<string | number> | null | undefined;
  /** Reminders « À HH:MM » only, 10 at most; null: none. */
  reminders?: Array<ReminderInput> | null | undefined;
  /** On or out of calendar schedules, or on the free time, in groups (and / or); null: any time. */
  slotCondition?: unknown;
  sprintIds?: Array<string | number> | null | undefined;
  startDate?: string | null | undefined;
  statusId?: string | number | null | undefined;
  typeId?: string | number | null | undefined;
};

export type TaskLabelInput = {
  /** Statuses only; defaults to TODO. */
  category?: TaskStatusCategory | null | undefined;
  color: string;
  label: string;
};

export type TaskLabelUpdateInput = {
  /** Statuses only. */
  category?: TaskStatusCategory | null | undefined;
  color?: string | null | undefined;
  label?: string | null | undefined;
};

/** Tasks put back in a project by the undo of a transfer. */
export type TaskProjectMoveInput = {
  ids: Array<string | number>;
  /** Project (null: out of any project). */
  projectId?: string | number | null | undefined;
};

/** Fixed meaning of a status, a classification (to do, in progress, done, cancelled): it neither closes nor reopens tasks. */
export type TaskStatusCategory =
  | 'CANCELLED'
  | 'DONE'
  | 'IN_PROGRESS'
  | 'TODO';

/** Omitted fields are left unchanged; null clears a field (a field given a value, null included, becomes its own). Use bulkTransferTasks to change the project. */
export type TaskUpdateInput = {
  assigneeIds?: Array<string | number> | null | undefined;
  beneficiaryIds?: Array<string | number> | null | undefined;
  beneficiaryRelationIds?: Array<string | number> | null | undefined;
  categoryIds?: Array<string | number> | null | undefined;
  /** Fields emptied on purpose (« Vider »): no value, not inherited (PROJECT refused). A field given a value becomes its own. */
  clear?: Array<TaskInheritableField> | null | undefined;
  /** « Temps morts », 20 at most; null: none. */
  deadTimes?: Array<DeadTimeInput> | null | undefined;
  deadline?: string | null | undefined;
  description?: string | null | undefined;
  /** « Durée »: the time doing it takes, in minutes, 1 to 1 440; null: none. */
  duration?: number | null | undefined;
  effort?: number | null | undefined;
  endDate?: string | null | undefined;
  /** « Horaires »: { cases, exceptions }, cases of days and hours as those of a schedule (20 at most, no overlapping hours), their exceptions as those of a schedule (occurrences « supprimées » only, one per day or per period); null or no case: any time. A list of cases (a page opened before an update) is refused. Given with inherit: [HOURS], the sub-task keeps inheriting them and saves its own exceptions only (they add to those of its parent). */
  hours?: unknown;
  /** Fields made inherited from its parent again (« Rétablir l’héritage »); a sub-task only. */
  inherit?: Array<TaskInheritableField> | null | undefined;
  label?: string | null | undefined;
  /** Documents of the library linked to it (50 at most); omitted: unchanged. */
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** 20 at most, http or https; null: none. */
  links?: Array<ItemLinkInput> | null | undefined;
  /** Null: none (its point too). */
  location?: string | null | undefined;
  /** Point of the location; none: unknown. */
  locationLat?: number | null | undefined;
  locationLon?: number | null | undefined;
  milestoneId?: string | number | null | undefined;
  minDate?: string | null | undefined;
  parentId?: string | number | null | undefined;
  priorityId?: string | number | null | undefined;
  /** Documents of projects linked to it, of its project tree (50 at most); omitted: unchanged. */
  projectResourceIds?: Array<string | number> | null | undefined;
  /** Reminders « À HH:MM » only, 10 at most; null: none. */
  reminders?: Array<ReminderInput> | null | undefined;
  /** On or out of calendar schedules, or on the free time, in groups (and / or); null: any time. */
  slotCondition?: unknown;
  sprintIds?: Array<string | number> | null | undefined;
  startDate?: string | null | undefined;
  statusId?: string | number | null | undefined;
  typeId?: string | number | null | undefined;
};

export type TaskViewInput = {
  config: unknown;
  /** Tasks (default), routines, shopping lists or another table. */
  kind?: ViewKind | null | undefined;
  label: string;
  /** Project of the view; omitted or null for the home page. */
  projectId?: string | number | null | undefined;
  /** Table of a view of kind TABLE (required for it). */
  tableKey?: string | null | undefined;
};

export type TaskViewUpdateInput = {
  config?: unknown;
  label?: string | null | undefined;
};

/** Why an open task cannot be done now: its « Ouverture » is after today, its hours or its slot condition leave the moment out, a slot « Indisponible » of the workspace holds it, an event keeps its assignees busy. */
export type TaskWaitReason =
  | 'ASSIGNEE_BUSY'
  | 'NOT_OPEN'
  | 'OUTSIDE_HOURS'
  | 'OUTSIDE_SLOTS'
  | 'UNAVAILABLE';

/** At least a project, a task, a routine (the project of the first one by default) or an event. */
export type TimeEntryInput = {
  description?: string | null | undefined;
  /** Seconds. */
  duration: number;
  events?: Array<TimeEventInput> | null | undefined;
  projectId?: string | number | null | undefined;
  routineIds?: Array<string | number> | null | undefined;
  startedAt: string;
  taskIds: Array<string | number>;
};

/** Omitted fields are left unchanged. The duration of the running timer cannot be changed. */
export type TimeEntryUpdateInput = {
  description?: string | null | undefined;
  /** Seconds. */
  duration?: number | null | undefined;
  /** Omitted: unchanged. */
  events?: Array<TimeEventInput> | null | undefined;
  projectId?: string | number | null | undefined;
  /** Omitted: unchanged. */
  routineIds?: Array<string | number> | null | undefined;
  startedAt?: string | null | undefined;
  /** Omitted: unchanged. */
  taskIds?: Array<string | number> | null | undefined;
};

/** Calendar event a time is spent on (its occurrence for a recurring one). */
export type TimeEventInput = {
  eventId: string | number;
  occurrenceDate?: string | null | undefined;
};

/** At least a project, a task, a routine (the project of the first one by default) or an event. */
export type TimerInput = {
  description?: string | null | undefined;
  events?: Array<TimeEventInput> | null | undefined;
  projectId?: string | number | null | undefined;
  routineIds?: Array<string | number> | null | undefined;
  taskIds: Array<string | number>;
};

export type TravelMode =
  | 'BIKE'
  | 'CAR'
  | 'FOOT';

export type TreasuryAccountInput = {
  label: string;
  openingBalance: number;
  openingDate: string;
};

/** Changes of an account (omitted fields unchanged). */
export type TreasuryAccountPatch = {
  label?: string | null | undefined;
  openingBalance?: number | null | undefined;
  openingDate?: string | null | undefined;
};

export type TreasuryAllocationInput = {
  amount: number;
  documentId?: string | number | null | undefined;
  importedDocumentId?: string | number | null | undefined;
};

/** A budget, what no budget covers, or the total of a month (every budget and every part counted once). */
export type TreasuryBudgetChartKind =
  | 'BUDGET'
  | 'OUTSIDE'
  | 'TOTAL';

export type TreasuryBudgetInput = {
  /** Signed: negative for money out allowed, positive for money in expected. */
  amount: number;
  categoryIds: Array<string | number>;
  contextId?: string | number | null | undefined;
  memberId?: string | number | null | undefined;
  /** YYYY-MM. */
  month: string;
  relationId?: string | number | null | undefined;
  repeatEvery?: number | null | undefined;
  /** YYYY-MM. */
  repeatUntil?: string | null | undefined;
};

/** Changes of a budget and of its repetitions (omitted fields unchanged; null empties the fields that may be empty). */
export type TreasuryBudgetPatch = {
  /** Signed. */
  amount?: number | null | undefined;
  /** At least one. */
  categoryIds?: Array<string | number> | null | undefined;
  /** Null: everyday spending. */
  contextId?: string | number | null | undefined;
  /** Null: the app user (unless for a relation). */
  memberId?: string | number | null | undefined;
  /** YYYY-MM. */
  month?: string | null | undefined;
  relationId?: string | number | null | undefined;
  /** Null: that month only. */
  repeatEvery?: number | null | undefined;
  /** YYYY-MM; null: no end. */
  repeatUntil?: string | null | undefined;
};

export type TreasuryCardInput = {
  accountId: string | number;
  debitDay: number;
  label: string;
  methodId: string | number;
};

/** Changes of a card (omitted fields unchanged). */
export type TreasuryCardPatch = {
  accountId?: string | number | null | undefined;
  debitDay?: number | null | undefined;
  label?: string | null | undefined;
  methodId?: string | number | null | undefined;
};

export type TreasuryCounterpartyInput = {
  name: string;
  note?: string | null | undefined;
};

/** Changes of a counterparty (omitted fields unchanged; a null note: none). */
export type TreasuryCounterpartyPatch = {
  name?: string | null | undefined;
  note?: string | null | undefined;
};

/** Money in or out. */
export type TreasuryDirection =
  | 'IN'
  | 'OUT';

export type TreasuryEntryInput = {
  accountId: string | number;
  allocations: Array<TreasuryAllocationInput>;
  /** Signed: money in positive, money out negative. */
  amount: number;
  /** Deferred debit card it is paid with (none: its account itself); its account and payment method are the card’s. */
  cardId?: string | number | null | undefined;
  /** Its categories, a set (none on a split entry: on its lines). */
  categoryIds?: Array<string | number> | null | undefined;
  clientId?: string | number | null | undefined;
  /** Its context; none: everyday spending (none on a split entry: on its lines). */
  contextId?: string | number | null | undefined;
  counterpartyId?: string | number | null | undefined;
  date: string;
  /** On a card: month the card debits it, YYYY-MM (a repeated forecast: its first occurrence, the same month or the next). */
  debitMonth?: string | null | undefined;
  /** Forecast: exceptions of its repetition, [{ date, to?, kind }]; omitted: those it has. */
  exceptions?: unknown;
  label: string;
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** Split of the amount (none when omitted from a new entry); one field, replaced as a whole. */
  lines?: Array<TreasuryEntryLineInput> | null | undefined;
  linkedEntryIds?: Array<string | number> | null | undefined;
  /** Lines of other entries linked to it as a whole (it has no lines); omitted: those it has. */
  linkedLineIds?: Array<string | number> | null | undefined;
  /** On a card: the card’s (omitted or null: taken from it; another one is refused). */
  methodId?: string | number | null | undefined;
  note?: string | null | undefined;
  projectId?: string | number | null | undefined;
  projectResourceIds?: Array<string | number> | null | undefined;
  /** Forecast: its repetition, its rhythm alone. */
  recurrence?: unknown;
  status: TreasuryEntryStatus;
  /** Page about it on the internet (an online order…). */
  url?: string | null | undefined;
  /** The execution date when omitted (null in a change). */
  valueDate?: string | null | undefined;
};

export type TreasuryEntryLineInput = {
  categoryIds?: Array<string | number> | null | undefined;
  contextId?: string | number | null | undefined;
  /** Payer or payee of the line: a counterparty. */
  counterpartyId?: string | number | null | undefined;
  date?: string | null | undefined;
  /** Line kept (its links from other entries stay); none for a new line (left out when a line is added). */
  id?: string | number | null | undefined;
  label?: string | null | undefined;
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** Other entries, without lines. */
  linkedEntryIds?: Array<string | number> | null | undefined;
  /** Other lines: of other entries, or of the same entry (both ways: a link is stored once). */
  linkedLineIds?: Array<string | number> | null | undefined;
  loan?: boolean | null | undefined;
  memberId?: string | number | null | undefined;
  mode: TreasuryLineMode;
  projectId?: string | number | null | undefined;
  projectResourceIds?: Array<string | number> | null | undefined;
  /** Relation it is for, instead of a member. */
  relationId?: string | number | null | undefined;
  /** Page about it on the internet (an online order…). */
  url?: string | null | undefined;
  /** Signed: in the direction of the entry, or the other way. */
  value: number;
};

/** Lists of a line changed by what is added and removed (applied to the line as stored when saved: a change made from a list not yet refreshed never undoes another one). */
export type TreasuryEntryLineLists = {
  libraryDocumentIds?: TreasuryLineListChange | null | undefined;
  linkedEntryIds?: TreasuryLineListChange | null | undefined;
  linkedLineIds?: TreasuryLineListChange | null | undefined;
  projectResourceIds?: TreasuryLineListChange | null | undefined;
};

/** Changes of a line of a split (omitted fields unchanged; null empties the fields that may be empty). */
export type TreasuryEntryLinePatch = {
  categoryIds?: Array<string | number> | null | undefined;
  contextId?: string | number | null | undefined;
  /** Payer or payee of the line: a counterparty. */
  counterpartyId?: string | number | null | undefined;
  date?: string | null | undefined;
  label?: string | null | undefined;
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** Other entries, without lines. */
  linkedEntryIds?: Array<string | number> | null | undefined;
  /** Other lines: of other entries, or of the same entry (both ways: a link is stored once). */
  linkedLineIds?: Array<string | number> | null | undefined;
  loan?: boolean | null | undefined;
  memberId?: string | number | null | undefined;
  mode?: TreasuryLineMode | null | undefined;
  projectId?: string | number | null | undefined;
  projectResourceIds?: Array<string | number> | null | undefined;
  /** Relation it is for, instead of a member. */
  relationId?: string | number | null | undefined;
  /** Page about it on the internet (an online order…). */
  url?: string | null | undefined;
  /** Signed: in the direction of the entry, or the other way. */
  value?: number | null | undefined;
};

/** Changes of an entry (omitted fields unchanged; null empties the fields that may be empty). */
export type TreasuryEntryPatch = {
  accountId?: string | number | null | undefined;
  allocations?: Array<TreasuryAllocationInput> | null | undefined;
  /** Signed: money in positive, money out negative. */
  amount?: number | null | undefined;
  /** Deferred debit card it is paid with (none: its account itself); its account and payment method are the card’s. */
  cardId?: string | number | null | undefined;
  /** Its categories, a set (none on a split entry: on its lines). */
  categoryIds?: Array<string | number> | null | undefined;
  clientId?: string | number | null | undefined;
  /** Its context; none: everyday spending (none on a split entry: on its lines). */
  contextId?: string | number | null | undefined;
  counterpartyId?: string | number | null | undefined;
  date?: string | null | undefined;
  /** On a card: month the card debits it, YYYY-MM (a repeated forecast: its first occurrence, the same month or the next). */
  debitMonth?: string | null | undefined;
  /** Forecast: exceptions of its repetition, [{ date, to?, kind }]; omitted: those it has. */
  exceptions?: unknown;
  label?: string | null | undefined;
  libraryDocumentIds?: Array<string | number> | null | undefined;
  /** Split of the amount (none when omitted from a new entry); one field, replaced as a whole. */
  lines?: Array<TreasuryEntryLineInput> | null | undefined;
  linkedEntryIds?: Array<string | number> | null | undefined;
  /** Lines of other entries linked to it as a whole (it has no lines); omitted: those it has. */
  linkedLineIds?: Array<string | number> | null | undefined;
  /** On a card: the card’s (omitted or null: taken from it; another one is refused). */
  methodId?: string | number | null | undefined;
  note?: string | null | undefined;
  projectId?: string | number | null | undefined;
  projectResourceIds?: Array<string | number> | null | undefined;
  /** Forecast: its repetition, its rhythm alone. */
  recurrence?: unknown;
  status?: TreasuryEntryStatus | null | undefined;
  /** Page about it on the internet (an online order…). */
  url?: string | null | undefined;
  /** The execution date when omitted (null in a change). */
  valueDate?: string | null | undefined;
};

export type TreasuryEntryStatus =
  | 'ACTUAL'
  | 'FORECAST';

/** Ids added to a list of a line and removed from it, the others of the line kept as stored. */
export type TreasuryLineListChange = {
  added: Array<string | number>;
  removed: Array<string | number>;
};

export type TreasuryLineMode =
  | 'AMOUNT'
  | 'PERCENT';

/** Details of a member of the team or household; omitted fields are left unchanged. */
export type TreasuryMemberDetailsInput = {
  /** Birth date: YYYY-MM-DD, or --MM-DD when the year is not known. Its birthday shows in the calendar (query birthdays). Empty: none. */
  birthDate?: string | null | undefined;
  /** Reminders of its birthday « À HH:MM » or « N jours avant, à HH:MM », 10 at most. */
  birthdayReminders?: Array<ReminderInput> | null | undefined;
  /** [{ label, address }]: email addresses, 10 at most. */
  emails?: unknown;
  /** [{ label, number }], 10 at most. */
  phones?: unknown;
};

export type TreasuryPaymentMethodInput = {
  incoming: boolean;
  label: string;
  outgoing: boolean;
};

/** Changes of a payment method (omitted fields unchanged). */
export type TreasuryPaymentMethodPatch = {
  incoming?: boolean | null | undefined;
  label?: string | null | undefined;
  outgoing?: boolean | null | undefined;
};

/** The part of a line of a repeated forecast in one of its occurrences: the line and the day of the rule. */
export type TreasuryPointedLineOccurrenceInput = {
  day: string;
  lineId: string | number;
};

/** An occurrence of a repeated forecast: the forecast and the day of its rule. */
export type TreasuryPointedOccurrenceInput = {
  day: string;
  entryId: string | number;
};

/** Part of an occurrence realized: all of it, a line of the forecast, or what its lines leave. */
export type TreasuryRealizedPart =
  | 'LINE'
  | 'REST'
  | 'WHOLE';

export type TreasuryRelationInput = {
  /** Birth date: YYYY-MM-DD, or --MM-DD when the year is not known. Its birthday shows in the calendar (query birthdays). Empty: none. */
  birthDate?: string | null | undefined;
  /** Reminders of its birthday « À HH:MM » or « N jours avant, à HH:MM », 10 at most. */
  birthdayReminders?: Array<ReminderInput> | null | undefined;
  /** Contributor this person also is (not a member nor linked to a contact): its details are the relation's. */
  contributorId?: string | number | null | undefined;
  /** [{ label, address }]: email addresses, 10 at most. */
  emails?: unknown;
  name: string;
  note?: string | null | undefined;
  /** [{ label, number }], 10 at most. */
  phones?: unknown;
};

/** Changes of a relation (omitted fields unchanged; null empties its note and its contributor). */
export type TreasuryRelationPatch = {
  /** Birth date: YYYY-MM-DD, or --MM-DD when the year is not known. Its birthday shows in the calendar (query birthdays). Empty: none. */
  birthDate?: string | null | undefined;
  /** Reminders of its birthday « À HH:MM » or « N jours avant, à HH:MM », 10 at most. */
  birthdayReminders?: Array<ReminderInput> | null | undefined;
  /** Contributor this person also is (not a member nor linked to a contact): its details are the relation's. */
  contributorId?: string | number | null | undefined;
  /** [{ label, address }]: email addresses, 10 at most. */
  emails?: unknown;
  name?: string | null | undefined;
  note?: string | null | undefined;
  /** [{ label, number }], 10 at most. */
  phones?: unknown;
};

export type TreasuryStatementRowInput = {
  amount: number;
  /** With month: the debit of a deferred debit card it is (that month ticked « prélèvement effectué » on its day, no entry created). */
  cardId?: string | number | null | undefined;
  date: string;
  /** Forecast it realizes. */
  forecastId?: string | number | null | undefined;
  label: string;
  /** With cardId: the month debited, YYYY-MM. */
  month?: string | null | undefined;
  /** Occurrence of a repeated forecast it realizes. */
  occurrence?: string | null | undefined;
};

/** Changes of an item of a settings tree (omitted fields unchanged; a null parent: the top level; a null color: the one of its parent). */
export type TreeItemPatch = {
  color?: string | null | undefined;
  label?: string | null | undefined;
  parentId?: string | number | null | undefined;
};

/** What a saved view lists (TABLE: any other table, named by its key). */
export type ViewKind =
  | 'ROUTINES'
  | 'SHOPPING_LISTS'
  | 'TABLE'
  | 'TASKS';

export type WorkScheduleInput = {
  /** Cases (shared schedule case shape). */
  cases: unknown;
  endDate?: string | null | undefined;
  /** Without kind: an éphéméride, not a créneau (with one: that of its kind). */
  ephemeris?: boolean | null | undefined;
  /** Exceptions: { date, to?, kind (NONE: occurrences deleted, no slot; MOVED: changed, its own cases), reason?, cases }. */
  exceptions: unknown;
  label: string;
  /** Reminders of an éphéméride, 10 at most; omitted: left unchanged. */
  reminders?: Array<ReminderInput> | null | undefined;
  startDate: string;
  /** Kind of time it plans; none: working hours (or, an éphéméride, no kind). */
  typeId?: string | number | null | undefined;
  /** Without kind: « Indisponible », nothing is scheduled during its slots (with one: that of its kind). */
  unavailable?: boolean | null | undefined;
};

/** Changes of a schedule (omitted fields unchanged). */
export type WorkSchedulePatch = {
  /** Cases (shared schedule case shape). */
  cases?: unknown;
  /** Null: no end. */
  endDate?: string | null | undefined;
  /** Exceptions: { date, to?, kind (NONE: occurrences deleted, no slot; MOVED: changed, its own cases), reason?, cases }. */
  exceptions?: unknown;
  label?: string | null | undefined;
  /** Reminders of an éphéméride, 10 at most. */
  reminders?: Array<ReminderInput> | null | undefined;
  startDate?: string | null | undefined;
  /** Kind of time it plans; null: working hours (or, an éphéméride, no kind). */
  typeId?: string | number | null | undefined;
  /** Without kind: « Indisponible » (with one: that of its kind). */
  unavailable?: boolean | null | undefined;
};

export type WorkspaceInput = {
  kind: WorkspaceKind;
  label: string;
};

/** Professional (invoicing, clients, company) or personal workspace. */
export type WorkspaceKind =
  | 'PERSO'
  | 'PRO';

/** Changes of a workspace (omitted fields unchanged). */
export type WorkspacePatch = {
  kind?: WorkspaceKind | null | undefined;
  label?: string | null | undefined;
};

export type SetArchivedMutationVariables = Exact<{
  kind: ArchivableKind;
  ids: Array<string | number> | string | number;
  archived: boolean;
  confirmLoss?: boolean | null | undefined;
}>;


export type SetArchivedMutation = { setArchived: boolean };

export type SetDraftMutationVariables = Exact<{
  kind: DraftableKind;
  ids: Array<string | number> | string | number;
  draft: boolean;
  ownDrafts?: Array<string | number> | string | number | null | undefined;
  leaveRefused?: boolean | null | undefined;
}>;


export type SetDraftMutation = { setDraft: { left: Array<{ id: string, message: string }> } };

export type DraftRefusalQueryVariables = Exact<{
  kind: DraftableKind;
  id: string | number;
}>;


export type DraftRefusalQuery = { draftRefusal: string | null };

export type TaskViewsQueryVariables = Exact<{
  projectId?: string | number | null | undefined;
  kind?: ViewKind | null | undefined;
  tableKey?: string | null | undefined;
}>;


export type TaskViewsQuery = { taskViews: Array<{ id: string, label: string, config: unknown, isDefault: boolean, position: number }> };

export type CreateTaskViewMutationVariables = Exact<{
  input: TaskViewInput;
}>;


export type CreateTaskViewMutation = { createTaskView: { id: string } };

export type UpdateTaskViewMutationVariables = Exact<{
  id: string | number;
  input: TaskViewUpdateInput;
}>;


export type UpdateTaskViewMutation = { updateTaskView: { id: string } };

export type DuplicateTaskViewMutationVariables = Exact<{
  id: string | number;
  label: string;
}>;


export type DuplicateTaskViewMutation = { duplicateTaskView: { id: string } };

export type DeleteTaskViewMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTaskViewMutation = { deleteTaskView: boolean };

export type SetDefaultTaskViewMutationVariables = Exact<{
  id: string | number;
}>;


export type SetDefaultTaskViewMutation = { setDefaultTaskView: boolean };

export type MoveTaskViewMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveTaskViewMutation = { moveTaskView: boolean };

export type TableColumnDefaultsQueryVariables = Exact<{
  tableKey: string;
}>;


export type TableColumnDefaultsQuery = { tableColumnDefaults: { columnOrder: Array<string>, hiddenColumns: Array<string>, pinnedColumns: Array<string>, treeColumn: string | null } };

export type SetTableColumnDefaultsMutationVariables = Exact<{
  tableKey: string;
  layout?: TableColumnLayoutInput | null | undefined;
}>;


export type SetTableColumnDefaultsMutation = { setTableColumnDefaults: { columnOrder: Array<string>, hiddenColumns: Array<string>, pinnedColumns: Array<string>, treeColumn: string | null } };

export type UploadAttachmentMutationVariables = Exact<{
  file: File;
}>;


export type UploadAttachmentMutation = { uploadAttachment: { id: string, filename: string, url: string, isImage: boolean } };

export type SetSettingsItemLookMutationVariables = Exact<{
  kind: SettingsListKind;
  id: string | number;
  input: SettingsItemLookInput;
}>;


export type SetSettingsItemLookMutation = { setSettingsItemLook: string | null };

export type ReorderSettingsItemsMutationVariables = Exact<{
  kind: SettingsListKind;
  ids: Array<string | number> | string | number;
}>;


export type ReorderSettingsItemsMutation = { reorderSettingsItems: boolean };

export type CatalogItemFieldsFragment = { id: string, kind: AccountingLineKind, label: string, description: string | null, unit: AccountingUnit, unitPrice: number, vatRate: number, archived: boolean };

export type CatalogItemsQueryVariables = Exact<{ [key: string]: never; }>;


export type CatalogItemsQuery = { catalogItems: Array<{ id: string, kind: AccountingLineKind, label: string, description: string | null, unit: AccountingUnit, unitPrice: number, vatRate: number, archived: boolean }> };

export type CreateCatalogItemMutationVariables = Exact<{
  input: CatalogItemInput;
}>;


export type CreateCatalogItemMutation = { createCatalogItem: { id: string } };

export type UpdateCatalogItemMutationVariables = Exact<{
  id: string | number;
  input: CatalogItemPatch;
}>;


export type UpdateCatalogItemMutation = { updateCatalogItem: { id: string, kind: AccountingLineKind, label: string, description: string | null, unit: AccountingUnit, unitPrice: number, vatRate: number, archived: boolean } };

export type DeleteCatalogItemMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteCatalogItemMutation = { deleteCatalogItem: boolean };

export type AccountingDocumentListFieldsFragment = { id: string, archived: boolean, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, issueDate: string, dueDate: string | null, clientId: string, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalGross: number, currency: string, invoicedNet: number | null, sourceNumber: string | null, recurringId: string | null, paymentMethods: string | null, balance: number | null, paid: number | null, overdue: boolean, sentAt: string | null, sentVia: string | null, acceptedAt: string | null, depositType: DiscountType | null, depositValue: number | null, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null, attachments: Array<{ id: string, filename: string, url: string }> };

export type AccountingDocumentFieldsFragment = { serviceStart: string | null, serviceEnd: string | null, serviceId: string | null, contactId: string | null, sourceId: string | null, importedSourceId: string | null, importedSourceNumber: string | null, seller: unknown, buyer: unknown, introduction: string | null, referenceLabel: string | null, referenceValue: string | null, conclusion: string | null, paymentTerms: string | null, paymentMethods: string | null, lateInterest: string | null, depositType: DiscountType | null, depositValue: number | null, billingSchedule: string | null, otherMentions: string | null, showBankDetails: boolean, vatApplicable: boolean, vatExemptionText: string | null, globalDiscountType: DiscountType | null, globalDiscountValue: number | null, totalVat: number, finalizedAt: string | null, updatedAt: string, sentAt: string | null, sentVia: string | null, acceptedAt: string | null, signedFileUrl: string | null, signedFilename: string | null, paid: number | null, credited: number | null, id: string, archived: boolean, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, issueDate: string, dueDate: string | null, clientId: string, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalGross: number, currency: string, invoicedNet: number | null, sourceNumber: string | null, recurringId: string | null, balance: number | null, overdue: boolean, derived: Array<{ id: string, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, totalGross: number }>, timeEntries: Array<{ id: string, projectId: string | null, description: string | null, startedAt: string, duration: number | null }>, frozenTotals: { itemsNet: number, globalDiscount: number, deductions: number, totalNet: number, totalVat: number, disbursements: number, totalGross: number, lines: Array<{ gross: number, discount: number, net: number }>, vat: Array<{ rate: number, base: number, vat: number }> } | null, reminders: Array<{ id: string, date: string, note: string | null }>, payments: Array<{ id: string, amount: number, entry: { id: string, date: string, accountLabel: string, methodLabel: string | null } }>, lines: Array<{ id: string, kind: AccountingLineKind, label: string, description: string | null, quantity: number, unit: AccountingUnit, unitPrice: number, vatRate: number, discountType: DiscountType | null, discountValue: number | null, deductedDocumentId: string | null }>, attachments: Array<{ id: string, filename: string, size: number, url: string }>, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null };

export type AccountingDocumentsQueryVariables = Exact<{
  clientId?: string | number | null | undefined;
  projectId?: string | number | null | undefined;
}>;


export type AccountingDocumentsQuery = { accountingDocuments: Array<{ id: string, archived: boolean, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, issueDate: string, dueDate: string | null, clientId: string, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalGross: number, currency: string, invoicedNet: number | null, sourceNumber: string | null, recurringId: string | null, paymentMethods: string | null, balance: number | null, paid: number | null, overdue: boolean, sentAt: string | null, sentVia: string | null, acceptedAt: string | null, depositType: DiscountType | null, depositValue: number | null, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null, attachments: Array<{ id: string, filename: string, url: string }> }> };

export type AccountingDocumentQueryVariables = Exact<{
  id: string | number;
}>;


export type AccountingDocumentQuery = { accountingDocument: { serviceStart: string | null, serviceEnd: string | null, serviceId: string | null, contactId: string | null, sourceId: string | null, importedSourceId: string | null, importedSourceNumber: string | null, seller: unknown, buyer: unknown, introduction: string | null, referenceLabel: string | null, referenceValue: string | null, conclusion: string | null, paymentTerms: string | null, paymentMethods: string | null, lateInterest: string | null, depositType: DiscountType | null, depositValue: number | null, billingSchedule: string | null, otherMentions: string | null, showBankDetails: boolean, vatApplicable: boolean, vatExemptionText: string | null, globalDiscountType: DiscountType | null, globalDiscountValue: number | null, totalVat: number, finalizedAt: string | null, updatedAt: string, sentAt: string | null, sentVia: string | null, acceptedAt: string | null, signedFileUrl: string | null, signedFilename: string | null, paid: number | null, credited: number | null, id: string, archived: boolean, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, issueDate: string, dueDate: string | null, clientId: string, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalGross: number, currency: string, invoicedNet: number | null, sourceNumber: string | null, recurringId: string | null, balance: number | null, overdue: boolean, derived: Array<{ id: string, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, totalGross: number }>, timeEntries: Array<{ id: string, projectId: string | null, description: string | null, startedAt: string, duration: number | null }>, frozenTotals: { itemsNet: number, globalDiscount: number, deductions: number, totalNet: number, totalVat: number, disbursements: number, totalGross: number, lines: Array<{ gross: number, discount: number, net: number }>, vat: Array<{ rate: number, base: number, vat: number }> } | null, reminders: Array<{ id: string, date: string, note: string | null }>, payments: Array<{ id: string, amount: number, entry: { id: string, date: string, accountLabel: string, methodLabel: string | null } }>, lines: Array<{ id: string, kind: AccountingLineKind, label: string, description: string | null, quantity: number, unit: AccountingUnit, unitPrice: number, vatRate: number, discountType: DiscountType | null, discountValue: number | null, deductedDocumentId: string | null }>, attachments: Array<{ id: string, filename: string, size: number, url: string }>, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null } | null };

export type NewDocumentDefaultsQueryVariables = Exact<{
  type: AccountingDocumentType;
  clientId: string | number;
  issueDate: string;
}>;


export type NewDocumentDefaultsQuery = { newDocumentDefaults: unknown };

export type RecurringInvoiceFieldsFragment = { id: string, archived: boolean, draft: boolean, label: string, templateId: string, recurrence: unknown, exceptions: unknown, startDate: string, nextDate: string | null, toIssue: boolean, active: boolean, issuedCount: number, template: { clientName: string, totalGross: number, currency: string } };

export type RecurringInvoicesQueryVariables = Exact<{ [key: string]: never; }>;


export type RecurringInvoicesQuery = { recurringInvoices: Array<{ id: string, archived: boolean, draft: boolean, label: string, templateId: string, recurrence: unknown, exceptions: unknown, startDate: string, nextDate: string | null, toIssue: boolean, active: boolean, issuedCount: number, template: { clientName: string, totalGross: number, currency: string } }> };

export type ProjectResourcesQueryVariables = Exact<{
  projectId: string | number;
}>;


export type ProjectResourcesQuery = { projectResources: Array<{ id: string, kind: ProjectResourceKind, label: string, note: string | null, url: string, size: number | null, createdAt: string }> };

export type DeductibleDepositsQueryVariables = Exact<{
  clientId: string | number;
  documentId?: string | number | null | undefined;
}>;


export type DeductibleDepositsQuery = { deductibleDeposits: Array<{ id: string, number: string, issueDate: string, totalGross: number, remaining: Array<{ rate: number, amount: number }> }> };

export type LatestDocumentDateQueryVariables = Exact<{
  type: AccountingDocumentType;
  documentId?: string | number | null | undefined;
}>;


export type LatestDocumentDateQuery = { latestDocumentDate: string | null };

export type CreateAccountingDocumentMutationVariables = Exact<{
  type: AccountingDocumentType;
  input: AccountingDocumentInput;
}>;


export type CreateAccountingDocumentMutation = { createAccountingDocument: { id: string } };

export type UpdateAccountingDocumentMutationVariables = Exact<{
  id: string | number;
  input: AccountingDocumentPatch;
}>;


export type UpdateAccountingDocumentMutation = { updateAccountingDocument: { serviceStart: string | null, serviceEnd: string | null, serviceId: string | null, contactId: string | null, sourceId: string | null, importedSourceId: string | null, importedSourceNumber: string | null, seller: unknown, buyer: unknown, introduction: string | null, referenceLabel: string | null, referenceValue: string | null, conclusion: string | null, paymentTerms: string | null, paymentMethods: string | null, lateInterest: string | null, depositType: DiscountType | null, depositValue: number | null, billingSchedule: string | null, otherMentions: string | null, showBankDetails: boolean, vatApplicable: boolean, vatExemptionText: string | null, globalDiscountType: DiscountType | null, globalDiscountValue: number | null, totalVat: number, finalizedAt: string | null, updatedAt: string, sentAt: string | null, sentVia: string | null, acceptedAt: string | null, signedFileUrl: string | null, signedFilename: string | null, paid: number | null, credited: number | null, id: string, archived: boolean, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, issueDate: string, dueDate: string | null, clientId: string, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalGross: number, currency: string, invoicedNet: number | null, sourceNumber: string | null, recurringId: string | null, balance: number | null, overdue: boolean, derived: Array<{ id: string, type: AccountingDocumentType, status: AccountingDocumentStatus, number: string | null, totalGross: number }>, timeEntries: Array<{ id: string, projectId: string | null, description: string | null, startedAt: string, duration: number | null }>, frozenTotals: { itemsNet: number, globalDiscount: number, deductions: number, totalNet: number, totalVat: number, disbursements: number, totalGross: number, lines: Array<{ gross: number, discount: number, net: number }>, vat: Array<{ rate: number, base: number, vat: number }> } | null, reminders: Array<{ id: string, date: string, note: string | null }>, payments: Array<{ id: string, amount: number, entry: { id: string, date: string, accountLabel: string, methodLabel: string | null } }>, lines: Array<{ id: string, kind: AccountingLineKind, label: string, description: string | null, quantity: number, unit: AccountingUnit, unitPrice: number, vatRate: number, discountType: DiscountType | null, discountValue: number | null, deductedDocumentId: string | null }>, attachments: Array<{ id: string, filename: string, size: number, url: string }>, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null } };

export type DeleteAccountingDocumentMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteAccountingDocumentMutation = { deleteAccountingDocument: boolean };

export type FinalizeAccountingDocumentMutationVariables = Exact<{
  id: string | number;
}>;


export type FinalizeAccountingDocumentMutation = { finalizeAccountingDocument: { id: string, number: string | null } };

export type CreateDocumentFromMutationVariables = Exact<{
  sourceId: string | number;
  type: AccountingDocumentType;
  depositPercent?: number | null | undefined;
  issueDate: string;
}>;


export type CreateDocumentFromMutation = { createDocumentFrom: { id: string } };

export type CreateDepositInvoiceMutationVariables = Exact<{
  quoteId?: string | number | null | undefined;
  importedQuoteId?: string | number | null | undefined;
  percent: number;
  issueDate: string;
}>;


export type CreateDepositInvoiceMutation = { createDepositInvoice: { id: string } };

export type DuplicateAccountingDocumentMutationVariables = Exact<{
  id: string | number;
  issueDate: string;
}>;


export type DuplicateAccountingDocumentMutation = { duplicateAccountingDocument: { id: string } };

export type AddAccountingAttachmentsMutationVariables = Exact<{
  id: string | number;
  files: Array<File> | File;
}>;


export type AddAccountingAttachmentsMutation = { addAccountingAttachments: Array<{ id: string }> };

export type SetAccountingDocumentProjectMutationVariables = Exact<{
  id: string | number;
  projectId?: string | number | null | undefined;
}>;


export type SetAccountingDocumentProjectMutation = { setAccountingDocumentProject: boolean };

export type SetAccountingDocumentCollectionAccountMutationVariables = Exact<{
  id: string | number;
  accountId?: string | number | null | undefined;
}>;


export type SetAccountingDocumentCollectionAccountMutation = { setAccountingDocumentCollectionAccount: boolean };

export type SetImportedDocumentCollectionAccountMutationVariables = Exact<{
  id: string | number;
  accountId?: string | number | null | undefined;
}>;


export type SetImportedDocumentCollectionAccountMutation = { setImportedDocumentCollectionAccount: boolean };

export type SetImportedDocumentProjectMutationVariables = Exact<{
  id: string | number;
  projectId?: string | number | null | undefined;
}>;


export type SetImportedDocumentProjectMutation = { setImportedDocumentProject: boolean };

export type RemoveAccountingAttachmentMutationVariables = Exact<{
  attachmentId: string | number;
}>;


export type RemoveAccountingAttachmentMutation = { removeAccountingAttachment: boolean };

export type CreateRecurringInvoiceMutationVariables = Exact<{
  documentId: string | number;
  input: RecurringInvoiceInput;
  draft?: boolean | null | undefined;
}>;


export type CreateRecurringInvoiceMutation = { createRecurringInvoice: { id: string } };

export type UpdateRecurringInvoiceMutationVariables = Exact<{
  id: string | number;
  input: RecurringInvoiceChanges;
}>;


export type UpdateRecurringInvoiceMutation = { updateRecurringInvoice: { id: string, archived: boolean, draft: boolean, label: string, templateId: string, recurrence: unknown, exceptions: unknown, startDate: string, nextDate: string | null, toIssue: boolean, active: boolean, issuedCount: number, template: { clientName: string, totalGross: number, currency: string } } };

export type IssueRecurringInvoiceMutationVariables = Exact<{
  id: string | number;
  issueDate: string;
}>;


export type IssueRecurringInvoiceMutation = { issueRecurringInvoice: Array<{ id: string, issueDate: string }> };

export type DeleteRecurringInvoiceMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteRecurringInvoiceMutation = { deleteRecurringInvoice: boolean };

export type AddProjectLinkMutationVariables = Exact<{
  projectId: string | number;
  label: string;
  url: string;
  note?: string | null | undefined;
}>;


export type AddProjectLinkMutation = { addProjectLink: { id: string } };

export type AddProjectFilesMutationVariables = Exact<{
  projectId: string | number;
  files: Array<File> | File;
}>;


export type AddProjectFilesMutation = { addProjectFiles: Array<{ id: string }> };

export type UpdateProjectResourceMutationVariables = Exact<{
  id: string | number;
  label?: string | null | undefined;
  url?: string | null | undefined;
  note?: string | null | undefined;
}>;


export type UpdateProjectResourceMutation = { updateProjectResource: { id: string } };

export type DeleteProjectResourceMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteProjectResourceMutation = { deleteProjectResource: boolean };

export type MoveProjectResourceMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveProjectResourceMutation = { moveProjectResource: boolean };

export type ImportedDocumentFieldsFragment = { id: string, archived: boolean, type: AccountingDocumentType, number: string, issueDate: string, dueDate: string | null, clientId: string | null, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalVat: number, totalGross: number, currency: string, note: string | null, fileUrl: string | null, filename: string | null, settled: boolean, paid: number | null, balance: number | null, overdue: boolean, fileMimeType: string | null, sentAt: string | null, sentVia: string | null, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null };

export type ImportedDocumentsQueryVariables = Exact<{
  clientId?: string | number | null | undefined;
  projectId?: string | number | null | undefined;
}>;


export type ImportedDocumentsQuery = { importedDocuments: Array<{ id: string, archived: boolean, type: AccountingDocumentType, number: string, issueDate: string, dueDate: string | null, clientId: string | null, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalVat: number, totalGross: number, currency: string, note: string | null, fileUrl: string | null, filename: string | null, settled: boolean, paid: number | null, balance: number | null, overdue: boolean, fileMimeType: string | null, sentAt: string | null, sentVia: string | null, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null }> };

export type ImportedDocumentQueryVariables = Exact<{
  id: string | number;
}>;


export type ImportedDocumentQuery = { importedDocument: { id: string, archived: boolean, type: AccountingDocumentType, number: string, issueDate: string, dueDate: string | null, clientId: string | null, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalVat: number, totalGross: number, currency: string, note: string | null, fileUrl: string | null, filename: string | null, settled: boolean, paid: number | null, balance: number | null, overdue: boolean, fileMimeType: string | null, sentAt: string | null, sentVia: string | null, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null } | null };

export type MarkImportedDocumentSentMutationVariables = Exact<{
  id: string | number;
  date?: string | null | undefined;
  via?: string | null | undefined;
  statusId: string | number;
}>;


export type MarkImportedDocumentSentMutation = { markImportedDocumentSent: boolean };

export type SetImportedDocumentTrackingStatusMutationVariables = Exact<{
  id: string | number;
  statusId?: string | number | null | undefined;
}>;


export type SetImportedDocumentTrackingStatusMutation = { setImportedDocumentTrackingStatus: boolean };

export type ImportDocumentMutationVariables = Exact<{
  input: ImportedDocumentInput;
  file?: File | null | undefined;
}>;


export type ImportDocumentMutation = { importDocument: { id: string } };

export type UpdateImportedDocumentMutationVariables = Exact<{
  id: string | number;
  input: ImportedDocumentPatch;
  file?: File | null | undefined;
}>;


export type UpdateImportedDocumentMutation = { updateImportedDocument: { id: string, archived: boolean, type: AccountingDocumentType, number: string, issueDate: string, dueDate: string | null, clientId: string | null, clientName: string, projectId: string | null, collectionAccountId: string | null, label: string | null, totalNet: number, totalVat: number, totalGross: number, currency: string, note: string | null, fileUrl: string | null, filename: string | null, settled: boolean, paid: number | null, balance: number | null, overdue: boolean, fileMimeType: string | null, sentAt: string | null, sentVia: string | null, trackingStatus: { id: string, archived: boolean, label: string, color: string, category: DocumentStatusCategory } | null } };

export type DeleteImportedDocumentMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteImportedDocumentMutation = { deleteImportedDocument: boolean };

export type CompanyProfileFieldsFragment = { name: string, contact: string | null, legalForm: string | null, capital: string | null, registration: string | null, siren: string | null, siret: string | null, activityCode: string | null, vatNumber: string | null, vatApplicable: boolean, vatExemptionText: string, address: unknown, email: string | null, phone: string | null, website: string | null, logoUrl: string | null, bankName: string | null, accountHolder: string | null, iban: string | null, bic: string | null, paymentTerms: string, paymentDays: number, paymentMethods: string, lateInterest: string, otherMentions: string, referenceLabel: string, quoteValidityDays: number };

export type CompanyProfileQueryVariables = Exact<{ [key: string]: never; }>;


export type CompanyProfileQuery = { companyProfile: { name: string, contact: string | null, legalForm: string | null, capital: string | null, registration: string | null, siren: string | null, siret: string | null, activityCode: string | null, vatNumber: string | null, vatApplicable: boolean, vatExemptionText: string, address: unknown, email: string | null, phone: string | null, website: string | null, logoUrl: string | null, bankName: string | null, accountHolder: string | null, iban: string | null, bic: string | null, paymentTerms: string, paymentDays: number, paymentMethods: string, lateInterest: string, otherMentions: string, referenceLabel: string, quoteValidityDays: number } };

export type DocumentSequencesQueryVariables = Exact<{
  year: number;
}>;


export type DocumentSequencesQuery = { documentSequences: Array<{ type: AccountingDocumentType, year: number, nextNumber: number, minimum: number }> };

export type ClientServiceFieldsFragment = { id: string, label: string, address: unknown, email: string | null, phones: unknown };

export type ClientContactFieldsFragment = { id: string, serviceId: string | null, firstName: string, lastName: string, email: string | null, jobTitle: string | null, phones: unknown, archived: boolean };

export type ClientDetailsFieldsFragment = { id: string, name: string, archived: boolean, kind: ClientKind, firstName: string | null, lastName: string | null, address: unknown, email: string | null, phones: unknown, website: string | null, vatNumber: string | null, siren: string | null, siret: string | null, activityCode: string | null };

export type ClientBillingQueryVariables = Exact<{
  id: string | number;
}>;


export type ClientBillingQuery = { client: { id: string, name: string, archived: boolean, kind: ClientKind, firstName: string | null, lastName: string | null, address: unknown, email: string | null, phones: unknown, website: string | null, vatNumber: string | null, siren: string | null, siret: string | null, activityCode: string | null, services: Array<{ id: string, label: string, address: unknown, email: string | null, phones: unknown }>, contacts: Array<{ id: string, serviceId: string | null, firstName: string, lastName: string, email: string | null, jobTitle: string | null, phones: unknown, archived: boolean }> } | null };

export type ClientContactsQueryVariables = Exact<{ [key: string]: never; }>;


export type ClientContactsQuery = { clientContacts: Array<{ id: string, firstName: string, lastName: string, email: string | null, phones: unknown, archived: boolean, client: { id: string, name: string, archived: boolean } }> };

export type UpdateCompanyProfileMutationVariables = Exact<{
  input: CompanyProfilePatch;
}>;


export type UpdateCompanyProfileMutation = { updateCompanyProfile: { name: string, contact: string | null, legalForm: string | null, capital: string | null, registration: string | null, siren: string | null, siret: string | null, activityCode: string | null, vatNumber: string | null, vatApplicable: boolean, vatExemptionText: string, address: unknown, email: string | null, phone: string | null, website: string | null, logoUrl: string | null, bankName: string | null, accountHolder: string | null, iban: string | null, bic: string | null, paymentTerms: string, paymentDays: number, paymentMethods: string, lateInterest: string, otherMentions: string, referenceLabel: string, quoteValidityDays: number } };

export type SetCompanyLogoMutationVariables = Exact<{
  file?: File | null | undefined;
}>;


export type SetCompanyLogoMutation = { setCompanyLogo: { logoUrl: string | null } };

export type SetDocumentSequenceMutationVariables = Exact<{
  type: AccountingDocumentType;
  year: number;
  nextNumber: number;
}>;


export type SetDocumentSequenceMutation = { setDocumentSequence: boolean };

export type UpdateClientDetailsMutationVariables = Exact<{
  id: string | number;
  input: ClientDetailsPatch;
}>;


export type UpdateClientDetailsMutation = { updateClientDetails: { id: string, name: string, archived: boolean, kind: ClientKind, firstName: string | null, lastName: string | null, address: unknown, email: string | null, phones: unknown, website: string | null, vatNumber: string | null, siren: string | null, siret: string | null, activityCode: string | null } };

export type CreateClientServiceMutationVariables = Exact<{
  clientId: string | number;
  input: ClientServiceInput;
}>;


export type CreateClientServiceMutation = { createClientService: { id: string } };

export type UpdateClientServiceMutationVariables = Exact<{
  id: string | number;
  input: ClientServicePatch;
}>;


export type UpdateClientServiceMutation = { updateClientService: { clientId: string, id: string, label: string, address: unknown, email: string | null, phones: unknown } };

export type DeleteClientServiceMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteClientServiceMutation = { deleteClientService: boolean };

export type CreateClientContactMutationVariables = Exact<{
  clientId: string | number;
  input: ClientContactInput;
}>;


export type CreateClientContactMutation = { createClientContact: { id: string } };

export type UpdateClientContactMutationVariables = Exact<{
  id: string | number;
  input: ClientContactPatch;
}>;


export type UpdateClientContactMutation = { updateClientContact: { clientId: string, id: string, serviceId: string | null, firstName: string, lastName: string, email: string | null, jobTitle: string | null, phones: unknown, archived: boolean } };

export type DeleteClientContactMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteClientContactMutation = { deleteClientContact: boolean };

export type DocumentStatusesQueryVariables = Exact<{ [key: string]: never; }>;


export type DocumentStatusesQuery = { documentStatuses: Array<{ id: string, archived: boolean, scope: DocumentStatusScope, label: string, color: string, iconUrl: string | null, category: DocumentStatusCategory, position: number, documentCount: number }> };

export type OverdueInvoicesQueryVariables = Exact<{ [key: string]: never; }>;


export type OverdueInvoicesQuery = { overdueInvoices: Array<{ id: string, archived: boolean, type: AccountingDocumentType, number: string | null, clientId: string, clientName: string, projectId: string | null, contactId: string | null, serviceId: string | null, issueDate: string, dueDate: string | null, sentAt: string | null, sentVia: string | null, totalGross: number, currency: string, balance: number | null, billingEmail: string | null, reminderCount: number, lastReminderAt: string | null }> };

export type SendDocumentRemindersMutationVariables = Exact<{
  accountId: string | number;
  documentIds: Array<string | number> | string | number;
}>;


export type SendDocumentRemindersMutation = { sendDocumentReminders: Array<{ documentId: string, number: string, error: string | null }> };

export type CreateDocumentStatusMutationVariables = Exact<{
  scope: DocumentStatusScope;
  label: string;
  color: string;
  category: DocumentStatusCategory;
}>;


export type CreateDocumentStatusMutation = { createDocumentStatus: { id: string } };

export type UpdateDocumentStatusMutationVariables = Exact<{
  id: string | number;
  label?: string | null | undefined;
  color?: string | null | undefined;
  category?: DocumentStatusCategory | null | undefined;
}>;


export type UpdateDocumentStatusMutation = { updateDocumentStatus: { id: string } };

export type DeleteDocumentStatusMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteDocumentStatusMutation = { deleteDocumentStatus: boolean };

export type SetDocumentTrackingStatusMutationVariables = Exact<{
  id: string | number;
  statusId: string | number;
}>;


export type SetDocumentTrackingStatusMutation = { setDocumentTrackingStatus: boolean };

export type MarkDocumentSentMutationVariables = Exact<{
  id: string | number;
  date?: string | null | undefined;
  via?: string | null | undefined;
  statusId?: string | number | null | undefined;
}>;


export type MarkDocumentSentMutation = { markDocumentSent: boolean };

export type AcceptQuoteMutationVariables = Exact<{
  id: string | number;
  date: string;
  file?: File | null | undefined;
}>;


export type AcceptQuoteMutation = { acceptQuote: { id: string } };

export type RemoveSignedQuoteMutationVariables = Exact<{
  id: string | number;
}>;


export type RemoveSignedQuoteMutation = { removeSignedQuote: boolean };

export type AddDocumentReminderMutationVariables = Exact<{
  id: string | number;
  note?: string | null | undefined;
}>;


export type AddDocumentReminderMutation = { addDocumentReminder: { id: string } };

export type DeleteDocumentReminderMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteDocumentReminderMutation = { deleteDocumentReminder: boolean };

export type RecordDocumentPaymentMutationVariables = Exact<{
  id: string | number;
  input: DocumentPaymentInput;
}>;


export type RecordDocumentPaymentMutation = { recordDocumentPayment: { id: string } };

export type ReminderFieldsFragment = { before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null };

export type AlarmRingFieldsFragment = { id: string, key: string, workspaceId: string | null, title: string, lines: Array<string>, path: string | null, linkLabel: string | null, ringtone: string | null, dueAt: string, ringingSince: string | null, nextAt: string | null, stoppedAt: string | null };

export type AlarmRingsQueryVariables = Exact<{ [key: string]: never; }>;


export type AlarmRingsQuery = { alarmRings: Array<{ id: string, key: string, workspaceId: string | null, title: string, lines: Array<string>, path: string | null, linkLabel: string | null, ringtone: string | null, dueAt: string, ringingSince: string | null, nextAt: string | null, stoppedAt: string | null }> };

export type RingAlarmMutationVariables = Exact<{
  input: AlarmRingInput;
}>;


export type RingAlarmMutation = { ringAlarm: { id: string, key: string, workspaceId: string | null, title: string, lines: Array<string>, path: string | null, linkLabel: string | null, ringtone: string | null, dueAt: string, ringingSince: string | null, nextAt: string | null, stoppedAt: string | null } };

export type SnoozeAlarmRingMutationVariables = Exact<{
  key: string;
}>;


export type SnoozeAlarmRingMutation = { snoozeAlarmRing: { id: string, key: string, workspaceId: string | null, title: string, lines: Array<string>, path: string | null, linkLabel: string | null, ringtone: string | null, dueAt: string, ringingSince: string | null, nextAt: string | null, stoppedAt: string | null } | null };

export type StopAlarmRingMutationVariables = Exact<{
  key: string;
}>;


export type StopAlarmRingMutation = { stopAlarmRing: boolean };

export type AlarmFieldsFragment = { id: string, label: string, note: string | null, type: AlarmType, startDate: string | null, time: string | null, recurrence: unknown, exceptions: unknown, minutes: number | null, projectId: string | null, taskId: string | null, enabled: boolean, lastFiredAt: string | null, createdAt: string };

export type AlarmsQueryVariables = Exact<{ [key: string]: never; }>;


export type AlarmsQuery = { alarms: Array<{ id: string, label: string, note: string | null, type: AlarmType, startDate: string | null, time: string | null, recurrence: unknown, exceptions: unknown, minutes: number | null, projectId: string | null, taskId: string | null, enabled: boolean, lastFiredAt: string | null, createdAt: string }> };

export type CreateAlarmMutationVariables = Exact<{
  input: AlarmInput;
}>;


export type CreateAlarmMutation = { createAlarm: { id: string } };

export type PatchAlarmMutationVariables = Exact<{
  id: string | number;
  input: AlarmPatch;
}>;


export type PatchAlarmMutation = { patchAlarm: { id: string, label: string, note: string | null, type: AlarmType, startDate: string | null, time: string | null, recurrence: unknown, exceptions: unknown, minutes: number | null, projectId: string | null, taskId: string | null, enabled: boolean, lastFiredAt: string | null, createdAt: string } };

export type SplitAlarmMutationVariables = Exact<{
  id: string | number;
  date: string;
}>;


export type SplitAlarmMutation = { splitAlarm: { id: string } };

export type UndoAlarmSplitMutationVariables = Exact<{
  id: string | number;
  splitId: string | number;
  date: string;
  recurrence: unknown;
  exceptions: unknown;
}>;


export type UndoAlarmSplitMutation = { undoAlarmSplit: { id: string } };

export type DeleteAlarmMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteAlarmMutation = { deleteAlarm: boolean };

export type MarkAlarmFiredMutationVariables = Exact<{
  id: string | number;
  at: string;
}>;


export type MarkAlarmFiredMutation = { markAlarmFired: boolean };

export type PushConfigQueryVariables = Exact<{ [key: string]: never; }>;


export type PushConfigQuery = { pushPublicKey: string | null, pushSubscriptions: Array<{ id: string, endpoint: string, label: string, createdAt: string, lastSuccessAt: string | null }> };

export type RegisterPushSubscriptionMutationVariables = Exact<{
  input: PushSubscriptionInput;
}>;


export type RegisterPushSubscriptionMutation = { registerPushSubscription: { id: string } };

export type RemovePushSubscriptionMutationVariables = Exact<{
  id: string | number;
}>;


export type RemovePushSubscriptionMutation = { removePushSubscription: boolean };

export type TestPushSubscriptionMutationVariables = Exact<{
  id: string | number;
}>;


export type TestPushSubscriptionMutation = { testPushSubscription: boolean };

export type AccountUserFragment = { id: string, username: string, email: string, pendingEmail: string | null, contributorId: string | null, ringSettings: { ringMinutes: number, loop: boolean, repeatMinutes: number, ringtone: string, outside: boolean } };

export type MeQueryVariables = Exact<{ [key: string]: never; }>;


export type MeQuery = { me: { id: string, username: string, email: string, pendingEmail: string | null, contributorId: string | null, ringSettings: { ringMinutes: number, loop: boolean, repeatMinutes: number, ringtone: string, outside: boolean } } | null };

export type LoginMutationVariables = Exact<{
  identifier: string;
  password: string;
}>;


export type LoginMutation = { login: { id: string, username: string, email: string, pendingEmail: string | null, contributorId: string | null, ringSettings: { ringMinutes: number, loop: boolean, repeatMinutes: number, ringtone: string, outside: boolean } } };

export type LogoutMutationVariables = Exact<{ [key: string]: never; }>;


export type LogoutMutation = { logout: boolean };

export type RequestPasswordResetMutationVariables = Exact<{
  identifier: string;
}>;


export type RequestPasswordResetMutation = { requestPasswordReset: boolean };

export type ResetPasswordMutationVariables = Exact<{
  token: string;
  password: string;
}>;


export type ResetPasswordMutation = { resetPassword: boolean };

export type ConfirmEmailChangeMutationVariables = Exact<{
  token: string;
}>;


export type ConfirmEmailChangeMutation = { confirmEmailChange: boolean };

export type ChangePasswordMutationVariables = Exact<{
  currentPassword: string;
  password: string;
}>;


export type ChangePasswordMutation = { changePassword: boolean };

export type UpdateRingSettingsMutationVariables = Exact<{
  input: RingSettingsPatch;
}>;


export type UpdateRingSettingsMutation = { updateRingSettings: { id: string, username: string, email: string, pendingEmail: string | null, contributorId: string | null, ringSettings: { ringMinutes: number, loop: boolean, repeatMinutes: number, ringtone: string, outside: boolean } } };

export type ChangeUsernameMutationVariables = Exact<{
  currentPassword: string;
  username: string;
}>;


export type ChangeUsernameMutation = { changeUsername: { id: string, username: string, email: string, pendingEmail: string | null, contributorId: string | null, ringSettings: { ringMinutes: number, loop: boolean, repeatMinutes: number, ringtone: string, outside: boolean } } };

export type RequestEmailChangeMutationVariables = Exact<{
  currentPassword: string;
  email: string;
}>;


export type RequestEmailChangeMutation = { requestEmailChange: { id: string, username: string, email: string, pendingEmail: string | null, contributorId: string | null, ringSettings: { ringMinutes: number, loop: boolean, repeatMinutes: number, ringtone: string, outside: boolean } } };

export type CancelEmailChangeMutationVariables = Exact<{ [key: string]: never; }>;


export type CancelEmailChangeMutation = { cancelEmailChange: { id: string, username: string, email: string, pendingEmail: string | null, contributorId: string | null, ringSettings: { ringMinutes: number, loop: boolean, repeatMinutes: number, ringtone: string, outside: boolean } } };

export type CalendarEventOccurrenceFieldsFragment = { key: string, eventId: string, occurrenceDate: string | null, modified: boolean, label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, startTime: string | null, endDate: string, endTime: string | null, start: string, end: string, recurrence: unknown, seriesStartDate: string, travelBefore: number, travelAfter: number, projectId: string | null, calendarId: string, busy: boolean, archived: boolean, contributorIds: Array<string>, relationIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, taskIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, savedCountdownIds: Array<string>, calledOff: boolean, reason: string | null, trackedSeconds: number, lastShownDate: string | null, firstShownDate: string | null, links: Array<{ url: string, label: string }>, seriesHours: { startTime: string | null, endTime: string | null, weekdayHours: Array<{ weekdays: Array<number>, startTime: string, endTime: string }> }, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, routineLinks: Array<{ routineId: string, date: string, shownDate: string }>, postponedFrom: { eventId: string, date: string | null, label: string } | null, postponedTo: Array<{ eventId: string, label: string, startDate: string, startTime: string | null }>, series: { label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, endDate: string, travelBefore: number, travelAfter: number, links: Array<{ url: string, label: string }> } | null };

export type CalendarEventExceptionsQueryVariables = Exact<{
  id: string | number;
}>;


export type CalendarEventExceptionsQuery = { calendarEventExceptions: Array<{ date: string, to: string | null, reason: string | null, cancelled: boolean, calledOff: boolean, postponedTo: string | null, allDay: boolean, startDate: string, startTime: string | null, endDate: string, endTime: string | null, otherHours: boolean, label: string, changed: boolean }> };

export type WorkScheduleFieldsFragment = { id: string, archived: boolean, label: string, startDate: string, endDate: string | null, typeId: string | null, ephemeris: boolean, unavailable: boolean, cases: unknown, exceptions: unknown, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> };

export type WorkSchedulesQueryVariables = Exact<{ [key: string]: never; }>;


export type WorkSchedulesQuery = { workSchedules: Array<{ id: string, archived: boolean, label: string, startDate: string, endDate: string | null, typeId: string | null, ephemeris: boolean, unavailable: boolean, cases: unknown, exceptions: unknown, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> }>, scheduleTypes: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, dayDisplay: string, dayBar: boolean, monthDisplay: string, ephemeris: boolean, unavailable: boolean, budgetContext: boolean, sharedContext: boolean, position: number, subscriberCount: number }>, defaultScheduleKind: { label: string, color: string | null, dayDisplay: string, dayBar: boolean, monthDisplay: string }, birthdayLook: { shown: boolean, color: string | null } };

export type ForeignScheduleKindsQueryVariables = Exact<{ [key: string]: never; }>;


export type ForeignScheduleKindsQuery = { foreignScheduleKinds: Array<{ workspaceId: string, workspaceLabel: string, typeId: string | null, label: string, color: string | null, sourceColor: string | null, dayDisplay: string, dayBar: boolean, monthDisplay: string, customized: boolean, scheduleCount: number, subscribed: boolean, archived: boolean, ephemeris: boolean, unavailable: boolean }> };

export type SubscribedWorkSchedulesQueryVariables = Exact<{ [key: string]: never; }>;


export type SubscribedWorkSchedulesQuery = { subscribedWorkSchedules: Array<{ id: string, archived: boolean, kindArchived: boolean, label: string, startDate: string, endDate: string | null, cases: unknown, exceptions: unknown, typeLabel: string | null, typeId: string | null, ephemeris: boolean, color: string | null, dayDisplay: string, dayBar: boolean, monthDisplay: string, unavailable: boolean, workspaceId: string, workspaceLabel: string }> };

export type OtherWorkspaceSchedulesQueryVariables = Exact<{ [key: string]: never; }>;


export type OtherWorkspaceSchedulesQuery = { otherWorkspaceSchedules: Array<{ id: string, archived: boolean, label: string, startDate: string, endDate: string | null, cases: unknown, exceptions: unknown, typeId: string | null, ephemeris: boolean, unavailable: boolean, workspaceId: string, workspaceLabel: string }> };

export type CreateScheduleTypeMutationVariables = Exact<{
  input: ScheduleTypeInput;
}>;


export type CreateScheduleTypeMutation = { createScheduleType: { id: string } };

export type UpdateScheduleTypeMutationVariables = Exact<{
  id: string | number;
  input: ScheduleTypePatch;
  confirmLoss?: boolean | null | undefined;
}>;


export type UpdateScheduleTypeMutation = { updateScheduleType: { id: string } };

export type DeleteScheduleTypeMutationVariables = Exact<{
  id: string | number;
  confirmLoss?: boolean | null | undefined;
}>;


export type DeleteScheduleTypeMutation = { deleteScheduleType: boolean };

export type SubscribeScheduleKindMutationVariables = Exact<{
  workspaceId: string | number;
  typeId?: string | number | null | undefined;
}>;


export type SubscribeScheduleKindMutation = { subscribeScheduleKind: { typeId: string | null, workspaceId: string } | null };

export type SaveDefaultScheduleKindMutationVariables = Exact<{
  input: DefaultScheduleKindPatch;
}>;


export type SaveDefaultScheduleKindMutation = { saveDefaultScheduleKind: { label: string } };

export type SaveBirthdayLookMutationVariables = Exact<{
  input: BirthdayLookPatch;
}>;


export type SaveBirthdayLookMutation = { saveBirthdayLook: { shown: boolean } };

export type SetScheduleSubscriptionLookMutationVariables = Exact<{
  workspaceId: string | number;
  typeId?: string | number | null | undefined;
  input: ScheduleSubscriptionLookInput;
}>;


export type SetScheduleSubscriptionLookMutation = { setScheduleSubscriptionLook: boolean };

export type SetScheduleSubscriptionUnavailableMutationVariables = Exact<{
  workspaceId: string | number;
  typeId?: string | number | null | undefined;
  unavailable: boolean;
  confirmLoss?: boolean | null | undefined;
}>;


export type SetScheduleSubscriptionUnavailableMutation = { setScheduleSubscriptionUnavailable: boolean };

export type UnsubscribeScheduleKindMutationVariables = Exact<{
  workspaceId: string | number;
  typeId?: string | number | null | undefined;
}>;


export type UnsubscribeScheduleKindMutation = { unsubscribeScheduleKind: boolean };

export type CreateWorkScheduleMutationVariables = Exact<{
  input: WorkScheduleInput;
  confirmLoss?: boolean | null | undefined;
  copyOf?: string | number | null | undefined;
}>;


export type CreateWorkScheduleMutation = { createWorkSchedule: { id: string, archived: boolean, label: string, startDate: string, endDate: string | null, typeId: string | null, ephemeris: boolean, unavailable: boolean, cases: unknown, exceptions: unknown, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> } };

export type UpdateWorkScheduleMutationVariables = Exact<{
  id: string | number;
  input: WorkSchedulePatch;
  confirmLoss?: boolean | null | undefined;
}>;


export type UpdateWorkScheduleMutation = { updateWorkSchedule: { id: string, archived: boolean, label: string, startDate: string, endDate: string | null, typeId: string | null, ephemeris: boolean, unavailable: boolean, cases: unknown, exceptions: unknown, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> } };

export type SetWorkScheduleEphemerisMutationVariables = Exact<{
  id: string | number;
  ephemeris: boolean;
  confirmLoss?: boolean | null | undefined;
}>;


export type SetWorkScheduleEphemerisMutation = { setWorkScheduleEphemeris: boolean };

export type SetScheduleTypeEphemerisMutationVariables = Exact<{
  id: string | number;
  ephemeris: boolean;
  confirmLoss?: boolean | null | undefined;
}>;


export type SetScheduleTypeEphemerisMutation = { setScheduleTypeEphemeris: boolean };

export type DeleteWorkScheduleMutationVariables = Exact<{
  id: string | number;
  confirmLoss?: boolean | null | undefined;
}>;


export type DeleteWorkScheduleMutation = { deleteWorkSchedule: boolean };

export type SetCalendarEventCalledOffMutationVariables = Exact<{
  id: string | number;
  scope: CalendarEventScope;
  occurrenceDate?: string | null | undefined;
  calledOff: boolean;
  confirmLoss?: boolean | null | undefined;
}>;


export type SetCalendarEventCalledOffMutation = { setCalendarEventCalledOff: boolean };

export type PostponeCalendarEventMutationVariables = Exact<{
  id: string | number;
  occurrenceDate?: string | null | undefined;
  input: CalendarEventInput;
}>;


export type PostponeCalendarEventMutation = { postponeCalendarEvent: { id: string } };

export type CalendarEventsQueryVariables = Exact<{
  from: string;
  to: string;
}>;


export type CalendarEventsQuery = { calendarEvents: Array<{ key: string, eventId: string, occurrenceDate: string | null, modified: boolean, label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, startTime: string | null, endDate: string, endTime: string | null, start: string, end: string, recurrence: unknown, seriesStartDate: string, travelBefore: number, travelAfter: number, projectId: string | null, calendarId: string, busy: boolean, archived: boolean, contributorIds: Array<string>, relationIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, taskIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, savedCountdownIds: Array<string>, calledOff: boolean, reason: string | null, trackedSeconds: number, lastShownDate: string | null, firstShownDate: string | null, links: Array<{ url: string, label: string }>, seriesHours: { startTime: string | null, endTime: string | null, weekdayHours: Array<{ weekdays: Array<number>, startTime: string, endTime: string }> }, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, routineLinks: Array<{ routineId: string, date: string, shownDate: string }>, postponedFrom: { eventId: string, date: string | null, label: string } | null, postponedTo: Array<{ eventId: string, label: string, startDate: string, startTime: string | null }>, series: { label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, endDate: string, travelBefore: number, travelAfter: number, links: Array<{ url: string, label: string }> } | null }>, calendars: Array<{ id: string, archived: boolean }> };

export type CalendarsQueryVariables = Exact<{ [key: string]: never; }>;


export type CalendarsQuery = { calendars: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number, subscriberCount: number }>, calendarSubscriptions: Array<{ id: string, calendarId: string, label: string, color: string, workspace: { id: string, label: string, kind: string } }> };

export type SubscribableCalendarsQueryVariables = Exact<{ [key: string]: never; }>;


export type SubscribableCalendarsQuery = { subscribableCalendars: Array<{ id: string, label: string, color: string, subscribed: boolean, workspace: { id: string, label: string, kind: string } }> };

export type SubscribedCalendarEventsQueryVariables = Exact<{
  from: string;
  to: string;
}>;


export type SubscribedCalendarEventsQuery = { subscribedCalendarEvents: Array<{ key: string, eventId: string, occurrenceDate: string | null, modified: boolean, label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, startTime: string | null, endDate: string, endTime: string | null, start: string, end: string, recurrence: unknown, seriesStartDate: string, travelBefore: number, travelAfter: number, projectId: string | null, calendarId: string, busy: boolean, archived: boolean, contributorIds: Array<string>, relationIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, taskIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, savedCountdownIds: Array<string>, calledOff: boolean, reason: string | null, trackedSeconds: number, lastShownDate: string | null, firstShownDate: string | null, links: Array<{ url: string, label: string }>, seriesHours: { startTime: string | null, endTime: string | null, weekdayHours: Array<{ weekdays: Array<number>, startTime: string, endTime: string }> }, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, routineLinks: Array<{ routineId: string, date: string, shownDate: string }>, postponedFrom: { eventId: string, date: string | null, label: string } | null, postponedTo: Array<{ eventId: string, label: string, startDate: string, startTime: string | null }>, series: { label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, endDate: string, travelBefore: number, travelAfter: number, links: Array<{ url: string, label: string }> } | null }> };

export type CreateCalendarMutationVariables = Exact<{
  input: LabelColorInput;
}>;


export type CreateCalendarMutation = { createCalendar: { id: string } };

export type UpdateCalendarMutationVariables = Exact<{
  id: string | number;
  input: LabelColorPatch;
}>;


export type UpdateCalendarMutation = { updateCalendar: { id: string } };

export type DeleteCalendarMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteCalendarMutation = { deleteCalendar: boolean };

export type SubscribeCalendarMutationVariables = Exact<{
  calendarId: string | number;
}>;


export type SubscribeCalendarMutation = { subscribeCalendar: { id: string } };

export type UnsubscribeCalendarMutationVariables = Exact<{
  calendarId: string | number;
}>;


export type UnsubscribeCalendarMutation = { unsubscribeCalendar: boolean };

export type CreateCalendarEventMutationVariables = Exact<{
  input: CalendarEventInput;
  written?: Array<CalendarEventExceptionWritten> | CalendarEventExceptionWritten | null | undefined;
  copyOf?: string | number | null | undefined;
}>;


export type CreateCalendarEventMutation = { createCalendarEvent: { id: string } };

export type UpdateCalendarEventMutationVariables = Exact<{
  id: string | number;
  input: CalendarEventInput;
  scope: CalendarEventScope;
  occurrenceDate?: string | null | undefined;
  confirmLoss?: boolean | null | undefined;
  movedRule?: unknown;
  exceptions?: CalendarEventExceptionsChange | null | undefined;
}>;


export type UpdateCalendarEventMutation = { updateCalendarEvent: { id: string } };

export type DeleteCalendarEventMutationVariables = Exact<{
  id: string | number;
  scope: CalendarEventScope;
  occurrenceDate?: string | null | undefined;
}>;


export type DeleteCalendarEventMutation = { deleteCalendarEvent: boolean };

export type PatchCalendarEventMutationVariables = Exact<{
  id: string | number;
  input: CalendarEventPatch;
  confirmLoss?: boolean | null | undefined;
}>;


export type PatchCalendarEventMutation = { patchCalendarEvent: Array<{ key: string, eventId: string, occurrenceDate: string | null, modified: boolean, label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, startTime: string | null, endDate: string, endTime: string | null, start: string, end: string, recurrence: unknown, seriesStartDate: string, travelBefore: number, travelAfter: number, projectId: string | null, calendarId: string, busy: boolean, archived: boolean, contributorIds: Array<string>, relationIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, taskIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, savedCountdownIds: Array<string>, calledOff: boolean, reason: string | null, trackedSeconds: number, lastShownDate: string | null, firstShownDate: string | null, links: Array<{ url: string, label: string }>, seriesHours: { startTime: string | null, endTime: string | null, weekdayHours: Array<{ weekdays: Array<number>, startTime: string, endTime: string }> }, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, routineLinks: Array<{ routineId: string, date: string, shownDate: string }>, postponedFrom: { eventId: string, date: string | null, label: string } | null, postponedTo: Array<{ eventId: string, label: string, startDate: string, startTime: string | null }>, series: { label: string, description: string | null, location: string | null, locationLat: number | null, locationLon: number | null, allDay: boolean, startDate: string, endDate: string, travelBefore: number, travelAfter: number, links: Array<{ url: string, label: string }> } | null }> };

export type BirthdaysQueryVariables = Exact<{ [key: string]: never; }>;


export type BirthdaysQuery = { birthdays: Array<{ id: string, contributorId: string | null, relationId: string | null, name: string, birthDate: string, archived: boolean, aliases: Array<string>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> }> };

export type BirthdayPersonNamesQueryVariables = Exact<{ [key: string]: never; }>;


export type BirthdayPersonNamesQuery = { birthdayPersonNames: Array<{ id: string, name: string, archived: boolean }> };

export type CategoryFieldsFragment = { id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean };

export type CategoriesQueryVariables = Exact<{ [key: string]: never; }>;


export type CategoriesQuery = { categories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }> };

export type CreateCategoryMutationVariables = Exact<{
  input: CategoryInput;
  usage?: CategoryUsage | null | undefined;
}>;


export type CreateCategoryMutation = { createCategory: { id: string, label: string } };

export type UpdateCategoryMutationVariables = Exact<{
  id: string | number;
  input: CategoryPatch;
}>;


export type UpdateCategoryMutation = { updateCategory: { id: string } };

export type RestoreCategoryUsageMutationVariables = Exact<{
  usage: CategoryUsage;
  ids: Array<string | number> | string | number;
}>;


export type RestoreCategoryUsageMutation = { restoreCategoryUsage: boolean };

export type MoveCategoryMutationVariables = Exact<{
  id: string | number;
  parentId?: string | number | null | undefined;
  index?: number | null | undefined;
}>;


export type MoveCategoryMutation = { moveCategory: boolean };

export type CategoryUsesQueryVariables = Exact<{
  id: string | number;
}>;


export type CategoryUsesQuery = { categoryUses: { events: number, tasks: number, routines: number, projects: number, lists: number, treasuryEntries: number, treasuryLines: number, treasuryBudgets: number, budgetsDeleted: number, invoiceSettings: number, products: number, shoppingItems: number, subCategories: number } };

export type DeleteCategoryMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteCategoryMutation = { deleteCategory: boolean };

export type MergeCategoriesMutationVariables = Exact<{
  fromId: string | number;
  intoId: string | number;
}>;


export type MergeCategoriesMutation = { mergeCategories: { id: string } };

export type CommentsQueryVariables = Exact<{
  target: CommentTarget;
  id: string;
  occurrenceDate?: string | null | undefined;
}>;


export type CommentsQuery = { comments: Array<{ id: string, body: string, createdAt: string, githubAuthor: string | null }> };

export type CommentCountsQueryVariables = Exact<{
  target: CommentTarget;
  ids: Array<string> | string;
}>;


export type CommentCountsQuery = { commentCounts: Array<{ id: string, count: number }> };

export type AddCommentMutationVariables = Exact<{
  target: CommentTarget;
  id: string;
  body: string;
  occurrenceDate?: string | null | undefined;
  mail?: MailLocationInput | null | undefined;
  mailCopyId?: string | number | null | undefined;
}>;


export type AddCommentMutation = { addComment: { id: string } };

export type UpdateCommentMutationVariables = Exact<{
  id: string | number;
  body: string;
}>;


export type UpdateCommentMutation = { updateComment: { id: string } };

export type DeleteCommentMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteCommentMutation = { deleteComment: boolean };

export type DeadTimeFieldsFragment = { label: string, minutes: number, ringtone: string | null };

export type CountdownFieldsFragment = { id: string, label: string | null, durationSeconds: number, endsAt: string | null, remainingSeconds: number | null, ringtone: string | null, workspaceId: string | null, taskId: string | null, routineId: string | null, eventId: string | null, listId: string | null, occurrenceDate: string | null, subject: string | null, path: string | null, linkLabel: string | null, createdAt: string };

export type CountdownsQueryVariables = Exact<{ [key: string]: never; }>;


export type CountdownsQuery = { countdowns: Array<{ id: string, label: string | null, durationSeconds: number, endsAt: string | null, remainingSeconds: number | null, ringtone: string | null, workspaceId: string | null, taskId: string | null, routineId: string | null, eventId: string | null, listId: string | null, occurrenceDate: string | null, subject: string | null, path: string | null, linkLabel: string | null, createdAt: string }> };

export type StartCountdownMutationVariables = Exact<{
  input: CountdownInput;
}>;


export type StartCountdownMutation = { startCountdown: { id: string, label: string | null, durationSeconds: number, endsAt: string | null, remainingSeconds: number | null, ringtone: string | null, workspaceId: string | null, taskId: string | null, routineId: string | null, eventId: string | null, listId: string | null, occurrenceDate: string | null, subject: string | null, path: string | null, linkLabel: string | null, createdAt: string } };

export type SetCountdownPausedMutationVariables = Exact<{
  id: string | number;
  paused: boolean;
}>;


export type SetCountdownPausedMutation = { setCountdownPaused: { id: string } };

export type ExtendCountdownMutationVariables = Exact<{
  id: string | number;
  minutes: number;
}>;


export type ExtendCountdownMutation = { extendCountdown: { id: string } };

export type RingCountdownMutationVariables = Exact<{
  id: string | number;
}>;


export type RingCountdownMutation = { ringCountdown: boolean };

export type CancelCountdownMutationVariables = Exact<{
  id: string | number;
}>;


export type CancelCountdownMutation = { cancelCountdown: boolean };

export type SavedCountdownFieldsFragment = { id: string, label: string, color: string, iconUrl: string | null, position: number, archived: boolean, minutes: number, ringtone: string | null };

export type SavedCountdownsQueryVariables = Exact<{ [key: string]: never; }>;


export type SavedCountdownsQuery = { savedCountdowns: Array<{ id: string, label: string, color: string, iconUrl: string | null, position: number, archived: boolean, minutes: number, ringtone: string | null }> };

export type CreateSavedCountdownMutationVariables = Exact<{
  input: SavedCountdownInput;
}>;


export type CreateSavedCountdownMutation = { createSavedCountdown: { id: string } };

export type UpdateSavedCountdownMutationVariables = Exact<{
  id: string | number;
  input: SavedCountdownPatch;
}>;


export type UpdateSavedCountdownMutation = { updateSavedCountdown: { id: string } };

export type DeleteSavedCountdownMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteSavedCountdownMutation = { deleteSavedCountdown: boolean };

export type SetSavedCountdownLinksMutationVariables = Exact<{
  target: SavedCountdownTarget;
  id: string | number;
  savedCountdownIds: Array<string | number> | string | number;
}>;


export type SetSavedCountdownLinksMutation = { setSavedCountdownLinks: boolean };

export type SprintTaskStatusesQueryVariables = Exact<{
  today: string;
}>;


export type SprintTaskStatusesQuery = { sprintTaskStatuses: Array<{ sprintId: string, taskId: string, statusId: string | null, closed: boolean }> };

export type DashboardChartFieldsFragment = { id: string, dashboardId: string, label: string, config: unknown, wide: boolean, position: number };

export type DashboardsQueryVariables = Exact<{
  section: DashboardSection;
  projectId?: string | number | null | undefined;
}>;


export type DashboardsQuery = { dashboards: Array<{ id: string, projectId: string | null, section: DashboardSection, archived: boolean, label: string, position: number, charts: Array<{ id: string, dashboardId: string, label: string, config: unknown, wide: boolean, position: number }> }> };

export type CreateDashboardMutationVariables = Exact<{
  label: string;
  projectId?: string | number | null | undefined;
  section: DashboardSection;
}>;


export type CreateDashboardMutation = { createDashboard: { id: string } };

export type RenameDashboardMutationVariables = Exact<{
  id: string | number;
  label: string;
}>;


export type RenameDashboardMutation = { renameDashboard: { id: string } };

export type DeleteDashboardMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteDashboardMutation = { deleteDashboard: boolean };

export type MoveDashboardMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveDashboardMutation = { moveDashboard: boolean };

export type CreateDashboardChartMutationVariables = Exact<{
  dashboardId: string | number;
  input: DashboardChartInput;
}>;


export type CreateDashboardChartMutation = { createDashboardChart: { id: string } };

export type UpdateDashboardChartMutationVariables = Exact<{
  id: string | number;
  input: DashboardChartPatch;
}>;


export type UpdateDashboardChartMutation = { updateDashboardChart: { id: string, dashboardId: string, label: string, config: unknown, wide: boolean, position: number } };

export type DuplicateDashboardChartMutationVariables = Exact<{
  id: string | number;
}>;


export type DuplicateDashboardChartMutation = { duplicateDashboardChart: { id: string, dashboardId: string, label: string, config: unknown, wide: boolean, position: number } };

export type TransferDashboardChartMutationVariables = Exact<{
  id: string | number;
  dashboardId?: string | number | null | undefined;
  projectId?: string | number | null | undefined;
}>;


export type TransferDashboardChartMutation = { transferDashboardChart: { id: string } };

export type DeleteDashboardChartMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteDashboardChartMutation = { deleteDashboardChart: boolean };

export type MoveDashboardChartMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveDashboardChartMutation = { moveDashboardChart: boolean };

export type LinkedDocumentFieldsFragment = { id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string };

export type DocumentOptionsQueryVariables = Exact<{ [key: string]: never; }>;


export type DocumentOptionsQuery = { documentOptions: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> };

export type PlacesQueryVariables = Exact<{ [key: string]: never; }>;


export type PlacesQuery = { places: Array<{ id: string, archived: boolean, label: string, address: string, parentId: string | null, lat: number, lon: number, path: string, color: string | null, iconUrl: string | null, position: number }> };

export type SearchAddressesQueryVariables = Exact<{
  text: string;
  near?: GeoPointInput | null | undefined;
}>;


export type SearchAddressesQuery = { searchAddresses: Array<{ address: string, label: string | null, lat: number, lon: number }> };

export type ReverseAddressQueryVariables = Exact<{
  point: GeoPointInput;
}>;


export type ReverseAddressQuery = { reverseAddress: { address: string, label: string | null, lat: number, lon: number } | null };

export type TravelTimeQueryVariables = Exact<{
  from: GeoPointInput;
  to: GeoPointInput;
  mode: TravelMode;
}>;


export type TravelTimeQuery = { travelTime: { seconds: number, meters: number } };

export type SavePlaceMutationVariables = Exact<{
  id?: string | number | null | undefined;
  input: PlaceInput;
}>;


export type SavePlaceMutation = { savePlace: { id: string } };

export type UpdatePlaceMutationVariables = Exact<{
  id: string | number;
  input: PlacePatch;
}>;


export type UpdatePlaceMutation = { updatePlace: { id: string } };

export type MovePlaceMutationVariables = Exact<{
  id: string | number;
  parentId?: string | number | null | undefined;
  index: number;
}>;


export type MovePlaceMutation = { movePlace: boolean };

export type DeletePlaceMutationVariables = Exact<{
  id: string | number;
}>;


export type DeletePlaceMutation = { deletePlace: boolean };

export type GithubLoginQueryVariables = Exact<{ [key: string]: never; }>;


export type GithubLoginQuery = { githubLogin: string | null };

export type GithubContributorsQueryVariables = Exact<{ [key: string]: never; }>;


export type GithubContributorsQuery = { githubContributors: Array<{ id: string, name: string, githubLogin: string | null }> };

export type GithubPendingCommentDeletionsQueryVariables = Exact<{ [key: string]: never; }>;


export type GithubPendingCommentDeletionsQuery = { githubPendingCommentDeletions: { count: number, oldestAt: string, lastError: string | null, attempts: number } | null };

export type GithubBoardQueryVariables = Exact<{
  url: string;
}>;


export type GithubBoardQuery = { githubBoard: { id: string, title: string, url: string, fields: Array<{ id: string, name: string, dataType: string, iterationCount: number, issueField: boolean, options: Array<{ id: string, name: string }> }>, issueTypes: Array<{ id: string, name: string }> } };

export type GithubLinkFieldsFragment = { id: string, projectId: string, url: string, label: string, statusFieldId: string | null, priorityFieldId: string | null, iterationFieldId: string | null, startFieldId: string | null, endFieldId: string | null, effortFieldId: string | null, deadlineFieldId: string | null, timeSpentFieldId: string | null, typeSource: string | null, typeFieldId: string | null, statusOptions: unknown, priorityOptions: unknown, typeOptions: unknown, syncAssignees: boolean, syncLabels: boolean, repositoryName: string | null, pushExisting: boolean, writeIterations: boolean, iterationWriteRefusal: string | null, enabled: boolean, lastSyncAt: string | null, lastSyncError: string | null, lastSyncSummary: unknown, iterationWriteError: string | null, linkedTaskCount: number };

export type GithubProjectLinkQueryVariables = Exact<{
  projectId: string | number;
}>;


export type GithubProjectLinkQuery = { githubProjectLink: { id: string, projectId: string, url: string, label: string, statusFieldId: string | null, priorityFieldId: string | null, iterationFieldId: string | null, startFieldId: string | null, endFieldId: string | null, effortFieldId: string | null, deadlineFieldId: string | null, timeSpentFieldId: string | null, typeSource: string | null, typeFieldId: string | null, statusOptions: unknown, priorityOptions: unknown, typeOptions: unknown, syncAssignees: boolean, syncLabels: boolean, repositoryName: string | null, pushExisting: boolean, writeIterations: boolean, iterationWriteRefusal: string | null, enabled: boolean, lastSyncAt: string | null, lastSyncError: string | null, lastSyncSummary: unknown, iterationWriteError: string | null, linkedTaskCount: number } | null };

export type SetGithubTokenMutationVariables = Exact<{
  token: string;
}>;


export type SetGithubTokenMutation = { setGithubToken: string };

export type RemoveGithubTokenMutationVariables = Exact<{ [key: string]: never; }>;


export type RemoveGithubTokenMutation = { removeGithubToken: boolean };

export type SaveGithubLinkMutationVariables = Exact<{
  projectId: string | number;
  input: GithubLinkInput;
}>;


export type SaveGithubLinkMutation = { saveGithubLink: { id: string } };

export type UpdateGithubLinkMutationVariables = Exact<{
  projectId: string | number;
  input: GithubLinkPatch;
}>;


export type UpdateGithubLinkMutation = { updateGithubLink: { id: string, projectId: string, url: string, label: string, statusFieldId: string | null, priorityFieldId: string | null, iterationFieldId: string | null, startFieldId: string | null, endFieldId: string | null, effortFieldId: string | null, deadlineFieldId: string | null, timeSpentFieldId: string | null, typeSource: string | null, typeFieldId: string | null, statusOptions: unknown, priorityOptions: unknown, typeOptions: unknown, syncAssignees: boolean, syncLabels: boolean, repositoryName: string | null, pushExisting: boolean, writeIterations: boolean, iterationWriteRefusal: string | null, enabled: boolean, lastSyncAt: string | null, lastSyncError: string | null, lastSyncSummary: unknown, iterationWriteError: string | null, linkedTaskCount: number } };

export type ResumeGithubIterationsMutationVariables = Exact<{
  projectId: string | number;
}>;


export type ResumeGithubIterationsMutation = { resumeGithubIterations: boolean };

export type UnlinkGithubProjectMutationVariables = Exact<{
  projectId: string | number;
}>;


export type UnlinkGithubProjectMutation = { unlinkGithubProject: boolean };

export type SyncGithubProjectMutationVariables = Exact<{
  projectId: string | number;
}>;


export type SyncGithubProjectMutation = { syncGithubProject: { pulledNew: number, pushedNew: number, pulled: number, pushed: number, unlinked: number, failed: number, sprints: number, sprintsPushed: number, sprintsSkipped: number, sprintsBlocked: number, sprintsUnpaired: number, renumbered: number, comments: number } };

export type SendTasksToGithubMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
}>;


export type SendTasksToGithubMutation = { sendTasksToGithub: { sent: number, errors: Array<string> } };

export type SetContributorGithubLoginMutationVariables = Exact<{
  id: string | number;
  login?: string | null | undefined;
}>;


export type SetContributorGithubLoginMutation = { setContributorGithubLogin: boolean };

export type LibraryQueryVariables = Exact<{ [key: string]: never; }>;


export type LibraryQuery = { documentFolders: Array<{ id: string, name: string, parentId: string | null }>, libraryDocuments: Array<{ id: string, folderId: string | null, kind: string, title: string, note: string | null, url: string, fileName: string | null, mimeType: string | null, size: number | null, updatedAt: string }> };

export type CreateDocumentFolderMutationVariables = Exact<{
  name: string;
  parentId?: string | number | null | undefined;
}>;


export type CreateDocumentFolderMutation = { createDocumentFolder: string };

export type RenameDocumentFolderMutationVariables = Exact<{
  id: string | number;
  name: string;
}>;


export type RenameDocumentFolderMutation = { renameDocumentFolder: boolean };

export type MoveDocumentFolderMutationVariables = Exact<{
  id: string | number;
  parentId?: string | number | null | undefined;
}>;


export type MoveDocumentFolderMutation = { moveDocumentFolder: boolean };

export type DeleteDocumentFolderMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteDocumentFolderMutation = { deleteDocumentFolder: boolean };

export type AddLibraryFilesMutationVariables = Exact<{
  folderId?: string | number | null | undefined;
  files: Array<File> | File;
}>;


export type AddLibraryFilesMutation = { addLibraryFiles: Array<string> };

export type AddLibraryLinkMutationVariables = Exact<{
  folderId?: string | number | null | undefined;
  title: string;
  url: string;
  note?: string | null | undefined;
}>;


export type AddLibraryLinkMutation = { addLibraryLink: string };

export type UpdateLibraryDocumentMutationVariables = Exact<{
  id: string | number;
  title: string;
  url?: string | null | undefined;
  note?: string | null | undefined;
  file?: File | null | undefined;
}>;


export type UpdateLibraryDocumentMutation = { updateLibraryDocument: boolean };

export type MoveLibraryDocumentsMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  folderId?: string | number | null | undefined;
}>;


export type MoveLibraryDocumentsMutation = { moveLibraryDocuments: boolean };

export type ReorderDocumentFolderMutationVariables = Exact<{
  id: string | number;
  parentId?: string | number | null | undefined;
  index: number;
}>;


export type ReorderDocumentFolderMutation = { reorderDocumentFolder: boolean };

export type ReorderLibraryDocumentMutationVariables = Exact<{
  id: string | number;
  folderId?: string | number | null | undefined;
  index: number;
}>;


export type ReorderLibraryDocumentMutation = { reorderLibraryDocument: boolean };

export type DeleteLibraryDocumentsMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
}>;


export type DeleteLibraryDocumentsMutation = { deleteLibraryDocuments: boolean };

export type ListsQueryVariables = Exact<{
  projectId?: string | number | null | undefined;
}>;


export type ListsQuery = { lists: Array<{ id: string, archived: boolean, draft: boolean, label: string, color: string | null, iconUrl: string | null, note: string | null, portions: number | null, projectId: string | null, categoryIds: Array<string>, position: number, createdAt: string, updatedAt: string, usedBy: number, containedBy: number, items: Array<{ id: string, productId: string | null, childListId: string | null, multiplier: number | null, label: string, categoryId: string | null, quantity: number | null, unitId: string | null, unit: string | null, note: string | null, consumable: boolean, storeId: string | null, url: string | null, perishable: boolean, storageId: string | null, memberIds: Array<string>, relationIds: Array<string>, optional: boolean, position: number }> }> };

export type ListQueryVariables = Exact<{
  id: string | number;
}>;


export type ListQuery = { list: { id: string, archived: boolean, draft: boolean, label: string, color: string | null, iconUrl: string | null, note: string | null, portions: number | null, projectId: string | null, categoryIds: Array<string>, savedCountdownIds: Array<string>, usedBy: number, containedBy: number, updatedAt: string, items: Array<{ id: string, productId: string | null, childListId: string | null, multiplier: number | null, label: string, categoryId: string | null, quantity: number | null, unitId: string | null, unit: string | null, note: string | null, consumable: boolean, storeId: string | null, url: string | null, perishable: boolean, storageId: string | null, memberIds: Array<string>, relationIds: Array<string>, optional: boolean, position: number }> } | null };

export type ListLinksQueryVariables = Exact<{
  routineId?: string | number | null | undefined;
  eventId?: string | number | null | undefined;
  taskId?: string | number | null | undefined;
}>;


export type ListLinksQuery = { listLinks: Array<{ id: string, listId: string, multiplier: number }> };

export type ChecklistQueryVariables = Exact<{
  routineId?: string | number | null | undefined;
  eventId?: string | number | null | undefined;
  taskId?: string | number | null | undefined;
  occurrenceDate?: string | null | undefined;
}>;


export type ChecklistQuery = { checklist: { id: string, routineId: string | null, eventId: string | null, taskId: string | null, occurrenceDate: string | null, items: Array<{ id: string, productId: string | null, label: string, categoryId: string | null, quantity: number | null, unitId: string | null, unit: string | null, note: string | null, consumable: boolean, checkedAt: string | null, position: number, sources: Array<{ id: string, listId: string | null, label: string, quantity: number | null }> }> } | null };

export type CreateListMutationVariables = Exact<{
  input: ListInput;
  draft?: boolean | null | undefined;
}>;


export type CreateListMutation = { createList: { id: string } };

export type UpdateListMutationVariables = Exact<{
  id: string | number;
  input: ListPatch;
}>;


export type UpdateListMutation = { updateList: { id: string, archived: boolean, draft: boolean, label: string, color: string | null, iconUrl: string | null, note: string | null, portions: number | null, projectId: string | null, categoryIds: Array<string>, updatedAt: string } };

export type AddListItemMutationVariables = Exact<{
  listId: string | number;
  input: ListItemInput;
}>;


export type AddListItemMutation = { addListItem: { id: string } };

export type AddListProductsMutationVariables = Exact<{
  listId: string | number;
  productIds: Array<string | number> | string | number;
}>;


export type AddListProductsMutation = { addListProducts: Array<{ id: string }> };

export type AddListChildMutationVariables = Exact<{
  listId: string | number;
  childListId: string | number;
  multiplier: number;
}>;


export type AddListChildMutation = { addListChild: { id: string } };

export type SetListChildMultiplierMutationVariables = Exact<{
  id: string | number;
  multiplier: number;
}>;


export type SetListChildMultiplierMutation = { setListChildMultiplier: boolean };

export type UpdateListItemMutationVariables = Exact<{
  id: string | number;
  input: ListItemPatch;
}>;


export type UpdateListItemMutation = { updateListItem: { id: string } };

export type DeleteListItemsMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
}>;


export type DeleteListItemsMutation = { deleteListItems: boolean };

export type UseListMutationVariables = Exact<{
  id: string | number;
  multiplier: number;
}>;


export type UseListMutation = { useList: { taken: number, short: Array<string> } };

export type DuplicateListMutationVariables = Exact<{
  id: string | number;
}>;


export type DuplicateListMutation = { duplicateList: { id: string } };

export type DeleteListMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteListMutation = { deleteList: boolean };

export type AddListToShoppingListMutationVariables = Exact<{
  shoppingListId?: string | number | null | undefined;
  orderId?: string | number | null | undefined;
  listId: string | number;
  multiplier: number;
}>;


export type AddListToShoppingListMutation = { addListToShoppingList: { added: number, covered: number } };

export type RemoveListFromShoppingListMutationVariables = Exact<{
  shoppingListId?: string | number | null | undefined;
  orderId?: string | number | null | undefined;
  listId: string | number;
}>;


export type RemoveListFromShoppingListMutation = { removeListFromShoppingList: boolean };

export type SetListLinksMutationVariables = Exact<{
  routineId?: string | number | null | undefined;
  eventId?: string | number | null | undefined;
  taskId?: string | number | null | undefined;
  links: Array<ListLinkInput> | ListLinkInput;
}>;


export type SetListLinksMutation = { setListLinks: boolean };

export type ResetChecklistMutationVariables = Exact<{
  id: string | number;
}>;


export type ResetChecklistMutation = { resetChecklist: { id: string } };

export type AddListToChecklistMutationVariables = Exact<{
  id: string | number;
  listId: string | number;
  multiplier: number;
}>;


export type AddListToChecklistMutation = { addListToChecklist: boolean };

export type AddChecklistItemMutationVariables = Exact<{
  checklistId: string | number;
  input: ListItemInput;
}>;


export type AddChecklistItemMutation = { addChecklistItem: { id: string } };

export type UpdateChecklistItemMutationVariables = Exact<{
  id: string | number;
  input: ListItemPatch;
}>;


export type UpdateChecklistItemMutation = { updateChecklistItem: { id: string } };

export type SetChecklistItemsCheckedMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  checked: boolean;
}>;


export type SetChecklistItemsCheckedMutation = { setChecklistItemsChecked: boolean };

export type DeleteChecklistItemMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteChecklistItemMutation = { deleteChecklistItem: boolean };

export type MailAccountFieldsFragment = { id: string, archived: boolean, label: string, email: string, displayName: string | null, imapHost: string, imapPort: number, imapSecure: boolean, imapUser: string, smtpHost: string, smtpPort: number, smtpSecure: boolean, smtpUser: string, saveSent: boolean, signature: string | null };

export type MailViewFieldsFragment = { accountId: string, folder: string, uid: number, labelIds: Array<string>, done: boolean, messageId: string | null, inReplyTo: string | null, references: Array<string>, subject: string, date: string, html: string | null, text: string | null, linkedProjectIds: Array<string>, from: Array<{ name: string | null, address: string }>, to: Array<{ name: string | null, address: string }>, cc: Array<{ name: string | null, address: string }>, replyTo: Array<{ name: string | null, address: string }>, attachments: Array<{ index: number, filename: string, contentType: string, size: number, inline: boolean }> };

export type LinkedMailFieldsFragment = { id: string, projectId: string, accountId: string | null, messageId: string, inReplyTo: string | null, references: Array<string>, subject: string, date: string, html: string | null, text: string | null, sent: boolean, from: Array<{ name: string | null, address: string }>, to: Array<{ name: string | null, address: string }>, cc: Array<{ name: string | null, address: string }>, attachments: Array<{ id: string, filename: string, size: number, inline: boolean, url: string }> };

export type MailAccountsQueryVariables = Exact<{ [key: string]: never; }>;


export type MailAccountsQuery = { mailAccounts: Array<{ id: string, archived: boolean, label: string, email: string, displayName: string | null, imapHost: string, imapPort: number, imapSecure: boolean, imapUser: string, smtpHost: string, smtpPort: number, smtpSecure: boolean, smtpUser: string, saveSent: boolean, signature: string | null }> };

export type MailFoldersQueryVariables = Exact<{
  accountId: string | number;
}>;


export type MailFoldersQuery = { mailFolders: Array<{ path: string, name: string, specialUse: string | null, unseen: number, depth: number, parent: string | null, todo: number | null }> };

export type MailMessagesQueryVariables = Exact<{
  accountId: string | number;
  folder: string;
  page: number;
  search?: string | null | undefined;
  unread?: boolean | null | undefined;
  state?: string | null | undefined;
  sort?: string | null | undefined;
  ascending?: boolean | null | undefined;
}>;


export type MailMessagesQuery = { mailMessages: { total: number, pageSize: number, messages: Array<{ uid: number, subject: string, date: string, seen: boolean, flagged: boolean, hasAttachments: boolean, labelIds: Array<string>, done: boolean, from: Array<{ name: string | null, address: string }>, to: Array<{ name: string | null, address: string }> }> } };

export type MailMessageQueryVariables = Exact<{
  accountId: string | number;
  folder: string;
  uid: number;
}>;


export type MailMessageQuery = { mailMessage: { accountId: string, folder: string, uid: number, labelIds: Array<string>, done: boolean, messageId: string | null, inReplyTo: string | null, references: Array<string>, subject: string, date: string, html: string | null, text: string | null, linkedProjectIds: Array<string>, from: Array<{ name: string | null, address: string }>, to: Array<{ name: string | null, address: string }>, cc: Array<{ name: string | null, address: string }>, replyTo: Array<{ name: string | null, address: string }>, attachments: Array<{ index: number, filename: string, contentType: string, size: number, inline: boolean }> } };

export type UnreadMailCountQueryVariables = Exact<{ [key: string]: never; }>;


export type UnreadMailCountQuery = { unreadMailCount: number };

export type TodoMailCountQueryVariables = Exact<{ [key: string]: never; }>;


export type TodoMailCountQuery = { todoMailCount: number };

export type ProjectMailsQueryVariables = Exact<{
  projectId: string | number;
}>;


export type ProjectMailsQuery = { projectMails: Array<{ id: string, projectId: string, accountId: string | null, messageId: string, inReplyTo: string | null, references: Array<string>, subject: string, date: string, html: string | null, text: string | null, sent: boolean, from: Array<{ name: string | null, address: string }>, to: Array<{ name: string | null, address: string }>, cc: Array<{ name: string | null, address: string }>, attachments: Array<{ id: string, filename: string, size: number, inline: boolean, url: string }> }> };

export type KeptProjectMailsQueryVariables = Exact<{
  projectId: string | number;
}>;


export type KeptProjectMailsQuery = { keptProjectMails: Array<string> };

export type TestMailAccountMutationVariables = Exact<{
  input: MailAccountInput;
  id?: string | number | null | undefined;
}>;


export type TestMailAccountMutation = { testMailAccount: boolean };

export type CreateMailAccountMutationVariables = Exact<{
  input: MailAccountInput;
}>;


export type CreateMailAccountMutation = { createMailAccount: { id: string } };

export type UpdateMailAccountMutationVariables = Exact<{
  id: string | number;
  input: MailAccountPatch;
}>;


export type UpdateMailAccountMutation = { updateMailAccount: { id: string, archived: boolean, label: string, email: string, displayName: string | null, imapHost: string, imapPort: number, imapSecure: boolean, imapUser: string, smtpHost: string, smtpPort: number, smtpSecure: boolean, smtpUser: string, saveSent: boolean, signature: string | null } };

export type SetMailSignatureMutationVariables = Exact<{
  id: string | number;
  signature: string;
}>;


export type SetMailSignatureMutation = { setMailSignature: { id: string, archived: boolean, label: string, email: string, displayName: string | null, imapHost: string, imapPort: number, imapSecure: boolean, imapUser: string, smtpHost: string, smtpPort: number, smtpSecure: boolean, smtpUser: string, saveSent: boolean, signature: string | null } };

export type DeleteMailAccountMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteMailAccountMutation = { deleteMailAccount: boolean };

export type MoveMailAccountMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveMailAccountMutation = { moveMailAccount: boolean };

export type SetMailSeenMutationVariables = Exact<{
  accountId: string | number;
  folder: string;
  uids: Array<number> | number;
  seen: boolean;
}>;


export type SetMailSeenMutation = { setMailSeen: boolean };

export type DeleteMailsMutationVariables = Exact<{
  accountId: string | number;
  folder: string;
  uids: Array<number> | number;
}>;


export type DeleteMailsMutation = { deleteMails: { count: number, uids: Array<number>, uidValidity: string | null, messageIds: Array<string> } };

export type RestoreMailsMutationVariables = Exact<{
  accountId: string | number;
  folder: string;
  uids: Array<number> | number;
  uidValidity?: string | null | undefined;
  messageIds: Array<string> | string;
}>;


export type RestoreMailsMutation = { restoreMails: number };

export type MailDeletionQueryVariables = Exact<{
  accountId: string | number;
  folder: string;
  uids: Array<number> | number;
}>;


export type MailDeletionQuery = { mailDeletion: { forGood: boolean, lostComments: number } };

export type MailFolderLostCommentsQueryVariables = Exact<{
  accountId: string | number;
  path: string;
}>;


export type MailFolderLostCommentsQuery = { mailFolderLostComments: number };

export type LinkMailMutationVariables = Exact<{
  accountId: string | number;
  folder: string;
  uid: number;
  projectId: string | number;
}>;


export type LinkMailMutation = { linkMail: { id: string } };

export type UnlinkMailMutationVariables = Exact<{
  id: string | number;
}>;


export type UnlinkMailMutation = { unlinkMail: boolean };

export type MailDraftQueryVariables = Exact<{
  accountId: string | number;
  folder: string;
  uid: number;
}>;


export type MailDraftQuery = { mailDraft: { accountId: string, folder: string, uid: number, subject: string, html: string | null, text: string | null, inReplyTo: string | null, references: Array<string>, projectId: string | null, to: Array<{ address: string }>, cc: Array<{ address: string }>, bcc: Array<{ address: string }>, attachments: Array<{ index: number, filename: string, size: number, inline: boolean }> } };

export type SaveMailDraftMutationVariables = Exact<{
  input: SaveMailDraftInput;
}>;


export type SaveMailDraftMutation = { saveMailDraft: { accountId: string, folder: string, uid: number, attachments: Array<{ index: number, filename: string, size: number, inline: boolean }> } };

export type DeleteMailDraftMutationVariables = Exact<{
  location: MailLocationInput;
}>;


export type DeleteMailDraftMutation = { deleteMailDraft: boolean };

export type SendMailMutationVariables = Exact<{
  input: SendMailInput;
}>;


export type SendMailMutation = { sendMail: Array<string> };

export type MailLabelsQueryVariables = Exact<{ [key: string]: never; }>;


export type MailLabelsQuery = { mailLabels: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number }> };

export type MailLabelFieldsFragment = { id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number };

export type ScheduledMailsQueryVariables = Exact<{ [key: string]: never; }>;


export type ScheduledMailsQuery = { scheduledMails: Array<{ id: string, accountId: string, sendAt: string, subject: string, to: Array<string>, status: string, error: string | null }> };

export type MarkMailsMutationVariables = Exact<{
  accountId: string | number;
  folder: string;
  uids: Array<number> | number;
  labelId?: string | number | null | undefined;
  on?: boolean | null | undefined;
  done?: boolean | null | undefined;
}>;


export type MarkMailsMutation = { markMails: boolean };

export type ReportMailSpamMutationVariables = Exact<{
  accountId: string | number;
  folder: string;
  uids: Array<number> | number;
  spam: boolean;
}>;


export type ReportMailSpamMutation = { reportMailSpam: string };

export type MoveMailsMutationVariables = Exact<{
  accountId: string | number;
  folder: string;
  uids: Array<number> | number;
  target: string;
}>;


export type MoveMailsMutation = { moveMails: boolean };

export type CreateMailFolderMutationVariables = Exact<{
  accountId: string | number;
  parent?: string | null | undefined;
  name: string;
}>;


export type CreateMailFolderMutation = { createMailFolder: string };

export type RenameMailFolderMutationVariables = Exact<{
  accountId: string | number;
  path: string;
  name: string;
}>;


export type RenameMailFolderMutation = { renameMailFolder: string };

export type DeleteMailFolderMutationVariables = Exact<{
  accountId: string | number;
  path: string;
}>;


export type DeleteMailFolderMutation = { deleteMailFolder: boolean };

export type CreateMailLabelMutationVariables = Exact<{
  input: LabelColorInput;
}>;


export type CreateMailLabelMutation = { createMailLabel: { id: string } };

export type UpdateMailLabelMutationVariables = Exact<{
  id: string | number;
  input: LabelColorPatch;
}>;


export type UpdateMailLabelMutation = { updateMailLabel: { id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number } };

export type DeleteMailLabelMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteMailLabelMutation = { deleteMailLabel: boolean };

export type ScheduleMailMutationVariables = Exact<{
  input: SendMailInput;
  sendAt: string;
}>;


export type ScheduleMailMutation = { scheduleMail: { id: string } };

export type SendScheduledMailMutationVariables = Exact<{
  id: string | number;
}>;


export type SendScheduledMailMutation = { sendScheduledMail: boolean };

export type CancelScheduledMailMutationVariables = Exact<{
  id: string | number;
}>;


export type CancelScheduledMailMutation = { cancelScheduledMail: boolean };

export type MailSearchFieldsFragment = { id: string, label: string, criteria: unknown, position: number };

export type MailSearchesQueryVariables = Exact<{ [key: string]: never; }>;


export type MailSearchesQuery = { mailSearches: Array<{ id: string, label: string, criteria: unknown, position: number }> };

export type MailSearchResultsQueryVariables = Exact<{
  id: string | number;
  page: number;
}>;


export type MailSearchResultsQuery = { mailSearchResults: { total: number, pageSize: number, messages: Array<{ accountId: string, folder: string, folderName: string, uid: number, subject: string, date: string, seen: boolean, flagged: boolean, hasAttachments: boolean, labelIds: Array<string>, done: boolean, from: Array<{ name: string | null, address: string }>, to: Array<{ name: string | null, address: string }> }> } };

export type MailAdvancedSearchQueryVariables = Exact<{
  criteria: unknown;
  page: number;
  sort?: string | null | undefined;
  ascending?: boolean | null | undefined;
}>;


export type MailAdvancedSearchQuery = { mailAdvancedSearch: { total: number, pageSize: number, messages: Array<{ accountId: string, folder: string, folderName: string, uid: number, subject: string, date: string, seen: boolean, flagged: boolean, hasAttachments: boolean, labelIds: Array<string>, done: boolean, from: Array<{ name: string | null, address: string }>, to: Array<{ name: string | null, address: string }> }> } };

export type MoveMailFolderMutationVariables = Exact<{
  accountId: string | number;
  path: string;
  parent?: string | null | undefined;
}>;


export type MoveMailFolderMutation = { moveMailFolder: string };

export type CreateMailSearchMutationVariables = Exact<{
  input: MailSearchInput;
}>;


export type CreateMailSearchMutation = { createMailSearch: { id: string } };

export type UpdateMailSearchMutationVariables = Exact<{
  id: string | number;
  input: MailSearchPatch;
}>;


export type UpdateMailSearchMutation = { updateMailSearch: { id: string, label: string, criteria: unknown, position: number } };

export type DeleteMailSearchMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteMailSearchMutation = { deleteMailSearch: boolean };

export type WatchedMailAccountsQueryVariables = Exact<{ [key: string]: never; }>;


export type WatchedMailAccountsQuery = { mailAccounts: Array<{ id: string, archived: boolean }> };

export type WatchedUnreadMailsQueryVariables = Exact<{
  accountId: string | number;
}>;


export type WatchedUnreadMailsQuery = { mailMessages: { messages: Array<{ uid: number, subject: string, from: Array<{ name: string | null, address: string }> }> } };

export type MyDaySettingsFieldsFragment = { tasks: boolean, routines: boolean, schedules: boolean, deliveries: boolean, hiddenCalendarIds: Array<string>, hiddenScheduleIds: Array<string>, filters: unknown, blockFields: unknown };

export type MyDaySettingsQueryVariables = Exact<{ [key: string]: never; }>;


export type MyDaySettingsQuery = { myDaySettings: { tasks: boolean, routines: boolean, schedules: boolean, deliveries: boolean, hiddenCalendarIds: Array<string>, hiddenScheduleIds: Array<string>, filters: unknown, blockFields: unknown } };

export type UpdateMyDaySettingsMutationVariables = Exact<{
  input: MyDaySettingsPatch;
}>;


export type UpdateMyDaySettingsMutation = { updateMyDaySettings: { tasks: boolean, routines: boolean, schedules: boolean, deliveries: boolean, hiddenCalendarIds: Array<string>, hiddenScheduleIds: Array<string>, filters: unknown, blockFields: unknown } };

export type ContributorFieldsFragment = { id: string, archived: boolean, name: string, handle: string, avatarUrl: string | null, isMe: boolean, projectIds: Array<string>, link: ContributorLinkKind, relationId: string | null, contactId: string | null, linkName: string | null, birthDate: string | null, emails: unknown, phones: unknown, keptDetails: unknown, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> };

export type CreateContributorMutationVariables = Exact<{
  input: ContributorInput;
  confirmLoss?: boolean | null | undefined;
}>;


export type CreateContributorMutation = { createContributor: { id: string, archived: boolean, name: string, handle: string, avatarUrl: string | null, isMe: boolean, projectIds: Array<string>, link: ContributorLinkKind, relationId: string | null, contactId: string | null, linkName: string | null, birthDate: string | null, emails: unknown, phones: unknown, keptDetails: unknown, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> } };

export type UpdateContributorMutationVariables = Exact<{
  id: string | number;
  input: ContributorUpdateInput;
  confirmLoss?: boolean | null | undefined;
}>;


export type UpdateContributorMutation = { updateContributor: { id: string, archived: boolean, name: string, handle: string, avatarUrl: string | null, isMe: boolean, projectIds: Array<string>, link: ContributorLinkKind, relationId: string | null, contactId: string | null, linkName: string | null, birthDate: string | null, emails: unknown, phones: unknown, keptDetails: unknown, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> } };

export type SetProjectContributorsMutationVariables = Exact<{
  projectId: string | number;
  contributorIds: Array<string | number> | string | number;
}>;


export type SetProjectContributorsMutation = { setProjectContributors: boolean };

export type DeleteContributorMutationVariables = Exact<{
  id: string | number;
  confirmLoss?: boolean | null | undefined;
}>;


export type DeleteContributorMutation = { deleteContributor: boolean };

export type ClientFieldsFragment = { id: string, name: string, iconUrl: string | null, color: string | null, position: number, favorite: boolean, archived: boolean };

export type ProjectStatusFieldsFragment = { id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number };

export type ProjectFieldsFragment = { id: string, label: string, clientId: string | null, parentId: string | null, iconUrl: string | null, description: string | null, statusId: string | null, startDate: string | null, endDate: string | null, color: string | null, position: number, favorite: boolean, archived: boolean, categories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }> };

export type ProjectTreeQueryVariables = Exact<{ [key: string]: never; }>;


export type ProjectTreeQuery = { clients: Array<{ id: string, name: string, iconUrl: string | null, color: string | null, position: number, favorite: boolean, archived: boolean }>, projects: Array<{ id: string, label: string, clientId: string | null, parentId: string | null, iconUrl: string | null, description: string | null, statusId: string | null, startDate: string | null, endDate: string | null, color: string | null, position: number, favorite: boolean, archived: boolean, categories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }> }>, projectCategories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }>, projectStatuses: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number }> };

export type CreateClientMutationVariables = Exact<{
  input: ClientInput;
}>;


export type CreateClientMutation = { createClient: { id: string, name: string, iconUrl: string | null, color: string | null, position: number, favorite: boolean, archived: boolean } };

export type UpdateClientMutationVariables = Exact<{
  id: string | number;
  input: ClientUpdateInput;
}>;


export type UpdateClientMutation = { updateClient: { id: string, name: string, iconUrl: string | null, color: string | null, position: number, favorite: boolean, archived: boolean } };

export type SetClientFavoriteMutationVariables = Exact<{
  id: string | number;
  favorite: boolean;
}>;


export type SetClientFavoriteMutation = { setClientFavorite: { id: string, name: string, iconUrl: string | null, color: string | null, position: number, favorite: boolean, archived: boolean } };

export type SetClientArchivedMutationVariables = Exact<{
  id: string | number;
  archived: boolean;
}>;


export type SetClientArchivedMutation = { setClientArchived: { id: string, name: string, iconUrl: string | null, color: string | null, position: number, favorite: boolean, archived: boolean } };

export type DeleteClientMutationVariables = Exact<{
  id: string | number;
  deleteProjects: boolean;
}>;


export type DeleteClientMutation = { deleteClient: boolean };

export type MoveClientMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveClientMutation = { moveClient: boolean };

export type CreateProjectMutationVariables = Exact<{
  input: ProjectInput;
}>;


export type CreateProjectMutation = { createProject: { id: string, label: string, clientId: string | null, parentId: string | null, iconUrl: string | null, description: string | null, statusId: string | null, startDate: string | null, endDate: string | null, color: string | null, position: number, favorite: boolean, archived: boolean, categories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }> } };

export type UpdateProjectMutationVariables = Exact<{
  id: string | number;
  input: ProjectUpdateInput;
}>;


export type UpdateProjectMutation = { updateProject: { id: string, label: string, clientId: string | null, parentId: string | null, iconUrl: string | null, description: string | null, statusId: string | null, startDate: string | null, endDate: string | null, color: string | null, position: number, favorite: boolean, archived: boolean, categories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }> } };

export type SetProjectFavoriteMutationVariables = Exact<{
  id: string | number;
  favorite: boolean;
}>;


export type SetProjectFavoriteMutation = { setProjectFavorite: { id: string, label: string, clientId: string | null, parentId: string | null, iconUrl: string | null, description: string | null, statusId: string | null, startDate: string | null, endDate: string | null, color: string | null, position: number, favorite: boolean, archived: boolean, categories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }> } };

export type SetProjectArchivedMutationVariables = Exact<{
  id: string | number;
  archived: boolean;
}>;


export type SetProjectArchivedMutation = { setProjectArchived: { id: string, label: string, clientId: string | null, parentId: string | null, iconUrl: string | null, description: string | null, statusId: string | null, startDate: string | null, endDate: string | null, color: string | null, position: number, favorite: boolean, archived: boolean, categories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }> } };

export type DeleteProjectMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteProjectMutation = { deleteProject: boolean };

export type ProjectLossesFieldsFragment = { milestones: number, sprints: number, githubLinks: number, views: number, dashboards: number, resources: number, mails: number, mailSearches: number, times: number, comments: number, tasks: number, keptTimes: number, routines: number, events: number, alarms: number, lists: number, shoppingLists: number, shoppingOrders: number, documents: number, treasuryEntries: number, scheduledMails: number };

export type ProjectDeletionLossesQueryVariables = Exact<{
  id: string | number;
}>;


export type ProjectDeletionLossesQuery = { projectDeletionLosses: { milestones: number, sprints: number, githubLinks: number, views: number, dashboards: number, resources: number, mails: number, mailSearches: number, times: number, comments: number, tasks: number, keptTimes: number, routines: number, events: number, alarms: number, lists: number, shoppingLists: number, shoppingOrders: number, documents: number, treasuryEntries: number, scheduledMails: number } };

export type ClientProjectsLossesQueryVariables = Exact<{
  id: string | number;
}>;


export type ClientProjectsLossesQuery = { clientProjectsLosses: { milestones: number, sprints: number, githubLinks: number, views: number, dashboards: number, resources: number, mails: number, mailSearches: number, times: number, comments: number, tasks: number, keptTimes: number, routines: number, events: number, alarms: number, lists: number, shoppingLists: number, shoppingOrders: number, documents: number, treasuryEntries: number, scheduledMails: number } };

export type ClientDocumentCountQueryVariables = Exact<{
  id: string | number;
}>;


export type ClientDocumentCountQuery = { client: { id: string, documentCount: number } | null };

export type MoveProjectMutationVariables = Exact<{
  id: string | number;
  parentId?: string | number | null | undefined;
  clientId?: string | number | null | undefined;
  index: number;
}>;


export type MoveProjectMutation = { moveProject: { id: string } };

export type CreateProjectStatusMutationVariables = Exact<{
  input: LabelColorInput;
}>;


export type CreateProjectStatusMutation = { createProjectStatus: { id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number } };

export type UpdateProjectStatusMutationVariables = Exact<{
  id: string | number;
  input: LabelColorPatch;
}>;


export type UpdateProjectStatusMutation = { updateProjectStatus: { id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number } };

export type DeleteProjectStatusMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteProjectStatusMutation = { deleteProjectStatus: boolean };

export type RoutineFieldsFragment = { id: string, label: string, description: string | null, categoryIds: Array<string>, priorityId: string | null, typeId: string | null, parentId: string | null, startDate: string, recurrence: unknown, fromTime: string | null, dueTime: string | null, slotCondition: unknown, moments: unknown, savedCountdownIds: Array<string>, cases: unknown, exceptions: unknown, done: boolean, hasSubRoutines: boolean, windowFrom: string | null, windowTo: string | null, location: string | null, locationLat: number | null, locationLon: number | null, travelBefore: number, travelAfter: number, projectId: string | null, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, requiredIds: Array<string>, relatedIds: Array<string>, currentDate: string | null, currentDueDate: string | null, currentLateFrom: string | null, currentRuleDueDate: string | null, firstDate: string | null, nextDate: string | null, nextDueDate: string | null, nextRuleDueDate: string | null, doneDates: Array<string>, lastDoneAt: string | null, trackedSeconds: number, opensOn: unknown, inheritedFields: Array<RoutineInheritableField>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }>, reminderOccurrences: Array<{ date: string, dueDate: string, day: string, firstDay: string | null, slots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }>, openingSlots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }> }>, slots: Array<{ index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null }>, links: Array<{ url: string, label: string }>, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, priorityId: string | null, slotCondition: unknown, opensOn: unknown, location: string | null, locationLat: number | null, locationLon: number | null, startDate: string, recurrence: unknown, cases: unknown, moments: unknown, exceptions: unknown } };

export type RoutinesDataQueryVariables = Exact<{ [key: string]: never; }>;


export type RoutinesDataQuery = { routineCategories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }>, routines: Array<{ id: string, label: string, description: string | null, categoryIds: Array<string>, priorityId: string | null, typeId: string | null, parentId: string | null, startDate: string, recurrence: unknown, fromTime: string | null, dueTime: string | null, slotCondition: unknown, moments: unknown, savedCountdownIds: Array<string>, cases: unknown, exceptions: unknown, done: boolean, hasSubRoutines: boolean, windowFrom: string | null, windowTo: string | null, location: string | null, locationLat: number | null, locationLon: number | null, travelBefore: number, travelAfter: number, projectId: string | null, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, requiredIds: Array<string>, relatedIds: Array<string>, currentDate: string | null, currentDueDate: string | null, currentLateFrom: string | null, currentRuleDueDate: string | null, firstDate: string | null, nextDate: string | null, nextDueDate: string | null, nextRuleDueDate: string | null, doneDates: Array<string>, lastDoneAt: string | null, trackedSeconds: number, opensOn: unknown, inheritedFields: Array<RoutineInheritableField>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }>, reminderOccurrences: Array<{ date: string, dueDate: string, day: string, firstDay: string | null, slots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }>, openingSlots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }> }>, slots: Array<{ index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null }>, links: Array<{ url: string, label: string }>, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, priorityId: string | null, slotCondition: unknown, opensOn: unknown, location: string | null, locationLat: number | null, locationLon: number | null, startDate: string, recurrence: unknown, cases: unknown, moments: unknown, exceptions: unknown } }> };

export type CopySubRoutinesMutationVariables = Exact<{
  fromId: string | number;
  toId: string | number;
}>;


export type CopySubRoutinesMutation = { copySubRoutines: Array<{ id: string }> };

export type ConvertTaskToRoutineMutationVariables = Exact<{
  id: string | number;
  confirm?: boolean | null | undefined;
}>;


export type ConvertTaskToRoutineMutation = { convertTaskToRoutine: { id: string, label: string, description: string | null, categoryIds: Array<string>, priorityId: string | null, typeId: string | null, parentId: string | null, startDate: string, recurrence: unknown, fromTime: string | null, dueTime: string | null, slotCondition: unknown, moments: unknown, savedCountdownIds: Array<string>, cases: unknown, exceptions: unknown, done: boolean, hasSubRoutines: boolean, windowFrom: string | null, windowTo: string | null, location: string | null, locationLat: number | null, locationLon: number | null, travelBefore: number, travelAfter: number, projectId: string | null, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, requiredIds: Array<string>, relatedIds: Array<string>, currentDate: string | null, currentDueDate: string | null, currentLateFrom: string | null, currentRuleDueDate: string | null, firstDate: string | null, nextDate: string | null, nextDueDate: string | null, nextRuleDueDate: string | null, doneDates: Array<string>, lastDoneAt: string | null, trackedSeconds: number, opensOn: unknown, inheritedFields: Array<RoutineInheritableField>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }>, reminderOccurrences: Array<{ date: string, dueDate: string, day: string, firstDay: string | null, slots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }>, openingSlots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }> }>, slots: Array<{ index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null }>, links: Array<{ url: string, label: string }>, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, priorityId: string | null, slotCondition: unknown, opensOn: unknown, location: string | null, locationLat: number | null, locationLon: number | null, startDate: string, recurrence: unknown, cases: unknown, moments: unknown, exceptions: unknown } } };

export type ConvertRoutineToTaskMutationVariables = Exact<{
  id: string | number;
  confirm?: boolean | null | undefined;
}>;


export type ConvertRoutineToTaskMutation = { convertRoutineToTask: { id: string } };

export type CreateRoutineMutationVariables = Exact<{
  input: RoutineInput;
  copyOf?: string | number | null | undefined;
  draft?: boolean | null | undefined;
}>;


export type CreateRoutineMutation = { createRoutine: { id: string } };

export type UpdateRoutineMutationVariables = Exact<{
  id: string | number;
  input: RoutineInput;
  restoring?: boolean | null | undefined;
  confirmLoss?: boolean | null | undefined;
  restoredExceptions?: Array<string> | string | null | undefined;
  draftByCascade?: boolean | null | undefined;
}>;


export type UpdateRoutineMutation = { updateRoutine: { removedLinks: number } };

export type PatchRoutineMutationVariables = Exact<{
  id: string | number;
  input: RoutinePatch;
  confirmLoss?: boolean | null | undefined;
  restoredExceptions?: Array<string> | string | null | undefined;
}>;


export type PatchRoutineMutation = { patchRoutine: { removedLinks: number, routines: Array<{ id: string, label: string, description: string | null, categoryIds: Array<string>, priorityId: string | null, typeId: string | null, parentId: string | null, startDate: string, recurrence: unknown, fromTime: string | null, dueTime: string | null, slotCondition: unknown, moments: unknown, savedCountdownIds: Array<string>, cases: unknown, exceptions: unknown, done: boolean, hasSubRoutines: boolean, windowFrom: string | null, windowTo: string | null, location: string | null, locationLat: number | null, locationLon: number | null, travelBefore: number, travelAfter: number, projectId: string | null, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, requiredIds: Array<string>, relatedIds: Array<string>, currentDate: string | null, currentDueDate: string | null, currentLateFrom: string | null, currentRuleDueDate: string | null, firstDate: string | null, nextDate: string | null, nextDueDate: string | null, nextRuleDueDate: string | null, doneDates: Array<string>, lastDoneAt: string | null, trackedSeconds: number, opensOn: unknown, inheritedFields: Array<RoutineInheritableField>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }>, reminderOccurrences: Array<{ date: string, dueDate: string, day: string, firstDay: string | null, slots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }>, openingSlots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }> }>, slots: Array<{ index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null }>, links: Array<{ url: string, label: string }>, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, categoryIds: Array<string>, priorityId: string | null, slotCondition: unknown, opensOn: unknown, location: string | null, locationLat: number | null, locationLon: number | null, startDate: string, recurrence: unknown, cases: unknown, moments: unknown, exceptions: unknown } }> } };

export type MoveRoutineMutationVariables = Exact<{
  id: string | number;
  beforeId?: string | number | null | undefined;
  parentId?: string | number | null | undefined;
  categoryIds?: Array<string | number> | string | number | null | undefined;
  confirmLoss?: boolean | null | undefined;
}>;


export type MoveRoutineMutation = { moveRoutine: { id: string } };

export type BulkUpdateRoutinesMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  changes: RoutineBulkChanges;
  confirmLoss?: boolean | null | undefined;
}>;


export type BulkUpdateRoutinesMutation = { bulkUpdateRoutines: { removedLinks: number } };

export type BulkSetRoutinesArchivedMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  archived: boolean;
}>;


export type BulkSetRoutinesArchivedMutation = { bulkSetRoutinesArchived: number };

export type BulkSetRoutinesDoneMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  done: boolean;
  doneOn?: string | null | undefined;
  dates?: Array<string> | string | null | undefined;
  ticks?: Array<RoutineSlotTick> | RoutineSlotTick | null | undefined;
}>;


export type BulkSetRoutinesDoneMutation = { bulkSetRoutinesDone: number };

export type BulkDeleteRoutinesMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  deleteSubRoutines: boolean;
}>;


export type BulkDeleteRoutinesMutation = { bulkDeleteRoutines: number };

export type SetRoutineDoneMutationVariables = Exact<{
  id: string | number;
  done: boolean;
  date?: string | null | undefined;
  slot?: number | null | undefined;
  doneAt?: string | null | undefined;
}>;


export type SetRoutineDoneMutation = { setRoutineDone: string };

export type MoveRoutineOccurrenceMutationVariables = Exact<{
  id: string | number;
  date: string;
  to: string;
  times?: unknown;
  sameDay?: RoutineSameDayChoice | null | undefined;
}>;


export type MoveRoutineOccurrenceMutation = { moveRoutineOccurrence: string };

export type ChangeRoutineOccurrenceMutationVariables = Exact<{
  id: string | number;
  date: string;
  scope: CalendarEventScope;
  to: string;
  slot: number;
  fromTime?: string | null | undefined;
  dueTime?: string | null | undefined;
  at?: string | null | undefined;
  confirmLoss?: boolean | null | undefined;
  sameDay?: RoutineSameDayChoice | null | undefined;
  movedRule?: unknown;
}>;


export type ChangeRoutineOccurrenceMutation = { changeRoutineOccurrence: { date: string, slot: number | null } };

export type DeleteRoutineOccurrenceMutationVariables = Exact<{
  id: string | number;
  date: string;
  scope: CalendarEventScope;
}>;


export type DeleteRoutineOccurrenceMutation = { deleteRoutineOccurrence: { comments: Array<{ body: string, createdAt: string, updatedAt: string }> } };

export type RemoveRoutineExceptionMutationVariables = Exact<{
  id: string | number;
  from: string;
  comments?: Array<CommentSnapshotInput> | CommentSnapshotInput | null | undefined;
  undo?: boolean | null | undefined;
  to?: string | null | undefined;
}>;


export type RemoveRoutineExceptionMutation = { removeRoutineException: { id: string } };

export type RoutineOccurrenceDaysQueryVariables = Exact<{
  routineId: string | number;
  from: string;
  to: string;
}>;


export type RoutineOccurrenceDaysQuery = { routineOccurrenceDays: Array<string> };

export type RoutineOccurrencesQueryVariables = Exact<{
  from: string;
  to: string;
  doneInPeriod?: boolean | null | undefined;
  dayList?: boolean | null | undefined;
}>;


export type RoutineOccurrencesQuery = { routineOccurrences: Array<{ routineId: string, date: string, dueDate: string, ruleDueDate: string, startDate: string, lastDate: string, lateFrom: string, shownDate: string, movedFrom: string | null, cancelled: boolean, reason: string | null, archived: boolean, slots: Array<{ index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null }>, days: Array<{ date: string, slots: Array<{ index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null }> }> }> };

export type OccurrenceSlotFieldsFragment = { index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null };

export type ShoppingProductFieldsFragment = { id: string, archived: boolean, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, renewal: ShoppingRenewal, missing: boolean, stockThreshold: number | null, lastPurchasedAt: string | null, lastPrice: number | null, memberIds: Array<string>, relationIds: Array<string>, stockTracked: boolean, consumable: boolean, autoStock: boolean, stockLocationId: string | null, updatedAt: string };

export type ShoppingItemFieldsFragment = { id: string, shoppingListId: string | null, orderId: string | null, productId: string | null, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, quantity: number | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, expiresAt: string | null, purchasedAt: string | null, optional: boolean, deliveryId: string | null, missingFromDelivery: boolean, replacementId: string | null, returnedAt: string | null, returnedQuantity: number | null, refundEntryId: string | null, covered: boolean, typedQuantity: number | null, computedQuantity: number | null, position: number, memberIds: Array<string>, relationIds: Array<string>, refundEntry: { id: string, date: string, label: string, amount: number } | null, listSources: Array<{ id: string, listId: string | null, label: string, quantity: number | null, needed: number | null }> };

export type ShoppingDataQueryVariables = Exact<{ [key: string]: never; }>;


export type ShoppingDataQuery = { shoppingCategories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }>, shoppingStorages: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number }>, shoppingUnits: Array<{ id: string, archived: boolean, label: string, iconUrl: string | null, position: number }>, shoppingStores: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number }>, shoppingProducts: Array<{ id: string, archived: boolean, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, renewal: ShoppingRenewal, missing: boolean, stockThreshold: number | null, lastPurchasedAt: string | null, lastPrice: number | null, memberIds: Array<string>, relationIds: Array<string>, stockTracked: boolean, consumable: boolean, autoStock: boolean, stockLocationId: string | null, updatedAt: string }> };

export type ShoppingListsQueryVariables = Exact<{
  taskId?: string | number | null | undefined;
}>;


export type ShoppingListsQuery = { shoppingLists: Array<{ id: string, archived: boolean, draft: boolean, label: string, taskIds: Array<string>, projectId: string | null, projectIds: Array<string>, closed: boolean, closedAt: string | null, createdAt: string, entryId: string | null, entryShared: boolean, payment: ShoppingListPayment | null, routineOccurrences: Array<{ routineId: string, date: string }>, entry: { id: string, date: string, label: string, amount: number } | null, items: Array<{ id: string, shoppingListId: string | null, orderId: string | null, productId: string | null, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, quantity: number | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, expiresAt: string | null, purchasedAt: string | null, optional: boolean, deliveryId: string | null, missingFromDelivery: boolean, replacementId: string | null, returnedAt: string | null, returnedQuantity: number | null, refundEntryId: string | null, covered: boolean, typedQuantity: number | null, computedQuantity: number | null, position: number, memberIds: Array<string>, relationIds: Array<string>, refundEntry: { id: string, date: string, label: string, amount: number } | null, listSources: Array<{ id: string, listId: string | null, label: string, quantity: number | null, needed: number | null }> }> }> };

export type CreateShoppingUnitMutationVariables = Exact<{
  input: LabelInput;
}>;


export type CreateShoppingUnitMutation = { createShoppingUnit: { id: string } };

export type UpdateShoppingUnitMutationVariables = Exact<{
  id: string | number;
  input: LabelPatch;
}>;


export type UpdateShoppingUnitMutation = { updateShoppingUnit: { id: string } };

export type DeleteShoppingUnitMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingUnitMutation = { deleteShoppingUnit: boolean };

export type CreateShoppingStorageMutationVariables = Exact<{
  input: LabelColorInput;
}>;


export type CreateShoppingStorageMutation = { createShoppingStorage: { id: string } };

export type UpdateShoppingStorageMutationVariables = Exact<{
  id: string | number;
  input: LabelColorPatch;
}>;


export type UpdateShoppingStorageMutation = { updateShoppingStorage: { id: string } };

export type DeleteShoppingStorageMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingStorageMutation = { deleteShoppingStorage: boolean };

export type DuplicateShoppingItemMutationVariables = Exact<{
  id: string | number;
}>;


export type DuplicateShoppingItemMutation = { duplicateShoppingItem: { id: string } };

export type CreateShoppingStoreMutationVariables = Exact<{
  input: LabelColorInput;
}>;


export type CreateShoppingStoreMutation = { createShoppingStore: { id: string } };

export type UpdateShoppingStoreMutationVariables = Exact<{
  id: string | number;
  input: LabelColorPatch;
}>;


export type UpdateShoppingStoreMutation = { updateShoppingStore: { id: string } };

export type DeleteShoppingStoreMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingStoreMutation = { deleteShoppingStore: boolean };

export type CreateShoppingProductMutationVariables = Exact<{
  input: ShoppingProductInput;
  stock?: ProductStockPatch | null | undefined;
}>;


export type CreateShoppingProductMutation = { createShoppingProduct: { id: string } };

export type UpdateShoppingProductMutationVariables = Exact<{
  id: string | number;
  input: ShoppingProductPatch;
}>;


export type UpdateShoppingProductMutation = { updateShoppingProduct: { id: string, archived: boolean, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, renewal: ShoppingRenewal, missing: boolean, stockThreshold: number | null, lastPurchasedAt: string | null, lastPrice: number | null, memberIds: Array<string>, relationIds: Array<string>, stockTracked: boolean, consumable: boolean, autoStock: boolean, stockLocationId: string | null, updatedAt: string } };

export type SetShoppingProductsMissingMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  missing: boolean;
}>;


export type SetShoppingProductsMissingMutation = { setShoppingProductsMissing: boolean };

export type DeleteShoppingProductMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingProductMutation = { deleteShoppingProduct: boolean };

export type CreateShoppingListMutationVariables = Exact<{
  label: string;
  taskIds: Array<string | number> | string | number;
  missing: boolean;
  listIds?: Array<string | number> | string | number | null | undefined;
  projectId?: string | number | null | undefined;
  draft?: boolean | null | undefined;
}>;


export type CreateShoppingListMutation = { createShoppingList: { shoppingList: { id: string }, lists: { added: number, covered: number } } };

export type UpdateShoppingListMutationVariables = Exact<{
  id: string | number;
  label?: string | null | undefined;
  taskIds?: Array<string | number> | string | number | null | undefined;
  projectId?: string | number | null | undefined;
  routineOccurrences?: Array<ShoppingListRoutineOccurrenceInput> | ShoppingListRoutineOccurrenceInput | null | undefined;
}>;


export type UpdateShoppingListMutation = { updateShoppingList: { id: string, label: string, taskIds: Array<string>, projectId: string | null, projectIds: Array<string>, closed: boolean, routineOccurrences: Array<{ routineId: string, date: string }> } };

export type SetShoppingListClosedMutationVariables = Exact<{
  id: string | number;
  closed: boolean;
}>;


export type SetShoppingListClosedMutation = { setShoppingListClosed: boolean };

export type DuplicateShoppingListMutationVariables = Exact<{
  id: string | number;
}>;


export type DuplicateShoppingListMutation = { duplicateShoppingList: { id: string } };

export type AttachShoppingListEntryMutationVariables = Exact<{
  id: string | number;
  entryId?: string | number | null | undefined;
}>;


export type AttachShoppingListEntryMutation = { attachShoppingListEntry: { id: string } };

export type DeleteShoppingListMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingListMutation = { deleteShoppingList: boolean };

export type AddShoppingItemMutationVariables = Exact<{
  shoppingListId?: string | number | null | undefined;
  orderId?: string | number | null | undefined;
  input: ShoppingItemInput;
}>;


export type AddShoppingItemMutation = { addShoppingItem: { id: string } };

export type AddShoppingProductsMutationVariables = Exact<{
  shoppingListId?: string | number | null | undefined;
  orderId?: string | number | null | undefined;
  productIds: Array<string | number> | string | number;
}>;


export type AddShoppingProductsMutation = { addShoppingProducts: Array<{ id: string }> };

export type UpdateShoppingItemMutationVariables = Exact<{
  id: string | number;
  input: ShoppingItemPatch;
}>;


export type UpdateShoppingItemMutation = { updateShoppingItem: { id: string, shoppingListId: string | null, orderId: string | null, productId: string | null, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, quantity: number | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, expiresAt: string | null, purchasedAt: string | null, optional: boolean, deliveryId: string | null, missingFromDelivery: boolean, replacementId: string | null, returnedAt: string | null, returnedQuantity: number | null, refundEntryId: string | null, covered: boolean, typedQuantity: number | null, computedQuantity: number | null, position: number, memberIds: Array<string>, relationIds: Array<string>, refundEntry: { id: string, date: string, label: string, amount: number } | null, listSources: Array<{ id: string, listId: string | null, label: string, quantity: number | null, needed: number | null }> } };

export type SetShoppingItemPurchasedMutationVariables = Exact<{
  id: string | number;
  purchased: boolean;
}>;


export type SetShoppingItemPurchasedMutation = { setShoppingItemPurchased: boolean };

export type SaveShoppingItemAsProductMutationVariables = Exact<{
  id: string | number;
}>;


export type SaveShoppingItemAsProductMutation = { saveShoppingItemAsProduct: { id: string } };

export type DeleteShoppingItemMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingItemMutation = { deleteShoppingItem: boolean };

export type ShoppingUnitUsageQueryVariables = Exact<{ [key: string]: never; }>;


export type ShoppingUnitUsageQuery = { shoppingUnitUsage: Array<{ id: string, count: number }> };

export type ShoppingCategoryUsageQueryVariables = Exact<{ [key: string]: never; }>;


export type ShoppingCategoryUsageQuery = { shoppingCategoryUsage: Array<{ id: string, count: number }> };

export type ShoppingDeliveryFieldsFragment = { id: string, orderId: string, label: string | null, trackingUrl: string | null, pickup: boolean, windowFrom: string | null, windowTo: string | null, address: string | null, lat: number | null, lon: number | null, receivedAt: string | null, position: number };

export type ShoppingPaidEntryFieldsFragment = { id: string, date: string, label: string, amount: number };

export type ShoppingOrderFieldsFragment = { id: string, label: string, shoppingListId: string | null, storeId: string | null, date: string, number: string | null, url: string | null, projectId: string | null, entryId: string | null, entryShared: boolean, archived: boolean, createdAt: string, entry: { id: string, date: string, label: string, amount: number } | null };

export type ShoppingOrdersQueryVariables = Exact<{ [key: string]: never; }>;


export type ShoppingOrdersQuery = { shoppingOrders: Array<{ id: string, label: string, shoppingListId: string | null, storeId: string | null, date: string, number: string | null, url: string | null, projectId: string | null, entryId: string | null, entryShared: boolean, archived: boolean, createdAt: string, deliveries: Array<{ id: string, orderId: string, label: string | null, trackingUrl: string | null, pickup: boolean, windowFrom: string | null, windowTo: string | null, address: string | null, lat: number | null, lon: number | null, receivedAt: string | null, position: number }>, items: Array<{ id: string, shoppingListId: string | null, orderId: string | null, productId: string | null, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, quantity: number | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, expiresAt: string | null, purchasedAt: string | null, optional: boolean, deliveryId: string | null, missingFromDelivery: boolean, replacementId: string | null, returnedAt: string | null, returnedQuantity: number | null, refundEntryId: string | null, covered: boolean, typedQuantity: number | null, computedQuantity: number | null, position: number, memberIds: Array<string>, relationIds: Array<string>, refundEntry: { id: string, date: string, label: string, amount: number } | null, listSources: Array<{ id: string, listId: string | null, label: string, quantity: number | null, needed: number | null }> }>, entry: { id: string, date: string, label: string, amount: number } | null }> };

export type ExpectedDeliveriesQueryVariables = Exact<{
  from: string;
  to: string;
  includeArchived?: boolean | null | undefined;
  receivedInPeriod?: boolean | null | undefined;
}>;


export type ExpectedDeliveriesQuery = { expectedDeliveries: Array<{ archived: boolean, id: string, orderId: string, label: string | null, trackingUrl: string | null, pickup: boolean, windowFrom: string | null, windowTo: string | null, address: string | null, lat: number | null, lon: number | null, receivedAt: string | null, position: number, order: { id: string, label: string, url: string | null }, items: Array<{ id: string, shoppingListId: string | null, orderId: string | null, productId: string | null, label: string, categoryId: string | null, storeId: string | null, url: string | null, note: string | null, quantity: number | null, unitId: string | null, unit: string | null, unitPrice: number | null, perishable: boolean, storageId: string | null, expiresAt: string | null, purchasedAt: string | null, optional: boolean, deliveryId: string | null, missingFromDelivery: boolean, replacementId: string | null, returnedAt: string | null, returnedQuantity: number | null, refundEntryId: string | null, covered: boolean, typedQuantity: number | null, computedQuantity: number | null, position: number, memberIds: Array<string>, relationIds: Array<string>, refundEntry: { id: string, date: string, label: string, amount: number } | null, listSources: Array<{ id: string, listId: string | null, label: string, quantity: number | null, needed: number | null }> }> }> };

export type CreateShoppingOrderMutationVariables = Exact<{
  shoppingListId?: string | number | null | undefined;
  input: ShoppingOrderInput;
}>;


export type CreateShoppingOrderMutation = { createShoppingOrder: { id: string } };

export type UpdateShoppingOrderMutationVariables = Exact<{
  id: string | number;
  input: ShoppingOrderPatch;
}>;


export type UpdateShoppingOrderMutation = { updateShoppingOrder: { id: string, label: string, shoppingListId: string | null, storeId: string | null, date: string, number: string | null, url: string | null, projectId: string | null, entryId: string | null, entryShared: boolean, archived: boolean, createdAt: string, entry: { id: string, date: string, label: string, amount: number } | null } };

export type DeleteShoppingOrderMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingOrderMutation = { deleteShoppingOrder: boolean };

export type SetShoppingOrderListMutationVariables = Exact<{
  id: string | number;
  shoppingListId?: string | number | null | undefined;
  positions?: Array<ShoppingItemPositionInput> | ShoppingItemPositionInput | null | undefined;
}>;


export type SetShoppingOrderListMutation = { setShoppingOrderList: { orderId: string, positions: Array<{ id: string, position: number }> } };

export type AttachShoppingOrderEntryMutationVariables = Exact<{
  id: string | number;
  entryId?: string | number | null | undefined;
}>;


export type AttachShoppingOrderEntryMutation = { attachShoppingOrderEntry: { id: string } };

export type CreateShoppingDeliveryMutationVariables = Exact<{
  orderId: string | number;
  input: ShoppingDeliveryInput;
}>;


export type CreateShoppingDeliveryMutation = { createShoppingDelivery: { id: string } };

export type UpdateShoppingDeliveryMutationVariables = Exact<{
  id: string | number;
  input: ShoppingDeliveryPatch;
}>;


export type UpdateShoppingDeliveryMutation = { updateShoppingDelivery: { id: string, orderId: string, label: string | null, trackingUrl: string | null, pickup: boolean, windowFrom: string | null, windowTo: string | null, address: string | null, lat: number | null, lon: number | null, receivedAt: string | null, position: number } };

export type DeleteShoppingDeliveryMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteShoppingDeliveryMutation = { deleteShoppingDelivery: boolean };

export type SetShoppingDeliveryReceivedMutationVariables = Exact<{
  id: string | number;
  received: boolean;
}>;


export type SetShoppingDeliveryReceivedMutation = { setShoppingDeliveryReceived: Array<string> };

export type SetShoppingItemMissingMutationVariables = Exact<{
  id: string | number;
  missing: boolean;
}>;


export type SetShoppingItemMissingMutation = { setShoppingItemMissing: boolean };

export type UpdateShoppingPurchaseMutationVariables = Exact<{
  id: string | number;
  input: ShoppingPurchasePatch;
}>;


export type UpdateShoppingPurchaseMutation = { updateShoppingPurchase: { id: string } };

export type SetShoppingItemReturnMutationVariables = Exact<{
  id: string | number;
  input: ShoppingReturnPatch;
}>;


export type SetShoppingItemReturnMutation = { setShoppingItemReturn: boolean };

export type CancelShoppingItemReturnMutationVariables = Exact<{
  id: string | number;
}>;


export type CancelShoppingItemReturnMutation = { cancelShoppingItemReturn: boolean };

export type StockLocationsQueryVariables = Exact<{ [key: string]: never; }>;


export type StockLocationsQuery = { stockLocations: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number }> };

export type StockLinesQueryVariables = Exact<{ [key: string]: never; }>;


export type StockLinesQuery = { stockLines: Array<{ id: string, productId: string, locationId: string | null, quantity: number, lots: Array<{ id: string, quantity: number, expiresAt: string | null, createdAt: string }> }> };

export type ExpiringLotsQueryVariables = Exact<{
  days: number;
}>;


export type ExpiringLotsQuery = { expiringLots: Array<{ id: string, locationId: string | null, quantity: number, expiresAt: string | null, product: { id: string, label: string, unit: string | null } }> };

export type StockMovementsQueryVariables = Exact<{
  productId?: string | number | null | undefined;
}>;


export type StockMovementsQuery = { stockMovements: Array<{ id: string, productId: string, productLabel: string, unit: string | null, locationId: string | null, lotId: string | null, kind: StockMovementKind, quantity: number, date: string, note: string | null, source: string | null, shoppingListId: string | null, listId: string | null }> };

export type ProductStockQueryVariables = Exact<{ [key: string]: never; }>;


export type ProductStockQuery = { productStock: Array<{ productId: string, quantity: number, history: boolean }> };

export type CreateStockLocationMutationVariables = Exact<{
  input: StockLocationInput;
}>;


export type CreateStockLocationMutation = { createStockLocation: { id: string } };

export type UpdateStockLocationMutationVariables = Exact<{
  id: string | number;
  input: TreeItemPatch;
}>;


export type UpdateStockLocationMutation = { updateStockLocation: { id: string } };

export type MoveStockLocationMutationVariables = Exact<{
  id: string | number;
  parentId?: string | number | null | undefined;
  index?: number | null | undefined;
}>;


export type MoveStockLocationMutation = { moveStockLocation: boolean };

export type DeleteStockLocationMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteStockLocationMutation = { deleteStockLocation: boolean };

export type AddToStockMutationVariables = Exact<{
  input: StockAddInput;
}>;


export type AddToStockMutation = { addToStock: { id: string } | null };

export type UpdateStockLotMutationVariables = Exact<{
  id: string | number;
  input: StockLotPatch;
}>;


export type UpdateStockLotMutation = { updateStockLot: { id: string } };

export type SetStockLotQuantityMutationVariables = Exact<{
  id: string | number;
  quantity: number;
}>;


export type SetStockLotQuantityMutation = { setStockLotQuantity: number };

export type DeleteStockLotMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteStockLotMutation = { deleteStockLot: boolean };

export type MoveStockMutationVariables = Exact<{
  input: StockMoveInput;
}>;


export type MoveStockMutation = { moveStock: { id: string } };

export type SetProductStockMutationVariables = Exact<{
  id: string | number;
  input: ProductStockPatch;
}>;


export type SetProductStockMutation = { setProductStock: boolean };

export type AddStockPurchaseMutationVariables = Exact<{
  input: StockPurchaseInput;
}>;


export type AddStockPurchaseMutation = { addStockPurchase: { id: string } };

export type TaskAutomationFieldsFragment = { id: string, label: string, color: string, iconUrl: string | null, position: number, archived: boolean, enabled: boolean, trigger: unknown, condition: unknown, actions: unknown };

export type TaskAutomationsQueryVariables = Exact<{ [key: string]: never; }>;


export type TaskAutomationsQuery = { taskAutomations: Array<{ id: string, label: string, color: string, iconUrl: string | null, position: number, archived: boolean, enabled: boolean, trigger: unknown, condition: unknown, actions: unknown }> };

export type CreateTaskAutomationMutationVariables = Exact<{
  input: TaskAutomationInput;
}>;


export type CreateTaskAutomationMutation = { createTaskAutomation: { id: string } };

export type UpdateTaskAutomationMutationVariables = Exact<{
  id: string | number;
  input: TaskAutomationPatch;
}>;


export type UpdateTaskAutomationMutation = { updateTaskAutomation: { id: string } };

export type DeleteTaskAutomationMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTaskAutomationMutation = { deleteTaskAutomation: boolean };

export type SprintFieldsFragment = { id: string, archived: boolean, projectId: string, label: string, goal: string | null, startDate: string, endDate: string };

export type MilestoneFieldsFragment = { id: string, archived: boolean, projectId: string, label: string, description: string | null, dueDate: string | null, position: number };

export type TaskLabelFieldsFragment = { id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number };

export type FieldOriginFieldsFragment = { field: string, state: InheritState, source: InheritSource | null, sourceId: string | null };

export type TaskFieldsFragment = { id: string, number: number | null, label: string, description: string | null, projectId: string | null, statusId: string | null, priorityId: string | null, typeId: string | null, effort: number | null, duration: number | null, startDate: string | null, endDate: string | null, parentId: string | null, milestoneId: string | null, sprintIds: Array<string>, deadline: string | null, minDate: string | null, effectiveDeadline: string | null, effectiveMinDate: string | null, dueDay: string | null, deadlineSource: InheritSource | null, minDateSource: InheritSource | null, inheritedFields: Array<TaskInheritableField>, cancelled: boolean, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, createdAt: string, updatedAt: string, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, categoryIds: Array<string>, blockingIds: Array<string>, blockedByIds: Array<string>, relatedIds: Array<string>, commentCount: number, trackedSeconds: number, closed: boolean, closedAt: string | null, closeReason: TaskCloseReason | null, githubLinked: boolean, githubUrl: string | null, githubNumber: number | null, importRef: string | null, githubState: GithubTaskState | null, githubSendable: boolean, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, savedCountdownIds: Array<string>, ownHours: unknown, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, priorityId: string | null, milestoneId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, minDate: string | null, deadline: string | null }, links: Array<{ url: string, label: string }>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }> };

export type TasksDataQueryVariables = Exact<{ [key: string]: never; }>;


export type TasksDataQuery = { tasks: Array<{ id: string, number: number | null, label: string, description: string | null, projectId: string | null, statusId: string | null, priorityId: string | null, typeId: string | null, effort: number | null, duration: number | null, startDate: string | null, endDate: string | null, parentId: string | null, milestoneId: string | null, sprintIds: Array<string>, deadline: string | null, minDate: string | null, effectiveDeadline: string | null, effectiveMinDate: string | null, dueDay: string | null, deadlineSource: InheritSource | null, minDateSource: InheritSource | null, inheritedFields: Array<TaskInheritableField>, cancelled: boolean, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, createdAt: string, updatedAt: string, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, categoryIds: Array<string>, blockingIds: Array<string>, blockedByIds: Array<string>, relatedIds: Array<string>, commentCount: number, trackedSeconds: number, closed: boolean, closedAt: string | null, closeReason: TaskCloseReason | null, githubLinked: boolean, githubUrl: string | null, githubNumber: number | null, importRef: string | null, githubState: GithubTaskState | null, githubSendable: boolean, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, savedCountdownIds: Array<string>, ownHours: unknown, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, priorityId: string | null, milestoneId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, minDate: string | null, deadline: string | null }, links: Array<{ url: string, label: string }>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }> }>, contributors: Array<{ id: string, archived: boolean, name: string, handle: string, avatarUrl: string | null, isMe: boolean, projectIds: Array<string>, link: ContributorLinkKind, relationId: string | null, contactId: string | null, linkName: string | null, birthDate: string | null, emails: unknown, phones: unknown, keptDetails: unknown, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> }>, taskStatuses: Array<{ category: TaskStatusCategory, id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number }>, taskPriorities: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number }>, taskTypes: Array<{ id: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number }>, taskCategories: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }>, milestones: Array<{ id: string, archived: boolean, projectId: string, label: string, description: string | null, dueDate: string | null, position: number }>, sprints: Array<{ id: string, archived: boolean, projectId: string, label: string, goal: string | null, startDate: string, endDate: string }> };

export type CreateTaskMutationVariables = Exact<{
  input: TaskInput;
  draft?: boolean | null | undefined;
}>;


export type CreateTaskMutation = { createTask: { id: string, number: number | null, label: string, description: string | null, projectId: string | null, statusId: string | null, priorityId: string | null, typeId: string | null, effort: number | null, duration: number | null, startDate: string | null, endDate: string | null, parentId: string | null, milestoneId: string | null, sprintIds: Array<string>, deadline: string | null, minDate: string | null, effectiveDeadline: string | null, effectiveMinDate: string | null, dueDay: string | null, deadlineSource: InheritSource | null, minDateSource: InheritSource | null, inheritedFields: Array<TaskInheritableField>, cancelled: boolean, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, createdAt: string, updatedAt: string, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, categoryIds: Array<string>, blockingIds: Array<string>, blockedByIds: Array<string>, relatedIds: Array<string>, commentCount: number, trackedSeconds: number, closed: boolean, closedAt: string | null, closeReason: TaskCloseReason | null, githubLinked: boolean, githubUrl: string | null, githubNumber: number | null, importRef: string | null, githubState: GithubTaskState | null, githubSendable: boolean, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, savedCountdownIds: Array<string>, ownHours: unknown, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, priorityId: string | null, milestoneId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, minDate: string | null, deadline: string | null }, links: Array<{ url: string, label: string }>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }> } };

export type UpdateTaskMutationVariables = Exact<{
  id: string | number;
  input: TaskUpdateInput;
  restoring?: boolean | null | undefined;
}>;


export type UpdateTaskMutation = { updateTask: { id: string, number: number | null, label: string, description: string | null, projectId: string | null, statusId: string | null, priorityId: string | null, typeId: string | null, effort: number | null, duration: number | null, startDate: string | null, endDate: string | null, parentId: string | null, milestoneId: string | null, sprintIds: Array<string>, deadline: string | null, minDate: string | null, effectiveDeadline: string | null, effectiveMinDate: string | null, dueDay: string | null, deadlineSource: InheritSource | null, minDateSource: InheritSource | null, inheritedFields: Array<TaskInheritableField>, cancelled: boolean, position: number, archived: boolean, draft: boolean, draftByCascade: boolean, createdAt: string, updatedAt: string, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, libraryDocumentIds: Array<string>, projectResourceIds: Array<string>, categoryIds: Array<string>, blockingIds: Array<string>, blockedByIds: Array<string>, relatedIds: Array<string>, commentCount: number, trackedSeconds: number, closed: boolean, closedAt: string | null, closeReason: TaskCloseReason | null, githubLinked: boolean, githubUrl: string | null, githubNumber: number | null, importRef: string | null, githubState: GithubTaskState | null, githubSendable: boolean, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, savedCountdownIds: Array<string>, ownHours: unknown, inheritance: Array<{ field: string, state: InheritState, source: InheritSource | null, sourceId: string | null }>, effective: { projectId: string | null, priorityId: string | null, milestoneId: string | null, assigneeIds: Array<string>, beneficiaryIds: Array<string>, beneficiaryRelationIds: Array<string>, slotCondition: unknown, hours: unknown, location: string | null, locationLat: number | null, locationLon: number | null, minDate: string | null, deadline: string | null }, links: Array<{ url: string, label: string }>, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, deadTimes: Array<{ label: string, minutes: number, ringtone: string | null }> } };

export type DuplicateTaskMutationVariables = Exact<{
  id: string | number;
  includeSubtasks: boolean;
}>;


export type DuplicateTaskMutation = { duplicateTask: { id: string, number: number | null } };

export type MoveTaskMutationVariables = Exact<{
  id: string | number;
  beforeId?: string | number | null | undefined;
  parentId?: string | number | null | undefined;
}>;


export type MoveTaskMutation = { moveTask: { id: string } };

export type AddTaskBlockMutationVariables = Exact<{
  blockerId: string | number;
  blockedId: string | number;
}>;


export type AddTaskBlockMutation = { addTaskBlock: boolean };

export type RemoveTaskBlockMutationVariables = Exact<{
  blockerId: string | number;
  blockedId: string | number;
}>;


export type RemoveTaskBlockMutation = { removeTaskBlock: boolean };

export type AddTaskRelationMutationVariables = Exact<{
  taskId: string | number;
  otherId: string | number;
}>;


export type AddTaskRelationMutation = { addTaskRelation: boolean };

export type RemoveTaskRelationMutationVariables = Exact<{
  taskId: string | number;
  otherId: string | number;
}>;


export type RemoveTaskRelationMutation = { removeTaskRelation: boolean };

export type CreateTaskStatusMutationVariables = Exact<{
  input: TaskLabelInput;
}>;


export type CreateTaskStatusMutation = { createTaskStatus: { id: string } };

export type UpdateTaskStatusMutationVariables = Exact<{
  id: string | number;
  input: TaskLabelUpdateInput;
}>;


export type UpdateTaskStatusMutation = { updateTaskStatus: { id: string } };

export type DeleteTaskStatusMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTaskStatusMutation = { deleteTaskStatus: boolean };

export type CreateTaskPriorityMutationVariables = Exact<{
  input: TaskLabelInput;
}>;


export type CreateTaskPriorityMutation = { createTaskPriority: { id: string } };

export type UpdateTaskPriorityMutationVariables = Exact<{
  id: string | number;
  input: TaskLabelUpdateInput;
}>;


export type UpdateTaskPriorityMutation = { updateTaskPriority: { id: string } };

export type DeleteTaskPriorityMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTaskPriorityMutation = { deleteTaskPriority: boolean };

export type CreateTaskTypeMutationVariables = Exact<{
  input: TaskLabelInput;
}>;


export type CreateTaskTypeMutation = { createTaskType: { id: string } };

export type UpdateTaskTypeMutationVariables = Exact<{
  id: string | number;
  input: TaskLabelUpdateInput;
}>;


export type UpdateTaskTypeMutation = { updateTaskType: { id: string } };

export type DeleteTaskTypeMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTaskTypeMutation = { deleteTaskType: boolean };

export type SetTasksClosedMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  closed: boolean;
  reason?: TaskCloseReason | null | undefined;
  restoring?: boolean | null | undefined;
}>;


export type SetTasksClosedMutation = { setTasksClosed: boolean };

export type BulkUpdateTasksMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  changes: BulkTaskInput;
  restoring?: boolean | null | undefined;
}>;


export type BulkUpdateTasksMutation = { bulkUpdateTasks: boolean };

export type BulkTransferTasksMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  projectId?: string | number | null | undefined;
}>;


export type BulkTransferTasksMutation = { bulkTransferTasks: { removedLinks: number, lost: unknown } };

export type UndoTaskTransferMutationVariables = Exact<{
  moves: Array<TaskProjectMoveInput> | TaskProjectMoveInput;
  links: unknown;
}>;


export type UndoTaskTransferMutation = { undoTaskTransfer: boolean };

export type BulkSetTasksArchivedMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  archived: boolean;
}>;


export type BulkSetTasksArchivedMutation = { bulkSetTasksArchived: boolean };

export type BulkDeleteTasksMutationVariables = Exact<{
  ids: Array<string | number> | string | number;
  deleteSubtasks: boolean;
}>;


export type BulkDeleteTasksMutation = { bulkDeleteTasks: boolean };

export type DoableTasksQueryVariables = Exact<{ [key: string]: never; }>;


export type DoableTasksQuery = { doableTasks: Array<{ id: string, reason: TaskWaitReason | null }> };

export type CreateMilestoneMutationVariables = Exact<{
  input: MilestoneInput;
}>;


export type CreateMilestoneMutation = { createMilestone: { id: string } };

export type UpdateMilestoneMutationVariables = Exact<{
  id: string | number;
  input: MilestoneUpdateInput;
}>;


export type UpdateMilestoneMutation = { updateMilestone: { id: string, archived: boolean, projectId: string, label: string, description: string | null, dueDate: string | null, position: number } };

export type DeleteMilestoneMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteMilestoneMutation = { deleteMilestone: boolean };

export type MoveMilestoneMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveMilestoneMutation = { moveMilestone: boolean };

export type CreateSprintMutationVariables = Exact<{
  projectId: string | number;
  input: SprintInput;
}>;


export type CreateSprintMutation = { createSprint: { id: string } };

export type UpdateSprintMutationVariables = Exact<{
  id: string | number;
  input: SprintPatch;
}>;


export type UpdateSprintMutation = { updateSprint: { id: string, archived: boolean, projectId: string, label: string, goal: string | null, startDate: string, endDate: string } };

export type DeleteSprintMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteSprintMutation = { deleteSprint: boolean };

export type TaskImportCheckQueryVariables = Exact<{
  projectId: string | number;
  text: string;
  choices?: Array<TaskImportChoiceInput> | TaskImportChoiceInput | null | undefined;
}>;


export type TaskImportCheckQuery = { taskImportCheck: unknown };

export type ImportTasksMutationVariables = Exact<{
  projectId: string | number;
  text: string;
  choices?: Array<TaskImportChoiceInput> | TaskImportChoiceInput | null | undefined;
}>;


export type ImportTasksMutation = { importTasks: unknown };

export type TimeEntryFieldsFragment = { id: string, projectId: string | null, description: string | null, startedAt: string, endedAt: string | null, pausedAt: string | null, pausedSeconds: number, duration: number | null, taskIds: Array<string>, documentId: string | null, documentNumber: string | null, routines: Array<{ id: string, label: string }>, events: Array<{ eventId: string, occurrenceDate: string | null, label: string }> };

export type TimeEntriesQueryVariables = Exact<{
  projectId?: string | number | null | undefined;
  since?: string | null | undefined;
  until?: string | null | undefined;
}>;


export type TimeEntriesQuery = { timeEntries: Array<{ id: string, projectId: string | null, description: string | null, startedAt: string, endedAt: string | null, pausedAt: string | null, pausedSeconds: number, duration: number | null, taskIds: Array<string>, documentId: string | null, documentNumber: string | null, routines: Array<{ id: string, label: string }>, events: Array<{ eventId: string, occurrenceDate: string | null, label: string }> }> };

export type RunningTimeEntriesQueryVariables = Exact<{ [key: string]: never; }>;


export type RunningTimeEntriesQuery = { runningTimeEntries: Array<{ id: string, projectId: string | null, description: string | null, startedAt: string, endedAt: string | null, pausedAt: string | null, pausedSeconds: number, duration: number | null, taskIds: Array<string>, documentId: string | null, documentNumber: string | null, routines: Array<{ id: string, label: string }>, events: Array<{ eventId: string, occurrenceDate: string | null, label: string }> }> };

export type StartTimerMutationVariables = Exact<{
  input: TimerInput;
}>;


export type StartTimerMutation = { startTimer: { id: string } };

export type SetTimerPausedMutationVariables = Exact<{
  id: string | number;
  paused: boolean;
}>;


export type SetTimerPausedMutation = { setTimerPaused: { id: string } };

export type StopTimerMutationVariables = Exact<{
  id: string | number;
}>;


export type StopTimerMutation = { stopTimer: { id: string, duration: number | null } | null };

export type StopAllTimersMutationVariables = Exact<{ [key: string]: never; }>;


export type StopAllTimersMutation = { stopAllTimers: Array<{ id: string, duration: number | null }> };

export type CreateTimeEntryMutationVariables = Exact<{
  input: TimeEntryInput;
}>;


export type CreateTimeEntryMutation = { createTimeEntry: { id: string } };

export type UpdateTimeEntryMutationVariables = Exact<{
  id: string | number;
  input: TimeEntryUpdateInput;
}>;


export type UpdateTimeEntryMutation = { updateTimeEntry: { id: string, projectId: string | null, description: string | null, startedAt: string, endedAt: string | null, pausedAt: string | null, pausedSeconds: number, duration: number | null, taskIds: Array<string>, documentId: string | null, documentNumber: string | null, routines: Array<{ id: string, label: string }>, events: Array<{ eventId: string, occurrenceDate: string | null, label: string }> } };

export type LostOnDeleteQueryVariables = Exact<{
  taskIds?: Array<string | number> | string | number | null | undefined;
  routineIds?: Array<string | number> | string | number | null | undefined;
  withSubtree?: boolean | null | undefined;
  eventId?: string | number | null | undefined;
  scope?: CalendarEventScope | null | undefined;
  occurrenceDate?: string | null | undefined;
  calendarId?: string | number | null | undefined;
  routineOccurrence?: RoutineOccurrenceGoneInput | null | undefined;
}>;


export type LostOnDeleteQuery = { lostOnDelete: { times: number, comments: number, checklists: number, links: number, shoppingLists: number } };

export type DeleteTimeEntryMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTimeEntryMutation = { deleteTimeEntry: boolean };

export type TreasuryEntryFieldsFragment = { id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> };

export type TreasuryAccountsQueryVariables = Exact<{ [key: string]: never; }>;


export type TreasuryAccountsQuery = { treasuryAccounts: Array<{ id: string, label: string, color: string | null, iconUrl: string | null, openingBalance: number, openingDate: string, archived: boolean, csvMapping: unknown, entryCount: number, collectionCount: number, navBadge: boolean, defaultCollection: boolean, balance: number }> };

export type TreasuryEntriesQueryVariables = Exact<{
  from: string;
  to: string;
  accountId?: string | number | null | undefined;
}>;


export type TreasuryEntriesQuery = { treasuryEntries: Array<{ id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> }> };

export type TreasuryEntryQueryVariables = Exact<{
  id: string | number;
}>;


export type TreasuryEntryQuery = { treasuryEntry: { id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> } | null };

export type ForecastEntriesQueryVariables = Exact<{ [key: string]: never; }>;


export type ForecastEntriesQuery = { forecastEntries: Array<{ id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> }> };

export type TreasuryProjectionQueryVariables = Exact<{
  from: string;
  until: string;
  accountId?: string | number | null | undefined;
  perAccount?: boolean | null | undefined;
}>;


export type TreasuryProjectionQuery = { treasuryProjection: { balance: number, series: Array<{ date: string, balance: number, forecast: boolean }>, accounts: Array<{ accountId: string, balance: number, series: Array<{ date: string, balance: number, forecast: boolean }> }>, items: Array<{ date: string, dueDate: string, label: string, payerName: string | null, amount: number, kind: string, overdue: boolean, entryId: string | null, documentId: string | null, importedDocumentId: string | null, recurringInvoiceId: string | null, occurrenceDate: string | null, accountId: string | null, archived: boolean, cardId: string | null, debitMonth: string | null, debitDoneOn: string | null, draft: boolean, parts: Array<{ amount: number, contextId: string | null }> }> } };

export type TreasuryRelationFieldsFragment = { id: string, archived: boolean, name: string, note: string | null, contributorId: string | null, birthDate: string | null, emails: unknown, phones: unknown, lineCount: number, loanLineCount: number, budgetCount: number, commentCount: number, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> };

export type TreasurySettingsQueryVariables = Exact<{ [key: string]: never; }>;


export type TreasurySettingsQuery = { treasuryCategories: Array<{ treasuryEntryCount: number, treasuryLineCount: number, treasuryBudgetCount: number, id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, parentId: string | null, position: number, forEvents: boolean, forTasks: boolean, forRoutines: boolean, forProjects: boolean, forLists: boolean, forTreasury: boolean, forShopping: boolean }>, treasuryPaymentMethods: Array<{ id: string, archived: boolean, label: string, color: string | null, iconUrl: string | null, position: number, incoming: boolean, outgoing: boolean, entryCount: number }>, treasuryCounterparties: Array<{ id: string, name: string, color: string | null, iconUrl: string | null, position: number, note: string | null, archived: boolean, entryCount: number }>, treasuryMembers: Array<{ id: string, name: string, handle: string, avatarUrl: string | null, isMe: boolean }>, treasuryContexts: Array<{ id: string, scheduleTypeId: string, archived: boolean, label: string, color: string, iconUrl: string | null, position: number, workspaceLabel: string | null, entryCount: number, lineCount: number, budgetCount: number }>, treasuryRelations: Array<{ id: string, archived: boolean, name: string, note: string | null, contributorId: string | null, birthDate: string | null, emails: unknown, phones: unknown, lineCount: number, loanLineCount: number, budgetCount: number, commentCount: number, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> }> };

export type TreasuryEntrySearchQueryVariables = Exact<{
  text: string;
}>;


export type TreasuryEntrySearchQuery = { treasuryEntrySearch: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, recurrence: unknown, archived: boolean, draft: boolean, accountLabel: string, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number }> }> };

export type CreateTreasuryPaymentMethodMutationVariables = Exact<{
  input: TreasuryPaymentMethodInput;
}>;


export type CreateTreasuryPaymentMethodMutation = { createTreasuryPaymentMethod: { id: string } };

export type UpdateTreasuryPaymentMethodMutationVariables = Exact<{
  id: string | number;
  input: TreasuryPaymentMethodPatch;
}>;


export type UpdateTreasuryPaymentMethodMutation = { updateTreasuryPaymentMethod: { id: string } };

export type DeleteTreasuryPaymentMethodMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTreasuryPaymentMethodMutation = { deleteTreasuryPaymentMethod: boolean };

export type CreateTreasuryCounterpartyMutationVariables = Exact<{
  input: TreasuryCounterpartyInput;
}>;


export type CreateTreasuryCounterpartyMutation = { createTreasuryCounterparty: { id: string } };

export type UpdateTreasuryCounterpartyMutationVariables = Exact<{
  id: string | number;
  input: TreasuryCounterpartyPatch;
}>;


export type UpdateTreasuryCounterpartyMutation = { updateTreasuryCounterparty: { id: string } };

export type DeleteTreasuryCounterpartyMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTreasuryCounterpartyMutation = { deleteTreasuryCounterparty: boolean };

export type CreateTreasuryAccountMutationVariables = Exact<{
  input: TreasuryAccountInput;
}>;


export type CreateTreasuryAccountMutation = { createTreasuryAccount: { id: string } };

export type UpdateTreasuryAccountMutationVariables = Exact<{
  id: string | number;
  input: TreasuryAccountPatch;
}>;


export type UpdateTreasuryAccountMutation = { updateTreasuryAccount: { id: string } };

export type DeleteTreasuryAccountMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTreasuryAccountMutation = { deleteTreasuryAccount: boolean };

export type CreateTreasuryEntryMutationVariables = Exact<{
  input: TreasuryEntryInput;
  draft?: boolean | null | undefined;
}>;


export type CreateTreasuryEntryMutation = { createTreasuryEntry: { id: string } };

export type UpdateTreasuryEntryMutationVariables = Exact<{
  id: string | number;
  input: TreasuryEntryPatch;
}>;


export type UpdateTreasuryEntryMutation = { updateTreasuryEntry: { id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> } };

export type AddTreasuryEntryLineMutationVariables = Exact<{
  entryId: string | number;
  input: TreasuryEntryLineInput;
}>;


export type AddTreasuryEntryLineMutation = { addTreasuryEntryLine: { id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> } };

export type DuplicateTreasuryEntryLinesMutationVariables = Exact<{
  lineIds: Array<string | number> | string | number;
}>;


export type DuplicateTreasuryEntryLinesMutation = { duplicateTreasuryEntryLines: { id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> } };

export type UpdateTreasuryEntryLineMutationVariables = Exact<{
  id: string | number;
  input: TreasuryEntryLinePatch;
  lists?: TreasuryEntryLineLists | null | undefined;
}>;


export type UpdateTreasuryEntryLineMutation = { updateTreasuryEntryLine: { id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> } };

export type RemoveTreasuryEntryLineMutationVariables = Exact<{
  id: string | number;
}>;


export type RemoveTreasuryEntryLineMutation = { removeTreasuryEntryLine: { id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> } };

export type PointTreasuryItemsMutationVariables = Exact<{
  entryIds?: Array<string | number> | string | number | null | undefined;
  lineIds?: Array<string | number> | string | number | null | undefined;
  occurrences?: Array<TreasuryPointedOccurrenceInput> | TreasuryPointedOccurrenceInput | null | undefined;
  lineOccurrences?: Array<TreasuryPointedLineOccurrenceInput> | TreasuryPointedLineOccurrenceInput | null | undefined;
  pointed: boolean;
}>;


export type PointTreasuryItemsMutation = { pointTreasuryItems: Array<{ id: string, archived: boolean, draft: boolean, accountId: string, accountLabel: string, status: TreasuryEntryStatus, date: string, valueDate: string, label: string, amount: number, pointed: boolean, pointedOccurrences: Array<string>, categoryIds: Array<string>, contextId: string | null, methodId: string | null, methodLabel: string | null, cardId: string | null, debitMonth: string | null, clientId: string | null, counterpartyId: string | null, payerName: string | null, projectId: string | null, note: string | null, url: string | null, recurrence: unknown, exceptions: unknown, realizedDate: string | null, realizedPartLabel: string | null, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus }>, realizedForecast: { id: string, label: string } | null, realizations: Array<{ id: string, date: string, occurrence: string, lineId: string | null, entryLabel: string, part: TreasuryRealizedPart, partLineId: string | null, partLabel: string | null, partExpected: number | null, partWithRest: boolean }>, lines: Array<{ id: string, label: string | null, mode: TreasuryLineMode, value: number, memberId: string | null, relationId: string | null, loan: boolean, pointed: boolean, pointedOccurrences: Array<string>, date: string | null, categoryIds: Array<string>, contextId: string | null, projectId: string | null, counterpartyId: string | null, url: string | null, realizedDate: string | null, realizedPartLabel: string | null, realizedForecast: { id: string, label: string } | null, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }>, linkedLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, linkedEntries: Array<{ id: string, date: string, label: string, amount: number, status: TreasuryEntryStatus, remainder: number | null }> }>, linkedByLines: Array<{ id: string, entryId: string, entryLabel: string, date: string, label: string | null, amount: number, status: TreasuryEntryStatus }>, allocations: Array<{ id: string, amount: number, documentId: string | null, importedDocumentId: string | null, documentLabel: string }>, documents: Array<{ id: string, source: string, kind: string, label: string, url: string, projectId: string | null, place: string }> }> };

export type DeleteTreasuryEntryMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTreasuryEntryMutation = { deleteTreasuryEntry: boolean };

export type RealizeTreasuryForecastMutationVariables = Exact<{
  id: string | number;
  occurrence: string;
  date: string;
  amount: number;
  intoEntryId?: string | number | null | undefined;
  partLineIds?: Array<string | number> | string | number | null | undefined;
  partRest?: boolean | null | undefined;
}>;


export type RealizeTreasuryForecastMutation = { realizeTreasuryForecast: { id: string } };

export type MoveTreasuryEntriesIntoSplitMutationVariables = Exact<{
  entryIds: Array<string | number> | string | number;
  targetId: string | number;
  copy?: boolean | null | undefined;
}>;


export type MoveTreasuryEntriesIntoSplitMutation = { moveTreasuryEntriesIntoSplit: { id: string, label: string } };

export type TransferTreasuryEntryLinesMutationVariables = Exact<{
  lineIds: Array<string | number> | string | number;
  targetId: string | number;
}>;


export type TransferTreasuryEntryLinesMutation = { transferTreasuryEntryLines: { id: string, label: string } };

export type TransferTreasuryEntryLinesToNewEntryMutationVariables = Exact<{
  lineIds: Array<string | number> | string | number;
  accountId: string | number;
  date: string;
  label: string;
  cardId?: string | number | null | undefined;
  debitMonth?: string | null | undefined;
}>;


export type TransferTreasuryEntryLinesToNewEntryMutation = { transferTreasuryEntryLinesToNewEntry: { id: string, label: string } };

export type GroupTreasuryEntriesMutationVariables = Exact<{
  entryIds: Array<string | number> | string | number;
  accountId: string | number;
  date: string;
  label: string;
  amount: number;
  copy?: boolean | null | undefined;
}>;


export type GroupTreasuryEntriesMutation = { groupTreasuryEntries: { id: string, label: string } };

export type TreasuryCardsQueryVariables = Exact<{ [key: string]: never; }>;


export type TreasuryCardsQuery = { treasuryCards: Array<{ id: string, label: string, color: string | null, iconUrl: string | null, position: number, archived: boolean, accountId: string, methodId: string, debitDay: number, entryCount: number }> };

export type TreasuryCardDebitFieldsFragment = { cardId: string, label: string, accountId: string, month: string, day: string, doneOn: string | null, date: string, status: string, amount: number, archived: boolean, entries: Array<{ id: string }>, occurrences: Array<{ entryId: string, occurrence: string, amount: number, counted: boolean }> };

export type TreasuryCardDebitsQueryVariables = Exact<{
  toMonth: string;
  doneFrom?: string | null | undefined;
  doneTo?: string | null | undefined;
  drafts?: boolean | null | undefined;
}>;


export type TreasuryCardDebitsQuery = { treasuryCardDebits: Array<{ cardId: string, label: string, accountId: string, month: string, day: string, doneOn: string | null, date: string, status: string, amount: number, archived: boolean, entries: Array<{ id: string }>, occurrences: Array<{ entryId: string, occurrence: string, amount: number, counted: boolean }> }> };

export type CreateTreasuryCardMutationVariables = Exact<{
  input: TreasuryCardInput;
}>;


export type CreateTreasuryCardMutation = { createTreasuryCard: { id: string } };

export type UpdateTreasuryCardMutationVariables = Exact<{
  id: string | number;
  input: TreasuryCardPatch;
}>;


export type UpdateTreasuryCardMutation = { updateTreasuryCard: { id: string } };

export type DeleteTreasuryCardMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTreasuryCardMutation = { deleteTreasuryCard: boolean };

export type SetTreasuryCardDebitDoneMutationVariables = Exact<{
  cardId: string | number;
  month: string;
  date?: string | null | undefined;
}>;


export type SetTreasuryCardDebitDoneMutation = { setTreasuryCardDebitDone: { cardId: string } | null };

export type SetTreasuryBadgeAccountMutationVariables = Exact<{
  accountId?: string | number | null | undefined;
}>;


export type SetTreasuryBadgeAccountMutation = { setTreasuryBadgeAccount: string | null };

export type SetDefaultCollectionAccountMutationVariables = Exact<{
  accountId?: string | number | null | undefined;
}>;


export type SetDefaultCollectionAccountMutation = { setDefaultCollectionAccount: string | null };

export type InvoiceTreasuryCategoriesQueryVariables = Exact<{ [key: string]: never; }>;


export type InvoiceTreasuryCategoriesQuery = { invoiceTreasuryCategories: { invoiceCategoryIds: Array<string>, creditNoteCategoryIds: Array<string> } };

export type SetInvoiceTreasuryCategoriesMutationVariables = Exact<{
  invoiceCategoryIds?: Array<string | number> | string | number | null | undefined;
  creditNoteCategoryIds?: Array<string | number> | string | number | null | undefined;
}>;


export type SetInvoiceTreasuryCategoriesMutation = { setInvoiceTreasuryCategories: boolean };

export type AddTreasuryMemberMutationVariables = Exact<{
  contributorId?: string | number | null | undefined;
  name?: string | null | undefined;
  confirmLoss?: boolean | null | undefined;
}>;


export type AddTreasuryMemberMutation = { addTreasuryMember: { id: string } };

export type RemoveTreasuryMemberMutationVariables = Exact<{
  contributorId: string | number;
  confirmLoss?: boolean | null | undefined;
}>;


export type RemoveTreasuryMemberMutation = { removeTreasuryMember: boolean };

export type UpdateTreasuryMemberMutationVariables = Exact<{
  contributorId: string | number;
  input: TreasuryMemberDetailsInput;
  confirmLoss?: boolean | null | undefined;
}>;


export type UpdateTreasuryMemberMutation = { updateTreasuryMember: { id: string, archived: boolean, name: string, handle: string, avatarUrl: string | null, isMe: boolean, projectIds: Array<string>, link: ContributorLinkKind, relationId: string | null, contactId: string | null, linkName: string | null, birthDate: string | null, emails: unknown, phones: unknown, keptDetails: unknown, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> } };

export type CreateTreasuryRelationMutationVariables = Exact<{
  input: TreasuryRelationInput;
  confirmLoss?: boolean | null | undefined;
}>;


export type CreateTreasuryRelationMutation = { createTreasuryRelation: { id: string } };

export type UpdateTreasuryRelationMutationVariables = Exact<{
  id: string | number;
  input: TreasuryRelationPatch;
  confirmLoss?: boolean | null | undefined;
}>;


export type UpdateTreasuryRelationMutation = { updateTreasuryRelation: { id: string, archived: boolean, name: string, note: string | null, contributorId: string | null, birthDate: string | null, emails: unknown, phones: unknown, lineCount: number, loanLineCount: number, budgetCount: number, commentCount: number, birthdayReminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> } };

export type DeleteTreasuryRelationMutationVariables = Exact<{
  id: string | number;
  confirmLoss?: boolean | null | undefined;
}>;


export type DeleteTreasuryRelationMutation = { deleteTreasuryRelation: boolean };

export type TurnTreasuryMemberIntoRelationMutationVariables = Exact<{
  contributorId: string | number;
  confirmLoss?: boolean | null | undefined;
}>;


export type TurnTreasuryMemberIntoRelationMutation = { turnTreasuryMemberIntoRelation: { id: string } };

export type TurnTreasuryRelationIntoMemberMutationVariables = Exact<{
  id: string | number;
  confirmLoss?: boolean | null | undefined;
}>;


export type TurnTreasuryRelationIntoMemberMutation = { turnTreasuryRelationIntoMember: { id: string } };

export type SaveTreasuryContextMutationVariables = Exact<{
  id?: string | number | null | undefined;
  input: LabelColorInput;
}>;


export type SaveTreasuryContextMutation = { saveTreasuryContext: { id: string } };

export type TreasuryBudgetFieldsFragment = { id: string, archived: boolean, draft: boolean, month: string, memberId: string | null, relationId: string | null, contextId: string | null, categoryIds: Array<string>, amount: number, repeatEvery: number | null, repeatUntil: string | null };

export type TreasuryBudgetsQueryVariables = Exact<{
  from: string;
  to: string;
}>;


export type TreasuryBudgetsQuery = { treasuryBudgets: Array<{ id: string, archived: boolean, draft: boolean, month: string, memberId: string | null, relationId: string | null, contextId: string | null, categoryIds: Array<string>, amount: number, repeatEvery: number | null, repeatUntil: string | null }>, treasuryBudgetReport: Array<{ month: string, memberId: string | null, relationId: string | null, contextId: string | null, categoryIds: Array<string>, budget: number, actual: number, forecast: number, budgeted: boolean }> };

export type CreateTreasuryBudgetMutationVariables = Exact<{
  input: TreasuryBudgetInput;
  draft?: boolean | null | undefined;
}>;


export type CreateTreasuryBudgetMutation = { createTreasuryBudget: { id: string, archived: boolean, draft: boolean, month: string, memberId: string | null, relationId: string | null, contextId: string | null, categoryIds: Array<string>, amount: number, repeatEvery: number | null, repeatUntil: string | null } };

export type UpdateTreasuryBudgetMutationVariables = Exact<{
  id: string | number;
  input: TreasuryBudgetPatch;
}>;


export type UpdateTreasuryBudgetMutation = { updateTreasuryBudget: { id: string, archived: boolean, draft: boolean, month: string, memberId: string | null, relationId: string | null, contextId: string | null, categoryIds: Array<string>, amount: number, repeatEvery: number | null, repeatUntil: string | null } };

export type DeleteTreasuryBudgetMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteTreasuryBudgetMutation = { deleteTreasuryBudget: boolean };

export type TreasuryBudgetChartQueryVariables = Exact<{
  from?: string | null | undefined;
  to: string;
}>;


export type TreasuryBudgetChartQuery = { treasuryBudgetChart: Array<{ kind: TreasuryBudgetChartKind, month: string, memberId: string | null, relationId: string | null, contextId: string | null, categoryIds: Array<string>, direction: TreasuryDirection, budget: number, actual: number, forecast: number }> };

export type TreasuryLoansQueryVariables = Exact<{
  until: string;
}>;


export type TreasuryLoansQuery = { treasuryLoans: Array<{ relationId: string, balance: number, forecastBalance: number, totalBalance: number, out: number, in: number, items: Array<{ lineId: string, entryId: string, status: TreasuryEntryStatus, date: string, label: string, amount: number }> }> };

export type ImportTreasuryStatementMutationVariables = Exact<{
  accountId: string | number;
  mapping?: unknown;
  rows: Array<TreasuryStatementRowInput> | TreasuryStatementRowInput;
}>;


export type ImportTreasuryStatementMutation = { importTreasuryStatement: unknown };

export type WorkspacesQueryVariables = Exact<{ [key: string]: never; }>;


export type WorkspacesQuery = { currentWorkspaceId: string, workspaces: Array<{ id: string, label: string, kind: WorkspaceKind, position: number, notifyElsewhere: Array<NotificationSource>, weekStart: number, weekEnd: number }> };

export type CreateWorkspaceMutationVariables = Exact<{
  input: WorkspaceInput;
}>;


export type CreateWorkspaceMutation = { createWorkspace: { id: string } };

export type PersonalSwitchLossesQueryVariables = Exact<{
  id: string | number;
}>;


export type PersonalSwitchLossesQuery = { personalSwitchLosses: { dashboards: number, charts: number, trimmedCharts: number } };

export type UpdateWorkspaceMutationVariables = Exact<{
  id: string | number;
  input: WorkspacePatch;
}>;


export type UpdateWorkspaceMutation = { updateWorkspace: { id: string } };

export type SetWorkspaceNotificationsMutationVariables = Exact<{
  id: string | number;
  sources: Array<NotificationSource> | NotificationSource;
}>;


export type SetWorkspaceNotificationsMutation = { setWorkspaceNotifications: { id: string } };

export type SetWorkspaceWeekMutationVariables = Exact<{
  id: string | number;
  start: number;
  end: number;
}>;


export type SetWorkspaceWeekMutation = { setWorkspaceWeek: { id: string } };

export type MoveWorkspaceMutationVariables = Exact<{
  id: string | number;
  index: number;
}>;


export type MoveWorkspaceMutation = { moveWorkspace: boolean };

export type DeleteWorkspaceMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteWorkspaceMutation = { deleteWorkspace: boolean };

export type ElsewhereAlarmsQueryVariables = Exact<{ [key: string]: never; }>;


export type ElsewhereAlarmsQuery = { alarms: Array<{ id: string, label: string, note: string | null, type: AlarmType, startDate: string | null, time: string | null, recurrence: unknown, exceptions: unknown, minutes: number | null, projectId: string | null, taskId: string | null, enabled: boolean, lastFiredAt: string | null, createdAt: string, task: { id: string, number: number | null, label: string, projectId: string | null } | null, project: { id: string, label: string } | null }>, projects: Array<{ id: string, label: string, parentId: string | null }>, runningTimeEntries: Array<{ id: string, projectId: string | null, taskIds: Array<string>, startedAt: string, endedAt: string | null, pausedAt: string | null, pausedSeconds: number, duration: number | null }> };

export type ElsewhereRemindersQueryVariables = Exact<{ [key: string]: never; }>;


export type ElsewhereRemindersQuery = { tasks: Array<{ id: string, number: number | null, label: string, projectId: string | null, closed: boolean, archived: boolean, draft: boolean, startDate: string | null, effectiveMinDate: string | null, effectiveDeadline: string | null, effective: { hours: unknown }, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> }>, routines: Array<{ id: string, label: string, archived: boolean, draft: boolean, location: string | null, currentDate: string | null, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }>, reminderOccurrences: Array<{ date: string, dueDate: string, day: string, firstDay: string | null, slots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }>, openingSlots: Array<{ slot: number, fromTime: string | null, dueTime: string | null, endDays: number | null }> }>, slots: Array<{ index: number, fromTime: string | null, dueTime: string | null, optional: boolean, done: boolean, doneAt: string | null, windows: unknown, possible: boolean, endDays: number | null, endTime: string | null, duration: number | null, at: string | null, windowsOn: string | null }> }>, workSchedules: Array<{ id: string, archived: boolean, label: string, startDate: string, endDate: string | null, typeId: string | null, ephemeris: boolean, cases: unknown, exceptions: unknown, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> }>, birthdays: Array<{ id: string, name: string, birthDate: string, reminders: Array<{ before: number | null, at: string | null, days: number | null, anchor: string, ringtone: string | null }> }> };

export type ElsewhereMarkAlarmFiredMutationVariables = Exact<{
  id: string | number;
  at: string;
}>;


export type ElsewhereMarkAlarmFiredMutation = { markAlarmFired: boolean };

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const CatalogItemFieldsFragmentDoc = new TypedDocumentString(`
    fragment CatalogItemFields on CatalogItem {
  id
  kind
  label
  description
  unit
  unitPrice
  vatRate
  archived
}
    `, {"fragmentName":"CatalogItemFields"}) as unknown as TypedDocumentString<CatalogItemFieldsFragment, unknown>;
export const AccountingDocumentListFieldsFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"AccountingDocumentListFields"}) as unknown as TypedDocumentString<AccountingDocumentListFieldsFragment, unknown>;
export const AccountingDocumentFieldsFragmentDoc = new TypedDocumentString(`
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
}`, {"fragmentName":"AccountingDocumentFields"}) as unknown as TypedDocumentString<AccountingDocumentFieldsFragment, unknown>;
export const RecurringInvoiceFieldsFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"RecurringInvoiceFields"}) as unknown as TypedDocumentString<RecurringInvoiceFieldsFragment, unknown>;
export const ImportedDocumentFieldsFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"ImportedDocumentFields"}) as unknown as TypedDocumentString<ImportedDocumentFieldsFragment, unknown>;
export const CompanyProfileFieldsFragmentDoc = new TypedDocumentString(`
    fragment CompanyProfileFields on CompanyProfile {
  name
  contact
  legalForm
  capital
  registration
  siren
  siret
  activityCode
  vatNumber
  vatApplicable
  vatExemptionText
  address
  email
  phone
  website
  logoUrl
  bankName
  accountHolder
  iban
  bic
  paymentTerms
  paymentDays
  paymentMethods
  lateInterest
  otherMentions
  referenceLabel
  quoteValidityDays
}
    `, {"fragmentName":"CompanyProfileFields"}) as unknown as TypedDocumentString<CompanyProfileFieldsFragment, unknown>;
export const ClientServiceFieldsFragmentDoc = new TypedDocumentString(`
    fragment ClientServiceFields on ClientService {
  id
  label
  address
  email
  phones
}
    `, {"fragmentName":"ClientServiceFields"}) as unknown as TypedDocumentString<ClientServiceFieldsFragment, unknown>;
export const ClientContactFieldsFragmentDoc = new TypedDocumentString(`
    fragment ClientContactFields on ClientContact {
  id
  serviceId
  firstName
  lastName
  email
  jobTitle
  phones
  archived
}
    `, {"fragmentName":"ClientContactFields"}) as unknown as TypedDocumentString<ClientContactFieldsFragment, unknown>;
export const ClientDetailsFieldsFragmentDoc = new TypedDocumentString(`
    fragment ClientDetailsFields on Client {
  id
  name
  archived
  kind
  firstName
  lastName
  address
  email
  phones
  website
  vatNumber
  siren
  siret
  activityCode
}
    `, {"fragmentName":"ClientDetailsFields"}) as unknown as TypedDocumentString<ClientDetailsFieldsFragment, unknown>;
export const AlarmRingFieldsFragmentDoc = new TypedDocumentString(`
    fragment AlarmRingFields on AlarmRing {
  id
  key
  workspaceId
  title
  lines
  path
  linkLabel
  ringtone
  dueAt
  ringingSince
  nextAt
  stoppedAt
}
    `, {"fragmentName":"AlarmRingFields"}) as unknown as TypedDocumentString<AlarmRingFieldsFragment, unknown>;
export const AlarmFieldsFragmentDoc = new TypedDocumentString(`
    fragment AlarmFields on Alarm {
  id
  label
  note
  type
  startDate
  time
  recurrence
  exceptions
  minutes
  projectId
  taskId
  enabled
  lastFiredAt
  createdAt
}
    `, {"fragmentName":"AlarmFields"}) as unknown as TypedDocumentString<AlarmFieldsFragment, unknown>;
export const AccountUserFragmentDoc = new TypedDocumentString(`
    fragment AccountUser on User {
  id
  username
  email
  pendingEmail
  contributorId
  ringSettings {
    ringMinutes
    loop
    repeatMinutes
    ringtone
    outside
  }
}
    `, {"fragmentName":"AccountUser"}) as unknown as TypedDocumentString<AccountUserFragment, unknown>;
export const ReminderFieldsFragmentDoc = new TypedDocumentString(`
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
    `, {"fragmentName":"ReminderFields"}) as unknown as TypedDocumentString<ReminderFieldsFragment, unknown>;
export const CalendarEventOccurrenceFieldsFragmentDoc = new TypedDocumentString(`
    fragment CalendarEventOccurrenceFields on CalendarEventOccurrence {
  key
  eventId
  occurrenceDate
  modified
  label
  description
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  allDay
  startDate
  startTime
  endDate
  endTime
  start
  end
  recurrence
  seriesStartDate
  seriesHours {
    startTime
    endTime
    weekdayHours {
      weekdays
      startTime
      endTime
    }
  }
  reminders {
    ...ReminderFields
  }
  travelBefore
  travelAfter
  projectId
  calendarId
  busy
  archived
  contributorIds
  relationIds
  beneficiaryIds
  beneficiaryRelationIds
  categoryIds
  taskIds
  libraryDocumentIds
  projectResourceIds
  savedCountdownIds
  routineLinks {
    routineId
    date
    shownDate
  }
  calledOff
  reason
  postponedFrom {
    eventId
    date
    label
  }
  postponedTo {
    eventId
    label
    startDate
    startTime
  }
  trackedSeconds
  lastShownDate
  firstShownDate
  series {
    label
    description
    location
    locationLat
    locationLon
    links {
      url
      label
    }
    allDay
    startDate
    endDate
    travelBefore
    travelAfter
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}`, {"fragmentName":"CalendarEventOccurrenceFields"}) as unknown as TypedDocumentString<CalendarEventOccurrenceFieldsFragment, unknown>;
export const WorkScheduleFieldsFragmentDoc = new TypedDocumentString(`
    fragment WorkScheduleFields on WorkSchedule {
  id
  archived
  label
  startDate
  endDate
  typeId
  ephemeris
  unavailable
  cases
  exceptions
  reminders {
    ...ReminderFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}`, {"fragmentName":"WorkScheduleFields"}) as unknown as TypedDocumentString<WorkScheduleFieldsFragment, unknown>;
export const CountdownFieldsFragmentDoc = new TypedDocumentString(`
    fragment CountdownFields on Countdown {
  id
  label
  durationSeconds
  endsAt
  remainingSeconds
  ringtone
  workspaceId
  taskId
  routineId
  eventId
  listId
  occurrenceDate
  subject
  path
  linkLabel
  createdAt
}
    `, {"fragmentName":"CountdownFields"}) as unknown as TypedDocumentString<CountdownFieldsFragment, unknown>;
export const SavedCountdownFieldsFragmentDoc = new TypedDocumentString(`
    fragment SavedCountdownFields on SavedCountdown {
  id
  label
  color
  iconUrl
  position
  archived
  minutes
  ringtone
}
    `, {"fragmentName":"SavedCountdownFields"}) as unknown as TypedDocumentString<SavedCountdownFieldsFragment, unknown>;
export const DashboardChartFieldsFragmentDoc = new TypedDocumentString(`
    fragment DashboardChartFields on DashboardChart {
  id
  dashboardId
  label
  config
  wide
  position
}
    `, {"fragmentName":"DashboardChartFields"}) as unknown as TypedDocumentString<DashboardChartFieldsFragment, unknown>;
export const GithubLinkFieldsFragmentDoc = new TypedDocumentString(`
    fragment GithubLinkFields on GithubProjectLink {
  id
  projectId
  url
  label
  statusFieldId
  priorityFieldId
  iterationFieldId
  startFieldId
  endFieldId
  effortFieldId
  deadlineFieldId
  timeSpentFieldId
  typeSource
  typeFieldId
  statusOptions
  priorityOptions
  typeOptions
  syncAssignees
  syncLabels
  repositoryName
  pushExisting
  writeIterations
  iterationWriteRefusal
  enabled
  lastSyncAt
  lastSyncError
  lastSyncSummary
  iterationWriteError
  linkedTaskCount
}
    `, {"fragmentName":"GithubLinkFields"}) as unknown as TypedDocumentString<GithubLinkFieldsFragment, unknown>;
export const MailAccountFieldsFragmentDoc = new TypedDocumentString(`
    fragment MailAccountFields on MailAccount {
  id
  archived
  label
  email
  displayName
  imapHost
  imapPort
  imapSecure
  imapUser
  smtpHost
  smtpPort
  smtpSecure
  smtpUser
  saveSent
  signature
}
    `, {"fragmentName":"MailAccountFields"}) as unknown as TypedDocumentString<MailAccountFieldsFragment, unknown>;
export const MailViewFieldsFragmentDoc = new TypedDocumentString(`
    fragment MailViewFields on MailView {
  accountId
  folder
  uid
  labelIds
  done
  messageId
  inReplyTo
  references
  subject
  from {
    name
    address
  }
  to {
    name
    address
  }
  cc {
    name
    address
  }
  replyTo {
    name
    address
  }
  date
  html
  text
  attachments {
    index
    filename
    contentType
    size
    inline
  }
  linkedProjectIds
}
    `, {"fragmentName":"MailViewFields"}) as unknown as TypedDocumentString<MailViewFieldsFragment, unknown>;
export const LinkedMailFieldsFragmentDoc = new TypedDocumentString(`
    fragment LinkedMailFields on LinkedMail {
  id
  projectId
  accountId
  messageId
  inReplyTo
  references
  subject
  from {
    name
    address
  }
  to {
    name
    address
  }
  cc {
    name
    address
  }
  date
  html
  text
  sent
  attachments {
    id
    filename
    size
    inline
    url
  }
}
    `, {"fragmentName":"LinkedMailFields"}) as unknown as TypedDocumentString<LinkedMailFieldsFragment, unknown>;
export const MailLabelFieldsFragmentDoc = new TypedDocumentString(`
    fragment MailLabelFields on MailLabel {
  id
  archived
  label
  color
  iconUrl
  position
}
    `, {"fragmentName":"MailLabelFields"}) as unknown as TypedDocumentString<MailLabelFieldsFragment, unknown>;
export const MailSearchFieldsFragmentDoc = new TypedDocumentString(`
    fragment MailSearchFields on MailSearch {
  id
  label
  criteria
  position
}
    `, {"fragmentName":"MailSearchFields"}) as unknown as TypedDocumentString<MailSearchFieldsFragment, unknown>;
export const MyDaySettingsFieldsFragmentDoc = new TypedDocumentString(`
    fragment MyDaySettingsFields on MyDaySettings {
  tasks
  routines
  schedules
  deliveries
  hiddenCalendarIds
  hiddenScheduleIds
  filters
  blockFields
}
    `, {"fragmentName":"MyDaySettingsFields"}) as unknown as TypedDocumentString<MyDaySettingsFieldsFragment, unknown>;
export const ContributorFieldsFragmentDoc = new TypedDocumentString(`
    fragment ContributorFields on Contributor {
  id
  archived
  name
  handle
  avatarUrl
  isMe
  projectIds
  link
  relationId
  contactId
  linkName
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  keptDetails
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}`, {"fragmentName":"ContributorFields"}) as unknown as TypedDocumentString<ContributorFieldsFragment, unknown>;
export const ClientFieldsFragmentDoc = new TypedDocumentString(`
    fragment ClientFields on Client {
  id
  name
  iconUrl
  color
  position
  favorite
  archived
}
    `, {"fragmentName":"ClientFields"}) as unknown as TypedDocumentString<ClientFieldsFragment, unknown>;
export const ProjectStatusFieldsFragmentDoc = new TypedDocumentString(`
    fragment ProjectStatusFields on ProjectStatus {
  id
  archived
  label
  color
  iconUrl
  position
}
    `, {"fragmentName":"ProjectStatusFields"}) as unknown as TypedDocumentString<ProjectStatusFieldsFragment, unknown>;
export const CategoryFieldsFragmentDoc = new TypedDocumentString(`
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
    `, {"fragmentName":"CategoryFields"}) as unknown as TypedDocumentString<CategoryFieldsFragment, unknown>;
export const ProjectFieldsFragmentDoc = new TypedDocumentString(`
    fragment ProjectFields on Project {
  id
  label
  clientId
  parentId
  iconUrl
  description
  statusId
  startDate
  endDate
  color
  position
  favorite
  archived
  categories {
    ...CategoryFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}`, {"fragmentName":"ProjectFields"}) as unknown as TypedDocumentString<ProjectFieldsFragment, unknown>;
export const ProjectLossesFieldsFragmentDoc = new TypedDocumentString(`
    fragment ProjectLossesFields on ProjectLosses {
  milestones
  sprints
  githubLinks
  views
  dashboards
  resources
  mails
  mailSearches
  times
  comments
  tasks
  keptTimes
  routines
  events
  alarms
  lists
  shoppingLists
  shoppingOrders
  documents
  treasuryEntries
  scheduledMails
}
    `, {"fragmentName":"ProjectLossesFields"}) as unknown as TypedDocumentString<ProjectLossesFieldsFragment, unknown>;
export const DeadTimeFieldsFragmentDoc = new TypedDocumentString(`
    fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
    `, {"fragmentName":"DeadTimeFields"}) as unknown as TypedDocumentString<DeadTimeFieldsFragment, unknown>;
export const OccurrenceSlotFieldsFragmentDoc = new TypedDocumentString(`
    fragment OccurrenceSlotFields on RoutineSlot {
  index
  fromTime
  dueTime
  optional
  done
  doneAt
  windows
  possible
  endDays
  endTime
  duration
  at
  windowsOn
}
    `, {"fragmentName":"OccurrenceSlotFields"}) as unknown as TypedDocumentString<OccurrenceSlotFieldsFragment, unknown>;
export const FieldOriginFieldsFragmentDoc = new TypedDocumentString(`
    fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}
    `, {"fragmentName":"FieldOriginFields"}) as unknown as TypedDocumentString<FieldOriginFieldsFragment, unknown>;
export const RoutineFieldsFragmentDoc = new TypedDocumentString(`
    fragment RoutineFields on Routine {
  id
  label
  description
  categoryIds
  priorityId
  typeId
  parentId
  startDate
  recurrence
  fromTime
  dueTime
  slotCondition
  moments
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
  reminderOccurrences {
    date
    dueDate
    day
    firstDay
    slots {
      slot
      fromTime
      dueTime
      endDays
    }
    openingSlots {
      slot
      fromTime
      dueTime
      endDays
    }
  }
  cases
  exceptions
  done
  hasSubRoutines
  slots {
    ...OccurrenceSlotFields
  }
  windowFrom
  windowTo
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  travelBefore
  travelAfter
  projectId
  position
  archived
  draft
  draftByCascade
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  requiredIds
  relatedIds
  currentDate
  currentDueDate
  currentLateFrom
  currentRuleDueDate
  firstDate
  nextDate
  nextDueDate
  nextRuleDueDate
  doneDates
  lastDoneAt
  trackedSeconds
  opensOn
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    categoryIds
    priorityId
    slotCondition
    opensOn
    location
    locationLat
    locationLon
    startDate
    recurrence
    cases
    moments
    exceptions
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment OccurrenceSlotFields on RoutineSlot {
  index
  fromTime
  dueTime
  optional
  done
  doneAt
  windows
  possible
  endDays
  endTime
  duration
  at
  windowsOn
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}`, {"fragmentName":"RoutineFields"}) as unknown as TypedDocumentString<RoutineFieldsFragment, unknown>;
export const ShoppingProductFieldsFragmentDoc = new TypedDocumentString(`
    fragment ShoppingProductFields on ShoppingProduct {
  id
  archived
  label
  categoryId
  storeId
  url
  note
  unitId
  unit
  unitPrice
  perishable
  storageId
  renewal
  missing
  stockThreshold
  lastPurchasedAt
  lastPrice
  memberIds
  relationIds
  stockTracked
  consumable
  autoStock
  stockLocationId
  updatedAt
}
    `, {"fragmentName":"ShoppingProductFields"}) as unknown as TypedDocumentString<ShoppingProductFieldsFragment, unknown>;
export const ShoppingItemFieldsFragmentDoc = new TypedDocumentString(`
    fragment ShoppingItemFields on ShoppingItem {
  id
  shoppingListId
  orderId
  productId
  label
  categoryId
  storeId
  url
  note
  quantity
  unitId
  unit
  unitPrice
  perishable
  storageId
  expiresAt
  purchasedAt
  optional
  deliveryId
  missingFromDelivery
  replacementId
  returnedAt
  returnedQuantity
  refundEntryId
  refundEntry {
    id
    date
    label
    amount
  }
  listSources {
    id
    listId
    label
    quantity
    needed
  }
  covered
  typedQuantity
  computedQuantity
  position
  memberIds
  relationIds
}
    `, {"fragmentName":"ShoppingItemFields"}) as unknown as TypedDocumentString<ShoppingItemFieldsFragment, unknown>;
export const ShoppingDeliveryFieldsFragmentDoc = new TypedDocumentString(`
    fragment ShoppingDeliveryFields on ShoppingDelivery {
  id
  orderId
  label
  trackingUrl
  pickup
  windowFrom
  windowTo
  address
  lat
  lon
  receivedAt
  position
}
    `, {"fragmentName":"ShoppingDeliveryFields"}) as unknown as TypedDocumentString<ShoppingDeliveryFieldsFragment, unknown>;
export const ShoppingPaidEntryFieldsFragmentDoc = new TypedDocumentString(`
    fragment ShoppingPaidEntryFields on TreasuryEntry {
  id
  date
  label
  amount
}
    `, {"fragmentName":"ShoppingPaidEntryFields"}) as unknown as TypedDocumentString<ShoppingPaidEntryFieldsFragment, unknown>;
export const ShoppingOrderFieldsFragmentDoc = new TypedDocumentString(`
    fragment ShoppingOrderFields on ShoppingOrder {
  id
  label
  shoppingListId
  storeId
  date
  number
  url
  projectId
  entryId
  entry {
    ...ShoppingPaidEntryFields
  }
  entryShared
  archived
  createdAt
}
    fragment ShoppingPaidEntryFields on TreasuryEntry {
  id
  date
  label
  amount
}`, {"fragmentName":"ShoppingOrderFields"}) as unknown as TypedDocumentString<ShoppingOrderFieldsFragment, unknown>;
export const TaskAutomationFieldsFragmentDoc = new TypedDocumentString(`
    fragment TaskAutomationFields on TaskAutomation {
  id
  label
  color
  iconUrl
  position
  archived
  enabled
  trigger
  condition
  actions
}
    `, {"fragmentName":"TaskAutomationFields"}) as unknown as TypedDocumentString<TaskAutomationFieldsFragment, unknown>;
export const SprintFieldsFragmentDoc = new TypedDocumentString(`
    fragment SprintFields on Sprint {
  id
  archived
  projectId
  label
  goal
  startDate
  endDate
}
    `, {"fragmentName":"SprintFields"}) as unknown as TypedDocumentString<SprintFieldsFragment, unknown>;
export const MilestoneFieldsFragmentDoc = new TypedDocumentString(`
    fragment MilestoneFields on Milestone {
  id
  archived
  projectId
  label
  description
  dueDate
  position
}
    `, {"fragmentName":"MilestoneFields"}) as unknown as TypedDocumentString<MilestoneFieldsFragment, unknown>;
export const TaskLabelFieldsFragmentDoc = new TypedDocumentString(`
    fragment TaskLabelFields on TaskStatus {
  id
  archived
  label
  color
  iconUrl
  position
}
    `, {"fragmentName":"TaskLabelFields"}) as unknown as TypedDocumentString<TaskLabelFieldsFragment, unknown>;
export const TaskFieldsFragmentDoc = new TypedDocumentString(`
    fragment TaskFields on Task {
  id
  number
  label
  description
  projectId
  statusId
  priorityId
  typeId
  effort
  duration
  startDate
  endDate
  parentId
  milestoneId
  sprintIds
  deadline
  minDate
  effectiveDeadline
  effectiveMinDate
  dueDay
  deadlineSource
  minDateSource
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    priorityId
    milestoneId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    slotCondition
    hours
    location
    locationLat
    locationLon
    minDate
    deadline
  }
  cancelled
  position
  archived
  draft
  draftByCascade
  createdAt
  updatedAt
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  categoryIds
  blockingIds
  blockedByIds
  relatedIds
  commentCount
  trackedSeconds
  closed
  closedAt
  closeReason
  githubLinked
  githubUrl
  githubNumber
  importRef
  githubState
  githubSendable
  slotCondition
  hours
  ownHours: hours
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}`, {"fragmentName":"TaskFields"}) as unknown as TypedDocumentString<TaskFieldsFragment, unknown>;
export const TimeEntryFieldsFragmentDoc = new TypedDocumentString(`
    fragment TimeEntryFields on TimeEntry {
  id
  projectId
  routines {
    id
    label
  }
  description
  startedAt
  endedAt
  pausedAt
  pausedSeconds
  duration
  taskIds
  documentId
  documentNumber
  events {
    eventId
    occurrenceDate
    label
  }
}
    `, {"fragmentName":"TimeEntryFields"}) as unknown as TypedDocumentString<TimeEntryFieldsFragment, unknown>;
export const LinkedDocumentFieldsFragmentDoc = new TypedDocumentString(`
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
    `, {"fragmentName":"LinkedDocumentFields"}) as unknown as TypedDocumentString<LinkedDocumentFieldsFragment, unknown>;
export const TreasuryEntryFieldsFragmentDoc = new TypedDocumentString(`
    fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}`, {"fragmentName":"TreasuryEntryFields"}) as unknown as TypedDocumentString<TreasuryEntryFieldsFragment, unknown>;
export const TreasuryRelationFieldsFragmentDoc = new TypedDocumentString(`
    fragment TreasuryRelationFields on TreasuryRelation {
  id
  archived
  name
  note
  contributorId
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  lineCount
  loanLineCount
  budgetCount
  commentCount
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}`, {"fragmentName":"TreasuryRelationFields"}) as unknown as TypedDocumentString<TreasuryRelationFieldsFragment, unknown>;
export const TreasuryCardDebitFieldsFragmentDoc = new TypedDocumentString(`
    fragment TreasuryCardDebitFields on TreasuryCardDebit {
  cardId
  label
  accountId
  month
  day
  doneOn
  date
  status
  amount
  archived
  entries {
    id
  }
  occurrences {
    entryId
    occurrence
    amount
    counted
  }
}
    `, {"fragmentName":"TreasuryCardDebitFields"}) as unknown as TypedDocumentString<TreasuryCardDebitFieldsFragment, unknown>;
export const TreasuryBudgetFieldsFragmentDoc = new TypedDocumentString(`
    fragment TreasuryBudgetFields on TreasuryBudget {
  id
  archived
  draft
  month
  memberId
  relationId
  contextId
  categoryIds
  amount
  repeatEvery
  repeatUntil
}
    `, {"fragmentName":"TreasuryBudgetFields"}) as unknown as TypedDocumentString<TreasuryBudgetFieldsFragment, unknown>;
export const SetArchivedDocument = new TypedDocumentString(`
    mutation SetArchived($kind: ArchivableKind!, $ids: [ID!]!, $archived: Boolean!, $confirmLoss: Boolean) {
  setArchived(
    kind: $kind
    ids: $ids
    archived: $archived
    confirmLoss: $confirmLoss
  )
}
    `) as unknown as TypedDocumentString<SetArchivedMutation, SetArchivedMutationVariables>;
export const SetDraftDocument = new TypedDocumentString(`
    mutation SetDraft($kind: DraftableKind!, $ids: [ID!]!, $draft: Boolean!, $ownDrafts: [ID!], $leaveRefused: Boolean) {
  setDraft(
    kind: $kind
    ids: $ids
    draft: $draft
    ownDrafts: $ownDrafts
    leaveRefused: $leaveRefused
  ) {
    left {
      id
      message
    }
  }
}
    `) as unknown as TypedDocumentString<SetDraftMutation, SetDraftMutationVariables>;
export const DraftRefusalDocument = new TypedDocumentString(`
    query DraftRefusal($kind: DraftableKind!, $id: ID!) {
  draftRefusal(kind: $kind, id: $id)
}
    `) as unknown as TypedDocumentString<DraftRefusalQuery, DraftRefusalQueryVariables>;
export const TaskViewsDocument = new TypedDocumentString(`
    query TaskViews($projectId: ID, $kind: ViewKind, $tableKey: String) {
  taskViews(projectId: $projectId, kind: $kind, tableKey: $tableKey) {
    id
    label
    config
    isDefault
    position
  }
}
    `) as unknown as TypedDocumentString<TaskViewsQuery, TaskViewsQueryVariables>;
export const CreateTaskViewDocument = new TypedDocumentString(`
    mutation CreateTaskView($input: TaskViewInput!) {
  createTaskView(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTaskViewMutation, CreateTaskViewMutationVariables>;
export const UpdateTaskViewDocument = new TypedDocumentString(`
    mutation UpdateTaskView($id: ID!, $input: TaskViewUpdateInput!) {
  updateTaskView(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTaskViewMutation, UpdateTaskViewMutationVariables>;
export const DuplicateTaskViewDocument = new TypedDocumentString(`
    mutation DuplicateTaskView($id: ID!, $label: String!) {
  duplicateTaskView(id: $id, label: $label) {
    id
  }
}
    `) as unknown as TypedDocumentString<DuplicateTaskViewMutation, DuplicateTaskViewMutationVariables>;
export const DeleteTaskViewDocument = new TypedDocumentString(`
    mutation DeleteTaskView($id: ID!) {
  deleteTaskView(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTaskViewMutation, DeleteTaskViewMutationVariables>;
export const SetDefaultTaskViewDocument = new TypedDocumentString(`
    mutation SetDefaultTaskView($id: ID!) {
  setDefaultTaskView(id: $id)
}
    `) as unknown as TypedDocumentString<SetDefaultTaskViewMutation, SetDefaultTaskViewMutationVariables>;
export const MoveTaskViewDocument = new TypedDocumentString(`
    mutation MoveTaskView($id: ID!, $index: Int!) {
  moveTaskView(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveTaskViewMutation, MoveTaskViewMutationVariables>;
export const TableColumnDefaultsDocument = new TypedDocumentString(`
    query TableColumnDefaults($tableKey: String!) {
  tableColumnDefaults(tableKey: $tableKey) {
    columnOrder
    hiddenColumns
    pinnedColumns
    treeColumn
  }
}
    `) as unknown as TypedDocumentString<TableColumnDefaultsQuery, TableColumnDefaultsQueryVariables>;
export const SetTableColumnDefaultsDocument = new TypedDocumentString(`
    mutation SetTableColumnDefaults($tableKey: String!, $layout: TableColumnLayoutInput) {
  setTableColumnDefaults(tableKey: $tableKey, layout: $layout) {
    columnOrder
    hiddenColumns
    pinnedColumns
    treeColumn
  }
}
    `) as unknown as TypedDocumentString<SetTableColumnDefaultsMutation, SetTableColumnDefaultsMutationVariables>;
export const UploadAttachmentDocument = new TypedDocumentString(`
    mutation UploadAttachment($file: File!) {
  uploadAttachment(file: $file) {
    id
    filename
    url
    isImage
  }
}
    `) as unknown as TypedDocumentString<UploadAttachmentMutation, UploadAttachmentMutationVariables>;
export const SetSettingsItemLookDocument = new TypedDocumentString(`
    mutation SetSettingsItemLook($kind: SettingsListKind!, $id: ID!, $input: SettingsItemLookInput!) {
  setSettingsItemLook(kind: $kind, id: $id, input: $input)
}
    `) as unknown as TypedDocumentString<SetSettingsItemLookMutation, SetSettingsItemLookMutationVariables>;
export const ReorderSettingsItemsDocument = new TypedDocumentString(`
    mutation ReorderSettingsItems($kind: SettingsListKind!, $ids: [ID!]!) {
  reorderSettingsItems(kind: $kind, ids: $ids)
}
    `) as unknown as TypedDocumentString<ReorderSettingsItemsMutation, ReorderSettingsItemsMutationVariables>;
export const CatalogItemsDocument = new TypedDocumentString(`
    query CatalogItems {
  catalogItems {
    ...CatalogItemFields
  }
}
    fragment CatalogItemFields on CatalogItem {
  id
  kind
  label
  description
  unit
  unitPrice
  vatRate
  archived
}`) as unknown as TypedDocumentString<CatalogItemsQuery, CatalogItemsQueryVariables>;
export const CreateCatalogItemDocument = new TypedDocumentString(`
    mutation CreateCatalogItem($input: CatalogItemInput!) {
  createCatalogItem(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateCatalogItemMutation, CreateCatalogItemMutationVariables>;
export const UpdateCatalogItemDocument = new TypedDocumentString(`
    mutation UpdateCatalogItem($id: ID!, $input: CatalogItemPatch!) {
  updateCatalogItem(id: $id, input: $input) {
    ...CatalogItemFields
  }
}
    fragment CatalogItemFields on CatalogItem {
  id
  kind
  label
  description
  unit
  unitPrice
  vatRate
  archived
}`) as unknown as TypedDocumentString<UpdateCatalogItemMutation, UpdateCatalogItemMutationVariables>;
export const DeleteCatalogItemDocument = new TypedDocumentString(`
    mutation DeleteCatalogItem($id: ID!) {
  deleteCatalogItem(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteCatalogItemMutation, DeleteCatalogItemMutationVariables>;
export const AccountingDocumentsDocument = new TypedDocumentString(`
    query AccountingDocuments($clientId: ID, $projectId: ID) {
  accountingDocuments(clientId: $clientId, projectId: $projectId) {
    ...AccountingDocumentListFields
  }
}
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
}`) as unknown as TypedDocumentString<AccountingDocumentsQuery, AccountingDocumentsQueryVariables>;
export const AccountingDocumentDocument = new TypedDocumentString(`
    query AccountingDocument($id: ID!) {
  accountingDocument(id: $id) {
    ...AccountingDocumentFields
  }
}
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
}`) as unknown as TypedDocumentString<AccountingDocumentQuery, AccountingDocumentQueryVariables>;
export const NewDocumentDefaultsDocument = new TypedDocumentString(`
    query NewDocumentDefaults($type: AccountingDocumentType!, $clientId: ID!, $issueDate: Date!) {
  newDocumentDefaults(type: $type, clientId: $clientId, issueDate: $issueDate)
}
    `) as unknown as TypedDocumentString<NewDocumentDefaultsQuery, NewDocumentDefaultsQueryVariables>;
export const RecurringInvoicesDocument = new TypedDocumentString(`
    query RecurringInvoices {
  recurringInvoices {
    ...RecurringInvoiceFields
  }
}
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
}`) as unknown as TypedDocumentString<RecurringInvoicesQuery, RecurringInvoicesQueryVariables>;
export const ProjectResourcesDocument = new TypedDocumentString(`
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
    `) as unknown as TypedDocumentString<ProjectResourcesQuery, ProjectResourcesQueryVariables>;
export const DeductibleDepositsDocument = new TypedDocumentString(`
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
    `) as unknown as TypedDocumentString<DeductibleDepositsQuery, DeductibleDepositsQueryVariables>;
export const LatestDocumentDateDocument = new TypedDocumentString(`
    query LatestDocumentDate($type: AccountingDocumentType!, $documentId: ID) {
  latestDocumentDate(type: $type, documentId: $documentId)
}
    `) as unknown as TypedDocumentString<LatestDocumentDateQuery, LatestDocumentDateQueryVariables>;
export const CreateAccountingDocumentDocument = new TypedDocumentString(`
    mutation CreateAccountingDocument($type: AccountingDocumentType!, $input: AccountingDocumentInput!) {
  createAccountingDocument(type: $type, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateAccountingDocumentMutation, CreateAccountingDocumentMutationVariables>;
export const UpdateAccountingDocumentDocument = new TypedDocumentString(`
    mutation UpdateAccountingDocument($id: ID!, $input: AccountingDocumentPatch!) {
  updateAccountingDocument(id: $id, input: $input) {
    ...AccountingDocumentFields
  }
}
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
}`) as unknown as TypedDocumentString<UpdateAccountingDocumentMutation, UpdateAccountingDocumentMutationVariables>;
export const DeleteAccountingDocumentDocument = new TypedDocumentString(`
    mutation DeleteAccountingDocument($id: ID!) {
  deleteAccountingDocument(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteAccountingDocumentMutation, DeleteAccountingDocumentMutationVariables>;
export const FinalizeAccountingDocumentDocument = new TypedDocumentString(`
    mutation FinalizeAccountingDocument($id: ID!) {
  finalizeAccountingDocument(id: $id) {
    id
    number
  }
}
    `) as unknown as TypedDocumentString<FinalizeAccountingDocumentMutation, FinalizeAccountingDocumentMutationVariables>;
export const CreateDocumentFromDocument = new TypedDocumentString(`
    mutation CreateDocumentFrom($sourceId: ID!, $type: AccountingDocumentType!, $depositPercent: Float, $issueDate: Date!) {
  createDocumentFrom(
    sourceId: $sourceId
    type: $type
    depositPercent: $depositPercent
    issueDate: $issueDate
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateDocumentFromMutation, CreateDocumentFromMutationVariables>;
export const CreateDepositInvoiceDocument = new TypedDocumentString(`
    mutation CreateDepositInvoice($quoteId: ID, $importedQuoteId: ID, $percent: Float!, $issueDate: Date!) {
  createDepositInvoice(
    quoteId: $quoteId
    importedQuoteId: $importedQuoteId
    percent: $percent
    issueDate: $issueDate
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateDepositInvoiceMutation, CreateDepositInvoiceMutationVariables>;
export const DuplicateAccountingDocumentDocument = new TypedDocumentString(`
    mutation DuplicateAccountingDocument($id: ID!, $issueDate: Date!) {
  duplicateAccountingDocument(id: $id, issueDate: $issueDate) {
    id
  }
}
    `) as unknown as TypedDocumentString<DuplicateAccountingDocumentMutation, DuplicateAccountingDocumentMutationVariables>;
export const AddAccountingAttachmentsDocument = new TypedDocumentString(`
    mutation AddAccountingAttachments($id: ID!, $files: [File!]!) {
  addAccountingAttachments(id: $id, files: $files) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddAccountingAttachmentsMutation, AddAccountingAttachmentsMutationVariables>;
export const SetAccountingDocumentProjectDocument = new TypedDocumentString(`
    mutation SetAccountingDocumentProject($id: ID!, $projectId: ID) {
  setAccountingDocumentProject(id: $id, projectId: $projectId)
}
    `) as unknown as TypedDocumentString<SetAccountingDocumentProjectMutation, SetAccountingDocumentProjectMutationVariables>;
export const SetAccountingDocumentCollectionAccountDocument = new TypedDocumentString(`
    mutation SetAccountingDocumentCollectionAccount($id: ID!, $accountId: ID) {
  setAccountingDocumentCollectionAccount(id: $id, accountId: $accountId)
}
    `) as unknown as TypedDocumentString<SetAccountingDocumentCollectionAccountMutation, SetAccountingDocumentCollectionAccountMutationVariables>;
export const SetImportedDocumentCollectionAccountDocument = new TypedDocumentString(`
    mutation SetImportedDocumentCollectionAccount($id: ID!, $accountId: ID) {
  setImportedDocumentCollectionAccount(id: $id, accountId: $accountId)
}
    `) as unknown as TypedDocumentString<SetImportedDocumentCollectionAccountMutation, SetImportedDocumentCollectionAccountMutationVariables>;
export const SetImportedDocumentProjectDocument = new TypedDocumentString(`
    mutation SetImportedDocumentProject($id: ID!, $projectId: ID) {
  setImportedDocumentProject(id: $id, projectId: $projectId)
}
    `) as unknown as TypedDocumentString<SetImportedDocumentProjectMutation, SetImportedDocumentProjectMutationVariables>;
export const RemoveAccountingAttachmentDocument = new TypedDocumentString(`
    mutation RemoveAccountingAttachment($attachmentId: ID!) {
  removeAccountingAttachment(attachmentId: $attachmentId)
}
    `) as unknown as TypedDocumentString<RemoveAccountingAttachmentMutation, RemoveAccountingAttachmentMutationVariables>;
export const CreateRecurringInvoiceDocument = new TypedDocumentString(`
    mutation CreateRecurringInvoice($documentId: ID!, $input: RecurringInvoiceInput!, $draft: Boolean) {
  createRecurringInvoice(documentId: $documentId, input: $input, draft: $draft) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateRecurringInvoiceMutation, CreateRecurringInvoiceMutationVariables>;
export const UpdateRecurringInvoiceDocument = new TypedDocumentString(`
    mutation UpdateRecurringInvoice($id: ID!, $input: RecurringInvoiceChanges!) {
  updateRecurringInvoice(id: $id, input: $input) {
    ...RecurringInvoiceFields
  }
}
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
}`) as unknown as TypedDocumentString<UpdateRecurringInvoiceMutation, UpdateRecurringInvoiceMutationVariables>;
export const IssueRecurringInvoiceDocument = new TypedDocumentString(`
    mutation IssueRecurringInvoice($id: ID!, $issueDate: Date!) {
  issueRecurringInvoice(id: $id, issueDate: $issueDate) {
    id
    issueDate
  }
}
    `) as unknown as TypedDocumentString<IssueRecurringInvoiceMutation, IssueRecurringInvoiceMutationVariables>;
export const DeleteRecurringInvoiceDocument = new TypedDocumentString(`
    mutation DeleteRecurringInvoice($id: ID!) {
  deleteRecurringInvoice(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteRecurringInvoiceMutation, DeleteRecurringInvoiceMutationVariables>;
export const AddProjectLinkDocument = new TypedDocumentString(`
    mutation AddProjectLink($projectId: ID!, $label: String!, $url: String!, $note: String) {
  addProjectLink(projectId: $projectId, label: $label, url: $url, note: $note) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddProjectLinkMutation, AddProjectLinkMutationVariables>;
export const AddProjectFilesDocument = new TypedDocumentString(`
    mutation AddProjectFiles($projectId: ID!, $files: [File!]!) {
  addProjectFiles(projectId: $projectId, files: $files) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddProjectFilesMutation, AddProjectFilesMutationVariables>;
export const UpdateProjectResourceDocument = new TypedDocumentString(`
    mutation UpdateProjectResource($id: ID!, $label: String, $url: String, $note: String) {
  updateProjectResource(id: $id, label: $label, url: $url, note: $note) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateProjectResourceMutation, UpdateProjectResourceMutationVariables>;
export const DeleteProjectResourceDocument = new TypedDocumentString(`
    mutation DeleteProjectResource($id: ID!) {
  deleteProjectResource(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteProjectResourceMutation, DeleteProjectResourceMutationVariables>;
export const MoveProjectResourceDocument = new TypedDocumentString(`
    mutation MoveProjectResource($id: ID!, $index: Int!) {
  moveProjectResource(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveProjectResourceMutation, MoveProjectResourceMutationVariables>;
export const ImportedDocumentsDocument = new TypedDocumentString(`
    query ImportedDocuments($clientId: ID, $projectId: ID) {
  importedDocuments(clientId: $clientId, projectId: $projectId) {
    ...ImportedDocumentFields
  }
}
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
}`) as unknown as TypedDocumentString<ImportedDocumentsQuery, ImportedDocumentsQueryVariables>;
export const ImportedDocumentDocument = new TypedDocumentString(`
    query ImportedDocument($id: ID!) {
  importedDocument(id: $id) {
    ...ImportedDocumentFields
  }
}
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
}`) as unknown as TypedDocumentString<ImportedDocumentQuery, ImportedDocumentQueryVariables>;
export const MarkImportedDocumentSentDocument = new TypedDocumentString(`
    mutation MarkImportedDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID!) {
  markImportedDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)
}
    `) as unknown as TypedDocumentString<MarkImportedDocumentSentMutation, MarkImportedDocumentSentMutationVariables>;
export const SetImportedDocumentTrackingStatusDocument = new TypedDocumentString(`
    mutation SetImportedDocumentTrackingStatus($id: ID!, $statusId: ID) {
  setImportedDocumentTrackingStatus(id: $id, statusId: $statusId)
}
    `) as unknown as TypedDocumentString<SetImportedDocumentTrackingStatusMutation, SetImportedDocumentTrackingStatusMutationVariables>;
export const ImportDocumentDocument = new TypedDocumentString(`
    mutation ImportDocument($input: ImportedDocumentInput!, $file: File) {
  importDocument(input: $input, file: $file) {
    id
  }
}
    `) as unknown as TypedDocumentString<ImportDocumentMutation, ImportDocumentMutationVariables>;
export const UpdateImportedDocumentDocument = new TypedDocumentString(`
    mutation UpdateImportedDocument($id: ID!, $input: ImportedDocumentPatch!, $file: File) {
  updateImportedDocument(id: $id, input: $input, file: $file) {
    ...ImportedDocumentFields
  }
}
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
}`) as unknown as TypedDocumentString<UpdateImportedDocumentMutation, UpdateImportedDocumentMutationVariables>;
export const DeleteImportedDocumentDocument = new TypedDocumentString(`
    mutation DeleteImportedDocument($id: ID!) {
  deleteImportedDocument(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteImportedDocumentMutation, DeleteImportedDocumentMutationVariables>;
export const CompanyProfileDocument = new TypedDocumentString(`
    query CompanyProfile {
  companyProfile {
    ...CompanyProfileFields
  }
}
    fragment CompanyProfileFields on CompanyProfile {
  name
  contact
  legalForm
  capital
  registration
  siren
  siret
  activityCode
  vatNumber
  vatApplicable
  vatExemptionText
  address
  email
  phone
  website
  logoUrl
  bankName
  accountHolder
  iban
  bic
  paymentTerms
  paymentDays
  paymentMethods
  lateInterest
  otherMentions
  referenceLabel
  quoteValidityDays
}`) as unknown as TypedDocumentString<CompanyProfileQuery, CompanyProfileQueryVariables>;
export const DocumentSequencesDocument = new TypedDocumentString(`
    query DocumentSequences($year: Int!) {
  documentSequences(year: $year) {
    type
    year
    nextNumber
    minimum
  }
}
    `) as unknown as TypedDocumentString<DocumentSequencesQuery, DocumentSequencesQueryVariables>;
export const ClientBillingDocument = new TypedDocumentString(`
    query ClientBilling($id: ID!) {
  client(id: $id) {
    ...ClientDetailsFields
    services {
      ...ClientServiceFields
    }
    contacts {
      ...ClientContactFields
    }
  }
}
    fragment ClientServiceFields on ClientService {
  id
  label
  address
  email
  phones
}
fragment ClientContactFields on ClientContact {
  id
  serviceId
  firstName
  lastName
  email
  jobTitle
  phones
  archived
}
fragment ClientDetailsFields on Client {
  id
  name
  archived
  kind
  firstName
  lastName
  address
  email
  phones
  website
  vatNumber
  siren
  siret
  activityCode
}`) as unknown as TypedDocumentString<ClientBillingQuery, ClientBillingQueryVariables>;
export const ClientContactsDocument = new TypedDocumentString(`
    query ClientContacts {
  clientContacts {
    id
    firstName
    lastName
    email
    phones
    archived
    client {
      id
      name
      archived
    }
  }
}
    `) as unknown as TypedDocumentString<ClientContactsQuery, ClientContactsQueryVariables>;
export const UpdateCompanyProfileDocument = new TypedDocumentString(`
    mutation UpdateCompanyProfile($input: CompanyProfilePatch!) {
  updateCompanyProfile(input: $input) {
    ...CompanyProfileFields
  }
}
    fragment CompanyProfileFields on CompanyProfile {
  name
  contact
  legalForm
  capital
  registration
  siren
  siret
  activityCode
  vatNumber
  vatApplicable
  vatExemptionText
  address
  email
  phone
  website
  logoUrl
  bankName
  accountHolder
  iban
  bic
  paymentTerms
  paymentDays
  paymentMethods
  lateInterest
  otherMentions
  referenceLabel
  quoteValidityDays
}`) as unknown as TypedDocumentString<UpdateCompanyProfileMutation, UpdateCompanyProfileMutationVariables>;
export const SetCompanyLogoDocument = new TypedDocumentString(`
    mutation SetCompanyLogo($file: File) {
  setCompanyLogo(file: $file) {
    logoUrl
  }
}
    `) as unknown as TypedDocumentString<SetCompanyLogoMutation, SetCompanyLogoMutationVariables>;
export const SetDocumentSequenceDocument = new TypedDocumentString(`
    mutation SetDocumentSequence($type: AccountingDocumentType!, $year: Int!, $nextNumber: Int!) {
  setDocumentSequence(type: $type, year: $year, nextNumber: $nextNumber)
}
    `) as unknown as TypedDocumentString<SetDocumentSequenceMutation, SetDocumentSequenceMutationVariables>;
export const UpdateClientDetailsDocument = new TypedDocumentString(`
    mutation UpdateClientDetails($id: ID!, $input: ClientDetailsPatch!) {
  updateClientDetails(id: $id, input: $input) {
    ...ClientDetailsFields
  }
}
    fragment ClientDetailsFields on Client {
  id
  name
  archived
  kind
  firstName
  lastName
  address
  email
  phones
  website
  vatNumber
  siren
  siret
  activityCode
}`) as unknown as TypedDocumentString<UpdateClientDetailsMutation, UpdateClientDetailsMutationVariables>;
export const CreateClientServiceDocument = new TypedDocumentString(`
    mutation CreateClientService($clientId: ID!, $input: ClientServiceInput!) {
  createClientService(clientId: $clientId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateClientServiceMutation, CreateClientServiceMutationVariables>;
export const UpdateClientServiceDocument = new TypedDocumentString(`
    mutation UpdateClientService($id: ID!, $input: ClientServicePatch!) {
  updateClientService(id: $id, input: $input) {
    clientId
    ...ClientServiceFields
  }
}
    fragment ClientServiceFields on ClientService {
  id
  label
  address
  email
  phones
}`) as unknown as TypedDocumentString<UpdateClientServiceMutation, UpdateClientServiceMutationVariables>;
export const DeleteClientServiceDocument = new TypedDocumentString(`
    mutation DeleteClientService($id: ID!) {
  deleteClientService(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteClientServiceMutation, DeleteClientServiceMutationVariables>;
export const CreateClientContactDocument = new TypedDocumentString(`
    mutation CreateClientContact($clientId: ID!, $input: ClientContactInput!) {
  createClientContact(clientId: $clientId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateClientContactMutation, CreateClientContactMutationVariables>;
export const UpdateClientContactDocument = new TypedDocumentString(`
    mutation UpdateClientContact($id: ID!, $input: ClientContactPatch!) {
  updateClientContact(id: $id, input: $input) {
    clientId
    ...ClientContactFields
  }
}
    fragment ClientContactFields on ClientContact {
  id
  serviceId
  firstName
  lastName
  email
  jobTitle
  phones
  archived
}`) as unknown as TypedDocumentString<UpdateClientContactMutation, UpdateClientContactMutationVariables>;
export const DeleteClientContactDocument = new TypedDocumentString(`
    mutation DeleteClientContact($id: ID!) {
  deleteClientContact(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteClientContactMutation, DeleteClientContactMutationVariables>;
export const DocumentStatusesDocument = new TypedDocumentString(`
    query DocumentStatuses {
  documentStatuses {
    id
    archived
    scope
    label
    color
    iconUrl
    category
    position
    documentCount
  }
}
    `) as unknown as TypedDocumentString<DocumentStatusesQuery, DocumentStatusesQueryVariables>;
export const OverdueInvoicesDocument = new TypedDocumentString(`
    query OverdueInvoices {
  overdueInvoices {
    id
    archived
    type
    number
    clientId
    clientName
    projectId
    contactId
    serviceId
    issueDate
    dueDate
    sentAt
    sentVia
    totalGross
    currency
    balance
    billingEmail
    reminderCount
    lastReminderAt
  }
}
    `) as unknown as TypedDocumentString<OverdueInvoicesQuery, OverdueInvoicesQueryVariables>;
export const SendDocumentRemindersDocument = new TypedDocumentString(`
    mutation SendDocumentReminders($accountId: ID!, $documentIds: [ID!]!) {
  sendDocumentReminders(accountId: $accountId, documentIds: $documentIds) {
    documentId
    number
    error
  }
}
    `) as unknown as TypedDocumentString<SendDocumentRemindersMutation, SendDocumentRemindersMutationVariables>;
export const CreateDocumentStatusDocument = new TypedDocumentString(`
    mutation CreateDocumentStatus($scope: DocumentStatusScope!, $label: String!, $color: String!, $category: DocumentStatusCategory!) {
  createDocumentStatus(
    scope: $scope
    label: $label
    color: $color
    category: $category
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateDocumentStatusMutation, CreateDocumentStatusMutationVariables>;
export const UpdateDocumentStatusDocument = new TypedDocumentString(`
    mutation UpdateDocumentStatus($id: ID!, $label: String, $color: String, $category: DocumentStatusCategory) {
  updateDocumentStatus(id: $id, label: $label, color: $color, category: $category) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateDocumentStatusMutation, UpdateDocumentStatusMutationVariables>;
export const DeleteDocumentStatusDocument = new TypedDocumentString(`
    mutation DeleteDocumentStatus($id: ID!) {
  deleteDocumentStatus(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteDocumentStatusMutation, DeleteDocumentStatusMutationVariables>;
export const SetDocumentTrackingStatusDocument = new TypedDocumentString(`
    mutation SetDocumentTrackingStatus($id: ID!, $statusId: ID!) {
  setDocumentTrackingStatus(id: $id, statusId: $statusId)
}
    `) as unknown as TypedDocumentString<SetDocumentTrackingStatusMutation, SetDocumentTrackingStatusMutationVariables>;
export const MarkDocumentSentDocument = new TypedDocumentString(`
    mutation MarkDocumentSent($id: ID!, $date: Date, $via: String, $statusId: ID) {
  markDocumentSent(id: $id, date: $date, via: $via, statusId: $statusId)
}
    `) as unknown as TypedDocumentString<MarkDocumentSentMutation, MarkDocumentSentMutationVariables>;
export const AcceptQuoteDocument = new TypedDocumentString(`
    mutation AcceptQuote($id: ID!, $date: Date!, $file: File) {
  acceptQuote(id: $id, date: $date, file: $file) {
    id
  }
}
    `) as unknown as TypedDocumentString<AcceptQuoteMutation, AcceptQuoteMutationVariables>;
export const RemoveSignedQuoteDocument = new TypedDocumentString(`
    mutation RemoveSignedQuote($id: ID!) {
  removeSignedQuote(id: $id)
}
    `) as unknown as TypedDocumentString<RemoveSignedQuoteMutation, RemoveSignedQuoteMutationVariables>;
export const AddDocumentReminderDocument = new TypedDocumentString(`
    mutation AddDocumentReminder($id: ID!, $note: String) {
  addDocumentReminder(id: $id, note: $note) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddDocumentReminderMutation, AddDocumentReminderMutationVariables>;
export const DeleteDocumentReminderDocument = new TypedDocumentString(`
    mutation DeleteDocumentReminder($id: ID!) {
  deleteDocumentReminder(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteDocumentReminderMutation, DeleteDocumentReminderMutationVariables>;
export const RecordDocumentPaymentDocument = new TypedDocumentString(`
    mutation RecordDocumentPayment($id: ID!, $input: DocumentPaymentInput!) {
  recordDocumentPayment(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<RecordDocumentPaymentMutation, RecordDocumentPaymentMutationVariables>;
export const AlarmRingsDocument = new TypedDocumentString(`
    query AlarmRings {
  alarmRings {
    ...AlarmRingFields
  }
}
    fragment AlarmRingFields on AlarmRing {
  id
  key
  workspaceId
  title
  lines
  path
  linkLabel
  ringtone
  dueAt
  ringingSince
  nextAt
  stoppedAt
}`) as unknown as TypedDocumentString<AlarmRingsQuery, AlarmRingsQueryVariables>;
export const RingAlarmDocument = new TypedDocumentString(`
    mutation RingAlarm($input: AlarmRingInput!) {
  ringAlarm(input: $input) {
    ...AlarmRingFields
  }
}
    fragment AlarmRingFields on AlarmRing {
  id
  key
  workspaceId
  title
  lines
  path
  linkLabel
  ringtone
  dueAt
  ringingSince
  nextAt
  stoppedAt
}`) as unknown as TypedDocumentString<RingAlarmMutation, RingAlarmMutationVariables>;
export const SnoozeAlarmRingDocument = new TypedDocumentString(`
    mutation SnoozeAlarmRing($key: String!) {
  snoozeAlarmRing(key: $key) {
    ...AlarmRingFields
  }
}
    fragment AlarmRingFields on AlarmRing {
  id
  key
  workspaceId
  title
  lines
  path
  linkLabel
  ringtone
  dueAt
  ringingSince
  nextAt
  stoppedAt
}`) as unknown as TypedDocumentString<SnoozeAlarmRingMutation, SnoozeAlarmRingMutationVariables>;
export const StopAlarmRingDocument = new TypedDocumentString(`
    mutation StopAlarmRing($key: String!) {
  stopAlarmRing(key: $key)
}
    `) as unknown as TypedDocumentString<StopAlarmRingMutation, StopAlarmRingMutationVariables>;
export const AlarmsDocument = new TypedDocumentString(`
    query Alarms {
  alarms {
    ...AlarmFields
  }
}
    fragment AlarmFields on Alarm {
  id
  label
  note
  type
  startDate
  time
  recurrence
  exceptions
  minutes
  projectId
  taskId
  enabled
  lastFiredAt
  createdAt
}`) as unknown as TypedDocumentString<AlarmsQuery, AlarmsQueryVariables>;
export const CreateAlarmDocument = new TypedDocumentString(`
    mutation CreateAlarm($input: AlarmInput!) {
  createAlarm(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateAlarmMutation, CreateAlarmMutationVariables>;
export const PatchAlarmDocument = new TypedDocumentString(`
    mutation PatchAlarm($id: ID!, $input: AlarmPatch!) {
  patchAlarm(id: $id, input: $input) {
    ...AlarmFields
  }
}
    fragment AlarmFields on Alarm {
  id
  label
  note
  type
  startDate
  time
  recurrence
  exceptions
  minutes
  projectId
  taskId
  enabled
  lastFiredAt
  createdAt
}`) as unknown as TypedDocumentString<PatchAlarmMutation, PatchAlarmMutationVariables>;
export const SplitAlarmDocument = new TypedDocumentString(`
    mutation SplitAlarm($id: ID!, $date: Date!) {
  splitAlarm(id: $id, date: $date) {
    id
  }
}
    `) as unknown as TypedDocumentString<SplitAlarmMutation, SplitAlarmMutationVariables>;
export const UndoAlarmSplitDocument = new TypedDocumentString(`
    mutation UndoAlarmSplit($id: ID!, $splitId: ID!, $date: Date!, $recurrence: JSON!, $exceptions: JSON!) {
  undoAlarmSplit(
    id: $id
    splitId: $splitId
    date: $date
    recurrence: $recurrence
    exceptions: $exceptions
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<UndoAlarmSplitMutation, UndoAlarmSplitMutationVariables>;
export const DeleteAlarmDocument = new TypedDocumentString(`
    mutation DeleteAlarm($id: ID!) {
  deleteAlarm(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteAlarmMutation, DeleteAlarmMutationVariables>;
export const MarkAlarmFiredDocument = new TypedDocumentString(`
    mutation MarkAlarmFired($id: ID!, $at: DateTime!) {
  markAlarmFired(id: $id, at: $at)
}
    `) as unknown as TypedDocumentString<MarkAlarmFiredMutation, MarkAlarmFiredMutationVariables>;
export const PushConfigDocument = new TypedDocumentString(`
    query PushConfig {
  pushPublicKey
  pushSubscriptions {
    id
    endpoint
    label
    createdAt
    lastSuccessAt
  }
}
    `) as unknown as TypedDocumentString<PushConfigQuery, PushConfigQueryVariables>;
export const RegisterPushSubscriptionDocument = new TypedDocumentString(`
    mutation RegisterPushSubscription($input: PushSubscriptionInput!) {
  registerPushSubscription(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<RegisterPushSubscriptionMutation, RegisterPushSubscriptionMutationVariables>;
export const RemovePushSubscriptionDocument = new TypedDocumentString(`
    mutation RemovePushSubscription($id: ID!) {
  removePushSubscription(id: $id)
}
    `) as unknown as TypedDocumentString<RemovePushSubscriptionMutation, RemovePushSubscriptionMutationVariables>;
export const TestPushSubscriptionDocument = new TypedDocumentString(`
    mutation TestPushSubscription($id: ID!) {
  testPushSubscription(id: $id)
}
    `) as unknown as TypedDocumentString<TestPushSubscriptionMutation, TestPushSubscriptionMutationVariables>;
export const MeDocument = new TypedDocumentString(`
    query Me {
  me {
    ...AccountUser
  }
}
    fragment AccountUser on User {
  id
  username
  email
  pendingEmail
  contributorId
  ringSettings {
    ringMinutes
    loop
    repeatMinutes
    ringtone
    outside
  }
}`) as unknown as TypedDocumentString<MeQuery, MeQueryVariables>;
export const LoginDocument = new TypedDocumentString(`
    mutation Login($identifier: String!, $password: String!) {
  login(identifier: $identifier, password: $password) {
    ...AccountUser
  }
}
    fragment AccountUser on User {
  id
  username
  email
  pendingEmail
  contributorId
  ringSettings {
    ringMinutes
    loop
    repeatMinutes
    ringtone
    outside
  }
}`) as unknown as TypedDocumentString<LoginMutation, LoginMutationVariables>;
export const LogoutDocument = new TypedDocumentString(`
    mutation Logout {
  logout
}
    `) as unknown as TypedDocumentString<LogoutMutation, LogoutMutationVariables>;
export const RequestPasswordResetDocument = new TypedDocumentString(`
    mutation RequestPasswordReset($identifier: String!) {
  requestPasswordReset(identifier: $identifier)
}
    `) as unknown as TypedDocumentString<RequestPasswordResetMutation, RequestPasswordResetMutationVariables>;
export const ResetPasswordDocument = new TypedDocumentString(`
    mutation ResetPassword($token: String!, $password: String!) {
  resetPassword(token: $token, password: $password)
}
    `) as unknown as TypedDocumentString<ResetPasswordMutation, ResetPasswordMutationVariables>;
export const ConfirmEmailChangeDocument = new TypedDocumentString(`
    mutation ConfirmEmailChange($token: String!) {
  confirmEmailChange(token: $token)
}
    `) as unknown as TypedDocumentString<ConfirmEmailChangeMutation, ConfirmEmailChangeMutationVariables>;
export const ChangePasswordDocument = new TypedDocumentString(`
    mutation ChangePassword($currentPassword: String!, $password: String!) {
  changePassword(currentPassword: $currentPassword, password: $password)
}
    `) as unknown as TypedDocumentString<ChangePasswordMutation, ChangePasswordMutationVariables>;
export const UpdateRingSettingsDocument = new TypedDocumentString(`
    mutation UpdateRingSettings($input: RingSettingsPatch!) {
  updateRingSettings(input: $input) {
    ...AccountUser
  }
}
    fragment AccountUser on User {
  id
  username
  email
  pendingEmail
  contributorId
  ringSettings {
    ringMinutes
    loop
    repeatMinutes
    ringtone
    outside
  }
}`) as unknown as TypedDocumentString<UpdateRingSettingsMutation, UpdateRingSettingsMutationVariables>;
export const ChangeUsernameDocument = new TypedDocumentString(`
    mutation ChangeUsername($currentPassword: String!, $username: String!) {
  changeUsername(currentPassword: $currentPassword, username: $username) {
    ...AccountUser
  }
}
    fragment AccountUser on User {
  id
  username
  email
  pendingEmail
  contributorId
  ringSettings {
    ringMinutes
    loop
    repeatMinutes
    ringtone
    outside
  }
}`) as unknown as TypedDocumentString<ChangeUsernameMutation, ChangeUsernameMutationVariables>;
export const RequestEmailChangeDocument = new TypedDocumentString(`
    mutation RequestEmailChange($currentPassword: String!, $email: String!) {
  requestEmailChange(currentPassword: $currentPassword, email: $email) {
    ...AccountUser
  }
}
    fragment AccountUser on User {
  id
  username
  email
  pendingEmail
  contributorId
  ringSettings {
    ringMinutes
    loop
    repeatMinutes
    ringtone
    outside
  }
}`) as unknown as TypedDocumentString<RequestEmailChangeMutation, RequestEmailChangeMutationVariables>;
export const CancelEmailChangeDocument = new TypedDocumentString(`
    mutation CancelEmailChange {
  cancelEmailChange {
    ...AccountUser
  }
}
    fragment AccountUser on User {
  id
  username
  email
  pendingEmail
  contributorId
  ringSettings {
    ringMinutes
    loop
    repeatMinutes
    ringtone
    outside
  }
}`) as unknown as TypedDocumentString<CancelEmailChangeMutation, CancelEmailChangeMutationVariables>;
export const CalendarEventExceptionsDocument = new TypedDocumentString(`
    query CalendarEventExceptions($id: ID!) {
  calendarEventExceptions(id: $id) {
    date
    to
    reason
    cancelled
    calledOff
    postponedTo
    allDay
    startDate
    startTime
    endDate
    endTime
    otherHours
    label
    changed
  }
}
    `) as unknown as TypedDocumentString<CalendarEventExceptionsQuery, CalendarEventExceptionsQueryVariables>;
export const WorkSchedulesDocument = new TypedDocumentString(`
    query WorkSchedules {
  workSchedules {
    ...WorkScheduleFields
  }
  scheduleTypes {
    id
    archived
    label
    color
    iconUrl
    dayDisplay
    dayBar
    monthDisplay
    ephemeris
    unavailable
    budgetContext
    sharedContext
    position
    subscriberCount
  }
  defaultScheduleKind {
    label
    color
    dayDisplay
    dayBar
    monthDisplay
  }
  birthdayLook {
    shown
    color
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment WorkScheduleFields on WorkSchedule {
  id
  archived
  label
  startDate
  endDate
  typeId
  ephemeris
  unavailable
  cases
  exceptions
  reminders {
    ...ReminderFields
  }
}`) as unknown as TypedDocumentString<WorkSchedulesQuery, WorkSchedulesQueryVariables>;
export const ForeignScheduleKindsDocument = new TypedDocumentString(`
    query ForeignScheduleKinds {
  foreignScheduleKinds {
    workspaceId
    workspaceLabel
    typeId
    label
    color
    sourceColor
    dayDisplay
    dayBar
    monthDisplay
    customized
    scheduleCount
    subscribed
    archived
    ephemeris
    unavailable
  }
}
    `) as unknown as TypedDocumentString<ForeignScheduleKindsQuery, ForeignScheduleKindsQueryVariables>;
export const SubscribedWorkSchedulesDocument = new TypedDocumentString(`
    query SubscribedWorkSchedules {
  subscribedWorkSchedules {
    id
    archived
    kindArchived
    label
    startDate
    endDate
    cases
    exceptions
    typeLabel
    typeId
    ephemeris
    color
    dayDisplay
    dayBar
    monthDisplay
    unavailable
    workspaceId
    workspaceLabel
  }
}
    `) as unknown as TypedDocumentString<SubscribedWorkSchedulesQuery, SubscribedWorkSchedulesQueryVariables>;
export const OtherWorkspaceSchedulesDocument = new TypedDocumentString(`
    query OtherWorkspaceSchedules {
  otherWorkspaceSchedules {
    id
    archived
    label
    startDate
    endDate
    cases
    exceptions
    typeId
    ephemeris
    unavailable
    workspaceId
    workspaceLabel
  }
}
    `) as unknown as TypedDocumentString<OtherWorkspaceSchedulesQuery, OtherWorkspaceSchedulesQueryVariables>;
export const CreateScheduleTypeDocument = new TypedDocumentString(`
    mutation CreateScheduleType($input: ScheduleTypeInput!) {
  createScheduleType(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateScheduleTypeMutation, CreateScheduleTypeMutationVariables>;
export const UpdateScheduleTypeDocument = new TypedDocumentString(`
    mutation UpdateScheduleType($id: ID!, $input: ScheduleTypePatch!, $confirmLoss: Boolean) {
  updateScheduleType(id: $id, input: $input, confirmLoss: $confirmLoss) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateScheduleTypeMutation, UpdateScheduleTypeMutationVariables>;
export const DeleteScheduleTypeDocument = new TypedDocumentString(`
    mutation DeleteScheduleType($id: ID!, $confirmLoss: Boolean) {
  deleteScheduleType(id: $id, confirmLoss: $confirmLoss)
}
    `) as unknown as TypedDocumentString<DeleteScheduleTypeMutation, DeleteScheduleTypeMutationVariables>;
export const SubscribeScheduleKindDocument = new TypedDocumentString(`
    mutation SubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {
  subscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId) {
    typeId
    workspaceId
  }
}
    `) as unknown as TypedDocumentString<SubscribeScheduleKindMutation, SubscribeScheduleKindMutationVariables>;
export const SaveDefaultScheduleKindDocument = new TypedDocumentString(`
    mutation SaveDefaultScheduleKind($input: DefaultScheduleKindPatch!) {
  saveDefaultScheduleKind(input: $input) {
    label
  }
}
    `) as unknown as TypedDocumentString<SaveDefaultScheduleKindMutation, SaveDefaultScheduleKindMutationVariables>;
export const SaveBirthdayLookDocument = new TypedDocumentString(`
    mutation SaveBirthdayLook($input: BirthdayLookPatch!) {
  saveBirthdayLook(input: $input) {
    shown
  }
}
    `) as unknown as TypedDocumentString<SaveBirthdayLookMutation, SaveBirthdayLookMutationVariables>;
export const SetScheduleSubscriptionLookDocument = new TypedDocumentString(`
    mutation SetScheduleSubscriptionLook($workspaceId: ID!, $typeId: ID, $input: ScheduleSubscriptionLookInput!) {
  setScheduleSubscriptionLook(
    workspaceId: $workspaceId
    typeId: $typeId
    input: $input
  )
}
    `) as unknown as TypedDocumentString<SetScheduleSubscriptionLookMutation, SetScheduleSubscriptionLookMutationVariables>;
export const SetScheduleSubscriptionUnavailableDocument = new TypedDocumentString(`
    mutation SetScheduleSubscriptionUnavailable($workspaceId: ID!, $typeId: ID, $unavailable: Boolean!, $confirmLoss: Boolean) {
  setScheduleSubscriptionUnavailable(
    workspaceId: $workspaceId
    typeId: $typeId
    unavailable: $unavailable
    confirmLoss: $confirmLoss
  )
}
    `) as unknown as TypedDocumentString<SetScheduleSubscriptionUnavailableMutation, SetScheduleSubscriptionUnavailableMutationVariables>;
export const UnsubscribeScheduleKindDocument = new TypedDocumentString(`
    mutation UnsubscribeScheduleKind($workspaceId: ID!, $typeId: ID) {
  unsubscribeScheduleKind(workspaceId: $workspaceId, typeId: $typeId)
}
    `) as unknown as TypedDocumentString<UnsubscribeScheduleKindMutation, UnsubscribeScheduleKindMutationVariables>;
export const CreateWorkScheduleDocument = new TypedDocumentString(`
    mutation CreateWorkSchedule($input: WorkScheduleInput!, $confirmLoss: Boolean, $copyOf: ID) {
  createWorkSchedule(input: $input, confirmLoss: $confirmLoss, copyOf: $copyOf) {
    ...WorkScheduleFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment WorkScheduleFields on WorkSchedule {
  id
  archived
  label
  startDate
  endDate
  typeId
  ephemeris
  unavailable
  cases
  exceptions
  reminders {
    ...ReminderFields
  }
}`) as unknown as TypedDocumentString<CreateWorkScheduleMutation, CreateWorkScheduleMutationVariables>;
export const UpdateWorkScheduleDocument = new TypedDocumentString(`
    mutation UpdateWorkSchedule($id: ID!, $input: WorkSchedulePatch!, $confirmLoss: Boolean) {
  updateWorkSchedule(id: $id, input: $input, confirmLoss: $confirmLoss) {
    ...WorkScheduleFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment WorkScheduleFields on WorkSchedule {
  id
  archived
  label
  startDate
  endDate
  typeId
  ephemeris
  unavailable
  cases
  exceptions
  reminders {
    ...ReminderFields
  }
}`) as unknown as TypedDocumentString<UpdateWorkScheduleMutation, UpdateWorkScheduleMutationVariables>;
export const SetWorkScheduleEphemerisDocument = new TypedDocumentString(`
    mutation SetWorkScheduleEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {
  setWorkScheduleEphemeris(
    id: $id
    ephemeris: $ephemeris
    confirmLoss: $confirmLoss
  )
}
    `) as unknown as TypedDocumentString<SetWorkScheduleEphemerisMutation, SetWorkScheduleEphemerisMutationVariables>;
export const SetScheduleTypeEphemerisDocument = new TypedDocumentString(`
    mutation SetScheduleTypeEphemeris($id: ID!, $ephemeris: Boolean!, $confirmLoss: Boolean) {
  setScheduleTypeEphemeris(
    id: $id
    ephemeris: $ephemeris
    confirmLoss: $confirmLoss
  )
}
    `) as unknown as TypedDocumentString<SetScheduleTypeEphemerisMutation, SetScheduleTypeEphemerisMutationVariables>;
export const DeleteWorkScheduleDocument = new TypedDocumentString(`
    mutation DeleteWorkSchedule($id: ID!, $confirmLoss: Boolean) {
  deleteWorkSchedule(id: $id, confirmLoss: $confirmLoss)
}
    `) as unknown as TypedDocumentString<DeleteWorkScheduleMutation, DeleteWorkScheduleMutationVariables>;
export const SetCalendarEventCalledOffDocument = new TypedDocumentString(`
    mutation SetCalendarEventCalledOff($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date, $calledOff: Boolean!, $confirmLoss: Boolean) {
  setCalendarEventCalledOff(
    id: $id
    scope: $scope
    occurrenceDate: $occurrenceDate
    calledOff: $calledOff
    confirmLoss: $confirmLoss
  )
}
    `) as unknown as TypedDocumentString<SetCalendarEventCalledOffMutation, SetCalendarEventCalledOffMutationVariables>;
export const PostponeCalendarEventDocument = new TypedDocumentString(`
    mutation PostponeCalendarEvent($id: ID!, $occurrenceDate: Date, $input: CalendarEventInput!) {
  postponeCalendarEvent(id: $id, occurrenceDate: $occurrenceDate, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<PostponeCalendarEventMutation, PostponeCalendarEventMutationVariables>;
export const CalendarEventsDocument = new TypedDocumentString(`
    query CalendarEvents($from: Date!, $to: Date!) {
  calendarEvents(from: $from, to: $to) {
    ...CalendarEventOccurrenceFields
  }
  calendars {
    id
    archived
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment CalendarEventOccurrenceFields on CalendarEventOccurrence {
  key
  eventId
  occurrenceDate
  modified
  label
  description
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  allDay
  startDate
  startTime
  endDate
  endTime
  start
  end
  recurrence
  seriesStartDate
  seriesHours {
    startTime
    endTime
    weekdayHours {
      weekdays
      startTime
      endTime
    }
  }
  reminders {
    ...ReminderFields
  }
  travelBefore
  travelAfter
  projectId
  calendarId
  busy
  archived
  contributorIds
  relationIds
  beneficiaryIds
  beneficiaryRelationIds
  categoryIds
  taskIds
  libraryDocumentIds
  projectResourceIds
  savedCountdownIds
  routineLinks {
    routineId
    date
    shownDate
  }
  calledOff
  reason
  postponedFrom {
    eventId
    date
    label
  }
  postponedTo {
    eventId
    label
    startDate
    startTime
  }
  trackedSeconds
  lastShownDate
  firstShownDate
  series {
    label
    description
    location
    locationLat
    locationLon
    links {
      url
      label
    }
    allDay
    startDate
    endDate
    travelBefore
    travelAfter
  }
}`) as unknown as TypedDocumentString<CalendarEventsQuery, CalendarEventsQueryVariables>;
export const CalendarsDocument = new TypedDocumentString(`
    query Calendars {
  calendars {
    id
    archived
    label
    color
    iconUrl
    position
    subscriberCount
  }
  calendarSubscriptions {
    id
    calendarId
    label
    color
    workspace {
      id
      label
      kind
    }
  }
}
    `) as unknown as TypedDocumentString<CalendarsQuery, CalendarsQueryVariables>;
export const SubscribableCalendarsDocument = new TypedDocumentString(`
    query SubscribableCalendars {
  subscribableCalendars {
    id
    label
    color
    subscribed
    workspace {
      id
      label
      kind
    }
  }
}
    `) as unknown as TypedDocumentString<SubscribableCalendarsQuery, SubscribableCalendarsQueryVariables>;
export const SubscribedCalendarEventsDocument = new TypedDocumentString(`
    query SubscribedCalendarEvents($from: Date!, $to: Date!) {
  subscribedCalendarEvents(from: $from, to: $to) {
    ...CalendarEventOccurrenceFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment CalendarEventOccurrenceFields on CalendarEventOccurrence {
  key
  eventId
  occurrenceDate
  modified
  label
  description
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  allDay
  startDate
  startTime
  endDate
  endTime
  start
  end
  recurrence
  seriesStartDate
  seriesHours {
    startTime
    endTime
    weekdayHours {
      weekdays
      startTime
      endTime
    }
  }
  reminders {
    ...ReminderFields
  }
  travelBefore
  travelAfter
  projectId
  calendarId
  busy
  archived
  contributorIds
  relationIds
  beneficiaryIds
  beneficiaryRelationIds
  categoryIds
  taskIds
  libraryDocumentIds
  projectResourceIds
  savedCountdownIds
  routineLinks {
    routineId
    date
    shownDate
  }
  calledOff
  reason
  postponedFrom {
    eventId
    date
    label
  }
  postponedTo {
    eventId
    label
    startDate
    startTime
  }
  trackedSeconds
  lastShownDate
  firstShownDate
  series {
    label
    description
    location
    locationLat
    locationLon
    links {
      url
      label
    }
    allDay
    startDate
    endDate
    travelBefore
    travelAfter
  }
}`) as unknown as TypedDocumentString<SubscribedCalendarEventsQuery, SubscribedCalendarEventsQueryVariables>;
export const CreateCalendarDocument = new TypedDocumentString(`
    mutation CreateCalendar($input: LabelColorInput!) {
  createCalendar(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateCalendarMutation, CreateCalendarMutationVariables>;
export const UpdateCalendarDocument = new TypedDocumentString(`
    mutation UpdateCalendar($id: ID!, $input: LabelColorPatch!) {
  updateCalendar(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateCalendarMutation, UpdateCalendarMutationVariables>;
export const DeleteCalendarDocument = new TypedDocumentString(`
    mutation DeleteCalendar($id: ID!) {
  deleteCalendar(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteCalendarMutation, DeleteCalendarMutationVariables>;
export const SubscribeCalendarDocument = new TypedDocumentString(`
    mutation SubscribeCalendar($calendarId: ID!) {
  subscribeCalendar(calendarId: $calendarId) {
    id
  }
}
    `) as unknown as TypedDocumentString<SubscribeCalendarMutation, SubscribeCalendarMutationVariables>;
export const UnsubscribeCalendarDocument = new TypedDocumentString(`
    mutation UnsubscribeCalendar($calendarId: ID!) {
  unsubscribeCalendar(calendarId: $calendarId)
}
    `) as unknown as TypedDocumentString<UnsubscribeCalendarMutation, UnsubscribeCalendarMutationVariables>;
export const CreateCalendarEventDocument = new TypedDocumentString(`
    mutation CreateCalendarEvent($input: CalendarEventInput!, $written: [CalendarEventExceptionWritten!], $copyOf: ID) {
  createCalendarEvent(input: $input, written: $written, copyOf: $copyOf) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateCalendarEventMutation, CreateCalendarEventMutationVariables>;
export const UpdateCalendarEventDocument = new TypedDocumentString(`
    mutation UpdateCalendarEvent($id: ID!, $input: CalendarEventInput!, $scope: CalendarEventScope!, $occurrenceDate: Date, $confirmLoss: Boolean, $movedRule: JSON, $exceptions: CalendarEventExceptionsChange) {
  updateCalendarEvent(
    id: $id
    input: $input
    scope: $scope
    occurrenceDate: $occurrenceDate
    confirmLoss: $confirmLoss
    movedRule: $movedRule
    exceptions: $exceptions
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateCalendarEventMutation, UpdateCalendarEventMutationVariables>;
export const DeleteCalendarEventDocument = new TypedDocumentString(`
    mutation DeleteCalendarEvent($id: ID!, $scope: CalendarEventScope!, $occurrenceDate: Date) {
  deleteCalendarEvent(id: $id, scope: $scope, occurrenceDate: $occurrenceDate)
}
    `) as unknown as TypedDocumentString<DeleteCalendarEventMutation, DeleteCalendarEventMutationVariables>;
export const PatchCalendarEventDocument = new TypedDocumentString(`
    mutation PatchCalendarEvent($id: ID!, $input: CalendarEventPatch!, $confirmLoss: Boolean) {
  patchCalendarEvent(id: $id, input: $input, confirmLoss: $confirmLoss) {
    ...CalendarEventOccurrenceFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment CalendarEventOccurrenceFields on CalendarEventOccurrence {
  key
  eventId
  occurrenceDate
  modified
  label
  description
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  allDay
  startDate
  startTime
  endDate
  endTime
  start
  end
  recurrence
  seriesStartDate
  seriesHours {
    startTime
    endTime
    weekdayHours {
      weekdays
      startTime
      endTime
    }
  }
  reminders {
    ...ReminderFields
  }
  travelBefore
  travelAfter
  projectId
  calendarId
  busy
  archived
  contributorIds
  relationIds
  beneficiaryIds
  beneficiaryRelationIds
  categoryIds
  taskIds
  libraryDocumentIds
  projectResourceIds
  savedCountdownIds
  routineLinks {
    routineId
    date
    shownDate
  }
  calledOff
  reason
  postponedFrom {
    eventId
    date
    label
  }
  postponedTo {
    eventId
    label
    startDate
    startTime
  }
  trackedSeconds
  lastShownDate
  firstShownDate
  series {
    label
    description
    location
    locationLat
    locationLon
    links {
      url
      label
    }
    allDay
    startDate
    endDate
    travelBefore
    travelAfter
  }
}`) as unknown as TypedDocumentString<PatchCalendarEventMutation, PatchCalendarEventMutationVariables>;
export const BirthdaysDocument = new TypedDocumentString(`
    query Birthdays {
  birthdays(archived: true) {
    id
    contributorId
    relationId
    name
    birthDate
    archived
    aliases
    reminders {
      ...ReminderFields
    }
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}`) as unknown as TypedDocumentString<BirthdaysQuery, BirthdaysQueryVariables>;
export const BirthdayPersonNamesDocument = new TypedDocumentString(`
    query BirthdayPersonNames {
  birthdayPersonNames {
    id
    name
    archived
  }
}
    `) as unknown as TypedDocumentString<BirthdayPersonNamesQuery, BirthdayPersonNamesQueryVariables>;
export const CategoriesDocument = new TypedDocumentString(`
    query Categories {
  categories {
    ...CategoryFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}`) as unknown as TypedDocumentString<CategoriesQuery, CategoriesQueryVariables>;
export const CreateCategoryDocument = new TypedDocumentString(`
    mutation CreateCategory($input: CategoryInput!, $usage: CategoryUsage) {
  createCategory(input: $input, usage: $usage) {
    id
    label
  }
}
    `) as unknown as TypedDocumentString<CreateCategoryMutation, CreateCategoryMutationVariables>;
export const UpdateCategoryDocument = new TypedDocumentString(`
    mutation UpdateCategory($id: ID!, $input: CategoryPatch!) {
  updateCategory(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateCategoryMutation, UpdateCategoryMutationVariables>;
export const RestoreCategoryUsageDocument = new TypedDocumentString(`
    mutation RestoreCategoryUsage($usage: CategoryUsage!, $ids: [ID!]!) {
  restoreCategoryUsage(usage: $usage, ids: $ids)
}
    `) as unknown as TypedDocumentString<RestoreCategoryUsageMutation, RestoreCategoryUsageMutationVariables>;
export const MoveCategoryDocument = new TypedDocumentString(`
    mutation MoveCategory($id: ID!, $parentId: ID, $index: Int) {
  moveCategory(id: $id, parentId: $parentId, index: $index)
}
    `) as unknown as TypedDocumentString<MoveCategoryMutation, MoveCategoryMutationVariables>;
export const CategoryUsesDocument = new TypedDocumentString(`
    query CategoryUses($id: ID!) {
  categoryUses(id: $id) {
    events
    tasks
    routines
    projects
    lists
    treasuryEntries
    treasuryLines
    treasuryBudgets
    budgetsDeleted
    invoiceSettings
    products
    shoppingItems
    subCategories
  }
}
    `) as unknown as TypedDocumentString<CategoryUsesQuery, CategoryUsesQueryVariables>;
export const DeleteCategoryDocument = new TypedDocumentString(`
    mutation DeleteCategory($id: ID!) {
  deleteCategory(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteCategoryMutation, DeleteCategoryMutationVariables>;
export const MergeCategoriesDocument = new TypedDocumentString(`
    mutation MergeCategories($fromId: ID!, $intoId: ID!) {
  mergeCategories(fromId: $fromId, intoId: $intoId) {
    id
  }
}
    `) as unknown as TypedDocumentString<MergeCategoriesMutation, MergeCategoriesMutationVariables>;
export const CommentsDocument = new TypedDocumentString(`
    query Comments($target: CommentTarget!, $id: String!, $occurrenceDate: Date) {
  comments(target: $target, id: $id, occurrenceDate: $occurrenceDate) {
    id
    body
    createdAt
    githubAuthor
  }
}
    `) as unknown as TypedDocumentString<CommentsQuery, CommentsQueryVariables>;
export const CommentCountsDocument = new TypedDocumentString(`
    query CommentCounts($target: CommentTarget!, $ids: [String!]!) {
  commentCounts(target: $target, ids: $ids) {
    id
    count
  }
}
    `) as unknown as TypedDocumentString<CommentCountsQuery, CommentCountsQueryVariables>;
export const AddCommentDocument = new TypedDocumentString(`
    mutation AddComment($target: CommentTarget!, $id: String!, $body: String!, $occurrenceDate: Date, $mail: MailLocationInput, $mailCopyId: ID) {
  addComment(
    target: $target
    id: $id
    body: $body
    occurrenceDate: $occurrenceDate
    mail: $mail
    mailCopyId: $mailCopyId
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddCommentMutation, AddCommentMutationVariables>;
export const UpdateCommentDocument = new TypedDocumentString(`
    mutation UpdateComment($id: ID!, $body: String!) {
  updateComment(id: $id, body: $body) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateCommentMutation, UpdateCommentMutationVariables>;
export const DeleteCommentDocument = new TypedDocumentString(`
    mutation DeleteComment($id: ID!) {
  deleteComment(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteCommentMutation, DeleteCommentMutationVariables>;
export const CountdownsDocument = new TypedDocumentString(`
    query Countdowns {
  countdowns {
    ...CountdownFields
  }
}
    fragment CountdownFields on Countdown {
  id
  label
  durationSeconds
  endsAt
  remainingSeconds
  ringtone
  workspaceId
  taskId
  routineId
  eventId
  listId
  occurrenceDate
  subject
  path
  linkLabel
  createdAt
}`) as unknown as TypedDocumentString<CountdownsQuery, CountdownsQueryVariables>;
export const StartCountdownDocument = new TypedDocumentString(`
    mutation StartCountdown($input: CountdownInput!) {
  startCountdown(input: $input) {
    ...CountdownFields
  }
}
    fragment CountdownFields on Countdown {
  id
  label
  durationSeconds
  endsAt
  remainingSeconds
  ringtone
  workspaceId
  taskId
  routineId
  eventId
  listId
  occurrenceDate
  subject
  path
  linkLabel
  createdAt
}`) as unknown as TypedDocumentString<StartCountdownMutation, StartCountdownMutationVariables>;
export const SetCountdownPausedDocument = new TypedDocumentString(`
    mutation SetCountdownPaused($id: ID!, $paused: Boolean!) {
  setCountdownPaused(id: $id, paused: $paused) {
    id
  }
}
    `) as unknown as TypedDocumentString<SetCountdownPausedMutation, SetCountdownPausedMutationVariables>;
export const ExtendCountdownDocument = new TypedDocumentString(`
    mutation ExtendCountdown($id: ID!, $minutes: Int!) {
  extendCountdown(id: $id, minutes: $minutes) {
    id
  }
}
    `) as unknown as TypedDocumentString<ExtendCountdownMutation, ExtendCountdownMutationVariables>;
export const RingCountdownDocument = new TypedDocumentString(`
    mutation RingCountdown($id: ID!) {
  ringCountdown(id: $id)
}
    `) as unknown as TypedDocumentString<RingCountdownMutation, RingCountdownMutationVariables>;
export const CancelCountdownDocument = new TypedDocumentString(`
    mutation CancelCountdown($id: ID!) {
  cancelCountdown(id: $id)
}
    `) as unknown as TypedDocumentString<CancelCountdownMutation, CancelCountdownMutationVariables>;
export const SavedCountdownsDocument = new TypedDocumentString(`
    query SavedCountdowns {
  savedCountdowns {
    ...SavedCountdownFields
  }
}
    fragment SavedCountdownFields on SavedCountdown {
  id
  label
  color
  iconUrl
  position
  archived
  minutes
  ringtone
}`) as unknown as TypedDocumentString<SavedCountdownsQuery, SavedCountdownsQueryVariables>;
export const CreateSavedCountdownDocument = new TypedDocumentString(`
    mutation CreateSavedCountdown($input: SavedCountdownInput!) {
  createSavedCountdown(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateSavedCountdownMutation, CreateSavedCountdownMutationVariables>;
export const UpdateSavedCountdownDocument = new TypedDocumentString(`
    mutation UpdateSavedCountdown($id: ID!, $input: SavedCountdownPatch!) {
  updateSavedCountdown(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateSavedCountdownMutation, UpdateSavedCountdownMutationVariables>;
export const DeleteSavedCountdownDocument = new TypedDocumentString(`
    mutation DeleteSavedCountdown($id: ID!) {
  deleteSavedCountdown(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteSavedCountdownMutation, DeleteSavedCountdownMutationVariables>;
export const SetSavedCountdownLinksDocument = new TypedDocumentString(`
    mutation SetSavedCountdownLinks($target: SavedCountdownTarget!, $id: ID!, $savedCountdownIds: [ID!]!) {
  setSavedCountdownLinks(
    target: $target
    id: $id
    savedCountdownIds: $savedCountdownIds
  )
}
    `) as unknown as TypedDocumentString<SetSavedCountdownLinksMutation, SetSavedCountdownLinksMutationVariables>;
export const SprintTaskStatusesDocument = new TypedDocumentString(`
    query SprintTaskStatuses($today: Date!) {
  sprintTaskStatuses(today: $today) {
    sprintId
    taskId
    statusId
    closed
  }
}
    `) as unknown as TypedDocumentString<SprintTaskStatusesQuery, SprintTaskStatusesQueryVariables>;
export const DashboardsDocument = new TypedDocumentString(`
    query Dashboards($section: DashboardSection!, $projectId: ID) {
  dashboards(section: $section, projectId: $projectId) {
    id
    projectId
    section
    archived
    label
    position
    charts {
      ...DashboardChartFields
    }
  }
}
    fragment DashboardChartFields on DashboardChart {
  id
  dashboardId
  label
  config
  wide
  position
}`) as unknown as TypedDocumentString<DashboardsQuery, DashboardsQueryVariables>;
export const CreateDashboardDocument = new TypedDocumentString(`
    mutation CreateDashboard($label: String!, $projectId: ID, $section: DashboardSection!) {
  createDashboard(label: $label, projectId: $projectId, section: $section) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateDashboardMutation, CreateDashboardMutationVariables>;
export const RenameDashboardDocument = new TypedDocumentString(`
    mutation RenameDashboard($id: ID!, $label: String!) {
  renameDashboard(id: $id, label: $label) {
    id
  }
}
    `) as unknown as TypedDocumentString<RenameDashboardMutation, RenameDashboardMutationVariables>;
export const DeleteDashboardDocument = new TypedDocumentString(`
    mutation DeleteDashboard($id: ID!) {
  deleteDashboard(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteDashboardMutation, DeleteDashboardMutationVariables>;
export const MoveDashboardDocument = new TypedDocumentString(`
    mutation MoveDashboard($id: ID!, $index: Int!) {
  moveDashboard(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveDashboardMutation, MoveDashboardMutationVariables>;
export const CreateDashboardChartDocument = new TypedDocumentString(`
    mutation CreateDashboardChart($dashboardId: ID!, $input: DashboardChartInput!) {
  createDashboardChart(dashboardId: $dashboardId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateDashboardChartMutation, CreateDashboardChartMutationVariables>;
export const UpdateDashboardChartDocument = new TypedDocumentString(`
    mutation UpdateDashboardChart($id: ID!, $input: DashboardChartPatch!) {
  updateDashboardChart(id: $id, input: $input) {
    ...DashboardChartFields
  }
}
    fragment DashboardChartFields on DashboardChart {
  id
  dashboardId
  label
  config
  wide
  position
}`) as unknown as TypedDocumentString<UpdateDashboardChartMutation, UpdateDashboardChartMutationVariables>;
export const DuplicateDashboardChartDocument = new TypedDocumentString(`
    mutation DuplicateDashboardChart($id: ID!) {
  duplicateDashboardChart(id: $id) {
    ...DashboardChartFields
  }
}
    fragment DashboardChartFields on DashboardChart {
  id
  dashboardId
  label
  config
  wide
  position
}`) as unknown as TypedDocumentString<DuplicateDashboardChartMutation, DuplicateDashboardChartMutationVariables>;
export const TransferDashboardChartDocument = new TypedDocumentString(`
    mutation TransferDashboardChart($id: ID!, $dashboardId: ID, $projectId: ID) {
  transferDashboardChart(
    id: $id
    dashboardId: $dashboardId
    projectId: $projectId
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<TransferDashboardChartMutation, TransferDashboardChartMutationVariables>;
export const DeleteDashboardChartDocument = new TypedDocumentString(`
    mutation DeleteDashboardChart($id: ID!) {
  deleteDashboardChart(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteDashboardChartMutation, DeleteDashboardChartMutationVariables>;
export const MoveDashboardChartDocument = new TypedDocumentString(`
    mutation MoveDashboardChart($id: ID!, $index: Int!) {
  moveDashboardChart(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveDashboardChartMutation, MoveDashboardChartMutationVariables>;
export const DocumentOptionsDocument = new TypedDocumentString(`
    query DocumentOptions {
  documentOptions {
    ...LinkedDocumentFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}`) as unknown as TypedDocumentString<DocumentOptionsQuery, DocumentOptionsQueryVariables>;
export const PlacesDocument = new TypedDocumentString(`
    query Places {
  places {
    id
    archived
    label
    address
    parentId
    lat
    lon
    path
    color
    iconUrl
    position
  }
}
    `) as unknown as TypedDocumentString<PlacesQuery, PlacesQueryVariables>;
export const SearchAddressesDocument = new TypedDocumentString(`
    query SearchAddresses($text: String!, $near: GeoPointInput) {
  searchAddresses(text: $text, near: $near) {
    address
    label
    lat
    lon
  }
}
    `) as unknown as TypedDocumentString<SearchAddressesQuery, SearchAddressesQueryVariables>;
export const ReverseAddressDocument = new TypedDocumentString(`
    query ReverseAddress($point: GeoPointInput!) {
  reverseAddress(point: $point) {
    address
    label
    lat
    lon
  }
}
    `) as unknown as TypedDocumentString<ReverseAddressQuery, ReverseAddressQueryVariables>;
export const TravelTimeDocument = new TypedDocumentString(`
    query TravelTime($from: GeoPointInput!, $to: GeoPointInput!, $mode: TravelMode!) {
  travelTime(from: $from, to: $to, mode: $mode) {
    seconds
    meters
  }
}
    `) as unknown as TypedDocumentString<TravelTimeQuery, TravelTimeQueryVariables>;
export const SavePlaceDocument = new TypedDocumentString(`
    mutation SavePlace($id: ID, $input: PlaceInput!) {
  savePlace(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<SavePlaceMutation, SavePlaceMutationVariables>;
export const UpdatePlaceDocument = new TypedDocumentString(`
    mutation UpdatePlace($id: ID!, $input: PlacePatch!) {
  updatePlace(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdatePlaceMutation, UpdatePlaceMutationVariables>;
export const MovePlaceDocument = new TypedDocumentString(`
    mutation MovePlace($id: ID!, $parentId: ID, $index: Int!) {
  movePlace(id: $id, parentId: $parentId, index: $index)
}
    `) as unknown as TypedDocumentString<MovePlaceMutation, MovePlaceMutationVariables>;
export const DeletePlaceDocument = new TypedDocumentString(`
    mutation DeletePlace($id: ID!) {
  deletePlace(id: $id)
}
    `) as unknown as TypedDocumentString<DeletePlaceMutation, DeletePlaceMutationVariables>;
export const GithubLoginDocument = new TypedDocumentString(`
    query GithubLogin {
  githubLogin
}
    `) as unknown as TypedDocumentString<GithubLoginQuery, GithubLoginQueryVariables>;
export const GithubContributorsDocument = new TypedDocumentString(`
    query GithubContributors {
  githubContributors {
    id
    name
    githubLogin
  }
}
    `) as unknown as TypedDocumentString<GithubContributorsQuery, GithubContributorsQueryVariables>;
export const GithubPendingCommentDeletionsDocument = new TypedDocumentString(`
    query GithubPendingCommentDeletions {
  githubPendingCommentDeletions {
    count
    oldestAt
    lastError
    attempts
  }
}
    `) as unknown as TypedDocumentString<GithubPendingCommentDeletionsQuery, GithubPendingCommentDeletionsQueryVariables>;
export const GithubBoardDocument = new TypedDocumentString(`
    query GithubBoard($url: String!) {
  githubBoard(url: $url) {
    id
    title
    url
    fields {
      id
      name
      dataType
      iterationCount
      issueField
      options {
        id
        name
      }
    }
    issueTypes {
      id
      name
    }
  }
}
    `) as unknown as TypedDocumentString<GithubBoardQuery, GithubBoardQueryVariables>;
export const GithubProjectLinkDocument = new TypedDocumentString(`
    query GithubProjectLink($projectId: ID!) {
  githubProjectLink(projectId: $projectId) {
    ...GithubLinkFields
  }
}
    fragment GithubLinkFields on GithubProjectLink {
  id
  projectId
  url
  label
  statusFieldId
  priorityFieldId
  iterationFieldId
  startFieldId
  endFieldId
  effortFieldId
  deadlineFieldId
  timeSpentFieldId
  typeSource
  typeFieldId
  statusOptions
  priorityOptions
  typeOptions
  syncAssignees
  syncLabels
  repositoryName
  pushExisting
  writeIterations
  iterationWriteRefusal
  enabled
  lastSyncAt
  lastSyncError
  lastSyncSummary
  iterationWriteError
  linkedTaskCount
}`) as unknown as TypedDocumentString<GithubProjectLinkQuery, GithubProjectLinkQueryVariables>;
export const SetGithubTokenDocument = new TypedDocumentString(`
    mutation SetGithubToken($token: String!) {
  setGithubToken(token: $token)
}
    `) as unknown as TypedDocumentString<SetGithubTokenMutation, SetGithubTokenMutationVariables>;
export const RemoveGithubTokenDocument = new TypedDocumentString(`
    mutation RemoveGithubToken {
  removeGithubToken
}
    `) as unknown as TypedDocumentString<RemoveGithubTokenMutation, RemoveGithubTokenMutationVariables>;
export const SaveGithubLinkDocument = new TypedDocumentString(`
    mutation SaveGithubLink($projectId: ID!, $input: GithubLinkInput!) {
  saveGithubLink(projectId: $projectId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<SaveGithubLinkMutation, SaveGithubLinkMutationVariables>;
export const UpdateGithubLinkDocument = new TypedDocumentString(`
    mutation UpdateGithubLink($projectId: ID!, $input: GithubLinkPatch!) {
  updateGithubLink(projectId: $projectId, input: $input) {
    ...GithubLinkFields
  }
}
    fragment GithubLinkFields on GithubProjectLink {
  id
  projectId
  url
  label
  statusFieldId
  priorityFieldId
  iterationFieldId
  startFieldId
  endFieldId
  effortFieldId
  deadlineFieldId
  timeSpentFieldId
  typeSource
  typeFieldId
  statusOptions
  priorityOptions
  typeOptions
  syncAssignees
  syncLabels
  repositoryName
  pushExisting
  writeIterations
  iterationWriteRefusal
  enabled
  lastSyncAt
  lastSyncError
  lastSyncSummary
  iterationWriteError
  linkedTaskCount
}`) as unknown as TypedDocumentString<UpdateGithubLinkMutation, UpdateGithubLinkMutationVariables>;
export const ResumeGithubIterationsDocument = new TypedDocumentString(`
    mutation ResumeGithubIterations($projectId: ID!) {
  resumeGithubIterations(projectId: $projectId)
}
    `) as unknown as TypedDocumentString<ResumeGithubIterationsMutation, ResumeGithubIterationsMutationVariables>;
export const UnlinkGithubProjectDocument = new TypedDocumentString(`
    mutation UnlinkGithubProject($projectId: ID!) {
  unlinkGithubProject(projectId: $projectId)
}
    `) as unknown as TypedDocumentString<UnlinkGithubProjectMutation, UnlinkGithubProjectMutationVariables>;
export const SyncGithubProjectDocument = new TypedDocumentString(`
    mutation SyncGithubProject($projectId: ID!) {
  syncGithubProject(projectId: $projectId) {
    pulledNew
    pushedNew
    pulled
    pushed
    unlinked
    failed
    sprints
    sprintsPushed
    sprintsSkipped
    sprintsBlocked
    sprintsUnpaired
    renumbered
    comments
  }
}
    `) as unknown as TypedDocumentString<SyncGithubProjectMutation, SyncGithubProjectMutationVariables>;
export const SendTasksToGithubDocument = new TypedDocumentString(`
    mutation SendTasksToGithub($ids: [ID!]!) {
  sendTasksToGithub(ids: $ids) {
    sent
    errors
  }
}
    `) as unknown as TypedDocumentString<SendTasksToGithubMutation, SendTasksToGithubMutationVariables>;
export const SetContributorGithubLoginDocument = new TypedDocumentString(`
    mutation SetContributorGithubLogin($id: ID!, $login: String) {
  setContributorGithubLogin(id: $id, login: $login)
}
    `) as unknown as TypedDocumentString<SetContributorGithubLoginMutation, SetContributorGithubLoginMutationVariables>;
export const LibraryDocument = new TypedDocumentString(`
    query Library {
  documentFolders {
    id
    name
    parentId
  }
  libraryDocuments {
    id
    folderId
    kind
    title
    note
    url
    fileName
    mimeType
    size
    updatedAt
  }
}
    `) as unknown as TypedDocumentString<LibraryQuery, LibraryQueryVariables>;
export const CreateDocumentFolderDocument = new TypedDocumentString(`
    mutation CreateDocumentFolder($name: String!, $parentId: ID) {
  createDocumentFolder(name: $name, parentId: $parentId)
}
    `) as unknown as TypedDocumentString<CreateDocumentFolderMutation, CreateDocumentFolderMutationVariables>;
export const RenameDocumentFolderDocument = new TypedDocumentString(`
    mutation RenameDocumentFolder($id: ID!, $name: String!) {
  renameDocumentFolder(id: $id, name: $name)
}
    `) as unknown as TypedDocumentString<RenameDocumentFolderMutation, RenameDocumentFolderMutationVariables>;
export const MoveDocumentFolderDocument = new TypedDocumentString(`
    mutation MoveDocumentFolder($id: ID!, $parentId: ID) {
  moveDocumentFolder(id: $id, parentId: $parentId)
}
    `) as unknown as TypedDocumentString<MoveDocumentFolderMutation, MoveDocumentFolderMutationVariables>;
export const DeleteDocumentFolderDocument = new TypedDocumentString(`
    mutation DeleteDocumentFolder($id: ID!) {
  deleteDocumentFolder(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteDocumentFolderMutation, DeleteDocumentFolderMutationVariables>;
export const AddLibraryFilesDocument = new TypedDocumentString(`
    mutation AddLibraryFiles($folderId: ID, $files: [File!]!) {
  addLibraryFiles(folderId: $folderId, files: $files)
}
    `) as unknown as TypedDocumentString<AddLibraryFilesMutation, AddLibraryFilesMutationVariables>;
export const AddLibraryLinkDocument = new TypedDocumentString(`
    mutation AddLibraryLink($folderId: ID, $title: String!, $url: String!, $note: String) {
  addLibraryLink(folderId: $folderId, title: $title, url: $url, note: $note)
}
    `) as unknown as TypedDocumentString<AddLibraryLinkMutation, AddLibraryLinkMutationVariables>;
export const UpdateLibraryDocumentDocument = new TypedDocumentString(`
    mutation UpdateLibraryDocument($id: ID!, $title: String!, $url: String, $note: String, $file: File) {
  updateLibraryDocument(
    id: $id
    title: $title
    url: $url
    note: $note
    file: $file
  )
}
    `) as unknown as TypedDocumentString<UpdateLibraryDocumentMutation, UpdateLibraryDocumentMutationVariables>;
export const MoveLibraryDocumentsDocument = new TypedDocumentString(`
    mutation MoveLibraryDocuments($ids: [ID!]!, $folderId: ID) {
  moveLibraryDocuments(ids: $ids, folderId: $folderId)
}
    `) as unknown as TypedDocumentString<MoveLibraryDocumentsMutation, MoveLibraryDocumentsMutationVariables>;
export const ReorderDocumentFolderDocument = new TypedDocumentString(`
    mutation ReorderDocumentFolder($id: ID!, $parentId: ID, $index: Int!) {
  reorderDocumentFolder(id: $id, parentId: $parentId, index: $index)
}
    `) as unknown as TypedDocumentString<ReorderDocumentFolderMutation, ReorderDocumentFolderMutationVariables>;
export const ReorderLibraryDocumentDocument = new TypedDocumentString(`
    mutation ReorderLibraryDocument($id: ID!, $folderId: ID, $index: Int!) {
  reorderLibraryDocument(id: $id, folderId: $folderId, index: $index)
}
    `) as unknown as TypedDocumentString<ReorderLibraryDocumentMutation, ReorderLibraryDocumentMutationVariables>;
export const DeleteLibraryDocumentsDocument = new TypedDocumentString(`
    mutation DeleteLibraryDocuments($ids: [ID!]!) {
  deleteLibraryDocuments(ids: $ids)
}
    `) as unknown as TypedDocumentString<DeleteLibraryDocumentsMutation, DeleteLibraryDocumentsMutationVariables>;
export const ListsDocument = new TypedDocumentString(`
    query Lists($projectId: ID) {
  lists(projectId: $projectId) {
    id
    archived
    draft
    label
    color
    iconUrl
    note
    portions
    projectId
    categoryIds
    position
    createdAt
    updatedAt
    usedBy
    containedBy
    items {
      id
      productId
      childListId
      multiplier
      label
      categoryId
      quantity
      unitId
      unit
      note
      consumable
      storeId
      url
      perishable
      storageId
      memberIds
      relationIds
      optional
      position
    }
  }
}
    `) as unknown as TypedDocumentString<ListsQuery, ListsQueryVariables>;
export const ListDocument = new TypedDocumentString(`
    query List($id: ID!) {
  list(id: $id) {
    id
    archived
    draft
    label
    color
    iconUrl
    note
    portions
    projectId
    categoryIds
    savedCountdownIds
    usedBy
    containedBy
    updatedAt
    items {
      id
      productId
      childListId
      multiplier
      label
      categoryId
      quantity
      unitId
      unit
      note
      consumable
      storeId
      url
      perishable
      storageId
      memberIds
      relationIds
      optional
      position
    }
  }
}
    `) as unknown as TypedDocumentString<ListQuery, ListQueryVariables>;
export const ListLinksDocument = new TypedDocumentString(`
    query ListLinks($routineId: ID, $eventId: ID, $taskId: ID) {
  listLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId) {
    id
    listId
    multiplier
  }
}
    `) as unknown as TypedDocumentString<ListLinksQuery, ListLinksQueryVariables>;
export const ChecklistDocument = new TypedDocumentString(`
    query Checklist($routineId: ID, $eventId: ID, $taskId: ID, $occurrenceDate: Date) {
  checklist(
    routineId: $routineId
    eventId: $eventId
    taskId: $taskId
    occurrenceDate: $occurrenceDate
  ) {
    id
    routineId
    eventId
    taskId
    occurrenceDate
    items {
      id
      productId
      label
      categoryId
      quantity
      unitId
      unit
      note
      consumable
      checkedAt
      position
      sources {
        id
        listId
        label
        quantity
      }
    }
  }
}
    `) as unknown as TypedDocumentString<ChecklistQuery, ChecklistQueryVariables>;
export const CreateListDocument = new TypedDocumentString(`
    mutation CreateList($input: ListInput!, $draft: Boolean) {
  createList(input: $input, draft: $draft) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateListMutation, CreateListMutationVariables>;
export const UpdateListDocument = new TypedDocumentString(`
    mutation UpdateList($id: ID!, $input: ListPatch!) {
  updateList(id: $id, input: $input) {
    id
    archived
    draft
    label
    color
    iconUrl
    note
    portions
    projectId
    categoryIds
    updatedAt
  }
}
    `) as unknown as TypedDocumentString<UpdateListMutation, UpdateListMutationVariables>;
export const AddListItemDocument = new TypedDocumentString(`
    mutation AddListItem($listId: ID!, $input: ListItemInput!) {
  addListItem(listId: $listId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddListItemMutation, AddListItemMutationVariables>;
export const AddListProductsDocument = new TypedDocumentString(`
    mutation AddListProducts($listId: ID!, $productIds: [ID!]!) {
  addListProducts(listId: $listId, productIds: $productIds) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddListProductsMutation, AddListProductsMutationVariables>;
export const AddListChildDocument = new TypedDocumentString(`
    mutation AddListChild($listId: ID!, $childListId: ID!, $multiplier: Float!) {
  addListChild(
    listId: $listId
    childListId: $childListId
    multiplier: $multiplier
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddListChildMutation, AddListChildMutationVariables>;
export const SetListChildMultiplierDocument = new TypedDocumentString(`
    mutation SetListChildMultiplier($id: ID!, $multiplier: Float!) {
  setListChildMultiplier(id: $id, multiplier: $multiplier)
}
    `) as unknown as TypedDocumentString<SetListChildMultiplierMutation, SetListChildMultiplierMutationVariables>;
export const UpdateListItemDocument = new TypedDocumentString(`
    mutation UpdateListItem($id: ID!, $input: ListItemPatch!) {
  updateListItem(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateListItemMutation, UpdateListItemMutationVariables>;
export const DeleteListItemsDocument = new TypedDocumentString(`
    mutation DeleteListItems($ids: [ID!]!) {
  deleteListItems(ids: $ids)
}
    `) as unknown as TypedDocumentString<DeleteListItemsMutation, DeleteListItemsMutationVariables>;
export const UseListDocument = new TypedDocumentString(`
    mutation UseList($id: ID!, $multiplier: Float!) {
  useList(id: $id, multiplier: $multiplier) {
    taken
    short
  }
}
    `) as unknown as TypedDocumentString<UseListMutation, UseListMutationVariables>;
export const DuplicateListDocument = new TypedDocumentString(`
    mutation DuplicateList($id: ID!) {
  duplicateList(id: $id) {
    id
  }
}
    `) as unknown as TypedDocumentString<DuplicateListMutation, DuplicateListMutationVariables>;
export const DeleteListDocument = new TypedDocumentString(`
    mutation DeleteList($id: ID!) {
  deleteList(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteListMutation, DeleteListMutationVariables>;
export const AddListToShoppingListDocument = new TypedDocumentString(`
    mutation AddListToShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!, $multiplier: Float!) {
  addListToShoppingList(
    shoppingListId: $shoppingListId
    orderId: $orderId
    listId: $listId
    multiplier: $multiplier
  ) {
    added
    covered
  }
}
    `) as unknown as TypedDocumentString<AddListToShoppingListMutation, AddListToShoppingListMutationVariables>;
export const RemoveListFromShoppingListDocument = new TypedDocumentString(`
    mutation RemoveListFromShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!) {
  removeListFromShoppingList(
    shoppingListId: $shoppingListId
    orderId: $orderId
    listId: $listId
  )
}
    `) as unknown as TypedDocumentString<RemoveListFromShoppingListMutation, RemoveListFromShoppingListMutationVariables>;
export const SetListLinksDocument = new TypedDocumentString(`
    mutation SetListLinks($routineId: ID, $eventId: ID, $taskId: ID, $links: [ListLinkInput!]!) {
  setListLinks(
    routineId: $routineId
    eventId: $eventId
    taskId: $taskId
    links: $links
  )
}
    `) as unknown as TypedDocumentString<SetListLinksMutation, SetListLinksMutationVariables>;
export const ResetChecklistDocument = new TypedDocumentString(`
    mutation ResetChecklist($id: ID!) {
  resetChecklist(id: $id) {
    id
  }
}
    `) as unknown as TypedDocumentString<ResetChecklistMutation, ResetChecklistMutationVariables>;
export const AddListToChecklistDocument = new TypedDocumentString(`
    mutation AddListToChecklist($id: ID!, $listId: ID!, $multiplier: Float!) {
  addListToChecklist(id: $id, listId: $listId, multiplier: $multiplier)
}
    `) as unknown as TypedDocumentString<AddListToChecklistMutation, AddListToChecklistMutationVariables>;
export const AddChecklistItemDocument = new TypedDocumentString(`
    mutation AddChecklistItem($checklistId: ID!, $input: ListItemInput!) {
  addChecklistItem(checklistId: $checklistId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddChecklistItemMutation, AddChecklistItemMutationVariables>;
export const UpdateChecklistItemDocument = new TypedDocumentString(`
    mutation UpdateChecklistItem($id: ID!, $input: ListItemPatch!) {
  updateChecklistItem(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateChecklistItemMutation, UpdateChecklistItemMutationVariables>;
export const SetChecklistItemsCheckedDocument = new TypedDocumentString(`
    mutation SetChecklistItemsChecked($ids: [ID!]!, $checked: Boolean!) {
  setChecklistItemsChecked(ids: $ids, checked: $checked)
}
    `) as unknown as TypedDocumentString<SetChecklistItemsCheckedMutation, SetChecklistItemsCheckedMutationVariables>;
export const DeleteChecklistItemDocument = new TypedDocumentString(`
    mutation DeleteChecklistItem($id: ID!) {
  deleteChecklistItem(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteChecklistItemMutation, DeleteChecklistItemMutationVariables>;
export const MailAccountsDocument = new TypedDocumentString(`
    query MailAccounts {
  mailAccounts {
    ...MailAccountFields
  }
}
    fragment MailAccountFields on MailAccount {
  id
  archived
  label
  email
  displayName
  imapHost
  imapPort
  imapSecure
  imapUser
  smtpHost
  smtpPort
  smtpSecure
  smtpUser
  saveSent
  signature
}`) as unknown as TypedDocumentString<MailAccountsQuery, MailAccountsQueryVariables>;
export const MailFoldersDocument = new TypedDocumentString(`
    query MailFolders($accountId: ID!) {
  mailFolders(accountId: $accountId) {
    path
    name
    specialUse
    unseen
    depth
    parent
    todo
  }
}
    `) as unknown as TypedDocumentString<MailFoldersQuery, MailFoldersQueryVariables>;
export const MailMessagesDocument = new TypedDocumentString(`
    query MailMessages($accountId: ID!, $folder: String!, $page: Int!, $search: String, $unread: Boolean, $state: String, $sort: String, $ascending: Boolean) {
  mailMessages(
    accountId: $accountId
    folder: $folder
    page: $page
    search: $search
    unread: $unread
    state: $state
    sort: $sort
    ascending: $ascending
  ) {
    total
    pageSize
    messages {
      uid
      subject
      from {
        name
        address
      }
      to {
        name
        address
      }
      date
      seen
      flagged
      hasAttachments
      labelIds
      done
    }
  }
}
    `) as unknown as TypedDocumentString<MailMessagesQuery, MailMessagesQueryVariables>;
export const MailMessageDocument = new TypedDocumentString(`
    query MailMessage($accountId: ID!, $folder: String!, $uid: Int!) {
  mailMessage(accountId: $accountId, folder: $folder, uid: $uid) {
    ...MailViewFields
  }
}
    fragment MailViewFields on MailView {
  accountId
  folder
  uid
  labelIds
  done
  messageId
  inReplyTo
  references
  subject
  from {
    name
    address
  }
  to {
    name
    address
  }
  cc {
    name
    address
  }
  replyTo {
    name
    address
  }
  date
  html
  text
  attachments {
    index
    filename
    contentType
    size
    inline
  }
  linkedProjectIds
}`) as unknown as TypedDocumentString<MailMessageQuery, MailMessageQueryVariables>;
export const UnreadMailCountDocument = new TypedDocumentString(`
    query UnreadMailCount {
  unreadMailCount
}
    `) as unknown as TypedDocumentString<UnreadMailCountQuery, UnreadMailCountQueryVariables>;
export const TodoMailCountDocument = new TypedDocumentString(`
    query TodoMailCount {
  todoMailCount
}
    `) as unknown as TypedDocumentString<TodoMailCountQuery, TodoMailCountQueryVariables>;
export const ProjectMailsDocument = new TypedDocumentString(`
    query ProjectMails($projectId: ID!) {
  projectMails(projectId: $projectId) {
    ...LinkedMailFields
  }
}
    fragment LinkedMailFields on LinkedMail {
  id
  projectId
  accountId
  messageId
  inReplyTo
  references
  subject
  from {
    name
    address
  }
  to {
    name
    address
  }
  cc {
    name
    address
  }
  date
  html
  text
  sent
  attachments {
    id
    filename
    size
    inline
    url
  }
}`) as unknown as TypedDocumentString<ProjectMailsQuery, ProjectMailsQueryVariables>;
export const KeptProjectMailsDocument = new TypedDocumentString(`
    query KeptProjectMails($projectId: ID!) {
  keptProjectMails(projectId: $projectId)
}
    `) as unknown as TypedDocumentString<KeptProjectMailsQuery, KeptProjectMailsQueryVariables>;
export const TestMailAccountDocument = new TypedDocumentString(`
    mutation TestMailAccount($input: MailAccountInput!, $id: ID) {
  testMailAccount(input: $input, id: $id)
}
    `) as unknown as TypedDocumentString<TestMailAccountMutation, TestMailAccountMutationVariables>;
export const CreateMailAccountDocument = new TypedDocumentString(`
    mutation CreateMailAccount($input: MailAccountInput!) {
  createMailAccount(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateMailAccountMutation, CreateMailAccountMutationVariables>;
export const UpdateMailAccountDocument = new TypedDocumentString(`
    mutation UpdateMailAccount($id: ID!, $input: MailAccountPatch!) {
  updateMailAccount(id: $id, input: $input) {
    ...MailAccountFields
  }
}
    fragment MailAccountFields on MailAccount {
  id
  archived
  label
  email
  displayName
  imapHost
  imapPort
  imapSecure
  imapUser
  smtpHost
  smtpPort
  smtpSecure
  smtpUser
  saveSent
  signature
}`) as unknown as TypedDocumentString<UpdateMailAccountMutation, UpdateMailAccountMutationVariables>;
export const SetMailSignatureDocument = new TypedDocumentString(`
    mutation SetMailSignature($id: ID!, $signature: String!) {
  setMailSignature(id: $id, signature: $signature) {
    ...MailAccountFields
  }
}
    fragment MailAccountFields on MailAccount {
  id
  archived
  label
  email
  displayName
  imapHost
  imapPort
  imapSecure
  imapUser
  smtpHost
  smtpPort
  smtpSecure
  smtpUser
  saveSent
  signature
}`) as unknown as TypedDocumentString<SetMailSignatureMutation, SetMailSignatureMutationVariables>;
export const DeleteMailAccountDocument = new TypedDocumentString(`
    mutation DeleteMailAccount($id: ID!) {
  deleteMailAccount(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteMailAccountMutation, DeleteMailAccountMutationVariables>;
export const MoveMailAccountDocument = new TypedDocumentString(`
    mutation MoveMailAccount($id: ID!, $index: Int!) {
  moveMailAccount(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveMailAccountMutation, MoveMailAccountMutationVariables>;
export const SetMailSeenDocument = new TypedDocumentString(`
    mutation SetMailSeen($accountId: ID!, $folder: String!, $uids: [Int!]!, $seen: Boolean!) {
  setMailSeen(accountId: $accountId, folder: $folder, uids: $uids, seen: $seen)
}
    `) as unknown as TypedDocumentString<SetMailSeenMutation, SetMailSeenMutationVariables>;
export const DeleteMailsDocument = new TypedDocumentString(`
    mutation DeleteMails($accountId: ID!, $folder: String!, $uids: [Int!]!) {
  deleteMails(accountId: $accountId, folder: $folder, uids: $uids) {
    count
    uids
    uidValidity
    messageIds
  }
}
    `) as unknown as TypedDocumentString<DeleteMailsMutation, DeleteMailsMutationVariables>;
export const RestoreMailsDocument = new TypedDocumentString(`
    mutation RestoreMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $uidValidity: String, $messageIds: [String!]!) {
  restoreMails(
    accountId: $accountId
    folder: $folder
    uids: $uids
    uidValidity: $uidValidity
    messageIds: $messageIds
  )
}
    `) as unknown as TypedDocumentString<RestoreMailsMutation, RestoreMailsMutationVariables>;
export const MailDeletionDocument = new TypedDocumentString(`
    query MailDeletion($accountId: ID!, $folder: String!, $uids: [Int!]!) {
  mailDeletion(accountId: $accountId, folder: $folder, uids: $uids) {
    forGood
    lostComments
  }
}
    `) as unknown as TypedDocumentString<MailDeletionQuery, MailDeletionQueryVariables>;
export const MailFolderLostCommentsDocument = new TypedDocumentString(`
    query MailFolderLostComments($accountId: ID!, $path: String!) {
  mailFolderLostComments(accountId: $accountId, path: $path)
}
    `) as unknown as TypedDocumentString<MailFolderLostCommentsQuery, MailFolderLostCommentsQueryVariables>;
export const LinkMailDocument = new TypedDocumentString(`
    mutation LinkMail($accountId: ID!, $folder: String!, $uid: Int!, $projectId: ID!) {
  linkMail(
    accountId: $accountId
    folder: $folder
    uid: $uid
    projectId: $projectId
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<LinkMailMutation, LinkMailMutationVariables>;
export const UnlinkMailDocument = new TypedDocumentString(`
    mutation UnlinkMail($id: ID!) {
  unlinkMail(id: $id)
}
    `) as unknown as TypedDocumentString<UnlinkMailMutation, UnlinkMailMutationVariables>;
export const MailDraftDocument = new TypedDocumentString(`
    query MailDraft($accountId: ID!, $folder: String!, $uid: Int!) {
  mailDraft(accountId: $accountId, folder: $folder, uid: $uid) {
    accountId
    folder
    uid
    to {
      address
    }
    cc {
      address
    }
    bcc {
      address
    }
    subject
    html
    text
    inReplyTo
    references
    projectId
    attachments {
      index
      filename
      size
      inline
    }
  }
}
    `) as unknown as TypedDocumentString<MailDraftQuery, MailDraftQueryVariables>;
export const SaveMailDraftDocument = new TypedDocumentString(`
    mutation SaveMailDraft($input: SaveMailDraftInput!) {
  saveMailDraft(input: $input) {
    accountId
    folder
    uid
    attachments {
      index
      filename
      size
      inline
    }
  }
}
    `) as unknown as TypedDocumentString<SaveMailDraftMutation, SaveMailDraftMutationVariables>;
export const DeleteMailDraftDocument = new TypedDocumentString(`
    mutation DeleteMailDraft($location: MailLocationInput!) {
  deleteMailDraft(location: $location)
}
    `) as unknown as TypedDocumentString<DeleteMailDraftMutation, DeleteMailDraftMutationVariables>;
export const SendMailDocument = new TypedDocumentString(`
    mutation SendMail($input: SendMailInput!) {
  sendMail(input: $input)
}
    `) as unknown as TypedDocumentString<SendMailMutation, SendMailMutationVariables>;
export const MailLabelsDocument = new TypedDocumentString(`
    query MailLabels {
  mailLabels {
    ...MailLabelFields
  }
}
    fragment MailLabelFields on MailLabel {
  id
  archived
  label
  color
  iconUrl
  position
}`) as unknown as TypedDocumentString<MailLabelsQuery, MailLabelsQueryVariables>;
export const ScheduledMailsDocument = new TypedDocumentString(`
    query ScheduledMails {
  scheduledMails {
    id
    accountId
    sendAt
    subject
    to
    status
    error
  }
}
    `) as unknown as TypedDocumentString<ScheduledMailsQuery, ScheduledMailsQueryVariables>;
export const MarkMailsDocument = new TypedDocumentString(`
    mutation MarkMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $labelId: ID, $on: Boolean, $done: Boolean) {
  markMails(
    accountId: $accountId
    folder: $folder
    uids: $uids
    labelId: $labelId
    on: $on
    done: $done
  )
}
    `) as unknown as TypedDocumentString<MarkMailsMutation, MarkMailsMutationVariables>;
export const ReportMailSpamDocument = new TypedDocumentString(`
    mutation ReportMailSpam($accountId: ID!, $folder: String!, $uids: [Int!]!, $spam: Boolean!) {
  reportMailSpam(accountId: $accountId, folder: $folder, uids: $uids, spam: $spam)
}
    `) as unknown as TypedDocumentString<ReportMailSpamMutation, ReportMailSpamMutationVariables>;
export const MoveMailsDocument = new TypedDocumentString(`
    mutation MoveMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $target: String!) {
  moveMails(accountId: $accountId, folder: $folder, uids: $uids, target: $target)
}
    `) as unknown as TypedDocumentString<MoveMailsMutation, MoveMailsMutationVariables>;
export const CreateMailFolderDocument = new TypedDocumentString(`
    mutation CreateMailFolder($accountId: ID!, $parent: String, $name: String!) {
  createMailFolder(accountId: $accountId, parent: $parent, name: $name)
}
    `) as unknown as TypedDocumentString<CreateMailFolderMutation, CreateMailFolderMutationVariables>;
export const RenameMailFolderDocument = new TypedDocumentString(`
    mutation RenameMailFolder($accountId: ID!, $path: String!, $name: String!) {
  renameMailFolder(accountId: $accountId, path: $path, name: $name)
}
    `) as unknown as TypedDocumentString<RenameMailFolderMutation, RenameMailFolderMutationVariables>;
export const DeleteMailFolderDocument = new TypedDocumentString(`
    mutation DeleteMailFolder($accountId: ID!, $path: String!) {
  deleteMailFolder(accountId: $accountId, path: $path)
}
    `) as unknown as TypedDocumentString<DeleteMailFolderMutation, DeleteMailFolderMutationVariables>;
export const CreateMailLabelDocument = new TypedDocumentString(`
    mutation CreateMailLabel($input: LabelColorInput!) {
  createMailLabel(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateMailLabelMutation, CreateMailLabelMutationVariables>;
export const UpdateMailLabelDocument = new TypedDocumentString(`
    mutation UpdateMailLabel($id: ID!, $input: LabelColorPatch!) {
  updateMailLabel(id: $id, input: $input) {
    ...MailLabelFields
  }
}
    fragment MailLabelFields on MailLabel {
  id
  archived
  label
  color
  iconUrl
  position
}`) as unknown as TypedDocumentString<UpdateMailLabelMutation, UpdateMailLabelMutationVariables>;
export const DeleteMailLabelDocument = new TypedDocumentString(`
    mutation DeleteMailLabel($id: ID!) {
  deleteMailLabel(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteMailLabelMutation, DeleteMailLabelMutationVariables>;
export const ScheduleMailDocument = new TypedDocumentString(`
    mutation ScheduleMail($input: SendMailInput!, $sendAt: DateTime!) {
  scheduleMail(input: $input, sendAt: $sendAt) {
    id
  }
}
    `) as unknown as TypedDocumentString<ScheduleMailMutation, ScheduleMailMutationVariables>;
export const SendScheduledMailDocument = new TypedDocumentString(`
    mutation SendScheduledMail($id: ID!) {
  sendScheduledMail(id: $id)
}
    `) as unknown as TypedDocumentString<SendScheduledMailMutation, SendScheduledMailMutationVariables>;
export const CancelScheduledMailDocument = new TypedDocumentString(`
    mutation CancelScheduledMail($id: ID!) {
  cancelScheduledMail(id: $id)
}
    `) as unknown as TypedDocumentString<CancelScheduledMailMutation, CancelScheduledMailMutationVariables>;
export const MailSearchesDocument = new TypedDocumentString(`
    query MailSearches {
  mailSearches {
    ...MailSearchFields
  }
}
    fragment MailSearchFields on MailSearch {
  id
  label
  criteria
  position
}`) as unknown as TypedDocumentString<MailSearchesQuery, MailSearchesQueryVariables>;
export const MailSearchResultsDocument = new TypedDocumentString(`
    query MailSearchResults($id: ID!, $page: Int!) {
  mailSearchResults(id: $id, page: $page) {
    total
    pageSize
    messages {
      accountId
      folder
      folderName
      uid
      subject
      from {
        name
        address
      }
      to {
        name
        address
      }
      date
      seen
      flagged
      hasAttachments
      labelIds
      done
    }
  }
}
    `) as unknown as TypedDocumentString<MailSearchResultsQuery, MailSearchResultsQueryVariables>;
export const MailAdvancedSearchDocument = new TypedDocumentString(`
    query MailAdvancedSearch($criteria: JSON!, $page: Int!, $sort: String, $ascending: Boolean) {
  mailAdvancedSearch(
    criteria: $criteria
    page: $page
    sort: $sort
    ascending: $ascending
  ) {
    total
    pageSize
    messages {
      accountId
      folder
      folderName
      uid
      subject
      from {
        name
        address
      }
      to {
        name
        address
      }
      date
      seen
      flagged
      hasAttachments
      labelIds
      done
    }
  }
}
    `) as unknown as TypedDocumentString<MailAdvancedSearchQuery, MailAdvancedSearchQueryVariables>;
export const MoveMailFolderDocument = new TypedDocumentString(`
    mutation MoveMailFolder($accountId: ID!, $path: String!, $parent: String) {
  moveMailFolder(accountId: $accountId, path: $path, parent: $parent)
}
    `) as unknown as TypedDocumentString<MoveMailFolderMutation, MoveMailFolderMutationVariables>;
export const CreateMailSearchDocument = new TypedDocumentString(`
    mutation CreateMailSearch($input: MailSearchInput!) {
  createMailSearch(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateMailSearchMutation, CreateMailSearchMutationVariables>;
export const UpdateMailSearchDocument = new TypedDocumentString(`
    mutation UpdateMailSearch($id: ID!, $input: MailSearchPatch!) {
  updateMailSearch(id: $id, input: $input) {
    ...MailSearchFields
  }
}
    fragment MailSearchFields on MailSearch {
  id
  label
  criteria
  position
}`) as unknown as TypedDocumentString<UpdateMailSearchMutation, UpdateMailSearchMutationVariables>;
export const DeleteMailSearchDocument = new TypedDocumentString(`
    mutation DeleteMailSearch($id: ID!) {
  deleteMailSearch(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteMailSearchMutation, DeleteMailSearchMutationVariables>;
export const WatchedMailAccountsDocument = new TypedDocumentString(`
    query WatchedMailAccounts {
  mailAccounts {
    id
    archived
  }
}
    `) as unknown as TypedDocumentString<WatchedMailAccountsQuery, WatchedMailAccountsQueryVariables>;
export const WatchedUnreadMailsDocument = new TypedDocumentString(`
    query WatchedUnreadMails($accountId: ID!) {
  mailMessages(accountId: $accountId, folder: "INBOX", page: 0, unread: true) {
    messages {
      uid
      subject
      from {
        name
        address
      }
    }
  }
}
    `) as unknown as TypedDocumentString<WatchedUnreadMailsQuery, WatchedUnreadMailsQueryVariables>;
export const MyDaySettingsDocument = new TypedDocumentString(`
    query MyDaySettings {
  myDaySettings {
    ...MyDaySettingsFields
  }
}
    fragment MyDaySettingsFields on MyDaySettings {
  tasks
  routines
  schedules
  deliveries
  hiddenCalendarIds
  hiddenScheduleIds
  filters
  blockFields
}`) as unknown as TypedDocumentString<MyDaySettingsQuery, MyDaySettingsQueryVariables>;
export const UpdateMyDaySettingsDocument = new TypedDocumentString(`
    mutation UpdateMyDaySettings($input: MyDaySettingsPatch!) {
  updateMyDaySettings(input: $input) {
    ...MyDaySettingsFields
  }
}
    fragment MyDaySettingsFields on MyDaySettings {
  tasks
  routines
  schedules
  deliveries
  hiddenCalendarIds
  hiddenScheduleIds
  filters
  blockFields
}`) as unknown as TypedDocumentString<UpdateMyDaySettingsMutation, UpdateMyDaySettingsMutationVariables>;
export const CreateContributorDocument = new TypedDocumentString(`
    mutation CreateContributor($input: ContributorInput!, $confirmLoss: Boolean) {
  createContributor(input: $input, confirmLoss: $confirmLoss) {
    ...ContributorFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment ContributorFields on Contributor {
  id
  archived
  name
  handle
  avatarUrl
  isMe
  projectIds
  link
  relationId
  contactId
  linkName
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  keptDetails
}`) as unknown as TypedDocumentString<CreateContributorMutation, CreateContributorMutationVariables>;
export const UpdateContributorDocument = new TypedDocumentString(`
    mutation UpdateContributor($id: ID!, $input: ContributorUpdateInput!, $confirmLoss: Boolean) {
  updateContributor(id: $id, input: $input, confirmLoss: $confirmLoss) {
    ...ContributorFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment ContributorFields on Contributor {
  id
  archived
  name
  handle
  avatarUrl
  isMe
  projectIds
  link
  relationId
  contactId
  linkName
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  keptDetails
}`) as unknown as TypedDocumentString<UpdateContributorMutation, UpdateContributorMutationVariables>;
export const SetProjectContributorsDocument = new TypedDocumentString(`
    mutation SetProjectContributors($projectId: ID!, $contributorIds: [ID!]!) {
  setProjectContributors(projectId: $projectId, contributorIds: $contributorIds)
}
    `) as unknown as TypedDocumentString<SetProjectContributorsMutation, SetProjectContributorsMutationVariables>;
export const DeleteContributorDocument = new TypedDocumentString(`
    mutation DeleteContributor($id: ID!, $confirmLoss: Boolean) {
  deleteContributor(id: $id, confirmLoss: $confirmLoss)
}
    `) as unknown as TypedDocumentString<DeleteContributorMutation, DeleteContributorMutationVariables>;
export const ProjectTreeDocument = new TypedDocumentString(`
    query ProjectTree {
  clients {
    ...ClientFields
  }
  projects {
    ...ProjectFields
  }
  projectCategories: categories {
    ...CategoryFields
  }
  projectStatuses {
    ...ProjectStatusFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment ClientFields on Client {
  id
  name
  iconUrl
  color
  position
  favorite
  archived
}
fragment ProjectStatusFields on ProjectStatus {
  id
  archived
  label
  color
  iconUrl
  position
}
fragment ProjectFields on Project {
  id
  label
  clientId
  parentId
  iconUrl
  description
  statusId
  startDate
  endDate
  color
  position
  favorite
  archived
  categories {
    ...CategoryFields
  }
}`) as unknown as TypedDocumentString<ProjectTreeQuery, ProjectTreeQueryVariables>;
export const CreateClientDocument = new TypedDocumentString(`
    mutation CreateClient($input: ClientInput!) {
  createClient(input: $input) {
    ...ClientFields
  }
}
    fragment ClientFields on Client {
  id
  name
  iconUrl
  color
  position
  favorite
  archived
}`) as unknown as TypedDocumentString<CreateClientMutation, CreateClientMutationVariables>;
export const UpdateClientDocument = new TypedDocumentString(`
    mutation UpdateClient($id: ID!, $input: ClientUpdateInput!) {
  updateClient(id: $id, input: $input) {
    ...ClientFields
  }
}
    fragment ClientFields on Client {
  id
  name
  iconUrl
  color
  position
  favorite
  archived
}`) as unknown as TypedDocumentString<UpdateClientMutation, UpdateClientMutationVariables>;
export const SetClientFavoriteDocument = new TypedDocumentString(`
    mutation SetClientFavorite($id: ID!, $favorite: Boolean!) {
  setClientFavorite(id: $id, favorite: $favorite) {
    ...ClientFields
  }
}
    fragment ClientFields on Client {
  id
  name
  iconUrl
  color
  position
  favorite
  archived
}`) as unknown as TypedDocumentString<SetClientFavoriteMutation, SetClientFavoriteMutationVariables>;
export const SetClientArchivedDocument = new TypedDocumentString(`
    mutation SetClientArchived($id: ID!, $archived: Boolean!) {
  setClientArchived(id: $id, archived: $archived) {
    ...ClientFields
  }
}
    fragment ClientFields on Client {
  id
  name
  iconUrl
  color
  position
  favorite
  archived
}`) as unknown as TypedDocumentString<SetClientArchivedMutation, SetClientArchivedMutationVariables>;
export const DeleteClientDocument = new TypedDocumentString(`
    mutation DeleteClient($id: ID!, $deleteProjects: Boolean!) {
  deleteClient(id: $id, deleteProjects: $deleteProjects)
}
    `) as unknown as TypedDocumentString<DeleteClientMutation, DeleteClientMutationVariables>;
export const MoveClientDocument = new TypedDocumentString(`
    mutation MoveClient($id: ID!, $index: Int!) {
  moveClient(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveClientMutation, MoveClientMutationVariables>;
export const CreateProjectDocument = new TypedDocumentString(`
    mutation CreateProject($input: ProjectInput!) {
  createProject(input: $input) {
    ...ProjectFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment ProjectFields on Project {
  id
  label
  clientId
  parentId
  iconUrl
  description
  statusId
  startDate
  endDate
  color
  position
  favorite
  archived
  categories {
    ...CategoryFields
  }
}`) as unknown as TypedDocumentString<CreateProjectMutation, CreateProjectMutationVariables>;
export const UpdateProjectDocument = new TypedDocumentString(`
    mutation UpdateProject($id: ID!, $input: ProjectUpdateInput!) {
  updateProject(id: $id, input: $input) {
    ...ProjectFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment ProjectFields on Project {
  id
  label
  clientId
  parentId
  iconUrl
  description
  statusId
  startDate
  endDate
  color
  position
  favorite
  archived
  categories {
    ...CategoryFields
  }
}`) as unknown as TypedDocumentString<UpdateProjectMutation, UpdateProjectMutationVariables>;
export const SetProjectFavoriteDocument = new TypedDocumentString(`
    mutation SetProjectFavorite($id: ID!, $favorite: Boolean!) {
  setProjectFavorite(id: $id, favorite: $favorite) {
    ...ProjectFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment ProjectFields on Project {
  id
  label
  clientId
  parentId
  iconUrl
  description
  statusId
  startDate
  endDate
  color
  position
  favorite
  archived
  categories {
    ...CategoryFields
  }
}`) as unknown as TypedDocumentString<SetProjectFavoriteMutation, SetProjectFavoriteMutationVariables>;
export const SetProjectArchivedDocument = new TypedDocumentString(`
    mutation SetProjectArchived($id: ID!, $archived: Boolean!) {
  setProjectArchived(id: $id, archived: $archived) {
    ...ProjectFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment ProjectFields on Project {
  id
  label
  clientId
  parentId
  iconUrl
  description
  statusId
  startDate
  endDate
  color
  position
  favorite
  archived
  categories {
    ...CategoryFields
  }
}`) as unknown as TypedDocumentString<SetProjectArchivedMutation, SetProjectArchivedMutationVariables>;
export const DeleteProjectDocument = new TypedDocumentString(`
    mutation DeleteProject($id: ID!) {
  deleteProject(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteProjectMutation, DeleteProjectMutationVariables>;
export const ProjectDeletionLossesDocument = new TypedDocumentString(`
    query ProjectDeletionLosses($id: ID!) {
  projectDeletionLosses(id: $id) {
    ...ProjectLossesFields
  }
}
    fragment ProjectLossesFields on ProjectLosses {
  milestones
  sprints
  githubLinks
  views
  dashboards
  resources
  mails
  mailSearches
  times
  comments
  tasks
  keptTimes
  routines
  events
  alarms
  lists
  shoppingLists
  shoppingOrders
  documents
  treasuryEntries
  scheduledMails
}`) as unknown as TypedDocumentString<ProjectDeletionLossesQuery, ProjectDeletionLossesQueryVariables>;
export const ClientProjectsLossesDocument = new TypedDocumentString(`
    query ClientProjectsLosses($id: ID!) {
  clientProjectsLosses(id: $id) {
    ...ProjectLossesFields
  }
}
    fragment ProjectLossesFields on ProjectLosses {
  milestones
  sprints
  githubLinks
  views
  dashboards
  resources
  mails
  mailSearches
  times
  comments
  tasks
  keptTimes
  routines
  events
  alarms
  lists
  shoppingLists
  shoppingOrders
  documents
  treasuryEntries
  scheduledMails
}`) as unknown as TypedDocumentString<ClientProjectsLossesQuery, ClientProjectsLossesQueryVariables>;
export const ClientDocumentCountDocument = new TypedDocumentString(`
    query ClientDocumentCount($id: ID!) {
  client(id: $id) {
    id
    documentCount
  }
}
    `) as unknown as TypedDocumentString<ClientDocumentCountQuery, ClientDocumentCountQueryVariables>;
export const MoveProjectDocument = new TypedDocumentString(`
    mutation MoveProject($id: ID!, $parentId: ID, $clientId: ID, $index: Int!) {
  moveProject(id: $id, parentId: $parentId, clientId: $clientId, index: $index) {
    id
  }
}
    `) as unknown as TypedDocumentString<MoveProjectMutation, MoveProjectMutationVariables>;
export const CreateProjectStatusDocument = new TypedDocumentString(`
    mutation CreateProjectStatus($input: LabelColorInput!) {
  createProjectStatus(input: $input) {
    ...ProjectStatusFields
  }
}
    fragment ProjectStatusFields on ProjectStatus {
  id
  archived
  label
  color
  iconUrl
  position
}`) as unknown as TypedDocumentString<CreateProjectStatusMutation, CreateProjectStatusMutationVariables>;
export const UpdateProjectStatusDocument = new TypedDocumentString(`
    mutation UpdateProjectStatus($id: ID!, $input: LabelColorPatch!) {
  updateProjectStatus(id: $id, input: $input) {
    ...ProjectStatusFields
  }
}
    fragment ProjectStatusFields on ProjectStatus {
  id
  archived
  label
  color
  iconUrl
  position
}`) as unknown as TypedDocumentString<UpdateProjectStatusMutation, UpdateProjectStatusMutationVariables>;
export const DeleteProjectStatusDocument = new TypedDocumentString(`
    mutation DeleteProjectStatus($id: ID!) {
  deleteProjectStatus(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteProjectStatusMutation, DeleteProjectStatusMutationVariables>;
export const RoutinesDataDocument = new TypedDocumentString(`
    query RoutinesData {
  routineCategories: categories {
    ...CategoryFields
  }
  routines {
    ...RoutineFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment RoutineFields on Routine {
  id
  label
  description
  categoryIds
  priorityId
  typeId
  parentId
  startDate
  recurrence
  fromTime
  dueTime
  slotCondition
  moments
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
  reminderOccurrences {
    date
    dueDate
    day
    firstDay
    slots {
      slot
      fromTime
      dueTime
      endDays
    }
    openingSlots {
      slot
      fromTime
      dueTime
      endDays
    }
  }
  cases
  exceptions
  done
  hasSubRoutines
  slots {
    ...OccurrenceSlotFields
  }
  windowFrom
  windowTo
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  travelBefore
  travelAfter
  projectId
  position
  archived
  draft
  draftByCascade
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  requiredIds
  relatedIds
  currentDate
  currentDueDate
  currentLateFrom
  currentRuleDueDate
  firstDate
  nextDate
  nextDueDate
  nextRuleDueDate
  doneDates
  lastDoneAt
  trackedSeconds
  opensOn
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    categoryIds
    priorityId
    slotCondition
    opensOn
    location
    locationLat
    locationLon
    startDate
    recurrence
    cases
    moments
    exceptions
  }
}
fragment OccurrenceSlotFields on RoutineSlot {
  index
  fromTime
  dueTime
  optional
  done
  doneAt
  windows
  possible
  endDays
  endTime
  duration
  at
  windowsOn
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}`) as unknown as TypedDocumentString<RoutinesDataQuery, RoutinesDataQueryVariables>;
export const CopySubRoutinesDocument = new TypedDocumentString(`
    mutation CopySubRoutines($fromId: ID!, $toId: ID!) {
  copySubRoutines(fromId: $fromId, toId: $toId) {
    id
  }
}
    `) as unknown as TypedDocumentString<CopySubRoutinesMutation, CopySubRoutinesMutationVariables>;
export const ConvertTaskToRoutineDocument = new TypedDocumentString(`
    mutation ConvertTaskToRoutine($id: ID!, $confirm: Boolean) {
  convertTaskToRoutine(id: $id, confirm: $confirm) {
    ...RoutineFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment RoutineFields on Routine {
  id
  label
  description
  categoryIds
  priorityId
  typeId
  parentId
  startDate
  recurrence
  fromTime
  dueTime
  slotCondition
  moments
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
  reminderOccurrences {
    date
    dueDate
    day
    firstDay
    slots {
      slot
      fromTime
      dueTime
      endDays
    }
    openingSlots {
      slot
      fromTime
      dueTime
      endDays
    }
  }
  cases
  exceptions
  done
  hasSubRoutines
  slots {
    ...OccurrenceSlotFields
  }
  windowFrom
  windowTo
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  travelBefore
  travelAfter
  projectId
  position
  archived
  draft
  draftByCascade
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  requiredIds
  relatedIds
  currentDate
  currentDueDate
  currentLateFrom
  currentRuleDueDate
  firstDate
  nextDate
  nextDueDate
  nextRuleDueDate
  doneDates
  lastDoneAt
  trackedSeconds
  opensOn
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    categoryIds
    priorityId
    slotCondition
    opensOn
    location
    locationLat
    locationLon
    startDate
    recurrence
    cases
    moments
    exceptions
  }
}
fragment OccurrenceSlotFields on RoutineSlot {
  index
  fromTime
  dueTime
  optional
  done
  doneAt
  windows
  possible
  endDays
  endTime
  duration
  at
  windowsOn
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}`) as unknown as TypedDocumentString<ConvertTaskToRoutineMutation, ConvertTaskToRoutineMutationVariables>;
export const ConvertRoutineToTaskDocument = new TypedDocumentString(`
    mutation ConvertRoutineToTask($id: ID!, $confirm: Boolean) {
  convertRoutineToTask(id: $id, confirm: $confirm) {
    id
  }
}
    `) as unknown as TypedDocumentString<ConvertRoutineToTaskMutation, ConvertRoutineToTaskMutationVariables>;
export const CreateRoutineDocument = new TypedDocumentString(`
    mutation CreateRoutine($input: RoutineInput!, $copyOf: ID, $draft: Boolean) {
  createRoutine(input: $input, copyOf: $copyOf, draft: $draft) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateRoutineMutation, CreateRoutineMutationVariables>;
export const UpdateRoutineDocument = new TypedDocumentString(`
    mutation UpdateRoutine($id: ID!, $input: RoutineInput!, $restoring: Boolean, $confirmLoss: Boolean, $restoredExceptions: [String!], $draftByCascade: Boolean) {
  updateRoutine(
    id: $id
    input: $input
    restoring: $restoring
    confirmLoss: $confirmLoss
    restoredExceptions: $restoredExceptions
    draftByCascade: $draftByCascade
  ) {
    removedLinks
  }
}
    `) as unknown as TypedDocumentString<UpdateRoutineMutation, UpdateRoutineMutationVariables>;
export const PatchRoutineDocument = new TypedDocumentString(`
    mutation PatchRoutine($id: ID!, $input: RoutinePatch!, $confirmLoss: Boolean, $restoredExceptions: [String!]) {
  patchRoutine(
    id: $id
    input: $input
    confirmLoss: $confirmLoss
    restoredExceptions: $restoredExceptions
  ) {
    removedLinks
    routines {
      ...RoutineFields
    }
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment RoutineFields on Routine {
  id
  label
  description
  categoryIds
  priorityId
  typeId
  parentId
  startDate
  recurrence
  fromTime
  dueTime
  slotCondition
  moments
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
  reminderOccurrences {
    date
    dueDate
    day
    firstDay
    slots {
      slot
      fromTime
      dueTime
      endDays
    }
    openingSlots {
      slot
      fromTime
      dueTime
      endDays
    }
  }
  cases
  exceptions
  done
  hasSubRoutines
  slots {
    ...OccurrenceSlotFields
  }
  windowFrom
  windowTo
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  travelBefore
  travelAfter
  projectId
  position
  archived
  draft
  draftByCascade
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  requiredIds
  relatedIds
  currentDate
  currentDueDate
  currentLateFrom
  currentRuleDueDate
  firstDate
  nextDate
  nextDueDate
  nextRuleDueDate
  doneDates
  lastDoneAt
  trackedSeconds
  opensOn
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    categoryIds
    priorityId
    slotCondition
    opensOn
    location
    locationLat
    locationLon
    startDate
    recurrence
    cases
    moments
    exceptions
  }
}
fragment OccurrenceSlotFields on RoutineSlot {
  index
  fromTime
  dueTime
  optional
  done
  doneAt
  windows
  possible
  endDays
  endTime
  duration
  at
  windowsOn
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}`) as unknown as TypedDocumentString<PatchRoutineMutation, PatchRoutineMutationVariables>;
export const MoveRoutineDocument = new TypedDocumentString(`
    mutation MoveRoutine($id: ID!, $beforeId: ID, $parentId: ID, $categoryIds: [ID!], $confirmLoss: Boolean) {
  moveRoutine(
    id: $id
    beforeId: $beforeId
    parentId: $parentId
    categoryIds: $categoryIds
    confirmLoss: $confirmLoss
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<MoveRoutineMutation, MoveRoutineMutationVariables>;
export const BulkUpdateRoutinesDocument = new TypedDocumentString(`
    mutation BulkUpdateRoutines($ids: [ID!]!, $changes: RoutineBulkChanges!, $confirmLoss: Boolean) {
  bulkUpdateRoutines(ids: $ids, changes: $changes, confirmLoss: $confirmLoss) {
    removedLinks
  }
}
    `) as unknown as TypedDocumentString<BulkUpdateRoutinesMutation, BulkUpdateRoutinesMutationVariables>;
export const BulkSetRoutinesArchivedDocument = new TypedDocumentString(`
    mutation BulkSetRoutinesArchived($ids: [ID!]!, $archived: Boolean!) {
  bulkSetRoutinesArchived(ids: $ids, archived: $archived)
}
    `) as unknown as TypedDocumentString<BulkSetRoutinesArchivedMutation, BulkSetRoutinesArchivedMutationVariables>;
export const BulkSetRoutinesDoneDocument = new TypedDocumentString(`
    mutation BulkSetRoutinesDone($ids: [ID!]!, $done: Boolean!, $doneOn: Date, $dates: [Date!], $ticks: [RoutineSlotTick!]) {
  bulkSetRoutinesDone(
    ids: $ids
    done: $done
    doneOn: $doneOn
    dates: $dates
    ticks: $ticks
  )
}
    `) as unknown as TypedDocumentString<BulkSetRoutinesDoneMutation, BulkSetRoutinesDoneMutationVariables>;
export const BulkDeleteRoutinesDocument = new TypedDocumentString(`
    mutation BulkDeleteRoutines($ids: [ID!]!, $deleteSubRoutines: Boolean!) {
  bulkDeleteRoutines(ids: $ids, deleteSubRoutines: $deleteSubRoutines)
}
    `) as unknown as TypedDocumentString<BulkDeleteRoutinesMutation, BulkDeleteRoutinesMutationVariables>;
export const SetRoutineDoneDocument = new TypedDocumentString(`
    mutation SetRoutineDone($id: ID!, $done: Boolean!, $date: Date, $slot: Int, $doneAt: DateTime) {
  setRoutineDone(id: $id, done: $done, date: $date, slot: $slot, doneAt: $doneAt)
}
    `) as unknown as TypedDocumentString<SetRoutineDoneMutation, SetRoutineDoneMutationVariables>;
export const MoveRoutineOccurrenceDocument = new TypedDocumentString(`
    mutation MoveRoutineOccurrence($id: ID!, $date: Date!, $to: Date!, $times: JSON, $sameDay: RoutineSameDayChoice) {
  moveRoutineOccurrence(
    id: $id
    date: $date
    to: $to
    times: $times
    sameDay: $sameDay
  )
}
    `) as unknown as TypedDocumentString<MoveRoutineOccurrenceMutation, MoveRoutineOccurrenceMutationVariables>;
export const ChangeRoutineOccurrenceDocument = new TypedDocumentString(`
    mutation ChangeRoutineOccurrence($id: ID!, $date: Date!, $scope: CalendarEventScope!, $to: Date!, $slot: Int!, $fromTime: String, $dueTime: String, $at: String, $confirmLoss: Boolean, $sameDay: RoutineSameDayChoice, $movedRule: JSON) {
  changeRoutineOccurrence(
    id: $id
    date: $date
    scope: $scope
    to: $to
    slot: $slot
    fromTime: $fromTime
    dueTime: $dueTime
    at: $at
    confirmLoss: $confirmLoss
    sameDay: $sameDay
    movedRule: $movedRule
  ) {
    date
    slot
  }
}
    `) as unknown as TypedDocumentString<ChangeRoutineOccurrenceMutation, ChangeRoutineOccurrenceMutationVariables>;
export const DeleteRoutineOccurrenceDocument = new TypedDocumentString(`
    mutation DeleteRoutineOccurrence($id: ID!, $date: Date!, $scope: CalendarEventScope!) {
  deleteRoutineOccurrence(id: $id, date: $date, scope: $scope) {
    comments {
      body
      createdAt
      updatedAt
    }
  }
}
    `) as unknown as TypedDocumentString<DeleteRoutineOccurrenceMutation, DeleteRoutineOccurrenceMutationVariables>;
export const RemoveRoutineExceptionDocument = new TypedDocumentString(`
    mutation RemoveRoutineException($id: ID!, $from: Date!, $comments: [CommentSnapshotInput!], $undo: Boolean, $to: Date) {
  removeRoutineException(
    id: $id
    from: $from
    comments: $comments
    undo: $undo
    to: $to
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<RemoveRoutineExceptionMutation, RemoveRoutineExceptionMutationVariables>;
export const RoutineOccurrenceDaysDocument = new TypedDocumentString(`
    query RoutineOccurrenceDays($routineId: ID!, $from: Date!, $to: Date!) {
  routineOccurrenceDays(routineId: $routineId, from: $from, to: $to)
}
    `) as unknown as TypedDocumentString<RoutineOccurrenceDaysQuery, RoutineOccurrenceDaysQueryVariables>;
export const RoutineOccurrencesDocument = new TypedDocumentString(`
    query RoutineOccurrences($from: Date!, $to: Date!, $doneInPeriod: Boolean, $dayList: Boolean) {
  routineOccurrences(
    from: $from
    to: $to
    doneInPeriod: $doneInPeriod
    dayList: $dayList
  ) {
    routineId
    date
    dueDate
    ruleDueDate
    startDate
    lastDate
    lateFrom
    shownDate
    movedFrom
    cancelled
    reason
    archived
    slots {
      ...OccurrenceSlotFields
    }
    days {
      date
      slots {
        ...OccurrenceSlotFields
      }
    }
  }
}
    fragment OccurrenceSlotFields on RoutineSlot {
  index
  fromTime
  dueTime
  optional
  done
  doneAt
  windows
  possible
  endDays
  endTime
  duration
  at
  windowsOn
}`) as unknown as TypedDocumentString<RoutineOccurrencesQuery, RoutineOccurrencesQueryVariables>;
export const ShoppingDataDocument = new TypedDocumentString(`
    query ShoppingData {
  shoppingCategories: categories {
    ...CategoryFields
  }
  shoppingStorages {
    id
    archived
    label
    color
    iconUrl
    position
  }
  shoppingUnits {
    id
    archived
    label
    iconUrl
    position
  }
  shoppingStores {
    id
    archived
    label
    color
    iconUrl
    position
  }
  shoppingProducts {
    ...ShoppingProductFields
  }
}
    fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment ShoppingProductFields on ShoppingProduct {
  id
  archived
  label
  categoryId
  storeId
  url
  note
  unitId
  unit
  unitPrice
  perishable
  storageId
  renewal
  missing
  stockThreshold
  lastPurchasedAt
  lastPrice
  memberIds
  relationIds
  stockTracked
  consumable
  autoStock
  stockLocationId
  updatedAt
}`) as unknown as TypedDocumentString<ShoppingDataQuery, ShoppingDataQueryVariables>;
export const ShoppingListsDocument = new TypedDocumentString(`
    query ShoppingLists($taskId: ID) {
  shoppingLists(taskId: $taskId) {
    id
    archived
    draft
    label
    taskIds
    projectId
    projectIds
    routineOccurrences {
      routineId
      date
    }
    closed
    closedAt
    createdAt
    entryId
    entry {
      ...ShoppingPaidEntryFields
    }
    entryShared
    payment
    items {
      ...ShoppingItemFields
    }
  }
}
    fragment ShoppingItemFields on ShoppingItem {
  id
  shoppingListId
  orderId
  productId
  label
  categoryId
  storeId
  url
  note
  quantity
  unitId
  unit
  unitPrice
  perishable
  storageId
  expiresAt
  purchasedAt
  optional
  deliveryId
  missingFromDelivery
  replacementId
  returnedAt
  returnedQuantity
  refundEntryId
  refundEntry {
    id
    date
    label
    amount
  }
  listSources {
    id
    listId
    label
    quantity
    needed
  }
  covered
  typedQuantity
  computedQuantity
  position
  memberIds
  relationIds
}
fragment ShoppingPaidEntryFields on TreasuryEntry {
  id
  date
  label
  amount
}`) as unknown as TypedDocumentString<ShoppingListsQuery, ShoppingListsQueryVariables>;
export const CreateShoppingUnitDocument = new TypedDocumentString(`
    mutation CreateShoppingUnit($input: LabelInput!) {
  createShoppingUnit(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateShoppingUnitMutation, CreateShoppingUnitMutationVariables>;
export const UpdateShoppingUnitDocument = new TypedDocumentString(`
    mutation UpdateShoppingUnit($id: ID!, $input: LabelPatch!) {
  updateShoppingUnit(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateShoppingUnitMutation, UpdateShoppingUnitMutationVariables>;
export const DeleteShoppingUnitDocument = new TypedDocumentString(`
    mutation DeleteShoppingUnit($id: ID!) {
  deleteShoppingUnit(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingUnitMutation, DeleteShoppingUnitMutationVariables>;
export const CreateShoppingStorageDocument = new TypedDocumentString(`
    mutation CreateShoppingStorage($input: LabelColorInput!) {
  createShoppingStorage(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateShoppingStorageMutation, CreateShoppingStorageMutationVariables>;
export const UpdateShoppingStorageDocument = new TypedDocumentString(`
    mutation UpdateShoppingStorage($id: ID!, $input: LabelColorPatch!) {
  updateShoppingStorage(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateShoppingStorageMutation, UpdateShoppingStorageMutationVariables>;
export const DeleteShoppingStorageDocument = new TypedDocumentString(`
    mutation DeleteShoppingStorage($id: ID!) {
  deleteShoppingStorage(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingStorageMutation, DeleteShoppingStorageMutationVariables>;
export const DuplicateShoppingItemDocument = new TypedDocumentString(`
    mutation DuplicateShoppingItem($id: ID!) {
  duplicateShoppingItem(id: $id) {
    id
  }
}
    `) as unknown as TypedDocumentString<DuplicateShoppingItemMutation, DuplicateShoppingItemMutationVariables>;
export const CreateShoppingStoreDocument = new TypedDocumentString(`
    mutation CreateShoppingStore($input: LabelColorInput!) {
  createShoppingStore(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateShoppingStoreMutation, CreateShoppingStoreMutationVariables>;
export const UpdateShoppingStoreDocument = new TypedDocumentString(`
    mutation UpdateShoppingStore($id: ID!, $input: LabelColorPatch!) {
  updateShoppingStore(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateShoppingStoreMutation, UpdateShoppingStoreMutationVariables>;
export const DeleteShoppingStoreDocument = new TypedDocumentString(`
    mutation DeleteShoppingStore($id: ID!) {
  deleteShoppingStore(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingStoreMutation, DeleteShoppingStoreMutationVariables>;
export const CreateShoppingProductDocument = new TypedDocumentString(`
    mutation CreateShoppingProduct($input: ShoppingProductInput!, $stock: ProductStockPatch) {
  createShoppingProduct(input: $input, stock: $stock) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateShoppingProductMutation, CreateShoppingProductMutationVariables>;
export const UpdateShoppingProductDocument = new TypedDocumentString(`
    mutation UpdateShoppingProduct($id: ID!, $input: ShoppingProductPatch!) {
  updateShoppingProduct(id: $id, input: $input) {
    ...ShoppingProductFields
  }
}
    fragment ShoppingProductFields on ShoppingProduct {
  id
  archived
  label
  categoryId
  storeId
  url
  note
  unitId
  unit
  unitPrice
  perishable
  storageId
  renewal
  missing
  stockThreshold
  lastPurchasedAt
  lastPrice
  memberIds
  relationIds
  stockTracked
  consumable
  autoStock
  stockLocationId
  updatedAt
}`) as unknown as TypedDocumentString<UpdateShoppingProductMutation, UpdateShoppingProductMutationVariables>;
export const SetShoppingProductsMissingDocument = new TypedDocumentString(`
    mutation SetShoppingProductsMissing($ids: [ID!]!, $missing: Boolean!) {
  setShoppingProductsMissing(ids: $ids, missing: $missing)
}
    `) as unknown as TypedDocumentString<SetShoppingProductsMissingMutation, SetShoppingProductsMissingMutationVariables>;
export const DeleteShoppingProductDocument = new TypedDocumentString(`
    mutation DeleteShoppingProduct($id: ID!) {
  deleteShoppingProduct(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingProductMutation, DeleteShoppingProductMutationVariables>;
export const CreateShoppingListDocument = new TypedDocumentString(`
    mutation CreateShoppingList($label: String!, $taskIds: [ID!]!, $missing: Boolean!, $listIds: [ID!], $projectId: ID, $draft: Boolean) {
  createShoppingList(
    label: $label
    taskIds: $taskIds
    missing: $missing
    listIds: $listIds
    projectId: $projectId
    draft: $draft
  ) {
    shoppingList {
      id
    }
    lists {
      added
      covered
    }
  }
}
    `) as unknown as TypedDocumentString<CreateShoppingListMutation, CreateShoppingListMutationVariables>;
export const UpdateShoppingListDocument = new TypedDocumentString(`
    mutation UpdateShoppingList($id: ID!, $label: String, $taskIds: [ID!], $projectId: ID, $routineOccurrences: [ShoppingListRoutineOccurrenceInput!]) {
  updateShoppingList(
    id: $id
    label: $label
    taskIds: $taskIds
    projectId: $projectId
    routineOccurrences: $routineOccurrences
  ) {
    id
    label
    taskIds
    projectId
    projectIds
    routineOccurrences {
      routineId
      date
    }
    closed
  }
}
    `) as unknown as TypedDocumentString<UpdateShoppingListMutation, UpdateShoppingListMutationVariables>;
export const SetShoppingListClosedDocument = new TypedDocumentString(`
    mutation SetShoppingListClosed($id: ID!, $closed: Boolean!) {
  setShoppingListClosed(id: $id, closed: $closed)
}
    `) as unknown as TypedDocumentString<SetShoppingListClosedMutation, SetShoppingListClosedMutationVariables>;
export const DuplicateShoppingListDocument = new TypedDocumentString(`
    mutation DuplicateShoppingList($id: ID!) {
  duplicateShoppingList(id: $id) {
    id
  }
}
    `) as unknown as TypedDocumentString<DuplicateShoppingListMutation, DuplicateShoppingListMutationVariables>;
export const AttachShoppingListEntryDocument = new TypedDocumentString(`
    mutation AttachShoppingListEntry($id: ID!, $entryId: ID) {
  attachShoppingListEntry(id: $id, entryId: $entryId) {
    id
  }
}
    `) as unknown as TypedDocumentString<AttachShoppingListEntryMutation, AttachShoppingListEntryMutationVariables>;
export const DeleteShoppingListDocument = new TypedDocumentString(`
    mutation DeleteShoppingList($id: ID!) {
  deleteShoppingList(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingListMutation, DeleteShoppingListMutationVariables>;
export const AddShoppingItemDocument = new TypedDocumentString(`
    mutation AddShoppingItem($shoppingListId: ID, $orderId: ID, $input: ShoppingItemInput!) {
  addShoppingItem(
    shoppingListId: $shoppingListId
    orderId: $orderId
    input: $input
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddShoppingItemMutation, AddShoppingItemMutationVariables>;
export const AddShoppingProductsDocument = new TypedDocumentString(`
    mutation AddShoppingProducts($shoppingListId: ID, $orderId: ID, $productIds: [ID!]!) {
  addShoppingProducts(
    shoppingListId: $shoppingListId
    orderId: $orderId
    productIds: $productIds
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddShoppingProductsMutation, AddShoppingProductsMutationVariables>;
export const UpdateShoppingItemDocument = new TypedDocumentString(`
    mutation UpdateShoppingItem($id: ID!, $input: ShoppingItemPatch!) {
  updateShoppingItem(id: $id, input: $input) {
    ...ShoppingItemFields
  }
}
    fragment ShoppingItemFields on ShoppingItem {
  id
  shoppingListId
  orderId
  productId
  label
  categoryId
  storeId
  url
  note
  quantity
  unitId
  unit
  unitPrice
  perishable
  storageId
  expiresAt
  purchasedAt
  optional
  deliveryId
  missingFromDelivery
  replacementId
  returnedAt
  returnedQuantity
  refundEntryId
  refundEntry {
    id
    date
    label
    amount
  }
  listSources {
    id
    listId
    label
    quantity
    needed
  }
  covered
  typedQuantity
  computedQuantity
  position
  memberIds
  relationIds
}`) as unknown as TypedDocumentString<UpdateShoppingItemMutation, UpdateShoppingItemMutationVariables>;
export const SetShoppingItemPurchasedDocument = new TypedDocumentString(`
    mutation SetShoppingItemPurchased($id: ID!, $purchased: Boolean!) {
  setShoppingItemPurchased(id: $id, purchased: $purchased)
}
    `) as unknown as TypedDocumentString<SetShoppingItemPurchasedMutation, SetShoppingItemPurchasedMutationVariables>;
export const SaveShoppingItemAsProductDocument = new TypedDocumentString(`
    mutation SaveShoppingItemAsProduct($id: ID!) {
  saveShoppingItemAsProduct(id: $id) {
    id
  }
}
    `) as unknown as TypedDocumentString<SaveShoppingItemAsProductMutation, SaveShoppingItemAsProductMutationVariables>;
export const DeleteShoppingItemDocument = new TypedDocumentString(`
    mutation DeleteShoppingItem($id: ID!) {
  deleteShoppingItem(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingItemMutation, DeleteShoppingItemMutationVariables>;
export const ShoppingUnitUsageDocument = new TypedDocumentString(`
    query ShoppingUnitUsage {
  shoppingUnitUsage {
    id
    count
  }
}
    `) as unknown as TypedDocumentString<ShoppingUnitUsageQuery, ShoppingUnitUsageQueryVariables>;
export const ShoppingCategoryUsageDocument = new TypedDocumentString(`
    query ShoppingCategoryUsage {
  shoppingCategoryUsage {
    id
    count
  }
}
    `) as unknown as TypedDocumentString<ShoppingCategoryUsageQuery, ShoppingCategoryUsageQueryVariables>;
export const ShoppingOrdersDocument = new TypedDocumentString(`
    query ShoppingOrders {
  shoppingOrders {
    ...ShoppingOrderFields
    deliveries {
      ...ShoppingDeliveryFields
    }
    items {
      ...ShoppingItemFields
    }
  }
}
    fragment ShoppingItemFields on ShoppingItem {
  id
  shoppingListId
  orderId
  productId
  label
  categoryId
  storeId
  url
  note
  quantity
  unitId
  unit
  unitPrice
  perishable
  storageId
  expiresAt
  purchasedAt
  optional
  deliveryId
  missingFromDelivery
  replacementId
  returnedAt
  returnedQuantity
  refundEntryId
  refundEntry {
    id
    date
    label
    amount
  }
  listSources {
    id
    listId
    label
    quantity
    needed
  }
  covered
  typedQuantity
  computedQuantity
  position
  memberIds
  relationIds
}
fragment ShoppingDeliveryFields on ShoppingDelivery {
  id
  orderId
  label
  trackingUrl
  pickup
  windowFrom
  windowTo
  address
  lat
  lon
  receivedAt
  position
}
fragment ShoppingPaidEntryFields on TreasuryEntry {
  id
  date
  label
  amount
}
fragment ShoppingOrderFields on ShoppingOrder {
  id
  label
  shoppingListId
  storeId
  date
  number
  url
  projectId
  entryId
  entry {
    ...ShoppingPaidEntryFields
  }
  entryShared
  archived
  createdAt
}`) as unknown as TypedDocumentString<ShoppingOrdersQuery, ShoppingOrdersQueryVariables>;
export const ExpectedDeliveriesDocument = new TypedDocumentString(`
    query ExpectedDeliveries($from: Date!, $to: Date!, $includeArchived: Boolean, $receivedInPeriod: Boolean) {
  expectedDeliveries(
    from: $from
    to: $to
    includeArchived: $includeArchived
    receivedInPeriod: $receivedInPeriod
  ) {
    ...ShoppingDeliveryFields
    archived
    order {
      id
      label
      url
    }
    items {
      ...ShoppingItemFields
    }
  }
}
    fragment ShoppingItemFields on ShoppingItem {
  id
  shoppingListId
  orderId
  productId
  label
  categoryId
  storeId
  url
  note
  quantity
  unitId
  unit
  unitPrice
  perishable
  storageId
  expiresAt
  purchasedAt
  optional
  deliveryId
  missingFromDelivery
  replacementId
  returnedAt
  returnedQuantity
  refundEntryId
  refundEntry {
    id
    date
    label
    amount
  }
  listSources {
    id
    listId
    label
    quantity
    needed
  }
  covered
  typedQuantity
  computedQuantity
  position
  memberIds
  relationIds
}
fragment ShoppingDeliveryFields on ShoppingDelivery {
  id
  orderId
  label
  trackingUrl
  pickup
  windowFrom
  windowTo
  address
  lat
  lon
  receivedAt
  position
}`) as unknown as TypedDocumentString<ExpectedDeliveriesQuery, ExpectedDeliveriesQueryVariables>;
export const CreateShoppingOrderDocument = new TypedDocumentString(`
    mutation CreateShoppingOrder($shoppingListId: ID, $input: ShoppingOrderInput!) {
  createShoppingOrder(shoppingListId: $shoppingListId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateShoppingOrderMutation, CreateShoppingOrderMutationVariables>;
export const UpdateShoppingOrderDocument = new TypedDocumentString(`
    mutation UpdateShoppingOrder($id: ID!, $input: ShoppingOrderPatch!) {
  updateShoppingOrder(id: $id, input: $input) {
    ...ShoppingOrderFields
  }
}
    fragment ShoppingPaidEntryFields on TreasuryEntry {
  id
  date
  label
  amount
}
fragment ShoppingOrderFields on ShoppingOrder {
  id
  label
  shoppingListId
  storeId
  date
  number
  url
  projectId
  entryId
  entry {
    ...ShoppingPaidEntryFields
  }
  entryShared
  archived
  createdAt
}`) as unknown as TypedDocumentString<UpdateShoppingOrderMutation, UpdateShoppingOrderMutationVariables>;
export const DeleteShoppingOrderDocument = new TypedDocumentString(`
    mutation DeleteShoppingOrder($id: ID!) {
  deleteShoppingOrder(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingOrderMutation, DeleteShoppingOrderMutationVariables>;
export const SetShoppingOrderListDocument = new TypedDocumentString(`
    mutation SetShoppingOrderList($id: ID!, $shoppingListId: ID, $positions: [ShoppingItemPositionInput!]) {
  setShoppingOrderList(
    id: $id
    shoppingListId: $shoppingListId
    positions: $positions
  ) {
    orderId
    positions {
      id
      position
    }
  }
}
    `) as unknown as TypedDocumentString<SetShoppingOrderListMutation, SetShoppingOrderListMutationVariables>;
export const AttachShoppingOrderEntryDocument = new TypedDocumentString(`
    mutation AttachShoppingOrderEntry($id: ID!, $entryId: ID) {
  attachShoppingOrderEntry(id: $id, entryId: $entryId) {
    id
  }
}
    `) as unknown as TypedDocumentString<AttachShoppingOrderEntryMutation, AttachShoppingOrderEntryMutationVariables>;
export const CreateShoppingDeliveryDocument = new TypedDocumentString(`
    mutation CreateShoppingDelivery($orderId: ID!, $input: ShoppingDeliveryInput!) {
  createShoppingDelivery(orderId: $orderId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateShoppingDeliveryMutation, CreateShoppingDeliveryMutationVariables>;
export const UpdateShoppingDeliveryDocument = new TypedDocumentString(`
    mutation UpdateShoppingDelivery($id: ID!, $input: ShoppingDeliveryPatch!) {
  updateShoppingDelivery(id: $id, input: $input) {
    ...ShoppingDeliveryFields
  }
}
    fragment ShoppingDeliveryFields on ShoppingDelivery {
  id
  orderId
  label
  trackingUrl
  pickup
  windowFrom
  windowTo
  address
  lat
  lon
  receivedAt
  position
}`) as unknown as TypedDocumentString<UpdateShoppingDeliveryMutation, UpdateShoppingDeliveryMutationVariables>;
export const DeleteShoppingDeliveryDocument = new TypedDocumentString(`
    mutation DeleteShoppingDelivery($id: ID!) {
  deleteShoppingDelivery(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteShoppingDeliveryMutation, DeleteShoppingDeliveryMutationVariables>;
export const SetShoppingDeliveryReceivedDocument = new TypedDocumentString(`
    mutation SetShoppingDeliveryReceived($id: ID!, $received: Boolean!) {
  setShoppingDeliveryReceived(id: $id, received: $received)
}
    `) as unknown as TypedDocumentString<SetShoppingDeliveryReceivedMutation, SetShoppingDeliveryReceivedMutationVariables>;
export const SetShoppingItemMissingDocument = new TypedDocumentString(`
    mutation SetShoppingItemMissing($id: ID!, $missing: Boolean!) {
  setShoppingItemMissing(id: $id, missing: $missing)
}
    `) as unknown as TypedDocumentString<SetShoppingItemMissingMutation, SetShoppingItemMissingMutationVariables>;
export const UpdateShoppingPurchaseDocument = new TypedDocumentString(`
    mutation UpdateShoppingPurchase($id: ID!, $input: ShoppingPurchasePatch!) {
  updateShoppingPurchase(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateShoppingPurchaseMutation, UpdateShoppingPurchaseMutationVariables>;
export const SetShoppingItemReturnDocument = new TypedDocumentString(`
    mutation SetShoppingItemReturn($id: ID!, $input: ShoppingReturnPatch!) {
  setShoppingItemReturn(id: $id, input: $input)
}
    `) as unknown as TypedDocumentString<SetShoppingItemReturnMutation, SetShoppingItemReturnMutationVariables>;
export const CancelShoppingItemReturnDocument = new TypedDocumentString(`
    mutation CancelShoppingItemReturn($id: ID!) {
  cancelShoppingItemReturn(id: $id)
}
    `) as unknown as TypedDocumentString<CancelShoppingItemReturnMutation, CancelShoppingItemReturnMutationVariables>;
export const StockLocationsDocument = new TypedDocumentString(`
    query StockLocations {
  stockLocations {
    id
    archived
    label
    color
    iconUrl
    parentId
    position
  }
}
    `) as unknown as TypedDocumentString<StockLocationsQuery, StockLocationsQueryVariables>;
export const StockLinesDocument = new TypedDocumentString(`
    query StockLines {
  stockLines {
    id
    productId
    locationId
    quantity
    lots {
      id
      quantity
      expiresAt
      createdAt
    }
  }
}
    `) as unknown as TypedDocumentString<StockLinesQuery, StockLinesQueryVariables>;
export const ExpiringLotsDocument = new TypedDocumentString(`
    query ExpiringLots($days: Int!) {
  expiringLots(days: $days) {
    id
    locationId
    quantity
    expiresAt
    product {
      id
      label
      unit
    }
  }
}
    `) as unknown as TypedDocumentString<ExpiringLotsQuery, ExpiringLotsQueryVariables>;
export const StockMovementsDocument = new TypedDocumentString(`
    query StockMovements($productId: ID) {
  stockMovements(productId: $productId) {
    id
    productId
    productLabel
    unit
    locationId
    lotId
    kind
    quantity
    date
    note
    source
    shoppingListId
    listId
  }
}
    `) as unknown as TypedDocumentString<StockMovementsQuery, StockMovementsQueryVariables>;
export const ProductStockDocument = new TypedDocumentString(`
    query ProductStock {
  productStock {
    productId
    quantity
    history
  }
}
    `) as unknown as TypedDocumentString<ProductStockQuery, ProductStockQueryVariables>;
export const CreateStockLocationDocument = new TypedDocumentString(`
    mutation CreateStockLocation($input: StockLocationInput!) {
  createStockLocation(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateStockLocationMutation, CreateStockLocationMutationVariables>;
export const UpdateStockLocationDocument = new TypedDocumentString(`
    mutation UpdateStockLocation($id: ID!, $input: TreeItemPatch!) {
  updateStockLocation(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateStockLocationMutation, UpdateStockLocationMutationVariables>;
export const MoveStockLocationDocument = new TypedDocumentString(`
    mutation MoveStockLocation($id: ID!, $parentId: ID, $index: Int) {
  moveStockLocation(id: $id, parentId: $parentId, index: $index)
}
    `) as unknown as TypedDocumentString<MoveStockLocationMutation, MoveStockLocationMutationVariables>;
export const DeleteStockLocationDocument = new TypedDocumentString(`
    mutation DeleteStockLocation($id: ID!) {
  deleteStockLocation(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteStockLocationMutation, DeleteStockLocationMutationVariables>;
export const AddToStockDocument = new TypedDocumentString(`
    mutation AddToStock($input: StockAddInput!) {
  addToStock(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddToStockMutation, AddToStockMutationVariables>;
export const UpdateStockLotDocument = new TypedDocumentString(`
    mutation UpdateStockLot($id: ID!, $input: StockLotPatch!) {
  updateStockLot(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateStockLotMutation, UpdateStockLotMutationVariables>;
export const SetStockLotQuantityDocument = new TypedDocumentString(`
    mutation SetStockLotQuantity($id: ID!, $quantity: Float!) {
  setStockLotQuantity(id: $id, quantity: $quantity)
}
    `) as unknown as TypedDocumentString<SetStockLotQuantityMutation, SetStockLotQuantityMutationVariables>;
export const DeleteStockLotDocument = new TypedDocumentString(`
    mutation DeleteStockLot($id: ID!) {
  deleteStockLot(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteStockLotMutation, DeleteStockLotMutationVariables>;
export const MoveStockDocument = new TypedDocumentString(`
    mutation MoveStock($input: StockMoveInput!) {
  moveStock(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<MoveStockMutation, MoveStockMutationVariables>;
export const SetProductStockDocument = new TypedDocumentString(`
    mutation SetProductStock($id: ID!, $input: ProductStockPatch!) {
  setProductStock(id: $id, input: $input)
}
    `) as unknown as TypedDocumentString<SetProductStockMutation, SetProductStockMutationVariables>;
export const AddStockPurchaseDocument = new TypedDocumentString(`
    mutation AddStockPurchase($input: StockPurchaseInput!) {
  addStockPurchase(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddStockPurchaseMutation, AddStockPurchaseMutationVariables>;
export const TaskAutomationsDocument = new TypedDocumentString(`
    query TaskAutomations {
  taskAutomations {
    ...TaskAutomationFields
  }
}
    fragment TaskAutomationFields on TaskAutomation {
  id
  label
  color
  iconUrl
  position
  archived
  enabled
  trigger
  condition
  actions
}`) as unknown as TypedDocumentString<TaskAutomationsQuery, TaskAutomationsQueryVariables>;
export const CreateTaskAutomationDocument = new TypedDocumentString(`
    mutation CreateTaskAutomation($input: TaskAutomationInput!) {
  createTaskAutomation(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTaskAutomationMutation, CreateTaskAutomationMutationVariables>;
export const UpdateTaskAutomationDocument = new TypedDocumentString(`
    mutation UpdateTaskAutomation($id: ID!, $input: TaskAutomationPatch!) {
  updateTaskAutomation(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTaskAutomationMutation, UpdateTaskAutomationMutationVariables>;
export const DeleteTaskAutomationDocument = new TypedDocumentString(`
    mutation DeleteTaskAutomation($id: ID!) {
  deleteTaskAutomation(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTaskAutomationMutation, DeleteTaskAutomationMutationVariables>;
export const TasksDataDocument = new TypedDocumentString(`
    query TasksData {
  tasks {
    ...TaskFields
  }
  contributors {
    ...ContributorFields
  }
  taskStatuses {
    ...TaskLabelFields
    category
  }
  taskPriorities {
    id
    archived
    label
    color
    iconUrl
    position
  }
  taskTypes {
    id
    archived
    label
    color
    iconUrl
    position
  }
  taskCategories: categories {
    ...CategoryFields
  }
  milestones {
    ...MilestoneFields
  }
  sprints {
    ...SprintFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment ContributorFields on Contributor {
  id
  archived
  name
  handle
  avatarUrl
  isMe
  projectIds
  link
  relationId
  contactId
  linkName
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  keptDetails
}
fragment SprintFields on Sprint {
  id
  archived
  projectId
  label
  goal
  startDate
  endDate
}
fragment MilestoneFields on Milestone {
  id
  archived
  projectId
  label
  description
  dueDate
  position
}
fragment TaskLabelFields on TaskStatus {
  id
  archived
  label
  color
  iconUrl
  position
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}
fragment TaskFields on Task {
  id
  number
  label
  description
  projectId
  statusId
  priorityId
  typeId
  effort
  duration
  startDate
  endDate
  parentId
  milestoneId
  sprintIds
  deadline
  minDate
  effectiveDeadline
  effectiveMinDate
  dueDay
  deadlineSource
  minDateSource
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    priorityId
    milestoneId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    slotCondition
    hours
    location
    locationLat
    locationLon
    minDate
    deadline
  }
  cancelled
  position
  archived
  draft
  draftByCascade
  createdAt
  updatedAt
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  categoryIds
  blockingIds
  blockedByIds
  relatedIds
  commentCount
  trackedSeconds
  closed
  closedAt
  closeReason
  githubLinked
  githubUrl
  githubNumber
  importRef
  githubState
  githubSendable
  slotCondition
  hours
  ownHours: hours
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
}`) as unknown as TypedDocumentString<TasksDataQuery, TasksDataQueryVariables>;
export const CreateTaskDocument = new TypedDocumentString(`
    mutation CreateTask($input: TaskInput!, $draft: Boolean) {
  createTask(input: $input, draft: $draft) {
    ...TaskFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}
fragment TaskFields on Task {
  id
  number
  label
  description
  projectId
  statusId
  priorityId
  typeId
  effort
  duration
  startDate
  endDate
  parentId
  milestoneId
  sprintIds
  deadline
  minDate
  effectiveDeadline
  effectiveMinDate
  dueDay
  deadlineSource
  minDateSource
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    priorityId
    milestoneId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    slotCondition
    hours
    location
    locationLat
    locationLon
    minDate
    deadline
  }
  cancelled
  position
  archived
  draft
  draftByCascade
  createdAt
  updatedAt
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  categoryIds
  blockingIds
  blockedByIds
  relatedIds
  commentCount
  trackedSeconds
  closed
  closedAt
  closeReason
  githubLinked
  githubUrl
  githubNumber
  importRef
  githubState
  githubSendable
  slotCondition
  hours
  ownHours: hours
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
}`) as unknown as TypedDocumentString<CreateTaskMutation, CreateTaskMutationVariables>;
export const UpdateTaskDocument = new TypedDocumentString(`
    mutation UpdateTask($id: ID!, $input: TaskUpdateInput!, $restoring: Boolean) {
  updateTask(id: $id, input: $input, restoring: $restoring) {
    ...TaskFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment DeadTimeFields on DeadTime {
  label
  minutes
  ringtone
}
fragment FieldOriginFields on FieldOrigin {
  field
  state
  source
  sourceId
}
fragment TaskFields on Task {
  id
  number
  label
  description
  projectId
  statusId
  priorityId
  typeId
  effort
  duration
  startDate
  endDate
  parentId
  milestoneId
  sprintIds
  deadline
  minDate
  effectiveDeadline
  effectiveMinDate
  dueDay
  deadlineSource
  minDateSource
  inheritedFields
  inheritance {
    ...FieldOriginFields
  }
  effective {
    projectId
    priorityId
    milestoneId
    assigneeIds
    beneficiaryIds
    beneficiaryRelationIds
    slotCondition
    hours
    location
    locationLat
    locationLon
    minDate
    deadline
  }
  cancelled
  position
  archived
  draft
  draftByCascade
  createdAt
  updatedAt
  assigneeIds
  beneficiaryIds
  beneficiaryRelationIds
  libraryDocumentIds
  projectResourceIds
  categoryIds
  blockingIds
  blockedByIds
  relatedIds
  commentCount
  trackedSeconds
  closed
  closedAt
  closeReason
  githubLinked
  githubUrl
  githubNumber
  importRef
  githubState
  githubSendable
  slotCondition
  hours
  ownHours: hours
  location
  locationLat
  locationLon
  links {
    url
    label
  }
  reminders {
    ...ReminderFields
  }
  deadTimes {
    ...DeadTimeFields
  }
  savedCountdownIds
}`) as unknown as TypedDocumentString<UpdateTaskMutation, UpdateTaskMutationVariables>;
export const DuplicateTaskDocument = new TypedDocumentString(`
    mutation DuplicateTask($id: ID!, $includeSubtasks: Boolean!) {
  duplicateTask(id: $id, includeSubtasks: $includeSubtasks) {
    id
    number
  }
}
    `) as unknown as TypedDocumentString<DuplicateTaskMutation, DuplicateTaskMutationVariables>;
export const MoveTaskDocument = new TypedDocumentString(`
    mutation MoveTask($id: ID!, $beforeId: ID, $parentId: ID) {
  moveTask(id: $id, beforeId: $beforeId, parentId: $parentId) {
    id
  }
}
    `) as unknown as TypedDocumentString<MoveTaskMutation, MoveTaskMutationVariables>;
export const AddTaskBlockDocument = new TypedDocumentString(`
    mutation AddTaskBlock($blockerId: ID!, $blockedId: ID!) {
  addTaskBlock(blockerId: $blockerId, blockedId: $blockedId)
}
    `) as unknown as TypedDocumentString<AddTaskBlockMutation, AddTaskBlockMutationVariables>;
export const RemoveTaskBlockDocument = new TypedDocumentString(`
    mutation RemoveTaskBlock($blockerId: ID!, $blockedId: ID!) {
  removeTaskBlock(blockerId: $blockerId, blockedId: $blockedId)
}
    `) as unknown as TypedDocumentString<RemoveTaskBlockMutation, RemoveTaskBlockMutationVariables>;
export const AddTaskRelationDocument = new TypedDocumentString(`
    mutation AddTaskRelation($taskId: ID!, $otherId: ID!) {
  addTaskRelation(taskId: $taskId, otherId: $otherId)
}
    `) as unknown as TypedDocumentString<AddTaskRelationMutation, AddTaskRelationMutationVariables>;
export const RemoveTaskRelationDocument = new TypedDocumentString(`
    mutation RemoveTaskRelation($taskId: ID!, $otherId: ID!) {
  removeTaskRelation(taskId: $taskId, otherId: $otherId)
}
    `) as unknown as TypedDocumentString<RemoveTaskRelationMutation, RemoveTaskRelationMutationVariables>;
export const CreateTaskStatusDocument = new TypedDocumentString(`
    mutation CreateTaskStatus($input: TaskLabelInput!) {
  createTaskStatus(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTaskStatusMutation, CreateTaskStatusMutationVariables>;
export const UpdateTaskStatusDocument = new TypedDocumentString(`
    mutation UpdateTaskStatus($id: ID!, $input: TaskLabelUpdateInput!) {
  updateTaskStatus(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTaskStatusMutation, UpdateTaskStatusMutationVariables>;
export const DeleteTaskStatusDocument = new TypedDocumentString(`
    mutation DeleteTaskStatus($id: ID!) {
  deleteTaskStatus(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTaskStatusMutation, DeleteTaskStatusMutationVariables>;
export const CreateTaskPriorityDocument = new TypedDocumentString(`
    mutation CreateTaskPriority($input: TaskLabelInput!) {
  createTaskPriority(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTaskPriorityMutation, CreateTaskPriorityMutationVariables>;
export const UpdateTaskPriorityDocument = new TypedDocumentString(`
    mutation UpdateTaskPriority($id: ID!, $input: TaskLabelUpdateInput!) {
  updateTaskPriority(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTaskPriorityMutation, UpdateTaskPriorityMutationVariables>;
export const DeleteTaskPriorityDocument = new TypedDocumentString(`
    mutation DeleteTaskPriority($id: ID!) {
  deleteTaskPriority(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTaskPriorityMutation, DeleteTaskPriorityMutationVariables>;
export const CreateTaskTypeDocument = new TypedDocumentString(`
    mutation CreateTaskType($input: TaskLabelInput!) {
  createTaskType(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTaskTypeMutation, CreateTaskTypeMutationVariables>;
export const UpdateTaskTypeDocument = new TypedDocumentString(`
    mutation UpdateTaskType($id: ID!, $input: TaskLabelUpdateInput!) {
  updateTaskType(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTaskTypeMutation, UpdateTaskTypeMutationVariables>;
export const DeleteTaskTypeDocument = new TypedDocumentString(`
    mutation DeleteTaskType($id: ID!) {
  deleteTaskType(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTaskTypeMutation, DeleteTaskTypeMutationVariables>;
export const SetTasksClosedDocument = new TypedDocumentString(`
    mutation SetTasksClosed($ids: [ID!]!, $closed: Boolean!, $reason: TaskCloseReason, $restoring: Boolean) {
  setTasksClosed(
    ids: $ids
    closed: $closed
    reason: $reason
    restoring: $restoring
  )
}
    `) as unknown as TypedDocumentString<SetTasksClosedMutation, SetTasksClosedMutationVariables>;
export const BulkUpdateTasksDocument = new TypedDocumentString(`
    mutation BulkUpdateTasks($ids: [ID!]!, $changes: BulkTaskInput!, $restoring: Boolean) {
  bulkUpdateTasks(ids: $ids, changes: $changes, restoring: $restoring)
}
    `) as unknown as TypedDocumentString<BulkUpdateTasksMutation, BulkUpdateTasksMutationVariables>;
export const BulkTransferTasksDocument = new TypedDocumentString(`
    mutation BulkTransferTasks($ids: [ID!]!, $projectId: ID) {
  bulkTransferTasks(ids: $ids, projectId: $projectId) {
    removedLinks
    lost
  }
}
    `) as unknown as TypedDocumentString<BulkTransferTasksMutation, BulkTransferTasksMutationVariables>;
export const UndoTaskTransferDocument = new TypedDocumentString(`
    mutation UndoTaskTransfer($moves: [TaskProjectMoveInput!]!, $links: JSON!) {
  undoTaskTransfer(moves: $moves, links: $links)
}
    `) as unknown as TypedDocumentString<UndoTaskTransferMutation, UndoTaskTransferMutationVariables>;
export const BulkSetTasksArchivedDocument = new TypedDocumentString(`
    mutation BulkSetTasksArchived($ids: [ID!]!, $archived: Boolean!) {
  bulkSetTasksArchived(ids: $ids, archived: $archived)
}
    `) as unknown as TypedDocumentString<BulkSetTasksArchivedMutation, BulkSetTasksArchivedMutationVariables>;
export const BulkDeleteTasksDocument = new TypedDocumentString(`
    mutation BulkDeleteTasks($ids: [ID!]!, $deleteSubtasks: Boolean!) {
  bulkDeleteTasks(ids: $ids, deleteSubtasks: $deleteSubtasks)
}
    `) as unknown as TypedDocumentString<BulkDeleteTasksMutation, BulkDeleteTasksMutationVariables>;
export const DoableTasksDocument = new TypedDocumentString(`
    query DoableTasks {
  doableTasks {
    id
    reason
  }
}
    `) as unknown as TypedDocumentString<DoableTasksQuery, DoableTasksQueryVariables>;
export const CreateMilestoneDocument = new TypedDocumentString(`
    mutation CreateMilestone($input: MilestoneInput!) {
  createMilestone(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateMilestoneMutation, CreateMilestoneMutationVariables>;
export const UpdateMilestoneDocument = new TypedDocumentString(`
    mutation UpdateMilestone($id: ID!, $input: MilestoneUpdateInput!) {
  updateMilestone(id: $id, input: $input) {
    ...MilestoneFields
  }
}
    fragment MilestoneFields on Milestone {
  id
  archived
  projectId
  label
  description
  dueDate
  position
}`) as unknown as TypedDocumentString<UpdateMilestoneMutation, UpdateMilestoneMutationVariables>;
export const DeleteMilestoneDocument = new TypedDocumentString(`
    mutation DeleteMilestone($id: ID!) {
  deleteMilestone(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteMilestoneMutation, DeleteMilestoneMutationVariables>;
export const MoveMilestoneDocument = new TypedDocumentString(`
    mutation MoveMilestone($id: ID!, $index: Int!) {
  moveMilestone(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveMilestoneMutation, MoveMilestoneMutationVariables>;
export const CreateSprintDocument = new TypedDocumentString(`
    mutation CreateSprint($projectId: ID!, $input: SprintInput!) {
  createSprint(projectId: $projectId, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateSprintMutation, CreateSprintMutationVariables>;
export const UpdateSprintDocument = new TypedDocumentString(`
    mutation UpdateSprint($id: ID!, $input: SprintPatch!) {
  updateSprint(id: $id, input: $input) {
    ...SprintFields
  }
}
    fragment SprintFields on Sprint {
  id
  archived
  projectId
  label
  goal
  startDate
  endDate
}`) as unknown as TypedDocumentString<UpdateSprintMutation, UpdateSprintMutationVariables>;
export const DeleteSprintDocument = new TypedDocumentString(`
    mutation DeleteSprint($id: ID!) {
  deleteSprint(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteSprintMutation, DeleteSprintMutationVariables>;
export const TaskImportCheckDocument = new TypedDocumentString(`
    query TaskImportCheck($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {
  taskImportCheck(projectId: $projectId, text: $text, choices: $choices)
}
    `) as unknown as TypedDocumentString<TaskImportCheckQuery, TaskImportCheckQueryVariables>;
export const ImportTasksDocument = new TypedDocumentString(`
    mutation ImportTasks($projectId: ID!, $text: String!, $choices: [TaskImportChoiceInput!]) {
  importTasks(projectId: $projectId, text: $text, choices: $choices)
}
    `) as unknown as TypedDocumentString<ImportTasksMutation, ImportTasksMutationVariables>;
export const TimeEntriesDocument = new TypedDocumentString(`
    query TimeEntries($projectId: ID, $since: DateTime, $until: DateTime) {
  timeEntries(projectId: $projectId, since: $since, until: $until) {
    ...TimeEntryFields
  }
}
    fragment TimeEntryFields on TimeEntry {
  id
  projectId
  routines {
    id
    label
  }
  description
  startedAt
  endedAt
  pausedAt
  pausedSeconds
  duration
  taskIds
  documentId
  documentNumber
  events {
    eventId
    occurrenceDate
    label
  }
}`) as unknown as TypedDocumentString<TimeEntriesQuery, TimeEntriesQueryVariables>;
export const RunningTimeEntriesDocument = new TypedDocumentString(`
    query RunningTimeEntries {
  runningTimeEntries {
    ...TimeEntryFields
  }
}
    fragment TimeEntryFields on TimeEntry {
  id
  projectId
  routines {
    id
    label
  }
  description
  startedAt
  endedAt
  pausedAt
  pausedSeconds
  duration
  taskIds
  documentId
  documentNumber
  events {
    eventId
    occurrenceDate
    label
  }
}`) as unknown as TypedDocumentString<RunningTimeEntriesQuery, RunningTimeEntriesQueryVariables>;
export const StartTimerDocument = new TypedDocumentString(`
    mutation StartTimer($input: TimerInput!) {
  startTimer(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<StartTimerMutation, StartTimerMutationVariables>;
export const SetTimerPausedDocument = new TypedDocumentString(`
    mutation SetTimerPaused($id: ID!, $paused: Boolean!) {
  setTimerPaused(id: $id, paused: $paused) {
    id
  }
}
    `) as unknown as TypedDocumentString<SetTimerPausedMutation, SetTimerPausedMutationVariables>;
export const StopTimerDocument = new TypedDocumentString(`
    mutation StopTimer($id: ID!) {
  stopTimer(id: $id) {
    id
    duration
  }
}
    `) as unknown as TypedDocumentString<StopTimerMutation, StopTimerMutationVariables>;
export const StopAllTimersDocument = new TypedDocumentString(`
    mutation StopAllTimers {
  stopAllTimers {
    id
    duration
  }
}
    `) as unknown as TypedDocumentString<StopAllTimersMutation, StopAllTimersMutationVariables>;
export const CreateTimeEntryDocument = new TypedDocumentString(`
    mutation CreateTimeEntry($input: TimeEntryInput!) {
  createTimeEntry(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTimeEntryMutation, CreateTimeEntryMutationVariables>;
export const UpdateTimeEntryDocument = new TypedDocumentString(`
    mutation UpdateTimeEntry($id: ID!, $input: TimeEntryUpdateInput!) {
  updateTimeEntry(id: $id, input: $input) {
    ...TimeEntryFields
  }
}
    fragment TimeEntryFields on TimeEntry {
  id
  projectId
  routines {
    id
    label
  }
  description
  startedAt
  endedAt
  pausedAt
  pausedSeconds
  duration
  taskIds
  documentId
  documentNumber
  events {
    eventId
    occurrenceDate
    label
  }
}`) as unknown as TypedDocumentString<UpdateTimeEntryMutation, UpdateTimeEntryMutationVariables>;
export const LostOnDeleteDocument = new TypedDocumentString(`
    query LostOnDelete($taskIds: [ID!], $routineIds: [ID!], $withSubtree: Boolean, $eventId: ID, $scope: CalendarEventScope, $occurrenceDate: Date, $calendarId: ID, $routineOccurrence: RoutineOccurrenceGoneInput) {
  lostOnDelete(
    taskIds: $taskIds
    routineIds: $routineIds
    withSubtree: $withSubtree
    eventId: $eventId
    scope: $scope
    occurrenceDate: $occurrenceDate
    calendarId: $calendarId
    routineOccurrence: $routineOccurrence
  ) {
    times
    comments
    checklists
    links
    shoppingLists
  }
}
    `) as unknown as TypedDocumentString<LostOnDeleteQuery, LostOnDeleteQueryVariables>;
export const DeleteTimeEntryDocument = new TypedDocumentString(`
    mutation DeleteTimeEntry($id: ID!) {
  deleteTimeEntry(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTimeEntryMutation, DeleteTimeEntryMutationVariables>;
export const TreasuryAccountsDocument = new TypedDocumentString(`
    query TreasuryAccounts {
  treasuryAccounts {
    id
    label
    color
    iconUrl
    openingBalance
    openingDate
    archived
    csvMapping
    entryCount
    collectionCount
    navBadge
    defaultCollection
    balance
  }
}
    `) as unknown as TypedDocumentString<TreasuryAccountsQuery, TreasuryAccountsQueryVariables>;
export const TreasuryEntriesDocument = new TypedDocumentString(`
    query TreasuryEntries($from: Date!, $to: Date!, $accountId: ID) {
  treasuryEntries(from: $from, to: $to, accountId: $accountId) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<TreasuryEntriesQuery, TreasuryEntriesQueryVariables>;
export const TreasuryEntryDocument = new TypedDocumentString(`
    query TreasuryEntry($id: ID!) {
  treasuryEntry(id: $id) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<TreasuryEntryQuery, TreasuryEntryQueryVariables>;
export const ForecastEntriesDocument = new TypedDocumentString(`
    query ForecastEntries {
  forecastEntries {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<ForecastEntriesQuery, ForecastEntriesQueryVariables>;
export const TreasuryProjectionDocument = new TypedDocumentString(`
    query TreasuryProjection($from: Date!, $until: Date!, $accountId: ID, $perAccount: Boolean) {
  treasuryProjection(
    from: $from
    until: $until
    accountId: $accountId
    perAccount: $perAccount
  ) {
    balance
    series {
      date
      balance
      forecast
    }
    accounts {
      accountId
      balance
      series {
        date
        balance
        forecast
      }
    }
    items {
      date
      dueDate
      label
      payerName
      amount
      kind
      overdue
      entryId
      documentId
      importedDocumentId
      recurringInvoiceId
      occurrenceDate
      accountId
      archived
      cardId
      debitMonth
      debitDoneOn
      draft
      parts {
        amount
        contextId
      }
    }
  }
}
    `) as unknown as TypedDocumentString<TreasuryProjectionQuery, TreasuryProjectionQueryVariables>;
export const TreasurySettingsDocument = new TypedDocumentString(`
    query TreasurySettings {
  treasuryCategories: categories {
    ...CategoryFields
    treasuryEntryCount
    treasuryLineCount
    treasuryBudgetCount
  }
  treasuryPaymentMethods {
    id
    archived
    label
    color
    iconUrl
    position
    incoming
    outgoing
    entryCount
  }
  treasuryCounterparties {
    id
    name
    color
    iconUrl
    position
    note
    archived
    entryCount
  }
  treasuryMembers {
    id
    name
    handle
    avatarUrl
    isMe
  }
  treasuryContexts {
    id
    scheduleTypeId
    archived
    label
    color
    iconUrl
    position
    workspaceLabel
    entryCount
    lineCount
    budgetCount
  }
  treasuryRelations {
    ...TreasuryRelationFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment CategoryFields on Category {
  id
  archived
  label
  color
  iconUrl
  parentId
  position
  forEvents
  forTasks
  forRoutines
  forProjects
  forLists
  forTreasury
  forShopping
}
fragment TreasuryRelationFields on TreasuryRelation {
  id
  archived
  name
  note
  contributorId
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  lineCount
  loanLineCount
  budgetCount
  commentCount
}`) as unknown as TypedDocumentString<TreasurySettingsQuery, TreasurySettingsQueryVariables>;
export const TreasuryEntrySearchDocument = new TypedDocumentString(`
    query TreasuryEntrySearch($text: String!) {
  treasuryEntrySearch(text: $text, limit: 20) {
    id
    date
    label
    amount
    status
    recurrence
    archived
    draft
    accountLabel
    lines {
      id
      label
      mode
      value
    }
  }
}
    `) as unknown as TypedDocumentString<TreasuryEntrySearchQuery, TreasuryEntrySearchQueryVariables>;
export const CreateTreasuryPaymentMethodDocument = new TypedDocumentString(`
    mutation CreateTreasuryPaymentMethod($input: TreasuryPaymentMethodInput!) {
  createTreasuryPaymentMethod(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTreasuryPaymentMethodMutation, CreateTreasuryPaymentMethodMutationVariables>;
export const UpdateTreasuryPaymentMethodDocument = new TypedDocumentString(`
    mutation UpdateTreasuryPaymentMethod($id: ID!, $input: TreasuryPaymentMethodPatch!) {
  updateTreasuryPaymentMethod(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTreasuryPaymentMethodMutation, UpdateTreasuryPaymentMethodMutationVariables>;
export const DeleteTreasuryPaymentMethodDocument = new TypedDocumentString(`
    mutation DeleteTreasuryPaymentMethod($id: ID!) {
  deleteTreasuryPaymentMethod(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTreasuryPaymentMethodMutation, DeleteTreasuryPaymentMethodMutationVariables>;
export const CreateTreasuryCounterpartyDocument = new TypedDocumentString(`
    mutation CreateTreasuryCounterparty($input: TreasuryCounterpartyInput!) {
  createTreasuryCounterparty(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTreasuryCounterpartyMutation, CreateTreasuryCounterpartyMutationVariables>;
export const UpdateTreasuryCounterpartyDocument = new TypedDocumentString(`
    mutation UpdateTreasuryCounterparty($id: ID!, $input: TreasuryCounterpartyPatch!) {
  updateTreasuryCounterparty(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTreasuryCounterpartyMutation, UpdateTreasuryCounterpartyMutationVariables>;
export const DeleteTreasuryCounterpartyDocument = new TypedDocumentString(`
    mutation DeleteTreasuryCounterparty($id: ID!) {
  deleteTreasuryCounterparty(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTreasuryCounterpartyMutation, DeleteTreasuryCounterpartyMutationVariables>;
export const CreateTreasuryAccountDocument = new TypedDocumentString(`
    mutation CreateTreasuryAccount($input: TreasuryAccountInput!) {
  createTreasuryAccount(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTreasuryAccountMutation, CreateTreasuryAccountMutationVariables>;
export const UpdateTreasuryAccountDocument = new TypedDocumentString(`
    mutation UpdateTreasuryAccount($id: ID!, $input: TreasuryAccountPatch!) {
  updateTreasuryAccount(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTreasuryAccountMutation, UpdateTreasuryAccountMutationVariables>;
export const DeleteTreasuryAccountDocument = new TypedDocumentString(`
    mutation DeleteTreasuryAccount($id: ID!) {
  deleteTreasuryAccount(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTreasuryAccountMutation, DeleteTreasuryAccountMutationVariables>;
export const CreateTreasuryEntryDocument = new TypedDocumentString(`
    mutation CreateTreasuryEntry($input: TreasuryEntryInput!, $draft: Boolean) {
  createTreasuryEntry(input: $input, draft: $draft) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTreasuryEntryMutation, CreateTreasuryEntryMutationVariables>;
export const UpdateTreasuryEntryDocument = new TypedDocumentString(`
    mutation UpdateTreasuryEntry($id: ID!, $input: TreasuryEntryPatch!) {
  updateTreasuryEntry(id: $id, input: $input) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<UpdateTreasuryEntryMutation, UpdateTreasuryEntryMutationVariables>;
export const AddTreasuryEntryLineDocument = new TypedDocumentString(`
    mutation AddTreasuryEntryLine($entryId: ID!, $input: TreasuryEntryLineInput!) {
  addTreasuryEntryLine(entryId: $entryId, input: $input) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<AddTreasuryEntryLineMutation, AddTreasuryEntryLineMutationVariables>;
export const DuplicateTreasuryEntryLinesDocument = new TypedDocumentString(`
    mutation DuplicateTreasuryEntryLines($lineIds: [ID!]!) {
  duplicateTreasuryEntryLines(lineIds: $lineIds) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<DuplicateTreasuryEntryLinesMutation, DuplicateTreasuryEntryLinesMutationVariables>;
export const UpdateTreasuryEntryLineDocument = new TypedDocumentString(`
    mutation UpdateTreasuryEntryLine($id: ID!, $input: TreasuryEntryLinePatch!, $lists: TreasuryEntryLineLists) {
  updateTreasuryEntryLine(id: $id, input: $input, lists: $lists) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<UpdateTreasuryEntryLineMutation, UpdateTreasuryEntryLineMutationVariables>;
export const RemoveTreasuryEntryLineDocument = new TypedDocumentString(`
    mutation RemoveTreasuryEntryLine($id: ID!) {
  removeTreasuryEntryLine(id: $id) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<RemoveTreasuryEntryLineMutation, RemoveTreasuryEntryLineMutationVariables>;
export const PointTreasuryItemsDocument = new TypedDocumentString(`
    mutation PointTreasuryItems($entryIds: [ID!], $lineIds: [ID!], $occurrences: [TreasuryPointedOccurrenceInput!], $lineOccurrences: [TreasuryPointedLineOccurrenceInput!], $pointed: Boolean!) {
  pointTreasuryItems(
    entryIds: $entryIds
    lineIds: $lineIds
    occurrences: $occurrences
    lineOccurrences: $lineOccurrences
    pointed: $pointed
  ) {
    ...TreasuryEntryFields
  }
}
    fragment LinkedDocumentFields on LinkedDocument {
  id
  source
  kind
  label
  url
  projectId
  place
}
fragment TreasuryEntryFields on TreasuryEntry {
  id
  archived
  draft
  accountId
  accountLabel
  status
  date
  valueDate
  label
  amount
  pointed
  pointedOccurrences
  categoryIds
  contextId
  methodId
  methodLabel
  cardId
  debitMonth
  clientId
  counterpartyId
  payerName
  linkedEntries {
    id
    date
    label
    amount
    status
  }
  projectId
  note
  url
  recurrence
  exceptions
  realizedForecast {
    id
    label
  }
  realizedDate
  realizedPartLabel
  realizations {
    id
    date
    occurrence
    lineId
    entryLabel
    part
    partLineId
    partLabel
    partExpected
    partWithRest
  }
  lines {
    id
    label
    mode
    value
    memberId
    relationId
    loan
    pointed
    pointedOccurrences
    date
    categoryIds
    contextId
    projectId
    counterpartyId
    url
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    documents {
      ...LinkedDocumentFields
    }
    linkedLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    linkedEntries {
      id
      date
      label
      amount
      status
      remainder
    }
  }
  linkedByLines {
    id
    entryId
    entryLabel
    date
    label
    amount
    status
  }
  allocations {
    id
    amount
    documentId
    importedDocumentId
    documentLabel
  }
  documents {
    ...LinkedDocumentFields
  }
}`) as unknown as TypedDocumentString<PointTreasuryItemsMutation, PointTreasuryItemsMutationVariables>;
export const DeleteTreasuryEntryDocument = new TypedDocumentString(`
    mutation DeleteTreasuryEntry($id: ID!) {
  deleteTreasuryEntry(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTreasuryEntryMutation, DeleteTreasuryEntryMutationVariables>;
export const RealizeTreasuryForecastDocument = new TypedDocumentString(`
    mutation RealizeTreasuryForecast($id: ID!, $occurrence: Date!, $date: Date!, $amount: Float!, $intoEntryId: ID, $partLineIds: [ID!], $partRest: Boolean) {
  realizeTreasuryForecast(
    id: $id
    occurrence: $occurrence
    date: $date
    amount: $amount
    intoEntryId: $intoEntryId
    partLineIds: $partLineIds
    partRest: $partRest
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<RealizeTreasuryForecastMutation, RealizeTreasuryForecastMutationVariables>;
export const MoveTreasuryEntriesIntoSplitDocument = new TypedDocumentString(`
    mutation MoveTreasuryEntriesIntoSplit($entryIds: [ID!]!, $targetId: ID!, $copy: Boolean) {
  moveTreasuryEntriesIntoSplit(
    entryIds: $entryIds
    targetId: $targetId
    copy: $copy
  ) {
    id
    label
  }
}
    `) as unknown as TypedDocumentString<MoveTreasuryEntriesIntoSplitMutation, MoveTreasuryEntriesIntoSplitMutationVariables>;
export const TransferTreasuryEntryLinesDocument = new TypedDocumentString(`
    mutation TransferTreasuryEntryLines($lineIds: [ID!]!, $targetId: ID!) {
  transferTreasuryEntryLines(lineIds: $lineIds, targetId: $targetId) {
    id
    label
  }
}
    `) as unknown as TypedDocumentString<TransferTreasuryEntryLinesMutation, TransferTreasuryEntryLinesMutationVariables>;
export const TransferTreasuryEntryLinesToNewEntryDocument = new TypedDocumentString(`
    mutation TransferTreasuryEntryLinesToNewEntry($lineIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $cardId: ID, $debitMonth: String) {
  transferTreasuryEntryLinesToNewEntry(
    lineIds: $lineIds
    accountId: $accountId
    date: $date
    label: $label
    cardId: $cardId
    debitMonth: $debitMonth
  ) {
    id
    label
  }
}
    `) as unknown as TypedDocumentString<TransferTreasuryEntryLinesToNewEntryMutation, TransferTreasuryEntryLinesToNewEntryMutationVariables>;
export const GroupTreasuryEntriesDocument = new TypedDocumentString(`
    mutation GroupTreasuryEntries($entryIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $amount: Float!, $copy: Boolean) {
  groupTreasuryEntries(
    entryIds: $entryIds
    accountId: $accountId
    date: $date
    label: $label
    amount: $amount
    copy: $copy
  ) {
    id
    label
  }
}
    `) as unknown as TypedDocumentString<GroupTreasuryEntriesMutation, GroupTreasuryEntriesMutationVariables>;
export const TreasuryCardsDocument = new TypedDocumentString(`
    query TreasuryCards {
  treasuryCards {
    id
    label
    color
    iconUrl
    position
    archived
    accountId
    methodId
    debitDay
    entryCount
  }
}
    `) as unknown as TypedDocumentString<TreasuryCardsQuery, TreasuryCardsQueryVariables>;
export const TreasuryCardDebitsDocument = new TypedDocumentString(`
    query TreasuryCardDebits($toMonth: String!, $doneFrom: Date, $doneTo: Date, $drafts: Boolean) {
  treasuryCardDebits(
    toMonth: $toMonth
    doneFrom: $doneFrom
    doneTo: $doneTo
    drafts: $drafts
  ) {
    ...TreasuryCardDebitFields
  }
}
    fragment TreasuryCardDebitFields on TreasuryCardDebit {
  cardId
  label
  accountId
  month
  day
  doneOn
  date
  status
  amount
  archived
  entries {
    id
  }
  occurrences {
    entryId
    occurrence
    amount
    counted
  }
}`) as unknown as TypedDocumentString<TreasuryCardDebitsQuery, TreasuryCardDebitsQueryVariables>;
export const CreateTreasuryCardDocument = new TypedDocumentString(`
    mutation CreateTreasuryCard($input: TreasuryCardInput!) {
  createTreasuryCard(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTreasuryCardMutation, CreateTreasuryCardMutationVariables>;
export const UpdateTreasuryCardDocument = new TypedDocumentString(`
    mutation UpdateTreasuryCard($id: ID!, $input: TreasuryCardPatch!) {
  updateTreasuryCard(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateTreasuryCardMutation, UpdateTreasuryCardMutationVariables>;
export const DeleteTreasuryCardDocument = new TypedDocumentString(`
    mutation DeleteTreasuryCard($id: ID!) {
  deleteTreasuryCard(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTreasuryCardMutation, DeleteTreasuryCardMutationVariables>;
export const SetTreasuryCardDebitDoneDocument = new TypedDocumentString(`
    mutation SetTreasuryCardDebitDone($cardId: ID!, $month: String!, $date: Date) {
  setTreasuryCardDebitDone(cardId: $cardId, month: $month, date: $date) {
    cardId
  }
}
    `) as unknown as TypedDocumentString<SetTreasuryCardDebitDoneMutation, SetTreasuryCardDebitDoneMutationVariables>;
export const SetTreasuryBadgeAccountDocument = new TypedDocumentString(`
    mutation SetTreasuryBadgeAccount($accountId: ID) {
  setTreasuryBadgeAccount(accountId: $accountId)
}
    `) as unknown as TypedDocumentString<SetTreasuryBadgeAccountMutation, SetTreasuryBadgeAccountMutationVariables>;
export const SetDefaultCollectionAccountDocument = new TypedDocumentString(`
    mutation SetDefaultCollectionAccount($accountId: ID) {
  setDefaultCollectionAccount(accountId: $accountId)
}
    `) as unknown as TypedDocumentString<SetDefaultCollectionAccountMutation, SetDefaultCollectionAccountMutationVariables>;
export const InvoiceTreasuryCategoriesDocument = new TypedDocumentString(`
    query InvoiceTreasuryCategories {
  invoiceTreasuryCategories {
    invoiceCategoryIds
    creditNoteCategoryIds
  }
}
    `) as unknown as TypedDocumentString<InvoiceTreasuryCategoriesQuery, InvoiceTreasuryCategoriesQueryVariables>;
export const SetInvoiceTreasuryCategoriesDocument = new TypedDocumentString(`
    mutation SetInvoiceTreasuryCategories($invoiceCategoryIds: [ID!], $creditNoteCategoryIds: [ID!]) {
  setInvoiceTreasuryCategories(
    invoiceCategoryIds: $invoiceCategoryIds
    creditNoteCategoryIds: $creditNoteCategoryIds
  )
}
    `) as unknown as TypedDocumentString<SetInvoiceTreasuryCategoriesMutation, SetInvoiceTreasuryCategoriesMutationVariables>;
export const AddTreasuryMemberDocument = new TypedDocumentString(`
    mutation AddTreasuryMember($contributorId: ID, $name: String, $confirmLoss: Boolean) {
  addTreasuryMember(
    contributorId: $contributorId
    name: $name
    confirmLoss: $confirmLoss
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddTreasuryMemberMutation, AddTreasuryMemberMutationVariables>;
export const RemoveTreasuryMemberDocument = new TypedDocumentString(`
    mutation RemoveTreasuryMember($contributorId: ID!, $confirmLoss: Boolean) {
  removeTreasuryMember(contributorId: $contributorId, confirmLoss: $confirmLoss)
}
    `) as unknown as TypedDocumentString<RemoveTreasuryMemberMutation, RemoveTreasuryMemberMutationVariables>;
export const UpdateTreasuryMemberDocument = new TypedDocumentString(`
    mutation UpdateTreasuryMember($contributorId: ID!, $input: TreasuryMemberDetailsInput!, $confirmLoss: Boolean) {
  updateTreasuryMember(
    contributorId: $contributorId
    input: $input
    confirmLoss: $confirmLoss
  ) {
    ...ContributorFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment ContributorFields on Contributor {
  id
  archived
  name
  handle
  avatarUrl
  isMe
  projectIds
  link
  relationId
  contactId
  linkName
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  keptDetails
}`) as unknown as TypedDocumentString<UpdateTreasuryMemberMutation, UpdateTreasuryMemberMutationVariables>;
export const CreateTreasuryRelationDocument = new TypedDocumentString(`
    mutation CreateTreasuryRelation($input: TreasuryRelationInput!, $confirmLoss: Boolean) {
  createTreasuryRelation(input: $input, confirmLoss: $confirmLoss) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTreasuryRelationMutation, CreateTreasuryRelationMutationVariables>;
export const UpdateTreasuryRelationDocument = new TypedDocumentString(`
    mutation UpdateTreasuryRelation($id: ID!, $input: TreasuryRelationPatch!, $confirmLoss: Boolean) {
  updateTreasuryRelation(id: $id, input: $input, confirmLoss: $confirmLoss) {
    ...TreasuryRelationFields
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment TreasuryRelationFields on TreasuryRelation {
  id
  archived
  name
  note
  contributorId
  birthDate
  birthdayReminders {
    ...ReminderFields
  }
  emails
  phones
  lineCount
  loanLineCount
  budgetCount
  commentCount
}`) as unknown as TypedDocumentString<UpdateTreasuryRelationMutation, UpdateTreasuryRelationMutationVariables>;
export const DeleteTreasuryRelationDocument = new TypedDocumentString(`
    mutation DeleteTreasuryRelation($id: ID!, $confirmLoss: Boolean) {
  deleteTreasuryRelation(id: $id, confirmLoss: $confirmLoss)
}
    `) as unknown as TypedDocumentString<DeleteTreasuryRelationMutation, DeleteTreasuryRelationMutationVariables>;
export const TurnTreasuryMemberIntoRelationDocument = new TypedDocumentString(`
    mutation TurnTreasuryMemberIntoRelation($contributorId: ID!, $confirmLoss: Boolean) {
  turnTreasuryMemberIntoRelation(
    contributorId: $contributorId
    confirmLoss: $confirmLoss
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<TurnTreasuryMemberIntoRelationMutation, TurnTreasuryMemberIntoRelationMutationVariables>;
export const TurnTreasuryRelationIntoMemberDocument = new TypedDocumentString(`
    mutation TurnTreasuryRelationIntoMember($id: ID!, $confirmLoss: Boolean) {
  turnTreasuryRelationIntoMember(id: $id, confirmLoss: $confirmLoss) {
    id
  }
}
    `) as unknown as TypedDocumentString<TurnTreasuryRelationIntoMemberMutation, TurnTreasuryRelationIntoMemberMutationVariables>;
export const SaveTreasuryContextDocument = new TypedDocumentString(`
    mutation SaveTreasuryContext($id: ID, $input: LabelColorInput!) {
  saveTreasuryContext(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<SaveTreasuryContextMutation, SaveTreasuryContextMutationVariables>;
export const TreasuryBudgetsDocument = new TypedDocumentString(`
    query TreasuryBudgets($from: String!, $to: String!) {
  treasuryBudgets {
    ...TreasuryBudgetFields
  }
  treasuryBudgetReport(from: $from, to: $to) {
    month
    memberId
    relationId
    contextId
    categoryIds
    budget
    actual
    forecast
    budgeted
  }
}
    fragment TreasuryBudgetFields on TreasuryBudget {
  id
  archived
  draft
  month
  memberId
  relationId
  contextId
  categoryIds
  amount
  repeatEvery
  repeatUntil
}`) as unknown as TypedDocumentString<TreasuryBudgetsQuery, TreasuryBudgetsQueryVariables>;
export const CreateTreasuryBudgetDocument = new TypedDocumentString(`
    mutation CreateTreasuryBudget($input: TreasuryBudgetInput!, $draft: Boolean) {
  createTreasuryBudget(input: $input, draft: $draft) {
    ...TreasuryBudgetFields
  }
}
    fragment TreasuryBudgetFields on TreasuryBudget {
  id
  archived
  draft
  month
  memberId
  relationId
  contextId
  categoryIds
  amount
  repeatEvery
  repeatUntil
}`) as unknown as TypedDocumentString<CreateTreasuryBudgetMutation, CreateTreasuryBudgetMutationVariables>;
export const UpdateTreasuryBudgetDocument = new TypedDocumentString(`
    mutation UpdateTreasuryBudget($id: ID!, $input: TreasuryBudgetPatch!) {
  updateTreasuryBudget(id: $id, input: $input) {
    ...TreasuryBudgetFields
  }
}
    fragment TreasuryBudgetFields on TreasuryBudget {
  id
  archived
  draft
  month
  memberId
  relationId
  contextId
  categoryIds
  amount
  repeatEvery
  repeatUntil
}`) as unknown as TypedDocumentString<UpdateTreasuryBudgetMutation, UpdateTreasuryBudgetMutationVariables>;
export const DeleteTreasuryBudgetDocument = new TypedDocumentString(`
    mutation DeleteTreasuryBudget($id: ID!) {
  deleteTreasuryBudget(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTreasuryBudgetMutation, DeleteTreasuryBudgetMutationVariables>;
export const TreasuryBudgetChartDocument = new TypedDocumentString(`
    query TreasuryBudgetChart($from: String, $to: String!) {
  treasuryBudgetChart(from: $from, to: $to) {
    kind
    month
    memberId
    relationId
    contextId
    categoryIds
    direction
    budget
    actual
    forecast
  }
}
    `) as unknown as TypedDocumentString<TreasuryBudgetChartQuery, TreasuryBudgetChartQueryVariables>;
export const TreasuryLoansDocument = new TypedDocumentString(`
    query TreasuryLoans($until: Date!) {
  treasuryLoans(until: $until) {
    relationId
    balance
    forecastBalance
    totalBalance
    out
    in
    items {
      lineId
      entryId
      status
      date
      label
      amount
    }
  }
}
    `) as unknown as TypedDocumentString<TreasuryLoansQuery, TreasuryLoansQueryVariables>;
export const ImportTreasuryStatementDocument = new TypedDocumentString(`
    mutation ImportTreasuryStatement($accountId: ID!, $mapping: JSON, $rows: [TreasuryStatementRowInput!]!) {
  importTreasuryStatement(accountId: $accountId, mapping: $mapping, rows: $rows)
}
    `) as unknown as TypedDocumentString<ImportTreasuryStatementMutation, ImportTreasuryStatementMutationVariables>;
export const WorkspacesDocument = new TypedDocumentString(`
    query Workspaces {
  workspaces {
    id
    label
    kind
    position
    notifyElsewhere
    weekStart
    weekEnd
  }
  currentWorkspaceId
}
    `) as unknown as TypedDocumentString<WorkspacesQuery, WorkspacesQueryVariables>;
export const CreateWorkspaceDocument = new TypedDocumentString(`
    mutation CreateWorkspace($input: WorkspaceInput!) {
  createWorkspace(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateWorkspaceMutation, CreateWorkspaceMutationVariables>;
export const PersonalSwitchLossesDocument = new TypedDocumentString(`
    query PersonalSwitchLosses($id: ID!) {
  personalSwitchLosses(id: $id) {
    dashboards
    charts
    trimmedCharts
  }
}
    `) as unknown as TypedDocumentString<PersonalSwitchLossesQuery, PersonalSwitchLossesQueryVariables>;
export const UpdateWorkspaceDocument = new TypedDocumentString(`
    mutation UpdateWorkspace($id: ID!, $input: WorkspacePatch!) {
  updateWorkspace(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateWorkspaceMutation, UpdateWorkspaceMutationVariables>;
export const SetWorkspaceNotificationsDocument = new TypedDocumentString(`
    mutation SetWorkspaceNotifications($id: ID!, $sources: [NotificationSource!]!) {
  setWorkspaceNotifications(id: $id, sources: $sources) {
    id
  }
}
    `) as unknown as TypedDocumentString<SetWorkspaceNotificationsMutation, SetWorkspaceNotificationsMutationVariables>;
export const SetWorkspaceWeekDocument = new TypedDocumentString(`
    mutation SetWorkspaceWeek($id: ID!, $start: Int!, $end: Int!) {
  setWorkspaceWeek(id: $id, start: $start, end: $end) {
    id
  }
}
    `) as unknown as TypedDocumentString<SetWorkspaceWeekMutation, SetWorkspaceWeekMutationVariables>;
export const MoveWorkspaceDocument = new TypedDocumentString(`
    mutation MoveWorkspace($id: ID!, $index: Int!) {
  moveWorkspace(id: $id, index: $index)
}
    `) as unknown as TypedDocumentString<MoveWorkspaceMutation, MoveWorkspaceMutationVariables>;
export const DeleteWorkspaceDocument = new TypedDocumentString(`
    mutation DeleteWorkspace($id: ID!) {
  deleteWorkspace(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteWorkspaceMutation, DeleteWorkspaceMutationVariables>;
export const ElsewhereAlarmsDocument = new TypedDocumentString(`
    query ElsewhereAlarms {
  alarms {
    ...AlarmFields
    task {
      id
      number
      label
      projectId
    }
    project {
      id
      label
    }
  }
  projects {
    id
    label
    parentId
  }
  runningTimeEntries {
    id
    projectId
    taskIds
    startedAt
    endedAt
    pausedAt
    pausedSeconds
    duration
  }
}
    fragment AlarmFields on Alarm {
  id
  label
  note
  type
  startDate
  time
  recurrence
  exceptions
  minutes
  projectId
  taskId
  enabled
  lastFiredAt
  createdAt
}`) as unknown as TypedDocumentString<ElsewhereAlarmsQuery, ElsewhereAlarmsQueryVariables>;
export const ElsewhereRemindersDocument = new TypedDocumentString(`
    query ElsewhereReminders {
  tasks {
    id
    number
    label
    projectId
    closed
    archived
    draft
    startDate
    effectiveMinDate
    effectiveDeadline
    effective {
      hours
    }
    reminders {
      ...ReminderFields
    }
  }
  routines {
    id
    label
    archived
    draft
    location
    currentDate
    reminders {
      ...ReminderFields
    }
    reminderOccurrences {
      date
      dueDate
      day
      firstDay
      slots {
        slot
        fromTime
        dueTime
        endDays
      }
      openingSlots {
        slot
        fromTime
        dueTime
        endDays
      }
    }
    slots {
      ...OccurrenceSlotFields
    }
  }
  workSchedules {
    id
    archived
    label
    startDate
    endDate
    typeId
    ephemeris
    cases
    exceptions
    reminders {
      ...ReminderFields
    }
  }
  birthdays {
    id
    name
    birthDate
    reminders {
      ...ReminderFields
    }
  }
}
    fragment ReminderFields on Reminder {
  before
  at
  days
  anchor
  ringtone
}
fragment OccurrenceSlotFields on RoutineSlot {
  index
  fromTime
  dueTime
  optional
  done
  doneAt
  windows
  possible
  endDays
  endTime
  duration
  at
  windowsOn
}`) as unknown as TypedDocumentString<ElsewhereRemindersQuery, ElsewhereRemindersQueryVariables>;
export const ElsewhereMarkAlarmFiredDocument = new TypedDocumentString(`
    mutation ElsewhereMarkAlarmFired($id: ID!, $at: DateTime!) {
  markAlarmFired(id: $id, at: $at)
}
    `) as unknown as TypedDocumentString<ElsewhereMarkAlarmFiredMutation, ElsewhereMarkAlarmFiredMutationVariables>;