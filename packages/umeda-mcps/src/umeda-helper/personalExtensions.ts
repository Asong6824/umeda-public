import type { LiziMcpSessionContext } from '../types.js';
import type { XdtHelperToolRegistry } from '../umedaHelperToolRegistry.js';
import type { CreationStudioCallback } from './creation.js';

export type PersonalBookFinderRequest = Record<string, unknown>;
export type PersonalBookFinderCallback = (
  context: LiziMcpSessionContext,
  request: PersonalBookFinderRequest,
) => Promise<Record<string, unknown>>;

/** Open-source public edition registers no external book-finder, Personal Blog, or Station Stamps MCP tools. */
export const PERSONAL_ZLIBRARY_CATALOG_TOOLS: readonly string[] = [];
export const PERSONAL_ZLIBRARY_CATALOG_ALIASES: readonly string[] = [];
export const PERSONAL_ZLIBRARY_CATALOG_SUMMARY_SUFFIX = '';

export function registerPersonalMcpBookFinderTools(
  _registry: XdtHelperToolRegistry,
  _current: () => LiziMcpSessionContext,
  _callback: PersonalBookFinderCallback,
): void {
  // No-op in public edition.
}

export function registerPersonalMcpCreationTools(
  _registry: XdtHelperToolRegistry,
  _current: () => LiziMcpSessionContext,
  _callback: CreationStudioCallback,
): void {
  // No-op in public edition.
}
