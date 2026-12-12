// Native Sketcher physical-port resolver, adapted from XML229. Thresholds supplied by editable settings.
function sub(a,b){return a.map((v,i)=>v-b[i]);}

function add(a,b){return a.map((v,i)=>v+b[i]);}

function dot(a,b){return a.reduce((t,v,i)=>t+v*b[i],0);}

function mag(a){return Math.hypot(...a);}

function unit(a){const l=mag(a);return l>1e-9?a.map(v=>v/l):null;}

function lateral(v,u){return mag(v.map((x,i)=>x-dot(v,u)*u[i]));}

function kind(s){const t=String(s.properties?.physicalOwnerType??s.properties?.type??s.type??'').toUpperCase();return ({FLAN:'FLANGE',GASK:'GASKET',VALV:'VALVE',ELBO:'ELBOW',BEND:'ELBOW',REDU:'REDUCER',TUBE:'PIPE',FBLI:'BLIND',INST:'INSTRUMENT'})[t]??t;}

function rigid(s){return kind(s)!=='PIPE'||!!s.properties?.componentLengthBasis;}

function owner(s){return s.properties?.sourceRecordId??s.properties?.physicalOwnerId??s.sourceComponentUid??s.properties?.sourceComponentUid??s.id;}

function branchOf(s){return s.properties?.sourceBranchId??s.sourceBranchId??null;}

function fixed(n){return !n||!!(n.support||n.supportType&&n.supportType!=='free'||Object.values(n.restraint||{}).some(Boolean)||n.fixed||n.meta?.sourceSupportRecords?.length||['anchor','guide','support','rest','spring','fixed'].includes(String(n.type).toLowerCase()));}

function closed(n,s){return !!(n.meta?.closedEnd||n.closedEnd||n.meta?.connectionType==='CLOS'||n.type==='closed'||['BLIND','CAP'].includes(kind(s)));}

function dims(s){const p=s.properties??{};const positive=v=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;return {bore:positive(p.bore??p.dn),od:positive(p.od_mm??p.od),wall:positive(p.wall_mm??p.wallThickness)};}

function registry(nodes,segments,sourceModel){
 const byNode=new Map(),byOwner=new Map(),recordOrder=new Map(),branches=new Map(),linksBySource=new Map(),sourceById=new Map();
 for(const s of segments){const o=owner(s);if(!byOwner.has(o))byOwner.set(o,[]);byOwner.get(o).push(s);for(const id of new Set([s.startNode,s.endNode])){if(!byNode.has(id))byNode.set(id,[]);byNode.get(id).push(s);}}
 for(const r of sourceModel?.records??[]){sourceById.set(r.id,r);if(['SUPPORT','ATTA','ANCI'].includes(r.type))continue;if(!branches.has(r.branchId))branches.set(r.branchId,[]);branches.get(r.branchId).push(r.id);}
 for(const ids of branches.values())ids.forEach((id,i)=>recordOrder.set(id,i));
 for(const l of sourceModel?.links??[]){const id=l.canonicalSourceNode??l.sourceNode;if(id){if(!linksBySource.has(id))linksBySource.set(id,[]);linksBySource.get(id).push(l);}}
 const ports=[];
 for(const [id,list] of byNode){if(list.length!==1||!nodes[id])continue;const s=list[0],other=s.startNode===id?s.endNode:s.startNode,p=nodes[id].pos,q=nodes[other]?.pos;if(!q||closed(nodes[id],s))continue;
  const type=kind(s);if(!['PIPE','FLANGE','GASKET','VALVE','ELBOW','REDUCER','COUP','INSTRUMENT','RIGID'].includes(type))continue;
  let normal=unit(sub(p,q));const arc=s.properties?.editedElbowArc??s.properties?.sourceElbowArc;
  if(type==='ELBOW'){if(!arc)continue;const radial=unit(s.startNode===id?arc.start:arc.end);if(!radial)continue;const chord=sub(q,p);normal=unit(chord.map((v,i)=>-v+dot(chord,radial)*radial[i]));}
  if(!normal)continue;ports.push({id,s,p,normal,type,owner:owner(s),branch:branchOf(s),dims:dims(s)});
 }
 return {byNode,byOwner,recordOrder,linksBySource,ports};
}

function authority(a,b,index){
 const explicit=(x,y)=>(index.linksBySource.get(x.id)??[]).some(l=>l.referenceCandidateCount===1&&l.targetBranchId===y.branch&&(!l.targetRecordId||l.targetRecordId===y.owner));
 const xa=index.linksBySource.get(a.id)??[],xb=index.linksBySource.get(b.id)??[];
 if(xa.length&&!explicit(a,b)||xb.length&&!explicit(b,a))return -1;
 if(explicit(a,b)||explicit(b,a))return 3;
 if(a.branch&&a.branch===b.branch){const x=index.recordOrder.get(a.owner),y=index.recordOrder.get(b.owner);return Number.isFinite(x)&&Number.isFinite(y)?(Math.abs(x-y)===1?2:-1):1;}
 return 1;
}

function compatible(a,b,index,config){
 if(a.owner===b.owner||a.id===b.id||authority(a,b,index)<0)return false;
 const d=sub(b.p,a.p),g=mag(d);if(g>config.toleranceMm+1e-9)return false;
 if(dot(a.normal,b.normal)>-Math.cos(config.angleDeg*Math.PI/180))return false;
 if(lateral(d,a.normal)>config.lateralMm||lateral(d,b.normal)>config.lateralMm)return false;
 if(g>1e-9&&(dot(d,a.normal)<-1e-9||dot(d,b.normal)>1e-9))return false;
 const x=a.dims,y=b.dims;let known=false;
 for(const k of ['bore','od'])if(x[k]!=null&&y[k]!=null){known=true;if(Math.abs(x[k]-y[k])>config.diameterMm)return false;}
 if(!known)return false;
 if(x.od&&y.od&&x.wall&&y.wall&&2*x.wall<x.od&&2*y.wall<y.od&&Math.abs(x.od-2*x.wall-y.od+2*y.wall)>config.diameterMm)return false;
 return true;
}

function candidates(index,config){
 const size=Math.max(config.toleranceMm,1e-6),cell=p=>p.map(v=>Math.floor(v/size)),grid=new Map(),pairs=[],counts=new Map();
 for(const p of index.ports){const k=cell(p.p).join('|');if(!grid.has(k))grid.set(k,[]);grid.get(k).push(p);}
 let comparisons=0;
 for(const a of index.ports){const c=cell(a.p);for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)for(const b of grid.get([c[0]+x,c[1]+y,c[2]+z].join('|'))??[]){
  if(a.id>=b.id)continue;comparisons++;if(!compatible(a,b,index,config))continue;const rank=authority(a,b,index);pairs.push({a,b,rank});for(const p of [a,b]){const prev=counts.get(p.id);if(!prev||rank>prev.rank)counts.set(p.id,{rank,count:1});else if(rank===prev.rank)prev.count++;}
 }}
 const chosen=[],ambiguous=[];
 for(const pair of pairs){const a=counts.get(pair.a.id),b=counts.get(pair.b.id);if(pair.rank!==a.rank||pair.rank!==b.rank)continue;if(a.count===1&&b.count===1)chosen.push(pair);else ambiguous.push(pair);}
 chosen.sort((x,y)=>y.rank-x.rank||x.a.id.localeCompare(y.a.id)||x.b.id.localeCompare(y.b.id));return {chosen,ambiguous,comparisons};
}

function movement(a,b,index,nodes,config){
 const delta=sub(b.p,a.p),distance=mag(delta),move=new Set([a.id]),queue=[a.id],affected=new Set();
 if(distance>1e-9){
  for(let i=0;i<queue.length;i++){const id=queue[i];if(fixed(nodes[id]))return null;
   for(const s of index.byNode.get(id)??[]){affected.add(s.id);if(!rigid(s))continue;
    for(const member of index.byOwner.get(owner(s))??[s])for(const n of [member.startNode,member.endNode])if(!move.has(n)){move.add(n);queue.push(n);}
   }
  }
  if(move.has(b.id))return null;
  for(const id of move)for(const s of index.byNode.get(id)??[]){
   affected.add(s.id);const ma=move.has(s.startNode),mb=move.has(s.endNode);if(ma===mb)continue;
   if(rigid(s)||!nodes[s.startNode]||!nodes[s.endNode])return null;const from=nodes[s.startNode].pos,to=nodes[s.endNode].pos,v=sub(to,from),u=unit(v);
   if(!u||lateral(delta,u)>config.lateralMm)return null;
   const next=sub(mb?add(to,delta):to,ma?add(from,delta):from);
   if(dot(next,u)<=1e-6)return null;
  }
 }else{for(const s of index.byNode.get(a.id)??[])affected.add(s.id);}
 if((index.byNode.get(a.id)??[]).some(s=>s.startNode===b.id||s.endNode===b.id)||fixed(nodes[a.id]))return null;
 for(const s of index.byNode.get(b.id)??[])affected.add(s.id);
 return {a,b,delta,distance,move,affected};
}

function plan(pair,index,nodes,config){
 const order=p=>({PIPE:0,FLANGE:1,VALVE:2,ELBOW:3})[p.type]??4;
 const [a,b]=[pair.a,pair.b].sort((x,y)=>order(x)-order(y)||x.id.localeCompare(y.id));
 return movement(a,b,index,nodes,config)??movement(b,a,index,nodes,config);
}

function mergedNode(a,b,receipt){
 const am=a.meta??{},bm=b.meta??{};
 const meta={...am,...bm,sourceBranchIds:[...new Set([am.sourceBranchId,bm.sourceBranchId,...(am.sourceBranchIds??[]),...(bm.sourceBranchIds??[])].filter(Boolean))],sourceSupportRecords:[...new Set([...(am.sourceSupportRecords??[]),...(bm.sourceSupportRecords??[])])],userReferenceConnections:[...(am.userReferenceConnections??[]),...(bm.userReferenceConnections??[])],autoConnectReceipts:[...(am.autoConnectReceipts??[]),...(bm.autoConnectReceipts??[]),receipt]};
 return {...a,...b,meta};
}

function reconcileSource(sourceModel,remap,receipts,nodes,segments){
 if(!sourceModel)return null;
 const resolve=id=>{let n=id;while(remap[n])n=remap[n];return n;};
 const records=sourceModel.records?.map(r=>({...r,entityIds:[...new Set((r.entityIds??[]).map(resolve))]}));
 const byNode=new Map();for(const s of segments)for(const id of [s.startNode,s.endNode]){if(!byNode.has(id))byNode.set(id,new Set());byNode.get(id).add(branchOf(s));}
 const links=sourceModel.links?.map(l=>{const a=resolve(l.canonicalSourceNode??l.sourceNode),b=resolve(l.canonicalTargetNode??l.targetNode);const match=a&&nodes[a]&&l.referenceCandidateCount===1&&byNode.get(a)?.has(l.branchId)&&byNode.get(a)?.has(l.targetBranchId);
 if(match&&l.status!=='exact'){const evidence={key:JSON.stringify([l.branchId,l.field,l.reference]),branchId:l.branchId,targetBranchId:l.targetBranchId,field:l.field,reference:l.reference,reason:'Automatic compatible physical port closure'};const n=nodes[a];if(!(n.meta?.userReferenceConnections??[]).some(e=>e.key===evidence.key))nodes[a]={...n,meta:{...n.meta,userReferenceConnections:[...(n.meta?.userReferenceConnections??[]),evidence]}};}
 return {...l,...(a?{canonicalSourceNode:a}:{}),...(match?{canonicalTargetNode:a}:b?{canonicalTargetNode:b}:{}),...(l.nearestReferencedPorts?{nearestReferencedPorts:l.nearestReferencedPorts.map(p=>({...p,canonicalId:resolve(p.canonicalId??p.id)}))}:{})};});
 return {...sourceModel,...(records?{records}:{}),...(links?{links}:{}),autoConnectReceipts:[...(sourceModel.autoConnectReceipts??[]),...receipts]};
}

export function solve({nodes,segments,sourceModel=null,config,selectedIds=null}){
 const valid=config&&['toleranceMm','lateralMm','angleDeg','diameterMm','maxPasses'].every(k=>Number.isFinite(config[k])&&config[k]>=0)&&config.angleDeg<=90&&config.maxPasses>=1&&config.maxPasses<=50&&Number.isInteger(config.maxPasses)&&config.toleranceMm<=25;
 if(!valid)throw Error('Invalid Auto Connect settings');
 let ns={...nodes},ss=segments,receipts=[],remap={},comparisons=0,ambiguous=[],unresolved=[],passes=0;const selected=selectedIds?new Set(selectedIds):null;
 for(let pass=0;pass<config.maxPasses;pass++){
  const index=registry(ns,ss,sourceModel),result=candidates(index,config);comparisons+=result.comparisons;const used=new Set(),changed=new Set(),replacements=new Map();let count=0;
  const scoped=p=>!selected||selected.has(p.a.id)||selected.has(p.b.id)||selected.has(p.a.s.id)||selected.has(p.b.s.id);
  ambiguous=result.ambiguous.filter(scoped).map(p=>[p.a.id,p.b.id]);unresolved=[];
  for(const pair of result.chosen.filter(scoped)){
   if(changed.has(pair.a.id)||changed.has(pair.b.id)||used.has(pair.a.s.id)||used.has(pair.b.s.id))continue;
   const op=plan(pair,index,ns,config);if(!op){unresolved.push([pair.a.id,pair.b.id]);continue;}
   if([...op.affected].some(id=>used.has(id))||[...op.move,op.b.id].some(id=>changed.has(id)))continue;
   const {a,b,delta,distance,move}=op;const receipt={from:a.id,to:b.id,fromOwner:a.owner,toOwner:b.owner,gapMm:distance,delta,movedNodeIds:[...move],authority:pair.rank,originalFrom:[...a.p],originalTo:[...b.p]};
   for(const id of move){if(id===a.id)continue;ns[id]={...ns[id],pos:add(ns[id].pos,delta)};}
   ns[b.id]=mergedNode(ns[a.id],ns[b.id],receipt);delete ns[a.id];remap[a.id]=b.id;receipts.push(receipt);
   for(const sid of op.affected)used.add(sid);
   for(const s of index.byNode.get(a.id)??[]){const startNode=s.startNode===a.id?b.id:s.startNode,endNode=s.endNode===a.id?b.id:s.endNode;replacements.set(s.id,{...s,startNode,endNode});}
   for(const id of [...move,b.id])changed.add(id);
   if(selected?.has(a.id))selected.add(b.id);count++;
  }
  if(!count)break;
  ss=ss.map(s=>{const next=replacements.get(s.id)??s;if(!used.has(s.id))return next;const length=mag(sub(ns[next.endNode].pos,ns[next.startNode].pos));return {...next,...(Object.hasOwn(next,'length')?{length}:{})};});
  passes++;
  sourceModel=reconcileSource(sourceModel,remap,[],ns,ss);
 }
 const nextSource=receipts.length?reconcileSource(sourceModel,remap,receipts,ns,ss):sourceModel;
 return {nodes:receipts.length?ns:nodes,segments:ss,sourceModel:nextSource,receipts,remap,comparisons,ambiguous,unresolved,passes};
}
