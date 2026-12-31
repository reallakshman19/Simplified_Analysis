import {previewCii14MaterialReview,applyCii14MaterialReview} from '../../../src/iso3d/cii14/ciiMaterialReview.js';
import {validateIsoMaterialPack} from '../../../src/iso3d/isoMaterialLibrary.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const asset=name=>new URL('../../data/iso-materials/v1/'+name,import.meta.url);
const cache=new Map();let manifest;
export async function loadVerifiedCiiMaterialPack(code){
 if(cache.has(code))return cache.get(code);
 manifest??=fetch(asset('source-sha256.json')).then(r=>{if(!r.ok)throw Error('Material manifest unavailable.');return r.json();}).catch(e=>{manifest=null;throw e;});
 const name='code-'+code+'.json',p=Promise.all([manifest,fetch(asset(name)).then(r=>{if(!r.ok)throw Error('Material shard unavailable.');return r.arrayBuffer();})]).then(async([m,bytes])=>{
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(sha!==m.files?.[name])throw Error('Material shard hash mismatch.');
  return validateIsoMaterialPack(JSON.parse(new TextDecoder().decode(bytes)),code);
 }).catch(e=>{cache.delete(code);throw e;});cache.set(code,p);return p;
}
const current=iso=>iso.ciiMaterialPreview?.doc===iso.doc?iso.ciiMaterialPreview:{doc:iso.doc,confirmed:false};
export function renderCiiMaterialReview(iso){
 if(!iso.doc.cii14SourceReview)return '';
 const s=current(iso),saved=iso.doc.cii14SourceReview.materialReview,r=saved??s.preview?.receipt,q=r?.rows.find(x=>String(x.element)===s.element);
 return `<details class="iso-warn-box" data-cii-material-review ${s.open||s.confirmed||saved||s.error?'open':''}><summary>Review missing native cold material properties (all shards)</summary><p>Exact material IDs; all 23 verified data shards. Native nonzero values including tiny densities are preserved. No code edition, allowable or production solve inferred.</p>
 ${saved?'':`<label><input type="checkbox" data-cii-material-confirm ${s.confirmed?'checked':''} ${iso.editMode?'':'disabled'}> Confirm cold-property evidence only</label><button type="button" class="iso-mini-btn" data-cii-material-preview ${s.confirmed&&iso.editMode&&!s.busy?'':'disabled'}>Preview missing material properties</button>`}
 ${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
 ${r?`<div data-cii-material-receipt><p>${r.totals.elements} original elements · ${r.totals.proposed} proposed missing fields · ${r.totals.preserved} preserved explicit fields · ${r.totals.tiny} tiny explicit fields · ${r.totals.unresolved} unresolved fields · ${r.totals.codeMismatch} native code mismatches.</p>
 <label>Reviewed element <select data-cii-material-element><option value="">Select original element</option>${r.rows.map(x=>`<option value="${x.element}" ${String(x.element)===s.element?'selected':''}>E${x.element} · material #${x.materialId} · ${esc(x.codeDisposition)}</option>`).join('')}</select></label>
 ${q?`<p>Native code ${esc(q.nativeCode??'not declared')}</p>${Object.entries(q.properties).map(([k,v])=>`<p>${esc(k)}: ${esc(v.value??'HOLD')} · ${esc(v.basis)} · ${esc(v.candidates.join(' / '))}</p>`).join('')}<p>${esc(q.records.map(x=>x.code+'/#'+x.ordinal+' '+x.name).join(' · '))}</p>`:''}
 ${saved?'<p>Saved review evidence. Production analysis remains HOLD.</p>':'<button type="button" class="iso-apply-btn" data-cii-material-apply>Accept material evidence</button><button type="button" class="iso-mini-btn" data-cii-material-cancel>Cancel</button>'}</div>`:''}</details>`;
}
export function bindCiiMaterialReview(root,state,commit,rerender){
 const panel=root.querySelector('[data-cii-material-review]');if(!panel)return;const s=current(state.iso3d);state.iso3d.ciiMaterialPreview=s;panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiMaterialPreview===s;
 const bind=(key,handler)=>{const el=panel.querySelector('[data-cii-material-'+key+']');if(el)el.onclick=handler;return el;};
 const confirm=panel.querySelector('[data-cii-material-confirm]');if(confirm)confirm.onchange=e=>{s.confirmed=e.target.checked;s.preview=null;rerender();};
 bind('preview',async()=>{if(!state.iso3d.editMode||!s.confirmed)return;s.busy=true;const p=await previewCii14MaterialReview(s.doc,s.confirmed,loadVerifiedCiiMaterialPack);if(!live())return;s.busy=false;s.preview=p.ok?p:null;s.error=p.ok?null:p.reason;rerender();});
 const sel=panel.querySelector('[data-cii-material-element]');if(sel)sel.onchange=e=>{s.element=e.target.value;rerender();};
 bind('apply',()=>{if(!live()||!state.iso3d.editMode)return;const d=applyCii14MaterialReview(s.doc,s.preview);if(d)commit(d,'Reviewed native cold material evidence');});
 bind('cancel',()=>{s.preview=null;s.error=null;rerender();});
}
