/**
 * Generic safe book importer for managed Umeda Vault directories.
 *
 * Enforces vault path safety (`isVaultPath`), refuses to overwrite existing files,
 * deduplicates identical content by SHA-256, and verifies copied bytes before linking.
 */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { isVaultPath } from '@umeda/device-link';

export const BOOK_SHELF_FOLDER = '书籍';
export class BookImportError extends Error {}

/** Sanitize an untrusted book title/filename into a valid non-hidden vault filename. */
export function safeBookName(title: string, extension: string): string {
  const cleaned = title
    .replace(/[\\/\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 120);
  const extensionName = extension.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 10);
  return `${cleaned || 'book'}${extensionName ? `.${extensionName}` : ''}`;
}

async function resolveDirectory(root: string, relative: string): Promise<string> {
  const realRoot = await fs.realpath(root);
  let directory = realRoot;
  for (const part of relative.split('/').slice(0, -1)) {
    directory = path.join(directory, part);
    await fs.mkdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    });
    const stat = await fs.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new BookImportError('BOOK_IMPORT_UNSAFE_DIRECTORY');
    }
  }
  return directory;
}

async function hashFile(target: string): Promise<string> {
  const digest = createHash('sha256');
  const handle = await fs.open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    for (let offset = 0; ;) {
      const buffer = Buffer.alloc(1024 * 1024);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
      if (!bytesRead) break;
      digest.update(buffer.subarray(0, bytesRead));
      offset += bytesRead;
    }
  } finally {
    await handle.close();
  }
  return digest.digest('hex');
}

export interface BookImportResult {
  path: string;
  hash: string;
  size: number;
  deduped: boolean;
}

/**
 * Copy and hash-verify a book into a vault directory without overwriting existing files.
 * Identical SHA-256 at the target path deduplicates; conflicting content gets a numeric suffix.
 */
export async function importBookIntoVault(options: {
  vaultDirectory: string;
  staging: string;
  name: string;
  maxBytes: number;
}): Promise<BookImportResult> {
  const base = `${BOOK_SHELF_FOLDER}/${options.name}`;
  if (!isVaultPath(base)) throw new BookImportError('BOOK_IMPORT_INVALID_PATH');
  const stat = await fs.stat(options.staging);
  if (!stat.isFile() || stat.size < 1 || stat.size > options.maxBytes) {
    throw new BookImportError('BOOK_IMPORT_FILE_TOO_LARGE');
  }
  const hash = await hashFile(options.staging);
  const directory = await resolveDirectory(options.vaultDirectory, base);
  for (let attempt = 0; attempt < 50; attempt++) {
    const extension = path.posix.extname(base);
    const stem = base.slice(0, base.length - extension.length);
    const relative = attempt === 0 ? base : `${stem} (${attempt + 1})${extension}`;
    if (!isVaultPath(relative)) throw new BookImportError('BOOK_IMPORT_INVALID_PATH');
    const target = path.join(directory, path.posix.basename(relative));
    const temporary = path.join(directory, `.book-${randomUUID()}.tmp`);
    try {
      await fs.copyFile(options.staging, temporary, constants.COPYFILE_EXCL);
      const copied = await hashFile(temporary);
      if (copied !== hash) throw new BookImportError('BOOK_IMPORT_COPY_MISMATCH');
      await fs.link(temporary, target);
      const final = await hashFile(target);
      if (final !== hash) throw new BookImportError('BOOK_IMPORT_COPY_MISMATCH');
      return { path: relative, hash, size: stat.size, deduped: false };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const existing = await fs.lstat(target);
      if (
        existing.isFile()
        && !existing.isSymbolicLink()
        && existing.size === stat.size
        && (await hashFile(target)) === hash
      ) {
        return { path: relative, hash, size: stat.size, deduped: true };
      }
    } finally {
      await fs.rm(temporary, { force: true }).catch(() => undefined);
    }
  }
  throw new BookImportError('BOOK_IMPORT_NAME_EXHAUSTED');
}
