/**
 * Copies the bolt-set weights out of PipeComponentData's flange tables into src/core/pcd/pcdFlangeBolts.json.
 * PCD's own flange dataset leaves those columns out, so they are read from its source tables:
 *   node scripts/extract-pcd-bolt-weights.mjs <PipeComponentData>/docs/Pipedata/Database/Flan <commit>
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const [dir, commit] = process.argv.slice(2);
if (!dir || !/^[0-9a-f]{40}$/.test(commit ?? '')) throw new Error('Usage: node scripts/extract-pcd-bolt-weights.mjs <Flan folder> <40-character commit>');
const CLASSES = [150, 300, 400, 600, 900, 1500, 2500];
const COLUMNS = { dn: [1, 'nb'], count: [19, 'no of bolts'], size: [20, 'bolt size unc'], rf: [39, 'bolts wt rf'], rtj: [40, 'bolts wt rtj'] };
const number = (text) => (/^\d+(\.\d+)?$/.test(text) ? Number(text) : null);
const files = {}, rows = [];
for (const rating of CLASSES) {
  const name = `Flg${rating}.csv`, text = fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
  files[name] = createHash('sha256').update(text).digest('hex');
  const table = text.replace(/^\uFEFF/, '').trim().split('\n').map((line) => line.split(','));
  // The first table names its columns for all of them; the others have a blank or the same heading row.
  if (rating === 150) for (const [at, heading] of Object.values(COLUMNS)) if (table[1][at] !== heading) throw new Error(`${name}: column ${at} is "${table[1][at]}", not "${heading}"`);
  for (const r of table.slice(2)) {
    const dn = number(r[COLUMNS.dn[0]]), count = number(r[COLUMNS.count[0]]), rf = number(r[COLUMNS.rf[0]]), rtj = number(r[COLUMNS.rtj[0]]);
    if (dn && count && rf) rows.push([dn, rating, count, r[COLUMNS.size[0]].replace(/^0\+/, '').replace('+', ' '), rf, rtj]);
  }
}
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/core/pcd/pcdFlangeBolts.json');
const head = { source: 'PipeComponentData docs/Pipedata/Database/Flan', upstreamCommit: commit, files, columns: ['DN', 'class', 'bolts', 'size in', 'set kg, RF joint', 'set kg, RTJ joint'] };
fs.writeFileSync(out, JSON.stringify(head, null, 2).replace(/\n}$/, ',\n  "rows": [\n') + rows.map((r) => '    ' + JSON.stringify(r)).join(',\n') + '\n  ]\n}\n');
console.log(`wrote ${rows.length} bolt sets`);
