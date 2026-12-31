import { describeIsoMemberInputs, summarizeIsoInputBasis } from '../../../src/iso3d/isoInputBasis.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const list = inputs => `<ul>${inputs.map(({label,value,unit,source}) =>
  `<li>${esc(label)} · ${value == null || value === '' ? 'Missing' : esc([value,unit,source].filter(Boolean).join(' '))}</li>`).join('')}</ul>`;
const detail = (...items) => esc(items.filter(Boolean).join(' · '));

export function renderIsoMemberInputBasis(segment) {
  const m = segment.meta ?? {};
  return `<details class="iso-warns-details"><summary>Member input sources</summary>
    <div>${detail(m.sourceRackLineId, m.rackGeometryBasis, m.catalogRowId)}</div>${list(describeIsoMemberInputs(segment))}</details>`;
}

export function renderIsoSolveInputBasis(job) {
  const ready = job.raw?.readiness;
  const groups = summarizeIsoInputBasis(ready?.geometry, ready?.baseSettings);
  if (!groups.length) return '';
  const results=job.raw?.raw?.results;
  const frame=results?.cases?.[job.result?.to??job.result?.caseId]?.frame?.results??results;
  const mass=job.status==='DONE'?frame?.massProperties:null;
  const estimate=mass?.rows?.some(row=>row.assumedDry);
  const massLine=Number.isFinite(mass?.knownMassKg)?`<p>Applied mass · ${esc(mass.knownMassKg.toLocaleString(undefined,{maximumFractionDigits:1}))} kg${estimate?' · includes estimated dry weight':''}</p>`:'';
  return `<details class="iso-warns-details"><summary>Calculation input sources</summary>
    ${massLine}${groups.map(g=>`<div>${detail(g.rackLine, g.rackGeometry, g.sourceRow, g.members.join(', '))}${list(g.inputs)}</div>`).join('')}</details>`;
}
