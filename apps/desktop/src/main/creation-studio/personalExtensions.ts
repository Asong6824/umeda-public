import type { CreationRequest, CreationResponse } from '@umeda/maker-shared/creation-studio';
import type { CreationStudioStore } from './store';

/** Open-source edition has no personal blog or station stamps publishers. */
export async function executePersonalCreationOperation(
  _request: CreationRequest,
  _store: CreationStudioStore,
): Promise<CreationResponse | null> {
  return null;
}

export function disposePersonalCreationExtensions(): void {
  // No-op in public edition.
}
