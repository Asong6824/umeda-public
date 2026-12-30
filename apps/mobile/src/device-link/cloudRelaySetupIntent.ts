/**
 * In-memory intent holder for `umeda://relay-setup?url=<https>&name=<name>[&secret=<secret>]`
 * scanned from Desktop Settings QR code.
 *
 * The relay secret stays strictly in memory (never placed in Expo Router query params
 * or logged) and expires automatically after 10 minutes.
 */
import { useSyncExternalStore } from 'react';
import { normalizeRelayBaseUrl } from '@umeda/device-link';

export const CLOUD_RELAY_SETUP_ROUTE = '/settings';
const SETUP_INTENT_TTL_MS = 10 * 60_000;

export interface CloudRelaySetupPayload {
  baseUrl: string;
  name: string;
  secret?: string;
}

export interface CloudRelaySetupIntent {
  id: number;
  payload: CloudRelaySetupPayload | null;
}

let pending: CloudRelaySetupIntent | null = null;
let sequence = 0;
let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function release(): void {
  pending = null;
  clearTimeout(expiry);
  expiry = undefined;
}

const SCHEME_PREFIX = /^[a-zA-Z][\w+.-]*:\/\//;

function normalizeSetupPath(raw: string): string {
  const noScheme = raw.trim().replace(SCHEME_PREFIX, '/');
  return noScheme.startsWith('/') ? noScheme : `/${noScheme}`;
}

export function isCloudRelaySetupPath(raw: string): boolean {
  const pathname = normalizeSetupPath(raw).split(/[?#]/)[0].replace(/\/+$/, '');
  return pathname === '/relay-setup';
}

export function parseCloudRelaySetupUri(raw: string): CloudRelaySetupPayload | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  // Also accept bare https:// URLs when pasted manually into the Mobile input field.
  if (/^https:\/\//i.test(trimmed)) {
    const baseUrl = normalizeRelayBaseUrl(trimmed);
    return baseUrl ? { baseUrl, name: 'Umeda' } : null;
  }
  if (!isCloudRelaySetupPath(trimmed)) return null;
  try {
    const normalized = SCHEME_PREFIX.test(trimmed) ? trimmed : `umeda://${trimmed.replace(/^\/+/, '')}`;
    const parsed = new URL(normalized);
    const baseUrl = normalizeRelayBaseUrl(parsed.searchParams.get('url') ?? '');
    if (!baseUrl) return null;
    const rawName = (parsed.searchParams.get('name') ?? '').trim().slice(0, 64);
    const rawSecret = (parsed.searchParams.get('secret') ?? '').trim();
    if (rawSecret.length > 512) return null;
    return {
      baseUrl,
      name: rawName || 'Umeda',
      ...(rawSecret ? { secret: rawSecret } : {}),
    };
  } catch {
    return null;
  }
}

export function receiveCloudRelaySetupIntent(raw: string): boolean {
  if (!isCloudRelaySetupPath(raw)) return false;
  release();
  const payload = parseCloudRelaySetupUri(raw);
  pending = { id: ++sequence, payload };
  if (payload) {
    expiry = setTimeout(clearCloudRelaySetupIntent, SETUP_INTENT_TTL_MS);
  }
  notify();
  return true;
}

export function clearCloudRelaySetupIntent(): void {
  if (!pending) return;
  release();
  notify();
}

export const getPendingCloudRelaySetupIntent = (): CloudRelaySetupIntent | null => pending;

export function subscribeCloudRelaySetupIntent(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const usePendingCloudRelaySetupIntent = (): CloudRelaySetupIntent | null =>
  useSyncExternalStore(
    subscribeCloudRelaySetupIntent,
    getPendingCloudRelaySetupIntent,
    getPendingCloudRelaySetupIntent,
  );
