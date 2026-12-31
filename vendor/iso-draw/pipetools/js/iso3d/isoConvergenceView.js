import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';

const format = x => Number.isFinite(x) ? Number(x.toPrecision(5)) : '—';
const percent = x => Number.isFinite(x) ? Number((100*x).toFixed(4))+'%' : '—';

function supportLine(row) {
  const activity = [row.bearingChanges && row.bearingChanges+' open/close changes',
    row.stickSlipChanges && row.stickSlipChanges+' stick/slip changes',
    row.slipReversals && row.slipReversals+' slip reversals'].filter(Boolean);
  return `<li>${esc(row.nodeId)} · ${esc(row.id)} · ${esc(row.mode)}
    <div>Residuals ${format(row.forceResidualN)} N · ${format(row.gapResidualMm)} mm</div>
    ${activity.length?`<div>${esc(activity.join(' · '))}</div>`:''}
    ${row.issues.map(issue=>`<div>${esc(issue.message)}</div>`).join('')}</li>`;
}

function stepLine(row) {
  const load = row.id.startsWith('SUS') ? percent(row.mechanicalFactor)+' SUS' : row.id.split('@')[0]+' · '+percent(row.thermalFactor)+' thermal';
  const state = row.accepted ? 'Accepted' : 'Rejected';
  const label = `${load} · ${state} · ${row.start??'error'} · ${row.iterations??'—'} iterations`;
  if (row.error) return `<li>${esc(label)}<div>${esc(row.error)}</div></li>`;
  const counts = Object.entries(row.counts).filter(([,n])=>n).map(([mode,n])=>n+' '+mode.toLowerCase());
  const trials = row.trials.map(t=>`${t.warm?'Warm':'Cold'} ${t.method} (${t.iterations})`);
  return `<li><details><summary>${esc(label)}</summary>
    <p>${esc(row.id)} · From ${esc(row.referenceStep??'initial state')} · ${row.linearSolves} linear solves</p>
    ${row.substeps?`<p>${row.substeps.length} thermal substeps · peak ${Math.max(...row.substeps.map(s=>s.iterations))} iterations · last attempted ${percent(row.substeps.at(-1).factor)}</p>`:''}
    ${trials.length?`<p>${esc(trials.join(' → '))}</p>`:''}
    <p>${esc(counts.join(' · '))}</p>
    ${row.governing?`<p>Largest residual at ${esc(row.governing.id)} · ${format(row.governing.ratio)} × tolerance</p>`:''}
    <ul>${row.supports.map(supportLine).join('')}</ul></details></li>`;
}

export function renderConvergence(path) {
  const rows = path?.convergence;
  if (!rows?.length) return '';
  const rejected = rows.filter(r=>!r.accepted).length;
  const iterations = rows.reduce((sum,r)=>sum+(r.iterations??0),0);
  return `<details class="iso-warns-details" data-iso-convergence>
    <summary>Convergence history · ${esc(path.from)} → ${esc(path.to)}</summary>
    <p>${rows.length-rejected} accepted · ${rejected} rejected · ${iterations} iterations</p>
    <ol>${rows.map(stepLine).join('')}</ol></details>`;
}
