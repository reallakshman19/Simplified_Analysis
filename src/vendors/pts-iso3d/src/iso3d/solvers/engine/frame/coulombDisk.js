/** Local maximum-dissipation update inside the existing active-set solver.
 * C is the measured tangent compliance of the same constrained stiffness.
 * Minimize 0.5*f^T C f + u0^T f subject to |f|<=R, u0=u-Cf.
 * The disk multiplier is monotone for symmetric positive semidefinite C.
 */
export function solveCoulombDisk(slip,current,columns,R,toleranceN,polishBoundary=false){
 if(R<=toleranceN)return {force:[0,0],stick:false};
 const a=Math.max(0,columns[0][0]),d=Math.max(0,columns[1][1]),cross=(columns[0][1]+columns[1][0])/2;
 const b=Math.max(-Math.sqrt(a*d),Math.min(Math.sqrt(a*d),cross));
 const u=[slip[0]-a*current[0]-b*current[1],slip[1]-b*current[0]-d*current[1]];
 const at=lambda=>{const A=a+lambda,D=d+lambda,det=A*D-b*b;if(!(det>0))return null;return [(-D*u[0]+b*u[1])/det,(b*u[0]-A*u[1])/det];};
 const sticking=at(0);if(sticking&&Math.hypot(...sticking)<=R+toleranceN)return {force:sticking,stick:true};
 let lo=0,hi=Math.hypot(...u)/R;
 if(hi===0)return {force:[0,0],stick:true};
 // A finite elastic-slip history accumulates work across increments. Resolve the local
 // disk boundary to floating-point precision without changing active-set admissibility.
 const boundaryTolerance=polishBoundary?Math.min(toleranceN*0.1,32*Number.EPSILON*R):toleranceN*0.1;
 let force=at(hi);
 while(!force||Math.hypot(...force)>R+(polishBoundary?0:toleranceN)){hi*=2;force=at(hi);if(!Number.isFinite(hi))throw Error('Coulomb tangent compliance cannot determine a finite friction update.');}
 for(let i=0;i<64;i++){const m=(lo+hi)/2;if(m===lo||m===hi)break;const next=at(m);if(!next||Math.hypot(...next)>R)lo=m;else{hi=m;force=next;}if(Math.abs(Math.hypot(...force)-R)<=boundaryTolerance)break;}
 return {force,stick:false};
}
