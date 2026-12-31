import {stableJson} from './ciiReviewCustody.js';
const fin=Number.isFinite,dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i])),xyz=n=>[n.x,n.y,n.z],near=(a,b,t=1e-6)=>fin(a)&&fin(b)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(a),Math.abs(b));
const req=(ok,msg)=>{if(!ok)throw Error(msg);};
const up=v=>[v[0],-v[2]||0,v[1]],neg=v=>v.map(x=>x===0?0:-x);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
function checkPlain(v){
 if(v===null||typeof v==='string'||typeof v==='boolean'||fin(v))return;
 req(Array.isArray(v)||plain(v),'Non-JSON reference input refused.');
 for(const k of Object.keys(v)){req(!['__proto__','prototype','constructor','forceRun'].includes(k),'Unsafe reference input fields.');checkPlain(v[k]);}
}
const only=(o,ks)=>plain(o)&&Object.keys(o).every(k=>ks.includes(k));
export async function ciiPeerInputSha(input){const bytes=new TextEncoder().encode(stableJson(input)),hash=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function readOwnerHangerReport(text){
 if(typeof text!=='string'||text.length>100000||!text.includes('HANGER REPORT (TABLE DATA FROM DESIGN RUNS)')||!text.includes('(mm.)')||!text.includes('( N.)')||!text.includes('(N./cm. )')||!text.includes('CONSTANT EFFORT SPRING SELECTED'))throw Error('Exact owner constant-effort design report required.');
 const rows=[...text.matchAll(/^\s*(\d+)\s+(\d+)\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s+\*+\s*CONSTANT EFFORT SUPPORT\s*\*+\s*$/gm)];
 req(rows.length===1&&Number(rows[0][2])===1&&Number(rows[0][4])>0,'Exactly one positive constant-effort support required.');
 return {station:Number(rows[0][1]),forceN:Number(rows[0][4]),movementMm:Number(rows[0][3])};
}
export function matchPeerGeometry(doc,ref,native){
 const g=ref.input.geometry,ledger=ref.ledger;
 req(only(g,['unit','nodes','segments'])&&g.unit==='mm'&&Array.isArray(g.nodes)&&Array.isArray(g.segments)&&Array.isArray(ledger)&&g.nodes.length===doc.nodes.length&&g.segments.length===doc.segments.length&&g.nodes.length<=200&&g.segments.length<=300&&ledger.length===g.segments.length,'Bounded complete canonical peer model required.');
 const originWitness=g.nodes.map(n=>{const m=String(n.id).match(/^N:CII:(\d+):/);if(!m||String(n.id).includes(':review-'))return null;const candidates=doc.nodes.filter(x=>String(x.meta?.ciiStationId)===m[1]);return candidates.length===1?[n,candidates[0]]:null;}).find(Boolean);
 req(originWitness,'Unambiguous original station origin not present.');
 const offset=xyz(originWitness[1]).map((v,i)=>v-xyz(originWitness[0])[i]),nodeMap=new Map(),used=new Set();
 for(const n of g.nodes){req(only(n,['id','x','y','z','restraint'])&&typeof n.id==='string'&&xyz(n).every(fin)&&['FREE','ANCHOR'].includes(n.restraint)&&!nodeMap.has(n.id),'Invalid reference node.');const world=xyz(n).map((x,i)=>x+offset[i]),matches=doc.nodes.filter(q=>dist(world,xyz(q))<=1e-6);req(matches.length===1&&!used.has(matches[0].id),'Peer source station not uniquely matched '+n.id);nodeMap.set(n.id,matches[0]);used.add(matches[0].id);}
 const records=new Map(doc.sourceMap.graph.components.map(c=>[c.id,c.rawAttributes])),properties=new Map(native.memberInputs.rows.map(r=>[r.element,r])),rigids=new Map(native.rigids.rows.map(r=>[r.element,r])),nativeBends=new Map(native.bends.rows.map(r=>[r.element,r])),matched=new Set(),rows=[],factors=new Set();
 for(const s of g.segments){
  req(only(s,['id','startNodeId','endNodeId','type','diameter','thickness','material','meta'])&&['PIPE','ELBOW','RIGID'].includes(s.type)&&s.material==='NATIVE_EXPLICIT_COLD_PROPERTIES','Unsupported peer member '+s.id);
  const l=ledger.filter(r=>r.memberId===s.id),a=nodeMap.get(s.startNodeId),b=nodeMap.get(s.endNodeId);
  req(l.length===1&&a&&b,'Unknown native owner or endpoint.');
  const row=l[0],q=properties.get(row.element),r=rigids.get(row.element),m=s.meta;
  const matches=doc.segments.filter(x=>x.type===row.sourceType&&Number(records.get(x.meta?.sourceComponentId)?.['CII-ELEMENT'])===row.element&&[x.startNodeId,x.endNodeId].includes(a.id)&&[x.startNodeId,x.endNodeId].includes(b.id));
  req(q&&matches.length===1&&!matched.has(matches[0].id)&&near(s.diameter,q.odMm)&&near(s.thickness,q.wallMm)&&near(matches[0].diameter,q.odMm)&&near(matches[0].thickness,q.wallMm),'Peer member ownership or section differs on E'+row.element);
  matched.add(matches[0].id);
  req(near(m.modulusMPa,q.coldModulusMPa)&&m.explicitModulusOverride===true&&near(m.poisson,q.poisson)&&near(m.densityKgM3,q.pipeDensityKgM3)&&near(m.fluidDensityKgM3,q.fluidDensityRawKgM3),'Peer cold elastic/mass inputs differ on E'+row.element);
  const core=['densityKgM3','modulusMPa','explicitModulusOverride','poisson','fluidDensityKgM3','insulationMm','insulationDensityKgM3'];
  const D=q.odMm,t=q.wallMm,ins=q.insulationMm,L=s.type==='ELBOW'?nativeBends.get(row.element)?.radiusMm*Math.PI/2:dist(xyz(a),xyz(b));
  req(fin(L)&&L>0&&near(row.lengthMm,L),'Peer physical length differs.');
  let dry=Math.PI*t*(D-t)*L*q.pipeDensityKgM3*1e-9,fluid=Math.PI/4*(D-2*t)**2*L*q.fluidDensityRawKgM3*1e-9,insMass=Math.PI*ins*(D+ins)*L*q.insulationDensityRawKgM3*1e-9;
  if(r){
   req(s.type==='RIGID'&&only(m,[...core,'rigid','massKg','massScope','massBasis','massSource','fluidVolumeMm3','insulationOdMm','massCenterFraction','massCenterOffsetMm'])&&m.rigid===true&&m.massScope==='OWNER'&&m.massBasis==='USER_OVERRIDE'&&m.massSource==='NATIVE_CII_DRY_WEIGHT_REFERENCE'&&near(m.massKg,r.dryBodyMassKg)&&m.massCenterFraction===.5&&sameVector(m.massCenterOffsetMm,[0,0,0])&&near(m.insulationOdMm,D),'Peer native rigid weight/COG basis differs.');
   req(doc.cii14SourceReview.rigidReviews.some(x=>x.element===r.element&&x.rawWeightN===r.weightN&&x.sourceSha256===native.sourceSha256),'Source rigid review not recorded.');
   dry=r.dryBodyMassKg;const f=q.insulationDensityRawKgM3>0?m.insulationDensityKgM3/q.insulationDensityRawKgM3:1;req([1,1.75].includes(f),'Explicit equivalent insulation factor required.');factors.add(f);
   req(near(m.fluidVolumeMm3,r.zeroWeight?0:Math.PI/4*(D-2*t)**2*L)&&near(m.insulationMm,r.zeroWeight?0:ins),'Peer rigid fluid/insulation ownership differs.');
   if(r.zeroWeight){fluid=0;insMass=0;}else insMass*=f;
  }else{
   req(s.type!=='RIGID'&&near(m.insulationMm,ins)&&near(m.insulationDensityKgM3,q.insulationDensityRawKgM3),'Peer pipe insulation basis differs.');
   if(s.type==='ELBOW'){
    const arc=matches[0].meta.arc;req(row.sourceType==='ELBOW'&&only(m,[...core,'arc','bendRadiusMm','bendingFlexibility','bendingStressFactor'])&&m.bendingFlexibility===1&&m.bendingStressFactor===1&&near(m.bendRadiusMm,nativeBends.get(row.element)?.radiusMm)&&near(Math.abs(m.arc.sweepRad),Math.PI/2)&&dist(m.arc.centerMm.map((v,i)=>v+offset[i]),arc.centerMm)<=1e-6&&near(Math.abs(m.arc.normal.reduce((x,v,i)=>x+v*arc.normal[i],0)),1),'Peer exact arc or explicit unit fitting basis differs.');
   }else req(s.type==='PIPE'&&['PIPE','OLET'].includes(row.sourceType)&&only(m,core),'Peer nonrigid reference type or options differ.');
  }
  req(near(dry,row.dryKg,1e-8)&&near(fluid,row.fluidKg,1e-8)&&near(insMass,row.insulationKg,1e-8)&&near(dry+fluid+insMass,row.totalKg,1e-8),'Independent native mass ledger differs on E'+row.element);
  rows.push({element:row.element,massKg:dry+fluid+insMass});
 }
 return {nodeMap,massKg:rows.reduce((n,r)=>n+r.massKg,0),factors:[...factors],rows};
}
function sameVector(a,b){return Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>near(v,b[i],1e-9));}
export function matchPeerCase(doc,ref,native,mapping,report){
 const settings=ref.input.settings,g=ref.input.geometry,keys=['accelerationMmS2','thermalEnabled','pressureMPa','linearSolver','contacts','nodeOverrides','arcMaxAngleDeg','arcFormulation','includeMovements'];
 req(only(settings,keys)&&sameVector(settings.accelerationMmS2,[0,0,-9806.65])&&settings.thermalEnabled===false&&settings.pressureMPa===0&&settings.linearSolver==='sparse'&&settings.arcFormulation==='chord'&&settings.arcMaxAngleDeg===5&&settings.includeMovements===true,'Unqualified peer reference settings.');
 req(native.upAxis==='Y'&&doc.sourceMap.graph.header.axes.source.map==='X,-Z,Y'&&native.stiffnessUnits?.toNPerMm&&native.forces.status==='NATIVE_FIELDS_REVIEWED'&&native.displacements.status==='NATIVE_FIELDS_REVIEWED'&&!native.forces.rows.length&&!native.displacements.rows.length,'Native source axis or vector sets outside W+H scope.');
 req(native.misc.hangers?.length===1&&native.misc.hangers[0].node===report.station&&native.misc.hangers[0].designStatus==='DESIGN_REQUIRED_NOT_PREDEFINED','Owner H report station does not match original design request.');
 const byStation=station=>g.nodes.filter(x=>Number(mapping.nodeMap.get(x.id).meta?.ciiStationId)===station);
 const h=byStation(report.station);req(h.length===1&&only(settings.nodeOverrides,[h[0].id])&&only(settings.nodeOverrides[h[0].id],['loads'])&&only(settings.nodeOverrides[h[0].id].loads,['z'])&&settings.nodeOverrides[h[0].id].loads.z===report.forceN,'Peer H force differs from owner report.');
 const anchorIds=new Set(),faces=[],seen=new Set();
 for(const r of native.rows){
  req(r.cnode===0&&r.field3*native.stiffnessUnits.toNPerMm>=1e10&&r.field4===0&&r.field5===0&&[1,2,3,4,8,9,13,14,15,16,17,18].includes(r.type),'Native nonideal/frictional law outside W+H reference.');
  const n=byStation(r.node);req(n.length===1,'Native support station not unique.');
  const key=JSON.stringify([r.node,r.type,r.field3,r.cosines]);if(seen.has(key))continue;seen.add(key);
  if(r.type===1){anchorIds.add(n[0].id);continue;}const bilateral=[2,3,4,8,9].includes(r.type),normal=up(r.cosines),signed=r.translation?.direction==='NEGATIVE_FREE'?neg(normal):normal;
  faces.push({id:'native-restraint:'+r.line,nodeId:n[0].id,axis:'CUSTOM',normal:signed,gapMm:0,frictionCoefficient:0,...(bilateral?{bilateral:true}:{})});
 }
 req(g.nodes.every(n=>n.restraint===(anchorIds.has(n.id)?'ANCHOR':'FREE'))&&stableJson(faces)===stableJson(settings.contacts),'Peer signed source restraint or duplicate-handling differs.');
 return {anchors:anchorIds.size,faces:faces.length,slots:native.rows.length,duplicateCount:native.rows.length-anchorIds.size-faces.length};
}
export function verifyPeerWhEnvelope(ref){
 req(plain(ref)&&ref.status==='REFERENCE_CALCULATED'&&ref.engineeringQualified===false&&ref.sourceRelease==='BLOCKED'&&/^[a-f0-9]{64}$/.test(ref.inputSha256)&&/^[a-f0-9]{64}$/.test(ref.sourceSha256)&&plain(ref.input)&&plain(ref.physical),'Reviewed mechanical-reference JSON required.');
 req(ref.engine?.repo==='reallakshman19/PipingTools_Analysis'&&ref.engine.commit==='622edddc88d560f0228f4f19c3757c55ec352f67'&&ref.engine.tree==='74b54e021315f6a65b61b3b6855358417e53706c'&&ref.engine.vendorTreeSha256==='37c7f7ef00546f8d0939dec6ebabee9925fa12c2784a03d1c889b2cf95cb71ee'&&ref.engine.adapterVersion===1,'Peer solver provenance differs from pinned shared kernel.');
 req(fin(ref.massKg)&&ref.massKg>0&&Array.isArray(ref.globalEquilibrium)&&ref.globalEquilibrium.length===6&&ref.globalEquilibrium.every(fin),'Peer mass or equilibrium receipt invalid.');
 checkPlain(ref);
}
