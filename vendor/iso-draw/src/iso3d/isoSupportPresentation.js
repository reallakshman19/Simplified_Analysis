import { isoVerticalSupport } from './isoVerticalSupport.js';
import { drawingAxis } from './isoDrawingAxes.js';
import { supportClearances, supportClearanceLabels } from './isoSupportClearances.js';

const SUPPORTS = {
  FREE: ['Free', '#64748b'], ANCHOR: ['Anchor', '#f43f5e'],
  GUIDE: ['Guide', '#38bdf8'], STOP: ['Stop', '#fb923c'], GUIDE_STOP:['Guide + Line stop','#38bdf8'], PIN: ['Pin', '#a78bfa'],
  SPRING: ['Spring', '#facc15'], FRICTION_SHOE: ['Friction shoe', '#22d3ee'],
};

export function isoSupportPresentation(node, up = 'Z', tangent = 'X') {
  const restraint = String(node?.restraint ?? 'FREE').toUpperCase();
  const assigned = node?.meta?.isoSupport;
  const spring = node?.meta?.unresolvedSourceSpring;
  const fallback = ['REST', 'SUPPORT'].includes(restraint) ? 'VERTICAL' : Object.hasOwn(SUPPORTS, restraint) ? restraint : restraint.split('_')[0];
  const kind = spring || Object.keys(node?.meta?.springs ?? {}).length ? 'SPRING' : (assigned?.preset ?? fallback);
  const vertical = isoVerticalSupport(kind);
  const [name, color] = vertical ? [vertical.label, vertical.liftOff ? '#10b981' : '#f59e0b'] : SUPPORTS[kind] ?? [restraint, '#cbd5e1'];
  const axis = assigned?.tangentAxis ?? (assigned?.tag ?? restraint).match(/[_ -]([XYZ])$/)?.[1] ?? tangent;
  const unresolved = Boolean(spring && !(node.meta.springs?.z > 0));
  const unconfirmedGaps = assigned?.unconfirmedGaps ?? [];
  const rows = supportClearances(node, kind, axis);
  const directions = rows.filter(row => row.neg !== 'free' || row.pos !== 'free').map(row => drawingAxis(row.axis, up));
  const clearances = [...rows.flatMap(row => unconfirmedGaps.some(g => g.role === row.role) ? []
    : row.neg === null || row.pos === null || row.neg > 0 || row.pos > 0 ? supportClearanceLabels(row, up) : []),
    ...unconfirmedGaps.map(g => `${g.role === 'guide' ? 'Guide' : 'Line stop'} gap ${g.mm} mm · side unconfirmed`)];
  const label = name + (['GUIDE', 'STOP'].includes(kind) && directions.length ? ` ${directions.join('/')}` : '')
    + (unresolved ? ' · stiffness unset' : '') + (clearances.length ? ` · ${clearances.join(' / ')}` : '');
  return { kind, name, color, axis, label, unresolved, rows, unconfirmedGaps };
}
