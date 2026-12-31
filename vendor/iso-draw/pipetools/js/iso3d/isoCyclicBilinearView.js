import {compileIsoToGeometry} from '../../../src/iso3d/isoSolverReadiness.js';
import {NATIVE_CYCLIC_METHOD} from '../../../src/iso3d/cii14/native-cyclic/nativeCyclicReference.js';
import {CYCLIC_BILINEAR_BASIS} from '../../../src/iso3d/cii14/cyclicBilinearFrame.js';
import {prepareCyclicGravityInput} from '../../../src/iso3d/cii14/cyclicGravityInput.js';
import {isoMaterialSolverConfig} from './isoMaterialLoader.js';
import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';

const physical=iso=>JSON.stringify(isoMaterialSolverConfig(iso));
const current=iso=>iso.cyclicBilinear?.doc===iso.doc&&iso.cyclicBilinear.config===physical(iso)
 ?iso.cyclicBilinear:{doc:iso.doc,config:physical(iso),text:{},laws:[{}],open:false};
const controls=[
 ['factors','Signed gravity factors (comma-separated)','0, 1, 0, -1, 0'],
 ['acceleration','Gravity vector X,Y,Z (mm/s²)','0, 0, -9806.65'],
 ['iterations','Consistent-tangent iteration limit','20'],
];
const numberList=text=>{
 if(!text?.trim()||text.split(',').some(x=>!x.trim()||!Number.isFinite(Number(x))))throw Error('Supply finite comma-separated values.');
 return text.split(',').map(Number);
};
const axisVectors=Object.freeze({X:[1,0,0],Y:[0,1,0],Z:[0,0,1],'-X':[-1,0,0],'-Y':[0,-1,0],'-Z':[0,0,-1]});
const choices=(values,value)=>'<option value="">Choose</option>'+values.map(x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(x)}</option>`).join('');
function authoredLaw(row){
 const value=k=>row[k]?.trim()?Number(row[k]):NaN;
 return {id:row.id??'',nodeId:row.nodeId??'',direction:row.direction??'',sourceCosines:row.axis==='CUSTOM'?numberList(row.cosines):axisVectors[row.axis]??[],
  k1NPerMm:value('k1'),k2NPerMm:value('k2'),fyN:value('fy'),cyclicBasis:CYCLIC_BILINEAR_BASIS};
}
function renderLaw(iso,row,i,busy){
 const text=(key,label,type='text')=>`<label>${label}<input data-iso-cyclic-law-field="${key}" type="${type}" ${type==='number'?'step="any"':''} value="${esc(row[key]??'')}" ${busy?'disabled':''}></label>`;
 const select=(key,label,values)=>`<label>${label}<select data-iso-cyclic-law-field="${key}" ${busy?'disabled':''}>${choices(values,row[key])}</select></label>`;
 return `<fieldset data-iso-cyclic-law-row="${i}"><legend>Authored restraint ${i+1}</legend>
  ${text('id','Law ID')}${select('nodeId','Current node',iso.doc.nodes.map(n=>n.id))}
  ${select('axis','Source direction',[...Object.keys(axisVectors),'CUSTOM'])}
  ${row.axis==='CUSTOM'?text('cosines','Unit vector X,Y,Z'):''}
  ${select('direction','Law direction',['DOUBLE_ACTING','POSITIVE_FREE','NEGATIVE_FREE'])}
  ${text('k1','K1 (N/mm)','number')}${text('k2','K2 (N/mm)','number')}${text('fy','Fy (N)','number')}
  <button type="button" class="iso-mini-btn" data-iso-cyclic-remove-law ${busy?'disabled':''}>Remove law</button>
 </fieldset>`;
}
const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(8)):'—';
function resultView(q){
 if(!q)return '';
 return `<section data-iso-cyclic-result>
 <p role="status"><strong>${esc(q.status)}</strong> · ${q.acceptedSteps}/${q.loadFactors?.length??0} increments accepted</p>
 <p>${esc(q.reason??'Consistent signed law forces, residuals and global equilibrium checked at each accepted increment.')}</p>
 ${q.method?`<p>Method: ${esc(q.method)} ${q.nativeKernelSha256?'· kernel SHA-256: '+esc(q.nativeKernelSha256):''}</p>`:''}
 <p>Result SHA-256: ${esc(q.resultSha256)}</p>
 <div style="overflow:auto"><table><thead><tr><th>Step / factor</th><th>Law</th><th>Branch</th><th>q (mm)</th><th>R (N)</th><th>Plastic q (mm)</th><th>Physical tangent (N/mm)</th><th>Dissipation (N·mm)</th></tr></thead><tbody>
 ${q.history.flatMap(step=>step.lawChecks.map(x=>`<tr><td>${step.step} / ${fmt(step.loadFactor)}</td><td>${esc(x.id)}</td><td>${esc(x.branch)}</td><td>${fmt(x.qMm)}</td><td>${fmt(x.actualReactionN)}</td><td>${fmt(x.plasticDisplacementMm)}</td><td>${fmt(x.activeTangentNPerMm??x.tangentNPerMm)}</td><td>${fmt(x.dissipationNmm)}</td></tr>`)).join('')}
 </tbody></table></div>
 <button type="button" class="iso-mini-btn" data-iso-cyclic-download>Download exact input and history JSON</button></section>`;
}
export function renderIsoCyclicBilinear(iso){
 const s=current(iso);return `<details class="iso-warn-box" data-iso-cyclic-panel ${s.open?'open':''}><summary>Authored cyclic bilinear restraint reference</summary>
 <p>Existing higher-precision JavaScript spatial-frame calculation or an optional separate native condensed Rust calculation. Explicit kinematic hardening with retained state through yielding, unloading and reversal; not the Rust cold solver, an inferred CII law, or a piping code check.</p>
 <p>Current drawing and existing supports remain unchanged. Authored laws add restraints in this diagnostic. The signed path uses gravity only, excluding pressure, wind, thermal action, nodal forces and imposed movements; projections are listed in the receipt.</p>
 <p>Enter force in N and displacement in mm, with K1 ≥ K2 &gt; 0 and Fy &gt; 0.</p>
 <label>Calculation method <select data-iso-cyclic-method ${s.busy?'disabled':''}><option value="EXISTING_PRECISION_FRAME" ${s.method!==NATIVE_CYCLIC_METHOD?'selected':''}>Existing precision frame (default)</option><option value="${NATIVE_CYCLIC_METHOD}" ${s.method===NATIVE_CYCLIC_METHOD?'selected':''}>Rust condensed cyclic equilibrium + frame recovery</option></select></label>
 <p>Both methods integrate reverse yield to zero support force before unilateral opening, then freeze plastic state. The separated physical tangent is zero; exact exports retain each method’s trial stiffness separately.</p>
 ${s.method===NATIVE_CYCLIC_METHOD?'<p>Separate native WASM coupled restraint equilibrium, calibrated and recovered with actual linear frame. Surrounding nonlinear contacts use existing method. Not the full frozen Rust frame kernel.</p>':''}
 ${s.laws.map((row,i)=>renderLaw(iso,row,i,s.busy)).join('')}
 <button type="button" class="iso-mini-btn" data-iso-cyclic-add-law ${s.busy?'disabled':''}>Add restraint law</button>
 ${controls.map(([key,label,example])=>`<label>${label}<input type="text" data-iso-cyclic-${key} placeholder="${esc(example)}" value="${esc(s.text[key]??'')}" ${s.busy?'disabled':''}></label>`).join('')}
 ${s.busy?'<button type="button" class="iso-mini-btn" data-iso-cyclic-cancel>Cancel diagnostic</button><p role="status">Solving accepted history with the actual frame engine…</p>':'<button type="button" class="iso-mini-btn" data-iso-cyclic-run>Run authored cyclic reference</button>'}
 ${s.error?`<p data-iso-cyclic-error role="alert">${esc(s.error)}</p>`:''}
 ${s.receipt?`<p data-iso-cyclic-omitted>${s.input.omittedActions.length} explicit out-of-scope fields projected; exact projected values and signed reactions retained in export.</p>`:''}
 ${resultView(s.receipt)}</details>`;
}
export function bindIsoCyclicBilinear(host,state,rerender,download){
 const panel=host.querySelector('[data-iso-cyclic-panel]');if(!panel)return;
 const old=state.iso3d.cyclicBilinear,s=current(state.iso3d);if(old&&old!==s)old.worker?.terminate();
 state.iso3d.cyclicBilinear=s;
 panel.ontoggle=()=>{if(panel.isConnected)s.open=panel.open;};
 const live=()=>state.iso3d.cyclicBilinear===s&&state.iso3d.doc===s.doc&&physical(state.iso3d)===s.config;
 const stop=()=>{s.worker?.terminate();s.worker=null;s.busy=false;};
 const clear=()=>{stop();s.receipt=null;s.input=null;s.error=null;};
 const invalidate=()=>{
  clear();
  for(const selector of ['[data-iso-cyclic-result]','[data-iso-cyclic-omitted]','[data-iso-cyclic-error]'])panel.querySelector(selector)?.remove();
 };
 for(const [key] of controls){
  const field=panel.querySelector('[data-iso-cyclic-'+key+']');
  field.oninput=()=>{s.text[key]=field.value;invalidate();};
 }
 panel.querySelector('[data-iso-cyclic-method]').onchange=e=>{invalidate();s.method=e.target.value;s.open=true;rerender();};
 panel.querySelectorAll('[data-iso-cyclic-law-row]').forEach(row=>{
  const index=Number(row.dataset.isoCyclicLawRow);
  for(const field of row.querySelectorAll('[data-iso-cyclic-law-field]')){
   const k=field.dataset.isoCyclicLawField;
   field.oninput=()=>{s.laws[index][k]=field.value;invalidate();if(k==='axis'){s.open=true;rerender();}};
  }
  row.querySelector('[data-iso-cyclic-remove-law]').onclick=()=>{invalidate();s.laws.splice(index,1);s.open=true;rerender();};
 });
 panel.querySelector('[data-iso-cyclic-add-law]').onclick=()=>{invalidate();s.laws.push({});s.open=true;rerender();};
 panel.querySelector('[data-iso-cyclic-run]')?.addEventListener('click',()=>{
  if(!live())return;
  clear();s.open=true;
  try{
   const parsed=s.laws.map(authoredLaw),accelerationMmS2=numberList(s.text.acceleration),loadFactors=numberList(s.text.factors);
   const iterationLimit=Number(s.text.iterations),{geometry,baseSettings}=compileIsoToGeometry(s.doc,isoMaterialSolverConfig(state.iso3d));
   s.input=prepareCyclicGravityInput({geometry,settings:baseSettings,laws:parsed,loadFactors,iterationLimit},{accelerationMmS2});
   if(s.method===NATIVE_CYCLIC_METHOD)s.input.method=s.method;
   const w=new Worker(new URL('./isoCyclicBilinearWorker.js',import.meta.url),{type:'module'});s.worker=w;s.busy=true;
   w.onmessage=e=>{if(live()&&s.worker===w){s.receipt=e.data.ok?e.data.receipt:null;s.error=e.data.ok?null:e.data.message;stop();rerender();}else w.terminate();};
   w.onerror=e=>{if(live()&&s.worker===w){s.error=e.message;stop();rerender();}else w.terminate();};
   w.postMessage(s.input);
  }catch(e){stop();s.error=e.message;}
  rerender();
 });
 panel.querySelector('[data-iso-cyclic-cancel]')?.addEventListener('click',()=>{clear();s.error='Authored reference cancelled.';rerender();});
 panel.querySelector('[data-iso-cyclic-download]')?.addEventListener('click',()=>{if(live()&&s.receipt)download('iso-cyclic-bilinear-history.json',JSON.stringify({input:s.input,receipt:s.receipt},null,2),'application/json');});
}
