// CII14 converter's explicitly BLOCKED geometry-review files. Preserve
// declared station identities and every exact physical source span, not
// component-role proximity reconstruction. Never promote to solver input.
import {readUxmlAxes} from './uxmlAxes.js';
import {readUxmlSupportEvidence} from './uxmlSupportEvidence.js';
import {uxmlProcessProperties} from './uxmlProcess.js';
import {interpretCiiRigidSegment} from './isoLegacySourceRigid.js';
export const CII14_REVIEW_HOLD='CII14 source explicitly declares geometry review only / analysis release BLOCKED. Obtain a reviewed analysis-ready source before solving.';
const finite=Number.isFinite,need=(v,m)=>{if(!v)throw Error('CII14 geometry review: '+m);};
export function isCii14Review(g){return (g?.header?.purpose==='geometry-review-only'||g?.header?.analysisRelease==='BLOCKED')&&g.header.axes?.source?.format==='CII 14'&&g.adapter?.name==='cii-to-uxml';}
const index=(rows,kind)=>{const m=new Map();for(const x of rows??[]){need(typeof x.id==='string'&&x.id&&!m.has(x.id),'duplicate or invalid '+kind+' id');m.set(x.id,x);}return m;};
const kinds={PIPE_AXIS:'PIPE',RIGID_AXIS:'RIGID',FLANGE_AXIS:'FLANGE',VALVE_AXIS:'VALVE',REDUCER_AXIS:'REDUCER',OLET_BRANCH:'OLET',TEE_MAIN_RUN:'TEE',TEE_BRANCH:'TEE'};
const validId=x=>typeof x==='string'&&/^(?:tap:)?[1-9]\d*$/.test(x);
const pnt=a=>{const p=a?.point;return p&&[p.x,p.y,p.z].every(finite)?[p.x,p.y,p.z]:null;};
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
export function readCii14GeometryReview(g){
 if(!isCii14Review(g))return null;
 need(g.units?.coordinates==='MM'&&g.units?.length==='MM'&&g.header.axes?.stored?.up==='+Z','explicit Z-up mm coordinates required');
 const a=index(g.anchors,'anchor'),c=index(g.components,'component'),e=index(g.segments,'segment'),nodes=new Map(),anchors=new Map(),segments=[],sourceRestraints=[],pointRecordNodes=new Map(),notes=[CII14_REVIEW_HOLD],coordinateDisagreements=[];
 const stationKey=id=>{const r=a.get(id),p=pnt(r),sid=r?.meta?.ciiStationId;
  need(p&&validId(sid)&&c.get(r.componentId)?.rawAttributes?.SOURCE==='cii-to-uxml','missing explicit CII station identity '+id);
  // Match original Iso Draw's station-specific 0.5 mm display bucket,
  // never join coincident but different station IDs or different buckets.
  return {key:sid+':'+p.map(v=>Math.round(v*2)/2).join(','),sid,p};};
 const getNode=id=>{const {key,sid,p}=stationKey(id);let n=nodes.get(key);
  if(!n){n={id:'N:CII:'+key,x:p[0],y:p[1],z:p[2],restraint:'FREE',meta:{sketcherType:'free',sourceNodeId:sid,sourceTopology:'CII14_REVIEW_STATION_ID',sourceAnchorIds:[]}};nodes.set(key,n);}
  if(!n.meta.sourceAnchorIds.includes(id)){const d=dist(p,[n.x,n.y,n.z]);n.meta.sourceAnchorIds.push(id);if(d>1e-9)coordinateDisagreements.push({anchorId:id,station:sid,distanceMm:d});}
  anchors.set(id,n);return n;};
 for(const s of e.values()){
  if(s.type==='SUPPORT_ASSOCIATION')continue;
  const owner=c.get(s.componentId),kind=kinds[s.type];
  need(owner&&kind&&owner.segmentIds?.includes(s.id),'unknown or unrepresented source physical span '+s.id);
  const p=a.get(s.startAnchorId),q=a.get(s.endAnchorId);
  need(p&&q&&p.componentId===owner.id&&q.componentId===owner.id&&owner.anchorIds?.includes(p.id)&&owner.anchorIds?.includes(q.id),'inconsistent span ownership '+s.id);
  const n=getNode(p.id),m=getNode(q.id),length=dist([n.x,n.y,n.z],[m.x,m.y,m.z]);
  need(n.id!==m.id&&length>1e-6,'zero-length or duplicate station span '+s.id);
  const attrs=owner.rawAttributes??{},geom=owner.derived?.engineeringGeometry??{},od=geom.odMm??attrs['OUTSIDE-DIAMETER'],wall=geom.wallThicknessMm??attrs['WALL-THICKNESS'];
  const valid=[od,wall].every(finite)&&wall>0&&od>2*wall,section={od_mm:valid?od:null,wall_mm:valid?wall:null};
  const proc=uxmlProcessProperties(owner,false,undefined,undefined,g.units).properties;
  const rigid=interpretCiiRigidSegment(g,owner,s,length);
  const body=rigid?.type==='RIGID'?{calc3dRigid:true,componentWeight_kg:rigid.meta.massKg,massBasis:'CII_RIGID_WEIGHT_N',component:{weightIncludesBody:true,componentWeight_kg:rigid.meta.massKg}}:{};
  segments.push({id:s.id,type:kind,startNodeId:n.id,endNodeId:m.id,diameter:finite(owner.bore)&&owner.bore>0?owner.bore:null,thickness:section.wall_mm,material:attrs.MATERIAL??undefined,sourceComponentId:owner.id,meta:{...proc,...section,...body,source:'uxml',sourceRecordId:owner.id,sourceSegmentId:s.id,sourceAnchorIds:[p.id,q.id],componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',ciiReviewGeometry:true,...(rigid?.meta?.sourceRigidReview?{sourceRigidReview:rigid.meta.sourceRigidReview}:{})}});
 }
 // Keep exact support law evidence at the declared station without assigning
 // an analytical restraint. Multiple declarations remain separate records.
 for(const s of g.supports??[]){
  const owner=c.get(s.componentId);need(owner,'missing source support component '+s.id);
  const {key}=stationKey(s.supportAnchorId),n=nodes.get(key),ev=readUxmlSupportEvidence(owner,s);
  sourceRestraints.push({...ev,nodeId:n?.id??null});
  if(n){(n.meta.uxmlSupportRecords??=[]).push(ev);(n.meta.supportComponentUids??=[]).push(owner.id);}
  else notes.push('Source support '+owner.id+' is not at an exact represented station; retained for review.');
 }
 // Point elbow and junction records are not analytical arcs or tee arms.
 // Retain their actual source owner identity and declared control points.
 for(const owner of c.values()){
  if((owner.segmentIds??[]).some(id=>e.get(id)?.type!=='SUPPORT_ASSOCIATION')||!['ELBOW','BEND','TEE'].includes(owner.type))continue;
  const at=(owner.anchorIds??[]).map(id=>a.get(id)).find(x=>x?.role==='CP');if(!at||!validId(at.meta?.ciiStationId))continue;
  const n=nodes.get(stationKey(at.id).key);if(!n)continue;
  pointRecordNodes.set(owner.id,n.id);
  (n.meta.ciiPointFittings??=[]).push({id:owner.id,type:owner.type,anchorIds:[...(owner.anchorIds??[])]});
  if(owner.type==='ELBOW'||owner.type==='BEND'){const ep=(owner.anchorIds??[]).map(id=>a.get(id)),p1=pnt(ep.find(x=>x?.role==='EP1')),p2=pnt(ep.find(x=>x?.role==='EP2'));if(p1&&p2)(n.meta.uxmlElbows??=[]).push({sourceId:owner.id,sourceAt:at.meta.ciiStationId,corner:pnt(at),tangents:[p1,p2]});}
 }
 const ns=[...nodes.values()];need(segments.length>0,'no explicit physical spans');
 if(coordinateDisagreements.length)notes.push(coordinateDisagreements.length+' same-station display bucket coordinate disagreements; original coordinates retained in source records.');
 const axes=readUxmlAxes(g);
 return {geometry:{schemaVersion:'canonical-geometry-v1',source:'uxml',unit:'mm',valid:true,nodes:ns,segments,diagnostics:[],summary:{components:c.size,nodeCount:ns.length,segmentCount:segments.length,supports:sourceRestraints.filter(x=>x.nodeId).length}},axes,sourceRestraints,pointRecordNodes,notes,cii14GeometryReview:{basis:'DECLARED_STATION_ID_AND_SOURCE_DISPLAY_BUCKET',analysisRelease:'BLOCKED',physicalSpans:segments.length,coordinateDisagreements}};
}
