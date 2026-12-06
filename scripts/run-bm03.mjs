import {writeFileSync} from 'node:fs';
import {compareBM03} from '../src/benchmarking/samples/bm03.js';
const r=compareBM03();writeFileSync(new URL('../reports/bm03-rack-validation-local.json',import.meta.url),JSON.stringify(r,null,2)+'\n');console.log('BM-03 '+r.passed+'/'+r.total);if(r.passed!==r.total)process.exitCode=1;
