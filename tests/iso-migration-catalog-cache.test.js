import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,copyFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isoDrawRuntimeFiles} from '../scripts/iso-draw-runtime.mjs';
import {renderIsoCatalogFilters as donor} from '../vendor/iso-draw/pipetools/js/iso3d/isoCatalogFilters.js';
test('read-only catalogue markup reuse retains exact source rows and every active filter',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'sa-catalog-cache-'));
 try{
  for(const [p,file] of isoDrawRuntimeFiles())if((p.startsWith('src/')||p.startsWith('pipetools/js/'))&&p.endsWith('.js')){
   const dest=join(temp,p);await mkdir(dirname(dest),{recursive:true});await copyFile(file,dest);
  }
  const {renderIsoCatalogFilters:cached}=await import(pathToFileURL(join(temp,'pipetools/js/iso3d/isoCatalogFilters.js')).href);
  const files=['pipes.json','pipes-expanded.json','pipes-stainless.json'];
  const rows=(await Promise.all(files.map(async p=>JSON.parse(await readFile(new URL('../vendor/iso-draw/data/normalized/'+p,import.meta.url),'utf8'))))).flatMap(x=>x.rows??[]);
  assert.ok(rows.length>100);
  const inputs=[{component:'PIPE'},{component:'PIPE',nps:'4'},{component:'PIPE',nps:'1/2',schedule:'40'},
    {component:'PIPE',materialFamily:'CS'},{component:'PIPE',materialFamily:'SS',nps:'2'},
    {component:'PIPE',schedule:'SCH10S'},{component:'PIPE',nps:'8',materialFamily:'DSS'},
    {component:'PIPE',nps:'__none__'}];
  const original=JSON.stringify(rows);
  for(let pass=0;pass<3;pass++)for(const filters of inputs){const expected=donor(rows,filters);assert.equal(cached(rows,filters,true),expected);assert.equal(cached(rows,filters,false),expected);}
  const changed=rows.slice(0,30);assert.equal(cached(changed,inputs[0],true),donor(changed,inputs[0]));
  assert.equal(JSON.stringify(rows),original,'read-only cache may not mutate source rows');
 }finally{await rm(temp,{recursive:true,force:true})}
});
