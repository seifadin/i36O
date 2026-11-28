// A short fingerprint of a text (FNV-1a, 32 bits, in base 36): the same text always gives the same
// one. For telling texts apart, not for security. Used by the Reader (a book opened from the device:
// its saved position and bookmarks) and the CSE indexer (a local book's fingerprint, the library's
// file list).

/** @param {string} s @returns {string} */
export function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
