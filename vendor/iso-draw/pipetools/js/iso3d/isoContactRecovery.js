import {isoSupportLinkEsc as esc} from './isoSupportFocus.js';
import {invalidateIsoResults,startIsoSolveJob,startIsoSensitivity} from './isoSolveJob.js';

const shown=new WeakSet();
const number=v=>Number.isFinite(v)?Number(v.toPrecision(5)):'—';
const percent=f=>Number.isFinite(f)?number(f*100)+'%':'—';
export function contactFailures(job){
  if(job?.status!=='DONE')return [];
  const rows=[job.raw?.contactFailure,...(job.raw?.contactAnalysis?.paths??[]).map(p=>p.failure),
    ...Object.values(job.cases??{}).map(c=>c.contactFailure)];
  return [...new Set(rows.filter(Boolean))];
}
export function recoverySettings(config,{refine,iterations,substeps}){
  if(!Number.isInteger(iterations)||iterations<1||iterations>1000)throw Error('Use 1 to 1000 iterations.');
  const next={...config,contactMaxIterations:iterations};
  if(substeps!=null){
    if(!Number.isInteger(substeps)||substeps<1||substeps>128)throw Error('Use 1 to 128 thermal substeps.');
    next.contactSubsteps=substeps;
  }
  if(refine){
    next.contactRecovery=true;
    delete next.contactThermalSteps;
  }
  return next;
}
function failureView(failure,contacts,index){
  const groups=new Map();
  for(const issue of failure.nodes??[]){
    const key=issue.contactId;
    if(!groups.has(key))groups.set(key,{...issue,messages:[]});
    groups.get(key).messages.push(issue.message);
  }
  const a=failure.lastAccepted;
  const step=failure.loadStep?.split('@')[0]??'Contact';
  const count=groups.size;
  const iterations=failure.iterations;
  return `<details ${index===0?'open':''}><summary><strong>${esc(step)} · ${number(iterations)} ${iterations===1?'iteration':'iterations'}${count?' · '+count+' affected '+(count===1?'contact':'contacts'):''}</strong></summary>
    <p>${esc(failure.reason)}</p>
    ${failure.thermalFactor!=null?`<p>Failed trial · mechanical ${percent(failure.mechanicalFactor)} · thermal ${percent(failure.thermalFactor)}</p>`:''}
    ${a?`<p>Last accepted · ${esc(failure.lastConvergedStep)} · mechanical ${percent(a.mechanicalFactor)} · thermal ${percent(a.thermalFactor)}</p>`:'<p>No accepted prior step in this solve.</p>'}
    ${groups.size?`<div style="max-height:27vh;overflow:auto"><table><thead><tr><th>Support</th><th>Last trial</th><th>μ</th><th>Normal N</th><th>Friction / limit N</th></tr></thead><tbody>${[...groups.values()].map(r=>{
      const t=r.trial??{},c=contacts.find(q=>q.id===r.contactId);
      return `<tr><td>${esc(r.contactId??r.nodeId)}</td><td>${esc(t.mode)} · ${esc(r.messages.join(', '))}</td><td>${number(c?.frictionCoefficient)}</td><td>${number(t.normalReactionN)}</td><td>${number(t.frictionGlobalN?Math.hypot(...t.frictionGlobalN):null)} / ${number(t.frictionLimitN)}</td></tr>`;
    }).join('')}</tbody></table></div>`:''}</details>`;
}
function comparison(original,msg){
  if(!msg.ok||!msg.out?.ok)return msg.error??msg.out?.warnings?.[0]??'Comparison unavailable';
  const before=original.cases??{STATIC:original.result},after=msg.cases??{STATIC:msg.projected};
  const value=r=>r?.ok?`${r.status} · ${number(r.maxDispMm)} mm · ${number(r.maxStressMPa)} MPa`:'Unavailable';
  return ['Diagnostic only · current → frictionless',...Object.keys(before).map(k=>k+'   '+value(before[k])+' → '+value(after[k]))].join('\n');
}
export function bindContactRecovery(host,state,rerender,openTable){
  const iso=state.iso3d,job=iso.job,failures=contactFailures(job);
  if(job?.status!=='DONE'||!job.raw?.contactAnalysis)return;
  const config=iso.solverConfig??{},history=job.raw.contactSolve?.basis==='HISTORY'||job.raw.contactAnalysis.basis==='CYCLE';
  const thermal=history&&failures.some(f=>f.thermalFactor!=null&&!f.loadStep?.startsWith('SUS'));
  const open=()=>{
    if(state.iso3d.job!==job)return;
    const dlg=document.createElement('dialog');
    const title=failures.length?'Contact convergence failed':'Friction sensitivity';
    dlg.className='iso-contact-recovery';
    dlg.setAttribute('aria-label',title);
    dlg.innerHTML=`<style>
      .iso-contact-recovery{width:min(750px,92vw);max-height:86vh;overflow:auto;padding:22px;color:#163142;background:white;border:0;border-radius:14px;font:14px/1.45 system-ui;box-shadow:0 14px 55px #10263944}
      .iso-contact-recovery::backdrop{background:#10263977}
      .iso-contact-recovery h2{font-size:20px;margin:0 0 12px}
      .iso-contact-recovery details{border-left:4px solid #bb5716;background:#fff5e7;padding:12px;margin:10px 0}
      .iso-contact-recovery summary{cursor:pointer}
      .iso-contact-recovery p{margin:5px 0}
      .iso-contact-recovery input{color-scheme:light}
      .iso-contact-recovery .actions{position:sticky;bottom:-22px;background:white;padding:6px 0 12px}
      .iso-contact-recovery table{font-size:13px;border-collapse:collapse;width:100%}
      .iso-contact-recovery :is(td,th){border-bottom:1px solid #decab7;padding:6px;text-align:left}
      .iso-contact-recovery label,.iso-contact-recovery output{display:block;margin:10px 0;white-space:pre-wrap}
      .iso-contact-recovery button{font:inherit;cursor:pointer;background:#e5eef3;color:#183b52;border:0;border-radius:7px;padding:9px 12px;margin:6px 4px 0 0}
      .iso-contact-recovery button[type=submit]{color:white;background:#086862}
    </style><h2>${title}</h2>
    ${failures.map((f,i)=>failureView(f,job.raw.contactAnalysis.contacts??[],i)).join('')}
    <form>${failures.length?`<b>Suggested retry</b>
      <label>Iterations per increment <input name="limit" type="number" min="1" max="1000" required value="${Math.min(1000,Math.max(300,2*(config.contactMaxIterations??80)))}"> (previously ${number(config.contactMaxIterations??80)})</label>
      ${thermal?`<label>Thermal substeps per increment <input name="substeps" type="number" min="1" max="128" required value="${Math.min(128,Math.max(4,2*(config.contactSubsteps??1)))}"> (previously ${config.contactSubsteps??1})</label>
        <p>Smaller load changes can improve reversal convergence. Each substep updates slip history and increases run time.</p>`:''}
      <label><input name="refine" type="checkbox" ${thermal&&config.contactThermalSteps?'':'checked'}> ${history?(config.contactThermalSteps?'Replace fixed steps with smaller adaptive increments and extend':'Use smaller adaptive increments and extend'):'Extend'} the coupled friction line search</label>
      <p>Retry starts from the original model. Friction, gaps, restraints and tolerances stay unchanged.</p>`:''}
      <output role="status"></output><div class="actions">
      ${failures.length?'<button type="submit">Apply and retry</button><button type="button" data-table>Engineering Table</button><button type="button" data-advanced>Advanced · Spatial</button>':''}
      ${config.contactFriction!==false?'<button type="button" data-compare>Compare without friction</button>':''}
      <button type="button" data-close>Close</button></div></form>`;
    document.body.append(dlg);
    const form=dlg.querySelector('form'),output=form.querySelector('output');
    let cancel;
    dlg.onclose=()=>{cancel?.();dlg.remove();};
    dlg.onkeydown=e=>e.stopPropagation();
    const current=()=>{
      if(state.iso3d.job===job)return true;
      output.textContent='Inputs changed. Close and rerun the check.';
      return false;
    };
    form.querySelector('[data-close]').onclick=()=>dlg.close();
    form.querySelector('[data-table]')?.addEventListener('click',()=>{if(current()){dlg.close();openTable();}});
    form.querySelector('[data-advanced]')?.addEventListener('click',()=>{
      if(!current())return;
      dlg.close();
      if(iso.solverMode==='spatial-frame-3d'){
        state.iso3d={...state.iso3d,contactSettingsOpen:true};
      }else{
        invalidateIsoResults(state);
        state.iso3d={...state.iso3d,solverMode:'spatial-frame-3d',contactSettingsOpen:true,
          solverConfig:{...config,spatialPath:'REPLAY',contactBasis:job.raw.contactSolve.basis}};
      }
      rerender();
    });
    form.onsubmit=e=>{
      e.preventDefault();
      if(!current()||!failures.length)return;
      const next=recoverySettings(config,{iterations:Number(form.elements.limit.value),refine:form.elements.refine.checked,
        substeps:thermal?Number(form.elements.substeps.value):undefined});
      if(!history&&config.contactThermalSteps!=null)next.contactThermalSteps=config.contactThermalSteps;
      if(next.contactMaxIterations===(config.contactMaxIterations??80)&&next.contactRecovery===config.contactRecovery&&
          next.contactThermalSteps===config.contactThermalSteps&&(next.contactSubsteps??1)===(config.contactSubsteps??1)){
        output.textContent='These settings already failed. Change the iteration budget or review the affected contacts in the Engineering Table.';
        return;
      }
      dlg.close();invalidateIsoResults(state);
      state.iso3d={...state.iso3d,solverConfig:next};
      startIsoSolveJob(state,rerender);
    };
    const button=form.querySelector('[data-compare]');
    if(button)button.onclick=()=>{
      if(!current())return;
      button.disabled=true;
      output.textContent='Running a separate frictionless comparison…';
      cancel=startIsoSensitivity(state,msg=>{
        if(current())output.textContent=comparison(job,msg);
        button.disabled=false;
      });
    };
    dlg.showModal();
  };
  host.querySelector('[data-contact-review]')?.addEventListener('click',open);
  if(failures.length&&!shown.has(job.identity??job)){
    shown.add(job.identity??job);open();
  }
}
