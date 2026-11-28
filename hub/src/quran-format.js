// The Quran data the CSE indexer publishes on the lib site and the quran Worker reads
// (indexer/quran-data.js writes it, quran/worker/data.js serves tanzil's page from it): one copy, so
// the two can't drift apart. The files themselves are named by the manifest.

// Verses in the Quran, the length of every published text.
export const VERSES = 6236;
// The Quran scripts tanzil offers (its own text types), each published as a text; translations
// come besides.
export const QURAN_TYPES = Object.freeze(['simple', 'simple-plain', 'simple-min', 'simple-clean', 'uthmani', 'uthmani-min']);
// Where on the lib site the manifest lies: what is published, each text's file.
export const MANIFEST_PATH = 'quran/manifest.json';
