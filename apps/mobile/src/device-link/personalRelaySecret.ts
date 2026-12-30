/**
 * Shared secret header for `UMEDA_AUTH_MODE=none` Cloudflare relays.
 * Supports both runtime SecureStore configuration (set via Settings/QR pairing)
 * and build-time `EXPO_PUBLIC_UMEDA_RELAY_SECRET` fallback (never committed to git).
 */
export const UMEDA_RELAY_SECRET_HEADER = 'x-umeda-relay-secret';

let runtimeRelaySecret: string | null = null;

export function setRuntimePersonalRelaySecret(secret: string | null): void {
  const trimmed = secret?.trim();
  runtimeRelaySecret = trimmed ? trimmed : null;
}

export function getPersonalRelaySecret(): string | null {
  if (runtimeRelaySecret) return runtimeRelaySecret;
  const raw = process.env.EXPO_PUBLIC_UMEDA_RELAY_SECRET?.trim();
  return raw ? raw : null;
}

export function personalRelaySecretHeaders(): Record<string, string> {
  const secret = getPersonalRelaySecret();
  return secret ? { [UMEDA_RELAY_SECRET_HEADER]: secret } : {};
}

/**
 * Attach `?secret=...` ONLY for URL-only native download transports (e.g., native
 * URLSession book downloader) that cannot supply custom headers. Never log the result.
 */
export function appendPersonalRelaySecretQuery(rawUrl: string): string {
  const secret = getPersonalRelaySecret();
  if (!secret) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set('secret', secret);
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}
