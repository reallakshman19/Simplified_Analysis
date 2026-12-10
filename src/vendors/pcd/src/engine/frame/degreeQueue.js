/** Indexed min-degree priority queue. Same deterministic degree/index ordering
 * as the original active-set scan, O(log n) updates, O(n) storage.
 */
export function degreeQueue(rows){
 const heap=rows.map((_,i)=>i),position=rows.map((_,i)=>i),degree=rows.map(r=>r.size),less=(a,b)=>degree[a]<degree[b]||degree[a]===degree[b]&&a<b;
 const swap=(a,b)=>{const x=heap[a],y=heap[b];heap[a]=y;heap[b]=x;position[x]=b;position[y]=a;};
 const up=i=>{while(i>0){const p=(i-1)>>1;if(!less(heap[i],heap[p]))break;swap(i,p);i=p;}return i;};
 const down=i=>{while(true){let j=2*i+1;if(j>=heap.length)break;if(j+1<heap.length&&less(heap[j+1],heap[j]))j++;if(!less(heap[j],heap[i]))break;swap(i,j);i=j;}};
 for(let i=(heap.length>>1)-1;i>=0;i--)down(i);
 return {get size(){return heap.length;},has(i){return position[i]>=0;},pop(){const p=heap[0],last=heap.pop();position[p]=-1;if(heap.length){heap[0]=last;position[last]=0;down(0);}return p;},update(i){if(position[i]>=0){degree[i]=rows[i].size;down(up(position[i]));}}};
}
