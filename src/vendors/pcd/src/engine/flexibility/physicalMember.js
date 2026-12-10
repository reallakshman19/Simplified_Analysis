import {add,sub,scale,dot,cross,norm,finite} from './vector.js';
export function physicalPath(member,a,b,tol){
 if(member.junction){if(norm(sub(a,b))>1e-6)throw Error(member.id+': junction endpoints must coincide');return {L:0,point:()=>[0,0,0],tangent:()=>member.junction.R[0],integral:()=>[0,0,0]};}
 if(member.arc){
  const {center,normal,sweepRad}=member.arc;
  if(!finite(center,3)||!finite(normal,3)||!Number.isFinite(sweepRad)||Math.abs(sweepRad)<=tol||Math.abs(sweepRad)>2*Math.PI+tol)throw Error(member.id+": invalid arc");
  const radial=sub(a,center),R=norm(radial),nn=norm(normal);
  if(R<=0||nn<=0)throw Error(member.id+": zero radius or normal");
  const u=scale(radial,1/R),n=scale(normal,1/nn),v=cross(n,u),sign=Math.sign(sweepRad),L=R*Math.abs(sweepRad);
  if(Math.abs(dot(u,n))>tol*10)throw Error(member.id+": arc radius not perpendicular to normal");
  function point(s){const t=sign*s/R;return scale(add(scale(u,Math.cos(t)-1),scale(v,Math.sin(t))),R);}
  function tangent(s){const t=sign*s/R;return scale(add(scale(u,-Math.sin(t)),scale(v,Math.cos(t))),sign);}
  function integral(s){const t=sign*s/R;return sub(scale(add(scale(u,Math.sin(t)),scale(v,1-Math.cos(t))),sign*R*R),scale(radial,s));}
  if(norm(sub(point(L),sub(b,a)))>tol*Math.max(1,L)*10)throw Error(member.id+": arc endpoint mismatch");
  return {L,point,tangent,integral};
 }
 const delta=sub(b,a),L=norm(delta);
 if(!(L>0))throw Error(member.id+": zero length");
 const t=scale(delta,1/L);
 return {L,point:s=>scale(t,s),tangent:()=>t,integral:s=>scale(t,s*s/2)};
}

export function physicalSection(member,t){
 const p=member.section;
 if(!p||!Number.isFinite(p.E)||p.E<=0||!Number.isFinite(p.G)||p.G<=0)throw Error(member.id+": explicit positive E and G required");
 let A,I,J,OD;
 if(p.end){
  if(![p.OD,p.wall,p.end.OD,p.end.wall].every(Number.isFinite))throw Error(member.id+": taper endpoint OD and wall required");
  OD=p.OD+(p.end.OD-p.OD)*t;
  const wall=p.wall+(p.end.wall-p.wall)*t,ID=OD-2*wall;
  if(!(OD>0&&wall>0&&ID>=0))throw Error(member.id+": invalid taper section");
  A=Math.PI*(OD**2-ID**2)/4;I=Math.PI*(OD**4-ID**4)/64;J=2*I;
 }else if([p.OD,p.wall].every(Number.isFinite)){
  OD=p.OD;const ID=OD-2*p.wall;
  if(!(OD>0&&p.wall>0&&ID>=0))throw Error(member.id+": invalid circular section");
  A=Math.PI*(OD**2-ID**2)/4;I=Math.PI*(OD**4-ID**4)/64;J=2*I;
 }else{({A,I,J,OD}=p);}
 if(![A,I,J].every(v=>Number.isFinite(v)&&v>0))throw Error(member.id+": explicit positive A, I, J required");
 if(OD!==undefined&&!(Number.isFinite(OD)&&OD>0))throw Error(member.id+": invalid OD");
 const k=member.bendFlexibility??1;
 if(!Number.isFinite(k)||k<=0)throw Error(member.id+": invalid bend flexibility");
 const f=p.factor??1;if(!Number.isFinite(f)||f<=0)throw Error(member.id+': invalid section stiffness factor');
 const dir=member.directionalBending,body=member.bodyStiffness;
 if(body&&['EA_N','EIy_Nmm2','EIz_Nmm2','GJ_Nmm2'].some(k=>body[k]!=null&&(!Number.isFinite(body[k])||body[k]<=0)))throw Error(member.id+': invalid supplied body stiffness');
 if(dir&&(!finite(dir.normal,3)||norm(dir.normal)<=0||![dir.inPlane,dir.outOfPlane].every(v=>Number.isFinite(v)&&v>0)))throw Error(member.id+': invalid directional flexibility');
 return {EA:body?.EA_N??p.E*A*f,EI:p.E*I*f/k,GJ:body?.GJ_Nmm2??p.G*J*f,A,I,J,OD,dir,body,rawEI:p.E*I*f};
}

export function sectionWrench(path,q,a,w,s,points=[],variation,side='RIGHT'){
 const p=path.point(s),loads=distributedWrench(path,q,variation,s,p);
 let F=sub(w.slice(0,3),loads.slice(0,3)),M=sub(sub(w.slice(3),cross(p,w.slice(0,3))),loads.slice(3));
 for(const l of points)if(l.stationMm<s||(side==='RIGHT'&&l.stationMm===s)){F=sub(F,l.forceN);M=sub(M,add(l.momentNmm,cross(sub(path.point(l.stationMm),p),l.forceN)));}
 return [...F,...M];
}
// Polynomial distributed load on a straight physical centerline, analytic resultant and first moment.
export function distributedWrench(path,q,variation,s,p){
 if(!variation)return [...scale(q,s),...cross(sub(path.integral(s),scale(p,s)),q)];
 const t=s/path.L,force=q.map((v,i)=>{const [a,b]=variation[i];return path.L*((v-a/2-b/3)*t+a*t*t/2+b*t*t*t/3);});
 const first=q.map((v,i)=>{const [a,b]=variation[i];return path.L**2*((v-a/2-b/3)*t*t/2+a*t*t*t/3+b*t**4/4);});
 return [...force,...sub(cross(path.tangent(0),first),cross(p,force))];
}

export function complianceDot(a,b,t,c){
 const n1=dot(a.slice(0,3),t),n2=dot(b.slice(0,3),t),
 t1=dot(a.slice(3),t),t2=dot(b.slice(3),t);
 let bend=(dot(a.slice(3),b.slice(3))-t1*t2)/c.EI;
 if(c.dir||c.body?.EIy_Nmm2||c.body?.EIz_Nmm2){const n=c.dir?.normal??(Math.abs(t[2])<.95?[0,0,1]:[0,1,0]),v=sub(n,scale(t,dot(n,t))),vn=norm(v);if(vn<=1e-12)throw Error('Invalid directional bending plane');const z=scale(v,1/vn),y=cross(z,t);
 const EIY=c.body?.EIy_Nmm2??(c.dir?c.rawEI/c.dir.outOfPlane:c.EI),EIZ=c.body?.EIz_Nmm2??(c.dir?c.rawEI/c.dir.inPlane:c.EI);
 bend=dot(a.slice(3),y)*dot(b.slice(3),y)/EIY+dot(a.slice(3),z)*dot(b.slice(3),z)/EIZ;}
 return n1*n2/c.EA+bend+t1*t2/c.GJ;
}

