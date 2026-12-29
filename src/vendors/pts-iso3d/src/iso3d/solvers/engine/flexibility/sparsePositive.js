// Symmetric sparse complementary-flexibility factorization, not a stiffness matrix.
// Diagonal equilibration; eliminate only existing neighbours and actual fill.
function factorPositive(rows,tol){
 const n=rows.length,diag=rows.map((r,i)=>Math.sqrt(r.get(i)??0));
 if(diag.some(v=>!Number.isFinite(v)||v<=0))return null;
 const A=rows.map((r,i)=>new Map([...r].map(([j,v])=>[j,v/diag[i]/diag[j]]))),factors=[];
 const originalNonzeros=A.reduce((s,r)=>s+r.size,0);let factorNonzeros=0,minPivot=Infinity;
 for(let i=0;i<n;i++){
  const pivot=A[i].get(i);if(!(pivot>tol))return null;minPivot=Math.min(minPivot,pivot);
  const neighbours=[...A[i]].filter(([j,v])=>j>i&&v!==0),l=neighbours.map(([j,v])=>[j,v/pivot]);
  factorNonzeros+=l.length+1;
  for(let k=0;k<l.length;k++){const [j,v]=l[k];A[j].delete(i);
   for(let h=k;h<l.length;h++){const [m,w]=l[h],value=(A[j].get(m)??0)-v*w*pivot;
    if(value===0){A[j].delete(m);A[m].delete(j);}else{A[j].set(m,value);A[m].set(j,value);}
   }
  }
  factors.push({pivot,l});A[i].clear();
 }
 return {solve(rhs){const b=rhs.map((v,i)=>v/diag[i]);for(let i=0;i<n;i++)for(const [j,v] of factors[i].l)b[j]-=v*b[i];const x=Array(n).fill(0);for(let i=n-1;i>=0;i--){const {pivot,l}=factors[i];x[i]=b[i]/pivot-l.reduce((s,[j,v])=>s+v*x[j],0);}return {x:x.map((v,i)=>v/diag[i]),originalNonzeros,factorNonzeros,minPivot};}};
}

export function sparsePositive(rows,rhs,tol){return factorPositive(rows,tol)?.solve(rhs)??null;}
function identical(a,b){return a.length===b.length&&a.every((r,i)=>r.size===b[i].size&&[...r].every(([j,v])=>b[i].get(j)===v));}
export function createPositiveCaseSession(){
 let prior=null;
 return {solve(rows,rhs,tol,enabled){
  const reused=!!(enabled&&prior&&prior.tol===tol&&identical(rows,prior.rows)),factor=reused?prior.factor:factorPositive(rows,tol);
  prior=enabled&&factor?{rows,tol,factor}:null;
  return factor?{...factor.solve(rhs),factorReused:reused}:null;
 }};
}
