import { Tooltip } from '@mantine/core';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { FileBadge } from '../../../components/items/FileBadge';
import { handleFileClick } from '../../../components/files/open-file';
import type { LinkedDocument } from '../api';
import { documentKey } from '../lib/document-keys';

/**
 * Badges of the documents linked to an item, the same in its panel, its cells and its read preview: one under the
 * other, each opened in a click (a file of the app in its viewer, a link in a new tab), where it comes from in its
 * tooltip; removed from its cross when `onRemove` is given.
 * @param {{ documents: readonly LinkedDocument[], onRemove?: (document: LinkedDocument) => void }} props Documents, and their removal (optional: none, shown only).
 * @returns {JSX.Element | null} Badges.
 */
export function DocumentBadges({ documents, onRemove }: { documents: readonly LinkedDocument[]; onRemove?: (document: LinkedDocument) => void }) {
  return (
    <StackedValues>
      {documents.map((document) => (
        <Tooltip key={documentKey(document)} label={document.source === 'LIBRARY' ? `Bibliothèque · ${document.place}` : `Projet ${document.place}`}>
          <FileBadge
            filename={document.label}
            href={document.url}
            external
            // A file of the app (PDF, image) opens in its viewer.
            onClick={(event) => document.kind === 'FILE' && handleFileClick(event, { url: document.url, filename: document.label })}
            onRemove={onRemove ? () => onRemove(document) : undefined}
          />
        </Tooltip>
      ))}
    </StackedValues>
  );
}
