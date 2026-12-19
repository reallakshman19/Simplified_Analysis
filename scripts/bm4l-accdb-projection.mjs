import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fromUxmlXml } from '../src/core/pcd/pcdApi.js';
import { axesBlock, toStored } from '../src/vendors/uxml-axes/uxml-axes.mjs';
import { accdbBendEndEvidence } from './accdb-bend-end-evidence.mjs';
import { prepareSourceImport } from '../src/core/geometry/adapters/prepareSourceImport.js';

export const BM4L_ACCDB_BYTES = 5136384;
export const BM4L_ACCDB_SHA = '64c05a50e9ed0452622ff5880335460486f24ac8e6adecc9a300b549c9aa82f8';

export async function convertBm4lAccdb(bytes, lfeaCheckout) {
  if (bytes.byteLength !== BM4L_ACCDB_BYTES || createHash('sha256').update(bytes).digest('hex') !== BM4L_ACCDB_SHA)
    throw new Error('This converter supports the verified BM4_L ACCDB only. The selected file does not match it.');
  const lfea = resolve(lfeaCheckout);
  const { readLfeaAccdbSource, createLfeaAccdbIntake, prepareLfeaAccdbPreFlight } =
    await import(pathToFileURL(join(lfea,'src/workspace/lfea-accdb-source.js')).href);
  const { accdbRestraintTypeCorrespondence } =
    await import(pathToFileURL(join(lfea,'src/core/geometry/adapters/accdb-restraint-type-correspondence.js')).href);
  const src = await readLfeaAccdbSource({ name:'BM4_L.ACCDB',
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  const intake = createLfeaAccdbIntake(src,{requestedCaseIds:['IXP-W','IXP-WP','IXP-WPT']});
  const pre = prepareLfeaAccdbPreFlight(src,intake,{bourdonMode:'NONE'});
  const sp = pre.preparation?.sourcePreparation;
  assert.notEqual(pre.status,'BLOCK');
  assert.equal(src.sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.ok(Object.keys(src.tables).every(k=>k.startsWith('INPUT_')));
  return projectAccdbSource({src,sp,accdbRestraintTypeCorrespondence});
}

/** Shared source projection; this function never runs an analysis solver. */
export function projectAccdbSource({src,sp,accdbRestraintTypeCorrespondence,job=null}) {
  const geom=sp.normalizedGeometry;
  assert.equal(geom.unit,'m');
  const nodes = new Map(geom.nodes.map(n=>[n.id,n]));
  const ends=accdbBendEndEvidence(src);
  const sourceRows=new Map();
  for(const row of src.tables.INPUT_BASIC_ELEMENT_DATA.rows){
    const id=String(row.ELEMENTID);
    sourceRows.set(id,sourceRows.has(id)?null:row);
  }
  const originals = new Map(src.sourceBundle.elementRecords.map(r=>[r.accdbElementId,r]));
  // CAESAR's database is Y up; a UXML stores Z up and says so in its header (contract uxml-axes/1).
  const convert = ({x,y,z})=>toStored({x:x*1000,y:y*1000,z:z*1000},'+Y');
  const blank=n=>!Number.isFinite(n)||[-1.0101,-2.0202].some(x=>Math.abs(x-n)<.0001);
  const entries=[],anchors=[];
  const exact=(kind,ids)=>JSON.stringify({schema:'uxml-source-node-ids/v1',kind,...ids});
  const add=(id,type,rawAttributes,points,derived={})=>{
   const anchorIds=[];
   for(const [role,p] of Object.entries(points)){
    assert.ok(p&&[p.x,p.y,p.z].every(Number.isFinite),id+':'+role);
    const key=id+':'+role;anchorIds.push(key);anchors.push({id:key,componentId:id,role,point:convert(p)});
   }
   entries.push({id,type,bore:null,rawAttributes,derived,anchorIds});
  };
  const modifiers=[], attached=[], reducerDetails=[];
  const originalReducers=new Map((job?.originalReducerRows??[]).map(r=>[r.RED_PTR,r]));
  const sourceLengthMm=src.sourceBundle.unitSystem.rawToSi.length*1000;
  const sourceMm=v=>Number.isFinite(v)&&v>0?v*sourceLengthMm:null;
  for(const seg of geom.segments){
   const acc=originals.get(seg.meta.sourceElementId),a=seg.meta.analysis;
   assert.ok(acc,seg.id);
   assert.equal(seg.startNodeId,acc.fromNodeId);assert.equal(seg.endNodeId,acc.toNodeId);
   let type=['BEND','TEE'].includes(seg.type)?'PIPE':seg.type;
   const red=acc.childFeatures.find(f=>f.kind==='REDUCER');
   const physical={odMm:seg.diameter*1e3,wallThicknessMm:seg.thickness*1e3};
   if(red){
    const r=red.rawAttributes;
    type='REDUCER-CONCENTRIC';
    // Native LFEA resolves a zero THICKNESS2 only from one connected, matching-OD downstream member.
    const outlet=seg.meta.reducer;
    assert.ok(outlet?.toOuterDiameter>2*outlet?.toWallThickness&&outlet.toWallThickness>0,seg.id+': invalid resolved reducer outlet');
    Object.assign(physical,{directedReducer:{version:1,source:'CAESAR_ACCDB',from:seg.startNodeId,to:seg.endNodeId,
      outletOdMm:outlet.toOuterDiameter*1e3,outletWallMm:outlet.toWallThickness*1e3,sourceOutletWallMm:r.THICKNESS2,
      wallBasis:r.THICKNESS2>0?'DECLARED':'UNIQUE_MATCHING_DOWNSTREAM'}});
   }
   if(red&&job){
    const inlet=sourceRows.get(String(acc.accdbElementId)), raw=originalReducers.get(inlet?.REDUCER_PTR);
    const original={inletOdMm:sourceMm(inlet?.DIAMETER),inletWallMm:sourceMm(inlet?.WALL_THICK),
      outletOdMm:sourceMm(raw?.DIAMETER2),outletWallMm:sourceMm(raw?.THICKNESS2)};
    const recorded={inletOdMm:physical.odMm,inletWallMm:physical.wallThicknessMm,
      outletOdMm:physical.directedReducer.outletOdMm,outletWallMm:physical.directedReducer.outletWallMm};
    const basis={inletOdMm:original.inletOdMm===null?'UNRESOLVED':'ACCDB',inletWallMm:original.inletWallMm===null?'UNRESOLVED':'ACCDB',
      outletOdMm:original.outletOdMm!==null?'ACCDB':sourceMm(red.rawAttributes.DIAMETER2)!==null?'PROFILE':'UNRESOLVED',
      outletWallMm:original.outletWallMm!==null?'ACCDB':sourceMm(red.rawAttributes.THICKNESS2)!==null?'PROFILE':'DOWNSTREAM'};
    reducerDetails.push({id:'E'+acc.accdbElementId,from:'N:'+seg.startNodeId,to:'N:'+seg.endNodeId,original,recorded,basis});
   }
   if(type==='FLANGE'&&!a.rigid)type='PIPE';
   const data={'ACCDB-SOURCE-RECORD':JSON.stringify(acc),'ACCDB-NODE-I':seg.startNodeId,'ACCDB-NODE-J':seg.endNodeId,
     'ACCDB-SHA256':src.sha256,MATERIAL:seg.material,'OUTSIDE-DIAMETER':physical.odMm,'WALL-THICKNESS':physical.wallThicknessMm};
   const materialRow=sourceRows.get(acc.accdbElementId);
   if(materialRow&&String(materialRow.FROM_NODE)===seg.startNodeId&&String(materialRow.TO_NODE)===seg.endNodeId&&
      materialRow.MODULUS>0&&materialRow.HOT_MOD1===materialRow.MODULUS&&
      materialRow.POISSONS===a.poissonRatio&&Number.isFinite(a.elasticModulus)&&a.elasticModulus>0&&
      a.poissonRatio>-1&&a.poissonRatio<0.5){
    data['ACCDB-ELASTIC-P1']=JSON.stringify({E_MPa:a.elasticModulus/1e6,poisson:a.poissonRatio,material:seg.material});
   }
   if(Number.isFinite(a.operatingTemperature))data['TEMPERATURE-1']=String(a.operatingTemperature-273.15)+' C';
   if(Number.isFinite(a.pressure))data['PRESSURE-1']=String(a.pressure/1e3)+' KPA';
   if(job){
     for(const i of [2,3])if(Number.isFinite(a['operatingTemperature'+i]))data['TEMPERATURE-'+i]=String(a['operatingTemperature'+i]-273.15)+' C';
     if(Number.isFinite(a.pressure2))data['PRESSURE-2']=String(a.pressure2/1e3)+' KPA';
     if(Number.isFinite(seg.meta.accdbDeclaredBendFlexibility))data['ACCDB-BEND-K']=seg.meta.accdbDeclaredBendFlexibility;
   }
   if(Number.isFinite(a.corrosionAllowance))data['CORROSION-ALLOWANCE']=String(a.corrosionAllowance*1e3)+' MM';
   for(const [key,v] of Object.entries({'MATERIAL-DENSITY-KG-M3':a.pipeDensity,'FLUID-DENSITY-KG-M3':a.fluidDensity,'INSULATION-THICKNESS':a.insulationThickness===undefined?undefined:a.insulationThickness*1e3,'INSULATION-DENSITY-KG-M3':a.insulationDensity}))if(Number.isFinite(v)&&v>=0)data[key]=v;
   const genericRigid=type==='PIPE'&&a.rigid?.type==='Unspecified';
   if(a.rigid&&(['FLANGE','VALVE'].includes(type)||genericRigid)&&a.rigid.weight>=0){
    data['DRY-MASS-KG']=a.rigid.weight/9.80665;
    const rigid=sp.rigidAuthorities.find(r=>r.rigidElementId?.endsWith('-RIGID-'+seg.id));
    if(genericRigid)assert.ok(rigid,seg.id+': generic rigid member has no resolved stiffness authority');
    if(rigid) data['ENGINEERING-STIFFNESS']=JSON.stringify({version:1,basis:'EQUIVALENT_CIRCULAR_SECTION',
      od_mm:rigid.stiffnessSection.outsideDiameter*1e3,wall_mm:rigid.stiffnessSection.wallThickness*1e3,
      physical:{od_mm:physical.odMm,wall_mm:physical.wallThicknessMm,length_mm:seg.length*1e3},
      ...(genericRigid?{rigid:{basis:'CAESAR_ACCDB_UNSPECIFIED',pointer:acc.rawAttributes.RIGID_PTR,bodyWeightN:a.rigid.weight}}:{}),
      source:src.fileName+' '+src.sha256+' element '+acc.accdbElementId+' / RIGID_PTR '+acc.rawAttributes.RIGID_PTR});
   }
   const id='E'+acc.accdbElementId;
   add(id,type,{...data,'ENGINEERING-TOPOLOGY':exact('SPAN',{i:seg.startNodeId,j:seg.endNodeId})},{EP1:nodes.get(seg.startNodeId),EP2:nodes.get(seg.endNodeId)},{engineeringGeometry:physical});
   if(seg.meta.bendTangentStart&&seg.meta.bendTangentEnd){
    const bendId='BEND-'+acc.accdbElementId; modifiers.push(bendId);
    const end=ends.get(bendId);
    const declaration=(src.tables.INPUT_BENDS?.rows??[]).find(b=>b.BEND_PTR===end?.pointer);
    const k=declaration?.KFACTOR;
    const qualified=end?.count!=null&&Number.isFinite(k)&&(k>0||blank(k));
    add(bendId,'ELBOW',{...data,...(qualified?{'ACCDB-BEND-ENDS':JSON.stringify({pointer:end.pointer,count:end.count,explicitK:k>0?k:null})}:{}),'ENGINEERING-TOPOLOGY':exact('ELBOW',{at:seg.endNodeId})},{EP1:seg.meta.bendTangentStart,EP2:seg.meta.bendTangentEnd,CP:nodes.get(seg.endNodeId)},{engineeringGeometry:physical});
   }
   attached.push({id,accdbElement:acc.accdbElementId,from:seg.startNodeId,to:seg.endNodeId,length_mm:seg.length*1e3,type});
  }
  const restraintRows=new Map();
  for(const r of src.tables.INPUT_RESTRAINTS.rows){
   const label=accdbRestraintTypeCorrespondence(r.RES_TYPEID)?.typeLabel;
   const v=([r.XCOSINE,-r.ZCOSINE,r.YCOSINE]);
   const axial=v.map(Math.abs);
   const direction=axial.filter(x=>x===1).length===1&&axial.filter(x=>x===0).length===2?'XYZ'[axial.indexOf(1)]:null;
   const info=job?job.mapRestraint(label,r):label==='ANC'?{kind:'ANCHOR',frame:'GLOBAL',direction:null}:
    (['Y','+Y'].includes(label)?{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:label==='+Y'}:
    (['GUI','LIM'].includes(label)&&direction?{kind:label==='GUI'?'GUIDE':'LINESTOP',frame:'GLOBAL',direction,unilateral:false}:null));
   assert.ok(info,JSON.stringify({label,r}));
   if(!blank(r.FRIC_COEF))info.friction=r.FRIC_COEF;
   if(!blank(r.GAP))info.gap=r.GAP;
   info.sourceType=label;
   const key=String(r.NODE_NUM);
   if(!restraintRows.has(key))restraintRows.set(key,[]);
   restraintRows.get(key).push({mechanics:info,raw:r});
  }
  if(job)for(const {station,mechanics,raw} of job.supports){
   if(!restraintRows.has(station))restraintRows.set(station,[]);
   restraintRows.get(station).push({mechanics,raw});
  }
  for(const [station,rows] of restraintRows) {
   assert.ok(nodes.has(station));
   add('S'+station,'SUPPORT',{'SUPPORT-NAME':'S'+station,'ACCDB-NODE':station,'ENGINEERING-TOPOLOGY':exact('SUPPORT',{at:station}),
   'ACCDB-RESTRAINT-RECORDS':JSON.stringify(rows.map(r=>r.raw)),'ENGINEERING-RESTRAINTS':JSON.stringify(rows.map(r=>r.mechanics))},
   {SUPPORT_POINT:nodes.get(station)});
  }
  const xmlEscape = v => String(v).replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const section=(tag,a)=>'  <'+tag+'>\n'+a.map(x=>'    <Item data="'+xmlEscape(JSON.stringify(x))+'"/>').join('\n')+'\n  </'+tag+'>\n';
  const uxml='<UXML schemaVersion="uxml-topology-v1" profile="UXML-TOPOLOGY-FULL">\n  <Header data="'+xmlEscape(JSON.stringify({axes:axesBlock('CAESAR_ACCDB','+Y')}))+'"/>\n  <Units data="'+xmlEscape(JSON.stringify({coordinates:'MM',bore:'MM',pressure:'kPa',temperature:'C'}))+'"/>\n'+section('Components',entries)+section('Anchors',anchors)+'</UXML>\n';
  const reopened=fromUxmlXml(uxml);
  assert.equal(reopened.components.length,entries.length);
  assert.equal(reopened.anchors.length,anchors.length);
  const canon=v=>JSON.stringify(v,(_,r)=>r&&typeof r==='object'&&!Array.isArray(r)?Object.fromEntries(Object.entries(r).sort(([a],[b])=>a.localeCompare(b))):r);
  for(const e of entries){
   const r=reopened.components.find(c=>c.id===e.id);assert.ok(r,e.id);
   for (const [k,v] of Object.entries(e.rawAttributes))assert.equal(canon(r.rawAttributes[k]),canon(v),e.id+':'+k);
   for (const id of e.anchorIds)assert.equal(canon(reopened.anchors.find(a=>a.id===id).point),canon(anchors.find(a=>a.id===id).point),id);
  }
  const sketch=prepareSourceImport('uxml',uxml);
  const listed=new Map(sketch.sourceModel.records.map(r=>[r.id,r]));
  const omissions=attached.filter(a=>!listed.get(a.id)?.entityIds?.length);
  const splits=attached.flatMap(a=>{const count=listed.get(a.id)?.entityIds?.length??0;return count>1?[{...a,outputPieces:count}]:[];});
  assert.equal(omissions.length,0);assert.equal(splits.length,0);
  assert.equal(sketch.segments.length,attached.length);
  for(const a of attached){
   const s=sketch.segments.find(s=>s.id===a.id);
   assert.ok(s,a.id);
   assert.equal(s.startNode,'N:'+a.from);assert.equal(s.endNode,'N:'+a.to);
   assert.ok(Math.abs(s.length_mm-a.length_mm)<1e-6||s.length_mm===undefined);
  }
  const activeNodes=new Set(attached.flatMap(s=>[s.from,s.to]));
  assert.equal(Object.keys(sketch.nodes).length,activeNodes.size);
  const supportRetained=sketch.sourceModel.records.filter(r=>r.type==='SUPPORT').reduce((n,r)=>n+(r.restraintEvidence?.rows.length??0),0);
  assert.equal(supportRetained,src.tables.INPUT_RESTRAINTS.rows.length+(job?.supports.length??0));
  const digest=x=>createHash('sha256').update(x).digest('hex');
  const tables=Object.fromEntries(Object.entries(src.tables).map(([k,v])=>[k,v.rows.length]));
  const summary={schema:job?'bm3-accdb-uxml-audit/v1':'bm4l-accdb-uxml-audit/v1',...(job?{project:{...job.summary,reducers:reducerDetails}}:{}),accdbSha256:src.sha256,uxmlSha256:digest(uxml),frame:'(X,-Z,Y) mm; positive Z up',tables,
   sourceNodes:geom.nodes.length,routeSourceNodes:activeNodes.size,detachedSupportStations:sketch.sourceModel.records.filter(r=>r.type==='SUPPORT'&&!r.entityIds.length).map(r=>r.id),sourceElements:geom.segments.length,sourceReducers:attached.filter(a=>a.type==='REDUCER-CONCENTRIC').length,
   sourceBendRows:src.tables.INPUT_BENDS.rows.length,projectedBends:modifiers.length,restraintStations:restraintRows.size,restraintRows:supportRetained,
   uxmlComponents:entries.length,uxmlAnchors:anchors.length,sketchSegments:sketch.segments.length,sketchNodes:Object.keys(sketch.nodes).length,omissions,splits,
   nonApplied:['UXML display is not automatically an equivalent solve. The exact source-node route is preserved; CAESAR support laws and end-force recovery still require separate equivalence checks.','ACCDB restraint directions/kinds preserved; two-way Y must not be changed into a one-way reaction.','Input load/case data are retained in the separate input-only archive. No CAESAR output tables included.']};
  return { uxml, summary, inputArchive:{schema:'caesar-accdb-input-archive/v1',fileName:src.fileName,sha256:src.sha256,tables:src.tables,...(job?{projectionAuthority:job.summary}:{})} };
}
