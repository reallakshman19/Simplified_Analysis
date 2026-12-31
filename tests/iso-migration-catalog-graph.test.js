import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isoDrawRuntimeFiles} from '../scripts/iso-draw-runtime.mjs';
import {isoDownstreamCatalogTargets as donor} from '../vendor/iso-draw/pipetools/js/iso3d/isoCatalogContext.js';
const edge=(id,a,b,lock=false)=>({id,startNodeId:a,endNodeId:b,meta:{manualLock:lock}});
test('directed downstream catalogue traversal exactly retains donor order, locks, duplicate IDs and cycles',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'sa-catalog-graph-'));
 try{
  for(const [p,file] of isoDrawRuntimeFiles())if((p.startsWith('src/')||p.startsWith('pipetools/js/'))&&p.endsWith('.js')){
   const dest=join(temp,p);await mkdir(dirname(dest),{recursive:true});await copyFile(file,dest);
  }
  const {isoDownstreamCatalogTargets:next}=await import(pathToFileURL(join(temp,'pipetools/js/iso3d/isoCatalogContext.js')).href);
  const scenarios=[
   [edge('S','A','B'),edge('R','B','C'),edge('L','B','D',true),edge('C','C','E'),edge('F','D','E'),edge('G','E','A')],
   [edge('S','A','B'),edge('X','B','C'),edge('X','B','D'),edge('C','C','E'),edge('D','D','F')],
   [edge('S','A','B'),edge('P','B','C'),edge('Q','B','C'),edge('R','C','B'),edge('T','C','D')],
   [edge('S',0,-0),edge('N',NaN,0),edge('A',0,undefined),edge('B',undefined,null),edge('C',null,NaN)],
   [],[edge('S','A','B',true)]
  ];
  let seed=159157;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  for(let k=0;k<100;k++){const m=40+Math.floor(rng()*100),v=2+Math.floor(rng()*35);const segs=[];for(let i=0;i<m;i++)segs.push(edge('S'+Math.floor(rng()*m),Math.floor(rng()*v),Math.floor(rng()*v),rng()<.3));scenarios.push(segs);}
  for(const segments of scenarios)for(const id of [...segments.map(x=>x.id),'MISSING'])assert.deepEqual(next({segments},id),donor({segments},id));
  const chain=Array.from({length:50000},(_,i)=>edge('S'+i,'N'+i,'N'+(i+1),i%7===0));
  const expected=chain.slice(1).filter((_,i)=>(i+1)%7!==0).map(s=>s.id);
  assert.deepEqual(next({segments:chain},'S0'),expected);
  // Retain traditional in-place update semantics (no stale adjacency).
  chain[1].startNodeId='OFFCHAIN';assert.deepEqual(next({segments:chain},'S0'),[]);
 }finally{await rm(temp,{recursive:true,force:true});}
});
