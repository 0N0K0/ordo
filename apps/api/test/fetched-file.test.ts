import { UNNAMED_FILE } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { storeFetchedFile } from '../src/services/core/attachments';
import { countingClient, rowsAnswer } from './query-counter';

// A file fetched from elsewhere (an attachment of a mail copied into a project, `docs/business-rules/cross-cutting/
// files-and-attachments.md`): stored as any file, with its mail copy and its Content-ID, its content not read back.

/** First bytes of a PNG. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

/**
 * Stores a file on a fake client, gives what it writes and selects.
 * @param {string | null | undefined} name File name.
 * @param {Buffer} content Content.
 * @returns {Promise<{ data: Record<string, unknown>, select: unknown }>} Write.
 */
async function stored(name: string | null | undefined, content: Buffer) {
  const counter = countingClient(rowsAnswer({}));
  await storeFetchedFile(name, content, { mailMessageId: 'mail', contentId: 'logo@exemple' }, counter.client as Prisma.TransactionClient);
  const [query] = counter.queries;
  expect(`${query.model}.${query.operation}`).toBe('attachment.create');
  return query.args as { data: Record<string, unknown>; select: unknown };
}

describe('storeFetchedFile', () => {
  it('stores it with its type by its first bytes, its owner and its Content-ID, its content not read back', async () => {
    const { data, select } = await stored('logo.png', PNG);
    expect(data).toMatchObject({ filename: 'logo.png', mimeType: 'image/png', size: PNG.length, mailMessageId: 'mail', contentId: 'logo@exemple' });
    expect(select).toEqual({ id: true, filename: true });
  });

  it('a file without name gets the name of a file without one; another type is a plain download', async () => {
    const { data } = await stored(null, Buffer.from('texte'));
    expect(data).toMatchObject({ filename: UNNAMED_FILE, mimeType: 'application/octet-stream' });
  });
});
