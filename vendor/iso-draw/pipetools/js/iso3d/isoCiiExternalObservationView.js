import {verifyCii14NativeReview} from '../../../src/iso3d/cii14/cii14NativeReview.js';
import {parseIsoUxmlGraph} from '../../../src/iso3d/isoUxmlCodec.js';
import {listExternalObservationTargets,observationTargetLabel,observationClaimFromForm,createExternalObservation,verifyExternalObservation} from '../../../src/iso3d/cii14/cii14ExternalObservation.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
const kinds={RIGID_VECTOR:'Rigid signed vector',RIGID_LENGTH:'Rigid measured length',ANCHOR_POINT:'Absolute coordinate anchor',NORMAL_LAW:'Reported normal stiffness law'};
const current=iso=>iso.ciiObservation?.doc===iso.doc?iso.ciiObservation:{doc:iso.doc,kind:'',pick:'',fields:{},generation:0};
const choices=s=>(s.targets??[]).filter(t=>t.kind===s.kind);
const option=(value,label,selected)=>`<option value="${esc(value)}" ${String(value)===String(selected)?'selected':''}>${esc(label)}</option>`;
export function renderCiiExternalObservation(iso){
 if(!iso.doc.cii14SourceReview)return '';
 const s=current(iso),f=s.fields,normal=s.kind==='NORMAL_LAW',vector=['RIGID_VECTOR','ANCHOR_POINT'].includes(s.kind);
 const input=(k,label,type='number')=>`<label>${label}<input type="${type}" step="any" value="${esc(f[k]??'')}" data-cii-observation-field="${k}"></label>`;
 const select=(k,label,opts)=>`<label>${label}<select data-cii-observation-field="${k}">${option('','Select',f[k]??'')}${opts.map(([v,l])=>option(v,l,f[k])).join('')}</select></label>`;
 return `<details data-cii-external-observation class="iso-warn-box" ${s.open?'open':''}><summary>Compare an attached original measurement or restraint report</summary>
 <p>Record a transcription against exact original native records. Attached bytes are hashed, not authenticated. Hypothetical comparison only; neither geometry nor stiffness is assigned.</p>
 <button type="button" class="iso-mini-btn" data-cii-observation-verify>Verify current original source</button>
 ${s.targets?`<label>Evidence kind<select data-cii-observation-kind>${option('','Select evidence kind',s.kind)}${Object.entries(kinds).map(([k,v])=>option(k,v,s.kind)).join('')}</select></label>
 <label>Native record<select data-cii-observation-target>${option('','Select exact native record',s.pick)}${choices(s).map((t,i)=>option(i,observationTargetLabel(t),s.pick)).join('')}</select></label>
 <label>Reported document<input type="file" data-cii-observation-document></label>${s.file?`<p>${esc(s.file.name)}</p>`:''}
 ${input('reference','Document page / record reference','text')}
 ${normal?select('mode','Reported law',[['IDEAL_NORMAL','Ideal normal contact'],['FINITE_NORMAL','Finite normal spring']]):''}
 ${s.kind&&(!normal||f.mode==='FINITE_NORMAL')?select('unit','Reported units',(normal?['N/mm','N/cm','N/in']:['mm','in']).map(x=>[x,x]))+input('x',vector?'Signed X, native axes':normal?'Reported stiffness':'Reported length')+(vector?input('y','Signed Y, native axes')+input('z','Signed Z, native axes'):'')+(!normal?input('tolerance','Comparison tolerance in reported units'):''):''}
 <button type="button" class="iso-mini-btn" data-cii-observation-preview>Compare attached evidence</button>
 <label>Reopen comparison receipt (same document required)<input type="file" accept=".json,application/json" data-cii-observation-import></label>`:''}
 ${s.status?`<p role="status" data-cii-observation-status>${esc(s.status)}</p>`:''}
 ${s.receipt?`<section data-cii-observation-result><p>${esc(s.receipt.authority)} · ${esc(s.receipt.document.basis)}</p><p>Original SHA-256 ${esc(s.receipt.sourceSha256)} · document SHA-256 ${esc(s.receipt.document.sha256)}</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:250px;overflow:auto">${esc(JSON.stringify(s.receipt.comparison,null,2))}</pre><button type="button" class="iso-mini-btn" data-cii-observation-export>Export comparison receipt</button></section>`:''}</details>`;
}
export function bindCiiExternalObservation(root,state,rerender){
 const p=root.querySelector('[data-cii-external-observation]');if(!p)return;
 const s=current(state.iso3d);state.iso3d.ciiObservation=s;
 const live=()=>state.iso3d.doc===s.doc&&state.iso3d.ciiObservation===s;
 const q=k=>p.querySelector('[data-cii-observation-'+k+']');
 const on=(k,ev,fn)=>{const e=q(k);if(e)e[ev]=fn;};
 const clear=()=>{s.generation++;s.receipt=null;s.status='';q('result')?.remove();q('status')?.remove();};
 p.ontoggle=()=>{if(p.isConnected)s.open=p.open;};
 on('verify','onclick',async()=>{clear();const g=s.generation,raw=s.doc.cii14SourceReview.rawText;try{
  const n=await verifyCii14NativeReview(raw),graph=parseIsoUxmlGraph(raw);
  if(!live()||g!==s.generation)return;
  if(n.status!=='VERIFIED_ORIGINAL_BYTES')throw Error('Current original source verification was not established.');
  s.targets=listExternalObservationTargets(n,graph);s.status=s.targets.length+' exact native record options.';
 }catch(e){if(live()&&g===s.generation){s.targets=null;s.status=e.message;}}if(live())rerender();});
 on('kind','onchange',e=>{clear();s.kind=e.target.value;s.pick='';s.fields={};rerender();});
 on('target','onchange',e=>{clear();s.pick=e.target.value;rerender();});
 on('document','onchange',e=>{clear();s.file=e.target.files?.[0]??null;rerender();});
 for(const e of p.querySelectorAll('[data-cii-observation-field]')){
  const k=e.dataset.ciiObservationField;
  e[e.tagName==='SELECT'?'onchange':'oninput']=()=>{clear();s.fields[k]=e.value;if(k==='mode')rerender();};
 }
 async function run(imported){
  clear();const g=s.generation;
  try{
   if(!s.file)throw Error('Attach the reported source document.');
   const raw=s.doc.cii14SourceReview.rawText, n=await verifyCii14NativeReview(raw),graph=parseIsoUxmlGraph(raw),bytes=await s.file.arrayBuffer();
   const r=imported?await verifyExternalObservation(JSON.parse(await imported.text()),n,graph,bytes):await createExternalObservation(n,graph,observationClaimFromForm(s.pick===''?null:choices(s)[Number(s.pick)],s.fields),bytes);
   if(!live()||g!==s.generation)return;
   s.receipt=r.ok?r.receipt:null;s.status=r.ok?'Comparison receipt only. Original and working model unchanged.':r.reason;
  }catch(e){if(!live()||g!==s.generation)return;s.status=e.message;}
  rerender();
 }
 on('preview','onclick',()=>run(null));
 on('import','onchange',e=>{if(e.target.files?.[0])run(e.target.files[0]);});
 on('export','onclick',()=>{if(!live()||!s.receipt)return;const url=URL.createObjectURL(new Blob([JSON.stringify(s.receipt,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='cii14-external-observation.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
}
