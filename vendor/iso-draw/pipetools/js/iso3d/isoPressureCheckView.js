import { describeIsoPressureInputs } from '../../../src/iso3d/isoPressureInputLabels.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function pressurePillHtml(pd) {
  if (!pd) return '';
  if (pd.coverage?.applicable > 1) {
    const { passed, failed, unassessed, applicable } = pd.coverage;
    const cls = failed ? 'is-err' : unassessed ? 'is-miss' : 'is-ok';
    const issues = pd.members.filter(member => member.status !== 'PASSED');
    return `<details class="iso-warns-details" data-iso-wall-coverage>
      <summary class="iso-req-pill ${cls}">Wall check · ${passed}/${applicable} passed · ${failed} failed · ${unassessed} unassessed</summary>
      ${issues.length?`<ul>${issues.map(m=>`<li><button type="button" class="iso-mini-btn" data-iso-fix="process" data-iso-fix-seg="${esc(m.segmentId)}">${esc(m.segmentId)}</button>
        ${esc(m.missing?.length?describeIsoPressureInputs(m.missing):m.warnings?.join(' ')||m.status)}</li>`).join('')}</ul>`:''}</details>`;
  }
  const segTag = pd.segmentId ? ` (${esc(pd.segmentId)})` : '';
  if (pd.missing?.length) {
    return `<div class="iso-warn-box">Wall check${segTag} needs ${esc(describeIsoPressureInputs(pd.missing))}.
      <button type="button" class="iso-mini-btn" data-iso-fix="process" data-iso-fix-seg="${esc(pd.segmentId)}">Open pressure design inputs</button></div>`;
  }
  const cls = pd.status === 'FAILED' ? 'is-err' : pd.status === 'PASSED' ? 'is-ok' : 'is-miss';
  const reqTxt = pd.requiredNominalMm != null ? `Req ${pd.requiredNominalMm.toFixed(2)} mm` : '—';
  const utilTxt = pd.utilization != null ? ` (${(pd.utilization * 100).toFixed(1)}%)` : '';
  return `<span class="iso-req-pill ${cls}">Wall check${segTag} · ${pd.status==='PARTIAL' ? 'Incomplete basis' : esc(pd.status ?? 'DONE')} · ${reqTxt}${utilTxt}</span>`;
}

export function modalCheckHtml(result) {
  const check = result.modalCheck;
  if (!check) return '';
  const status = check.status === 'PARTIAL' ? 'Partial basis' : check.status?.toLowerCase().replaceAll('_',' ') ?? '';
  const modes = result.modalFrequenciesHz?.slice(0, 5).map(f => f.toFixed(2)).join(', ');
  const basis = check.basis?.includes('FROZEN_CONTACT') ? 'frozen contact' : '';
  const label = [modes ? `Modes (Hz): ${modes}` : 'Modal check', check.operatingBasis, basis, status].filter(Boolean);
  const cls = check.status === 'CALCULATED' ? 'is-ok' : 'is-miss';
  return `<span class="iso-req-pill ${cls}" title="${esc(check.warnings.join(' '))}">${esc(label.join(' · '))}</span>`;
}
