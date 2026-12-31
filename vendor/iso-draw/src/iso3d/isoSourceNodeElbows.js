// Source tangent fitting: unlike a catalogue elbow this is not limited to 90 degrees or standard NPS.
import { extractExternalProcessMeta,resolveComponentOdWall } from './isoUxmlAttrHelper.js';
import { isIsoNodeUnrestrained } from './isoFittingFitters.js';
const sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), norm=a=>Math.hypot(...a), unit=a=>norm(a)>1e-9?mul(a,1/norm(a)):null;
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const xyz=n=>[n.x,n.y,n.z], tol=.002;
export function fitSourceNodeElbows(doc,elbows,nodeBySource,bindings,units){
 const counts=new Map();for(const e of elbows)counts.set(e.at,(counts.get(e.at)??0)+1);
 for(const e of elbows){
  const {component:c,a,b,center}=e,nodeId=nodeBySource.get(e.at),node=doc.nodes.find(n=>n.id===nodeId);
  const warn=msg=>(doc.importWarnings??=[]).push(c.id+': '+msg+' Source corner retained.');
  const legs=doc.segments.filter(s=>s.startNodeId===nodeId||s.endNodeId===nodeId);
  if(counts.get(e.at)!==1||!isIsoNodeUnrestrained(node)||legs.length!==2||legs.some(s=>s.type!=='PIPE'||s.meta?.rigid)){
   warn('Declared bend needs one unrestrained corner and two straight pipe legs.');continue;
  }
  const cp=center.pt, ends=legs.map(s=>doc.nodes.find(n=>n.id===(s.startNodeId===nodeId?s.endNodeId:s.startNodeId)));
  const vectors=ends.map(n=>sub(xyz(n),cp)), dirs=vectors.map(unit);
  if(dirs.some(d=>!d)){warn('Zero leg.');continue;}
  const takeout=(p,u)=>{const v=sub(p.pt,cp),t=dot(v,u);return t>tol&&norm(sub(v,mul(u,t)))<=tol?t:null;};
  let ports=[a,b], cut=ports.map((p,i)=>takeout(p,dirs[i]));
  if(cut.some(t=>t===null)){ports=[b,a];cut=ports.map((p,i)=>takeout(p,dirs[i]));}
  const turn=Math.PI-Math.acos(Math.max(-1,Math.min(1,dot(...dirs))));
  const radius=(cut[0]+cut[1])/(2*Math.tan(turn/2));
  const section=resolveComponentOdWall(c);
  if(cut.some((v,i)=>v===null||norm(vectors[i])-v<=tol)||Math.abs(cut[0]-cut[1])>tol||
    !(turn>1e-4&&turn<Math.PI-1e-4&&radius>0)||section.od!=null&&radius<=section.od/2||
    legs.some(l=>section.od!=null&&Math.abs(l.diameter-section.od)>.01||section.wall!=null&&Math.abs(l.thickness-section.wall)>.01)){
   warn('Declared tangent geometry does not fit the available legs or section.');continue;
  }
  const bis=unit(add(...dirs)), centerMm=add(cp,mul(bis,Math.hypot(radius,(cut[0]+cut[1])/2)));
  const normal=unit(cross(sub(ports[0].pt,centerMm),sub(ports[1].pt,centerMm)));
  if(!normal){warn('Invalid arc plane.');continue;}
  // Create distinct physical tangent nodes; source CP stays in the original graph, not the physical model.
  const portsIds=ports.map(p=>{
   const id='N'+doc.nextNodeSeq++;doc.nodes.push({id,x:p.pt[0],y:p.pt[1],z:p.pt[2],meta:{fittingKind:'ELBOW_PORT',sourceCornerNodeId:e.at}});
   bindings.set(p.id,id);return id;
  });
  for(let i=0;i<2;i++){const s=legs[i];s[s.startNodeId===nodeId?'startNodeId':'endNodeId']=portsIds[i];}
  doc.nodes=doc.nodes.filter(n=>n.id!==nodeId);
  const {material,meta}=extractExternalProcessMeta(c,units);
  doc.segments.push({id:'S'+doc.nextSegSeq++,startNodeId:portsIds[0],endNodeId:portsIds[1],type:'ELBOW',
   diameter:section.od,thickness:section.wall,material,
   meta:{...meta,sectionBasis:section.sectionBasis,sourceComponentId:c.id,sourceSegmentId:null,sourceCornerNodeId:e.at,
    catalogFittingBasis:'SOURCE_BEND_C2E',c2eMm:cut[0],bendRadiusMm:radius,arc:{centerMm,normal,sweepRad:turn},
    ...(c.rawAttributes['ACCDB-NOMINAL-BEND-RADIUS-MM']!=null?{sourceNominalBendRadiusMm:c.rawAttributes['ACCDB-NOMINAL-BEND-RADIUS-MM']}:{}),
   }});
 }
}
