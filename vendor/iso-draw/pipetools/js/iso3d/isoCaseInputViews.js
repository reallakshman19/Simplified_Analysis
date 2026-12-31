import { editIsoCaseInputs, ISO_CASE_MODE, ISO_OPERATING_INPUTS } from '../../../src/iso3d/isoCaseInputs.js';
import { isoMaterialSnapshot, isoMaterialLoading } from './isoMaterialLoader.js';
import { mergeIsoMaterialRegistry } from '../../../src/iso3d/isoMaterialLibrary.js';
import { resolveSourceProperty, interpolateSourcePoints, materialSourceRecord } from '../../../src/iso3d/solvers/engine/props/engineeringData.js';
import { resolveIsoScreeningSc, isoCaseAllowables } from '../../../src/iso3d/isoCaseAllowables.js';
import { ISO_PROCESS_DEFAULTS } from '../../../src/iso3d/isoProcessDefaults.js';
import { assertIsoEditMode } from '../../../src/iso3d/isoEditGuard.js';
import { clearIsoCanvasAction } from './isoCanvasGestureActions.js';
import { isoSavedAttr } from './isoSavedFields.js';

const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = value=>Number.isFinite(value)?Number(value.toFixed(3)):'—';
const numberField=(key,label,value,min='',saved=value)=>`<label>${esc(label)}<input type="number" name="${key}" value="${esc(value)}" step="any" ${min!==''?`min="${min}"`:''}${isoSavedAttr(saved)}></label>`;
const axialChoices=['MEMBRANE_ONLY','OPEN_END','CLOSED_END_EXTENSION','AXIAL_INCLUDED_IN_FRAME','UNSPECIFIED'];
export const isoUsesCaseInputs = (mode,config) => mode === ISO_CASE_MODE || mode === 'AUTO' ||
  mode==='spatial-frame-3d' && config?.spatialPath==='REPLAY';

export function renderIsoCaseInputViews(iso) {
  if (!isoUsesCaseInputs(iso.solverMode,iso.solverConfig)) return '';
  const inputs=iso.doc.caseInputs??{}, dis=iso.editMode?'':'disabled';
  const form=(id,fields,description)=>{
    const profile=inputs[id]??{},draft=iso.caseProfileDraft?.values??{};
    return `<details data-iso-case-detail="${id}"><summary>${id} · ${profile.enabled?'Enabled':'Off'}</summary>
      <form data-iso-case-profile="${id}"><fieldset ${dis}>
        <label class="iso-case-check"><input name="enabled" type="checkbox" ${(draft.enabled??profile.enabled)?'checked':''}${isoSavedAttr(profile.enabled)}> Enable ${id}</label>
        <p>${description}</p>
        <div class="iso-form-grid">${fields.map(([key,label,min])=>numberField(key,label,draft[key]??profile[key],min??'',profile[key]??null)).join('')}
          <label>Pressure axial basis<select name="axialBasis"${isoSavedAttr(profile.axialBasis)}><option value="">Inherit piece basis</option>
          ${axialChoices.map(key=>`<option ${(draft.axialBasis??profile.axialBasis)===key?'selected':''}>${key}</option>`).join('')}</select></label></div>
        <details><summary>Piece overrides</summary>
          <label>Piece process overrides (JSON)<textarea name="memberOverrides" rows="3" placeholder='{"S1":{"tOperate":150,"internalMPa":0}}'>${esc(draft.memberOverrides??(Object.keys(profile.memberOverrides??{}).length?JSON.stringify(profile.memberOverrides,null,2):''))}</textarea></label>
          <small>Piece values take precedence over the route. Use °F, MPa, mm and kg/m³.</small></details>
        <details><summary>Node overrides</summary>
          <label>Global DOFs and loads (JSON)
            <textarea name="nodeOverrides" rows="3" placeholder='{"N1":{"restraint":{"z":true},"loads":{"z":-500}}}'>${esc(draft.nodeOverrides??(Object.keys(profile.nodeOverrides??{}).length?JSON.stringify(profile.nodeOverrides,null,2):''))}</textarea>
          </label>
          <small>Use restraint, springs, loads or movement. Axes x/y/z and rx/ry/rz are global. Loads use N and N·mm.</small>
        </details>
        <button type="submit" class="iso-mini-btn">Apply ${id}</button>
      </fieldset><output data-iso-case-feedback role="alert"></output></form>
    </details>`;
  };
  const registry=inputs.registry;
  return `<details class="iso-case-inputs" data-iso-case-detail="case-inputs">
    <summary>Case inputs</summary><p>OPE1 uses Process inputs on each piece. SUS uses the matching mechanical loads.</p>
    ${form('OPE2',ISO_OPERATING_INPUTS,'Blank fields inherit OPE1. Enter a value, including zero, to override the route.')}
    <p><strong>HYD</strong> · SUS with a fixed fluid density of 1,000 kg/m³.</p>
    ${inputs.HYD?'<small>Earlier HYD profile values are retained in this project for reference.</small>':''}
    <label class="iso-case-check"><input type="checkbox" data-iso-operating-range ${inputs.operatingRange?'checked':''} ${dis}> Compare OPE2 − OPE1 (EXP12)</label>
    <details data-iso-case-detail="registry"><summary>Sc material registry · ${registry?.materials?.length??0} records</summary>
      <p>The built-in material library maps declared material numbers/names and source codes automatically. An imported project registry takes precedence for exact identities.</p>
      <label>Material registry JSON <input type="file" accept=".json,application/json" data-iso-case-registry ${dis}></label>
      ${registry?`<button type="button" class="iso-mini-btn" data-iso-clear-registry ${dis}>Clear registry</button>`:''}
      <output data-iso-registry-feedback role="alert"></output>
    </details>
  </details>`;
}

export function renderIsoMemberAllowables(iso,seg,sec,display) {
  if (!isoUsesCaseInputs(iso.solverMode,iso.solverConfig)) return '';
  const data=isoMaterialSnapshot(iso), assignment=data.assignments[seg.id];
  const registry=mergeIsoMaterialRegistry(iso.doc.caseInputs?.registry,data.registry);
  const model=assignment?{...seg,material:assignment,meta:{...seg.meta,originalMaterial:seg.material,bundledMaterialId:assignment}}:
    data.issues[seg.id]?{...seg,meta:{...seg.meta,bundledMaterialUnavailable:true}}:seg;
  const sc=resolveIsoScreeningSc(model,registry,seg.meta?.tInstall ?? iso.solverConfig?.tInstall);
  const sh1=isoCaseAllowables([model],registry,'OPE1')[seg.id].sh;
  const profile=iso.doc.caseInputs?.OPE2;
  const sh2=profile?.enabled?isoCaseAllowables([model],registry,'OPE2',profile)[seg.id].sh:null;
  const mapped=sc.basis==='MAPPED'? `Mapped ${fmt(sc.value)} MPa · ${sc.grade} · ${sc.source.locator}` : sc.warning;
  const sourceProperty=(name,t)=>resolveSourceProperty(registry,model.material,name,t,seg.thickness,{type:seg.type,odMm:seg.diameter});
  const selectedRecord=materialSourceRecord(registry,model.material);
  const properties=(t)=>{
    const sy=sourceProperty('yieldStrength',t),uts=sourceProperty('ultimateStrength',t),e=sourceProperty('elasticModulus',t);
    const alpha=interpolateSourcePoints(selectedRecord?.sourceExpansionCoefficientPerC,t);
    return `E ${fmt(e?.value)} MPa · Sy ${fmt(sy?.value)} MPa · UTS ${fmt(uts?.value)} MPa · α ${Number.isFinite(alpha)?alpha.toExponential(4):'—'} /°C`;
  };
  const op2=profile?.memberOverrides?.[seg.id]?.tOperate??profile?.tOperate??seg.meta?.tOperate;
  const libraryStatus=assignment? `Material match · ${selectedRecord?.grade??model.material} · code ${selectedRecord?.sourcePipingCode} · provisional edition` :
    isoMaterialLoading(iso)?'Material library loading…':data.issues[seg.id]??'No built-in match.';
  const fields=[['coldAllowableMPa','Sc override (MPa)'],['hotAllowableMPa','Sh · OPE1 (MPa)'],['hot2AllowableMPa','Sh · OPE2 (MPa)']];
  const rows=(iso.doc.caseInputs?.registry?.materials??[]).filter(m=>m.properties?.basicAllowable);
  const selected=display('scMaterialId');
  const visible=` data-sec="pt" ${sec!=='pt'?'hidden':''}`;
  return `<p${visible} class="iso-muted" data-iso-material-match>${esc(libraryStatus)}
       ${assignment?`<br>OPE1 · ${esc(properties(seg.meta?.tOperate))}${profile?.enabled?`<br>OPE2 · ${esc(properties(op2))}`:''}`:''}</p>`+
    fields.map(([key,label])=>`<label${visible}>${label}<input type="number" step="any" data-proc="${key}" value="${esc(display(key))}"
    ${key==='coldAllowableMPa'?`placeholder="${sc.basis==='PROJECT_DEFAULT'?ISO_PROCESS_DEFAULTS.coldAllowableMPa:fmt(sc.value)}"`:''}>
    <small>${esc(key==='coldAllowableMPa'?mapped:display(key)?'':(key==='hotAllowableMPa'?sh1:sh2)?.basis==='MAPPED'?`Mapped ${fmt((key==='hotAllowableMPa'?sh1:sh2).value)} MPa · verify edition`:(key==='hotAllowableMPa'?sh1:sh2)?.basis==='SC_FALLBACK'?'Blank Sh assumes Sc (provisional).':'Unavailable / disabled.')}</small></label>`).join('')+
    `<label${visible}>Sc material source<select data-proc="scMaterialId"><option value="">Match exact material ID</option>
    ${rows.map(r=>`<option value="${esc(r.id)}" ${r.id===selected?'selected':''}>${esc([r.specification,r.grade,r.productForm,r.condition].join(' · '))}</option>`).join('')}</select></label>
    <label${visible}>Sc / Sh reference<input value="${esc(display('caseAllowableSource'))}" placeholder="${ISO_PROCESS_DEFAULTS.caseAllowableSource}" data-proc="caseAllowableSource" type="text">${!display('caseAllowableSource')||display('caseAllowableSource')===ISO_PROCESS_DEFAULTS.caseAllowableSource?'<small>Project default</small>':''}</label>`;
}

export function bindIsoCaseControls(host,state,onMutate,rerender) {
  const control=host.querySelector('[data-iso-result-case]');
  if (control) control.onchange = () => {
    const iso=state.iso3d, result=iso.job?.cases?.[control.value];
    if (!result) return;
    state.iso3d={...clearIsoCanvasAction(iso),job:{...iso.job,result}};
    rerender();
    host.querySelector('[data-iso-result-case]')?.focus({preventScroll:true});
  };
  const apply=(id,raw,feedback)=>{
    const iso=state.iso3d, edit=assertIsoEditMode(iso,'change case inputs');
    const result=edit.ok?editIsoCaseInputs(iso.doc,id,raw):edit;
    if (!result.ok) { if(feedback) feedback.textContent=result.error; return; }
    if (id==='OPE2') state.iso3d={...iso,caseProfileDraft:null};
    if (result.doc!==iso.doc) onMutate(result.doc,`Updated ${id==='registry'?'Sc material registry':id} inputs`);
    else if (id==='OPE2') rerender();
  };
  for (const form of host.querySelectorAll('[data-iso-case-profile]')) {
    const remember=()=>{
      const values=Object.fromEntries(new FormData(form));
      values.enabled=values.enabled==='on';
      const iso=state.iso3d;
      state.iso3d={...iso,caseProfileDraft:{values,nodes:iso.doc.nodes,segments:iso.doc.segments}};
    };
    form.oninput=form.onchange=remember;
    form.onsubmit = event => {
      event.preventDefault();
      const data=Object.fromEntries(new FormData(form)), feedback=form.querySelector('output');
      try {
        data.nodeOverrides=data.nodeOverrides.trim()?JSON.parse(data.nodeOverrides):{};
        if (data.memberOverrides!=null) data.memberOverrides=data.memberOverrides.trim()?JSON.parse(data.memberOverrides):{};
        data.enabled=data.enabled==='on';
        apply(form.dataset.isoCaseProfile,data,feedback);
      } catch(error) { feedback.textContent=error.message; }
    };
  }
  const operatingRange=host.querySelector('[data-iso-operating-range]');
  if (operatingRange) operatingRange.onchange=()=>apply('operatingRange',operatingRange.checked);
  const report=host.querySelector('[data-iso-registry-feedback]');
  const file=host.querySelector('[data-iso-case-registry]');
  if (file) file.onchange=async () => {
    const doc=state.iso3d.doc, selected=file.files?.[0];
    if (!selected) return;
    try {
      const registry=JSON.parse(await selected.text());
      if (state.iso3d.doc===doc && file.isConnected) apply('registry',registry,report);
    } catch(error) { if(report?.isConnected) report.textContent=error.message; }
  };
  const clear=host.querySelector('[data-iso-clear-registry]');
  if (clear) clear.onclick=()=>apply('registry',null,report);
}
