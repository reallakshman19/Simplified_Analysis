/** User-editable gesture thresholds, persisted with the existing Iso session. */
import { parseTypedXYZ } from '../../../src/iso3d/isoDraftingCoords.js';
import { drawingPointFromModel, modelPointFromDrawing } from '../../../src/iso3d/isoDrawingAxes.js';
import { isoSupportLoadOptions } from './isoSupportLoadView.js';

const schema={
 moveSlopPx:['Drag threshold (CSS px)',2,40,6],
 holdMs:['Hold delay (ms)',150,1500,450],
 doubleTapMs:['Double tap interval (ms)',100,1000,350],
 stepMm:['Drag snap (mm)',1,10000,100],
};
const pipeClasses = ['150', '300', '400', '600', '900', '1500', '2500'];
export function normalizeIsoDefaultPipeClass(value) {
 const rating = String(value ?? '');
 return pipeClasses.includes(rating) ? rating : '';
}

export const defaultIsoGestureSettings=()=>Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v[3]]));
export function normalizeIsoGestureSettings(values={}){
 return Object.fromEntries(Object.entries(schema).map(([k,[,lo,hi,fallback]])=>[k,Number.isFinite(values[k])&&values[k]>=lo&&values[k]<=hi?values[k]:fallback]));
}
export function renderIsoGestureSettings(iso){
 const s=normalizeIsoGestureSettings(iso.gestureSettings);
 const pipeClass = normalizeIsoDefaultPipeClass(iso.defaultPipeClass);
 const loads = isoSupportLoadOptions(iso.overlay);
 return `<div class="iso-sheet"><div class="iso-drawer-head"><strong>Settings</strong><button type="button" class="iso-mini-btn" data-iso-close-drawer aria-label="Close settings">✕</button></div>
  <div class="iso-form-grid"><label>Drawing vertical axis<select data-iso-drawing-up data-iso-saved-value="${iso.drawingUpAxis === 'Y' ? 'Y' : 'Z'}"><option value="Z">Z up</option><option value="Y" ${iso.drawingUpAxis === 'Y' ? 'selected' : ''}>Y up</option></select></label>
  <label>Default pipe rating (Class)<select data-iso-default-pipe-class aria-describedby="iso-pipe-class-help" data-iso-saved-value="${pipeClass}"><option value="">Unspecified</option>${pipeClasses.map(rating => `<option value="${rating}" ${rating === pipeClass ? 'selected' : ''}>Class ${rating}</option>`).join('')}</select></label></div>
  <small id="iso-pipe-class-help" class="iso-muted">Default Class for flange and valve catalogue picks. A declared Class on the part or connected line takes priority.</small>
  <label class="iso-case-check"><input type="checkbox" data-iso-zero-gap-default aria-describedby="iso-zero-gap-help" ${iso.solverConfig?.assumeUndefinedSupportGaps === true ? 'checked' : ''}> Consider undefined gap as 0 mm gap</label>
  <small id="iso-zero-gap-help" class="iso-muted">Use 0 mm in Check for unset sides of mapped supports. Enter a gap or choose Free to set a side explicitly.</small>
  <fieldset><legend>Support result display</legend>
  <label class="iso-case-check"><input type="checkbox" data-iso-support-result="supportLoads" ${loads.supportLoads?'checked':''}> Support loads · Load on support / steel</label>
  <label class="iso-case-check"><input type="checkbox" data-iso-support-result="supportReactions" ${loads.supportReactions?'checked':''}> Support reactions · Load on pipe</label>
  <small class="iso-muted">Equal and opposite signed forces and moments in global axes.</small></fieldset>
  <div class="iso-form-grid">${Object.entries(schema).map(([k,[label,lo,hi]])=>`<label>${label}<input type="number" data-iso-gesture="${k}" min="${lo}" max="${hi}" step="1" value="${s[k]}" data-iso-saved-value="${s[k]}"></label>`).join('')}</div>
  <button type="button" class="iso-apply-btn" data-iso-apply-gestures>Apply settings</button></div>`;
}
export function bindIsoGestureSettings(host,state,rerender){
 for (const field of host.querySelectorAll('[data-iso-support-result]')) field.addEventListener('change',()=>{
  const key=field.dataset.isoSupportResult;
  state.iso3d={...state.iso3d,overlay:{...state.iso3d.overlay,[key]:field.checked}};
  rerender();
  host.querySelector('[data-iso-support-result="'+key+'"]')?.focus({preventScroll:true});
 });
 const gapDefault = '[data-iso-zero-gap-default]';
 host.querySelector(gapDefault)?.addEventListener('change',event=>{
  const solverConfig={...state.iso3d.solverConfig};
  if (event.target.checked) solverConfig.assumeUndefinedSupportGaps=true;
  else delete solverConfig.assumeUndefinedSupportGaps;
  invalidateIsoResults(state);
  state.iso3d={...state.iso3d,solverConfig};
  rerender();
  host.querySelector(gapDefault)?.focus({preventScroll:true});
 });
 const classSelect = '[data-iso-default-pipe-class]';
 host.querySelector(classSelect)?.addEventListener('change', e => {
  const iso=state.iso3d;
  state.iso3d = { ...iso, defaultPipeClass:normalizeIsoDefaultPipeClass(e.target.value),
    ...(iso.placementDraft?.compact ? { placementDraft:null } : {}) };
  rerender();
  host.querySelector(classSelect)?.focus({ preventScroll:true });
 });
 host.querySelector('[data-iso-drawing-up]')?.addEventListener('change', e => {
  const iso = state.iso3d, drawingUpAxis = e.target.value === 'Y' ? 'Y' : 'Z';
  const typed = parseTypedXYZ(iso.xyzInput);
  const xyzInput = typed ? drawingPointFromModel(modelPointFromDrawing(typed, iso.drawingUpAxis), drawingUpAxis).join(', ') : iso.xyzInput;
  state.iso3d = { ...iso, drawingUpAxis, xyzInput, dragPreview:null };
  rerender();
 });
 host.querySelector('[data-iso-apply-gestures]')?.addEventListener('click',()=>{
  const values=Object.fromEntries([...host.querySelectorAll('[data-iso-gesture]')].map(el=>[el.dataset.isoGesture,el.value.trim()?Number(el.value):NaN]));
  const invalid=Object.entries(schema).find(([k,[,lo,hi]])=>!Number.isFinite(values[k])||values[k]<lo||values[k]>hi);
  if(invalid){const [k,[label,lo,hi]]=invalid;state.iso3d={...state.iso3d,errorBanner:`${label}: enter ${lo}–${hi}.`};return rerender();}
  state.iso3d={...state.iso3d,gestureSettings:values,errorBanner:null,infoBanner:'Gesture settings updated.'};rerender();
 });
}
