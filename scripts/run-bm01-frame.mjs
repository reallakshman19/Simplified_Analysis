import {writeFileSync} from 'node:fs';
import {loadBM01} from '../src/benchmarking/samples/bm01.js';
import {compareBM01Frame} from '../src/benchmarking/samples/bm01Frame.js';
import {canonicalGeometryToSketcher,sketcherToCanonicalGeometry} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
const graph=canonicalGeometryToSketcher(loadBM01());
const record=compareBM01Frame(sketcherToCanonicalGeometry(graph.nodes,graph.segments));
writeFileSync(new URL('../reports/bm01-frame-validation-local.json',import.meta.url),JSON.stringify(record,null,2)+'\n');
console.log('BM-01 frame: '+record.passed+'/'+record.total+' comparisons passed.');
if(record.passed!==record.total)process.exitCode=1;
