import { isoSignedSupportVector } from './isoSupportLoadView.js';
import { resolveSegmentOverlayInfo } from '../../../src/iso3d/isoOverlayModes.js';

const round = value => Math.round(value * 1000) / 1000;
export const readoutMode = mode => ['temp','temp2','pressure'].includes(mode) ? 'process' : 'solver';

export function isoResultReadout(iso,hit) {
  const solve = iso.job?.status === 'DONE' && iso.job.result?.ok ? iso.job.result : null;
  const {seg,node} = hit, id = seg?.id ?? node?.id;
  const mode = hit.mode ?? iso.overlay?.colorMode ?? 'stress';
  const stress = mode==='stress' && seg && solve?.elementStresses?.[id];
  const value = Number.isFinite(stress?.stressMPa)
    ? `${round(stress.stressMPa)} MPa${Number.isFinite(stress.ratio)?` · ${round(stress.ratio*100)}%`:' · Allowable unset'}`
    : seg ? resolveSegmentOverlayInfo(seg,iso.doc,solve,mode,null,iso.solverConfig).readout : '';
  const disp = node && solve?.nodeDisplacements?.[id], force = node && solve?.nodeReactions?.[id];
  const readout = value || (['reaction','supportLoad'].includes(mode) && Array.isArray(force) ? `${mode==='supportLoad'?'Load on support':'Load on pipe'} · Force ${isoSignedSupportVector(force,mode==='supportLoad'?-1:1).slice(0,3).map(v=>v===null?'—':round(v)).join(', ')} N · Moment ${isoSignedSupportVector(force,mode==='supportLoad'?-1:1).slice(3).map(v=>v===null?'—':round(v/1000)).join(', ')} N·m`
    : disp ? `Displacement ${disp.map(round).join(', ')} mm` : 'No calculated result');
  return {id,mode,readout,loadCase:solve?.governingCaseId ?? solve?.caseId,action:readoutMode(mode)};
}
