// Indexed binary heap: exact minimum active row degree, original index tie-break.
// One entry per active DOF; no stale-entry growth.
export function minDegreeQueue(degrees){
 const heap=degrees.map((_,i)=>i),positions=heap.slice(),values=degrees.slice();
 const less=(a,b)=>values[a]<values[b]||values[a]===values[b]&&a<b;
 const swap=(i,j)=>{const a=heap[i],b=heap[j];heap[i]=b;heap[j]=a;positions[a]=j;positions[b]=i;};
 const up=i=>{while(i>0){const p=(i-1)>>1;if(!less(heap[i],heap[p]))break;swap(i,p);i=p;}return i;};
 const down=i=>{for(;;){let j=i,l=i*2+1,r=l+1;if(l<heap.length&&less(heap[l],heap[j]))j=l;if(r<heap.length&&less(heap[r],heap[j]))j=r;if(j===i)return;swap(i,j);i=j;}};
 for(let i=(heap.length>>1)-1;i>=0;i--)down(i);
 return {get size(){return heap.length;},update(id,degree){const i=positions[id];if(i<0)return;values[id]=degree;down(up(i));},pop(){if(!heap.length)return -1;const id=heap[0],last=heap.pop();positions[id]=-1;if(heap.length){heap[0]=last;positions[last]=0;down(0);}return id;}};
}
