import { createCameraBasis, projectIsoPoint } from '../../../src/iso3d/isoCamera.js';
import { activeIsoReview, isoReviewDefaults, isoReviewFormValues, isoReviewView,
  ISO_REVIEW_TOOLS, verifyIsoReviewValues } from './isoReviewModel.js';
import { runIsoReviewChecks } from './isoReviewChecks.js';
import { isoReviewElbowPlot, isoReviewFields, isoReviewTables } from './isoReviewViews.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';
import { downloadText } from './isoSolverPanel.js';

function coverage(label,scope) {
  if (!scope) return '';
  const {checked,total,uncovered,insulationAssumed}=scope;
  return `<details data-iso-review-coverage><summary>${label} · ${checked}/${total} pieces covered</summary>
    ${uncovered.length?`<ul>${uncovered.map(x=>`<li>${esc(x.id+' · '+x.reason)}</li>`).join('')}</ul>`:''}
    ${insulationAssumed.length?`<p>Insulation unspecified on ${insulationAssumed.length} pieces. Screened with bare pipe OD.</p>`:''}</details>`;
}

function physicalFeedback(view) {
  if (!view.applied) return '';
  const {check}=view;
  if (check?.status==='RUNNING') return '<p role="status" data-iso-review-physical="running">Checking 3D clearance…</p>';
  if (check?.status==='ERROR') return '<p role="alert" data-iso-review-physical="error">'+esc(check.error)+'</p>';
  if (!check?.report) return '<p data-iso-review-physical="stale">3D check awaiting current inputs.</p>';
  const {report}=check, caseLabel=report.caseId?report.caseId+' at 1×':'as-drawn only';
  const range=view.range?' A displacement range has two endpoint states. Choose an endpoint case for deformed clearance.':'';
  return `<p data-iso-review-physical="done" data-iso-review-run="${check.run}"><strong>3D envelope screening</strong> · ${esc(caseLabel)} ·
    ${report.rows.length} findings. Circular envelopes approximate the occupied geometry.
    Coverage incomplete for steel and support hardware.${range}</p>`;
}

export function renderIsoReviewPanel(iso) {
  const module=activeIsoReview(iso), table=isoReviewTables[module], view=isoReviewView(iso,module);
  const draft=iso.review?.drafts?.[module]??isoReviewDefaults(iso,module);
  const focus=iso.review?.focus?.module===module?iso.review.focus.id:null;
  const selected=view.rows.find(row=>row.id===focus);
  const feedback=iso.review?.error;
  const legend=module==='gaps' && view.counts ? `<div class="iso-review-legend" role="group" aria-label="Filter supports by clearance">
    ${[['','All'],...Object.entries(view.counts).map(([key,count])=>[key,key+' · '+count])].map(([key,label])=>
      `<button type="button" class="iso-mini-btn" data-iso-review-gap-filter="${esc(key)}" aria-pressed="${draft.gapFilter===key}">${esc(label)}</button>`).join('')}</div>`: '';
  const head = `<div class="iso-review-tabs" role="group" aria-label="Results modules">
      ${Object.entries(ISO_REVIEW_TOOLS).map(([key,label])=>`<button type="button" class="iso-mini-btn"
        data-iso-review-module="${key}" aria-pressed="${module===key}">${label}</button>`).join('')}</div>`;
  const count = view.rows.length+' '+(module==='gaps'?'faces':module==='clashes'?'findings':'matches')
    +(view.missing?' · '+view.missing+' unavailable':'')+(view.basis?' · '+view.basis:'');
  const content = view.rows.length ? `<div class="iso-review-table-wrap" tabindex="0" aria-label="${ISO_REVIEW_TOOLS[module]} table">
    <table><thead><tr>${table.columns.map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead>
    <tbody>${view.rows.map(row=>{
      const [id,...cells]=table.cells(row);
      return `<tr><th scope="row"><button type="button" class="iso-mini-btn" data-iso-review-focus="${esc(row.id)}"
        aria-pressed="${focus===row.id}">${esc(id)}</button></th>${cells.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>` : '';
  return `<section class="iso-review-panel" data-iso-review-panel="${module}"><div class="iso-drawer-head">
    <strong>Results</strong><button type="button" class="iso-mini-btn" data-iso-close-drawer aria-label="Close results">✕</button></div>
    ${head}<form class="iso-review-form" data-iso-review-form>
      ${isoReviewFields(module,draft,iso)}
      <div class="iso-review-actions"><button class="iso-apply-btn" data-iso-review-apply>Apply</button>
        <button type="button" class="iso-mini-btn" data-iso-review-csv ${view.rows.length?'':'disabled'}>CSV</button></div>
    </form>${feedback?`<p role="alert">${esc(feedback)}</p>`:''}${legend}
    <p data-iso-review-count>${!view.applied?'Apply to show results.':view.unavailable
      ? esc(view.reason??'No current solved data for this case. Run Check and select an available case.') : esc(count)}</p>
    <p data-iso-review-layout></p>${physicalFeedback(view)}
    ${module==='clashes' ? coverage('As drawn',view.check?.report?.drawn)+coverage('Deformed case',view.check?.report?.deformed) : ''}
    ${content}${module==='elbows'?isoReviewElbowPlot(selected??view.rows[0]):''}</section>`;
}

function syncFocus(host,selector,dataset,value) {
  Array.from(host.querySelectorAll(selector)).find(el=>el.dataset[dataset]===value)?.focus({preventScroll:true});
}

export function bindIsoReviewPanel(host,state,rerender,canvas) {
  const panel=host.querySelector('[data-iso-review-panel]');
  if (!panel) return;
  const iso=state.iso3d, module=activeIsoReview(iso);
  const review=iso.review??={ active:module,drafts:{},applied:{},checks:{} };
  const form=panel.querySelector('[data-iso-review-form]');
  const remember=()=>review.drafts[module]=isoReviewFormValues(form,module,state.iso3d);
  const apply=()=>{
    try {
      review.applied[module]=verifyIsoReviewValues(review.drafts[module],module);
      review.error=null;
      runIsoReviewChecks(state,module,rerender);
    } catch(error) { review.error=error.message; }
    rerender();
  };
  form.oninput=remember;
  form.onsubmit=event=>{ event.preventDefault();remember();apply();host.querySelector('[data-iso-review-apply]')?.focus({preventScroll:true}); };
  for (const button of panel.querySelectorAll('[data-iso-review-module]')) button.onclick=()=>{
    remember();
    review.active=button.dataset.isoReviewModule;
    review.error=null;
    rerender();
    syncFocus(host,'[data-iso-review-module]','isoReviewModule',review.active);
  };
  for (const button of panel.querySelectorAll('[data-iso-review-gap-filter]')) button.onclick=()=>{
    const key=button.dataset.isoReviewGapFilter;
    remember().gapFilter=key;
    apply();
    syncFocus(host,'[data-iso-review-gap-filter]','isoReviewGapFilter',key);
  };
  for (const button of panel.querySelectorAll('[data-iso-review-focus]')) button.onclick=()=>{
    const row=isoReviewView(state.iso3d,module).rows.find(r=>r.id===button.dataset.isoReviewFocus);
    if (!row) return;
    const live=state.iso3d, projection=canvas._isoProj;
    const screen=projection?.reviewPoints?.get(row.id) ?? projection?.nodeProj.get(row.nodeId??row.id);
    const view=projection?.view, cam=live.camera;
    const p=screen??(view && projectIsoPoint(row.point,{...cam,basis:createCameraBasis(cam)},view));
    if (p && view) live.camera={...cam,panX:(cam.panX??0)+view.width/2-p.x,panY:(cam.panY??0)+view.height/2-p.y};
    review.focus={module,id:row.id};
    rerender();
    syncFocus(host,'[data-iso-review-focus]','isoReviewFocus',row.id);
  };
  panel.querySelector('[data-iso-review-csv]').onclick=()=>{
    const current=isoReviewView(state.iso3d,module), table=isoReviewTables[module];
    if (!current.rows.length) return;
    const cell=value=>{
      const text=String(value??'');
      return '"'+(/^[=+@-]/.test(text.trimStart())&&!Number.isFinite(Number(text))?"'":'')+text.replaceAll('"','""')+'"';
    };
    const fingerprint=state.iso3d.job?.status==='DONE'?state.iso3d.job?.identity?.inputFingerprint:null;
    const csv=[['Analysis','Case','Case basis','Input fingerprint',...table.columns],
      ...current.rows.map(row=>[ISO_REVIEW_TOOLS[module],current.applied.caseId,current.basis,fingerprint,...table.cells(row)])]
      .map(row=>row.map(cell).join(',')).join('\r\n');
    downloadText('iso-'+module+'.csv',csv,'text/csv;charset=utf-8');
  };
}
