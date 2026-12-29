// Generated locally from frozen CFDEI TypeScript; do not edit.
                                                

/** Exact small-displacement rigid-body kinematics; no artificial elastic stiffness. */
                                                                                                         
                                    
                                  
                 
                        
                      
                  
 
const cross=(a     ,b     )     =>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function createRigidProjection(nodes       ,links                      ,anchors         )                {
  const n=nodes.length,dof=n*6,fail=(s       )      =>{throw new Error("Rigid projection HOLD: "+s);};
  const groups=nodes.map((_,i)=>i), find=(i       )       =>{while(groups[i]!==i){groups[i]=groups[groups[i]];i=groups[i];}return i;};
  const ids=new Set        ();
  for(const l of links){
    if(!l.id||ids.has(l.id)||!Number.isInteger(l.startNode)||!Number.isInteger(l.endNode)||l.startNode<0||l.endNode<0||l.startNode>=n||l.endNode>=n||l.startNode===l.endNode||!Number.isFinite(l.massKg)||l.massKg<0||!l.cogM.every(Number.isFinite))fail("invalid body identity, ports, mass or COG");
    ids.add(l.id);
    if(Math.hypot(...nodes[l.startNode].map((x,i)=>x-nodes[l.endNode][i]))<1e-9)fail("coincident rigid ports");
    const a=find(l.startNode),b=find(l.endNode);if(a===b)fail("redundant/cyclic rigid constraints lack unique load ownership");groups[b]=a;
  }
  const rootByNode=nodes.map((_,i)=>find(i));
  const rootAnchor=new Map               ();
  const anchorSet=new Set        ();
  for(const a of anchors){
    if(!Number.isInteger(a)||a<0||a>=n||anchorSet.has(a))fail("invalid/duplicate anchor");
    anchorSet.add(a);const r=rootByNode[a];if(rootAnchor.has(r))fail("multiple anchors on one rigid body; individual reactions indeterminate");rootAnchor.set(r,a);
  }
  rootByNode.forEach((r,i)=>{rootByNode[i]=rootAnchor.get(r)??r;});
  const independent=Array.from({length:dof},(_,d)=>rootByNode[Math.floor(d/6)]===Math.floor(d/6));
  const fixed=independent.map((v,d)=>!v||anchorSet.has(Math.floor(d/6)));
  const rows          =Array.from({length:dof},()=>[]);
  for(let i=0;i<n;i++){
    const r=rootByNode[i],d=nodes[i].map((x,j)=>x-nodes[r][j])        ;
    // u_i = u_r + theta_r × (x_i-x_r), theta_i = theta_r.
    const B=[[0,d[2],-d[1]],[-d[2],0,d[0]],[d[1],-d[0],0]];
    for(let j=0;j<3;j++){
      rows[6*i+j].push([6*r+j,1]);rows[6*i+j+3].push([6*r+j+3,1]);
      for(let k=0;k<3;k++)if(B[j][k]!==0)rows[6*i+j].push([6*r+3+k,B[j][k]]);
    }
  }
  return {rows,independent,rootByNode,fixed};
}
export function rigidExpand(p                ,q                  )             {
  return Float64Array.from(p.rows,r=>r.reduce((s,[i,v])=>s+q[i]*v,0));
}
export function rigidProjectForce(p                ,f                  )             {
  const g=new Float64Array(p.rows.length);p.rows.forEach((row,i)=>{for(const [j,v] of row)g[j]+=v*f[i];});return g;
}
export function rigidProjectDense(p                ,K                  )             {
  const n=p.rows.length,ans=new Float64Array(n*n);
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){const v=K[i*n+j];if(v!==0)for(const [a,x] of p.rows[i])for(const [b,y] of p.rows[j])ans[a*n+b]+=x*v*y;}
  return ans;
}
/** Explicit mass at COG, represented as a force and moment about its named root port. */
export function rigidBodyLoad(link                    ,nodes       ,acceleration     )                            {
  const forceN=acceleration.map(x=>x*link.massKg)        ;
  return {forceN,momentNm:cross(link.cogM.map((x,i)=>x-nodes[link.startNode][i])        ,forceN)};
}

/** A signed force/moment exerted ON the rigid body by the adjoining structure. */
                                                             
                                         
                                                                        
                                                                                                               
 
/**
 * Recover unique edge wrenches of a rigid forest from the full unprojected
 * nodal balance after subtracting all applied loads/support reactions.
 * Body gravity was applied at the start port equivalently; remove that
 * exact equivalent from its structural port action, and report it once.
 */
export function recoverRigidBodyPortWrenches(nodes       ,links                      ,raw                  )                         {
 if(raw.length!==nodes.length*6||!Array.from(raw).every(Number.isFinite))throw Error("Rigid port load HOLD: nonfinite or incomplete full nodal balance");
 const adj=nodes.map(()=>[]                               );
 links.forEach((b,i)=>{adj[b.startNode].push({node:b.endNode,edge:i});adj[b.endNode].push({node:b.startNode,edge:i});});
 const visited=new Set        (),receipts=new Array                        (links.length);
 const add=(a     ,b     )=>a.map((x,i)=>x+b[i])        ,sub=(a     ,b     )=>a.map((x,i)=>x-b[i])        ,neg=(v     )=>v.map(x=>-x)        ;
 for(let root=0;root<nodes.length;root++){
  if(visited.has(root)||!adj[root].length)continue;
  const order=[root],parent=new Map                                  ();visited.add(root);
  for(let j=0;j<order.length;j++)for(const next of adj[order[j]])if(!visited.has(next.node)){visited.add(next.node);order.push(next.node);parent.set(next.node,{node:order[j],edge:next.edge});}
  const origins=new Map(order.map(i=>[i,sub(nodes[i],nodes[root])]));
  const sums=new Map(order.map(i=>{const f=Array.from({length:3},(_,j)=>raw[6*i+j])        ,m=Array.from({length:3},(_,j)=>raw[6*i+3+j])        ;return [i,{forceN:f,momentNm:add(m,cross(origins.get(i) ,f))}];}));
  const childByEdge=new Map               ();
  for(let j=order.length-1;j>0;j--){const child=order[j],p=parent.get(child) ,c=sums.get(child) ,a=sums.get(p.node) ;a.forceN=add(a.forceN,c.forceN);a.momentNm=add(a.momentNm,c.momentNm);childByEdge.set(p.edge,child);}
  const total=sums.get(root) ;
  for(const [edge,child] of childByEdge){
   const b=links[edge],part=sums.get(child) ,other={forceN:sub(total.forceN,part.forceN),momentNm:sub(total.momentNm,part.momentNm)};
   const [a,z]=child===b.endNode?[other,part]:[part,other];
   const w=rigidBodyLoad(b,nodes,[0,-9.80665,0]);
   const start={forceN:sub(neg(a.forceN),w.forceN),momentNm:sub(neg(sub(a.momentNm,cross(origins.get(b.startNode) ,a.forceN))),w.momentNm)};
   const end={forceN:neg(z.forceN),momentNm:neg(sub(z.momentNm,cross(origins.get(b.endNode) ,z.forceN)))};
   const arm=sub(nodes[b.endNode],nodes[b.startNode]),endMoment=add(end.momentNm,cross(arm,end.forceN));
   const forceRelative=Math.hypot(...add(add(start.forceN,end.forceN),w.forceN))/Math.max(1,Math.hypot(...start.forceN)+Math.hypot(...end.forceN)+Math.hypot(...w.forceN));
   const momentRelative=Math.hypot(...add(add(start.momentNm,endMoment),w.momentNm))/Math.max(1,Math.hypot(...start.momentNm)+Math.hypot(...end.momentNm)+Math.hypot(...arm)*Math.hypot(...end.forceN)+Math.hypot(...w.momentNm));
   if(!Number.isFinite(forceRelative)||!Number.isFinite(momentRelative)||forceRelative>1e-6||momentRelative>1e-6)throw Error("Rigid port load HOLD: independent body equilibrium failed for "+b.id);
   receipts[edge]={bodyId:b.id,startNode:b.startNode,endNode:b.endNode,massKg:b.massKg,cogM:b.cogM,start,end,gravity:w,forceRelative,momentRelative};
  }
 }
 return receipts;
}
