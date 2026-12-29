// Fixed diagnostic for a co-located distinct-node relative anchor. No
// source release, arbitrary offsets, or user-supplied constraint matrix.
import {createIso3dEngine} from '../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js';
const dofs=['x','y','z','rx','ry','rz'],finite=Number.isFinite;
const near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));
export async function runCoincidentCnodeReference({engine=createIso3dEngine()}={}){
 const E=200000,D=100,t=5,L=1000,n=(id,x,restraint='FREE')=>({id,x,y:0,z:0,restraint});
 const segment=(id,startNodeId,endNodeId)=>({id,startNodeId,endNodeId,type:'PIPE',material:'Explicit steel',diameter:D,thickness:t,meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}});
 const tied={unit:'mm',nodes:[n('A',0,'ANCHOR'),n('B',L),n('C',L),n('D',2*L)],segments:[segment('P','A','B'),segment('Q','C','D')]},continuous={unit:'mm',nodes:[n('A',0,'ANCHOR'),n('B',L),n('D',2*L)],segments:[segment('P','A','B'),segment('Q','B','D')]};
 const constraints=dofs.map(dof=>({id:'CNode_'+dof,value:0,terms:[{nodeId:'C',dof,coefficient:1},{nodeId:'B',dof,coefficient:-1}]}));
 const rows=[];let checks=0;
 for(const dof of dofs)for(const sign of [-1,1]){
  const force=sign*(dof.length===1?137:23000),settings={modulusMPa:E,poisson:.3,thermalEnabled:false,pressureMPa:0,accelerationMmS2:[0,0,0],nodeOverrides:{D:{loads:{[dof]:force}}}};
  const a=engine.runSolver('spatial-frame-3d',{geometry:tied,settings:{...settings,constraints}}),b=engine.runSolver('spatial-frame-3d',{geometry:continuous,settings});
  const hold=message=>({status:'NOT_QUALIFIED',message,rows:[],engineeringQualified:false});
  if(a.status!=='CALCULATED'||b.status!=='CALCULATED')return hold('Pinned contact/frame tied or continuous solve did not converge.');
  const p=a.results,q=b.results;let ok=true;const compare=(x,y)=>{if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length){ok=false;return;}x.forEach((v,i)=>{checks++;ok&&=near(v,y[i]);});};
  for(const [i,j] of [['A','A'],['B','B'],['C','B'],['D','D']])compare(p.nodeResults[i].displacement,q.nodeResults[j].displacement);
  compare(p.nodeResults.A.reaction,q.nodeResults.A.reaction);compare(p.nodeResults.B.reaction,p.nodeResults.C.reaction.map(x=>-x));for(const id of ['P','Q'])compare(p.elementResults[id].localEndForces,q.elementResults[id].localEndForces);
  const eq=dofs.map(k=>p.constraintReactions['user:CNode_'+k]);compare(eq,p.nodeResults.C.reaction);
  if(!ok)return hold('Signed tied/continuous displacement, internal transfer, or member result disagreement.');
  rows.push({dof,force,rootReaction:p.nodeResults.A.reaction,relativeAnchorTransfer:eq,interfaceDisplacement:p.nodeResults.B.displacement,tipDisplacement:p.nodeResults.D.displacement});
 }
 return {status:'REFERENCE_VERIFIED',checks,rows,engineeringQualified:false,authority:'FIXED_COINCIDENT_CNODE_REFERENCE_ONLY'};
}
