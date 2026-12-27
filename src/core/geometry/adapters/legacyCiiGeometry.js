// ISO05C: limited direct anchor/segment projection for actual CII legacy rigid
// UXML, whose topology is explicit by anchor IDs even when EP roles are absent.
// Never repair by proximity nor infer a body material or shell/beam authority.
import {interpretCiiRigidSegment} from './isoLegacySourceRigid.js';
import {uxmlProcessProperties} from './uxmlProcess.js';
import {readUxmlAxes} from './uxmlAxes.js';
export const isLegacyMarker=c=>c?.rawAttributes?.SOURCE==='cii-to-uxml'&&String(c.rawAttributes['CII-ELEMENT-TYPE']).toUpperCase()==='RIGID';
const finite=Number.isFinite,point=a=>a?.point&&[a.point.x,a.point.y,a.point.z].every(finite)?[a.point.x,a.point.y,a.point.z]:null;
const fail=m=>{throw Error('Legacy CII source: '+m);};
const index=(rows,kind)=>{const m=new Map();for(const r of rows){if(typeof r.id!=='string'||!r.id||m.has(r.id))fail('duplicate or missing '+kind+' ID');m.set(r.id,r);}return m;};
const explicitSection=c=>{const g=c.derived?.engineeringGeometry??{},a=c.rawAttributes??{},od=g.odMm??a['OUTSIDE-DIAMETER'],wall=g.wallThicknessMm??a['WALL-THICKNESS'];return [od,wall].every(finite)&&wall>0&&od>2*wall?{od_mm:od,wall_mm:wall}:null;};
export function legacyCiiGeometry(g){
 if(!g.components.some(isLegacyMarker))return null;
 // Additional support/port/fitting topology uses the existing source adapter;
 // unresolved CII bodies are marked for mandatory review, not silently lost.
 if(g.supports?.length||g.ports?.length||g.components.some(c=>c.type!=='PIPE'&&!isLegacyMarker(c)))return null;
 if(g.units?.coordinates!=='MM'||g.units?.length!=='MM')fail('explicit mm coordinates and length required.');
 const components=index(g.components,'component'),anchors=index(g.anchors,'anchor'),segments=index(g.segments,'segment');
 if(g.components.length!==g.segments.length||g.segments.length>5000)fail('one exact source segment per bounded component required.');
 const owned=new Map();for(const e of segments.values()){if(!components.has(e.componentId)||owned.has(e.componentId))fail('unknown or duplicate segment ownership');owned.set(e.componentId,e);}
 const nodes=new Map(),output=[],receipts=[];
 const node=id=>{if(nodes.has(id))return nodes.get(id);const a=anchors.get(id),p=point(a);if(!p)fail('missing exact anchor '+id);
  if(a.restraint!=null&&a.restraint!==''&&!['ANCHOR','FREE'].includes(a.restraint))fail('unsupported direct anchor restraint '+id);
  const fixed=a.restraint==='ANCHOR',n={id:'N:'+id,x:p[0],y:p[1],z:p[2],restraint:fixed?'ANCHOR':'FREE',meta:{sketcherType:fixed?'anchor':'free',sourceAnchorId:id,legacyCiiAnchorEvidence:a.restraint??null,...(fixed?{sketcherSupport:{supportType:'anchor',restraint:{x:true,y:true,z:true,rx:true,ry:true,rz:true}}}:{})}};nodes.set(id,n);return n;};
 for(const c of components.values()){
  const e=owned.get(c.id);if(!e||c.segmentIds?.length!==1||c.segmentIds[0]!==e.id||e.startAnchorId===e.endAnchorId||!c.anchorIds?.includes(e.startAnchorId)||!c.anchorIds?.includes(e.endAnchorId))fail(c.id+': exact source endpoint/ownership mismatch.');
  const a=node(e.startAnchorId),b=node(e.endAnchorId),length=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),section=explicitSection(c);
  if(!section||!(length>0))fail(c.id+': explicit valid hollow section and nonzero length required.');
  let rigid=null;if(isLegacyMarker(c)){rigid=interpretCiiRigidSegment(g,c,e,length);if(rigid?.type!=='RIGID')fail(c.id+': '+(rigid?.meta?.sourceRigidReview??'unverified CII rigid'));}else if(e.type!=='PIPE_AXIS')fail(c.id+': PIPE_AXIS required.');
  const type=rigid?'RIGID':'PIPE',proc=uxmlProcessProperties(c,false,undefined,undefined,g.units).properties;
  const body=rigid?{calc3dRigid:true,componentWeight_kg:rigid.meta.massKg,weight_kg:rigid.meta.massKg,component:{weightIncludesBody:true,componentWeight_kg:rigid.meta.massKg},massBasis:'CII_RIGID_WEIGHT_N',componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',sourceRigidWitness:{recordId:c.id,segmentId:e.id,anchorIds:[e.startAnchorId,e.endAnchorId],weightN:c.rawAttributes['CII-RIGID-WEIGHT-N'],massKg:rigid.meta.massKg,lengthMm:length}}:{};
  output.push({id:c.id,type,startNodeId:a.id,endNodeId:b.id,diameter:finite(c.bore)&&c.bore>0?c.bore:null,thickness:section.wall_mm,material:c.rawAttributes?.MATERIAL??undefined,sourceComponentId:c.id,meta:{...section,source:'uxml',sourceRecordId:c.id,sourceSegmentId:e.id,...proc,...body}});
  if(rigid)receipts.push(body.sourceRigidWitness);
 }
 const ns=[...nodes.values()];if(ns.length!==anchors.size)fail('unrepresented source anchors; broader source topology requires review.');
 const axes=readUxmlAxes(g);return {geometry:{schemaVersion:'canonical-geometry-v1',source:'uxml',unit:'mm',valid:true,nodes:ns,segments:output,diagnostics:[],summary:{components:components.size,nodeCount:ns.length,segmentCount:output.length,supports:ns.filter(n=>n.restraint==='ANCHOR').length}},axes,sourceRestraints:[],notes:[...(axes.warning?[axes.warning]:[]),'Legacy CII direct anchor identity and explicit verified body weight preserved; body mechanics and missing material remain HOLD.'],legacyCiiProjection:{basis:'DIRECT_SOURCE_ANCHOR_IDS_GEOMETRY_ONLY',receipts}};
}
