import type { ComponentType } from 'react';
import type { CreationStudioStore } from '@umeda/maker-shared/creation-store';
import type { CreationRequest, CreationResponse } from '@umeda/maker-shared/creation-studio';

/** Open-source public edition exposes only the generic Creation Studio (`media` space). */
export const CREATION_SITE_ENABLED = false;

export const CreationBlogView: ComponentType<Record<string, unknown>> | null = null;
export const CreationStampsView: ComponentType<Record<string, unknown>> | null = null;

export async function handleMobilePersonalCreationOperation(
  _request: CreationRequest,
  _store: CreationStudioStore,
  _relayBaseUrl: string,
  _fetchImpl: typeof fetch,
  _sha256Hex: (bytes: Uint8Array) => string,
): Promise<CreationResponse | null> {
  return null;
}
