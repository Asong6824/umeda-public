import type { ComponentType } from 'react';
import type { BookFinderComponentProps } from './bookFinderTypes';

/** Open-source public edition ships without an external book-finder extension. */
export const BOOK_FINDER_AVAILABLE = false;

export const BookFinder: ComponentType<BookFinderComponentProps> | null = null;
