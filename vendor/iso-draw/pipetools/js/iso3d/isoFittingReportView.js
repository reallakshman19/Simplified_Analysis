import { projectIsoFittingFactorReport } from '../../../src/iso3d/isoFittingFactorReport.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';

const number=value=>Number.isFinite(value)?String(Number(value.toPrecision(6))):'—';
const cell=value=>`<td${Number.isFinite(value)?` title="${esc(value)}"`:''}>${number(value)}</td>`;
const noFactors='No fitting factors were recorded for this state.';

function factorBasis(row) {
  const text=[row.source];
  if(row.pressureCorrection==='YES') text.push(`Pressure correction applied${row.pressureMPa===null?'':` at ${number(row.pressureMPa)} MPa`}`);
  if(row.pressureCorrection==='NO') text.push('Pressure correction off');
  if(Number.isFinite(row.eiIn)) text.push(`Supplied in-plane EI ${number(row.eiIn)} N·mm²`);
  if(Number.isFinite(row.eiOut)) text.push(`Supplied out-of-plane EI ${number(row.eiOut)} N·mm²`);
  if(row.memberIds?.length>1) text.push(`${row.memberIds.length} solved members`);
  text.push(...(row.warnings??[]));
  return `<strong>${esc(row.basis)}</strong>${text.filter(Boolean).length?`<small>${esc(text.filter(Boolean).join(' · '))}</small>`:''}`;
}

function elbowFlexibilityGuidance(sections, canOpenElbowSettings) {
  const rows=sections.flatMap(section=>section.rows);
  const nominal=[...new Set(rows.filter(row=>row.nominalElbowFlexibility).map(row=>row.pieceId))];
  const unset=[...new Set(rows.filter(row=>row.needsPressureChoice).map(row=>row.pieceId))];
  if (!nominal.length && !unset.length) return '';
  return `<section class="iso-warn-box iso-factor-guidance" aria-label="Elbow flexibility guidance">
    <strong>${nominal.length?'Why elbow k = 1':'Elbow pressure correction is unset'}</strong>
    ${nominal.length?`<p>${esc(nominal.join(', '))} used nominal section stiffness in this solve. See Basis for each elbow’s reason.</p>`:''}
    ${unset.length?`<p>B31J pressure correction was unset for ${esc(unset.join(', '))}.</p>
      <p>In <strong>Check</strong>, open <strong>Contact settings</strong> (<strong>Elbow settings</strong> in GC3D) and find <strong>Default elbow pressure correction</strong>.
      Choose <strong>Yes</strong> to use case pressure and elastic modulus, or <strong>No</strong> to calculate without the correction.
      Select <strong>Apply solver settings</strong>, then <strong>Solve Isolated</strong>.</p>
      ${canOpenElbowSettings?'<button type="button" class="iso-mini-btn" data-iso-report-elbow-settings>Open elbow settings</button>':''}`:''}
  </section>`;
}

function fittingTable(rows) {
  if (!rows.length) return '';
  return `<div class="iso-factor-table" tabindex="0" aria-label="Scroll member factors">
    <table><caption>Member stiffness and bending recovery</caption><thead><tr>
      <th scope="col">Piece</th><th scope="col">SIF <span>in-plane</span></th><th scope="col">SIF <span>out-of-plane</span></th>
      <th scope="col">k <span>in-plane</span></th><th scope="col">k <span>out-of-plane</span></th><th scope="col">Basis</th>
    </tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(row.pieceId)}<small>${esc(row.type)}</small>${row.sourceId?`<details class="iso-factor-source-id"><summary>Source ID</summary><small>${esc(row.sourceId)}</small></details>`:''}</th>
      ${cell(row.sifIn)}${cell(row.sifOut)}${cell(row.kIn)}${cell(row.kOut)}<td>${factorBasis(row)}</td></tr>`).join('')}</tbody></table>
  </div>`;
}

function indexTable(rows) {
  if (!rows.length) return '';
  return `<div class="iso-factor-table" tabindex="0" aria-label="Scroll local stress indices">
    <table><caption>Local and assessment stress indices</caption><thead><tr>
      <th scope="col">Piece / location</th><th scope="col">Axial</th><th scope="col">In-plane</th>
      <th scope="col">Out-of-plane</th><th scope="col">Torsion</th><th scope="col">Basis</th>
    </tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(row.pieceId)}<small>${esc(row.location??row.type)}</small></th>
      ${cell(row.axial)}${cell(row.inPlane)}${cell(row.outOfPlane)}${cell(row.torsion)}<td>${factorBasis(row)}</td></tr>`).join('')}</tbody></table>
  </div>`;
}

export function isoFittingReportHtml(report, canOpenElbowSettings = false) {
  if(report.message) return `<p role="status">${esc(report.message)}</p>`;
  const basis=[report.solverId,report.inputFingerprint&&`Inputs ${report.inputFingerprint}`].filter(Boolean).join(' · ');
  return `<p class="muted" data-iso-fitting-report-basis>${esc(basis)}</p>${report.note?`<p>${esc(report.note)}</p>`:''}
    ${elbowFlexibilityGuidance(report.sections, canOpenElbowSettings)}
    ${report.sections.map(section=>`<section>${section.id?`<h3>${esc(section.id)}</h3>`:''}
      ${fittingTable(section.rows)}${indexTable(section.indices)}${!section.rows.length && !section.indices.length && !section.notes.length?`<p>${noFactors}</p>`:''}
      ${section.notes.length?`<ul>${section.notes.map(note=>`<li>${esc(note)}</li>`).join('')}</ul>`:''}</section>`).join('')}`;
}

export function bindIsoFittingReport(host,getJob,openElbowSettings) {
  for(const button of host.querySelectorAll('[data-iso-fitting-report]')) button.addEventListener('click',()=>{
    const job=getJob();
    const cases=Object.values(job?.cases??{});
    const activeCase=job?.result?.caseId;
    const dialog=document.createElement('dialog');
    dialog.className='iso-factor-report';
    dialog.setAttribute('aria-labelledby','iso-factor-report-title');
    dialog.innerHTML=`<header><h2 id="iso-factor-report-title">SIF and flexibility factors</h2>
      <form method="dialog"><button type="submit" class="iso-mini-btn" autofocus>Close</button></form></header>
      ${cases.length>1 && job?.status==='DONE'?`<label>Result case <select data-iso-fitting-report-case>
        ${cases.map(result=>`<option value="${esc(result.caseId)}"${result.caseId===activeCase?' selected':''}>${esc(result.caseId+(result.ok?'':' · Unavailable'))}</option>`).join('')}
      </select></label>`:''}
      <div class="iso-factor-report-body" data-iso-fitting-report-body></div>`;
    const selector=dialog.querySelector('[data-iso-fitting-report-case]');
    const body=dialog.querySelector('[data-iso-fitting-report-body]');
    let showSettings=false;
    const show=()=>{
      const report=projectIsoFittingFactorReport(getJob(),selector?.value??activeCase);
      body.innerHTML=isoFittingReportHtml(report, Boolean(openElbowSettings));
      body.scrollTop=0;
      body.querySelector('[data-iso-report-elbow-settings]')?.addEventListener('click',()=>{
        showSettings=true;
        dialog.close();
      });
    };
    selector?.addEventListener('change',show);
    dialog.addEventListener('close',()=>{
      dialog.remove();
      if(showSettings) openElbowSettings();
      else if(button.isConnected)button.focus({preventScroll:true});
    },{once:true});
    show();
    const themedHost=host.closest('[data-theme]');
    (themedHost && themedHost!==document.documentElement ? themedHost : document.body).append(dialog);
    dialog.showModal();
  });
}
