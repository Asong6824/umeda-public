/**
 * In-process, disk-backed Vault backend for zero-config Local-First KOS & Bookshelf.
 *
 * Reuses `CloudVault` (the exact `/api/vaults/*` protocol handler used by the
 * Cloudflare Worker) over a local SQLite metadata store + content-addressed blob
 * directory, while mirroring live files into a standard readable folder on disk.
 *
 * When a user has not configured a self-hosted Cloudflare Relay yet, Desktop KOS,
 * Whiteboards, Bookshelf (PDF/EPUB import, streaming, covers, indexing), Web Clipper,
 * and Agent `knowledge`/`bookshelf` MCP tools all work out of the box with zero
 * network dependency. Once a relay is configured, the host switches cleanly to the
 * remote relay's isolated directory without colliding with local-only state.
 */
import * as fs from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  isVaultId,
  isVaultPath,
  VAULT_CHUNK_BYTES,
  VAULT_LEGACY_FILE_MAX_BYTES,
} from '@umeda/device-link';
import { CloudVault, type ObjectStorage, type VaultBucket } from '@umeda/device-link-relay/cloudflare-vault';
import { createBetterSqliteDatabase } from '../localDb/betterSqliteFactory';

export const LOCAL_KOS_RELAY_ORIGIN = 'local://umeda';
export const LOCAL_DEFAULT_VAULT_ID = 'umeda-default';
export const LOCAL_DEFAULT_VAULT_NAME = 'Umeda';

export function isLocalKosOrigin(origin: string | null | undefined): boolean {
  return origin === LOCAL_KOS_RELAY_ORIGIN;
}

interface SqliteLike {
  pragma(sql: string): unknown;
  exec(sql: string): unknown;
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    run(...params: unknown[]): unknown;
  };
  close(): void;
}

function createSqliteObjectStorage(dbPath: string, openDb: (file: string) => SqliteLike): {
  storage: ObjectStorage;
  close(): void;
} {
  let db: SqliteLike | null = null;
  let txChain: Promise<unknown> = Promise.resolve();

  const ensureDb = (): SqliteLike => {
    if (db) return db;
    db = openDb(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = FULL');
    db.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    return db;
  };

  const storage: ObjectStorage = {
    async transaction<T>(operation: (s: ObjectStorage) => Promise<T>): Promise<T> {
      const run = txChain.catch(() => undefined).then(() => operation(storage));
      txChain = run;
      return run;
    },
    async get<T>(key: string): Promise<T | undefined> {
      const row = ensureDb().prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined;
      return row ? (JSON.parse(row.value) as T) : undefined;
    },
    async put<T>(key: string, value: T): Promise<void> {
      ensureDb().prepare('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)').run(key, JSON.stringify(value));
    },
    async delete(keys: string | string[]): Promise<void> {
      const list = Array.isArray(keys) ? keys : [keys];
      const stmt = ensureDb().prepare('DELETE FROM kv WHERE key = ?');
      for (const k of list) stmt.run(k);
    },
    async list<T>(options: {
      prefix: string;
      start?: string;
      startAfter?: string;
      end?: string;
      limit?: number;
      reverse?: boolean;
    }): Promise<Map<string, T>> {
      const clauses: string[] = [];
      const params: unknown[] = [];
      if (options.prefix) {
        clauses.push('key >= ? AND key < ?');
        params.push(options.prefix, `${options.prefix}\uffff`);
      }
      if (options.start !== undefined) {
        clauses.push('key >= ?');
        params.push(options.start);
      }
      if (options.startAfter !== undefined) {
        clauses.push('key > ?');
        params.push(options.startAfter);
      }
      if (options.end !== undefined) {
        clauses.push('key < ?');
        params.push(options.end);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const order = options.reverse ? 'ORDER BY key DESC' : 'ORDER BY key ASC';
      const limitClause = typeof options.limit === 'number' && options.limit > 0 ? `LIMIT ${Math.floor(options.limit)}` : '';
      const rows = ensureDb()
        .prepare(`SELECT key, value FROM kv ${where} ${order} ${limitClause}`)
        .all(...params) as Array<{ key: string; value: string }>;
      const map = new Map<string, T>();
      for (const row of rows) map.set(row.key, JSON.parse(row.value) as T);
      return map;
    },
    async getAlarm() { return null; },
    async setAlarm() { /* unused locally */ },
    async deleteAlarm() { /* unused locally */ },
  };

  return {
    storage,
    close() {
      try { db?.close(); } catch { /* ignore */ }
      db = null;
    },
  };
}

function safeBlobFileName(key: string): string {
  return encodeURIComponent(key);
}

function decodeBlobFileName(name: string): string | null {
  try { return decodeURIComponent(name); } catch { return null; }
}

function createFsVaultBucket(blobsDir: string): VaultBucket {
  const ready = fs.mkdir(blobsDir, { recursive: true, mode: 0o700 });
  const fileFor = (key: string) => path.join(blobsDir, safeBlobFileName(key));

  return {
    async put(key: string, value: Uint8Array) {
      await ready;
      const target = fileFor(key);
      const tmp = `${target}.${randomUUID()}.tmp`;
      try {
        await fs.writeFile(tmp, value, { mode: 0o600 });
        await fs.rename(tmp, target);
      } finally {
        await fs.rm(tmp, { force: true }).catch(() => undefined);
      }
    },
    async get(key: string, options?: { range: { offset: number; length: number } }) {
      await ready;
      const target = fileFor(key);
      let bytes: Buffer;
      try {
        bytes = await fs.readFile(target);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
      const slice = options?.range
        ? bytes.subarray(options.range.offset, options.range.offset + options.range.length)
        : bytes;
      const stream = Readable.toWeb(Readable.from([slice])) as ReadableStream<Uint8Array>;
      return { body: stream };
    },
    async head(key: string) {
      await ready;
      try {
        const st = await fs.stat(fileFor(key));
        return st.isFile() ? { size: st.size } : null;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
    async list(options: { prefix: string; limit: number; cursor?: string }) {
      await ready;
      const names = await fs.readdir(blobsDir).catch(() => [] as string[]);
      const entries: Array<{ key: string; name: string }> = [];
      for (const name of names) {
        if (name.endsWith('.tmp')) continue;
        const key = decodeBlobFileName(name);
        if (key && key.startsWith(options.prefix)) entries.push({ key, name });
      }
      entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      const startIndex = options.cursor ? Number(options.cursor) || 0 : 0;
      const page = entries.slice(startIndex, startIndex + options.limit);
      const objects: Array<{ key: string; size: number; uploaded?: Date }> = [];
      for (const entry of page) {
        try {
          const st = await fs.stat(path.join(blobsDir, entry.name));
          if (st.isFile()) objects.push({ key: entry.key, size: st.size, uploaded: st.mtime });
        } catch {
          // Concurrent delete
        }
      }
      const nextIndex = startIndex + page.length;
      const truncated = nextIndex < entries.length;
      return { objects, truncated, ...(truncated ? { cursor: String(nextIndex) } : {}) };
    },
    async delete(keys: string[]) {
      await ready;
      await Promise.all(keys.map((k) => fs.rm(fileFor(k), { force: true }).catch(() => undefined)));
    },
  };
}

export interface LocalVaultBackend {
  fetch(
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
  ): Promise<{ status: number; text(): Promise<string> }>;
  /** Ingest raw file bytes (including >32 MiB books via chunked protocol) directly into a vault. */
  ingestFile(vaultId: string, relPath: string, bytes: Uint8Array): Promise<void>;
  /** Read raw file bytes directly from the local vault (for book streaming / covers). */
  readFileBytes(vaultId: string, relPath: string): Promise<Uint8Array | null>;
  /** Mirror a file into the human-readable managed files folder on disk (best effort). */
  mirrorFileToDisk(vaultId: string, relPath: string, bytes: Uint8Array | null): Promise<void>;
  stop(): void;
}

export function createLocalVaultBackend(options: {
  root: string;
  managedVaultDir: (vaultId: string) => string;
  openDb?: (file: string) => SqliteLike;
  onChanged?: () => void;
}): LocalVaultBackend {
  const dbPath = path.join(options.root, 'local-vault-meta.sqlite');
  const blobsDir = path.join(options.root, 'local-vault-blobs');
  const openDb = options.openDb ?? ((file) => createBetterSqliteDatabase(file) as unknown as SqliteLike);

  let readyPromise: Promise<void> | null = null;
  let sqliteHandle: ReturnType<typeof createSqliteObjectStorage> | null = null;
  let cloudVault: CloudVault | null = null;
  let closed = false;

  const ensureReady = async (): Promise<CloudVault> => {
    if (closed) throw new Error('LOCAL_VAULT_STOPPED');
    if (cloudVault) return cloudVault;
    if (!readyPromise) {
      readyPromise = (async () => {
        await fs.mkdir(options.root, { recursive: true, mode: 0o700 });
        await fs.mkdir(blobsDir, { recursive: true, mode: 0o700 });
        sqliteHandle = createSqliteObjectStorage(dbPath, openDb);
        const bucket = createFsVaultBucket(blobsDir);
        cloudVault = new CloudVault(sqliteHandle.storage, bucket, () => {
          options.onChanged?.();
        });
        // Seed default local vault so first launch immediately has a usable library.
        const initReq = new Request(`https://local.umeda/api/vaults/${LOCAL_DEFAULT_VAULT_ID}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: LOCAL_DEFAULT_VAULT_NAME }),
        });
        await cloudVault.handle(initReq);
        await fs.mkdir(options.managedVaultDir(LOCAL_DEFAULT_VAULT_ID), { recursive: true, mode: 0o700 });
      })().catch((err) => {
        readyPromise = null;
        throw err;
      });
    }
    await readyPromise;
    return cloudVault!;
  };

  const mirrorFileToDisk = async (vaultId: string, relPath: string, bytes: Uint8Array | null): Promise<void> => {
    if (!isVaultId(vaultId) || !isVaultPath(relPath)) return;
    const baseDir = path.resolve(options.managedVaultDir(vaultId));
    const full = path.resolve(baseDir, ...relPath.split('/'));
    if (full !== baseDir && !full.startsWith(baseDir + path.sep)) return;
    try {
      if (bytes === null) {
        await fs.rm(full, { force: true });
      } else {
        await fs.mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
        const tmp = `${full}.${randomUUID()}.tmp`;
        try {
          await fs.writeFile(tmp, bytes, { mode: 0o600 });
          await fs.rename(tmp, full);
        } finally {
          await fs.rm(tmp, { force: true }).catch(() => undefined);
        }
      }
    } catch {
      // Best-effort readable disk mirror; local-vault SQLite + blobs remain authoritative.
    }
  };

  const handleRequest = async (req: Request): Promise<Response> => {
    const vault = await ensureReady();
    const res = await vault.handle(req);
    return res ?? Response.json({ error: 'NOT_FOUND' }, { status: 404 });
  };

  return {
    async fetch(rawUrl, init) {
      if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const apiPath = rawUrl.startsWith(LOCAL_KOS_RELAY_ORIGIN)
        ? rawUrl.slice(LOCAL_KOS_RELAY_ORIGIN.length)
        : rawUrl.startsWith('/') ? rawUrl : new URL(rawUrl).pathname + new URL(rawUrl).search;
      const reqUrl = `https://local.umeda${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
      const method = (init.method ?? 'GET').toUpperCase();
      const bodyBytes = init.body !== undefined ? Buffer.from(init.body, 'utf8') : undefined;
      const req = new Request(reqUrl, {
        method,
        headers: init.headers,
        ...(bodyBytes !== undefined && method !== 'GET' && method !== 'HEAD' ? { body: bodyBytes } : {}),
      });
      const res = await handleRequest(req);
      const text = await res.text();

      // Keep human-readable disk mirror synchronized with local edits & deletes.
      if (res.ok) {
        const parsedUrl = new URL(reqUrl);
        const fileMatch = /^\/api\/vaults\/([^/]+)\/file$/.exec(parsedUrl.pathname);
        if (fileMatch) {
          const vaultId = decodeURIComponent(fileMatch[1]);
          const relPath = parsedUrl.searchParams.get('path') ?? '';
          if (method === 'PUT' && bodyBytes !== undefined) {
            await mirrorFileToDisk(vaultId, relPath, bodyBytes);
          } else if (method === 'DELETE') {
            await mirrorFileToDisk(vaultId, relPath, null);
          }
        }
      }

      return { status: res.status, text: async () => text };
    },

    async ingestFile(vaultId, relPath, bytes) {
      const vault = await ensureReady();
      if (!isVaultId(vaultId) || !isVaultPath(relPath)) throw new Error('INVALID_VAULT_TARGET');
      // Read current revision if file already exists so re-import replaces cleanly.
      let baseRevision = 0;
      const changesRes = await vault.handle(
        new Request(`https://local.umeda/api/vaults/${encodeURIComponent(vaultId)}/changes?after=0&max_bytes=${Math.max(VAULT_LEGACY_FILE_MAX_BYTES, bytes.byteLength)}`),
      );
      if (changesRes?.ok) {
        const data = (await changesRes.json()) as { files?: Array<{ path: string; revision: number; deleted?: boolean }> };
        const existing = data.files?.find((f) => f.path === relPath);
        if (existing) baseRevision = existing.revision;
      }

      if (bytes.byteLength <= VAULT_LEGACY_FILE_MAX_BYTES) {
        const putRes = await vault.handle(
          new Request(`https://local.umeda/api/vaults/${encodeURIComponent(vaultId)}/file?path=${encodeURIComponent(relPath)}`, {
            method: 'PUT',
            headers: {
              'x-vault-base-revision': String(baseRevision),
              'content-type': 'application/octet-stream',
            },
            body: bytes as unknown as BodyInit,
          }),
        );
        if (!putRes?.ok) throw new Error(`LOCAL_VAULT_INGEST_FAILED_${putRes?.status ?? 500}`);
      } else {
        const fullHash = createHash('sha256').update(bytes).digest('hex');
        const parts: Array<{ hash: string; size: number }> = [];
        for (let offset = 0; offset < bytes.byteLength; offset += VAULT_CHUNK_BYTES) {
          const slice = bytes.subarray(offset, Math.min(bytes.byteLength, offset + VAULT_CHUNK_BYTES));
          const partHash = createHash('sha256').update(slice).digest('hex');
          const partRes = await vault.handle(
            new Request(`https://local.umeda/api/vaults/${encodeURIComponent(vaultId)}/part?hash=${partHash}`, {
              method: 'PUT',
              headers: { 'content-type': 'application/octet-stream' },
              body: slice as unknown as BodyInit,
            }),
          );
          if (!partRes?.ok) throw new Error(`LOCAL_VAULT_PART_FAILED_${partRes?.status ?? 500}`);
          parts.push({ hash: partHash, size: slice.byteLength });
        }
        const commitRes = await vault.handle(
          new Request(`https://local.umeda/api/vaults/${encodeURIComponent(vaultId)}/chunk?path=${encodeURIComponent(relPath)}`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-vault-base-revision': String(baseRevision),
            },
            body: JSON.stringify({ hash: fullHash, size: bytes.byteLength, parts }),
          }),
        );
        if (!commitRes?.ok) throw new Error(`LOCAL_VAULT_COMMIT_FAILED_${commitRes?.status ?? 500}`);
      }
      await mirrorFileToDisk(vaultId, relPath, bytes);
    },

    async readFileBytes(vaultId, relPath) {
      const vault = await ensureReady();
      if (!isVaultId(vaultId) || !isVaultPath(relPath)) return null;
      const changesRes = await vault.handle(
        new Request(`https://local.umeda/api/vaults/${encodeURIComponent(vaultId)}/changes?after=0&max_bytes=${VAULT_LEGACY_FILE_MAX_BYTES * 6}`),
      );
      if (!changesRes?.ok) return null;
      const data = (await changesRes.json()) as { files?: Array<{ path: string; revision: number; deleted?: boolean }> };
      const existing = data.files?.find((f) => f.path === relPath && !f.deleted);
      if (!existing) return null;
      const res = await vault.handle(
        new Request(`https://local.umeda/api/vaults/${encodeURIComponent(vaultId)}/file?path=${encodeURIComponent(relPath)}&revision=${existing.revision}`),
      );
      if (!res?.ok) return null;
      return new Uint8Array(await res.arrayBuffer());
    },

    mirrorFileToDisk,

    stop() {
      closed = true;
      cloudVault = null;
      readyPromise = null;
      sqliteHandle?.close();
      sqliteHandle = null;
    },
  };
}
