import {decodeCii14NativeReducers} from './cii14NativeReducerReview.js';
import {decodeCii14NativeBends} from './cii14NativeBendReview.js';
import {decodeCii14NativeRigids} from './cii14NativeRigidReview.js';
import {decodeCii14NativeMemberInputs} from './cii14MemberInputReview.js';
// Read-only CII14 neutral evidence. Verify the source envelope exactly as
// serialized by the converter, not a normalized working model. Integrity is
// not authorship/engineering release. No source payload is emitted by this API.
const marker='  <Sources>\n',prefix='    <Item data="{&quot;kind&quot;:&quot;cii14-source-v1&quot;,&quot;payload&quot;:&quot;',suffix='&quot;}"/>\n';
const enc=new TextEncoder(),finite=Number.isFinite;
const hashBytes=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
const b64=bytes=>btoa(String.fromCharCode(...bytes)),hex=bytes=>[...bytes].map(v=>v.toString(16).padStart(2,'0')).join('');
const requireIt=(ok,message)=>{if(!ok)throw Error(message);};
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?$/;
function fields(line,count){
 const raw=Array.from({length:count},(_,i)=>(line??'').slice(2+13*i,2+13*(i+1)).trim());
 requireIt(raw.every(x=>numeric.test(x)),'Missing or nonnumeric fixed-width native field.');
 const values=raw.map(x=>Number(x.replace(/[Dd]/,'E')));requireIt(values.every(finite),'Nonfinite native field.');return {raw,values};
}
function sections(text){
 const out=new Map(),lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);let current=null;
 for(const [index,line] of lines.entries()){
  if(line.startsWith('#$')){const name=line.slice(2).trim();requireIt(name&&!out.has(name),'Nonunique native neutral section '+name);current={line:index+1,rows:[]};out.set(name,current);}
  else if(current)current.rows.push(line);
 }
 // A single terminal line separator is not an empty record.
 const last=[...out.values()].at(-1);if(last?.rows.at(-1)==='')last.rows.pop();
 return out;
}
// Known, independently mapped source types only. A raw overloaded field for
// an unsupported restraint is never labelled a friction coefficient or gap.
const known={1:'ANCHOR',8:'GUIDE',9:'LINESTOP',14:'REST'};
// Native translator enumeration cross-checked against AVEVA TM-1503 §11.3
// and Hexagon Applications Guide (bilinear K1/K2/Fy field semantics).
// This identifies declared laws; it is not qualification of the solver.
const translationalTypes={2:'X',3:'Y',4:'Z',13:'+X',14:'+Y',15:'+Z',16:'-X',17:'-Y',18:'-Z'};
const bilinearTypes={36:'X2',37:'Y2',38:'Z2',42:'+X2',43:'+Y2',44:'+Z2',45:'-X2',46:'-Y2',47:'-Z2'};
const labelOf=x=>(x??'').trim().replace(/[.\s]/g,'').toUpperCase();
function stiffnessUnits(u,forceFactor){
 try{
  const x=fields(u.rows[2],6).values[1],label=labelOf(u.rows[19]);
  if(label==='N/CM'&&Math.abs(x-forceFactor/2.54)<.001)return {label:'N/cm',toNPerMm:.1};
  if(label==='N/MM'&&Math.abs(x-forceFactor/25.4)<.0001)return {label:'N/mm',toNPerMm:1};
 }catch{/* no guessed unit */}
 return null;
}
function auxReview(fn){try{return {status:'NATIVE_FIELDS_REVIEWED',...fn()};}catch(e){return {status:'HOLD',message:String(e.message??e),rows:[]};}}
// The pinned v14 converter reads ELEMENTS row 13, field 4 as the
// RESTRANT section pointer. Keep this independent of station/host matching.
function nativeRestraintOwnership(s,elementCount,recordCount){
 return auxReview(()=>{
  const el=s.get('ELEMENTS');
  requireIt(el&&el.rows.length===15*elementCount,'Native restraint owner element layout disagrees with CONTROL.');
  const rows=[];
  for(let i=0;i<elementCount;i++){
   const record=fields(el.rows[15*i+12],6).values[3];
   requireIt(Number.isInteger(record)&&record>=0&&record<=recordCount,'Invalid native restraint block pointer.');
   if(record)rows.push({element:i+1,record,pointerLine:el.line+15*i+13});
  }
  return {rows,recordCount,authority:'NATIVE_ELEMENT_ROW13_FIELD4_RESTRANT_POINTER'};
 });
}
function nativeVectors(s,name,count,forceFactor){
 return auxReview(()=>{
  const sec=s.get(name);if(!count){requireIt(!sec||!sec.rows.length,'Unexpected native vector section contents.');return {rows:[],blocks:0};}
  requireIt(sec&&sec.rows.length===count*20,'Native vector section count disagrees with CONTROL.');
  const isForce=name==='FORCMNT',u=s.get('UNITS'),moment=fields(u.rows[0],6).values[3];
  if(isForce)requireIt(labelOf(u.rows[9])==='NM'&&Math.abs(moment-forceFactor*25.4/1000)<.0001,'Native moment unit not verified.');
  const rows=[];
  for(let i=0;i<count;i++)for(let j=0;j<2;j++){
   const k=i*20+j*10,node=fields(sec.rows[k],1).values[0],vectors=Array.from({length:9},(_,v)=>fields(sec.rows[k+1+v],6).values);
   requireIt(Number.isInteger(node)&&node>=0,'Invalid native vector node.');
   if(!node){requireIt(vectors.flat().every(x=>isForce?x===0:x===9999.99),'Empty vector slot contains defined value.');continue;}
   rows.push({id:name+':'+i+':'+j,node,line:sec.line+k+1,block:i+1,slot:j+1,rawVectors:vectors,vectorOrder:'SOURCE_ROWS_1_TO_9',componentOrder:isForce?'FX,FY,FZ,MX,MY,MZ':'DX,DY,DZ,RX,RY,RZ',
    // Displacement sentinel is unrestrained, never zero. Force/moment
    // components use native N/Nm, not Nmm until explicitly converted.
    vectors:vectors.map((v,index)=>({index:index+1,values:v.map((x,c)=>isForce?(c<3?x:x*1000):x===9999.99?null:x)}))});
  }
  return {rows,blocks:count,units:isForce?['N','Nmm']:['mm','deg'],authority:'NATIVE_ORDINALS_ONLY_NO_LOAD_COMBINATION'};
 });
}
function nativeMisc(s,c0,stiffness){
 return auxReview(()=>{
  const sec=s.get('MISCEL_1'),n=c0[0],nozzles=c0[1],h=c0[2],nmat=Math.ceil(n/6);
  requireIt(sec&&sec.rows.length>=nmat,'Native material array unavailable.');
  const materialRows=Array.from({length:nmat},(_,i)=>fields(sec.rows[i],Math.min(6,n-i*6)).values).flat();
  requireIt(materialRows.every(x=>Number.isInteger(x)&&x>=0),'Invalid native material identifier.');
  const materials=materialRows.map((id,i)=>({element:i+1,materialId:id,line:sec.line+Math.floor(i/6)+1}));
  const counts={};for(const id of materialRows)counts[id]=(counts[id]??0)+1;
  // The source archive contains either zero or one hanger and no nozzles.
  // Refuse a different layout instead of silently offsetting its records.
  const offset=nmat+4*nozzles;
  if(!h)return {materials,materialCounts:counts,hangers:[],hangerStatus:'NONE_DECLARED'};
  if(h!==1||nozzles!==0||sec.rows.length!==offset+12+4)return {materials,materialCounts:counts,hangers:[],hangerStatus:'HOLD_UNQUALIFIED_HANGER_LAYOUT'};
  const defaults=fields(sec.rows[offset],6).values,flags=fields(sec.rows[offset+1],5).values,node=fields(sec.rows[offset+2],1).values[0],v=[...fields(sec.rows[offset+3],6).values,...fields(sec.rows[offset+4],5).values],free=fields(sec.rows[offset+7],4).values,number=fields(sec.rows[offset+8],1).values[0],table=fields(sec.rows[offset+9],1).values[0],short=fields(sec.rows[offset+10],1).values[0],cnode=fields(sec.rows[offset+11],1).values[0];
  requireIt(Number.isInteger(node)&&node>0&&Number.isInteger(cnode)&&cnode>=0&&[0,1].includes(short),'Invalid native hanger identity.');
  return {materials,materialCounts:counts,hangerStatus:'NATIVE_HANGER_REVIEWED',hangers:[{node,cnode,line:sec.line+offset+3,defaults,flags,raw:v,free,number,table,short,
    rateNPerMm:stiffness?v[0]*stiffness.toNPerMm:null,coldLoadN:v[4],hotLoadN:v[5],requestedOperatingLoadN:v[6],constantEffortN:v[10],allowedVariationPct:v[1],
    designStatus:v[0]===0&&v[4]===0&&v[10]===0?'DESIGN_REQUIRED_NOT_PREDEFINED':'RECORDED_INPUT_REVIEW_REQUIRED'}]};
 });
}
function nativeAllowables(s,count){
 return auxReview(()=>{
  const sec=s.get('ALLOWBLS');if(!count){requireIt(!sec||!sec.rows.length,'Unexpected native allowable records.');return {rows:[]};}
  requireIt(sec&&sec.rows.length===count*28,'Native allowable layout unqualified.');
  const rows=Array.from({length:count},(_,i)=>{const a=fields(sec.rows[i*28],6).values,b=fields(sec.rows[i*28+1],6).values;return {record:i+1,line:sec.line+i*28+1,rawCold:a[0],rawHot:a.slice(1,4),rawYield:b[2],pipingCodeId:b[5]};});
  return {rows,codeIds:[...new Set(rows.map(r=>r.pipingCodeId))],authority:'NATIVE_CODE_ID_NOT_CODE_EDITION'};
 });
}
// Independent native element-delta graph. A spanning tree is solely a
// deterministic witness; its non-tree edge is NOT the unique wrong element.
function nativeGeometry(s,elementCount,restraints){
 return auxReview(()=>{
  const el=s.get('ELEMENTS'),coords=s.get('COORDS');
  requireIt(el&&el.rows.length===15*elementCount,'Native CII14 15-line element layout disagrees with CONTROL.');
  const elements=Array.from({length:elementCount},(_,i)=>{const [a,b,x,y,z]=fields(el.rows[15*i],5).values;
   requireIt([a,b].every(v=>Number.isInteger(v)&&v>0)&&a!==b,'Invalid source element station identity.');
   return {element:i+1,line:el.line+15*i+1,from:a,to:b,deltaMm:[x,y,z]};});
  const adj=new Map();for(const e of elements){if(!adj.has(e.from))adj.set(e.from,[]);if(!adj.has(e.to))adj.set(e.to,[]);adj.get(e.from).push({node:e.to,delta:e.deltaMm,element:e.element,sign:1});adj.get(e.to).push({node:e.from,delta:e.deltaMm.map(v=>-v),element:e.element,sign:-1});}
  const positions=new Map(),parent=new Map(),group=new Map(),tree=new Set(),components=[];
  for(const root of [...adj.keys()].sort((a,b)=>a-b)){
   if(positions.has(root))continue;
   const id=components.length+1,q=[root];positions.set(root,[0,0,0]);group.set(root,id);parent.set(root,null);
   for(const a of q)for(const e of adj.get(a)){if(positions.has(e.node))continue;positions.set(e.node,positions.get(a).map((v,i)=>v+e.delta[i]));parent.set(e.node,{node:a,element:e.element,sign:e.sign});group.set(e.node,id);tree.add(e.element);q.push(e.node);}
   components.push({id,root,stations:q});
  }
  const anchors=[];
  if(coords){const count=fields(coords.rows[0],1).values[0];requireIt(Number.isInteger(count)&&count>=0&&coords.rows.length===count+1,'Native coordinate count disagrees with COORDS.');for(let i=0;i<count;i++){const [node,...p]=fields(coords.rows[i+1],4).values;requireIt(group.has(node),'Native coordinate references unknown station.');anchors.push({node,pointMm:p,component:group.get(node),line:coords.line+i+2});}}
  for(const c of components)c.anchors=anchors.filter(a=>a.component===c.id);
  function pathToRoot(node){const path=[];while(parent.get(node)){const x=parent.get(node);path.push({child:node,...x});node=x.node;}return path;}
  const cycles=[];
  for(const e of elements)if(!tree.has(e.element)){
   const a=pathToRoot(e.from),b=pathToRoot(e.to),pa=new Map(a.map((p,i)=>[p.child,i]));pa.set(components[group.get(e.from)-1].root,a.length);
   let k=0,node=e.to;while(!pa.has(node)){if(k>=b.length)throw Error('Broken native spanning path.');node=b[k++].node;}
   // Closed walk from FROM to TO along the tree, then reverse chord.
   const walk=[...a.slice(0,pa.get(node)).map(p=>({element:p.element,sign:-p.sign,from:p.child,to:p.node})),...b.slice(0,k).reverse().map(p=>({element:p.element,sign:p.sign,from:p.node,to:p.child})),{element:e.element,sign:-1,from:e.to,to:e.from}];
   const residual=positions.get(e.to).map((v,i)=>v-positions.get(e.from)[i]-e.deltaMm[i]);
   cycles.push({id:'cycle:'+e.element,chordElement:e.element,from:e.from,to:e.to,walk,residualMm:residual,magnitudeMm:Math.hypot(...residual),stations:[...new Set(walk.flatMap(x=>[x.from,x.to]))]});
  }
  const cnodeLinks=restraints.filter(r=>r.cnode>0).map(r=>({node:r.node,cnode:r.cnode,type:r.type,line:r.line,fromComponent:group.get(r.node)??null,toComponent:group.get(r.cnode)??null,sameComponent:group.has(r.node)&&group.get(r.node)===group.get(r.cnode),sourceOffset:'NOT_DECLARED_IN_RESTRAINT_SLOT'}));
  return {elements,components,anchors,cycles,cnodeLinks,stationCount:group.size,elementCount,cycleRank:cycles.length,authority:'RAW_SOURCE_DELTA_CYCLE_WITNESS_NOT_A_REPAIR'};
 });
}
function parse(text){
 const s=sections(text),version=fields(s.get('VERSION')?.rows[0],2).values;
 requireIt(version[1]===14,'Only original version 14 neutral records supported.');
 const ctl=s.get('CONTROL'),c0=fields(ctl?.rows[0],6).values,c1=fields(ctl?.rows[1],6).values,c2=fields(ctl?.rows[2],6).values;
 requireIt([c0[0],c0[1],c0[2],c1[3],c1[4],c1[5],c2[3]].every(x=>Number.isInteger(x)&&x>=0)&&[0,1].includes(c2[5]),'Invalid neutral count or vertical orientation.');
 const u=s.get('UNITS'),f=fields(u?.rows[0],6).values,label=(u?.rows[6]??'').trim().replace(/[.\s]/g,'').toUpperCase();
 requireIt(label==='MM'&&Math.abs(f[0]-25.4)<.0001,'Native gap review requires checked mm length units; no unit substitution.');
 const forceLabel=(u?.rows[7]??'').trim().replace(/[.\s]/g,'').toUpperCase();
 requireIt(forceLabel==='N'&&Math.abs(f[1]-4.44822)<.001,'Native review requires checked N force units.');
 const stiffness=stiffnessUnits(u,f[1]);
 const rs=s.get('RESTRANT');requireIt(rs&&rs.rows.length===24*c1[3],'Native restraint count does not agree with CONTROL.');
 const rows=[];
 for(let i=0;i<c1[3];i++)for(let j=0;j<6;j++){
  const k=i*24+j*4,a=fields(rs.rows[k],6),b=fields(rs.rows[k+1],3),[node,type,v3,v4,v5,cnode]=a.values;
  if(node===0&&type===0)continue;
  requireIt(Number.isInteger(node)&&node>0&&Number.isInteger(type)&&type>0&&Number.isInteger(cnode)&&cnode>=0,'Invalid native restraint station/type identity.');
  const kind=known[type]??null,interpretable=kind!=null&&cnode===0;
  const bi=bilinearTypes[type],norm=Math.hypot(...b.values),trans=translationalTypes[type];
  const translation=trans?{typeName:trans,direction:trans.startsWith('+')?'POSITIVE_FREE':trans.startsWith('-')?'NEGATIVE_FREE':'DOUBLE_ACTING',sourceCosines:b.values,
    stiffnessRaw:v3,stiffnessNPerMm:stiffness?v3*stiffness.toNPerMm:null,gapMm:v4,mu:v5,
    status:stiffness&&v3>0&&v4>=0&&v5>=0&&Math.abs(norm-1)<1e-5?'DECLARED_LAW_REVIEW_ONLY':'HOLD_LAW_OR_UNIT_UNQUALIFIED'}:null;
  const bilinear=bi?{typeName:bi,direction:bi.startsWith('+')?'POSITIVE_FREE':bi.startsWith('-')?'NEGATIVE_FREE':'DOUBLE_ACTING',sourceCosines:b.values,
   k1Raw:v3,k2Raw:v4,fyN:v5,stiffnessUnit:stiffness?.label??null,k1NPerMm:stiffness?v3*stiffness.toNPerMm:null,k2NPerMm:stiffness?v4*stiffness.toNPerMm:null,
   status:stiffness&&v3>0&&v4!==0&&v5>0&&Math.abs(norm-1)<1e-5&&cnode===0?'DECLARED_LAW_REVIEW_ONLY':'HOLD_LAW_OR_UNIT_UNQUALIFIED'}:null;
  rows.push({id:'native:'+i+':'+j,record:i+1,slot:j+1,line:rs.line+k+1,node,type,cnode,kind,field3:v3,field4:v4,field5:v5,raw:a.raw,cosines:b.values,bilinear,translation,
   // Interpret fields 4/5 only for the explicit known supported family. Even
   // here these are recorded source numbers, not new approved source laws.
   gapMm:interpretable?v4:null,frictionCoefficient:interpretable?v5:null,classification:cnode!==0?'CONNECTED_NODE':kind?'KNOWN_SOURCE_TYPE':'TYPE_NOT_INTERPRETED_BY_REVIEW'});
 }
 const misc=nativeMisc(s,c0,stiffness),allowables=nativeAllowables(s,c2[3]);
 return {version:14,lengthUnit:'mm',forceUnit:'N',upAxis:c2[5]?'Z':'Y',elementCount:c0[0],hangerCount:c0[2],displacementRecordCount:c1[4],forceRecordCount:c1[5],restraintBlocks:c1[3],rows,restraintOwnership:nativeRestraintOwnership(s,c0[0],c1[3]),stiffnessUnits:stiffness,misc,displacements:nativeVectors(s,'DISPLMNT',c1[4],f[1]),forces:nativeVectors(s,'FORCMNT',c1[5],f[1]),allowables,geometry:nativeGeometry(s,c0[0],rows),memberInputs:decodeCii14NativeMemberInputs(s,fields,c0[0],misc.materials,allowables.rows),rigids:decodeCii14NativeRigids(s,fields,c0[0],c1[1]),bends:decodeCii14NativeBends(s,fields,c0[0],c1[0]),reducers:decodeCii14NativeReducers(s,fields,c0[0],c0[4])};
}
export async function verifyCii14NativeReview(rawText){
 try{
  requireIt(typeof rawText==='string'&&rawText.length<50_000_000,'No bounded original serialized UXML.');
  const start=rawText.indexOf(marker+prefix);requireIt(start>=0,'No original CII14 source envelope.');
  const index=start+marker.length,end=rawText.indexOf(suffix,index);requireIt(end>=0,'Incomplete source envelope.');
  const [digest,data,...extra]=rawText.slice(index+prefix.length,end).split('.');
  const model=rawText.slice(0,index)+rawText.slice(end+suffix.length);
  requireIt(!extra.length&&data&&/^[A-Za-z0-9+/]+={0,2}$/.test(data)&&data.length%4===0&&!model.includes(prefix),'Invalid source envelope.');
  requireIt(digest===b64(await hashBytes(enc.encode(model+'\0'+data))),'UXML or embedded source changed; source evidence withheld.');
  const bytes=Uint8Array.from(atob(data),x=>x.charCodeAt(0)),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  return {status:'VERIFIED_ORIGINAL_BYTES',sourceSha256:hex(await hashBytes(bytes)),authority:'READ_ONLY_INTEGRITY_NOT_ENGINEERING_RELEASE',...parse(text)};
 }catch(e){return {status:'HOLD',message:String(e.message??e),rows:[],sourceSha256:null,authority:'NO_SOURCE_RELEASE'};}
}
export function matchNativeCiiReviewRow(native,row,record){
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||!row?.declared||!record)return {status:'UNAVAILABLE'};
 const node=record.raw?.rawAttributes?.['CII-NODE'],type=row.declared.ciiRestraintCode;
 if(!Number.isInteger(node)||!Number.isInteger(type))return {status:'UNMAPPED_SOURCE_ID'};
 const rows=native.rows.filter(r=>r.node===node&&r.type===type&&r.cnode===0);
 if(rows.length!==1)return {status:rows.length?'AMBIGUOUS_NATIVE_ROWS':'MISSING_NATIVE_ROW',count:rows.length};
 const r=rows[0],mu=row.declared.frictionCoefficient??row.declared.friction;
 if(r.kind!==row.kind||r.frictionCoefficient!==mu||r.gapMm==null||r.gapMm<0||row.declared.gap!=null&&row.declared.gap!==r.gapMm)return {status:'CONFLICT',candidate:r};
 return {status:'MATCHED_EXPLICIT_NATIVE_FIELD',row:r};
}
