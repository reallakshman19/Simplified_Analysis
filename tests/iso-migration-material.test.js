import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isoDrawRuntimeFiles} from '../scripts/iso-draw-runtime.mjs';

test('authored continuation copies only unambiguous user PIPE material identity and persists its provenance',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'sa-iso-mat-'));
 try{
  for(const [p,file] of isoDrawRuntimeFiles())if(p.startsWith('src/')&&p.endsWith('.js')){
   const dest=join(temp,p);await mkdir(dirname(dest),{recursive:true});await copyFile(file,dest);
  }
  const get=name=>import(pathToFileURL(join(temp,'src/iso3d',name)).href);
  const {createEmptyIsoDoc,extricateRouteFromNode}=await get('isoRouteModel.js'), {extricateRouteToPoint}=await get('isoDraftingCoords.js');
  const {isoMaterialEdit}=await get('isoMaterialLibrary.js'),{describeIsoMemberInputs}=await get('isoInputBasis.js');
  const {buildAttrs}=await get('isoUxmlWriteAttributes.js'),{extractExternalProcessMeta}=await get('isoUxmlAttrHelper.js');
  const pick=(d,i=0)=>d.segments[i];
  const start=(material,basis,type='PIPE')=>{
   let d=extricateRouteFromNode(createEmptyIsoDoc(),{axis:'+X',lengthMm:2000,type});
   d.segments[0]={...d.segments[0],diameter:114.3,thickness:6,material,meta:{...d.segments[0].meta,materialBasis:basis,massKg:99,massKgPerM:15}};
   return d;
  };
  const axis=(d,opts={})=>extricateRouteFromNode(d,{axis:'+Y',lengthMm:1000,...opts});
  const point=(d,opts={})=>extricateRouteToPoint(d,[4000,1000,0],opts);
  for(const extend of [axis,point]){
   let d=start('Carbon Steel','user');d=extend(d);let n=pick(d,1);
   assert.equal(n.material,'Carbon Steel');assert.equal(n.meta.materialBasis,'user');assert.equal(n.meta.materialInheritedFromId,'S1');assert.equal(n.meta.materialNumber,undefined);assert.equal(n.meta.massKg,undefined);assert.equal(n.meta.massKgPerM,undefined);
   assert.match(describeIsoMemberInputs(n).find(x=>x.label==='Material').source,/Inherited user material from S1/);
   const attrs=buildAttrs(n,100,'L1');assert.equal(attrs.raw['PIPETOOLS-MATERIAL-INHERITED-FROM'],'S1');
   const imported=extractExternalProcessMeta({rawAttributes:attrs.raw,derived:attrs.derived});assert.equal(imported.meta.materialInheritedFromId,'S1');assert.equal(imported.meta.materialBasis,'user');
   assert.equal(isoMaterialEdit(n,'Carbon Steel').meta.materialInheritedFromId,undefined);
   const explicit=start('Grade X','user');explicit.segments[0].meta.materialNumber='12';explicit.segments[0].meta.materialCode='3';
   const a=pick(extend(explicit),1);assert.deepEqual([a.material,a.meta.materialNumber,a.meta.materialCode],['Grade X','12','3']);
   for(const input of [start('Carbon Steel',undefined),start('Carbon Steel','catalogue'),start('Carbon Steel','user','RIGID'),start(null,'user')])assert.equal(pick(extend(input),1).meta.materialBasis,undefined);
   assert.equal(pick(extend(start('Carbon Steel','user'),{type:'VALVE'}),1).meta.materialBasis,undefined);
   const conflict=axis(start('Carbon Steel','user'));conflict.segments[1]=isoMaterialEdit(conflict.segments[1],'Stainless');
   assert.equal(pick(extend(conflict,{fromNodeId:'N2'}),2).meta.materialBasis,undefined);
   const def=createEmptyIsoDoc();def.activeDefaults.material='Carbon Steel';assert.equal(pick(extend(def)).meta.materialBasis,undefined);
   const untrusted=extractExternalProcessMeta({rawAttributes:{MATERIAL:'Carbon Steel','PIPETOOLS-MATERIAL-INHERITED-FROM':'S1'}});assert.equal(untrusted.meta.materialBasis,undefined);assert.equal(untrusted.meta.materialInheritedFromId,undefined);
  }
 }finally{await rm(temp,{recursive:true,force:true});}
});
