import { UNIT_MM, fromLengthInput, rangeBoundsMm, roundIsoLength, toRangeUnit } from './isoRangeEditHelper.js';
import { isoSavedAttr, markIsoField, paintIsoSavedField } from './isoSavedFields.js';

const presets = [400, 1000, 1500, 2000, 2500, 3000];
const lengthValue = draft => draft.lengthInput ?? (draft.length==='' ? '' : toRangeUnit(Number(draft.length), draft.lengthUnit ?? 'mm'));

export function renderIsoPipeLength(draft, originalMm, escape) {
  const mm = Number(draft.length);
  const bounds = rangeBoundsMm(originalMm, mm);
  return `<label>Length <input type="number" inputmode="decimal" enterkeyhint="done" step="any" data-iso-gesture-field="length" value="${escape(lengthValue(draft))}"${isoSavedAttr(Number.isFinite(originalMm)?toRangeUnit(originalMm,draft.lengthUnit??'mm'):null)}></label>
    <label>Unit<select data-iso-length-unit>${Object.keys(UNIT_MM).map(unit =>
      `<option value="${unit}" ${unit === (draft.lengthUnit ?? 'mm') ? 'selected' : ''}>${unit}</option>`).join('')}</select></label>
    <details class="iso-length-tune" data-iso-hud-extra><summary>Fine tune</summary>
      <div class="iso-slider-row"><input type="range" min="${bounds.min}" max="${bounds.max}" step="any" data-iso-length-slider value="${Number.isFinite(mm) ? mm : bounds.min}" aria-label="Pipe length slider (mm)">
        <button type="button" class="iso-mini-btn" data-iso-length-step="-100">−100 mm</button>
        <button type="button" class="iso-mini-btn" data-iso-length-step="100">+100 mm</button></div>
      <div class="iso-axis-pills" role="group" aria-label="Preset pipe lengths">${presets.map(mm =>
        `<button type="button" class="iso-mini-btn" data-iso-length-preset="${mm}">${mm / 1000} m</button>`).join('')}</div>
    </details>`;
}

export function readIsoLengthDraft(draft, raw) {
  const mm = fromLengthInput(raw, draft.lengthUnit ?? 'mm');
  return { ...draft, lengthInput:raw, length:Number.isFinite(mm) ? String(mm) : '' };
}

export function isoResizeDescription(draft, plan) {
  if (!plan?.ok) return plan?.error ?? 'Select a straight pipe.';
  if (plan.unchanged) return `${roundIsoLength(plan.span.lengthMm)} mm · No changes`;
  const count = plan.movingIds.length;
  return `${roundIsoLength(plan.span.lengthMm)} → ${roundIsoLength(Number(draft.length))} mm · ${count} ${count === 1 ? 'node moves' : 'nodes move'}${plan.movingSupports.length ? ` · Supports move at ${plan.movingSupports.join(', ')}` : ''}`;
}

export function bindIsoLengthInputs(form, getDraft, update, originalMm) {
  const input = form.querySelector('[data-iso-gesture-field="length"]');
  const slider = form.querySelector('[data-iso-length-slider]');
  const unit = form.querySelector('[data-iso-length-unit]');
  const setMm = mm => {
    const draft = { ...getDraft(), length:String(mm), lengthInput:undefined };
    input.value = lengthValue(draft);
    paintIsoSavedField(input);
    update(draft);
  };
  slider.addEventListener('input', () => setMm(slider.valueAsNumber));
  input.addEventListener('input', () => {
    const mm = fromLengthInput(input.value, unit.value);
    if (!Number.isFinite(mm)) return;
    const bounds = rangeBoundsMm(mm, originalMm);
    slider.min = bounds.min; slider.max = bounds.max; slider.value = mm;
  });
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const apply = form.querySelector('[data-iso-gesture-apply]');
    if (!apply.disabled) form.requestSubmit(apply);
  });
  unit.addEventListener('change', () => {
    const draft = { ...getDraft(), lengthUnit:unit.value, lengthInput:undefined };
    input.value = draft.length === '' ? '' : lengthValue(draft);
    markIsoField(input,Number.isFinite(originalMm)?toRangeUnit(originalMm,unit.value):null);
    update(draft);
  });
  form.querySelectorAll('[data-iso-length-preset], [data-iso-length-step]').forEach(button => {
    button.addEventListener('click', () => {
      const mm = button.dataset.isoLengthPreset === undefined
        ? Math.max(2, (Number(getDraft().length) || originalMm) + Number(button.dataset.isoLengthStep))
        : Number(button.dataset.isoLengthPreset);
      setMm(mm);
      const bounds = rangeBoundsMm(mm, originalMm);
      slider.min = bounds.min; slider.max = bounds.max; slider.value = mm;
    });
  });
}
