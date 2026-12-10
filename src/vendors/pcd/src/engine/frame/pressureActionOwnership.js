// Resolve pressure axial ownership from accepted physical actions, never from
// force equality alone. Auto reconciliation is limited to an unbranched,
// straight, constant-section circuit with nominal closed terminal actions.
// Complex circuits require explicit per-member/case AXIAL_INCLUDED_IN_FRAME.
const xyz=n=>[n.x,n.y,n.z],sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const dims=s=>[s.meta?.pipe?.od_mm??s.meta?.od_mm??s.diameter,s.meta?.pipe?.wall_mm??s.meta?.wall_mm??s.thickness];
export function pressureActionOwnership(geometry,records=[],settings={},meshMap={}){
 if(!records.length)return {};
 const nodes=new Map((geometry.nodes??[]).map(n=>[n.id,n])),members=geometry.segments??[],incident=new Map(),byId=new Map(members.map(s=>[s.id,s]));
 const add=(id,e)=>{if(!incident.has(id))incident.set(id,[]);incident.get(id).push(e);};
 for(const s of members){add(s.startNodeId,s);add(s.endNodeId,s);}
 const joints=[...(geometry.junctions??[]),...(geometry.rigidLinks??[]),...(Array.isArray(settings.rigidLinks)?settings.rigidLinks:[])];
 for(const j of joints){const a=j.startNodeId??j.masterNodeId,b=j.endNodeId??j.slaveNodeId;if(a&&b){const e={id:'@joint:'+a+':'+b,startNodeId:a,endNodeId:b,type:'JOINT'};add(a,e);add(b,e);}}
 const seen=new Set(),out={};
 const pressureFor=s=>({...settings.pressure,...s.meta?.pressure,...settings.pressureOverrides?.[s.meta?.sourceMemberId??s.id],...settings.pressureOverrides?.[s.id],...settings.casePressure});
 for(const root of members){
  if(seen.has(root.id))continue;
  const group=[],points=new Set(),stack=[root];let joint=false;
  while(stack.length){const s=stack.pop();if(seen.has(s.id))continue;seen.add(s.id);if(!byId.has(s.id))joint=true;else group.push(s);
   for(const id of [s.startNodeId,s.endNodeId]){points.add(id);for(const e of incident.get(id)??[])if(!seen.has(e.id))stack.push(e);}
  }
  const actions=records.filter(a=>points.has(a.nodeId)||(a.kind==='CONTROL_VOLUME_WALL'&&a.detail?.some(p=>points.has(p.nodeId))));
  if(!actions.length)continue;
  const first=group[0],p=pressureFor(first),[od,wall]=dims(first),origin=nodes.get(first.startNodeId),end=nodes.get(first.endNodeId),direction=origin&&end?sub(xyz(end),xyz(origin)):[],L=Math.hypot(...direction);
  const nominal=Number.isFinite(od)&&Number.isFinite(wall)&&od>2*wall&&wall>0?Math.PI*(od-2*wall)**2/4:null;
  const straight=!joint&&L>0&&nominal!=null&&Number.isFinite(p.internalMPa)&&p.internalMPa>=0&&(p.externalMPa??0)===0&&[...points].every(id=>(incident.get(id)??[]).length<=2)&&group.every(s=>{
   const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId),v=a&&b?sub(xyz(b),xyz(a)):[],l=Math.hypot(...v),[d,t]=dims(s),q=pressureFor(s);
   return s.type==='PIPE'&&!s.meta?.arc&&!s.meta?.rigid&&!s.meta?.componentStiffness&&!s.meta?.rigidEndOffsetsMm?.some(x=>x>0)&&!(s.meta?.corrosionMm>0)&&!(s.meta?.millTolerance>0)&&close(d,od)&&close(t,wall)&&close(q.internalMPa,p.internalMPa)&&(q.externalMPa??0)===0&&l>0&&close(Math.abs(dot(v,direction)/(l*L)),1);
  });
  const verified=straight&&!(settings.corrosionMm>0)&&!(settings.millTolerance>0)&&actions.every(a=>a.kind==='CLOSED_END'&&a.detail?.basis==='NOMINAL_PIPE_BORE'&&close(a.detail.areaMm2,nominal)&&close(a.requestedPressureMPa,p.internalMPa)&&(incident.get(a.nodeId)??[]).length===1);
  const evidence={basis:verified?'VERIFIED_STRAIGHT_TERMINAL_ACTION':'AMBIGUOUS_CONNECTED_PRESSURE_ACTION',actionIds:actions.map(a=>a.actionId??a.id??null)};
  for(const s of group){out[s.id]=evidence;for(const child of meshMap[s.id]?.children??[])out[child]=evidence;}
 }
 return out;
}
