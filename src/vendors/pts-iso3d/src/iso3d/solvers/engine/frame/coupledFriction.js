// Local finite-friction return with the normal constraint retained.
// n(f)=n0+beta·f, plastic slip=(C+I/kt) f+d.
// On a sliding branch, f=-slip/lambda and |f|=mu*n(f).
// This is a local active-set solve, not a global multi-contact convergence proof.
export function solveCoupledFriction({slip,current,columns,normal,beta,mu,toleranceN}){
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),norm=v=>Math.hypot(...v);
 if(![...slip,...current,...columns.flat(),normal,...beta,mu,toleranceN].every(Number.isFinite)||mu<=0||toleranceN<=0)return null;
 const n0=normal-dot(beta,current);
 // If removing friction itself unloads the contact, the normal active set
 // must determine whether an admissible closed branch exists. Keep its existing update.
 if(n0<=0||mu*norm(beta)<=1e-10)return null;
 const a=columns[0][0],d=columns[1][1],b=(columns[0][1]+columns[1][0])/2;
 if(!(a>0&&d>0&&a*d>b*b))return null;
 const u=[slip[0]-a*current[0]-b*current[1],slip[1]-b*current[0]-d*current[1]];
 const at=l=>{const A=a+l,D=d+l,det=A*D-b*b;return [(-D*u[0]+b*u[1])/det,(b*u[0]-A*u[1])/det];};
 const value=f=>norm(f)-mu*Math.max(0,n0+dot(beta,f));
 const stick=at(0);
 if(n0+dot(beta,stick)>=0&&value(stick)<=toleranceN)return {force:stick,stick:true};
 let lo=0,hi=Math.max(a,d,norm(u)/(mu*n0)),force=at(hi);
 for(let i=0;value(force)>0&&i<80;i++){hi*=2;if(!Number.isFinite(hi))return null;force=at(hi);}
 if(value(force)>0)return null;
 for(let i=0;i<96;i++){const mid=(lo+hi)/2;if(mid===lo||mid===hi)break;const q=at(mid);if(value(q)>0)lo=mid;else{hi=mid;force=q;}}
 // Verify the returned coupled branch, not just its disk at the old normal force.
 const N=n0+dot(beta,force),residual=value(force);
 if(N<0||!Number.isFinite(residual)||Math.abs(residual)>toleranceN)return null;
 return {force,stick:false,normalReactionN:N,residualN:residual};
}
