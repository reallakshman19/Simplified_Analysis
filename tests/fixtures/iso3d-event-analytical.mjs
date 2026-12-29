/** Authored independent Euler–Bernoulli inclined cantilever reference.
 * SI inputs. Proportional gravity and a single unilateral ideal Coulomb support;
 * first closure is the exact free vertical tip displacement reaching the gap.
 */
export const eventBenchmark=Object.freeze({E:200e9,G:77e9,D:.1683,t:.0071,rho:7850,fluid:920,ins:.035,insrho:130,g:9.80665,L:2.5,N:4});
export const eventCases=[
  ...[30,45,60,120,135,150].flatMap(angle=>[.05,.2,.35].map(mu=>({id:angle+'deg-mu'+mu,angle,mu,gapM:.0001}))),
  {id:'always-open',angle:45,mu:.25,gapM:.02},
  {id:'zero-gap',angle:45,mu:.25,gapM:0},
];
export function eventOracle({angle,mu,gapM}){
  const {E,D,t,rho,fluid,ins,insrho,g,L}=eventBenchmark,d=D-2*t;
  const A=Math.PI*(D*D-d*d)/4,I=Math.PI*(D**4-d**4)/64;
  const w=g*(A*rho+Math.PI*d*d/4*fluid+Math.PI*((D+2*ins)**2-D**2)/4*insrho);
  const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
  const a=L/(E*A),b=L**3/(3*E*I),q1=L**2/(2*E*A),q2=L**4/(8*E*I);
  const xx=a*c*c+b*s*s,xz=(a-b)*c*s,zz=a*s*s+b*c*c;
  const u0x=-w*(q1-q2)*c*s,u0z=-w*(q1*s*s+q2*c*c);
  const event=-gapM/u0z,refX=Math.min(1,event)*u0x;
  let rx=0,rz=0,branch='OPEN';
  if(event<1){
    const dz=-gapM-u0z,dx=refX-u0x,det=xx*zz-xz*xz;
    const sx=(zz*dx-xz*dz)/det,sz=(-xz*dx+xx*dz)/det;
    if(mu===0){rz=dz/zz;branch='NORMAL';}
    else if(sz>=0&&Math.abs(sx)<=mu*sz){rx=sx;rz=sz;branch='STICK';}
    else{
      const trial=[-1,1].map(sign=>{const z=dz/(zz-sign*mu*xz),x=-sign*mu*z,ux=u0x+xx*x+xz*z;return {x,z,ok:z>=0&&sign*(ux-refX)>=-1e-10};}).filter(t=>t.ok);
      if(trial.length!==1)throw Error('No unique analytical Coulomb slip branch');
      rx=trial[0].x;rz=trial[0].z;branch='SLIP';
    }
  }
  const ux=u0x+xx*rx+xz*rz,uz=u0z+xz*rx+zz*rz;
  return{eventFraction:event,reactionN:[rx,0,rz],rootForceN:[-rx,0,w*L-rz],
    rootMomentNmm:[0,-(c*w*L*L/2-L*c*rz+L*s*rx)*1000,0],displacementMm:[1000*ux,0,1000*uz],branch,massKg:w*L/g};
}
