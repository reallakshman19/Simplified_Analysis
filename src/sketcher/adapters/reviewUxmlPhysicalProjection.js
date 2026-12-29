// ISO05: explicit geometry review from immutable raw UXML. Never a solver-law
// adoption or a proximity repair. Only pristine imported geometry is eligible.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {mapPoint} from '../../core/geometry/projectFrame.js';
import {deriveSourceElbow90} from './sourcePhysicalEvidence.js';
import {appendHistory} from '../commands/historyRetention.js';
import {liveSupportCustody} from '../commands/liveSupportCustody.js';
import {validateSketchTopology} from '../topology/validateSketchTopology.js';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const delta=(a,b)=>a.map((x,i)=>x-b[i]), length=(a,b)=>Math.hypot(...delta(a,b));
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const close=(a,b)=>a&&b&&length(a,b)<1e-6;
const point=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?[p.x,p.y,p.z]:null;
const protectedNode=n=>n.type!=='free'||n.support||n.supportType&&n.supportType!=='free'||Object.values(n.restraint??{}).some(Boolean)||n.meta?.authoredSupport||n.meta?.uxmlSupportRecords?.length||n.meta?.sourceSupportRecords?.length||n.meta?.sourcePointRecords?.length||n.meta?.manualLock||n.name;
const protectedSpan=s=>s.manualLock||s.properties?.manualLock||s.properties?.componentMechanicsReview;
const owner=s=>s.properties?.sourceComponentUid;
const type=s=>s.properties?.type;
const mark=(p,role)=>({...p,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',sourceProjectionBasis:'EXACT_RAW_UXML_GEOMETRY',sourcePortRole:role});
function build(s){
 const m=s.sourceModel;
 if(s.interactionMode!=='edit'||m?.schema!=='uxml-source/v1'||m.physicalProjection||typeof m.rawText!=='string'||m.rawText.length>2e6||s.segments.length>5000)return null;
 let raw;
 try{raw=prepareSourceImport('uxml',m.rawText,{verticalAxis:m.appliedOrientation?.projectUpAxis??m.legacyRestraintAxis??'Z',orientation:m.appliedOrientation??null});}catch{return null;}
 // This first bounded release refuses edited graph/source metadata rather than
 // projecting stale input onto user modifications.
 if(!same(s.nodes,raw.nodes)||!same(s.segments,raw.segments)||!same(m.records,raw.sourceModel.records))return null;
 const nodes={...s.nodes},segments=new Map(s.segments.map(x=>[x.id,x])),records=m.records.slice(),receipts=[];
 const projected=p=>{const a=point(p);return a&&m.appliedOrientation?mapPoint(a,m.appliedOrientation):a;};
 const port=(r,role)=>{const rows=r.ports.filter(p=>p.role===role);return rows.length===1?projected(rows[0].point):null;};
 const occupied=p=>Object.values(nodes).some(n=>close(n.pos,p));
 const addNode=(id,pos,recordId)=>{if(nodes[id]||occupied(pos))return false;nodes[id]={pos,type:'free',meta:{sourcePhysicalProjection:recordId}};return true;};
 const far=(e,id)=>e.startNode===id?e.endNode:e.startNode;
 const touching=id=>[...segments.values()].filter(e=>[e.startNode,e.endNode].includes(id));
 const recordMap=new Map(records.map(r=>[r.id,r]));if(recordMap.size!==records.length)return null;
 for(let i=0;i<records.length;i++){
  const r=records[i],a=r.raw?.rawAttributes??{},owned=r.entityIds.map(id=>segments.get(id)).filter(Boolean);
  if(r.type==='ELBOW'&&!r.entityIds.length){
   const corner=port(r,'CP'),p=port(r,'EP1'),q=port(r,'EP2');
   const matches=Object.entries(nodes).filter(([id,n])=>close(n.pos,corner)&&n.meta?.uxmlElbows?.some(e=>e.sourceId===r.id));
   if(matches.length!==1||!p||!q||Number(a.ANGLE)!==90)continue;
   const [id,n]=matches[0],w=n.meta.uxmlElbows[0],touch=touching(id);
   if(protectedNode(n)||n.meta.uxmlElbows.length!==1||!close(w.corner,corner)||!close(w.tangents[0],p)||!close(w.tangents[1],q)||touch.length!==2||touch.some(e=>type(e)!=='PIPE'||protectedSpan(e)||!recordMap.has(owner(e))))continue;
   const arc=deriveSourceElbow90(p,q,corner,'90degree',w.pipe?.od_mm);if(!arc||Math.abs(arc.radius-Number(a['BEND-RADIUS-MM']))>1e-6)continue;
   // Both adjacent live source pipe witnesses must be the declared source
   // route components, not unrelated collinear neighbours.
   const declared=[a.PREV_SEGMENT_ID,a.NEXT_SEGMENT_ID].map(x=>'route:'+a.ROUTE_ID+':seg:'+x);
   if(!declared.every(x=>touch.some(e=>owner(e)===x)))continue;
   const dirs=[p,q].map(t=>delta(t,corner)),matchesLeg=touch.map(e=>{
    const f=nodes[far(e,id)]?.pos;if(!f)return -1;const d=delta(f,corner),l=Math.hypot(...d);
    return dirs.findIndex(v=>l>arc.radius+1e-6&&dot(d,v)/(l*Math.hypot(...v))>1-1e-10);
   });
   if(new Set(matchesLeg).size!==2||matchesLeg.includes(-1)||occupied(p)||occupied(q))continue;
   const ids=[id+'-ISO05-A',id+'-ISO05-B'],edge=r.id+'-ISO05-ARC';
   if(ids.some(x=>nodes[x])||segments.has(edge))continue;
   addNode(ids[0],p,r.id);addNode(ids[1],q,r.id);delete nodes[id];
   for(let j=0;j<touch.length;j++){const e=touch[j],newId=ids[matchesLeg[j]];segments.set(e.id,{...e,startNode:e.startNode===id?newId:e.startNode,endNode:e.endNode===id?newId:e.endNode});}
   const props=mark({type:'ELBOW',sourceComponentUid:r.id,sourceRecordId:r.id,pipelineRef:r.raw.pipelineRef,sourceElbowArc:{...arc,sweep:Math.PI/2},pipe:w.pipe,od_mm:w.pipe.od_mm,wall_mm:w.pipe.wall_mm,material:w.pipe.material,bore:r.raw.bore,sourceProcess:w.process},'arc');
   segments.set(edge,{id:edge,startNode:ids[0],endNode:ids[1],properties:props});
   records[i]={...r,entityIds:[edge]};receipts.push({recordId:r.id,type:'ELBOW',edges:[edge],radiusMm:arc.radius,arcLengthMm:arc.radius*Math.PI/2});
  }else if(r.type==='TEE'&&owned.length===3&&owned.every(e=>type(e)==='PIPE'&&owner(e)===r.id&&!protectedSpan(e))){
   const center=port(r,'CP'),ports=['EP1','EP2','BP'].map(role=>port(r,role));
   if(!center||ports.some(x=>!x)||new Set(ports.map(x=>x.join())).size!==3)continue;
   const roles=owned.map(e=>{const x=nodes[e.startNode]?.pos,y=nodes[e.endNode]?.pos;const f=close(x,center)?y:close(y,center)?x:null;return ports.findIndex(p=>close(p,f));});
   if(new Set(roles).size!==3||roles.includes(-1))continue;
   const branch=owned[roles.indexOf(2)],bp=branch.properties;
   if(!(r.raw.branchBore>0)||!Number.isFinite(bp.od_mm)||!Number.isFinite(bp.wall_mm))continue;
   for(let j=0;j<owned.length;j++){const e=owned[j],role=roles[j],p=e.properties;segments.set(e.id,{...e,properties:mark({...p,type:'TEE',sourceRecordId:r.id,...(role===2?{bore:r.raw.branchBore,dn_mm:r.raw.branchBore,nps:/^NPS\s*([0-9]+(?:\.[0-9]+)?)$/i.test(a.BRANCH_SIZE??'')?Number(a.BRANCH_SIZE.match(/([0-9]+(?:\.[0-9]+)?)$/)[1]):null}:{})},['run-in','run-out','branch'][role])});}
   receipts.push({recordId:r.id,type:'TEE',edges:owned.map(e=>e.id)});
  }else if(r.type==='OLET'&&owned.length===1&&type(owned[0])==='OLET'&&owner(owned[0])===r.id&&!protectedSpan(owned[0])){
   const h=r.raw.derived?.engineeringOutletHost,e=owned[0];
   if(h?.confidence!=='EXPLICIT_ENGINEERING'||h.outletComponentId!==r.id)continue;
   const center=projected(h.centerlinePointMm),root=projected(r.ports.find(x=>x.id===h.rootAnchorId)?.point),out=projected(r.ports.find(x=>x.id===h.outletFaceAnchorId)?.point);
   if(!center||!root||!out||!close(port(r,'EP1'),root)||!close(port(r,'EP2'),out))continue;
   const cid=close(nodes[e.startNode]?.pos,center)?e.startNode:close(nodes[e.endNode]?.pos,center)?e.endNode:null;
   const oid=cid&&far(e,cid);if(!cid||!close(nodes[oid]?.pos,out)||protectedNode({...nodes[cid],type:'free'})||occupied(root))continue;
   const hosts=touching(cid).filter(x=>owner(x)===h.hostComponentId&&type(x)==='PIPE');
   const v=delta(root,center),w=delta(out,root);
   if(hosts.length!==2||length(root,center)<1e-6||length(root,out)<1e-6||dot(v,w)/(Math.hypot(...v)*Math.hypot(...w))<1-1e-10)continue;
   const hostDirs=hosts.map(x=>delta(nodes[far(x,cid)].pos,center));
   if(dot(...hostDirs)/(Math.hypot(...hostDirs[0])*Math.hypot(...hostDirs[1]))>-1+1e-10||Math.abs(dot(v,hostDirs[0])/(Math.hypot(...v)*Math.hypot(...hostDirs[0])))>1e-10)continue;
   const rid=cid+'-ISO05-ROOT-'+r.id,offsetId=r.id+'-ISO05-OFFSET';if(segments.has(offsetId)||!addNode(rid,root,r.id))continue;
   const p=e.properties,offsetProcess={...p.sourceProcess};delete offsetProcess.dryMass_kg;
   segments.set(e.id,{...e,startNode:rid,endNode:oid,properties:mark({...p,brlen_mm:length(root,out),sourceRecordId:r.id},'outlet-body')});
   segments.set(offsetId,{id:offsetId,startNode:cid,endNode:rid,properties:mark({...p,brlen_mm:length(center,root),sourceRecordId:r.id,weight_kg:0,sourceProcess:offsetProcess},'host-radial-offset')});
   records[i]={...r,entityIds:[offsetId,e.id]};receipts.push({recordId:r.id,type:'OLET',edges:[offsetId,e.id],offsetMm:length(center,root),bodyMm:length(root,out)});
  }
 }
 const spans=[...segments.values()],topo=validateSketchTopology(nodes,spans),old=validateSketchTopology(s.nodes,s.segments);
 if(!receipts.length||!topo.ok||topo.summary.groupCount!==old.summary.groupCount||!same(liveSupportCustody(nodes,spans,m),liveSupportCustody(s.nodes,s.segments,m)))return null;
 return {nodes,segments:spans,sourceModel:{...m,records,physicalProjection:{basis:'EXACT_RAW_UXML_GEOMETRY_ONLY',receipts}},receipts,counts:topo.summary,before:old.summary};
}
export function previewUxmlPhysicalProjection(s){const x=build(s);return x?{...x,baseNodes:s.nodes,baseSegments:s.segments,baseSource:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch}:null;}
export function commitUxmlPhysicalProjection(s,p){
 if(!p||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.baseSource!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const x=build(s);if(!x||!same(x.receipts,p.receipts)||!same(x.counts,p.counts))return null;
 return {nodes:x.nodes,segments:x.segments,sourceModel:x.sourceModel,history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null,transformPreview:null,repairPreview:null};
}
