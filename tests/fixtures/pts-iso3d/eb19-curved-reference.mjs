// Independent complementary flexibility of a planar curved or chorded cantilever.
// No production mechanics imports. The chord reference is exact for the represented
// Euler-Bernoulli straight members; the continuum limit is separately reported.
export const input={D:508,t:6.35,R:762,E:200000,nu:.3,kt:175000,loads:[[100,-1200,0],[1200,-30000,2400000],[1200,1800,2400000],[-1200,1800,0],[-1200,-30000,-2400000],[0,-1200,0]],pressure:[0,2,4,4,2,0],thermal:[0,.0006,.0006,0,.0006,0]};
export const profiles=[{id:'OFF',correction:'NO',basis:'CLOSED_END_EXTENSION'},{id:'ON',correction:'YES',basis:'CLOSED_END_EXTENSION'},{id:'OPEN-END',correction:'YES',basis:'OPEN_END'}];
const mv=(C,x)=>C.map(row=>row.reduce((s,v,i)=>s+v*x[i],0));
export function flexibility(k,count=0){
 const {D,t,R,E}=input,a=D/2-t,b=D/2,A=Math.PI*(b*b-a*a),I=Math.PI*(b**4-a**4)/4,p=Math.PI;
 const C=Array.from({length:3},()=>[0,0,0]);
 if(!count){const axial=[[p/4,.5,0],[.5,p/4,0],[0,0,0]],bend=[[R*R*p/4,-R*R/2,-R],[-R*R/2,R*R*(3*p/4-2),R*(p/2-1)],[-R,R*(p/2-1),p/2]];return C.map((row,i)=>row.map((_,j)=>R/(E*A)*axial[i][j]+R*k/(E*I)*bend[i][j]));}
 const at=i=>[R*Math.sin(i*p/(2*count)),R*(1-Math.cos(i*p/(2*count)))],m=([x,y])=>[y-R,R-x,1];
 for(let c=0;c<count;c++){const x=at(c),y=at(c+1),dx=y.map((v,i)=>v-x[i]),L=Math.hypot(...dx),n=[dx[0]/L,dx[1]/L,0],u=m(x),v=m(y);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)C[i][j]+=L*n[i]*n[j]/(E*A)+L*k/(E*I)*(u[i]*u[j]/3+v[i]*v[j]/3+(u[i]*v[j]+v[i]*u[j])/6);
 }return C;
}
export function reference(profile,mu,maxAngle=0,loads=input.loads,kt=input.kt){
 const {D,t,R,E,nu}=input,a=D/2-t,b=D/2,rm=(D-t)/2,h=t*R/rm**2,count=maxAngle?Math.ceil(90/maxAngle):0;
 let plastic=0,work=0;
 return loads.map((F,i)=>{
  const P=input.pressure[i],thermal=input.thermal[i],pressure=((profile.basis==='CLOSED_END_EXTENSION'?1:0)-2*nu)*P*a*a/(b*b-a*a)/E;
  const k=Math.max(1,1.65/h/(1+6*(profile.correction==='YES'?P:0)/E*(rm/t)**(7/3)*(R/rm)**(1/3))),C=flexibility(k,count),u0=mv(C,F);u0[0]+=R*(thermal+pressure);u0[1]+=R*(thermal+pressure);
  const candidates=[],add=(mode,f,N)=>{const u=mv(C,[f,N,0]).map((v,j)=>v+u0[j]),pn=mode==='STICK'?plastic:u[0]+f/kt,inc=mode==='SLIP'?-f*(pn-plastic):0;
   if(N< -1e-7||u[1]< -1e-8||(mode!=='OPEN'&&Math.abs(u[1])>1e-8)||Math.abs(f)>mu*Math.max(N,0)+1e-7||inc< -1e-8)return;
   if(mode==='STICK'&&Math.abs(f+kt*(u[0]-plastic))>1e-6)return;
   candidates.push({mode,N,f,u,pn,inc:Math.max(0,inc)});
  };
  if(u0[1]>=-1e-8)add('OPEN',0,0);
  else{const [[cxx,cxy],[,cyy]]=C,cb=cxx-cxy*cxy/cyy,ub=u0[0]-cxy*u0[1]/cyy;if(!mu)add('NORMAL',0,-u0[1]/cyy);else{const f=-(ub-plastic)/(cb+1/kt);add('STICK',f,-(u0[1]+cxy*f)/cyy);for(const sign of [-1,1]){const q=-sign*mu*u0[1]/(cyy+sign*mu*cxy);add('SLIP',q,-(u0[1]+cxy*q)/cyy);}}}
  if(!candidates.length)throw Error('Unresolved independent contact '+profile.id+' '+i);
  const {mode,N,f,u,pn,inc}=candidates[0];plastic=pn;work+=inc;const Fx=F[0]+f,Fy=F[1]+N;
  return {step:'STEP'+(i+1),P,thermal,pressure,k,count,mode,N,friction:f,motion:[u[0],u[1],0,0,0,u[2]],plastic,increment:inc,work,energy:f*f/(2*kt),root:[-Fx,-Fy,0,0,0,-(F[2]+R*Fy-R*Fx)]};
 });
}
