import {writeFileSync} from 'node:fs';
import {loadBM05,compareBM05} from '../src/benchmarking/samples/bm05.js';
const {geometry,project}=loadBM05(),r=compareBM05(geometry,project);
writeFileSync(new URL('../reports/bm05-equipment-validation-local.json',import.meta.url),JSON.stringify(r,null,2)+'\n');console.log('BM-05 '+r.passed+'/'+r.total);if(r.passed!==r.total)process.exitCode=1;
