import { drawingSide } from '../../../src/iso3d/isoDrawingAxes.js';
import { defaultSupportClearances, supportClearanceLabels, supportSideLabel } from '../../../src/iso3d/isoSupportClearances.js';
import { isoVerticalSupport } from '../../../src/iso3d/isoVerticalSupport.js';
import { isoSupportPresentation } from '../../../src/iso3d/isoSupportPresentation.js';
import { isoSavedAttr, refreshIsoSavedFields } from './isoSavedFields.js';
import { applyIsoUndefinedSupportGapDefault } from '../../../src/iso3d/isoSupportGapDefaults.js';

const roleNames = { guide:'Guide', stop:'Line stop', rest:'Vertical bearing' };
const isGap = v => Number.isFinite(v);
const stateOf = value => value === 'free' ? 'free' : value === null ? 'unset' : 'gap';
const draftKey = (nodeId, kind) => `${nodeId}:${kind}`;

export function renderIsoGapControls(iso, node, support, disabled, { commitButton = true } = {}) {
  if (!support.rows.length) return '';
  const up = iso.drawingUpAxis;
  const draft = iso.supportGapDraft?.key === draftKey(node.id, support.kind) ? iso.supportGapDraft : null;
  const rows = draft?.rows ?? support.rows.map(row => support.unconfirmedGaps.some(g => g.role === row.role) ? { ...row, neg:null, pos:null } : row);
  const committed=isoSupportPresentation(node,up);
  const assumed=iso.solverConfig?.assumeUndefinedSupportGaps === true
    ? applyIsoUndefinedSupportGapDefault(node.id,node.meta ?? {}).assumedZeroSupportGaps ?? [] : [];
  const field = (row, side, value, linked, showStates, imported) => {
    const mode = draft?.modes?.[`${row.role}:${row.axis}:${side}`] ?? stateOf(value);
    const stored=committed.unconfirmedGaps.some(item=>item.role===row.role)?null:
      committed.rows.find(item=>item.role===row.role && item.axis===row.axis)?.[side];
    const axisSide=supportSideLabel(row.axis,side==='neg'?-1:1,up);
    return `<div class="iso-gap-side" data-iso-gap-side="${side}">
      <label>${axisSide} side${showStates ? '' : ' (mm)'}
        <input type="number" inputmode="decimal" min="0" step="any" data-iso-gap-value="${row.axis}-${side}" value="${isGap(value) ? value : ''}" placeholder="mm" ${disabled || mode !== 'gap' || linked ? 'disabled' : ''}${isoSavedAttr(isGap(stored)?stored:null)}>
      </label>
      ${showStates ? `<select aria-label="${axisSide} side clearance state" data-iso-gap-mode ${disabled || linked ? 'disabled' : ''}${isoSavedAttr(stored===undefined||stored===null?null:stateOf(stored))}>${[['gap','Gap (mm)'],['free','Free'],['unset','Unset']].map(([key,name]) => `<option value="${key}" ${key === mode ? 'selected' : ''}>${name}</option>`).join('')}</select>` : ''}
      ${Number.isFinite(imported)?`<button type="button" class="iso-mini-btn" data-iso-use-gap="${imported}" aria-label="Use ${imported} mm on ${axisSide} side" ${disabled||linked?'disabled':''}>Use ${imported} mm</button>`:''}
    </div>`;
  };
  return `<div class="iso-gap-controls" data-iso-gap-controls="${support.kind}" data-iso-gap-count="${rows.length}">
    ${support.unconfirmedGaps.map(g => `<p role="status">Imported ${roleNames[g.role]} gap ${g.mm} mm · side unconfirmed</p>`).join('')}
    ${rows.map(row => {
      const order = drawingSide(row.axis, -1, up) < 0 ? ['neg','pos'] : ['pos','neg'];
      const single = row.role === 'rest' && isoVerticalSupport(support.kind)?.liftOff;
      const imported=support.unconfirmedGaps.find(g=>g.role===row.role)?.mm;
      const focused=iso.gestureSupport?.id===node.id && iso.gestureSupport?.role===row.role;
      const assumedRow=assumed.find(item=>item.role===row.role && item.axis===row.axis);
      const assumedSides=assumedRow && order.filter(side=>side==='neg' ? assumedRow.negative : assumedRow.positive)
        .map(side=>supportSideLabel(row.axis,side==='neg'?-1:1,up)).join(' / ');
      return `<fieldset class="iso-gap-axis" data-iso-gap-axis="${row.axis}" data-iso-gap-role="${row.role}" ${focused?'data-iso-gap-focused':''}>
        <legend>${roleNames[row.role]} clearance</legend>
        ${assumedSides?`<small data-iso-assumed-zero-gap>Check assumes 0 mm on ${assumedSides}.</small>`:
          Number.isFinite(imported)&&!disabled?'<small>Confirm each side, then apply the gaps.</small>':''}
        <div class="iso-gap-sides">${(single ? ['neg'] : order).map((side, i) => field(row, side, row[side], i > 0 && draft?.linked?.includes(row.axis), !single, imported)).join('')}</div>
        ${single ? `<small>${supportSideLabel(row.axis, 1, up)} Free · allows lift-off</small>` : `<label class="iso-gap-link"><input type="checkbox" data-iso-gap-link ${draft?.linked?.includes(row.axis) ? 'checked' : ''} ${disabled}>Link sides</label>`}
        <output data-iso-gap-summary>${supportClearanceLabels(row, up).join(' / ') || 'Both sides free'}</output>
      </fieldset>`;
    }).join('')}
    ${commitButton ? `<button class="iso-mini-btn" type="button" data-iso-apply-gaps ${disabled}>Apply gaps</button>` : ''}
  </div>`;
}

function readSide(field) {
  if (!field) return 'free';
  const mode = field.querySelector('[data-iso-gap-mode]')?.value ?? 'gap';
  const input = field.querySelector('[data-iso-gap-value]');
  if (mode !== 'gap') return mode === 'unset' ? null : 'free';
  return input.validity.badInput ? NaN : input.value === '' ? null : input.valueAsNumber;
}

export function readIsoGapRows(sheet) {
  return [...sheet.querySelectorAll('[data-iso-gap-axis]')].map(group => ({
    axis:group.dataset.isoGapAxis, role:group.dataset.isoGapRole,
    neg:readSide(group.querySelector('[data-iso-gap-side="neg"]')),
    pos:readSide(group.querySelector('[data-iso-gap-side="pos"]')),
  }));
}

export function bindIsoGapControls(sheet, state, apply, onDraft) {
  const controls = sheet.querySelector('[data-iso-gap-controls]');
  if (!controls) return;
  const update = event => {
    const group = event.target.closest('[data-iso-gap-axis]');
    if (!group) return;
    const link = group.querySelector('[data-iso-gap-link]');
    const fields = [...group.querySelectorAll('[data-iso-gap-side]')];
    const mode = field => field.querySelector('[data-iso-gap-mode]');
    const value = field => field.querySelector('[data-iso-gap-value]');
    if (link?.checked) {
      mode(fields[1]).value = mode(fields[0]).value;
      value(fields[1]).value = value(fields[0]).value;
    }
    fields.forEach((f, i) => {
      value(f).disabled = Boolean(mode(f) && mode(f).value !== 'gap' || i && link?.checked);
      if (mode(f)) mode(f).disabled = Boolean(i && link?.checked);
      const shortcut=f.querySelector('[data-iso-use-gap]');
      if (shortcut) shortcut.disabled=Boolean(i && link?.checked);
    });
    refreshIsoSavedFields(controls);
    const rows = readIsoGapRows(controls);
    const row = rows.find(r => r.axis === group.dataset.isoGapAxis);
    group.querySelector('output').textContent = Object.values(row).some(Number.isNaN) ? 'Enter a valid gap'
      : supportClearanceLabels(row, state.iso3d.drawingUpAxis).join(' / ') || 'Both sides free';
    const modes = Object.fromEntries([...controls.querySelectorAll('[data-iso-gap-mode]')].map(select=>{
      const side = select.closest('[data-iso-gap-side]').dataset.isoGapSide;
      const { isoGapRole:role, isoGapAxis:axis } = select.closest('[data-iso-gap-axis]').dataset;
      return [`${role}:${axis}:${side}`,select.value];
    }));
    state.iso3d.supportGapDraft = { key:draftKey(sheet.dataset.isoSupportSheet, controls.dataset.isoGapControls), modes,
      rows, linked:[...controls.querySelectorAll('[data-iso-gap-link]:checked')].map(el => el.closest('fieldset').dataset.isoGapAxis) };
    onDraft?.(rows);
  };
  controls.addEventListener('input', update);
  controls.addEventListener('change', update);
  controls.querySelectorAll('[data-iso-use-gap]').forEach(button=>button.addEventListener('click',()=>{
    const side=button.closest('[data-iso-gap-side]');
    const mode=side.querySelector('[data-iso-gap-mode]'), value=side.querySelector('[data-iso-gap-value]');
    if (mode) mode.value='gap';
    value.value=button.dataset.isoUseGap;
    value.dispatchEvent(new Event('input',{bubbles:true}));
  }));
  controls.querySelector('[data-iso-apply-gaps]')?.addEventListener('click', () => apply(controls.dataset.isoGapControls));
}

export function gapRowsForPreset(sheet, preset, axis) {
  const current = sheet.querySelector('[data-iso-gap-controls]')?.dataset.isoGapControls;
  if (current === preset) return readIsoGapRows(sheet);
  const rows = defaultSupportClearances(preset, axis);
  return rows.length ? rows : undefined;
}
