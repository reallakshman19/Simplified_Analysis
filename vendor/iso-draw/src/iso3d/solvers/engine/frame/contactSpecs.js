// Shared source contract for the frame, history and imported contacts.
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
  const gap=c.gapMm??0,settlement=c.settlementMm??0,mu=c.frictionCoefficient??0,stiffness=c.normalStiffnessNPerMm??null,kt=c.tangentialStiffnessNPerMm??null;
  if(![gap,settlement,mu].every(finite)||gap<0||mu<0||stiffness!==null&&(!finite(stiffness)||stiffness<=0)||kt!==null&&(!finite(kt)||kt<=0))throw Error('Invalid contact properties '+id);
  if(c.bilateral===true&&(gap!==0||kt!==null))throw Error('Double-acting contact requires zero gap and ideal tangential friction: '+id);
  const friction = settings.contactFriction !== false;
  return {...c,id,axis,sign,normal:normal.map(v=>v/Math.hypot(...normal)),gapMm:gap,settlementMm:settlement,frictionCoefficient:friction?mu:0,normalStiffnessNPerMm:stiffness,tangentialStiffnessNPerMm:friction?kt:null,referenceDisplacementMm:c.referenceDisplacementMm??[0,0,0]};
 });
}
export function hasCoupledFriction(specs){
 return specs.filter(c=>c.frictionCoefficient>0).length>=2;
}
export function requiresGeneralSpecs(specs,settings={}){
 const nodes=new Set();
 return Boolean(hasCoupledFriction(specs)||settings.frozenContactStates||settings.incrementalContact||settings.modalAnalysis||settings.constraints?.length||settings.contactLoadStages||settings.contactLoadPath&&settings.contactLoadPath!=='SINGLE_INCREMENT'||specs.some(c=>{
  const repeated=nodes.has(c.nodeId);nodes.add(c.nodeId);
 return repeated||c.bilateral===true||c.axis==='CUSTOM'||c.normalVector!=null||c.normalStiffnessNPerMm!=null||c.tangentialStiffnessNPerMm!=null||c.settlementMm!==0||!axes.includes(c.axis)||c.normal.some((v,i)=>v!==(axes[i]===c.axis?c.sign:0));
 }));
}
