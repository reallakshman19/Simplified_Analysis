import {writeFileSync} from 'node:fs';
import {sampleIds,loadSample,compareSample} from '../src/benchmarking/samples/sampleRegistry.js';
const records=[];
for(const id of sampleIds){const x=loadSample(id),r=compareSample(id,x.geometry,x.rack&&id==='BM-03'?x.rack:x.settings);records.push({...r,result:undefined});if(id==='BM-01'){const m=compareSample(id,x.geometry,x.settings,true);records.push({...m,result:undefined});}}
const passed=records.reduce((n,r)=>n+r.passed,0),total=records.reduce((n,r)=>n+r.total,0);
writeFileSync(new URL('../reports/all-engineering-benchmarks-local.json',import.meta.url),JSON.stringify({passed,total,records},null,2)+'\n');
console.log(records.map(r=>r.id+' '+r.passed+'/'+r.total).join('\n'));console.log(passed+'/'+total);if(passed!==total)process.exitCode=1;
