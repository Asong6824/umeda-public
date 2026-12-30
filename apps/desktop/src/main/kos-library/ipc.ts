import * as fs from 'node:fs/promises';
import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { app, BrowserWindow, dialog, ipcMain, net, shell } from 'electron';
import { isVaultId, VAULT_FILE_MAX_BYTES } from '@umeda/device-link';
import { activeSelfHostedRelay } from '../device-link/selfHostedRelayRouting';
import { personalRelaySecretHeaders } from '../device-link/personalRelaySecret';
import { activeOwnerScopeKey, getActiveAppSession, isAppSessionBoundaryPending, ownerScopedUserDataPath } from '../appSessionState';
import { LibrarySqlService, defaultLibraryDbWorkerPath } from '../umeda-brain/librarySqlService';
import { createBetterSqliteDatabase, resolveBetterSqliteModuleEntry, resolveBetterSqliteNativeBinding } from '../localDb/betterSqliteFactory';
import { assertTrustedAppRendererEvent, isTrustedAppRendererWindow } from '../security/trustedAppRenderer';
import { throwIpcError } from '../utils/ipcValidate';
import { createLogger } from '../logger';
import { onQuit } from '../lifecycle';
import { createKosLibrary, KosLibraryError, type KosLibrary } from './host';
import { startLegacyWorkRetirement } from './retire-legacy-work-host';
import { managedVaultRoot, readManagedVaultPart } from '../vault-sync/managed';
import { wakeVaultSync } from '../vault-sync/wake';
import { importBookIntoVault, safeBookName, BookImportError } from './bookImport';
import {
  createLocalVaultBackend,
  isLocalKosOrigin,
  LOCAL_DEFAULT_VAULT_ID,
  LOCAL_KOS_RELAY_ORIGIN,
  type LocalVaultBackend,
} from './localVaultBackend';
import { VaultFolder } from '../vault-sync/disk';
import {
  backfillCachedCoversToManagedVaults,
  buildUmedaBookCoverUrl,
  buildUmedaBookFileUrl,
  buildUmedaEpubBaseUrl,
  extractAndCacheEpubCover,
  findCachedCoverFile,
  findManagedVaultCoverFile,
  publishCoverToManagedVault,
  resolveBookFileOnDisk,
  saveBookCoverDataUrl,
} from './bookProtocol';
import { startDesktopBackgroundBookIndexer } from './bookIndexer';
import { clipperAddress } from '../../../extensions/umeda-web-clipper/native/socket-address.mjs';
import { startWebClipperSocket } from './web-clipper';

export const KOS_LIBRARY_CHANNEL = 'kos:library';
export const KOS_AVAILABLE_CHANNEL = 'kos:available';
export const KOS_STATE_CHANNEL = 'kos:state';
export const KOS_BOOK_RESOURCE_CHANNEL = 'kos:book-resource';
/** Installed KOS plugin Library, read only for the one-time copy. */
const PLUGIN_LIBRARY = ['libraries', '_ns__local__kos-workbench', 'umeda-library.sqlite'];

const log = createLogger('kos-library');
let starting: Promise<KosLibrary> | null = null;
let current: KosLibrary | null = null;
let localVault: LocalVaultBackend | null = null;
let bookIndexer: { stop(): void } | null = null;
let sql: LibrarySqlService | null = null;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let retirementStarted = false;

function relay(): string | null {
  if (getActiveAppSession().mode !== 'local' || isAppSessionBoundaryPending()) return null;
  const route = activeSelfHostedRelay();
  return route?.authMode === 'none' ? route.baseUrl : LOCAL_KOS_RELAY_ORIGIN;
}

export function isKosLibraryAvailable(): boolean {
  return !!relay();
}
function broadcast() {
  if (pushTimer || !current) return;
  // Coalesce bursts: the snapshot already carries the newest full state.
  pushTimer = setTimeout(() => {
    pushTimer = undefined;
    const snapshot = current?.service.getSnapshot();
    if (!snapshot) return;
    for (const window of BrowserWindow.getAllWindows()) {
      try { if (isTrustedAppRendererWindow(window)) window.webContents.send(KOS_STATE_CHANNEL, snapshot); }
      catch { log.warn('kos library state could not reach a renderer'); }
    }
  }, 16);
}
export function getKosLibrary(): Promise<KosLibrary> {
  const baseUrl = relay();
  if (!baseUrl) return Promise.reject(new KosLibraryError('KOS_LIBRARY_UNAVAILABLE'));
  if (current) {
    if (current.meta.relay === baseUrl) return Promise.resolve(current);
    stopKosLibrary();
  }
  const userData = app.getPath('userData');
  const localOnly = isLocalKosOrigin(baseUrl);
  sql ??= new LibrarySqlService({
    workerScriptPath: defaultLibraryDbWorkerPath,
    betterSqliteModulePath: () => resolveBetterSqliteModuleEntry() ?? 'better-sqlite3',
    betterSqliteNativeBinding: resolveBetterSqliteNativeBinding,
    log,
  });
  const service = sql;
  const root = localOnly
    ? path.join(userData, 'kos-library-local')
    : path.join(userData, 'kos-library');

  if (localOnly && !localVault) {
    localVault = createLocalVaultBackend({
      root,
      managedVaultDir: (vaultId) => managedVaultRoot(userData, LOCAL_KOS_RELAY_ORIGIN, vaultId),
      onChanged: () => wakeKosLibrary(),
    });
  }
  const activeLocalVault = localOnly ? localVault : null;

  return starting ??= createKosLibrary({
    root,
    baseUrl,
    sql: service,
    fetch: activeLocalVault
      ? (url, init) => activeLocalVault.fetch(url, init)
      : (url, init) => {
          const secretHeaders = personalRelaySecretHeaders();
          const headers = Object.keys(secretHeaders).length > 0
            ? { ...init.headers, ...secretHeaders }
            : init.headers;
          return net.fetch(url, { ...init, headers });
        },
    pluginDatabase: localOnly
      ? null
      : (() => { try { return ownerScopedUserDataPath(...PLUGIN_LIBRARY); } catch { return null; } })(),
    async copySqlite(from, to) {
      const db = createBetterSqliteDatabase(from, { readonly: true });
      try { await db.backup(to); } finally { db.close(); }
    },
    active: () => relay() === baseUrl,
    readLocalBinaryPart: localOnly
      ? async (vaultId, file, offset) => {
          if (!isVaultId(vaultId) || relay() !== baseUrl) return null;
          const dir = managedVaultRoot(userData, LOCAL_KOS_RELAY_ORIGIN, vaultId);
          const disk = new VaultFolder(dir, path.join(root, 'history'));
          const bytes = await disk.readRange(file.path, offset, file.size);
          return relay() === baseUrl ? Buffer.from(bytes).toString('base64') : null;
        }
      : (vaultId, file, offset) => readManagedVaultPart(userData, baseUrl, vaultId, file, offset, () => relay() === baseUrl),
  }).then(created => {
    current = created;
    created.service.subscribe(broadcast);
    bookIndexer?.stop();
    bookIndexer = startDesktopBackgroundBookIndexer({
      service: created.service,
      userData,
      baseUrl,
      active: () => current === created && relay() === baseUrl,
    });
    if (created.meta.migratedFrom) log.info('kos library copied from plugin', { at: created.meta.migratedFrom.at });
    if (!localOnly) {
      void backfillCachedCoversToManagedVaults(userData, baseUrl).catch(() => undefined);
      // The relay route is only active once the library can start, so the one-shot retirement
      // runs here instead of at IPC registration.
      if (!retirementStarted && process.env.UMEDA_KOS_RETIRE_WORK) { retirementStarted = true; startLegacyWorkRetirement(created); }
    }
    return created;
  }).finally(() => { starting = null; });
}

/** Woken by Vault change notices; a missing or stopped library is not an error. */
export function wakeKosLibrary(): void { void current?.wake(); }
export function stopKosLibrary(): void {
  bookIndexer?.stop(); bookIndexer = null;
  current?.stop(); current = null;
  localVault?.stop(); localVault = null;
  void sql?.dispose(); sql = null;
}

export function registerKosLibraryIpc(): void {
  if (process.platform === 'darwin' && process.env.UMEDA_WEB_CLIPPER === '1' && process.env.XDT_UI_MOCK !== '1') {
    const controller = new AbortController();
    onQuit('umeda-web-clipper', () => controller.abort());
    void realpath(app.getPath('userData')).then(profile => startWebClipperSocket({ ...clipperAddress(profile), signal: controller.signal, async save(clip, signal) {
      const owner = activeOwnerScopeKey();
      const baseUrl = relay();
      const isCurrent = () => !signal.aborted && !isAppSessionBoundaryPending() && activeOwnerScopeKey() === owner && relay() === baseUrl;
      if (!baseUrl || getActiveAppSession().mode !== 'local' || !isCurrent()) throw new KosLibraryError('KOS_LIBRARY_UNAVAILABLE');
      const instance = await getKosLibrary();
      if (instance.meta.relay !== baseUrl) throw new KosLibraryError('KOS_LIBRARY_UNAVAILABLE');
      return instance.service.saveWebClip(clip, undefined, isCurrent);
    } })).catch(() => { if (!controller.signal.aborted) log.warn('local web clipper socket unavailable'); });
  }
  onQuit('kos-library', stopKosLibrary);
  ipcMain.handle(KOS_AVAILABLE_CHANNEL, event => { assertTrustedAppRendererEvent(event); return !!relay(); });
  ipcMain.handle(KOS_LIBRARY_CHANNEL, async (event, request: unknown) => {
    assertTrustedAppRendererEvent(event);
    let instance: KosLibrary;
    try { instance = await getKosLibrary(); }
    catch (error) {
      const code = error instanceof KosLibraryError ? error.message : 'KOS_LIBRARY_UNAVAILABLE';
      log.warn('kos library could not start', { code });
      throwIpcError('PRECONDITION_FAILED', code);
    }
    // Electron drops custom error fields across invoke; the page maps status 409/423 itself.
    try { return { ok: true, result: await instance.call(request) }; }
    catch (error) {
      const status = (error as { status?: number })?.status;
      return { ok: false, error: error instanceof Error ? error.message : 'KOS_LIBRARY_FAILED', ...(typeof status === 'number' ? { status } : {}) };
    }
  });
  ipcMain.handle(KOS_BOOK_RESOURCE_CHANNEL, async (event, payload: unknown) => {
    assertTrustedAppRendererEvent(event);
    const baseUrl = relay();
    if (!baseUrl || !payload || typeof payload !== 'object') return null;
    const req = payload as {
      action?: string;
      vaultId?: string;
      hash?: string;
      dataUrl?: string;
      file?: { path?: string; revision?: number; hash?: string | null; size?: number };
    };
    const userData = app.getPath('userData');
    if (req.action === 'import') {
      const localOnly = isLocalKosOrigin(baseUrl);
      let targetVault: { id: string; directory: string } | undefined;
      if (localOnly) {
        const vaultId = typeof req.vaultId === 'string' && req.vaultId !== 'all' && isVaultId(req.vaultId)
          ? req.vaultId
          : LOCAL_DEFAULT_VAULT_ID;
        const directory = managedVaultRoot(userData, LOCAL_KOS_RELAY_ORIGIN, vaultId);
        await fs.mkdir(directory, { recursive: true, mode: 0o700 });
        await getKosLibrary();
        targetVault = { id: vaultId, directory };
      } else {
        let config: { version?: number; vaults?: Array<{ id?: string; managed?: boolean; directory?: string }> };
        try {
          config = JSON.parse(await fs.readFile(path.join(userData, 'vault-sync.json'), 'utf8'));
        } catch {
          return { error: 'LIBRARY_UNAVAILABLE', imported: 0, deduped: 0, failed: 0, tooLarge: 0 };
        }
        const vaults = config.version === 1 && Array.isArray(config.vaults)
          ? config.vaults.filter((v): v is { id: string; managed: true; directory: string } =>
            Boolean(v && isVaultId(String(v.id ?? '')) && v.managed === true && typeof v.directory === 'string'
              && path.resolve(v.directory) === managedVaultRoot(userData, baseUrl, String(v.id))))
          : [];
        targetVault = (typeof req.vaultId === 'string' && req.vaultId !== 'all'
          ? vaults.find((v) => v.id === req.vaultId)
          : vaults[0]) ?? vaults[0];
      }
      if (!targetVault) {
        return { error: 'LIBRARY_UNAVAILABLE', imported: 0, deduped: 0, failed: 0, tooLarge: 0 };
      }
      const win = BrowserWindow.fromWebContents(event.sender) ?? undefined;
      const dialogOptions: Electron.OpenDialogOptions = {
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Books (PDF, EPUB)', extensions: ['pdf', 'epub'] }],
      };
      const picked = win
        ? await dialog.showOpenDialog(win, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions);
      if (picked.canceled || !picked.filePaths.length) {
        return { cancelled: true, imported: 0, deduped: 0, failed: 0, tooLarge: 0 };
      }
      let imported = 0;
      let deduped = 0;
      let failed = 0;
      let tooLarge = 0;
      for (const sourcePath of picked.filePaths) {
        const ext = path.extname(sourcePath).replace(/^\./, '').toLowerCase();
        if (ext !== 'pdf' && ext !== 'epub') { failed += 1; continue; }
        const stem = path.basename(sourcePath, path.extname(sourcePath));
        try {
          const result = await importBookIntoVault({
            vaultDirectory: targetVault.directory,
            staging: sourcePath,
            name: safeBookName(stem, ext),
            maxBytes: VAULT_FILE_MAX_BYTES,
          });
          if (localOnly && localVault) {
            const bytes = await fs.readFile(path.join(targetVault.directory, ...result.path.split('/')));
            await localVault.ingestFile(targetVault.id, result.path, new Uint8Array(bytes));
          }
          if (result.deduped) deduped += 1;
          else imported += 1;
        } catch (err) {
          if (err instanceof BookImportError && err.message === 'BOOK_IMPORT_FILE_TOO_LARGE') {
            tooLarge += 1;
          } else {
            failed += 1;
            log.warn('local book import failed', { error: err instanceof Error ? err.message : String(err) });
          }
        }
      }
      if (imported > 0 || deduped > 0) {
        if (!localOnly) wakeVaultSync();
        wakeKosLibrary();
      }
      return { imported, deduped, failed, tooLarge };
    }
    if (req.action === 'saveCover' && typeof req.hash === 'string' && typeof req.dataUrl === 'string') {
      const saved = await saveBookCoverDataUrl(userData, req.hash, req.dataUrl);
      if (saved && typeof req.vaultId === 'string') {
        void publishCoverToManagedVault(userData, baseUrl, req.vaultId, req.hash, saved.path).catch(() => undefined);
      }
      return { saved: Boolean(saved) };
    }
    const file = req.file;
    if (
      typeof req.vaultId !== 'string'
      || !file
      || typeof file.path !== 'string'
      || typeof file.hash !== 'string'
      || typeof file.size !== 'number'
      || typeof file.revision !== 'number'
    ) {
      return null;
    }
    const descriptor = { path: file.path, revision: file.revision, hash: file.hash, size: file.size };
    if (req.action === 'cover') {
      let cached = await findCachedCoverFile(userData, descriptor.hash);
      if (cached) {
        void publishCoverToManagedVault(userData, baseUrl, req.vaultId, descriptor.hash, cached.path).catch(() => undefined);
      } else {
        cached = await findManagedVaultCoverFile(userData, baseUrl, req.vaultId, descriptor.hash);
      }
      if (!cached && /\.epub$/i.test(descriptor.path)) {
        const diskPath = await resolveBookFileOnDisk(userData, baseUrl, req.vaultId, descriptor, false);
        if (diskPath) {
          cached = await extractAndCacheEpubCover(userData, descriptor.hash, diskPath);
          if (cached) {
            void publishCoverToManagedVault(userData, baseUrl, req.vaultId, descriptor.hash, cached.path).catch(() => undefined);
          }
        }
      }
      if (cached) return { coverUrl: buildUmedaBookCoverUrl(req.vaultId, descriptor) };
      if (/\.pdf$/i.test(descriptor.path)) {
        const diskPath = await resolveBookFileOnDisk(userData, baseUrl, req.vaultId, descriptor, false);
        if (diskPath) return { fileUrl: buildUmedaBookFileUrl(req.vaultId, descriptor) };
      }
      return null;
    }
    if (req.action === 'reveal') {
      const diskPath = await resolveBookFileOnDisk(userData, baseUrl, req.vaultId, descriptor, false);
      if (!diskPath) return { revealed: false };
      shell.showItemInFolder(diskPath);
      return { revealed: true };
    }
    if (req.action === 'stream') {
      if (/\.pdf$/i.test(descriptor.path)) {
        return { fileUrl: buildUmedaBookFileUrl(req.vaultId, descriptor) };
      }
      if (/\.epub$/i.test(descriptor.path)) {
        return { epubBaseUrl: buildUmedaEpubBaseUrl(req.vaultId, descriptor) };
      }
    }
    return null;
  });
}
