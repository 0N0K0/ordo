import { Badge, Group, type MantineSize, UnstyledButton } from '@mantine/core';
import { ActionsMenu } from '../../../components/actions/ActionsMenu';
import { ItemAvatar } from '../../../components/items/ItemAvatar';
import { ItemBadge } from '../../../components/items/ItemBadge';
import type { AccountingDocumentType } from '@ordo/shared';

import { unarchived } from '../../../lib/archive';
import type { AccountingDocumentSummary } from '../api/documents';
import { chooseTrackingStatus } from './sent-dialog';
import { useDocumentStatuses, useTrackingMutations } from '../api/tracking';
import { MenuCaret } from '../../../components/actions/MenuCaret';
import { DRAFT_NAME } from '../lib/labels';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';

type TrackedDocument = Pick<AccountingDocumentSummary, 'id' | 'archived' | 'status' | 'type' | 'number' | 'trackingStatus' | 'overdue' | 'sentAt' | 'sentVia'>;

interface StatusMenuProps {
  type: AccountingDocumentType;
  current: { id: string; label: string; color: string } | null | undefined;
  /** Shown only, not changed (an archived document). Optional. */
  readOnly?: boolean;
  /** A status chosen (its category tells a "sent" one). */
  onSelect: (status: { id: string; category: string }) => void;
  pending?: boolean;
}

/**
 * Tracking status of a document, changed from a list: a menu of the statuses of its scope (quotes, or invoices
 * with deposit invoices and credit notes), the archived ones left out but the current one. The click stays in the
 * menu (rows open their document).
 * @param {StatusMenuProps} props Component props.
 * @returns {JSX.Element} Badge and its menu.
 */
export function StatusMenu({ type, current, onSelect, pending, readOnly = false }: StatusMenuProps) {
  const { data: statuses } = useDocumentStatuses();
  const scoped = unarchived(
    (statuses ?? []).filter((status) => status.scope === (type === 'QUOTE' ? 'QUOTE' : 'INVOICE')),
    current?.id,
  );
  // Nothing to choose (no status yet): the badge alone.
  if (readOnly || scoped.length === 0) return <ItemBadge item={current ?? { label: 'Sans statut' }} size="sm" />;
  return (
    <ActionsMenu
      inRow
      position="bottom-start"
      target={
        <UnstyledButton aria-label={`Statut : ${current?.label ?? 'aucun'} (changer)`} onClick={(event) => event.stopPropagation()}>
          <ItemBadge item={current ?? { label: 'Sans statut' }} size="sm" rightSection={<MenuCaret size={10} />} style={{ cursor: 'pointer' }} />
        </UnstyledButton>
      }
      items={[
        { section: 'Statut' },
        ...scoped.map((status) => ({
          label: status.label,
          icon: <ItemAvatar name={status.label} iconUrl={status.iconUrl} color={status.color} />,
          checked: status.id === current?.id,
          disabled: pending,
          onClick: () => status.id !== current?.id && onSelect(status),
        })),
      ]}
    />
  );
}

/**
 * Status menu of a final document of Ordo.
 * @param {{ document: TrackedDocument, onSelect?: (status: { id: string, category: string }) => void }} props Document, and what a chosen status does (default: set on it).
 * @returns {JSX.Element} Menu.
 */
function DocumentStatusMenu({ document, onSelect }: { document: TrackedDocument; onSelect?: (status: { id: string; category: string }) => void }) {
  const { setStatus, markSent } = useTrackingMutations();
  return (
    <StatusMenu
      type={document.type}
      current={document.trackingStatus}
      pending={setStatus.isPending}
      onSelect={(status) => (onSelect ? onSelect(status) : chooseTrackingStatus(document, status, { setStatus, markSent }))}
    />
  );
}

/**
 * Badge of a document not validated yet: « Brouillon ».
 * @param {{ size?: MantineSize }} props Size (the header of a document: `md`). Optional. Default = `sm`.
 * @returns {JSX.Element} Badge.
 */
export function DraftBadge({ size = 'sm' }: { size?: MantineSize }) {
  return (
    <Badge size={size} variant="light" color="gray">
      {/* eslint-disable-next-line no-restricted-syntax -- DraftBadge itself. */}
      {DRAFT_NAME}
    </Badge>
  );
}

/**
 * Badge of a late document (its `overdue` flag): « Expiré » for a quote, « En retard » for an invoice.
 * @param {{ type: string }} props Type of the document.
 * @returns {JSX.Element} Badge.
 */
export function OverdueBadge({ type }: { type: string }) {
  return (
    <Badge size="sm" variant="light" color={LATE_COLOR}>
      {type === 'QUOTE' ? 'Expiré' : 'En retard'}
    </Badge>
  );
}

/**
 * Tracking of a document: its status (draft, or configurable status of a final document, changed from its menu
 * when `editable` and not archived), and "overdue" for a late invoice (`isInvoiceLate`, read from the API) or a quote waiting
 * after its validity.
 * @param {{ document: TrackedDocument, editable?: boolean, onSelect?: (status: { id: string, category: string }) => void }} props Document, editable, and what a chosen status does (default: set on it). Optional.
 * @returns {JSX.Element} Badges.
 */
export function TrackingBadge({ document, editable = false, onSelect }: { document: TrackedDocument; editable?: boolean; onSelect?: (status: { id: string; category: string }) => void }) {
  if (document.status !== 'FINAL') return <DraftBadge />;
  return (
    <Group gap={4} wrap="nowrap">
      {editable && !document.archived ? <DocumentStatusMenu document={document} onSelect={onSelect} /> : <ItemBadge size="sm" item={document.trackingStatus} />}
      {document.overdue && <OverdueBadge type={document.type} />}
    </Group>
  );
}
