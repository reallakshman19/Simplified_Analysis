import { collectRigidClosure } from './isoGeometryActions.js';
import { classifyTeeMainBranch } from './isoTopology.js';
import { isoSupportPresentation } from './isoSupportPresentation.js';
import { pushIsoHistory } from './isoRouteModel.js';

const xyz = node => [node.x,node.y,node.z];
const subtract = (a,b) => a.map((v,i)=>v-b[i]);
const dot = (a,b) => a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const invalid = error => ({ok:false,error});

export function planIsoBranchRotation(doc,nodeId,angle) {
  const junction = doc.nodes.find(n=>n.id===nodeId);
  const fitting = classifyTeeMainBranch(doc,nodeId);
  if (!fitting.ok) return fitting;
  const { branch,mainDirs,colinearity,branchDir } = fitting;
  const axis = mainDirs[0];
  if (colinearity<.999 || dot(mainDirs[0],mainDirs[1])>-.999 || Math.abs(dot(axis,branchDir))>.01) {
    return invalid('Branch rotation requires an aligned run and a perpendicular branch.');
  }
  if (![0,90,-90,180].includes(angle)) return invalid('Choose a quarter-turn or half-turn.');
  if (!angle) return {ok:true,unchanged:true,doc,shiftedNodes:0};
  const branchId = branch.startNodeId===nodeId ? branch.endNodeId : branch.startNodeId;
  const moving = collectRigidClosure(doc,branchId,{ includeConnectedPipeTree:true,excludeSegmentId:branch.id });
  if (moving.has(nodeId)) return invalid('The branch reconnects to the main run. Separate the loop before rotating.');
  const fixed = doc.nodes.find(n=>moving.has(n.id) && (n.id==='N1' || n.meta?.fixed || n.meta?.contacts?.length || isoSupportPresentation(n).kind!=='FREE'));
  if (fixed) return invalid(`${fixed.id} is supported or fixed on the branch.`);
  const origin = xyz(junction), c = Math.cos(angle*Math.PI/180), s = Math.sin(angle*Math.PI/180);
  const vector = v => {
    const perpendicular = cross(axis,v), axial = dot(v,axis)*(1-c);
    return v.map((value,i)=>value*c+perpendicular[i]*s+axis[i]*axial);
  };
  const point = p => vector(subtract(p,origin)).map((value,i)=>origin[i]+value);
  const stationary = doc.nodes.filter(n=>!moving.has(n.id));
  const positions = new Map(doc.nodes.filter(n=>moving.has(n.id)).map(n=>[n.id,point(xyz(n))]));
  if ([...positions.values()].some(p=>stationary.some(n=>Math.hypot(...subtract(p,xyz(n)))<.001))) return invalid('Rotating would place a node on an existing node.');
  const nodes = doc.nodes.map(n=>{
    const p = positions.get(n.id);
    return p ? {...n,x:p[0],y:p[1],z:p[2]} : n;
  });
  const segments = doc.segments.map(seg=>{
    const arc = seg.meta?.arc;
    if (!arc || !moving.has(seg.startNodeId) || !moving.has(seg.endNodeId)) return seg;
    return {...seg,meta:{...seg.meta,arc:{...arc,centerMm:point(arc.centerMm),normal:vector(arc.normal)}}};
  });
  return {ok:true,shiftedNodes:moving.size,branch,axis,doc:{...pushIsoHistory(doc),nodes,segments,selectedNodeId:nodeId,selectedSegmentId:null}};
}
