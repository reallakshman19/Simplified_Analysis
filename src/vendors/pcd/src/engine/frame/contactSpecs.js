// Shared source contract for the frame, history and imported contacts.

// Carry the stress-free tangential position, not the full previous movement.
// An open support carries no elastic shear into the next increment.
export function nextFrictionReference(c,u,ref){
 const k=c.tangentialStiffnessNPerMm;
 if(k==null||!c.active)return u;
 if(c.mode!=='SLIP')return ref;
 return u.map((v,i)=>v+(c.frictionGlobalN?.[i]??0)/k);
}

const finite=Number.isFinite,axes=['x','y','z'];
export function resolveContactSpecs(nodes,settings={}){
 const rows=settings.contacts??nodes.flatMap(n=>{
  const o=settings.nodeOverrides?.[n.id]??{},single=o.contact??n.meta?.contact;
  return [...(single?[single]:[]),...(o.contacts??n.meta?.contacts??[])].map(c=>({...c,nodeId:n.id}));
 });
 const ids=new Set();
 return rows.filter(c=>c.enabled!==false).map((c,i)=>{
  const axis=c.axis??c.normalAxis,sign=c.sign??c.normalSign??1,k=axes.indexOf(axis);
  const normal=c.normal??c.normalVector??(k>=0&&[1,-1].includes(sign)?axes.map((_,j)=>j===k?sign:0):null);
  if(!Array.isArray(normal)||normal.length!==3||!normal.every(finite)||!(Math.hypot(...normal)>0))throw Error('Invalid contact direction '+(c.id??c.nodeId));
  const id=String(c.id??(c.sourceSupportId?c.nodeId+':'+c.sourceSupportId+':'+i:c.nodeId+':'+(axis??'normal')+':'+sign+':'+i));
  if(ids.has(id))throw Error('Duplicate contact ID '+id);ids.add(id);
  const gap=c.gapMm??0,settlement=c.settlementMm??0,mu=c.frictionCoefficient??0,stiffness=c.normalStiffnessNPerMm??null, tangent=c.tangentialStiffnessNPerMm??settings.tangentialStiffnessNPerMm??null;
  if(![gap,settlement,mu].every(finite)||gap<0||mu<0||stiffness!==null&&(!finite(stiffness)||stiffness<=0))throw Error('Invalid contact properties '+id);
  if(tangent!==null&&(!finite(tangent)||tangent<=0||!finite(1/tangent)))throw Error('Invalid tangential friction stiffness '+id);
  if(c.bilateral===true&&gap!==0)throw Error('Two-way contact requires zero gap '+id);
  if(c.bilateral!==undefined&&typeof c.bilateral!=='boolean')throw Error('Invalid contact sense '+id);
  return {...c,id,axis,sign,tangentialStiffnessNPerMm:tangent,normal:normal.map(v=>v/Math.hypot(...normal)),gapMm:gap,settlementMm:settlement,frictionCoefficient:mu,normalStiffnessNPerMm:stiffness,referenceDisplacementMm:c.referenceDisplacementMm??[0,0,0]};
 });
}
export function requiresGeneralSpecs(specs,settings={}){
 const nodes=new Set();
 return Boolean(settings.frozenContactStates||settings.incrementalContact||settings.modalAnalysis||settings.constraints?.length||settings.contactLoadStages||settings.contactLoadPath&&settings.contactLoadPath!=='SINGLE_INCREMENT'||specs.some(c=>{
  const repeated=nodes.has(c.nodeId);nodes.add(c.nodeId);
  return repeated||c.bilateral===true||(c.frictionCoefficient>0&&c.tangentialStiffnessNPerMm!=null)||c.axis==='CUSTOM'||c.normalVector!=null||c.normalStiffnessNPerMm!=null||c.settlementMm!==0||!axes.includes(c.axis)||c.normal.some((v,i)=>v!==(axes[i]===c.axis?c.sign:0));
 }));
}
