// Frozen dimensioned manual recipe: no UXML importer, source graph, or source IDs are used.
import {routeHistoryTransaction} from '../../src/sketcher/commands/routeTransaction.js';
import {fitCatalogueElbow} from '../../src/sketcher/commands/fitCatalogueElbow.js';
import {fitReducingTee,fitConcentricReducer,fitReviewedOlet} from '../../src/sketcher/commands/fitCatalogueBranch.js';
import {previewAuthoredSupport,commitAuthoredSupport} from '../../src/sketcher/commands/authoredSupport.js';
const source='WT01 reviewed measured dimensions; scaled geometry, NOT a catalogue row';
export function authorWt01(scale=2){
 let s={nodes:{},segments:[],sourceModel:null,interactionMode:'edit',history:{past:[],future:[]},modelRevision:0,interactionEpoch:0,draftingState:{isDrawing:false},defaultMaterial:'A106-B',workingPlane:'XY',workingElevation:0};
 const v=p=>p.map(x=>x*scale),nodeAt=p=>Object.keys(s.nodes).find(id=>Math.hypot(...s.nodes[id].pos.map((x,i)=>x-v(p)[i]))<1e-6);
 const spec=([nps,dn,od,w],line)=>({type:'PIPE',nps:nps*scale,bore:dn*scale,dn_mm:dn*scale,od_mm:od*scale,wall_mm:w*scale,schedule:'CUSTOM',material:'A106-B',lineId:line,operating:{designTemperature_C:250,designPressure_barg:15},materialDensity_kg_m3:7850,fluidDensity_kg_m3:1000,insulationThickness_mm:50*scale,insulationDensity_kg_m3:130,propertySource:source});
 const big=[8,200,219.1,8.18],mid=[6,150,168.3,7.11],small=[4,100,114.3,6.02],branch=[2,50,60.3,3.91];
 const draw=(pts,sections,line,types={})=>{
  s.draftingState={isDrawing:false};for(let i=0;i<pts.length;i++){const tx=routeHistoryTransaction(s,v(pts[i]),nodeAt(pts[i]));if(!tx)throw Error('Draw refused '+JSON.stringify(pts[i]));s={...s,...tx};if(i){const p=spec(sections[i-1],line),t=types[i-1];if(t){const dimensions=t==='FLANGE'?{flangeOdMm:345,flangeThicknessMm:27,flangeBoreMm:202.7,flangeHubBaseOdMm:246,flangeHubEndOdMm:219.1,flangeHubLengthMm:73}:t==='GASKET'?{gasketOdMm:279.4,gasketBoreMm:215.9,gasketThicknessMm:3.2}:{faceToFaceMm:292,valveOverallHeightMm:960,valveHandwheelDiaMm:350};p.authoredDimensions=Object.fromEntries(Object.entries(dimensions).map(([k,v])=>[k,v*scale]));p.referenceUnscaledMassKg=t==='FLANGE'?17.7:t==='GASKET'?.434:144;if(t==='FLANGE')p.flangeFacePort=i===2?'end':'start';Object.assign(p,{type:t,componentLength_mm:Math.hypot(...v(pts[i]).map((x,j)=>x-v(pts[i-1])[j])),componentLengthBasis:'EXPLICIT_MEASURED',componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'});}const last=s.segments.at(-1);s.segments=[...s.segments.slice(0,-1),{...last,type:p.type,properties:p}];}}
 };
 const A=[0,0,1000],C1=[3000,0,1000],C2=[3000,0,4000],T1=[3000,3000,4000],R=[3000,4500,4000],O=[3000,5500,4000],T2=[3000,6000,4000],C3=[3000,8000,4000],Z=[3000,8000,1500],C4=[7000,3000,4000];
 draw([A,[750.8,0,1000],[850.8,0,1000],[854,0,1000],[1146,0,1000],[1149.2,0,1000],[1249.2,0,1000],C1,C2,T1,R,O,T2,C3,Z],[big,big,big,big,big,big,big,big,big,big,mid,mid,mid,mid],'WT01-A',{1:'FLANGE',2:'GASKET',3:'VALVE',4:'GASKET',5:'FLANGE'});
 draw([T1,C4,[7000,3000,2000]],[mid,mid],'WT01-B1');draw([T2,[0,6000,4000]],[small],'WT01-B2');draw([O,[3000,5500,3727.75]],[branch],'WT01-A');
 const hit=(componentType,sect,row,extra={})=>({query:{componentType,nps:sect[0]*scale,schedule:'CUSTOM',...extra},row,source});
 const apply=(tx,w)=>{if(!tx)throw Error('Physical placement refused '+w);s={...s,...tx};};
 for(const [at,sect] of [[C1,big],[C2,big],[C3,mid],[C4,mid]]){const h=hit('ELBOW_90',sect,{angle_deg:90,c2e_mm:250*scale,od_mm:sect[2]*scale,dn:sect[1]*scale});apply(fitCatalogueElbow(s,nodeAt(at),h),'elbow '+at);}
 apply(fitReducingTee(s,nodeAt(T1),hit('TEE_REDUCING',big,{od_mm:big[2]*scale,c2e_mm:178*scale,branchC2e_mm:168*scale},{branchNps:mid[0]*scale})),'T1');
 apply(fitReducingTee(s,nodeAt(T2),hit('TEE_REDUCING',mid,{od_mm:mid[2]*scale,c2e_mm:143*scale,branchC2e_mm:130*scale},{branchNps:small[0]*scale})),'T2');
 apply(fitConcentricReducer(s,nodeAt(R),hit('REDUCER_CONCENTRIC',big,{largeEndOd_mm:big[2]*scale,overallLength_mm:152*scale},{branchNps:mid[0]*scale,branchSchedule:'CUSTOM'})),'reducer');
 apply(fitReviewedOlet(s,nodeAt(O),hit('OLET_WELDOLET',branch,{height_mm:38.1*scale}),'HOST_OD_SURFACE_TO_PORT'),'OLET');
 // Explicitly declared support stations; source leaves several gaps/rates blank.
 const supports=[[[2000,0,1000],'S-01','REST','Z'],[[3000,0,2500],'S-02','GUIDE','X'],[[3000,2000,4000],'S-03','REST','Z'],[[3000,5100,4000],'S-04','LINE_STOP','Y'],[A,'N1','ANCHOR','Z'],[Z,'N3','ANCHOR','Z'],[[5000,3000,4000],'S-05','REST','Z'],[[7000,3000,3000],'S-06','SPRING','Z'],[[7000,3000,2000],'N2','ANCHOR','Z'],[[1500,6000,4000],'S-07','REST','Z'],[[500,6000,4000],'S-08','GUIDE','Y']];
 for(const [at,tag,kind,axis] of supports){let target=nodeAt(at)?{nodeId:nodeAt(at)}:null;
  if(!target){const q=v(at);for(const p of s.segments){if(p.properties?.type!=='PIPE')continue;const a=s.nodes[p.startNode].pos,b=s.nodes[p.endNode].pos,d=b.map((x,i)=>x-a[i]),L=Math.hypot(...d),t=d.reduce((z,x,i)=>z+x*(q[i]-a[i]),0)/L;if(t>1e-6&&t<L-1e-6&&Math.hypot(...q.map((x,i)=>x-a[i]-d[i]*t/L))<1e-6){target={segmentId:p.id,datum:'start',distanceMm:t};break;}}}
  const preview=previewAuthoredSupport(s,target,{tag,kind,axis},'Z');apply(commitAuthoredSupport(s,preview),'support '+tag);
  if(tag==='S-05'){const id=s.selectedNodeId,n=s.nodes[id];s.nodes={...s.nodes,[id]:{...n,meta:{...n.meta,authoredSupport:{...n.meta.authoredSupport,law:{...n.meta.authoredSupport.law,additionalRestraints:[{kind:'GUIDE',frame:'PIPE',direction:'LATERAL',gap_mm:3*scale,unilateral:false}]},reason:'Compound rest + lateral guide; explicit scaled guide gap retained, native combined signed law unqualified.'}}}};}
 }
 // Measured noncatalogue values never become a qualified supplier/solver model.
 s.segments=s.segments.map(m=>m.properties?.type==='OLET'?{...m,properties:{...m.properties,authoredDimensions:{oletOdMm:88.9*scale,oletHeightMm:38.1*scale,oletWallMm:11.905*scale,outletBoreMm:65.09*scale},referenceUnscaledMassKg:.79,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'}}:m.properties?.type==='PIPE'?m:{...m,properties:{...m.properties,propertySource:source,componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'}});
 return s;
}
