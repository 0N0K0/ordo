import type { LinkedDocumentIds } from '@ordo/shared';
import { useDocumentOptions, type LinkedDocument } from '../api';
import { documentKey, documentKeys } from '../lib/document-keys';

/**
 * Documents linked to an item (of the library and of projects), as their options read them: those not found (deleted,
 * not loaded yet) left out; with every document offered.
 * @param {LinkedDocumentIds} value Documents linked.
 * @returns {{ documents: LinkedDocument[], options: LinkedDocument[] }} Documents linked, and all the documents.
 */
export function useLinkedDocuments(value: LinkedDocumentIds): { documents: LinkedDocument[]; options: LinkedDocument[] } {
  const { data: options = [] } = useDocumentOptions();
  const byKey = new Map(options.map((document) => [documentKey(document), document]));
  const documents = documentKeys(value).flatMap((key): LinkedDocument[] => {
    const document = byKey.get(key);
    return document ? [document] : [];
  });
  return { documents, options };
}
