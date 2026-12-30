// Open-source public edition endpoint origin policy.
// Local-first builds ship without hardcoded personal or vendor domains; cached
// manifests fail closed unless a self-hosted relay is configured at runtime.

export const REGION_ENDPOINT_DOMAIN: Readonly<Record<'cn' | 'global', string>> = {
  cn: '',
  global: '',
};

export const CROSS_REGION_ENDPOINT_DOMAIN = '';

export const CROSS_REGION_ENDPOINT_KEYS: ReadonlySet<string> = new Set([
  'chatApiBaseUrl',
  'slackHookWsUrl',
  'telegramHookWsUrl',
  'xHookWsUrl',
  'feishuHookWsUrl',
]);

export interface CachedEndpointOriginPolicy {
  regionDomain: string;
  crossRegionDomain: string;
}

function allowedDomainForKey(
  key: string,
  policy: CachedEndpointOriginPolicy,
): string {
  return CROSS_REGION_ENDPOINT_KEYS.has(key)
    ? policy.crossRegionDomain
    : policy.regionDomain;
}

function hostOf(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

export function findBootstrapHostOutsideTrustedDomains(
  bootstrapBaseUrls: readonly string[],
  trustedDomains: readonly string[] = Object.values(REGION_ENDPOINT_DOMAIN),
): string | null {
  const activeDomains = trustedDomains.filter(Boolean);
  for (const baseUrl of bootstrapBaseUrls) {
    if (!baseUrl?.trim()) continue;
    const host = hostOf(baseUrl);
    if (!host) return baseUrl;
    if (activeDomains.length === 0 || !isHostWithinDomain(host, activeDomains)) return host;
  }
  return null;
}

function isHostWithinDomain(host: string, domains: readonly string[]): boolean {
  return domains.some(
    (domain) => Boolean(domain) && (host === domain || host.endsWith(`.${domain}`)),
  );
}

export function findUntrustedCachedEndpoint(
  endpoints: Readonly<Record<string, string>>,
  policy: CachedEndpointOriginPolicy,
): string | null {
  if (!policy.regionDomain || !policy.crossRegionDomain)
    return 'origin-policy-unavailable';
  for (const [key, value] of Object.entries(endpoints)) {
    if (!value) continue;
    const host = hostOf(value);
    if (host === null) return key;
    if (!isHostWithinDomain(host, [allowedDomainForKey(key, policy)]))
      return key;
  }
  return null;
}
