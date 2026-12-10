// Normalized coordinate t=x/L; q(t)=mean + linear*(t-1/2)+quadratic*(t*t-1/3).
// Exact force and moment integration; cubic Hermite equivalent nodal loads.
export function distributedPolynomial(mean,variation){
 return mean.map((v,i)=>{const [a,b]=variation?.[i]??[0,0];return [v-a/2-b/3,a,b];});
}
export function consistentDistributedLoads(L,mean,variation){
 const p=distributedPolynomial(mean,variation),out=Array(12).fill(0);
 const integral=(q,h)=>q.reduce((s,v,i)=>s+h.reduce((a,w,j)=>a+v*w/(i+j+1),0),0);
 const shapes=[[1,0,-3,2],[0,1,-2,1],[0,0,3,-2],[0,0,-1,1]];
 out[0]=L*integral(p[0],[1,-1]);out[6]=L*integral(p[0],[0,1]);
 for(const [axis,ids,sign] of [[1,[1,5,7,11],1],[2,[2,4,8,10],-1]])for(let j=0;j<4;j++)out[ids[j]]=L*integral(p[axis],shapes[j])*(j%2?L*sign:1);
 return out;
}
export function quadraticVariation(start,mid,end){
 const b=2*(end+start-2*mid),a=end-start-b;return [a,b];
}
export function subtractVariation(a,b){return [0,1,2].map(i=>[0,1].map(j=>(a?.[i]?.[j]??0)-(b?.[i]?.[j]??0)));}
