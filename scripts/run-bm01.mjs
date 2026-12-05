import { writeFileSync } from 'node:fs';
import { loadBM01, compareBM01 } from '../src/benchmarking/samples/bm01.js';
import { canonicalGeometryToSketcher, sketcherToCanonicalGeometry } from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
const {nodes,segments}=canonicalGeometryToSketcher(loadBM01());
const record=compareBM01(sketcherToCanonicalGeometry(nodes,segments));
writeFileSync(new URL('../reports/bm01-foundation-validation.json',import.meta.url),JSON.stringify(record,null,2)+'\n');
console.log('BM-01 foundation: '+record.passed+'/'+record.total+' comparisons passed.');
if(record.passed!==record.total)process.exitCode=1;
