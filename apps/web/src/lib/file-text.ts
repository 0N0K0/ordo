import type { FileEncoding } from '@ordo/shared';

/**
 * Text of a file, in the encoding given, or in UTF-8 unless it is not (it then holds replacement characters: read again
 * in Windows-1252, the usual encoding of French bank exports).
 * @param {File} file File.
 * @param {FileEncoding | null} encoding Encoding chosen, or null to detect it.
 * @returns {Promise<{ text: string, encoding: FileEncoding }>} Text and encoding.
 */
export async function readFileText(file: File, encoding: FileEncoding | null): Promise<{ text: string; encoding: FileEncoding }> {
  const bytes = await file.arrayBuffer();
  if (encoding) return { text: new TextDecoder(encoding).decode(bytes), encoding };
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  return utf8.includes('�') ? { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' } : { text: utf8, encoding: 'utf-8' };
}
