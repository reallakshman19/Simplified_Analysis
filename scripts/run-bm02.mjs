import {writeFileSync} from 'node:fs';
import {loadBM02,compareBM02} from '../src/benchmarking/samples/bm02.js';
import {canonicalGeometryToSketcher,sketcherToCanonicalGeometry} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
const graph=canonicalGeometryToSketcher(loadBM02());
const record=compareBM02(sketcherToCanonicalGeometry(graph.nodes,graph.segments));
writeFileSync(new URL('../reports/bm02-spatial-validation-local.json',import.meta.url),JSON.stringify(record,null,2)+'\n');
console.log('BM-02 spatial: '+record.passed+'/'+record.total+' comparisons passed.');
if(record.passed!==record.total)process.exitCode=1;
