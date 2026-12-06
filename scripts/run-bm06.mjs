import {writeFileSync} from 'node:fs';
import {loadBM06,compareBM06} from '../src/benchmarking/samples/bm06.js';
const {geometry,project}=loadBM06(),r=compareBM06(geometry,project);
writeFileSync(new URL('../reports/bm06-integrated-validation-local.json',import.meta.url),JSON.stringify(r,null,2)+'\n');
console.log('BM-06 '+r.passed+'/'+r.total);if(r.passed!==r.total)process.exitCode=1;
