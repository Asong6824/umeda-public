/** Open-source public edition ships without an external book-finder bridge. */
export const KOS_BOOK_FINDER_ENABLED = false;

export const callPersonalBookFinder: ((payload: unknown) => Promise<unknown>) | null = null;
