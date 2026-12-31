// A short fingerprint of a text (FNV-1a, 32 bits, in base 36): the same text always gives the same
// one. For telling texts apart, not for security. Used by the Reader (a book opened from the device:
// its saved position and bookmarks), the CSE indexer (a local book's fingerprint, the library's file
// list, the names of the text folders) and the CSE page with it (src/cse-index.js: the shard a trigram
// lives in). ⚠️ Never changed: published indexes and saved positions are found by it.

/** The fingerprint as a number. @param {string} s @returns {number} */
export function hashNumber(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** @param {string} s @returns {string} */
export const hashText = (s) => hashNumber(s).toString(36);
