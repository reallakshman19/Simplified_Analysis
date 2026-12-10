import { resolveCatalogPipe } from '../props/catalogBridge.js';
import {partitionMember} from './memberPartition.js';
import {addBoundaryOwner} from './boundaryOwnership.js';
import {canonicalImportedArc} from './importedArcGeometry.js';
const finite=Number.isFinite;
const xyz=p=>Array.isArray(p)?p:[p?.x,p?.y,p?.z];
const vec=p=>Array.isArray(p)&&p.length===3&&p.every(finite);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dist=(a,b)=>Math.hypot(...sub(a,b));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const clamp=t=>Math.max(0,Math.min(1,t));
const leaf=x=>x&&typeof x==='object'&&'value'in x?x.value:x;
const numeric=x=>{const v=leaf(x);return v!==null&&v!==undefined&&v!==''&&typeof v!=='boolean'&&finite(Number(v))?Number(v):undefined;};
const scaleFor=u=>({mm:1,cm:10,m:1000,in:25.4,inch:25.4,ft:304.8})[String(u??'mm').toLowerCase()];
const restraintKeys=['x','y','z','rx','ry','rz'];
const isAnchor=n=>String(n?.restraint??n?.type??'').toUpperCase()==='ANCHOR';
const explicitRestraint=n=>({...isAnchor(n)?Object.fromEntries(restraintKeys.map(k=>[k,true])):{},...n?.meta?.sketcherSupport?.restraint,...(typeof n?.restraint==='object'?n.restraint:{})});
function adaptGraph(source,defaults){
 const scale=scaleFor(source.units?.coordinates??source.unit);
 const warnings=[],errors=[],nodes=new Map(),segments=[],junctions=[],anchorAliases={},componentMembers={},supportNodes={},segmentPorts={},unresolvedConnections=[],ownerSpecs=new Map();
 const result=()=>({unit:'mm',nodes:[...nodes.values()],segments,junctions,sourceNodeMap:{...anchorAliases},adapterMapping:{anchorAliases,componentMembers,supportNodes,segmentPorts,unresolvedConnections},warnings,errors});
 if(!scale){errors.push('Unsupported coordinate unit '+source.units?.coordinates);return result();}
 const comp=new Map(source.components.map(c=>[c.id,c])),anchor=new Map(),ports=new Map((source.ports??[]).map(p=>[p.id,p]));
 for(const a of source.anchors??[]){const p=xyz(a.point);if(vec(p))anchor.set(a.id,{...a,p:p.map(v=>v*scale)});else errors.push('Invalid anchor coordinates: '+a.id);}
 const parent=new Map([...anchor.keys()].map(k=>[k,k]));
 const requestedTolerance=defaults.connectionToleranceMm??source.adapter?.connectivity?.toleranceMm??source.connectionToleranceMm;
 const tolerance=finite(requestedTolerance)&&requestedTolerance>=0?requestedTolerance:0;
 if(requestedTolerance!=null&&tolerance!==requestedTolerance)warnings.push('Invalid connection tolerance; exact coincidence only.');
 const clusters=new Map([...anchor.keys()].map(k=>[k,[k]]));
 function root(k){if(!parent.has(k))return null;let r=k;while(parent.get(r)!==r)r=parent.get(r);while(parent.get(k)!==k){const n=parent.get(k);parent.set(k,r);k=n;}return r;}
 const connect=(a,b)=>{let x=root(a),y=root(b);if(x===null||y===null){errors.push('Missing connected anchor: '+a+' / '+b);return;}if(x===y)return;
  const xs=clusters.get(x),ys=clusters.get(y),gap=Math.max(...xs.flatMap(i=>ys.map(j=>dist(anchor.get(i).p,anchor.get(j).p))));
  if(gap>tolerance){unresolvedConnections.push({anchorIds:[a,b],gapMm:dist(anchor.get(a).p,anchor.get(b).p),clusterGapMm:gap,toleranceMm:tolerance});warnings.push('Connected ports '+a+' / '+b+' exceed physical tolerance; native coordinates kept distinct.');return;}
  if(x.localeCompare(y)>0)[x,y]=[y,x];parent.set(y,x);clusters.set(x,[...xs,...ys]);clusters.delete(y);
 };
 // Only declared reciprocal connections are joined; coincident unconnected terminals stay separate.
 for(const p of [...ports.values()].sort((a,b)=>String(a.id).localeCompare(String(b.id)))){const q=ports.get(p.connectsTo);if(!q){if(p.connectsTo&&!['ENDPOINT','TERMINAL'].includes(p.connectsTo))warnings.push('Connected port not found: '+p.id+' → '+p.connectsTo);continue;}
  if(q.connectsTo!==p.id){warnings.push('Nonreciprocal port connection ignored: '+p.id);continue;}
  if(String(p.id).localeCompare(String(q.id))<0)connect(p.anchorId,q.anchorId);
 }
 const groups=new Map();
 for(const a of anchor.values()){const id=root(a.id);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(a);anchorAliases[a.id]=id;}
 function addNode(id,p,meta={}){if(!nodes.has(id))nodes.set(id,{id,x:p[0],y:p[1],z:p[2],restraint:'FREE',meta});return nodes.get(id);}
 function useAnchor(id){const key=anchorAliases[id],group=groups.get(key);if(!group?.length)return null;
  const p=anchor.get(key).p,maxGap=Math.max(...group.map(a=>dist(p,a.p)));
  if(maxGap>0)warnings.push('Connected anchor coordinates reconciled to '+key+'; maximum shift '+maxGap+' mm.');
  if(nodes.has(key))return nodes.get(key);
  const n=addNode(key,p,{sourceAnchorIds:group.map(a=>a.id).sort(),sourceAnchorPointsMm:Object.fromEntries(group.map(a=>[a.id,[...a.p]]))});
  for(const a of group.sort((x,y)=>String(x.id).localeCompare(String(y.id))))addBoundaryOwner(n,{id:a.id,kind:'ANCHOR',restraint:explicitRestraint(a),springs:a.meta?.springs,movement:a.meta?.movement,loads:a.meta?.loads,massKg:a.meta?.massKg,contacts:a.meta?.contacts??(a.meta?.contact?[a.meta.contact]:undefined)},warnings);
  return n;
 }
 function properties(c,seg){
  const d=c.derived?.dimensions??{},n=c.normalized??{},o=defaults.componentOverrides?.[c.id]??{},m={...c.meta,...seg.meta,...o.meta},pipe=n.nps!=null&&String(n.schedule??'').trim()?resolveCatalogPipe(n.nps,n.schedule,defaults.assets??defaults):{missing:true};
  const od=numeric(o.odMm??o.meta?.od_mm??m.od_mm??d.odMm??d.largeEndOdMm??seg.diameter)??(!pipe.missing?pipe.odMm:defaults.odMm);
  const wall=numeric(o.wallMm??o.meta?.wall_mm??m.wall_mm??d.wallMm??seg.thickness)??(!pipe.missing?pipe.wallMm:defaults.wallMm);
  const branchPorts=(source.ports??[]).filter(p=>p.componentId===c.id&&String(p.role).includes('BRANCH'));
  const isBranch=seg.type!=='TEE_MAIN_RUN'&&['TEE','OLET','WELDOLET','SOCKOLET'].includes(String(c.type).toUpperCase())&&branchPorts.some(p=>[seg.startAnchorId,seg.endAnchorId].includes(p.anchorId));
  const branchCatalog=isBranch&&n.branchNps!=null&&String(n.branchSchedule??'').trim()?resolveCatalogPipe(n.branchNps,n.branchSchedule,defaults.assets??defaults):{missing:true};
  const sectionOd=isBranch?(numeric(o.branchOdMm??m.branchOdMm??d.branchOdMm??seg.diameter)??(!branchCatalog.missing?branchCatalog.odMm:undefined)):od;
  const sectionWall=isBranch?(numeric(o.branchWallMm??m.branchWallMm??d.branchWallMm??seg.thickness)??(!branchCatalog.missing?branchCatalog.wallMm:undefined)):wall;
  const sourceData=c.derived?.pipeData??{};
  const segmentOwned=['massKg','massKgPerM','catalogRowId'].some(k=>Object.hasOwn(seg.meta??{},k)),massOwnerId=segmentOwned?'segment:'+seg.id:'component:'+c.id;
  const meta={...m,sourceComponentId:c.id,sourceSegmentId:seg.id,massOwnerId,sourceAnchorIds:[seg.startAnchorId,seg.endAnchorId],catalogBasis:sourceData,sourcePipeId:isBranch?(branchCatalog.missing?null:branchCatalog.sourceId??null):(pipe.missing?null:pipe.sourceId??null),dimensionProvenance:c.derived?.dimensionProvenance??{},od_mm:sectionOd,wall_mm:sectionWall,...(isBranch?{branch:true,useCatalogSection:false}:{})};
  if(meta.pipe)meta.pipe={...meta.pipe,od_mm:sectionOd,wall_mm:sectionWall};
  const weight=numeric(d.weightKg);
  if(weight!==undefined&&weight>=0&&meta.massKg==null){meta.massKg=weight;meta.massSource=sourceData.source??('AdapterGraph:'+c.id+':derived.dimensions.weightKg');meta.massBasis=sourceData.source?'ENRICHED_SOURCE':'IMPORTED_UNVERIFIED';if(!sourceData.source)warnings.push(c.id+': imported dry mass retained, original source provenance unavailable.');}
  if(meta.densityKgM3==null&&numeric(d.materialDensityKgM3)!==undefined)meta.densityKgM3=numeric(d.materialDensityKgM3);
  const type=String(c.type??'PIPE').toUpperCase();
  if(type==='REDUCER'){meta.outletOdMm=numeric(o.outletOdMm??meta.outletOdMm??d.outletOdMm??d.smallEndOdMm);meta.outletWallMm=numeric(o.outletWallMm??meta.outletWallMm??d.outletWallMm??d.smallEndWallMm);}
  const material=o.material??c.normalized?.material??c.rawAttributes?.material??defaults.material;
  if(!material)warnings.push(c.id+': material not supplied; existing frame family screening basis applies unless overridden.');
  if(!(sectionOd>0&&sectionWall>0&&2*sectionWall<sectionOd)&&meta.rigid!==true&&type!=='RIGID')warnings.push(c.id+': pipe section unavailable; supply exact catalog or section dimensions.');
  if(!ownerSpecs.has(massOwnerId))ownerSpecs.set(massOwnerId,Object.fromEntries(['massKg','massKgPerM','catalogRowId','catalogWeightKey','massBasis','massSource','massSourceRow','massWeightKey'].filter(k=>meta[k]!=null).map(k=>[k,meta[k]])));
  return {type,material,diameter:sectionOd,thickness:sectionWall,meta};
 }
 const supportBySegment=new Map();
 for(const s of source.supports??[]){const candidates=s.hostCandidates??[];if(candidates.length!==1){warnings.push(s.id+': no unique support host; retained as unattached.');continue;}
  const h=candidates[0];if(!supportBySegment.has(h.segmentId))supportBySegment.set(h.segmentId,[]);supportBySegment.get(h.segmentId).push({s,h});}
 function addMember(id,a,b,props){if(!a||!b||a.id===b.id||dist([a.x,a.y,a.z],[b.x,b.y,b.z])<1e-9){errors.push('Invalid member endpoints: '+id);return;}
  if(segments.some(s=>s.id===id)){errors.push('Duplicate member: '+id);return;}
  segments.push({id,startNodeId:a.id,endNodeId:b.id,...props});(componentMembers[props.meta.sourceComponentId]??=[]).push(id);}
 const sorted=[...source.segments].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 for(const seg of sorted){
  if(seg.type==='SUPPORT_ASSOCIATION')continue;
  const c=comp.get(seg.componentId);if(!c){errors.push('Missing component '+seg.componentId);continue;}
  const a=useAnchor(seg.startAnchorId),b=useAnchor(seg.endAnchorId);if(!a||!b){errors.push('Missing endpoint anchor on '+seg.id);continue;}
  const pa=[a.x,a.y,a.z],pb=[b.x,b.y,b.z],L=dist(pa,pb),d=sub(pb,pa);
  if(!(L>0)){errors.push('Zero-length member '+seg.id);continue;}
  const props=properties(c,seg),cuts=[{t:0,node:a},{t:1,node:b}];
  props.meta.sourceStartNodeId=a.id;props.meta.sourceEndNodeId=b.id;
  if(['ELBOW','BEND','ARC'].includes(props.type)){
   const dim=c.derived?.dimensions??{},o=defaults.componentOverrides?.[c.id]??{},cp=(c.anchorIds??[]).map(id=>anchor.get(id)).find(a=>a?.role==='CP'),given=props.meta.arc??{};
   if(props.type==='ARC')props.type='BEND';
   const derived=canonicalImportedArc(pa,pb,{center:given.centerMm??o.arcCenterMm??dim.arcCenterMm,intersection:cp?.p,radius:numeric(dim.centerlineRadiusMm),normal:given.normal,sweep:given.sweepRad,tolerance:defaults.arcGeometryToleranceMm??source.arcGeometryToleranceMm});
   if(derived)props.meta.arc=derived;
   else if(!given.normal||!finite(given.sweepRad)){delete props.meta.arc;warnings.push(c.id+': bend plane/radius unresolved; chord retained with warning.');}
  }
  const arc=props.meta.arc;let at=t=>lerp(pa,pb,t),stationLength=L;
  if(arc&&vec(arc.centerMm)&&vec(arc.normal)&&Math.hypot(...arc.normal)>0&&finite(arc.sweepRad)){
   const axis=arc.normal.map(v=>v/Math.hypot(...arc.normal)),u=sub(pa,arc.centerMm),v=[axis[1]*u[2]-axis[2]*u[1],axis[2]*u[0]-axis[0]*u[2],axis[0]*u[1]-axis[1]*u[0]];
   at=t=>arc.centerMm.map((q,i)=>q+u[i]*Math.cos(t*arc.sweepRad)+v[i]*Math.sin(t*arc.sweepRad));stationLength=Math.hypot(...u)*Math.abs(arc.sweepRad);props.meta.physicalLengthMm=stationLength;
  }
  const findCut=t=>{const old=cuts.find(x=>Math.abs(x.t-t)*stationLength<1e-6);if(old)return old.node;const n=addNode(seg.id+':station:'+t.toPrecision(12),at(t),{sourceSegmentId:seg.id,stationMm:t*stationLength});cuts.push({t,node:n});return n;};
  if(['TEE','OLET','WELDOLET','SOCKOLET'].includes(props.type)&&seg.type==='TEE_MAIN_RUN'){
   const branches=(source.ports??[]).filter(p=>p.componentId===c.id&&String(p.role).includes('BRANCH'));
   for(const p of branches){const bn=useAnchor(p.anchorId);if(!bn)continue;
    const bp=[bn.x,bn.y,bn.z],cp=(c.anchorIds??[]).map(id=>anchor.get(id)).find(x=>x?.role==='CP'),projectedT=dot(sub(bp,pa),d)/(L*L),cpT=cp?dot(sub(cp.p,pa),d)/(L*L):null;
    const cpOnRun=cp&&cpT>0&&cpT<1&&dist(cp.p,lerp(pa,pb,cpT))<=Math.max(tolerance,64*Number.EPSILON*L);
    const t=cpOnRun?cpT:projectedT;if(cp&&!cpOnRun)warnings.push(c.id+': explicit branch centre is not on run; perpendicular projection retained with warning.');
    if(!(t>0&&t<1)){errors.push(c.id+': branch projection outside tee run; explicit junction required.');continue;}
    const explicit=(source.segments??[]).find(x=>x.id!==seg.id&&x.componentId===c.id&&[x.startAnchorId,x.endAnchorId].includes(p.anchorId));
    const explicitHost=explicit&&useAnchor(explicit.startAnchorId===p.anchorId?explicit.endAnchorId:explicit.startAnchorId);
    const hostPoint=explicitHost&&[explicitHost.x,explicitHost.y,explicitHost.z],hostT=hostPoint?dot(sub(hostPoint,pa),d)/(L*L):null;
    if(explicit){if(hostT>0&&hostT<1&&dist(hostPoint,lerp(pa,pb,hostT))<=Math.max(tolerance,64*Number.EPSILON*L)){const prior=cuts.find(x=>Math.abs(x.t-hostT)*stationLength<1e-6);if(!prior)cuts.push({t:hostT,node:explicitHost});else if(prior.node.id!==explicitHost.id)warnings.push(c.id+': coincident explicit branch hosts have distinct IDs; connection requires reconciliation.');}else warnings.push(c.id+': explicit branch host is not on run; native branch kept distinct.');continue;}
    const junction=findCut(t),o=defaults.componentOverrides?.[c.id]??{},n=c.normalized??{},catalog=n.branchNps!=null&&String(n.branchSchedule??'').trim()?resolveCatalogPipe(n.branchNps,n.branchSchedule,defaults.assets??defaults):{missing:true},branchOd=numeric(o.branchOdMm??props.meta.branchOdMm??c.derived?.dimensions?.branchOdMm)??(!catalog.missing?catalog.odMm:undefined),branchWall=numeric(o.branchWallMm??props.meta.branchWallMm??c.derived?.dimensions?.branchWallMm)??(!catalog.missing?catalog.wallMm:undefined);
    if(!(branchOd>0&&branchWall>0))warnings.push(c.id+': branch section not supplied; no run-size substitution.');
    let branchStart=junction;
    const compliance=props.meta.branchJunction;
    if(compliance){const id=seg.id+':junction:'+p.id;branchStart=addNode(id+':branch-side',[junction.x,junction.y,junction.z],{sourceComponentId:c.id});junctions.push({...compliance,id,startNodeId:junction.id,endNodeId:branchStart.id,axis:compliance.axis??sub(bp,[junction.x,junction.y,junction.z]),planeNormal:compliance.planeNormal});}
    addMember(seg.id+':branch:'+p.id,branchStart,bn,{...props,diameter:branchOd,thickness:branchWall,meta:{...props.meta,od_mm:branchOd,wall_mm:branchWall,pipe:undefined,massKg:undefined,branch:true,arc:undefined,physicalLengthMm:undefined,useCatalogSection:false,sourcePipeId:catalog.missing?null:catalog.sourceId??null}});
    warnings.push(c.id+': tee junction projected to run centreline; '+(compliance?'supplied joint stiffness used; local stress requires sourced influence coefficients.':'local junction compliance and stress not represented.'));
   }
  }
  for(const {s,h} of supportBySegment.get(seg.id)??[]){
   const station=numeric(h.stationMm);
   if(station===undefined||station< -1e-6||station>stationLength+1e-6){warnings.push(s.id+': invalid host station; support not applied.');continue;}
   const n=findCut(clamp(station/stationLength));supportNodes[s.id]=n.id;
   const o=defaults.supportOverrides?.[s.id]??{},r=o.restraint??s.restraint??{},springs=o.springs??s.springs,contact=o.contact??s.contact,contacts=o.contacts??s.contacts??(contact?[contact]:undefined);
   n.meta.supportIds=[...new Set([...(n.meta.supportIds??[]),s.id])].sort();
   addBoundaryOwner(n,{id:s.id,kind:'SUPPORT',restraint:r,springs,movement:o.movement??s.movement,contacts},warnings);
   if(!Object.values(r).some(Boolean)&&!springs&&!contacts)warnings.push(s.id+': geometric attachment retained; restraint directions not provided.');
  }
  cuts.sort((a,b)=>a.t-b.t);
  const childIds=[];
  for(let i=1;i<cuts.length;i++){const x=cuts[i-1],y=cuts[i],id=cuts.length===2?seg.id:seg.id+':part:'+i;
   addMember(id,x.node,y.node,cuts.length===2?props:partitionMember(props,x.t,y.t));childIds.push(id);
  }
  segmentPorts[seg.id]={START:childIds[0],END:childIds.at(-1)};
 }
 const groupsByOwner=new Map();
 for(const s of segments){const id=s.meta.massOwnerId;if(!groupsByOwner.has(id))groupsByOwner.set(id,[]);groupsByOwner.get(id).push(s);}
 for(const [id,members] of groupsByOwner)if(members.length>1){const spec=ownerSpecs.get(id)??{};for(const s of members){s.meta={...s.meta,massOwnerSpec:{...spec}};delete s.meta.massKg;delete s.meta.massKgPerM;}}
 return result();
}
export function graphToCanonicalGeometry(source={},defaults={}){
 if(source?.unit==='mm'&&Array.isArray(source.nodes)&&Array.isArray(source.segments))return source;
 if(Array.isArray(source?.components)&&Array.isArray(source?.segments))return adaptGraph(source,defaults);
 if(source?.nodes&&Array.isArray(source.segments)){
  const scale=scaleFor(source.unit),warnings=[],errors=[];
  if(!scale)return {unit:'mm',nodes:[],segments:[],errors:['Unsupported coordinate unit: '+source.unit],warnings};
  const entries=Array.isArray(source.nodes)?source.nodes.map(n=>[n.id,n]):Object.entries(source.nodes);
  const nodes=entries.map(([id,n])=>{const p=xyz(n.pos??n);if(!vec(p))errors.push('Invalid node coordinates: '+id);
   return {id,x:p[0]*scale,y:p[1]*scale,z:p[2]*scale,restraint:isAnchor(n)?'ANCHOR':String(n.restraint??n.type??'FREE').toUpperCase(),meta:{...n.meta,...(typeof n.restraint==='object'?{sketcherSupport:{...n.meta?.sketcherSupport,restraint:n.restraint}}:{})}};});
  const segments=source.segments.map(s=>({...s,startNodeId:s.startNodeId??s.startNode,endNodeId:s.endNodeId??s.endNode,type:s.type??s.compType??'PIPE',material:s.material??defaults.material,diameter:s.diameter??(s.od_in!=null?s.od_in*25.4:defaults.odMm),thickness:s.thickness??(s.wt_in!=null?s.wt_in*25.4:defaults.wallMm),meta:{...s.meta,od_mm:s.meta?.od_mm??(s.od_in!=null?s.od_in*25.4:defaults.odMm),wall_mm:s.meta?.wall_mm??(s.wt_in!=null?s.wt_in*25.4:defaults.wallMm)}}));
  return {unit:'mm',nodes,segments,warnings,errors};
 }
 return {unit:'mm',nodes:[],segments:[],errors:['Unsupported geometry source.'],warnings:[]};
}
