/**
 * Shared secret for `UMEDA_AUTH_MODE=none` Cloudflare relays.
 *
 * Resolution priority:
 *   1. Runtime secret encrypted via OS keychain (`Electron safeStorage`, never plaintext);
 *   2. Process environment variable `UMEDA_RELAY_SECRET` (backward-compatible fallback).
 *
 * Never logged, never committed to git, and never returned verbatim in broadcast state.
 */
import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { oauthSecureStorageAvailable } from '../plugin-oauth/identityStore.js';
import { atomicWriteFileSync, readAtomicFileSync } from '../utils/atomicWriteFile.js';

export const UMEDA_RELAY_SECRET_HEADER = 'x-umeda-relay-secret';

const ENCRYPTED_PREFIX = 'safe-storage:v1:';
const SECRET_FILE_NAME = 'personal-relay-secret.json';

interface StoredSecretEnvelope {
  version: 1;
  encrypted_secret: string;
}

let hydrated = false;
let cachedRuntimeSecret: string | null = null;

function secretFilePath(): string | null {
  try {
    const dir = app?.getPath?.('userData');
    return dir ? path.join(dir, SECRET_FILE_NAME) : null;
  } catch {
    return null;
  }
}

function isSecureStorageReady(): boolean {
  try {
    if (!safeStorage || typeof safeStorage.isEncryptionAvailable !== 'function') return false;
    const backend = typeof safeStorage.getSelectedStorageBackend === 'function'
      ? safeStorage.getSelectedStorageBackend()
      : undefined;
    return oauthSecureStorageAvailable({
      platform: process.platform,
      available: safeStorage.isEncryptionAvailable(),
      backend,
    });
  } catch {
    return false;
  }
}

/** Load encrypted runtime secret from disk into memory once (best-effort on unavailable keychain). */
export function hydratePersonalRelaySecret(): void {
  hydrated = true;
  const file = secretFilePath();
  if (!file) return;
  try {
    const raw = readAtomicFileSync(file);
    if (!raw) {
      cachedRuntimeSecret = null;
      return;
    }
    const parsed = JSON.parse(raw) as Partial<StoredSecretEnvelope>;
    if (parsed?.version !== 1 || typeof parsed.encrypted_secret !== 'string') return;
    if (!parsed.encrypted_secret.startsWith(ENCRYPTED_PREFIX)) return;
    if (!isSecureStorageReady()) return;
    const buf = Buffer.from(parsed.encrypted_secret.slice(ENCRYPTED_PREFIX.length), 'base64');
    const plain = safeStorage.decryptString(buf).trim();
    cachedRuntimeSecret = plain || null;
  } catch {
    // Keep cache empty on decrypt error; never crash startup or leak ciphertext details.
    cachedRuntimeSecret = null;
  }
}

/** Persist or clear the runtime relay secret via OS keychain (`safeStorage`). Refuses plaintext fallback. */
export function setPersonalRelaySecret(
  secret: string | null,
): { ok: true; configured: boolean } | { ok: false; error: 'SECURE_STORAGE_UNAVAILABLE' } {
  const trimmed = secret?.trim() ?? '';
  const file = secretFilePath();
  if (!trimmed) {
    cachedRuntimeSecret = null;
    hydrated = true;
    if (file) {
      try { fs.rmSync(file, { force: true }); } catch { /* ignore */ }
    }
    return { ok: true, configured: Boolean(process.env.UMEDA_RELAY_SECRET?.trim()) };
  }
  if (!isSecureStorageReady() || !file) {
    return { ok: false, error: 'SECURE_STORAGE_UNAVAILABLE' };
  }
  const encrypted = safeStorage.encryptString(trimmed);
  const envelope: StoredSecretEnvelope = {
    version: 1,
    encrypted_secret: `${ENCRYPTED_PREFIX}${encrypted.toString('base64')}`,
  };
  atomicWriteFileSync(file, `${JSON.stringify(envelope, null, 2)}\n`);
  cachedRuntimeSecret = trimmed;
  hydrated = true;
  return { ok: true, configured: true };
}

export function getPersonalRelaySecret(): string | null {
  if (!hydrated) hydratePersonalRelaySecret();
  if (cachedRuntimeSecret) return cachedRuntimeSecret;
  const raw = process.env.UMEDA_RELAY_SECRET?.trim();
  return raw ? raw : null;
}

export function hasPersonalRelaySecret(): boolean {
  return getPersonalRelaySecret() !== null;
}

export function personalRelaySecretHeaders(): Record<string, string> {
  const secret = getPersonalRelaySecret();
  return secret ? { [UMEDA_RELAY_SECRET_HEADER]: secret } : {};
}

export function resetPersonalRelaySecretForTests(): void {
  hydrated = false;
  cachedRuntimeSecret = null;
}
