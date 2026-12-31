import { fitIsoTeeAtNode } from './isoFittingFitters.js';
import { isoFittingRows } from './isoFittingRows.js';
import { planIsoTeeBranch } from './isoNodeFittingPlan.js';
import { planIsoWeldOutlet } from './isoOutletFitting.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { buildIsoAdjacency, classifyTeeMainBranch } from './isoTopology.js';
import { planIsoSourceBranchBinding } from './isoSourceBranchBindingPlan.js';

const round=n=>Number(n.toFixed(3));
const xyz=n=>[n.x,n.y,n.z];

export function planIsoBulkBranches(doc,choices,{pipeRows=[]}={}) {
  const rows=[], skipped=[], inventory=new Map(isoFittingRows(doc).map(row=>[row.id,row]));
  let live=doc;
  for (const choice of choices) {
    const item=inventory.get(choice.id), id=item?.node?.id;
    if (!id || !['branch','bindBranch'].includes(item.action) || !choice.row?.id || choice.row.catalogIdentityConflict) {
      skipped.push({id:choice.id,detail:'Select an eligible branch and a unique fitting record.'});
      continue;
    }
    if (item.action==='bindBranch') {
      const fit=planIsoSourceBranchBinding(live,item,choice.row,{pipeRows,verifiedSource:choice.verifiedSource});
      if (!fit.doc) skipped.push({id:choice.id,detail:fit.error});
      else { live=fit.doc; rows.push({id:choice.id,detail:fit.detail}); }
      continue;
    }
    const outlet=String(choice.row.componentType).toUpperCase()==='OLET';
    if (!outlet && !String(choice.row.subtype??'').toUpperCase().startsWith('TEE')) {
      skipped.push({id:choice.id,detail:'Select a tee or a verified outlet record.'});
      continue;
    }
    const current=buildIsoAdjacency(live.segments).get(id)??[];
    const added=choice.branchAxis && current.length===2;
    const fit=outlet?planIsoWeldOutlet(live,id,choice.row,{pipeRows,hostSegmentId:choice.hostSegmentId,verifiedSource:choice.verifiedSource}):
      added?planIsoTeeBranch(live,{nodeId:id,...choice},{pipeRows}):fitIsoTeeAtNode(live,id,choice.row,{pipeRows});
    if (!fit.ok) { skipped.push({id:choice.id,detail:fit.error}); continue; }
    live=fit.doc;
    if (outlet) {
      const f=fit.fitting;
      rows.push({id:choice.id,detail:`Weldolet · host ${f.hostSegmentId} at ${round(f.hostStationMm)} mm · branch ${f.branchSegmentId}
        · axis ${f.axis.map(round).join(', ')} · ${f.headerNps} × ${f.branchNps} · ${f.connection}
        · ${f.schedule||f.rating} · body ${f.heightMm} mm${f.massKg!=null?' · '+f.massKg+' kg':' · Mass unset'}
        ${f.verificationReference?' · '+f.verificationReference:''}`});
      continue;
    }
    const fitted=fit.fittedSegmentIds.map(id=>live.segments.find(seg=>seg.id===id));
    const portGeometry=classifyTeeMainBranch(live,id);
    if (!portGeometry.ok) return {rows:[],skipped:[...skipped,{id:choice.id,detail:portGeometry.error}],
      error:'A fitted tee could not be verified after commit planning.'};
    const nodes=new Map(live.nodes.map(node=>[node.id,node])), center=nodes.get(id);
    const detail=fitted.map(seg=>{
      const end=nodes.get(seg.endNodeId);
      const length=Math.hypot(...xyz(center).map((v,i)=>v-xyz(end)[i]));
      return `${seg.meta.teePortRole} ${end.id}: C2E ${round(length)} mm · ${seg.diameter} × ${seg.thickness} mm`;
    }).join(' / ');
    const mass=fitted.find(seg=>seg.meta.massOwnerSpec)?.meta.massOwnerSpec.massKg;
    rows.push({id:choice.id,detail:detail+(fit.branchRemainderMm!=null?' · branch pipe '+round(fit.branchRemainderMm)+' mm':'')+
      (mass!=null?' · '+mass+' kg per tee':'')});
  }
  return rows.length?{rows,skipped,doc:{...live,history:pushIsoHistory(doc).history}}:
    {rows,skipped,error:'No selected branch fittings are ready to apply.'};
}
