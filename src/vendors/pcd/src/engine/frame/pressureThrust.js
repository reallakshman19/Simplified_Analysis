const finite=Number.isFinite;
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const xyz=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,s)=>a.map(v=>v*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>vec(v)&&Math.hypot(...v)>0?mul(v,1/Math.hypot(...v)):null;
function portData(spec,geometry){
 const childId=geometry.adapterMapping?.segmentPorts?.[spec.segmentId]?.[spec.end]??spec.segmentId;
 const s=geometry.segments?.find(x=>x.id===childId);
 if(!s||!['START','END'].includes(spec.end))throw Error('Select an existing segment and START or END.');
 const a=geometry.nodes?.find(x=>x.id===s.startNodeId),b=geometry.nodes?.find(x=>x.id===s.endNodeId),end=spec.end==='END',node=end?b:a;
 if(!a||!b)throw Error('Pressure port endpoints missing.');
 const m=s.meta??{},arc=m.arc;
 let normal=unit(sub(xyz(b),xyz(a)));
 if(arc){const axis=unit(arc.normal),radial=sub(xyz(node),arc.centerMm);normal=axis&&unit(mul(cross(axis,radial),Math.sign(arc.sweepRad)));}
 if(!normal)throw Error('Pressure port tangent unavailable.');
 normal=mul(normal,end?1:-1);
 const od=end&&s.type==='REDUCER'?m.outletOdMm:m.pipe?.od_mm??m.od_mm??s.diameter;
 const wt=end&&s.type==='REDUCER'?m.outletWallMm:m.pipe?.wall_mm??m.wall_mm??s.thickness;
 const bore=spec.boreMm??(finite(od)&&finite(wt)?od-2*wt:null);
 const area=spec.effectiveAreaMm2??(finite(bore)&&bore>0?Math.PI*bore*bore/4:null);
 if(!(finite(area)&&area>0))throw Error('Positive nominal bore or effective pressure area required.');
 return {nodeId:node.id,sourceSegmentId:s.id,portKey:s.id+':'+spec.end,pointMm:xyz(node),normal,areaMm2:area,basis:spec.effectiveAreaMm2!=null?'EXPLICIT_EFFECTIVE_AREA':spec.boreMm!=null?'EXPLICIT_BORE':'NOMINAL_PIPE_BORE'};
}
export function resolvePressureThrusts(settings={},nodeIndex=new Map(),dims=3,geometry={}){
 const factor=settings.caseMechanicalFactor??1,loads=new Map(),moments=new Map(),records=[],warnings=[],ids=new Set(),claimedPorts=new Set();
 // Only a physical action identity or a repeated physical port establishes duplication.
 const vectors=[],surfaces=[];
 const actionId=v=>typeof v==='string'&&v.trim()?v.trim():null;
 const near=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=1e-9*Math.max(1,Math.abs(v),Math.abs(b[i])));
 const owners=new Map(),byNode=new Map();
 const apply=record=>{
  const owner=actionId(record.actionId),prior=owner&&owners.get(owner);
  const same=x=>x.nodeId===record.nodeId&&near(x.forceN,record.forceN)&&near(x.momentNmm,record.momentNmm);
  if(prior){warnings.push('Pressure action '+owner+': '+(same(prior)?'duplicate representation':'conflicting representation')+'; first geometry-defined action retained.');return;}
  const keys=record.portKeys??[];
  if(keys.some(k=>claimedPorts.has(k))){warnings.push('Pressure surface '+record.id+': pressure port already used; duplicate omitted.');return;}
  const equivalent=(byNode.get(record.nodeId)??[]).find(x=>same(x)&&(!owner||!actionId(x.actionId)));
  if(equivalent)warnings.push('Pressure action at '+record.nodeId+': equal wrench has no shared physical action ID; both contributions retained. Confirm independent actions or assign a common ID.');
  keys.forEach(k=>claimedPorts.add(k));
  if(owner)owners.set(owner,record);
  if(!byNode.has(record.nodeId))byNode.set(record.nodeId,[]);
  byNode.get(record.nodeId).push(record);
  loads.set(record.nodeId,add(loads.get(record.nodeId)??Array(dims).fill(0),record.forceN));
  moments.set(record.nodeId,add(moments.get(record.nodeId)??[0,0,0],record.momentNmm));records.push(record);
 };
 const specs=Array.isArray(settings.pressureThrusts)?settings.pressureThrusts:[];
 for(const item of specs){
  if(!item||!nodeIndex.has(item.nodeId)){warnings.push('Pressure thrust target '+(item?.nodeId??'?')+' missing; skipped.');continue;}
  const f=item.forceN,m=item.momentNmm??[0,0,0];
  if(!Array.isArray(f)||f.length<dims||!f.slice(0,dims).every(finite)||!vec(m)){warnings.push('Pressure thrust vector on '+item.nodeId+' invalid; skipped.');continue;}
  vectors.push({nodeId:item.nodeId,actionId:actionId(item.actionId),forceN:mul(f.slice(0,dims),factor),momentNmm:mul(m,factor),basis:'EXPLICIT_VECTOR'});
 }
 if(dims!==3){vectors.forEach(apply);return {loads,moments,records,warnings};}
 for(const s of settings.pressureSurfaces??[]){
  try{
   if(!s?.id||ids.has(s.id))throw Error('Unique pressure surface ID required.');
   ids.add(s.id);
   const P=(s.pressureMPa??settings.pressureMPa)*factor;
   if(!finite(P)||P<0)throw Error('Nonnegative pressure in MPa required.');
   let target,force,moment,detail,keys=[];
   if(s.kind==='CLOSED_END'){
    const p=portData(s,geometry);target=p.nodeId;force=mul(p.normal,P*p.areaMm2);moment=[0,0,0];detail=p;keys=[p.portKey];
    if(s.nodeId!=null&&s.nodeId!==target)throw Error('Closed-end node does not match selected port.');
    const degree=geometry.segments?.filter(e=>e.startNodeId===target||e.endNodeId===target).length+(geometry.junctions??[]).filter(j=>j.startNodeId===target||j.endNodeId===target).length;
    if(degree!==1&&s.allowInternalBoundary!==true)throw Error('Closed-end port is not a terminal; explicit internal pressure boundary confirmation required.');
   }else if(s.kind==='EFFECTIVE_AREA'){
    target=s.nodeId;const normal=unit(s.normal);
    if(!normal||!finite(s.effectiveAreaMm2)||s.effectiveAreaMm2<=0)throw Error('Positive effective area and normal required.');
    force=mul(normal,P*s.effectiveAreaMm2);moment=[0,0,0];detail={normal,areaMm2:s.effectiveAreaMm2,basis:'EXPLICIT_EFFECTIVE_AREA'};
   }else if(s.kind==='CONTROL_VOLUME_WALL'){
    target=s.nodeId;const node=geometry.nodes?.find(n=>n.id===target);
    if(!node||!Array.isArray(s.ports)||s.ports.length<2)throw Error('Control volume requires target node and at least two boundary ports.');
    force=[0,0,0];moment=[0,0,0];detail=[];
    for(const port of s.ports){
     const p=portData(port,geometry),pressure=port.pressureMPa!=null?port.pressureMPa*factor:P;
     if(!finite(pressure)||pressure<0)throw Error('Invalid control-volume port pressure.');
     const f=mul(p.normal,-pressure*p.areaMm2);
     force=add(force,f);moment=add(moment,cross(sub(p.pointMm,xyz(node)),f));detail.push({...p,pressureMPa:pressure,forceN:f});keys.push(p.portKey);
    }
   }else throw Error('Unknown pressure surface kind.');
   if(!nodeIndex.has(target))throw Error('Target node is missing.');
   if(new Set(keys).size!==keys.length)throw Error('Pressure port repeated within surface; duplicate omitted.');
   surfaces.push({id:s.id,actionId:actionId(s.actionId),kind:s.kind,nodeId:target,pressureMPa:P,requestedPressureMPa:s.pressureMPa??settings.pressureMPa,forceN:force,momentNmm:moment,detail,portKeys:keys});
  }catch(e){warnings.push('Pressure surface '+(s?.id??'?')+': '+e.message);}
 }
 surfaces.forEach(apply);vectors.forEach(apply);
 return {loads,moments,records,warnings};
}
