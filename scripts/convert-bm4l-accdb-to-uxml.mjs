import {existsSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {convertBm4lAccdb} from './bm4l-accdb-projection.mjs';

const [lfeaArg,outArg]=process.argv.slice(2);
if(!lfeaArg||!outArg||process.argv.length!==4)throw Error('Usage: node scripts/convert-bm4l-accdb-to-uxml.mjs <LFEA-checkout> <existing-output-directory>');
const lfea=resolve(lfeaArg), out=resolve(outArg);
if(!statSync(out).isDirectory())throw Error('Output must be a directory.');
const names=['BM4_L_ACCDB_Input_Only.json','BM4_L_Converted.uxml','BM4_L_Conversion_Audit.json'];
for(const name of names)if(existsSync(join(out,name)))throw Error('Refusing to overwrite '+name);
const bytes=readFileSync(join(lfea,'benchmarks/LFEA/BM4/BM4_L/BM4_L.ACCDB'));
const {uxml,summary,inputArchive}=await convertBm4lAccdb(bytes,lfea);
const json=value=>JSON.stringify(value,null,2)+'\n';
[names[0],names[1],names[2]].forEach((name,i)=>writeFileSync(join(out,name),[json(inputArchive),uxml,json(summary)][i],{flag:'wx'}));
console.log(JSON.stringify(summary,null,2));
