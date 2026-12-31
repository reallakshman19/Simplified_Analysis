import { computeNtsNodePositions } from '../../../src/iso3d/isoNtsLayout.js';
import { isRigidIsoSegment } from '../../../src/iso3d/isoGeometryActions.js';
import { hasDesktopHud } from './isoDesktopHud.js';
import { applyIsoCanvasAction, selectIsoCanvasTarget } from './isoCanvasGestureActions.js';
import { getIsoCanvasViewport } from './isoCanvasRenderer.js';
import { openIsoDrawer } from './isoPresentation.js';

const isHardware = seg=>['VALVE','FLANGE','REDUCER'].includes(seg.type) && !seg.meta?.terminalKind;

export function rowHit(row, view) {
  if (row?.seg) return { kind:'segment',seg:row.seg,t:.5 };
  if (row?.node) return { kind:view==='restraints'?'support':'node',node:row.node };
  return null;
}

export function tableAction(host,state,ui,row,action) {
  const hit=rowHit(row,ui.view);
  if (!hit) return;
  const { iso3d:iso }=state;
  if (action==='show') {
    const source=iso.overlay.nts ? computeNtsNodePositions(iso.doc) : iso.doc.nodes;
    const ids=hit.seg ? [hit.seg.startNodeId,hit.seg.endNodeId] : [hit.node.id];
    const points=source.filter(node=>ids.includes(node.id));
    if (!points.length) return;
    const target=['x','y','z'].map(axis=>points.reduce((sum,n)=>sum+n[axis],0)/points.length);
    ui.full=false;
    if (!hasDesktopHud()) ui.open=false;
    state.iso3d={...selectIsoCanvasTarget(iso,hit),camera:{...iso.camera,target,panX:0,panY:0}};
    return;
  }
  let command=action;
  if (action==='geometry') command=hit.seg ?
    isHardware(hit.seg)?'hardware':isRigidIsoSegment(hit.seg)||hit.seg.meta?.arc?'geometry':'length':
    hit.kind==='support'?'editSupport':'node';
  if (command==='spec' || !hasDesktopHud()) ui.open=false;
  ui.full=false;
  const viewport=getIsoCanvasViewport(host.querySelector('#iso3d-canvas-host'));
  const next=applyIsoCanvasAction(iso,hit,command,viewport);
  if (command==='editSupport' && row.status==='Stiffness unset') next.gestureDraft=null;
  state.iso3d=command==='editSupport' && row.status==='Stiffness unset' ? openIsoDrawer(next,'support') : next;
  if (state.iso3d.activeDrawer==='spec' && command==='geometry') ui.open=false;
}
