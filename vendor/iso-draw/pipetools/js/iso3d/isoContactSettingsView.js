import { ISO_CONTACT_BASES, ISO_CONTACT_NUMBERS, isoContactBasis, validateIsoContactControls } from '../../../src/iso3d/isoContactControls.js';
import { ISO_BEND_PRESSURE_CHOICES, ISO_DEFAULT_BEND_PRESSURE_CORRECTION, validateIsoFrameSettings } from '../../../src/iso3d/isoFrameSettings.js';
import { PRESSURE_AXIAL_BASIS_OPTIONS } from '../../../src/iso3d/isoProcessAndSupportModel.js';
import { invalidateIsoResults } from './isoSolveJob.js';
import { isoSupportLinkEsc as esc, renderIsoSupportIssue } from './isoSupportFocus.js';

const CASE_MODES = ['AUTO','ISO_CASES'];
const basisLabel = value => ISO_CONTACT_BASES.find(([key])=>key===value)?.[1] ?? 'Static frame';
const PRESSURE_BASIS_LABELS = {
  MEMBRANE_ONLY: 'Membrane stress only',
  CLOSED_END_EXTENSION: 'Closed-end pressure extension',
  AXIAL_INCLUDED_IN_FRAME: 'Axial force supplied by frame loads',
  OPEN_END: 'Open-end pressure strain',
  UNSPECIFIED: 'Unspecified',
};
const FRAME_CHOICES = [
  { key: 'pressureAxialBasis', label: 'Default pressure axial basis', choices: PRESSURE_AXIAL_BASIS_OPTIONS, labels: PRESSURE_BASIS_LABELS },
  { key: 'bendPressureCorrection', label: 'Default elbow pressure correction', choices: ISO_BEND_PRESSURE_CHOICES, labels: { YES:'Yes', NO:'No' }, defaultValue:ISO_DEFAULT_BEND_PRESSURE_CORRECTION },
  { key: 'structuralWallBasis', label: 'Structural wall basis', choices: ['NOMINAL'], labels: { NOMINAL:'Nominal wall' }, defaultLabel:'Effective wall with allowances' },
];

function frameChoice({key,label,choices,labels,defaultLabel='Use model basis',defaultValue}, config) {
  const selected = config[key] || defaultValue;
  const options = choices.map(value=>`<option value="${value}" ${selected===value?'selected':''}>${labels[value]}</option>`);
  const empty=defaultValue?'':`<option value="">${defaultLabel}</option>`;
  return `<label>${label}<select name="${key}">${empty}${options.join('')}</select></label>`;
}

function numericField({key,label,min,max,placeholder,integer}, config, disabled) {
  return `<label>${esc(label)}<input type="number" name="${key}" value="${esc(config[key])}"
    placeholder="${esc(placeholder)}" ${integer?`min="${min}" max="${max}" step="1"`:'step="any"'} ${disabled?'disabled':''}></label>`;
}

export function renderIsoContactSettings(iso) {
  const config = iso.solverConfig ?? {};
  const screening = iso.solverMode === 'gc3d-cantilever';
  const spatial = iso.solverMode==='spatial-frame-3d';
  const caseMode = CASE_MODES.includes(iso.solverMode) || spatial && config.spatialPath==='REPLAY';
  const historyMode = caseMode || iso.solverMode === 'contact-history' || spatial && config.spatialPath==='CYCLE';
  const independent = !historyMode || (caseMode && isoContactBasis(spatial?'AUTO':iso.solverMode,config)==='INDEPENDENT');
  return `<details class="iso-case-inputs" data-iso-contact-settings ${iso.contactSettingsOpen?'open':''}>
    <summary>${screening?'Elbow settings':`Contact settings · ${config.contactFriction===false?'Without friction':'With friction'}`}</summary>
    <form data-iso-contact-config>
      ${screening?'':`<label class="iso-case-check"><input type="checkbox" name="contactRecovery" ${config.contactRecovery?'checked':''}> Refine adaptive steps and extend coupled line search</label>`}
      ${spatial&&config.spatialPath==='CYCLE'?`<label>Reverse thermal factor<input type="number" step="any" required name="reverseThermalFactor" value="${esc(config.reverseThermalFactor??-0.1)}"></label>`:''}
      ${screening?'':`<label class="iso-case-check"><input type="checkbox" name="contactFriction" ${config.contactFriction!==false?'checked':''}> Include support friction</label>`}
      ${historyMode?'<label class="iso-case-check" data-iso-sustained-friction'+(independent?' hidden':'')+'><input type="checkbox" name="contactSustainedFriction" '+
        (config.contactSustainedFriction!==false?'checked ':'')+(independent||config.contactFriction===false?'disabled':'')+'> Include friction in the initial SUS step</label>':''}
      ${historyMode?`<label class="iso-case-check" ${independent?'hidden':''}><input type="checkbox" name="contactRampSustained" ${config.contactRampSustained!==false?'checked':''} ${independent?'disabled':''}> Ramp initial SUS loads adaptively (changes load history)</label>`:''}
      ${historyMode?`<label class="iso-case-check" ${independent?'hidden':''}><input type="checkbox" name="contactWarmStart" ${config.contactWarmStart!==false?'checked':''} ${independent?'disabled':''}> Warm start from the last converged step</label>`:''}
      <label class="iso-case-check"><input type="checkbox" name="isoMaterialMassScreening" ${config.isoMaterialMassScreening!==false?'checked':''}> Allow eligible family dry-density screening (estimate; not verified weight)</label>
      <small>Blank dry mass stays unknown unless an eligible source or material basis permits screening. Exported IDs alone never permit a density estimate. Geometry UXML uses the current solver settings; save the project JSON to retain these settings.</small>
      <div class="iso-form-grid">
        ${caseMode?`<label>Load-case basis<select name="contactBasis">${ISO_CONTACT_BASES.map(([value,label])=>
          `<option value="${value}" ${(config.contactBasis??'DEFAULT')===value?'selected':''}>${label}</option>`).join('')}</select></label>`:''}
        ${screening?'':ISO_CONTACT_NUMBERS.filter(row=>historyMode||!['contactThermalSteps','contactSubsteps'].includes(row.key)).map(row=>numericField(row,config,independent&&['contactThermalSteps','contactSubsteps'].includes(row.key))).join('')}
        ${FRAME_CHOICES.filter(row=>!screening||row.key==='bendPressureCorrection').map(row=>frameChoice(row,config)).join('')}
      </div>
      ${historyMode?`<small data-iso-contact-increments-note ${independent?'hidden':''}>Blank uses adaptive steps from the last accepted load. A count fixes increments per thermal leg and disables thermal cutbacks.</small>`:''}
      ${screening?'':'<small>A tangential stiffness default applies to one-way friction contacts without an entered stiffness. A blank default uses ideal stick for those contacts.</small>'}
      <small>For supported B31J elbows without a piece-level choice, Yes uses case pressure when available. With pressure unset, Check reports uncorrected factors.</small>
      ${screening?'':'<small>The structural wall is used for frame stress and pressure strain. The code wall check still uses the entered allowances.</small>'}
      <button type="submit" class="iso-mini-btn">Apply solver settings</button>
      <output role="alert"></output>
    </form>
  </details>`;
}

export function focusIsoElbowSettings(host) {
  const settings = host.querySelector('[data-iso-contact-settings]');
  if (!settings) return;
  settings.open = true;
  settings.querySelector('select[name="bendPressureCorrection"]').focus();
}

export function bindIsoContactSettings(host,state,rerender) {
  const details = host.querySelector('[data-iso-contact-settings]');
  if (!details) return;
  details.ontoggle = () => {
    if (details.isConnected) state.iso3d = {...state.iso3d,contactSettingsOpen:details.open};
  };
  const form = details.querySelector('form');
  const basis = form.elements.namedItem('contactBasis');
  const friction = form.elements.namedItem('contactFriction');
  const sustained = form.elements.namedItem('contactSustainedFriction');
  const warm = form.elements.namedItem('contactWarmStart');
  const ramp = form.elements.namedItem('contactRampSustained');
  const refresh = () => {
    const mode=state.iso3d.solverMode;
    const independent = basis ? isoContactBasis(mode==='spatial-frame-3d'?'AUTO':mode,{contactBasis:basis.value})==='INDEPENDENT' : !warm;
    const increments = form.elements.namedItem('contactThermalSteps');
    if (increments) increments.disabled = independent;
    const substeps=form.elements.namedItem('contactSubsteps');
    if(substeps)substeps.disabled=independent;
    const hint = form.querySelector('[data-iso-contact-increments-note]');
    if (hint) hint.hidden = independent;
    if (warm) { warm.disabled = independent; warm.closest('label').hidden = independent; }
    if (ramp) { ramp.disabled = independent; ramp.closest('label').hidden = independent; }
    if (sustained) {
      sustained.closest('label').hidden = independent;
      sustained.disabled = independent || !friction.checked;
    }
  };
  if (basis) basis.onchange = refresh;
  if (friction) friction.onchange = refresh;
  host.querySelector('[data-iso-review-elbows]')?.addEventListener('click',()=>focusIsoElbowSettings(host));
  form.onsubmit = event => {
    event.preventDefault();
    const iso = state.iso3d, before = iso.solverConfig ?? {}, data = new FormData(form);
    const config = {...before};
    config.isoMaterialMassScreening=data.has('isoMaterialMassScreening');
    if (data.has('reverseThermalFactor')) config.reverseThermalFactor=Number(data.get('reverseThermalFactor'));
    if (data.has('contactRecovery')) config.contactRecovery=true;
    else if (friction) delete config.contactRecovery;
    if (friction) {
      if (data.has('contactFriction')) delete config.contactFriction;
      else config.contactFriction = false;
    }
    if (sustained && !sustained.disabled) {
      if (data.has('contactSustainedFriction')) delete config.contactSustainedFriction;
      else config.contactSustainedFriction = false;
    }
    if (warm && !warm.disabled) {
      if (data.has('contactWarmStart')) delete config.contactWarmStart;
      else config.contactWarmStart = false;
    }
    if (ramp && !ramp.disabled) {
      if (!data.has('contactRampSustained')) config.contactRampSustained = false;
      else if (before.contactRampSustained === false) config.contactRampSustained = true;
    }
    if (basis?.value === 'DEFAULT') delete config.contactBasis;
    else if (basis) config.contactBasis = basis.value;
    for (const {key} of ISO_CONTACT_NUMBERS) {
      const value = data.get(key);
      if (value !== null) {
        if (value === '') delete config[key];
        else config[key] = Number(value);
      }
    }
    for (const {key,defaultValue} of FRAME_CHOICES) {
      const value = data.get(key);
      if (value === '' || value === defaultValue && !before[key]) delete config[key];
      else if (value !== null) config[key] = value;
    }
    const message = form.querySelector('output');
    const issues = [...validateIsoContactControls(config), ...validateIsoFrameSettings(config)];
    if (issues.length) { message.textContent = issues.join(' '); return; }
    if (JSON.stringify(config) === JSON.stringify(before)) { message.textContent = 'Settings applied.'; return; }
    invalidateIsoResults(state);
    state.iso3d = {...state.iso3d, solverConfig:config, contactSettingsOpen:true};
    rerender();
    const applied = host.querySelector('[data-iso-contact-config] output');
    if (applied) applied.textContent = 'Settings applied. Run Check.';
  };
}

export function renderIsoContactBasis(job) {
  const solve = job?.raw?.contactSolve;
  return solve ? [basisLabel(solve.basis), solve.friction?'Friction as modelled':'Without friction'].join(' · ') : '';
}

export function renderIsoContactFailure(job,fresh) {
  const result = job?.result?.contactFailure ? job.result
    : Object.values(job?.cases??{}).find(c=>c?.contactFailure);
  if (!result) return '';
  const failure = result.contactFailure;
  const history = job.raw?.raw?.contactHistories?.find(run=>run.to===result.caseId || run.from===result.caseId);
  const attempts = history?.attempts ?? job.raw?.raw?.attempts ?? [];
  const title = [result.caseId,'Contact convergence failed'].filter(Boolean).join(' · ');
  const progress = [
    failure.loadStep ? `Step ${failure.loadStep}` : '',
    failure.iterations==null?'':`${failure.iterations} of ${failure.iterationLimit} iterations`,
    failure.mechanicalFactor<1?`${Number((failure.mechanicalFactor*100).toFixed(4))}% sustained load`:'',
    failure.thermalFactor==null?'':`${Number((failure.thermalFactor*100).toFixed(4))}% operating temperature change`,
    failure.lastConvergedStep?`Last converged step ${failure.lastConvergedStep}`:'',
  ].filter(Boolean).join(' · ');
  const number = value => Number.isFinite(value)?Number(value.toPrecision(4)):'—';
  const vectorNorm = values => Array.isArray(values) ? Math.hypot(...values) : null;
  const items = (failure.nodes ?? []).map(issue=>{
    const trial = issue.trial ?? {};
    const value = issue.value==null?'':`${number(issue.value)} ${issue.unit} (tolerance ${number(issue.tolerance)} ${issue.unit})`;
    const title = [issue.nodeId,issue.message,value].filter(Boolean).join(' · ');
    const detail = issue.trial ? [
      trial.previousAcceptedMode?`Prior step ${trial.previousAcceptedMode}`:'',
      trial.previousMode?`Previous trial ${trial.previousMode}`:'',
      `Trial ${trial.mode}`,
      `Normal ${number(trial.normalReactionN)} N`,
      `Friction ${number(vectorNorm(trial.frictionGlobalN))} N / μN ${number(trial.frictionLimitN)} N`,
      `Slip ${number(vectorNorm(trial.slipGlobalMm))} mm`,
      `Clearance ${number(trial.clearanceMm)} mm`,
    ].filter(Boolean).join(' · ') : '';
    const label = renderIsoSupportIssue(title,fresh ? {nodeId:issue.nodeId} : null);
    return `<li>${label}${detail?`<p>${esc(detail)}</p>`:''}</li>`;
  });
  return `<div class="iso-warn-box" role="status"><strong>${esc(title)}</strong>
    ${progress?`<p>${esc(progress)}</p>`:''}<p>${esc(failure.reason)}</p>
    ${attempts.length>1?`<p>Adaptive load trials: ${attempts.length}. Failed trials: ${attempts.filter(a=>!a.converged).length}.</p>`:''}
    ${items.length?`<details open><summary>Unresolved contact nodes</summary><ul>${items.join('')}</ul></details>`:''}
  </div>`;
}
