import type { PersonalBookFinderRequest } from '@umeda/mcps';

/** Open-source public edition registers no personal main-process extensions. */
export function registerPersonalMainIpcs(): void {
  // No-op in public edition.
}

export const personalBookFinderRequestHandler:
  | ((request: PersonalBookFinderRequest) => Promise<Record<string, unknown>>)
  | undefined = undefined;
