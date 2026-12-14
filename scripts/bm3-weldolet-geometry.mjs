import {weldoletFlexibility,weldoletBranchSpringRates} from './bm3-weldolet-flexibility.mjs';

// CAESAR B31J Surface Node, geometry only. Directional flexibility and
// stress intensification are intentionally not inferred from this split.
const sub = (a,b) => a.map((x,i)=>x-b[i]);
const length = a => Math.hypot(...a);
const unit = a => a.map(x=>x/length(a));
const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0);
const straight = s => s && !['BEND','RIGID','VALVE','FLANGE','REDUCER'].includes(s.type)
  && !s.meta?.analysis?.rigid && !s.meta?.reducer && !s.meta?.analysis?.offset;
export function bm3WeldoletGeometry({edition, declarations, members, segments, existingTees=[], weldingFactors, lengthToMm, isUnset, allowNonAdjacentNominalRigid=false}) {
 const tees=[], unmodeled=[], sifEvidence=[];
 const byId=new Map(segments.map(s=>[s.id.replace(/^ACCDB\./u,''),s]));
 const requested=[...new Set(declarations.filter(r=>r.TYPE===5&&Number.isInteger(r.NODE)&&r.NODE>0).map(r=>r.NODE))];
 for(const node of requested){
  const nodeId='N:'+node;
  const records=declarations.filter(r=>r.NODE===node&&r.TYPE>0);
  const unresolved=reason=>unmodeled.push({nodeId,reason});
  if(edition!=='B31_3_2022_B31J_2017'){unresolved('No B31J surface rule for the selected edition');continue;}
  if(records.length!==1||!Number.isInteger(records[0].SIF_PTR)||records[0].SIF_PTR<=0){
   unresolved('No unique ACCDB weldolet declaration');continue;
  }
  const legs=members.filter(m=>m.from===nodeId||m.to===nodeId).map(m=>{
   const atStart=m.from===nodeId;
   const d=sub(atStart?m.endMm:m.startMm,atStart?m.startMm:m.endMm);
   return {m,atStart,d,section:byId.get(m.id)};
  });
  if(legs.length!==3||legs.some(l=>!(length(l.d)>0)||!straight(l.section))){
   unresolved('Requires three nondegenerate straight pipe legs');continue;
  }
  // Use a tight numerical tolerance for perpendicular, opposed axes;
  // lateral/offset cases are not approximated as perpendicular.
  const pairs=[[0,1,2],[0,2,1],[1,2,0]].filter(([i,j,k])=>
   dot(unit(legs[i].d),unit(legs[j].d))<-1+1e-8&&Math.abs(dot(unit(legs[i].d),unit(legs[k].d)))<=1e-6);
  if(pairs.length!==1){unresolved('No unique perpendicular branch and collinear header');continue;}
  const [i,j,k]=pairs[0], a=legs[i], b=legs[j], branch=legs[k];
  const D=a.section.diameter, T=a.section.thickness, d=branch.section.diameter;
  const arm=D*500;
  if(!(T>0&&D>2*T&&d>0&&d<=D&&D===b.section.diameter&&T===b.section.thickness&&length(branch.d)>arm+1e-5)){
   unresolved('Header section or remaining branch length cannot establish a surface');continue;
  }
  if([...existingTees,...tees].some(t=>t.branchId===branch.m.id)){
   unresolved('This member already has a branch-end condition');continue;
  }
  const continuous=(leg,allowRigid=allowNonAdjacentNominalRigid)=>{
   const axis=unit(leg.d), meanD=D-T;
   // Table 1-3 adjacency threshold, dimensionally expressed in mm.
   const adjacency=100*meanD*(meanD/T)**.4;
   let usedRigid=false;
   const target=2*(D-T)*1000;
   let distance=length(leg.d), next=leg.atStart?leg.m.to:leg.m.from;
   const visited=new Set([leg.m.id]);
   while(distance<target){
    const options=members.filter(m=>!visited.has(m.id)&&(m.from===next||m.to===next)).flatMap(m=>{
     const from=m.from===next, v=sub(from?m.endMm:m.startMm,from?m.startMm:m.endMm);
     return length(v)>0&&dot(unit(v),axis)>1-1e-8?[{m,v,from}]:[];
    });
    if(options.length!==1)return {ok:false,usedRigid};
    const {m,v,from}=options[0],s=byId.get(m.id);
    if(!s||s.diameter!==D||s.thickness!==T)return {ok:false,usedRigid};
    if(!straight(s)){
     if(!allowRigid||!s.meta?.analysis?.rigid||s.meta?.analysis?.offset||distance<=adjacency)return {ok:false,usedRigid};
     usedRigid=true;
    }
    visited.add(m.id);distance+=length(v);next=from?m.to:m.from;
   }
   return {ok:true,usedRigid};
  };
  const section={runOuterDiameter:D,runWallThickness:T,branchOuterDiameter:d,branchWallThickness:branch.section.thickness};
  const [left,right]=[continuous(a),continuous(b)];
  if(Number.isFinite(lengthToMm)&&lengthToMm>0&&typeof weldingFactors==='function'&&typeof isUnset==='function'){
   const raw=records[0].FTG_RO;
   const radiusState=raw==null||isUnset(raw)?'missing':Number.isFinite(raw)&&raw>0?'declared':'invalid';
   const lower=weldingFactors({...section,fittingQuality:'UNVERIFIED'}).displacementSifs;
   const bendTorsion=f=>[f.inPlaneBending,f.outOfPlaneBending,f.torsional];
   const hasOverrides=Object.entries(records[0]).some(([key,value])=>/^(SIF_(IN|OUT|TORSION|AXIAL|PRESSURE)$|STRESSINDEX_)/u.test(key)&&value!=null&&!isUnset(value));
   sifEvidence.push({nodeId,branchId:branch.m.id,runIds:[a.m.id,b.m.id],sourcePointer:records[0].SIF_PTR,section,radiusState,hasOverrides,
    declaredRpMm:radiusState==='declared'?raw*lengthToMm:null,
    header:{strict:continuous(a,false).ok&&continuous(b,false).ok,comparison:continuous(a,true).ok&&continuous(b,true).ok},
    welding:{run:bendTorsion(lower.run),branch:bendTorsion(lower.branch)}});
  }
  const factors=typeof weldingFactors==='function'&&left.ok&&right.ok?weldoletFlexibility(section,weldingFactors):null;
  const springs=factors&&Object.values(factors.run).every(k=>k===1)
   ?weldoletBranchSpringRates(factors.branch,branch.m.E_MPa,branch.m.G_MPa,d*1000,section.branchWallThickness*1000):null;
  const flexibility=springs?{branch:factors.branch,run:factors.run,modulusMPa:branch.m.E_MPa,rule:'B31J-2017 Table 1-1 Sketch 2.6',headerBasis:left.usedRigid||right.usedRigid?'CAESAR comparison: nominal section through non-adjacent rigid':'Continuous matching pipe section'}:null;
  tees.push({kind:(flexibility?'WELDOLET_DIRECTIONAL':'WELDOLET_SURFACE_ONLY'),nodeId,branchId:branch.m.id,end:branch.atStart?'START':'END',
   offsetMm:unit(branch.d).map(v=>v*arm),referenceY:unit(a.d),spring_NmmPerRad:null,rotationalSprings_NmmPerRad:springs??{},flexibility,
   flexibilityNote:flexibility?null:!left.ok||!right.ok?'Matching pipe is not established for two mean diameters on both sides':'Directional factors or spring basis are outside supported scope',
   runIds:[a.m.id,b.m.id],source:'ACCDB INPUT_SIFTEES / CAESAR B31J surface geometry',
   sourcePointer:records[0].SIF_PTR});
 }
 return {tees,unmodeled,sifEvidence};
}
