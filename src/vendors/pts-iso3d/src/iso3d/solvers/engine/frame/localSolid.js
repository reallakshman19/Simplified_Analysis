import {axisymmetricSolid} from './axisymmetricSolid.js';

export function solidIssue(spec){
 if(!spec||spec.enabled===false)return null;
 const rows=spec.solidStations;
 if(!Array.isArray(rows)||rows.length<2||rows.length>21||rows[0]?.fraction!==0||rows.at(-1)?.fraction!==1)
  return 'Use 2–21 profile stations with end fractions 0 and 1.';
 for(const [i,s] of rows.entries()){
  if(![s?.fraction,s?.odMm,s?.effectiveWallMm].every(Number.isFinite)||i&&s.fraction<=rows[i-1].fraction||
    !(s.odMm>2*s.effectiveWallMm&&s.effectiveWallMm>0))return 'Check station '+(i+1)+' order, OD and effective radial wall.';
 }
 if(!Number.isFinite(spec.poisson)||spec.poisson<0||spec.poisson>.48)return 'Enter Poisson ratio from 0 to 0.48.';
 if(!Number.isInteger(spec.layers)||spec.layers<4||spec.layers>16||!Number.isInteger(spec.divisions)||
  spec.divisions<4||spec.divisions>80||spec.divisions*(rows.length-1)>400)return 'Use 4–16 layers and 4–80 divisions per span, 400 total maximum.';
 if(!String(spec.source??'').trim())return 'Record profile source or screening assumption.';
 return null;
}
const circle=Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)]);
const point=(fraction,odMm,effectiveWallMm)=>({fraction,odMm,effectiveWallMm});
export function solidTemplate(){
 return {enabled:true,poisson:.3,layers:6,divisions:16,source:'',solidStations:[point(0,null,null),point(1,null,null)]};
}
export function suggestedSolid(s){
 const m=s.meta??{},taper=s.type==='REDUCER';
 if(!taper&&!(m.rigid||s.type==='RIGID'))return null;
 const wall=t=>t*(1-(m.millTolerance??0)/100)-(m.corrosionMm??0);
 const a=point(0,s.diameter,wall(s.thickness)),b=taper?point(1,m.outletOdMm,wall(m.outletWallMm)):{...a,fraction:1};
 const spec={...solidTemplate(),poisson:m.poisson??.3,solidStations:[a,b],
  source:taper?'Suggested concentric taper with piecewise linear transitions. Check eccentricity and contour.':
   'Suggested equivalent annulus from pipe dimensions. Replace with actual body profile.'};
 if(taper){
  // Smooth changes of slope using measured stations when available.
  spec.solidStations=[0,.125,.25,.5,.75,.875,1].map(t=>point(t,
   a.odMm+(b.odMm-a.odMm)*t*t*(3-2*t),a.effectiveWallMm+(b.effectiveWallMm-a.effectiveWallMm)*t));
  spec.divisions=16;
  spec.layers=12;
 }else{spec.divisions=s.type==='VALVE'?80:48;spec.layers=s.type==='VALVE'?12:8;}
 return solidIssue(spec)?null:spec;
}
function mesh(rows,L,n){
 const points=[];
 for(let i=1;i<rows.length;i++)for(let j=0;j<n;j++){
  // Grade the single-span body towards each loaded face.
  const t=rows.length===2?(1-Math.cos(Math.PI*j/n))/2:j/n;
  const a=rows[i-1],b=rows[i],mix=k=>a[k]+(b[k]-a[k])*t;
  const outer=mix('odMm')/2;
  points.push({z:L*mix('fraction'),outer,inner:outer-mix('effectiveWallMm')});
 }
 const end=rows.at(-1);
 points.push({z:L,outer:end.odMm/2,inner:end.odMm/2-end.effectiveWallMm});
 return points;
}

// FE solution for closed-end pressure and axial force. Apply a separate
// section envelope for non-axisymmetric loads. Keep both mesh peaks.
export function localSolid(spec,L,p,loadAt,forces,limit){
 if(!spec||spec.enabled===false)return null;
 try{
  const issue=solidIssue(spec);
  if(issue)throw Error(issue);
  if(!['CLOSED_END_EXTENSION','MEMBRANE_ONLY'].includes(p.axialBasis))
   throw Error('Local solid requires closed ends with pressure thrust outside the recovered axial force.');
  const axial=loadAt(0).axialN;
  function run(n,m){
   let peak=null;
   const modes=[null,null];
   // Keep a node at a centered point-mass plane on both grids.
   if(forces?.weight&&(spec.solidStations.length-1)*n%2)n++;
   const stations=mesh(spec.solidStations,L,n);
   axisymmetricSolid(stations,m,spec.poisson,p.internalMPa,p.externalMPa??0,axial,
    ({z,r,inner:a,outer:b},[zz,rr,hoop,rz],harmonic,corrected)=>{
     const load=loadAt(z),I=Math.PI*(b**4-a**4)/4;
     const direct=zz+(load.axialN-axial)/(Math.PI*(b*b-a*a));
     const bending=load.bendingResultantNmm*r/I;
     const torsion=load.torsionNmm*r/(2*I);
     const shear=load.transverseN*(b*b+a*b+a*a)/(3*I);
     const normal=direct+(direct>(rr+hoop)/2?bending:-bending);
     const combinedShear=Math.hypot(rz,torsion)+shear;
     const vm=Math.sqrt(((normal-rr)**2+(rr-hoop)**2+(hoop-normal)**2)/2+3*combinedShear**2);
     if(!Number.isFinite(vm))throw Error('Check local load and station units');
     if(!peak||vm>peak.stressMPa)peak={positionMm:z,radiusMm:r,stressMPa:vm,
      axialMPa:normal,radialMPa:rr,hoopMPa:hoop,rzMPa:rz,bendingMPa:bending,torsionMPa:torsion,shearBoundMPa:shear};
     if(harmonic)for(let i=0;i<2;i++){
      const [z0,r0,h0,s0]=corrected;
      const {planes,tau}=harmonic,y=planes[2*i],v=planes[2*i+1];
      for(const [c,s] of circle){
       const x=z0+c*y[0]+s*v[0],rad=r0+c*y[1]+s*v[1],h=h0+c*y[2]+s*v[2];
       const xr=s0+c*y[3]+s*v[3],xt=tau[0]+s*y[4]-c*v[4],rt=tau[1]+s*y[5]-c*v[5];
       const sq=((x-rad)**2+(rad-h)**2+(h-x)**2)/2+3*(xr*xr+xt*xt+rt*rt);
       if(!Number.isFinite(sq))throw Error('Invalid harmonic stress');
       if(!modes[i]||sq>modes[i].square)modes[i]={square:sq,stressMPa:Math.sqrt(sq),positionMm:z,radiusMm:r,
        angleDeg:(Math.atan2(s,c)*180/Math.PI+360)%360,axialMPa:x,radialMPa:rad,hoopMPa:h,rzMPa:xr,
        axialTangentialMPa:xt,radialTangentialMPa:rt,basis:i?'TANGENTIAL_SHEAR_FLOW':'UNIFORM_FACE_SHEAR'};
      }
     }
    },forces);
   if(forces){
    const previous=peak;
    for(const mode of modes)if(mode.stressMPa>peak.stressMPa)peak=mode;
    peak={...peak,sectionEnvelopeMPa:previous.stressMPa,uniform:modes[0],tangential:modes[1]};
   }
   return {...peak,elements:(stations.length-1)*m};
  }
  let coarse=run(Math.floor(spec.divisions/2),Math.floor(spec.layers/2)),fine=run(spec.divisions,spec.layers);
  const diff=()=>Math.abs(coarse.stressMPa-fine.stressMPa)/Math.max(coarse.stressMPa,fine.stressMPa,1e-12);
  let initial;
  const nearLimit=Number.isFinite(limit)&&limit>0&&Math.abs(fine.stressMPa/limit-1)<=.02;
  if(forces&&(diff()>.05||nearLimit)&&2*spec.divisions*(spec.solidStations.length-1)<=400){
   initial=coarse;
   coarse=fine;
   fine=run(spec.divisions*2,Math.min(16,2*spec.layers));
  }
  const peak=[coarse,fine,initial].filter(Boolean).reduce((a,b)=>a.stressMPa>b.stressMPa?a:b);
  const change=diff();
  return {basis:forces?'HARMONIC_Q4_AND_SECTION_ENVELOPE':'AXISYMMETRIC_Q4_WITH_SECTION_ENVELOPE',status:'PARTIAL',source:spec.source,
   internalMPa:p.internalMPa,externalMPa:p.externalMPa??0,initial,nearLimit,coarse,fine,peak,stressMPa:peak.stressMPa,meshChangePct:100*change,withinFivePct:change<=.05,
   warnings:[...(nearLimit?['Peak within 2% of the reference limit. Check mesh and end traction sensitivity.']:[]),forces?'Rotational profile. Envelope includes two end shear distributions. Verify load transfer.':
    'Rotational profile only. Bending and shear use section envelopes. Verify geometry and end conditions.',
    ...(change>.05?['Mesh peak change exceeds 5%. Refine the profile and mesh.']:[])]};
 }catch(e){return {status:'UNAVAILABLE',warnings:[e.message]};}
}
export function taperLoad(samples){
 const rows=[...samples].sort((a,b)=>a.positionMm-b.positionMm);
 return z=>{
  const i=rows.findIndex(v=>v.positionMm>=z),b=rows[i]??rows.at(-1),a=rows[i-1]??b;
  const t=b===a?0:(z-a.positionMm)/(b.positionMm-a.positionMm);
  const mix=k=>(1-t)*(a[k]??0)+t*(b[k]??0);
  return {axialN:mix('axialN'),bendingResultantNmm:mix('bendingResultantNmm'),torsionNmm:mix('torsionNmm'),
   transverseN:Math.hypot(mix('shearYN'),mix('shearZN'))};
 };
}
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
export function rigidLoad(r,u,k,kt){
 const offset=r.mass?.centerMm?sub(r.mass.centerMm,r.startPointMm):null;
 return z=>{
  let f=r.forceAtRootN,m=r.momentAtRootNmm;
  if(offset&&r.mass.force&&z>dot(offset,u)){
   m=sub(m,cross(offset,r.mass.force));
   f=sub(f,r.mass.force);
  }
  const q=sub(m,cross(u.map(v=>v*z),f)),N=dot(f,u),T=dot(q,u);
  return {axialN:N*k,bendingResultantNmm:k*Math.hypot(...q.map((v,i)=>v-T*u[i])),
   torsionNmm:T*kt,transverseN:Math.hypot(...f.map((v,i)=>v-N*u[i]))};
 };
}
