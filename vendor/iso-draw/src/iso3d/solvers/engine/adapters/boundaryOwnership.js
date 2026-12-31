import {normalizeMomentKeys} from '../frame/nodalLoads.js';
const keys=['x','y','z','rx','ry','rz'];
const sum=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a??{}),...Object.keys(b??{})])].map(k=>[k,(a?.[k]??0)+(b?.[k]??0)]));
export function addBoundaryOwner(node,owner,warnings){
 const m=node.meta,owners=m.boundaryOwners??(m.boundaryOwners=[]);
 if(owners.some(o=>o.id===owner.id&&o.kind===owner.kind)){warnings.push('Duplicate boundary owner '+owner.id+'; counted once.');return;}
 const restraint={...(owner.restraint??{})},springs={...(owner.springs??{})},movement={...(owner.movement??{})};
 for(const [k,v] of Object.entries(springs))if(!keys.includes(k)||!Number.isFinite(v)||v<0){warnings.push(owner.id+': invalid spring '+k+' omitted.');delete springs[k];m.incompleteBoundary=true;}
 for(const [k,v] of Object.entries(movement))if(!keys.includes(k)||!Number.isFinite(v)){warnings.push(owner.id+': invalid movement '+k+' omitted.');delete movement[k];m.incompleteBoundary=true;}
 owners.push({id:owner.id,kind:owner.kind,restraint,springs,movement});
 const fixed={...(m.sketcherSupport?.restraint??{})};
 m.springs=sum(m.springs,springs);m.movement={...m.movement};
 for(const k of keys){
  const imposed=owners.filter(o=>o.restraint[k]===true||Object.hasOwn(o.movement,k)).map(o=>o.movement[k]??0);
  if(new Set(imposed).size>1){delete m.movement[k];fixed[k]=false;m.incompleteBoundary=true;warnings.push(node.id+': conflicting prescribed '+k+' movement; incompatible constraint omitted from partial model.');}
  else if(imposed.length){fixed[k]=true;if(owners.some(o=>Object.hasOwn(o.movement,k)))m.movement[k]=imposed[0];}
 }
 if(Object.keys(fixed).length)m.sketcherSupport={...m.sketcherSupport,restraint:fixed};
 if(owner.loads)m.loads=sum(normalizeMomentKeys(m.loads),normalizeMomentKeys(owner.loads));
 if(Number.isFinite(owner.massKg)&&owner.massKg>=0)m.massKg=(m.massKg??0)+owner.massKg;
 if(owner.contacts?.length)m.contacts=[...(m.contacts??[]),...owner.contacts.map(c=>({...c,sourceSupportId:owner.id}))];
}
// Do not invent individual sharing of redundant ideal restraints or contact forces.
export function boundaryOwnerReactions(nodes,nodeResults,settings={}){
 const out={};
 for(const n of nodes){
  const owners=n.meta?.boundaryOwners??[],result=nodeResults[n.id];if(!owners.length||!result)continue;
  const override=settings.nodeOverrides?.[n.id]??{},rows=owners.map(o=>({id:o.id,kind:o.kind,reaction:Array(6).fill(null)})),unallocated=Array(6).fill(0);
  keys.forEach((k,i)=>{
   const overridden=Object.hasOwn(override.springs??{},k)||Object.hasOwn(override.restraint??{},k)||Object.hasOwn(override.movement??{},k);
   const constrained=owners.map((o,j)=>o.restraint[k]===true||Object.hasOwn(o.movement,k)?j:-1).filter(j=>j>=0),contacts=result.contacts?.length>0;
   if(!result.fixed.includes(k)&&!contacts&&!overridden)rows.forEach((row,j)=>{row.reaction[i]=-(owners[j].springs[k]??0)*result.displacement[i];});
   else if(!contacts&&!overridden&&constrained.length===1&&owners.every(o=>(o.springs[k]??0)===0))rows.forEach((row,j)=>{row.reaction[i]=j===constrained[0]?result.reaction[i]:0;});
   unallocated[i]=result.reaction[i]-rows.reduce((s,row)=>s+(row.reaction[i]??0),0);
  });
  out[n.id]={owners:rows,totalReaction:[...result.reaction],unallocatedReaction:unallocated,basis:'SIGNED_SUPPORT_ON_PIPE; NULL_OWNER_COMPONENT_NOT_IDENTIFIABLE'};
 }
 return out;
}
