import { renderConvergence } from './isoConvergenceView.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';
import { needsIsoElbowPressureChoice } from '../../../src/iso3d/isoFrameSettings.js';

const precision = (v,digits=4) => Number.isFinite(v) ? Number(v.toPrecision(digits)) : '—';
const modeLabels = {OPEN:'open',STICK:'sticking',SLIP:'sliding',NORMAL:'bearing without friction'};
const lawLabels = {NONE:'Friction off',IDEAL_COULOMB:'Ideal Coulomb',ELASTIC_COULOMB:'Finite-stiffness Coulomb'};
const value = (v,unit='') => v == null ? 'Unset'
  : typeof v === 'object' ? [v.negative,v.positive].map(n=>value(n,unit)).join(' / ')
  : typeof v === 'number' ? `${precision(v)}${unit?' '+unit:''}` : v;
const fields = {frictionCoefficient:'μ',bearingGapMm:'Bearing gap',guideClearanceMm:'Guide gaps',stopClearanceMm:'Line stop gaps',restClearanceMm:'Vertical gaps'};

function describeCase(row) {
  const initial = row.parent ? `From ${row.parent}` : 'Initial reference';
  const sequence = {
    SUSTAINED_RAMP:'SUS loads applied in adaptive increments',
    HEAT_FROM_PREVIOUS_STEP:'Weight and pressure established before operating temperature',
    COOL_FROM_PREVIOUS_STEP:'Cooling or reversing thermal strain from the preceding accepted state',
    SUSTAINED_WEIGHT_AND_PRESSURE_TOGETHER:'SUS seats under weight and pressure together',
    INDEPENDENT_CASE:'Solves independently at the case loads',
    BLOCKED_HISTORY:'Operating state unavailable along the requested load path',
  }[row.loadSequence];
  return [initial,sequence,`Slip reference ${{
    NONE:'off',PREVIOUS_ACCEPTED_STEP:'previous accepted displacement or plastic reference',
    INITIAL_CONTACT_REFERENCE:'initial contact reference',
  }[row.slipReference]}`].join(' · ');
}

export function renderIsoContactAnalysis(job) {
  const analysis = job.raw?.contactAnalysis;
  if (!analysis?.cases) return '';
  const { result } = job;
  const current = analysis.cases[result.caseId ?? 'STATIC'];
  if (!current) return '';
  const target = current.to ?? result.caseId;
  const path = analysis.paths.find(p=>p.to===target) ?? analysis.paths.find(p=>p.from===target||p.stages.some(s=>s.id===target));
  const modeCounts = Object.entries(current.states??{}).map(([mode,n])=>`${n} ${modeLabels[mode]??mode}`).join(' · ');
  const status = current.converged === true ? 'Contact converged' : current.converged === false ? 'Contact failed to converge' : '';
  const sources = analysis.sourceMappingChanges;
  return `<div data-iso-contact-analysis>
    ${status?`<p><strong>${status}</strong>${current.iterations==null?'':` · ${current.iterations} iterations`}${modeCounts?` · ${esc(modeCounts)}`:''}</p>`:''}
    ${current.laws?`<details class="iso-warns-details"><summary>Friction basis · ${esc(result.caseId??'Static frame')}</summary>
      <p>${esc(describeCase(current))}</p>
      ${path?`<p>${esc(path.stages.map(s=>`${s.id} (${s.friction?'friction on':'friction off'})`).join(' → '))}</p>`:''}
      ${path?.attempts?.some(a=>!a.converged)?`<p>Adaptive load trials: ${path.attempts.length}. Failed trials: ${path.attempts.filter(a=>!a.converged).length}.</p>`:''}
      <p>${precision(current.tolerances.forceN)} N force tolerance · ${precision(current.tolerances.gapMm)} mm gap tolerance · ${current.iterationLimit} iterations per step</p>
      ${current.laws.map(law=>`<p>${esc(lawLabels[law.law])} · ${law.contactIds.length} contacts · μ ${precision(law.frictionCoefficient)}${law.tangentialStiffnessNPerMm==null?'':
        ` · ${precision(law.tangentialStiffnessNPerMm,8)} N/mm (${law.source==='SOLVER_DEFAULT'?'solver default':'support input'})`}</p>`).join('')}
    </details>`:current.from?`<p>Range of ${esc(current.to)} − ${esc(current.from)} · contact is assessed at each endpoint.</p>`:''}
    ${renderConvergence(path)}
    ${sources.length?`<details class="iso-warns-details"><summary>Source restraint changes (${sources.length})</summary><ul>${sources.map(row=>
      `<li>${esc(row.nodeId)} · ${esc(row.sourceSupportId)}${row.changes.map(({field,source,mapped})=>{
        const unit = field.endsWith('Mm') ? 'mm' : '';
        return `<div>${esc(fields[field])} · ${esc(value(source,unit))} → ${esc(value(mapped,unit))}</div>`;
      }).join('')}</li>`).join('')}</ul></details>`:''}
  </div>`;
}

export function renderIsoOperatingScreen(job) {
  const res = job.result;
  if (res.category !== 'OPERATING' || !res.ok) return '';
  const peak = res.elementStresses?.[res.governingSegmentId]?.caseStress;
  if (peak?.stressBasis !== 'REFERENCE_NOMINAL_VM') return '';
  const limit = peak.allowableMPa;
  const note = peak.basis?.provisional ? ' · provisional allowable' : '';
  const ratio = Number.isFinite(peak.ratio) ? ` · ${precision(peak.ratio,3)}×` : '';
  const check = ratio ? (peak.ratio > 1 ? ' · exceeds screen' : ' · within screen') : '';
  const elements = job.raw?.raw?.results?.cases?.[res.caseId]?.frame?.results?.elementResults ?? {};
  const elbows = [...new Set(Object.values(elements).filter(el =>
    needsIsoElbowPressureChoice(el.fittingResolution?.warnings))
    .map(el=>el.sourceMemberId))];
  return `<div data-iso-operating-screen>
    <p><strong>Nominal operating screen</strong> · ${esc(res.governingSegmentId)} · ${precision(peak.stressMPa)} MPa${limit==null?' · allowable unset':` / ${precision(limit)} MPa`}${ratio}${check}${note}</p>
    ${elbows.length?`<div class="iso-warn-box"><p>${esc(elbows.join(', '))} · Nominal elbow flexibility. Select the pressure-correction basis to evaluate fitting factors.</p>
      <button type="button" class="iso-mini-btn" data-iso-review-elbows>Open elbow settings</button></div>`:''}
  </div>`;
}
