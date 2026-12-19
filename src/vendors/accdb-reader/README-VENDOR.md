# accdb-reader

Reads an Access database (`.accdb`) in the browser or in Node: [mdb-reader](https://github.com/andipaetzold/mdb-reader)
with `pako` and `buffer`, bundled into one file so the app needs no new npm packages. Do not edit.
Rebuild with `node scripts/build-accdb-reader.mjs <folder that holds node_modules/mdb-reader>`.

The decryption libraries are left out on purpose; a password-protected database is refused by name.
Used only by `src/core/geometry/adapters/accdbToUxml.js`. How: `docs/ACCDB_TO_UXML.md`.
