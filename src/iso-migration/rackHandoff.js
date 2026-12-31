/** Transfer only a current calculated rack's physical centreline, without
 * reconstructing bends, changing restraint laws or copying analysis results. */
import { readPortableIsoProject, ISO_PROJECT_SCHEMA, ISO_SKETCH_SCHEMA } from './isoProjectContract.js';

export const RACK_HANDOFF_EVENT = 'simplified-analysis:iso-rack-handoff';
export const RACK_HANDOFF_PROTOCOL = 'sa-iso-rack-handoff/v1';
const finite = v => typeof v === 'number' && Number.isFinite(v);
const DOFS = ['x','y','z','rx','ry','rz'];
const jsonCopy = value => {
  if(value===null||typeof value==='string'||typeof value==='boolean'||finite(value))return value;
  if(Array.isArray(value))return value.map(jsonCopy);
  if(value&&Object.getPrototypeOf(value)===Object.prototype)return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>[k,jsonCopy(v)]));
  throw Error('Rack snapshot contains nonportable metadata.');
};
const available = v => typeof v==='string' && v.trim()!=='' ? v : null;

export function createRackIsoHandoff(record,currentKey) {
  if (!record || !currentKey || record.key!==currentKey) throw Error('Calculate the current rack before transferring geometry.');
  const input=record.input, result=record.result, lines=input?.lines;
  if (!Array.isArray(lines) || !lines.length || !result?.geometries) throw Error('Rack geometry is unavailable.');
  if(Object.keys(result.geometries).length!==lines.length || new Set(lines.map(l=>l.id)).size!==lines.length) throw Error('Rack geometry is incomplete or line identifiers conflict.');
  const bays=result.bayResults;
  if(!Array.isArray(bays)||!bays.length||!bays.every(b=>finite(b.startMm)&&finite(b.endMm)&&b.endMm>b.startMm&&Array.isArray(b.lines)))throw Error('Rack bay geometry is unavailable.');
  const nodes=[],segments=[],ids=new Set(),pieceIds=new Set();
  for(const line of lines) {
    const model=result.geometries[line.id];
    if(!model || model.unit!=='mm' || model.incomplete || model.nodes?.length<2 || !model.segments?.length)throw Error('Incomplete rack line: '+line.id);
    if(!bays.every(b=>b.lines.some(l=>l.id===line.id&&l.geometryDefined===true))||model.nodes[0].x!==bays[0].startMm||model.nodes.at(-1).x!==bays.at(-1).endMm||model.segments.length!==model.nodes.length-1)throw Error('Rack line does not cover every bay: '+line.id);
    const local=new Map();
    for(const node of model.nodes) {
      if(typeof node.id!=='string'||ids.has(node.id)||![node.x,node.y,node.z].every(finite))throw Error('Invalid or duplicate rack node: '+node.id);
      const preset=String(node.restraint??'FREE').toUpperCase();
      if(!['FREE','ANCHOR','SUPPORT'].includes(preset))throw Error('Unqualified rack restraint: '+preset);
      const mask=node.meta?.sketcherSupport?.restraint??{};
      const fixed=DOFS.filter(d=>mask[d]===true);
      if(Object.entries(mask).some(([d,v])=>!DOFS.includes(d)||typeof v!=='boolean') ||
        (preset==='ANCHOR'&&fixed.length!==6)||(preset==='SUPPORT'&&(fixed.length!==1||fixed[0]!=='z'))||(preset==='FREE'&&fixed.length))throw Error('Inconsistent rack restraint mask: '+node.id);
      ids.add(node.id);local.set(node.id,node);
      // The SA spatial rack support is BILATERAL Z, not an ISO unilateral REST.
      nodes.push({id:node.id,x:node.x,y:node.y,z:node.z,restraint:preset==='SUPPORT'?'VERTICAL':preset,meta:{
        ...jsonCopy(node.meta??{}),sourceRackLineId:line.id,sourceRackNodeId:node.id,
        sourceRackRestraint:preset,sourceRackInputRevision:record.revision
      }});
    }
    for(const [i,seg] of model.segments.entries()) {
      if(seg.startNodeId!==model.nodes[i].id||seg.endNodeId!==model.nodes[i+1].id)throw Error('Rack member order or connectivity differs: '+seg.id);
      if(seg.type!=='PIPE'||typeof seg.id!=='string'||pieceIds.has(seg.id)||!local.has(seg.startNodeId)||!local.has(seg.endNodeId))throw Error('Invalid rack member: '+seg.id);
      const a=local.get(seg.startNodeId),b=local.get(seg.endNodeId);
      const od=seg.meta?.od_mm,wall=seg.meta?.wall_mm;
      if(!finite(od)||!finite(wall)||od<=0||wall<=0||2*wall>=od||Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)<=0)throw Error('Invalid rack OD, wall or length: '+seg.id);
      pieceIds.add(seg.id);
      segments.push({id:seg.id,startNodeId:seg.startNodeId,endNodeId:seg.endNodeId,type:'PIPE',diameter:od,thickness:wall,material:available(seg.material),
        meta:{...jsonCopy(seg.meta),pipe:{od_mm:od,wall_mm:wall},sectionBasis:'rack-source',
          ...(available(line.schedule)?{schedule:line.schedule}:{}),sourceRackMemberId:seg.id,sourceRackLineId:line.id,
          sourceRackInputRevision:record.revision,sourceRackEngineeringInput:jsonCopy(line),sourceNominalDiameterMm:seg.diameter??null,
          materialBasis:'rack-source',sourceRackGeometryOnly:true}});
    }
  }
  const doc={schema:ISO_SKETCH_SCHEMA,unit:'mm',nextNodeSeq:1,nextSegSeq:1,nodes,segments,
    activeNodeId:nodes.at(-1).id,selectedNodeId:null,selectedSegmentId:segments[0].id,
    activeDefaults:{diameter:null,thickness:null,schedule:null,catalogRowId:null,material:null,process:{}},
    history:{past:[],future:[]},
    importWarnings:['Rack source is a linear centreline geometry only. Physical bends, source material/allowables, pressure and load cases require review. No prior rack results were transferred.'],
    rackHandoff:{schema:RACK_HANDOFF_PROTOCOL,sourceRevision:record.revision,sourceResultStatus:result.status,sourceLineIds:lines.map(l=>l.id),frame:'Z-up',unit:'mm',qualification:'NOT_ASSESSED'}};
  return readPortableIsoProject({schema:ISO_PROJECT_SCHEMA,doc,drawingUpAxis:'Z'});
}
