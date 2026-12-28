// Bounded, source-independent reference cases. Only fixed synthetic controls
// can enter this path; no model, edit, source archive or case settings accepted.
// The independent Euler-Bernoulli / rigid kinematic oracle manufactures a
// known equilibrium and never uses the vendor matrix/contact routines.
import {PTS_ISO_UPSTREAM,ptsIsoDiagnosticInputSha} from './ptsIso3dApi.js';
import {COMPOUND_REFERENCE_INPUTS} from './fixtures/compoundContactReferenceInputs.js';
export const COMPOUND_REFERENCE_SCHEMA='sa-pts-compound-contact-reference/v1';
export const COMPOUND_REFERENCE_TASK='pts-compound-contact-reference';
export const COMPOUND_REFERENCE_CASES=Object.freeze([
 {id:'SLOPE_005_Z_SLIP',label:'0.5% slope · Z up · REST + guide + axial stop'},
 {id:'SLOPE_025_Z_SLIP',label:'25% slope · Z up · REST + guide + axial stop'},
 {id:'SLOPE_005_Z_REVERSE',label:'0.5% slope · reverse guide/stop'},
 {id:'SLOPE_025_Z_REVERSE',label:'25% slope · reverse guide/stop'},
 {id:'SLOPE_005_Y_SLIP',label:'0.5% slope · Y up · rotated support frame'},
 {id:'SLOPE_ZERO_GUIDE',label:'Sloped · zero-gap bilateral guide + positive stop'},
 {id:'SLOPE_ZERO_STOP',label:'Sloped · positive guide + zero-gap bilateral stop'},
 {id:'RIGID_JOINT_Z_SLIP',label:'Orthogonal rigid joint · Z up · positive friction'},
 {id:'RIGID_JOINT_Y_SLIP',label:'Orthogonal rigid joint · Y up · positive friction'},
 {id:'RIGID_JOINT_OPEN',label:'Orthogonal rigid joint · lift-off'},
 {id:'LOCKED_COMPOUND',label:'All translations locked · indeterminate friction split'},
]);
const E=200000,nu=.3,L=3000,D=114.3,t=6,rho=7850,A=Math.PI/4*(D**2-(D-2*t)**2),I=Math.PI/64*(D**4-(D-2*t)**4),G=E/(2*(1+nu)),J=2*I;
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),scale=(a,s)=>a.map(x=>x*s),add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=a=>Math.hypot(...a),unit=a=>scale(a,1/norm(a)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],proj=(a,b)=>scale(b,dot(a,b)),sum=v=>v.reduce(add,[0,0,0]),zero=()=>[0,0,0];
const mass=L*A*rho*1e-9;
const rotate=(p,up)=>up==='Y'?[p[0],p[2],-p[1]]:p; // proper rotation, identical wrench transformation
const met=()=>({densityKgM3:rho,fluidDensityKgM3:0,insulationMm:0,modulusMPa:E,poisson:nu,explicitModulusOverride:true});
const node=(id,p,restraint='FREE')=>({id,x:p[0],y:p[1],z:p[2],restraint});
const member=(id,a,b,type='PIPE',meta={})=>({id,startNodeId:a,endNodeId:b,type,diameter:D,thickness:t,material:'SYNTHETIC_EXPLICIT',meta:{...met(),...meta}});
const load=(f,m=zero())=>({loads:Object.fromEntries(['x','y','z','rx','ry','rz'].map((x,i)=>[x,[...f,...m][i]]))});
const face=(id,nodeId,normal,gapMm,frictionCoefficient=0,bilateral=false)=>({id,nodeId,axis:'CUSTOM',normal,gapMm,frictionCoefficient,...(bilateral?{bilateral:true}:{})});
const settings=(contacts,nodeOverrides)=>({accelerationMmS2:zero(),thermalEnabled:false,pressureMPa:0,modulusMPa:E,poisson:nu,includeMovements:true,linearSolver:'sparse',contacts,nodeOverrides});
const pairRows=(name,n,gap,bilateral=false)=>bilateral?[face(name+'_BILATERAL','B',n,0,0,true)]:[face(name+'_NEG','B',n,gap),face(name+'_POS','B',scale(n,-1),gap)];
const expectedFace=(f,u,R,fr=zero(),mode='NORMAL')=>({id:f.id,mode,normal:f.normal,normalReactionN:R,clearanceMm:dot(u,f.normal)+f.gapMm,frictionGlobalN:fr,frictionLimitN:f.frictionCoefficient*Math.abs(R),slipGlobalMm:sub(u,proj(u,f.normal))});
const scope='SOURCE_INDEPENDENT_FIXED_SYNTHETIC_REFERENCE';
function slopeCase(id){
 const slope=id.includes('025')?.25:.005,upAxis=id.includes('_Y_')?'Y':'Z',side=id.includes('REVERSE')?-1:1;
 const isZeroGuide=id==='SLOPE_ZERO_GUIDE',isZeroStop=id==='SLOPE_ZERO_STOP';
 const e=rotate(unit([1,0,slope]),upAxis),up=rotate([0,0,1],upAxis),g=unit(cross(up,e)),p=scale(e,L);
 const dz=0,ga=isZeroGuide?0:.4,sa=isZeroStop?0:.6;
 // Exact axial and lateral constraints plus global vertical rest. No snapping
 // of a sloping axial stop onto the closest cardinal axis.
 const u=rotate([(-side*sa-dz*slope/Math.hypot(1,slope))*Math.hypot(1,slope),-side*ga,dz],upAxis);
 const net=add(scale(proj(u,e),E*A/L),scale(sub(u,proj(u,e)),3*E*I/L**3));
 const theta=scale(cross(e,net),L**2/(2*E*I));
 const fr=scale(unit(sub(u,proj(u,up))),-.3*1000);
 const rg=side*200,rs=side*400,reaction=sum([scale(up,1000),scale(g,rg),scale(e,rs),fr]);
 const f=sub(net,reaction);
 const cont=[face('REST','B',up,0,.3),...pairRows('GUIDE',g,ga,isZeroGuide),...pairRows('STOP',e,sa,isZeroStop)];
 const expected=cont.map(c=>{
  if(c.id==='REST')return expectedFace(c,u,1000,fr,'SLIP');
  const isGuide=c.id.startsWith('GUIDE'),R=isGuide?rg:rs;
  if(c.bilateral)return expectedFace(c,u,R,zero(),'NORMAL');
  const active=c.id.endsWith(side>0?'NEG':'POS');return expectedFace(c,u,active?Math.abs(R):0,zero(),active?'NORMAL':'OPEN');
 });
 return {input:{geometry:{unit:'mm',nodes:[node('A',zero(),'ANCHOR'),node('B',p)],segments:[member('P','A','B')]},settings:settings(cont,{B:load(f)})},
  expected:{upAxis,slope,tangent:e,lateral:g,displacements:{A:[0,0,0,0,0,0],B:[...u,...theta]},anchor:[...scale(net,-1),...scale(cross(p,net),-1)],contacts:expected,massKg:mass,rigids:{}}};
}
function rigidCase(id){
 const upAxis=id.includes('_Y_')?'Y':'Z',open=id==='RIGID_JOINT_OPEN',r=x=>rotate(x,upAxis),up=r([0,0,1]),e=r([1,0,0]),B=r([L,0,0]),rC=r([300,0,0]),rD=r([300,250,0]),C=add(B,rC),DT=add(B,rD);
 const F=r([500,700,open?120:-120]),M=r([12000,8000,10000]),Fp=sub(F,proj(F,e)),Mp=sub(M,proj(M,e));
 const uB=sum([scale(proj(F,e),L/E/A),scale(Fp,L**3/(3*E*I)),scale(cross(M,e),L**2/(2*E*I))]);
 const theta=sum([scale(proj(M,e),L/(G*J)),scale(Mp,L/(E*I)),scale(cross(e,F),L**2/(2*E*I))]);
 const uC=add(uB,cross(theta,rC)),uD=add(uB,cross(theta,rD)),R=open?0:1000,mu=.3;
 const fr=open?zero():scale(unit(sub(uC,proj(uC,up))),-mu*R),rc=add(scale(up,R),fr),f=sub(F,rc),m=sub(sub(M,cross(rD,f)),cross(rC,rc));
 const rigid=massKg=>({rigid:true,massKg,massScope:'OWNER',massBasis:'USER_OVERRIDE',massSource:'SYNTHETIC_EXPLICIT',fluidMassKg:0,massCenterFraction:.5,massCenterOffsetMm:zero()});
 const cont=face('REST','C',up,open?0:-dot(uC,up),mu);
 return {input:{geometry:{unit:'mm',nodes:[node('A',zero(),'ANCHOR'),node('B',B),node('C',C),node('D',DT)],segments:[member('P','A','B'),member('R1','B','C','RIGID',rigid(10)),member('R2','C','D','RIGID',rigid(20))]},settings:settings([cont],{D:load(f,m)})},
  expected:{upAxis,displacements:{A:[0,0,0,0,0,0],B:[...uB,...theta],C:[...uC,...theta],D:[...uD,...theta]},anchor:[...scale(F,-1),...scale(add(M,cross(B,F)),-1)],contacts:[expectedFace(cont,uC,R,fr,open?'OPEN':'SLIP')],massKg:mass+30,
  rigids:{R1:{force:F,moment:M,mass:10,cog:add(B,scale(rC,.5))},R2:{force:f,moment:add(m,cross(sub(rD,rC),f)),mass:20,cog:add(C,scale(sub(rD,rC),.5))}}}};
}
export function buildCompoundReference(caseId){
 if(!COMPOUND_REFERENCE_CASES.some(x=>x.id===caseId))throw Error('Unknown fixed reference.');
 // With all three independent translation constraints locked, stick friction
 // and guide/stop reactions are not uniquely identifiable. Show two feasible
 // signed decompositions of the same resultant; never call either unique.
 if(caseId==='LOCKED_COMPOUND'){
  const e=unit([1,0,.005]),up=[0,0,1],g=[0,1,0],r1=1000,g1=200,s1=400,fr1=zero();
  const s2=s1+50,fr2=[-50*e[0],-50,0],g2=g1+50,r2=r1-50*e[2];
  const combine=(r,gf,s,fr)=>sum([scale(up,r),scale(g,gf),scale(e,s),fr]);
  return {nonunique:true,expected:{tangent:e,lateral:g,displacement:zero(),splitA:{rest:r1,guide:g1,stop:s1,friction:fr1,resultant:combine(r1,g1,s1,fr1)},splitB:{rest:r2,guide:g2,stop:s2,friction:fr2,resultant:combine(r2,g2,s2,fr2)}}};
 }
 const reference=caseId.startsWith('SLOPE')?slopeCase(caseId):rigidCase(caseId);
 // Exact canonical bytes across JS runtimes; reference arithmetic may differ
 // by roundoff but is independently judged using the predeclared tolerances.
 return {input:structuredClone(COMPOUND_REFERENCE_INPUTS[caseId]),expected:reference.expected};
}
const finite=Number.isFinite;
// Fixed tolerances set before comparing the reference suite: absolute
// 1e-6 N / 1e-7 mm / 1e-3 Nmm, same residual scale as earlier contact controls.
export function compareCompoundReference(frame,b){
 const errors=[],rows=[];
 const num=(path,actual,expected,tolerance)=>{const difference=finite(actual)?Math.abs(actual-expected):null;rows.push({path,actual:finite(actual)?actual:null,expected,difference,tolerance});if(difference===null||difference>tolerance)errors.push(path);};
 const vec=(p,a,e,tol)=>{e.forEach((v,i)=>num(p+'.'+i,a?.[i],v,tol));};
 const eq=(p,a,e)=>{rows.push({path:p,actual:a??null,expected:e,difference:a===e?0:1,tolerance:0});if(a!==e)errors.push(p);};
 const r=frame?.results;eq('status',frame?.status,'CALCULATED');eq('contactConverged',r?.contactConverged,true);
 for(const [id,d] of Object.entries(b.displacements)){vec('node.'+id+'.u',r?.nodeResults?.[id]?.displacement,d,1e-7);}
 for(let i=0;i<6;i++)num('anchor.'+i,r?.nodeResults?.A?.reaction?.[i],b.anchor[i],i<3?1e-6:1e-3);
 eq('contact.count',r?.contact?.records?.length,b.contacts.length);
 for(const c of b.contacts){const a=r?.contact?.records?.find(x=>x.id===c.id);eq(c.id+'.mode',a?.mode,c.mode);vec(c.id+'.normal',a?.normal,c.normal,1e-9);num(c.id+'.reaction',a?.normalReactionN,c.normalReactionN,1e-6);num(c.id+'.clearance',a?.clearanceMm,c.clearanceMm,1e-7);vec(c.id+'.friction',a?.frictionGlobalN,c.frictionGlobalN,1e-6);num(c.id+'.limit',a?.frictionLimitN,c.frictionLimitN,1e-6);vec(c.id+'.slip',a?.slipGlobalMm,c.slipGlobalMm,1e-7);}
 num('mass',r?.totalMassKg,b.massKg,1e-7);
 for(const [id,e] of Object.entries(b.rigids)){const a=r?.rigidResults?.[id];vec(id+'.force',a?.forceAtRootN,e.force,1e-6);vec(id+'.moment',a?.momentAtRootNmm,e.moment,1e-3);num(id+'.mass',a?.mass?.totalKg,e.mass,1e-7);vec(id+'.COG',a?.mass?.centerMm,e.cog,1e-7);eq(id+'.rigidNoPipeStress',a?.nominalMaxEquivalentStressMPa,null);}
 vec('global.forceResidual',r?.equilibriumWrench?.forceResidualN,zero(),1e-6);vec('global.momentResidual',r?.equilibriumWrench?.momentResidualNmm,zero(),1e-3);num('freeResidual',r?.freeResidualMax,0,1e-6);
 return {rows,errors};
}
let engine;
const held=(message,extra={})=>({status:'NOT_QUALIFIED',message,engineeringQualified:false,authority:scope,result:null,...extra});
export async function runCompoundContactReference(request){
 if(!request||Object.getPrototypeOf(request)!==Object.prototype||Reflect.ownKeys(request).length!==2||request.schema!==COMPOUND_REFERENCE_SCHEMA||typeof request.caseId!=='string'||!COMPOUND_REFERENCE_CASES.some(c=>c.id===request.caseId))return held('Only a named fixed synthetic control is permitted; no source or model inputs.');
 const caseId=request.caseId,b=buildCompoundReference(caseId);
 if(b.nonunique)return held('Ideal stick plus three independent locked translations does not uniquely determine the component friction load split. Review physical tangential stiffness or a qualified load-sharing law.',{nonunique:b.expected,caseId,engine:PTS_ISO_UPSTREAM});
 try{
  const inputSha256=await ptsIsoDiagnosticInputSha(b.input);engine??=import('../../vendors/pts-iso3d/src/iso3d/solvers/isoSolverRegistry.js').then(m=>m.createIso3dEngine());
  const frame=(await engine).runSolver('spatial-frame-3d',b.input),comparison=compareCompoundReference(frame,b.expected);
  const receipt={caseId,inputSha256,engine:PTS_ISO_UPSTREAM,authority:scope,engineeringQualified:false};
  if(comparison.errors.length)return held('Independent reference mismatch; physical results withheld.',{receipt,failures:comparison.errors,solverDisposition:{status:frame.status,converged:frame.results?.contactConverged??false,iterations:frame.results?.contact?.iterations??null,warnings:frame.results?.contact?.warnings??[]}});
  return {status:'REFERENCE_VERIFIED',message:'Independent signed vector / rigid kinematic comparisons passed. Synthetic, single-increment reference only.',receipt,engineeringQualified:false,authority:scope,result:{expected:b.expected,comparisons:comparison.rows,frame:frame.results}};
 }catch(e){return held(String(e.message??e));}
}
