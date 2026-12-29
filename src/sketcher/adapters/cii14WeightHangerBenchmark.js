// Strict source-bound, explicitly idealized W+H diagnostic. This never runs
// the held production Calc model, modifies the source, or changes defaults.
import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {cii14FittingRows} from './cii14FittingReview.js';
import {previewCii14FittingGroup} from './cii14FittingGroupReview.js';
import {previewCii14WeightHangerCase} from './cii14WeightHangerCaseReview.js';
import {previewCii14RigidWeights} from './cii14RigidWeightReview.js';
import {ptsIsoDiagnosticInputSha,PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),finite=Number.isFinite,sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>Math.hypot(...v),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=v=>v.map(x=>x/norm(v));
const fail=reason=>({ok:false,reason}),need=(ok,msg)=>{if(!ok)throw Error(msg);};
const near=(a,b,tol=1e-6)=>finite(a)&&finite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b));
const noReceipt=(s,key)=>({...s,sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,[key]:undefined}}});
export async function previewCii14WeightHangerBenchmark(s,options){
 try{
  need(s.interactionMode==='edit'&&options?.confirmed===true&&[1,1.75].includes(options.rigidInsulationFactor)&&finite(options.loopToleranceMm)&&options.loopToleranceMm>=0&&options.loopToleranceMm<=.02,'Choose the explicit reference assumptions, equivalent rigid insulation factor and a 0–0.02 mm loop review tolerance.');
  const src=s.sourceModel,review=src?.cii14GeometryReview;
  need(review?.weightHangerCaseReview&&src.rawText,'Accept the W+H input review before the diagnostic.');
  const n=await verifyCii14NativeReview(src.rawText);
  need(n.status==='VERIFIED_ORIGINAL_BYTES'&&n.geometry.status==='NATIVE_FIELDS_REVIEWED'&&n.memberInputs.status==='NATIVE_FIELDS_REVIEWED'&&n.rigids.status==='NATIVE_FIELDS_REVIEWED'&&n.bends.status==='NATIVE_FIELDS_REVIEWED','Complete immutable original source inputs required.');
  need(Object.keys(s.nodes).length<=200&&s.segments.length<=300&&n.geometry.components.length===1,'Bounded single connected source network (<=200 nodes and <=300 members) only.');
  need(n.geometry.cycles.every(c=>c.magnitudeMm<=options.loopToleranceMm),'Native cycle residual exceeds expressly selected tolerance; no geometry correction performed.');
  const original=prepareSourceImport('uxml',src.rawText,{verticalAxis:'Z',orientation:src.appliedOrientation??null}),base={...s,...original};
  const fittings=cii14FittingRows(base).filter(r=>['ELBOW','BEND'].includes(r.type));
  if(fittings.length){
   const x=previewCii14FittingGroup(base,fittings.map(r=>r.recordId),{relocateFarSupports:(review.fittingReviews??[]).some(r=>r.relocatedSupport)});
   need(x.ok&&same(x.nodes,s.nodes)&&same(x.segments,s.segments)&&same(x.receipts,review.fittingReviews),'All original circular elbow groups must be reviewed through the UI; arbitrary geometry changes refused.');
  }else need(same(original.nodes,s.nodes)&&same(original.segments,s.segments),'Original straight geometry changed; reference refused.');
  const wh=await previewCii14WeightHangerCase(noReceipt(s,'weightHangerCaseReview'),true);
  need(wh.ok&&same(wh.receipt,review.weightHangerCaseReview),'W+H review is stale or inconsistent: '+(wh.reason??'receipt mismatch'));
  let rigidRows=[];
  if(n.rigids.rows.length){
   const rw=await previewCii14RigidWeights(noReceipt(s,'rigidWeightReview'),true);
   need(rw.ok&&same(rw.receipt,review.rigidWeightReview),'Review all original rigid weights after current geometry: '+(rw.reason??'missing receipt'));
   rigidRows=rw.receipt.rows;
  }
  const origin=Object.values(s.nodes)[0].pos.slice(),records=new Map(src.records.map(r=>[r.id,r])),nativeByElement=new Map(n.memberInputs.rows.map(r=>[r.element,r])),rigidByMember=new Map(rigidRows.map(r=>[r.memberId,r]));
  const nodes=Object.entries(s.nodes).map(([id,v])=>{const [x,y,z]=sub(v.pos,origin);return {id,x,y,z,restraint:wh.receipt.restraints.anchors.includes(id)?'ANCHOR':'FREE'};});
  const ledger=[],accounted=new Set(),seenRigids=new Set(),seenBends=new Set(),bendByElement=new Map(n.bends.rows.map(r=>[r.element,r]));
  const segments=s.segments.map(m=>{
   const rec=records.get(m.properties?.sourceRecordId),element=Number(rec?.raw?.rawAttributes?.['CII-ELEMENT']),r=nativeByElement.get(element),rigid=rigidByMember.get(m.id),arc=m.properties.sourceElbowArc;
   need(r&&['PIPE','ELBOW','OLET','RIGID','FLANGE','VALVE'].includes(m.properties.type),'Unsupported or unowned member '+m.id);
   accounted.add(element);
   const D=r.odMm,t=r.wallMm,ins=r.insulationMm,rho=r.pipeDensityKgM3,rhoF=r.fluidDensityRawKgM3,rhoI=r.insulationDensityRawKgM3,E=r.coldModulusMPa,nu=r.poisson;
   need([D,t,ins,rho,rhoF,rhoI,E,nu].every(finite)&&D>2*t&&t>0&&ins>=0&&rho>=1&&rhoF>=0&&rhoI>=0&&E>0&&nu>0&&nu<.5&&near(D,m.properties.od_mm)&&near(t,m.properties.wall_mm),'Native section or cold mechanical/mass data unavailable or differs on E'+element);
   const L=arc?arc.radius*Math.PI/2:norm(sub(s.nodes[m.startNode].pos,s.nodes[m.endNode].pos));
   need(L>0&&finite(L),'Invalid reviewed physical length.');
   let type=m.properties.type,meta={densityKgM3:rho,modulusMPa:E,explicitModulusOverride:true,poisson:nu,fluidDensityKgM3:rhoF,insulationMm:ins,insulationDensityKgM3:rhoI};
   const fluidVol=Math.PI/4*(D-2*t)**2*L;
   let dry=Math.PI*t*(D-t)*L*rho*1e-9,fluid=fluidVol*rhoF*1e-9,insMass=Math.PI*ins*(D+ins)*L*rhoI*1e-9;
   if(rigid){
    need(['RIGID','FLANGE','VALVE'].includes(type)&&Math.abs(L-rigid.sourceLengthMm)<=.02,'Rigid reference requires concordant source span.');
    seenRigids.add(m.id);type='RIGID';dry=rigid.dryBodyMassKg;fluid=rigid.zeroWeight?0:fluid;insMass=rigid.zeroWeight?0:insMass*options.rigidInsulationFactor;
    Object.assign(meta,{rigid:true,massKg:dry,massScope:'OWNER',massBasis:'USER_OVERRIDE',massSource:'NATIVE_CII_DRY_WEIGHT_REFERENCE',fluidVolumeMm3:rigid.zeroWeight?0:fluidVol,insulationOdMm:D,insulationMm:rigid.zeroWeight?0:ins,insulationDensityKgM3:rhoI*options.rigidInsulationFactor,massCenterFraction:.5,massCenterOffsetMm:[0,0,0]});
   }else{
    need(!['RIGID','VALVE','FLANGE'].includes(type),'Missing native body weight on '+m.id);
    if(type==='OLET')type='PIPE'; // explicit centerline annulus reference
    if(type==='ELBOW'){
     const b=bendByElement.get(element);need(b&&arc&&finite(arc.radius)&&arc.radius>D/2&&near(arc.radius,b.radiusMm)&&near(arc.sweep,Math.PI/2)&&!seenBends.has(element),'Unreviewed or mismatched original native circular elbow radius.');seenBends.add(element);
     Object.assign(meta,{arc:{centerMm:sub(arc.center,origin),normal:unit(cross(sub(s.nodes[m.startNode].pos,arc.center),sub(s.nodes[m.endNode].pos,arc.center))),sweepRad:Math.PI/2},bendRadiusMm:arc.radius,bendingFlexibility:1,bendingStressFactor:1});
    }
   }
   ledger.push({memberId:m.id,element,sourceType:m.properties.type,referenceType:type,lengthMm:L,section:{D,t},coldE:E,poisson:nu,nativeDensityKgM3:rho,nativeFluidDensityKgM3:rhoF,nativeInsulationDensityKgM3:rhoI,dryKg:dry,fluidKg:fluid,insulationKg:insMass,totalKg:dry+fluid+insMass});
   return {id:m.id,startNodeId:m.startNode,endNodeId:m.endNode,type,diameter:D,thickness:t,material:'NATIVE_EXPLICIT_COLD_PROPERTIES',meta};
  });
  for(const r of review.fittingReviews??[])for(const m of r.members.filter(v=>v.consumed)){const old=original.segments.find(x=>x.id===m.id),rec=records.get(old?.properties?.sourceRecordId);need(rec,'Unaccounted consumed fitting leg.');accounted.add(Number(rec.raw.rawAttributes['CII-ELEMENT']));}
  need(n.memberInputs.rows.every(x=>accounted.has(x.element))&&seenRigids.size===rigidRows.length&&seenBends.size===n.bends.rows.length,'A native element or rigid owner was not accounted for.');
  const input={geometry:{unit:'mm',nodes,segments},settings:{accelerationMmS2:wh.receipt.gravityMmS2,thermalEnabled:false,pressureMPa:0,linearSolver:'sparse',contacts:wh.receipt.restraints.faces,nodeOverrides:{[wh.receipt.hanger.nodeId]:{loads:{z:wh.receipt.hanger.forceN[2]}}},arcMaxAngleDeg:5,arcFormulation:'chord',includeMovements:true}};
  const massKg=ledger.reduce((a,r)=>a+r.totalKg,0),maxSpanMm=Math.max(1,...nodes.map(v=>norm([v.x,v.y,v.z]))),inputSha256=await ptsIsoDiagnosticInputSha(input);
  return {ok:true,input,ledger,massKg,maxSpanMm,inputSha256,sourceSha256:n.sourceSha256,sourceElements:n.memberInputs.rows.length,loopMaximumMm:Math.max(0,...n.geometry.cycles.map(x=>x.magnitudeMm)),options:{...options},engine:PTS_ISO_UPSTREAM,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
 }catch(e){return fail(String(e.message??e));}
}
export async function runCii14WeightHangerBenchmark(s,preview){
 if(!preview?.ok||preview.baseSource!==s.sourceModel||preview.baseNodes!==s.nodes||preview.baseSegments!==s.segments||preview.revision!==s.modelRevision||preview.epoch!==s.interactionEpoch||s.interactionMode!=='edit')return {status:'NOT_QUALIFIED',message:'Stale or unavailable reference input.',physical:null};
 const p=await previewCii14WeightHangerBenchmark(s,preview.options);
 if(!p.ok||p.inputSha256!==preview.inputSha256)return {status:'NOT_QUALIFIED',message:p.reason??'Reference input digest changed.',physical:null};
 try{
  const {createIso3dEngine}=await import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js'),r=createIso3dEngine().runSolver('spatial-frame-3d',p.input),v=r.results;
  const scale=Math.max(1,p.massKg*9.80665),fzTol=scale*1e-6,momentTol=scale*p.maxSpanMm*1e-6;
  const eq=v?.globalEquilibrium,finite6=x=>Array.isArray(x)&&x.length===6&&x.every(finite),expectedReactionZ=p.massKg*9.80665-p.input.settings.nodeOverrides[Object.keys(p.input.settings.nodeOverrides)[0]].loads.z;
  const allNodes=p.input.geometry.nodes.map(x=>v?.nodeResults?.[x.id]),netReaction=allNodes.reduce((v,n)=>v+(n?.reaction?.[2]??NaN),0);
  need(r.status==='CALCULATED'&&v.contactConverged===true&&v.massProperties?.complete&&near(v.totalMassKg,p.massKg,1e-8)&&finite6(eq)&&eq.slice(0,3).every(x=>Math.abs(x)<=fzTol)&&eq.slice(3).every(x=>Math.abs(x)<=momentTol)&&finite(v.freeResidualMax)&&v.freeResidualMax<=Math.max(.001,fzTol)&&allNodes.every(x=>finite6(x?.reaction)&&finite6(x?.displacement))&&Math.abs(netReaction-expectedReactionZ)<=fzTol,'Pinned engine did not pass complete contact, mass and signed equilibrium checks.');
  return {status:'REFERENCE_CALCULATED',engineeringQualified:false,sourceRelease:'BLOCKED',inputSha256:p.inputSha256,sourceSha256:p.sourceSha256,engine:p.engine,massKg:p.massKg,expectedReactionZ,netReactionZ:netReaction,freeResidualMax:v.freeResidualMax,globalEquilibrium:eq,forceToleranceN:fzTol,momentToleranceNmm:momentTol,physical:{nodeResults:v.nodeResults,componentResults:v.componentResults,contact:v.contact,rigidResults:v.rigidResults,totalMassKg:v.totalMassKg},input:p.input,ledger:p.ledger};
 }catch(e){return {status:'NOT_QUALIFIED',message:String(e.message??e),physical:null};}
}
