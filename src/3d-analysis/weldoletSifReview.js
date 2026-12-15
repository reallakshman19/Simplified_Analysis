// Read-only B31J-2017 Table 1-1, Sketch 2.6. The source projection
// provides the existing Sketch 2.1 result and verified header evidence.
// No solver input is produced here.
export function weldoletSifReview(basis, compareWithCaesar=false) {
 if(!basis)return null;
 const {section,declaredRpMm,radiusState,header,welding}=basis;
 const {runOuterDiameter:od,runWallThickness:T,branchOuterDiameter:odB,branchWallThickness:t}=section;
 const d=odB-t,D=od-T,h=D/(2*T),q=d/D,v=t/T,r=d*500;
 const radiusSource=radiusState==='declared'?'ACCDB declared'
  :radiusState==='missing'&&compareWithCaesar?'CAESAR comparison (r/rp = 0.85)':null;
 const rpMm=radiusSource==='ACCDB declared'?declaredRpMm:radiusSource?r/.85:null;
 const result={rpMm,declaredRpMm,radiusSource,branchRatio:q};
 if(basis.hasOverrides)return {...result,warning:"Source declares SIF or stress-index overrides; generic review values are withheld."};
 if(!(T>0&&t>0&&od>2*T&&odB>2*t&&q>0&&q<.5&&h<=50&&d/(2*t)<=50&&v<=1.2&&welding))
  return {...result,warning:'Reduced, perpendicular Sketch 2.6 geometry is not established.'};
 if(!header.strict&&!(compareWithCaesar&&header.comparison))
  return {...result,warning:'Matching pipe is not established for two run diameters on each side.'};
 result.headerBasis=header.strict?'Continuous matching pipe':'CAESAR comparison: matching nominal section through non-adjacent rigid';
 const ratio=rpMm>0?Math.max(.6,r/rpMm):null, qc=Math.max(q,.5);
 const finite=values=>Array.isArray(values)&&values.length===3&&values.every(x=>Number.isFinite(x)&&x>0);
 const lowerRun=welding.run,lowerBranch=welding.branch;
 if(!finite(lowerRun)||!finite(lowerBranch))return {...result,warning:'Sketch 2.1 bound is unavailable.'};
 const cap=(value,lower,upper,floor)=>Math.min(Math.max(floor,upper),Math.max(floor,lower,value));
 const run=[
  cap(h**.43*q**.2,lowerRun[0],1.2*q**.5*h**.4*v**(-.35),1.5),
  cap((.02+.88*q-2.56*q*q+2.58*q**3)*h**.43,lowerRun[1],(qc-2.7*qc**2+2.62*qc**3)*h**.43*Math.max(.5,v)**(-.7),1),
  cap(1.3*h**.45*q**1.37,lowerRun[2],1.2*h**.46*Math.max(.15,v)**(-.45)*q**1.37,1),
 ];
 run[0]=Math.max(run[0],run[1]);
 let branch=null;
 if(ratio!==null){
  const thinBranchNote7=v<=.85&&D/T>=25?Math.max(1,(.75*v-.89*v*v+.18)*(D/T)**.34):1;
  const upperOb=(.038+2*q+2*q*q-3.1*q**3)*h**(2/3)*Math.max(.85,v)*thinBranchNote7;
  const ib=cap((.08+1.28*q-2.35*q*q+1.45*q**3)*h**.81*v*ratio,lowerBranch[0],
   Math.max(1.5,(.038+1.45*q-2.39*q*q+1.34*q**3)*h**.76*Math.max(1,v)**.74),1);
  const ob=cap((1.83*q-1.07*q**3)*h**.82*v*ratio**1.18,lowerBranch[1],Math.max(1.5,upperOb),1);
  const tb=cap(.77*h**(2/3)*v*q*q*ratio,lowerBranch[2],.45*h**.8*v**.29*q*q,1);
  branch=[ib,Math.max(ib,ob),tb];
 }
 const indices=values=>values?.map(i=>Math.max(1,Math.min(.75*i,Math.max(1,v)*Math.sqrt(i))))??null;
 return {...result,rOverRp:ratio,ratioLimited:ratio!==null&&r/rpMm<.6,
  run:{sif:run,ssi:indices(run)},branch:branch?{sif:branch,ssi:indices(branch)}:null,
  warning:branch?null:radiusState==='invalid'?'Invalid declared fitting radius; no substitute applied.':'Fitting radius was not declared. Branch factors are unavailable without the comparison assumption.'};
}
