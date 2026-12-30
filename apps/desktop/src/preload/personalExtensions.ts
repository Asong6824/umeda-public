/** Open-source public edition exposes no personal preload bridges. */
export function createPersonalPreloadApi(): Record<string, never> {
  return {};
}

export type PersonalPreloadApi = Record<string, never>;
