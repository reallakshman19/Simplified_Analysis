// Generated locally from frozen CFDEI TypeScript; do not edit.
// Planned junction implementation: explicit coincident-port six-DOF stiffness,
// based on the frozen PipingTools source junctionMechanics contract.
// Source geometry, pressure and code assessment must remain separately gated.
                                                                        
const cross=(a     ,b     )     =>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a         ,b         )=>a.reduce((s,x,i)=>s+x*b[i],0);
const unit=(v     )     =>{const n=Math.hypot(...v);if(!Number.isFinite(n)||n<1e-12)throw Error("Junction HOLD: invalid explicit local frame");return v.map(x=>x/n)        ;};
export function preparePipeJunction(j                       ,nodes       ){
 const a=nodes[j.startNode],b=nodes[j.endNode],err=(s       )      =>{throw Error("Junction HOLD: "+j.id+" "+s);};
 if(!j.id||!j.evidenceRef?.trim()||!a||!b||j.startNode===j.endNode||Math.hypot(...a.map((v,i)=>v-b[i]))>1e-9)err("requires coincident physical nodes");
 const x=unit(j.axis),n=unit(j.planeNormal);if(Math.abs(dot(x,n))>1e-8)err("axis and plane normal must be orthogonal");
 const y=unit(cross(n,x)),z=unit(cross(x,y)),R=[x,y,z];
 const K=j.stiffness;
 if(K.length!==6||!K.every(r=>r.length===6&&r.every(Number.isFinite))||K.some((r,i)=>r[i]<0))err("requires finite symmetric positive-semidefinite 6x6 stiffness");
 const scale=K.map((r,i)=>Math.sqrt(r[i])||1),A=K.map((r,i)=>r.map((v,k)=>v/scale[i]/scale[k]));
 for(let i=0;i<6;i++)for(let k=0;k<6;k++)if(Math.abs(A[i][k]-A[k][i])>1e-10)err("stiffness is not symmetric");
 for(let i=0;i<6;i++){const p=A[i][i];if(p< -1e-10)err("stiffness is not positive semidefinite");if(p<=1e-12){if(A[i].slice(i+1).some(v=>Math.abs(v)>1e-10))err("released DOF has nonzero coupling");continue;}for(let j=i+1;j<6;j++)for(let k=i+1;k<6;k++)A[j][k]-=A[j][i]*A[i][k]/p;}
 const B=Array.from({length:6},(_,i)=>Array.from({length:12},(_,k)=>Math.floor(i/3)===Math.floor(k%6/3)?(k<6?-1:1)*R[i%3][k%3]:0));
 const kg=new Float64Array(144);
 for(let i=0;i<12;i++)for(let k=0;k<12;k++)for(let m=0;m<6;m++)for(let n=0;n<6;n++)kg[i*12+k]+=B[m][i]*K[m][n]*B[n][k];
 const dofs=[...Array.from({length:6},(_,i)=>6*j.startNode+i),...Array.from({length:6},(_,i)=>6*j.endNode+i)];
 return {j,B,kg,dofs,recover:(u                  )=>{const d=B.map(r=>dot(r,dofs.map(i=>u[i]))),w=K.map(r=>dot(r,d));return {id:j.id,relativeLocalDof:d,localWrench:w,energyNm:dot(d,w)/2,evidenceRef:j.evidenceRef};}};
}
