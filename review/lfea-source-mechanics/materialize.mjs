import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const dir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(dir,'../..');
const manifest=JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export const hashRecord=value=>sha256(JSON.stringify(value));
const hashFile=async p=>sha256(await fs.readFile(p));
const entries=Object.entries;
async function treeFiles(folder,prefix=''){
 const result=[];
 for(const ent of await fs.readdir(folder,{withFileTypes:true})){
  const rel=prefix+ent.name;
  if(ent.isDirectory())result.push(...await treeFiles(path.join(folder,ent.name),rel+'/'));
  else if(ent.isFile())result.push(rel);
  else throw Error('Unexpected non-regular file in review closure: '+rel);
 }
 return result.sort();
}
async function resolveBase(){
 // A historical checkout may be supplied explicitly once production evolves.
 // Never fall back when that path is supplied: every sealed digest still applies.
 const pinned=process.env.LFEA_PINNED_BASE_ROOT;
 if(pinned!==undefined){
  assert(pinned.trim(),'LFEA_PINNED_BASE_ROOT must name the historical baseline checkout.');
  const source=path.resolve(pinned);
  await fs.access(path.join(source,'src/iso3d/solvers/isoSolverRegistry.js'));
  return source;
 }
 // Both repositories carry the same 137 verified solver files. Never choose
 // a changed production file or silently fall back to a different closure.
 const options=[path.join(root,'src/vendors/pts-iso3d'),root];
 for(const p of options){
  try{await fs.access(path.join(p,'src/iso3d/solvers/isoSolverRegistry.js'));return p;}catch{}
 }
 throw Error('No pinned local solver closure.');
}
export async function materializeReview({patched=true,baseRoot}={}){
 const source=baseRoot??await resolveBase();
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'lfea-review-'));
 const cleanup=()=>fs.rm(temp,{recursive:true,force:true});
 try{
  for(const [rel,digest] of entries(manifest.baseline.files)){
   assert(/^src\/iso3d\//.test(rel)&&!rel.includes('..'),'unsafe manifest path');
   const file=path.join(source,rel),target=path.join(temp,rel);
   const bytes=await fs.readFile(file);
   assert.equal(sha256(bytes),digest,'Pinned baseline file changed: '+rel);
   await fs.mkdir(path.dirname(target),{recursive:true});
   await fs.writeFile(target,bytes);
  }
  await fs.writeFile(path.join(temp,'package.json'),'{"type":"module"}\n');
  if(patched){
   const workDir=await fs.realpath(temp);
   const ceiling=[path.dirname(temp),path.dirname(workDir)].join(path.delimiter);
   const env={...process.env,GIT_CEILING_DIRECTORIES:ceiling};
   for(const [file,digest] of entries(manifest.review.patches)){
    const bytes=await fs.readFile(path.join(dir,'patches',file));
    assert.equal(sha256(bytes),digest,'Patch digest mismatch: '+file);
    // Apply the verified bytes in the detached closure with LF preserved on Windows.
    execFileSync('git',['-c','core.autocrlf=false','-c','core.eol=lf','apply','--no-index','--whitespace=nowarn','-p1','-'],{
     cwd:workDir,env,input:bytes,stdio:'pipe',
    });
   }
  }
  const expected=patched?manifest.review.files:manifest.baseline.files;
  const found=(await treeFiles(path.join(temp,'src'),'src/'));
  assert.deepEqual(found,Object.keys(expected).sort(),'Unexpected file in materialized closure');
  for(const [rel,digest] of entries(expected))assert.equal(await hashFile(path.join(temp,rel)),digest,'Materialized file changed: '+rel);
  const registry=await import(pathToFileURL(path.join(temp,'src/iso3d/solvers/isoSolverRegistry.js')).href);
  return {engine:registry.createIso3dEngine(),temp,cleanup,manifest};
 }catch(e){await cleanup();throw e;}
}
