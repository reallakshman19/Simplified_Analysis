import {ISO_MATERIAL_CODES,validateIsoMaterialPack} from './isoMaterialLibrary.js';
const loaded=new Map(),requests=new Map();
const asset=path=>new URL(import.meta.env.BASE_URL+'iso-materials/v1/'+path,globalThis.location.origin);
let manifest;
async function verifiedManifest(){
 if(!manifest)manifest=fetch(asset('source-sha256.json')).then(r=>{if(!r.ok)throw Error('Material manifest unavailable');return r.json();}).catch(e=>{manifest=null;throw e;});
 return manifest;
}
export function loadMaterialPack(code){
 if(!ISO_MATERIAL_CODES.includes(code))return Promise.reject(Error('Unsupported source material code.'));
 if(loaded.has(code))return Promise.resolve(loaded.get(code));
 if(requests.has(code))return requests.get(code);
 const path='code-'+code+'.json';
 const req=Promise.all([verifiedManifest(),fetch(asset(path)).then(r=>{if(!r.ok)throw Error('Material shard unavailable');return r.arrayBuffer();})]).then(async([m,bytes])=>{
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(sha!==m.files?.[path])throw Error('Material shard hash mismatch.');
  const pack=validateIsoMaterialPack(JSON.parse(new TextDecoder().decode(bytes)),code);
  loaded.set(code,pack);return pack;
 }).finally(()=>requests.delete(code));
 requests.set(code,req);return req;
}
