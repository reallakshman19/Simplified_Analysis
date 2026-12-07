import {mergeEngineeringSettings} from '../../settings/resolveFrameSettings.js';
import {estimateFlangeRadiusIn} from './dbUtils.js';
import {solveRackLoopOrder} from './solveRackLoopOrder.js';
import {solveRackLayout} from './solveRackLayout.js';
import {solveSpatialFrame} from '../frame/solveSpatialFrame.js';

const FT=304.8;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
function axisDistance(a,b,c,d){let q=0;for(let i=0;i<3;i++){const lo=Math.max(Math.min(a[i],b[i]),Math.min(c[i],d[i])),hi=Math.min(Math.max(a[i],b[i]),Math.max(c[i],d[i]));q+=Math.max(0,lo-hi)**2;}return Math.sqrt(q);}
const position=n=>[n.x,n.y,n.z];
const support=(r,tag)=>({sketcherSupport:{restraint:r,supportTag:tag}});
const anchor={x:true,y:true,z:true,rx:true,ry:true,rz:true};

// Generates continuous lines through shared anchors; independent pipes do not
// share DOFs. Loads are summed only at coincident station/elevation support groups.
export function solveRackProject(project={}){
 const lines=project.lines??[],g=project.globalSettings??{},ss=project.structuralSettings??{},bays=g.bays??[{id:'B1',spanFt:g.anchorDistanceFt??200,centerFraction:.5}];
 const warnings=[],bayResults=[],geometries={},frameResults={},supportGroups={},clearancePairs=[];
 if(!Array.isArray(lines)||!lines.length||!Array.isArray(bays)||!bays.length||bays.some(b=>!finite(b.spanFt)||b.spanFt<=0))return {status:'UNDEFINED',warnings:['Rack needs lines and positive bay spans.'],bayResults,geometries,frameResults,supportGroups,clearancePairs};
 const spanMax=Math.max(...bays.map(b=>b.spanFt));
 if(new Set(lines.map(l=>l.id)).size!==lines.length||new Set(bays.map(b=>b.id)).size!==bays.length)return {status:'UNDEFINED',warnings:['Duplicate line or bay identifiers; assign distinct IDs.'],bayResults,geometries,frameResults,supportGroups,clearancePairs};
 const sizeBay=bay=>solveRackLoopOrder(lines.map(l=>mergeEngineeringSettings(l,l.bayOverrides?.[bay.id])),{...g,...bay,anchorDistanceFt:bay.spanFt,expansionLengthFactor:bay.expansionLengthFactor??g.expansionLengthFactor??.5,constantsSource:'project',strictData:true},g.methodology??'GUIDED_CANTILEVER');
 const sizingByBay=bays.map(sizeBay);
 const layoutLines=lines.map(l=>{
  const candidates=sizingByBay.map(b=>b.lines.find(x=>x.id===l.id)).filter(x=>x&&finite(x.deltaIn));
  const worst=candidates.reduce((a,b)=>!a||Math.abs(b.deltaIn)>Math.abs(a.deltaIn)?b:a,null);
  if(!worst){warnings.push(l.id+': section or material undefined; input retained, omitted from numerical layout.');return null;}
  const envelope=c=>Math.max(c.props.OD*12.7+(c.insulationThk??0),c.hasFlange===false?0:c.flangeOdMm!=null?c.flangeOdMm/2:estimateFlangeRadiusIn(c.sizeNps,c.flange)*25.4);
   const governingRadius=Math.max(...candidates.map(envelope));
   return {...l,rackDesignDeltaIn:worst.deltaIn,rackDesignEnvelopeRadiusMm:governingRadius,loop_order:l.loop_order??Math.max(...candidates.map(x=>x.loopOrder))};
 }).filter(Boolean);
 const layout=solveRackLayout(layoutLines,{...g,anchorDistanceFt:spanMax},{...ss,spacingMethod:'envelope'});
 warnings.push(...layout.diagnostics.map(x=>x.message),...layout.warnings.map(x=>x.message));
 const clearance=ss.rackSpacingMargin??100,nesting=ss.loopNestingStepMm??1200,minWidth=ss.minLoopWidthMm??2500,minHeight=ss.minLoopHeightMm??2000;
 if(![clearance,nesting,minWidth,minHeight].every(x=>finite(x)&&x>=0))return {status:'UNDEFINED',warnings:['Invalid loop dimension or spacing input.'],layout,bayResults,geometries,frameResults,supportGroups,clearancePairs};
 let start=0;
 for(let bi=0;bi<bays.length;bi++){
  const bay=bays[bi],span=bay.spanFt*FT,center=start+span*(bay.centerFraction??.5);
  const sized=sizingByBay[bi];
  const results=[];
  for(const tier of [...new Set(layout.layout.map(l=>l.tier))]){
   const ordered=layout.layout.filter(l=>l.tier===tier).sort((a,b)=>a.x_mm-b.x_mm);
   let prev=null;
   for(const pos of ordered){
    const line=sized.lines.find(l=>l.id===pos.id);if(!line||!finite(line.L_req_ft)||!(line.props.wallIn>0)){warnings.push(bay.id+'/'+pos.id+': section or sizing unavailable');continue;}
    const effective=line,override=effective.loopDimensions??{},localEnvelopeRadiusMm=Math.max(line.props.OD*12.7+(line.insulationThk??0),line.hasFlange===false?0:line.flangeOdMm!=null?line.flangeOdMm/2:estimateFlangeRadiusIn(line.sizeNps,line.flange)*25.4);
    const separation=prev?Math.max(nesting,prev.envelopeRadiusMm+pos.envelopeRadiusMm+clearance):0;
    const w=override.widthMm??Math.max(minWidth,prev?prev.widthMm+2*separation:0);
    const h=override.heightMm??Math.max(minHeight,(line.L_req_ft*FT-w)/2,prev?prev.topMm+separation-pos.x_mm:0);
    const x1=center-w/2,x2=center+w/2,top=pos.x_mm+h;
    const item={id:line.id,bayId:bay.id,tier,deltaIn:line.deltaIn,requiredLengthFt:line.L_req_ft,loopOrder:line.loopOrder,widthMm:w,heightMm:h,topMm:top,baselineMm:pos.x_mm,elevationMm:pos.y_mm,startMm:start,endMm:start+span,centerMm:center,envelopeRadiusMm:pos.envelopeRadiusMm,localEnvelopeRadiusMm,section:line.props,geometryDefined:finite(w)&&finite(h)&&w>0&&h>0&&x1>start&&x2<start+span};
    results.push(item);prev=item;
    if(!item.geometryDefined){warnings.push(bay.id+'/'+line.id+': loop exceeds anchor bay; edit dimensions or center.');continue;}
    if(2*h+w<line.L_req_ft*FT)warnings.push(bay.id+'/'+line.id+': explicit dimensions below simplified required length.');
    const model=geometries[line.id]??={unit:'mm',nodes:[],segments:[]};
    const prefix=line.id+'-'+bay.id,first=model.nodes.at(-1);
    if(first&&Math.abs(first.x-start)>1e-6){warnings.push(line.id+': previous bay disconnected; skipped spatial solve.');model.incomplete=true;continue;}
    const xyz=(x,y)=>[x,y,pos.y_mm];
    const leftSupport=start+Math.min(span*.1,(x1-start)/2),rightSupport=start+span-Math.min(span*.1,(start+span-x2)/2);
    const points=[[start,pos.x_mm,'ANCHOR','A-'+start],[leftSupport,pos.x_mm,'SUPPORT','S-'+leftSupport],[x1,pos.x_mm,'FREE'],[x1,top,'FREE'],[x2,top,'FREE'],[x2,pos.x_mm,'FREE'],[rightSupport,pos.x_mm,'SUPPORT','S-'+rightSupport],[start+span,pos.x_mm,'ANCHOR','A-'+(start+span)]];
    const props={od_mm:line.props.OD*25.4,wall_mm:line.props.wallIn*25.4,corrosionMm:line.props.corrosionMm,millTolerance:line.props.millTolerance,thermalStrain:line.props.expansionInPer100ft/1200,modulusMPa:line.props.E*.006894757293168,fluidDensityKgM3:effective.fluidDensityKgM3??g.fluidDensityKgM3??0,densityKgM3:effective.densityKgM3??g.densityKgM3??7850,insulationMm:effective.insulationThk??0,insulationDensityKgM3:effective.insulationDensityKgM3??g.insulationDensityKgM3??120,...Object.fromEntries(['stiffnessFactor','bendingFlexibility','shearModulusMPa','poisson'].filter(k=>effective[k]!==undefined).map(k=>[k,effective[k]]))};
    let prior=null;
    points.forEach(([x,y,restraint,tag],i)=>{
     const id=i===0&&first?first.id:prefix+'-N'+i;
     if(!(i===0&&first))model.nodes.push({id,x,y,z:pos.y_mm,restraint,meta:{...(tag?support(restraint==='ANCHOR'?anchor:{z:true},tag):{}),...(tag?{rackGroup:tag+'-T'+tier}:{}),sketcherType:restraint.toLowerCase()}});
     if(prior)model.segments.push({id:prefix+'-S'+i,startNodeId:prior,endNodeId:id,type:'PIPE',material:line.material,diameter:line.sizeNps*25.4,thickness:props.wall_mm,meta:{...props}});
     prior=id;
    });
   }
  }
  bayResults.push({id:bay.id,spanFt:bay.spanFt,startMm:start,endMm:start+span,lines:results,sortedLineIds:sized.sortedLineIds});start+=span;
 }
 const ids=Object.keys(geometries);
 for(const id of ids){
  const model=geometries[id];
  if(model.incomplete||model.nodes[0]?.x!==0||model.nodes.at(-1)?.x!==start){warnings.push(id+': incomplete geometry; spatial result undefined.');continue;}
  const result=solveSpatialFrame(model,{tInstall:70,tOperate:70,accelerationMmS2:g.accelerationMmS2??[0,0,-9806.65],poisson:g.poisson??.3,...(g.frameSettings??{})});
  frameResults[id]=result;
  if(result.status!=='CALCULATED'){warnings.push(...result.warnings);continue;}
  for(const n of model.nodes){
   const key=n.meta.rackGroup;if(!key)continue;
   const r=result.nodeResults[n.id].reaction;
   const f=supportGroups[key]??={id:key,stationMm:n.x,elevationMm:n.z,forceN:[0,0,0],momentNmm:[0,0,0],contributors:[]};
   // Transfer each nodal reaction to the common tier/station origin (x,0,z).
   const y=n.y; const transferred=[r[3]+y*r[2],r[4],r[5]-y*r[0]];
   for(let i=0;i<3;i++){f.forceN[i]+=r[i];f.momentNmm[i]+=transferred[i];}
   f.contributors.push({lineId:id,nodeId:n.id,positionMm:position(n),reaction:r});
  }
 }
 // Exact centerline distance for axis-aligned route segments; pipe/insulation
 // envelope only, not deflected geometry, fitting envelopes or steelwork.
 for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  const a=geometries[ids[i]],b=geometries[ids[j]],an=new Map(a.nodes.map(n=>[n.id,position(n)])),bn=new Map(b.nodes.map(n=>[n.id,position(n)]));
  let minimum=Infinity,critical=null;
  for(const x of a.segments)for(const y of b.segments){
   const d=axisDistance(an.get(x.startNodeId),an.get(x.endNodeId),bn.get(y.startNodeId),bn.get(y.endNodeId))-(x.meta.od_mm+y.meta.od_mm)/2-x.meta.insulationMm-y.meta.insulationMm;
   if(d<minimum){minimum=d;critical=[x.id,y.id];}
  }
  clearancePairs.push({a:ids[i],b:ids[j],minimumClearanceMm:minimum,criticalSegments:critical,requestedClearanceMm:clearance});
  if(minimum<clearance)warnings.push(ids[i]+'/'+ids[j]+': undeformed insulation clearance below requested minimum.');
 }
 const mass=Object.values(frameResults).reduce((s,r)=>s+(r.totalMassKg??0),0);
 const force=Object.values(supportGroups).reduce((s,r)=>s.map((v,i)=>v+r.forceN[i]),[0,0,0]);
 return {status:Object.values(frameResults).filter(f=>f.status==='CALCULATED').length===lines.length?'CALCULATED':Object.values(frameResults).some(f=>f.status==='CALCULATED')?'PARTIAL':'UNDEFINED',layout,bayResults,geometries,frameResults,supportGroups,clearancePairs,totalMassKg:mass,totalSupportForceN:force,warnings:[...new Set(warnings)],assumptions:['Simplified sizing uses effective expansion span; spatial frame uses actual full bay geometry and thermal strain.','Nested loops are axis-aligned, positive lateral direction. Clearance is static pipe/insulation only; flange section envelope checked separately.','Linear bilateral supports; no friction/contact, nonlinear lift-off, structural steel sizing or detailed fitting stress.','Support moments transported to each tier/station origin at lateral coordinate zero; signs are reactions on pipes (opposite signs load the rack steel).']};
}
