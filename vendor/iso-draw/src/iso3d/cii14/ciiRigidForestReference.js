// Reference input only. Orient each undirected rigid tree with a deterministic
// minimum number of reversals. Preserve source topology, length and global COG.
export function normalizeRigidForestReference(geometry){
 const segments=geometry.segments.map(s=>({...s,meta:{...s.meta}})),adj=new Map(),rigid=segments.filter(s=>s.type==='RIGID'||s.meta?.rigid===true),ids=new Set(geometry.nodes.map(n=>n.id));
 for(const e of rigid){if(!ids.has(e.startNodeId)||!ids.has(e.endNodeId)||e.startNodeId===e.endNodeId)throw Error('Invalid rigid reference edge.');for(const [a,b] of [[e.startNodeId,e.endNodeId],[e.endNodeId,e.startNodeId]]){const list=adj.get(a)??[];list.push({node:b,e});adj.set(a,list);}}
 const seen=new Set(),changes=[],components=[];
 for(const start of [...adj.keys()].sort()){
  if(seen.has(start))continue;const q=[start],edges=new Set();seen.add(start);for(const a of q)for(const o of adj.get(a)){edges.add(o.e.id);if(!seen.has(o.node)){seen.add(o.node);q.push(o.node);}}
  if(edges.size!==q.length-1)throw Error('Undirected rigid component contains cycle or duplicate edge; explicit topology review required.');
  const choices=q.map(root=>{const visited=new Set([root]),queue=[root],flip=[];for(const a of queue)for(const o of adj.get(a))if(!visited.has(o.node)){visited.add(o.node);queue.push(o.node);if(o.e.startNodeId!==a)flip.push(o.e);}return {root,flip};}).sort((a,b)=>a.flip.length-b.flip.length||a.root.localeCompare(b.root));
  const best=choices[0];for(const e of best.flip){
   const f=e.meta.massCenterFraction??.5;if(!Number.isFinite(f)||f<0||f>1||e.meta.massCenter||e.meta.endOffsetsMm||e.meta.rigidEndOffsetsMm||e.meta.pressureSurfaces||e.meta.directionalLoad)throw Error('Reversed rigid edge has unresolved orientation-sensitive property '+e.id);
   const from=e.startNodeId,to=e.endNodeId;[e.startNodeId,e.endNodeId]=[to,from];e.meta.massCenterFraction=1-f;changes.push({memberId:e.id,oldFrom:from,oldTo:to,newFrom:to,newTo:from,oldCogFraction:f,newCogFraction:1-f,authority:'REFERENCE_RIGID_PARENT_DIRECTION_ONLY'});
  }components.push({root:best.root,nodes:q.length,rigidEdges:edges.size,reversals:best.flip.length});
 }
 return {geometry:{...geometry,segments},components,changes,authority:'REFERENCE_NUMERICAL_DIRECTION_ONLY_NO_WORKING_MODEL_EDIT'};
}
