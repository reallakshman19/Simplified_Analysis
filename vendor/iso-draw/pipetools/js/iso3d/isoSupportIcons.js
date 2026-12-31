import { SUPPORT_PRESET_TYPES } from '../../../src/iso3d/isoProcessAndSupportModel.js';
import { isoVerticalSupport } from '../../../src/iso3d/isoVerticalSupport.js';
import { isoSupportIcon } from './isoSupportMarks.js';
import { drawingAxis } from '../../../src/iso3d/isoDrawingAxes.js';
export { isoSupportIcon } from './isoSupportMarks.js';

export function renderIsoSupportPresets(axis, activeKind, disabled, up = 'Z') {
  const labels = {
    FREE: 'Free', ANCHOR: 'Anchor', GUIDE: 'Guide', STOP: `Line stop ${drawingAxis(axis, up)}`,
    PIN: 'Pin', SPRING: 'Spring', FRICTION_SHOE: 'Friction shoe', GUIDE_STOP:'Guide + Line stop',
  };
  const render = preset => {
    const vertical = isoVerticalSupport(preset), active = activeKind === preset;
    const label = vertical?.label ?? labels[preset];
    const axialConflict = axis === 'Z' && vertical?.liftOff && vertical.stop;
    return `<button type="button" class="iso-preset-btn ${active ? 'is-active' : ''}" data-iso-support-preset="${preset}" aria-label="${label}" title="${axialConflict ? `${label} requires a horizontal line stop` : label}" aria-pressed="${active}" ${disabled || axialConflict ? 'disabled' : ''}>${isoSupportIcon(preset, axis, up)}<span>${label}</span></button>`;
  };
  const group = (label, presets) => `<div class="iso-support-preset-group"><span>${label}</span><div class="iso-preset-grid" role="group" aria-label="${label}">${presets.map(render).join('')}</div></div>`;
  const common = ['FREE','ANCHOR','REST','VERTICAL','GUIDE','STOP'];
  const extra = SUPPORT_PRESET_TYPES.filter(p=>!common.includes(p));
  return group('Support type',common)+`<details ${extra.includes(activeKind)?'open':''}><summary>Combined and specialty supports</summary>
    ${group('Allows lift-off',extra.filter(p=>isoVerticalSupport(p)?.liftOff))}
    ${group(`Vertical restraint (±${up})`,extra.filter(p=>isoVerticalSupport(p)?.liftOff===false))}
    ${group('Other supports',extra.filter(p=>!isoVerticalSupport(p)))}</details>`;
}
