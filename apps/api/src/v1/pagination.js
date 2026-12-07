import { BadRequestError } from '@apiwatch/shared';

/**
 * Encodes a cursor object as URL-safe base64.
 * @param {object} payload
 * @returns {string}
 */
export function encodeCursor(payload) {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

/**
 * Decodes a base64url cursor string.
 * @param {string} cursor
 * @returns {object}
 */
export function decodeCursor(cursor) {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid cursor');
    }
    return parsed;
  } catch {
    throw new BadRequestError('Invalid pagination cursor');
  }
}

/**
 * Applies cursor-based pagination over a deterministically sorted array of items.
 * Items should be sorted by `(createdAt DESC, id DESC)` or `(id ASC)`.
 *
 * @param {Array<object>} items
 * @param {object} options
 * @param {string} [options.cursor]
 * @param {number} [options.limit=20]
 * @returns {{ data: Array<object>, pagination: { nextCursor: string|null, hasMore: boolean, limit: number } }}
 */
export function paginateWithCursor(items, { cursor, limit = 20 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  let startIndex = 0;

  if (cursor) {
    const decoded = decodeCursor(cursor);
    if (decoded.id) {
      const idx = items.findIndex((item) => item.id === decoded.id);
      if (idx >= 0) {
        startIndex = idx + 1;
      } else if (typeof decoded.offset === 'number') {
        startIndex = decoded.offset;
      }
    } else if (typeof decoded.offset === 'number') {
      startIndex = decoded.offset;
    }
  }

  const slice = items.slice(startIndex, startIndex + safeLimit);
  const hasMore = startIndex + safeLimit < items.length;
  const lastItem = slice[slice.length - 1];
  const nextCursor =
    hasMore && lastItem
      ? encodeCursor({ id: lastItem.id, offset: startIndex + safeLimit })
      : null;

  return {
    data: slice,
    pagination: {
      nextCursor,
      hasMore,
      limit: safeLimit,
    },
  };
}
