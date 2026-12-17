export const rectOf=(a,b)=>({x0:Math.min(a[0],b[0]),y0:Math.min(a[1],b[1]),x1:Math.max(a[0],b[0]),y1:Math.max(a[1],b[1])});
export const validBox=r=>r.x1-r.x0>=10&&r.y1-r.y0>=10;
export const inside=(p,r)=>!!p&&p[0]>=r.x0&&p[0]<=r.x1&&p[1]>=r.y0&&p[1]<=r.y1;
export function boxHits({nodes,segments,rect,project}){
  const nodeIds=[],segmentIds=[],nodePoints=[],midpoints=[];
  for(const [id,n] of Object.entries(nodes))if(inside(project(n.pos),rect)){nodeIds.push(id);nodePoints.push(n.pos);}
  for(const s of segments){const a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos;if(!a||!b)continue;
    const p=a.map((x,i)=>(x+b[i])/2);if(inside(project(p),rect)){segmentIds.push(s.id);midpoints.push(p);}}
  return {nodeIds,segmentIds,zoomPoints:nodePoints.length?nodePoints:midpoints};
}
export function viewKey(e){
  if(e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||e.ctrlKey||e.altKey||e.metaKey)return null;
  return ({f:e.shiftKey?'selected':'fit','1':'front','3':'right','7':'top','0':'iso','5':'ortho',Escape:'escape'})[e.key==='Escape'?e.key:e.key.toLowerCase()]??null;
}
