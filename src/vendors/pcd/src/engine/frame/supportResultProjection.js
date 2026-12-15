import {cross} from './stiffness3d.js';
const norm=a=>Math.hypot(...a);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(a,v)=>a.map(x=>x*v);
const counts=rows=>{const map=new Map();for(const r of rows)map.set(r.nodeId,(map.get(r.nodeId)??0)+1);return map;};
const state=r=>r.mode==='NORMAL'?'BEARING':r.mode==='SLIP'?'SLIDE':r.mode;
function resultKey(r,n){return n.get(r.nodeId)===1?r.nodeId:r.nodeId+':'+r.id;}
export function contactStateMap(rows){const n=counts(rows);return Object.fromEntries(rows.map(r=>[resultKey(r,n),state(r)]));}
// Projection of actual solver records, never a second mechanical calculation.
export function projectContactResults(rows){
 const n=counts(rows),results={},residual={normalN:0,coneN:0,penetrationMm:0,slipDirectionN:0};let springEnergyNmm=0;
 for(const r of rows){
  const normal=r.normal,friction=r.frictionGlobalN,slip=r.slipGlobalMm;
  const force=add(mul(normal,r.normalReactionN),friction),mag=norm(friction),stiffness=r.normalStiffnessNPerMm;
  const normalError=Math.max(0,r.bilateral?0:-r.normalReactionN,r.active&&stiffness!=null?Math.abs(r.normalReactionN+stiffness*r.clearanceMm):0);
  const penetration=r.active&&stiffness!=null?0:r.active?Math.abs(r.clearanceMm):Math.max(0,-r.clearanceMm);
  const plasticSlip=r.tangentialStiffnessNPerMm==null?slip:add(slip,mul(friction,1/r.tangentialStiffnessNPerMm));
  const slipError=r.mode==='SLIP'&&norm(plasticSlip)>1e-12?norm(add(friction,mul(plasticSlip,r.frictionLimitN/norm(plasticSlip)))):0;
  if(r.resultBasis==='FROZEN_OPERATING_TANGENT'){residual.basis='BILATERAL_INCREMENTAL_TANGENT';residual.normalN=null;residual.coneN=null;residual.penetrationMm=null;residual.slipDirectionN=null;}else{
  residual.normalN=Math.max(residual.normalN,normalError);residual.coneN=Math.max(residual.coneN,0,mag-r.frictionLimitN);residual.penetrationMm=Math.max(residual.penetrationMm,penetration);residual.slipDirectionN=Math.max(residual.slipDirectionN,slipError);}
  springEnergyNmm+=r.normalSpringEnergyNmm??0;
  const key=resultKey(r,n);
  results[key]={...r,contactId:r.id,state:state(r),normalVector:normal,forceN:force,tangentialReactionN:mag,separationMm:r.clearanceMm,slipIncrementMm:slip,normalSpringEnergyNmm:r.normalSpringEnergyNmm??0};
 }
 return {results,residual,springEnergyNmm};
}
export function projectRigidLinkResults(records,nodeResults,links){
 return links.filter(s=>s.meta?.explicitKinematicLink).map(s=>{
  const r=records[s.id];if(!r)return null;
  const delta=sub(r.endPointMm,r.startPointMm),force=r.forceAtRootN,moment=r.momentAtRootNmm,atSlave=sub(moment,cross(delta,force));
  const a=nodeResults[r.startNodeId].displacement,b=nodeResults[r.endNodeId].displacement;
  const translationResidualMm=norm(sub(sub(b.slice(0,3),a.slice(0,3)),cross(a.slice(3),delta))),rotationResidualRad=norm(sub(b.slice(3),a.slice(3)));
  return {id:s.id,masterNodeId:r.startNodeId,slaveNodeId:r.endNodeId,masterWrench:[...force,...moment],slaveWrench:[...mul(force,-1),...mul(atSlave,-1)],translationResidualMm,rotationResidualRad,kinematicResidual:Math.max(translationResidualMm,rotationResidualRad),basis:'ACTUAL_RIGID_SUBTREE_CUT_WRENCH'};
 }).filter(Boolean);
}
