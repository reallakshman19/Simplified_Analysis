// PTS native guide/line-stop clearance law: retain exact review evidence.
// Finite contact stiffness is not an ideal fixed DOF or a qualified solver input.
const axes=['X','Y','Z'];
const finite=Number.isFinite;
const need=(ok,m)=>{if(!ok)throw Error('PTS native project review: '+m);};
const validGap=x=>x===null||x==='free'||finite(x)&&x>=0;
const exactKeys=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
export function reviewNativePtsSideLaw(anchor,support) {
 const p=support.meta?.isoSupport,preset=p?.preset,tangent=p?.tangentAxis;
 if(!['GUIDE','STOP','GUIDE_STOP'].includes(preset)||support.restraint!=='FREE')return null;
 const id=support.id,rows=p.clearances,held=anchor.meta?.sketcherSupport?.restraint??{},contacts=support.contacts??[];
 need(support.supportKind===preset&&axes.includes(tangent)&&Array.isArray(rows)&&Array.isArray(contacts)&&exactKeys(held,['x','y','z'])&&Object.values(held).every(v=>v===true),'invalid explicit side law '+id);
 const expected=[...(preset!=='STOP'?axes.filter(a=>a!==tangent&&a!=='Z').map(a=>['guide',a]):[]),...(preset!=='GUIDE'?[['stop',tangent]]:[])];
 // Older PTS rigid guides could declare the second transverse (vertical) axis.
 const legacy=preset==='GUIDE'?axes.filter(a=>a!==tangent).map(a=>['guide',a]):expected;
 const matches=spec=>rows.length===spec.length&&rows.every((r,i)=>r.role===spec[i][0]&&r.axis===spec[i][1]);
 need(rows.length>0&&(matches(expected)||matches(legacy)),'invalid explicit side axes '+id);
 const consumed=new Set(),hard=[],details=[];
 const contact=(row,sign,gap,bilateral)=>{
  const axis=row.axis.toLowerCase(),cid=anchor.id+':'+row.axis+':'+(bilateral?'bilateral':-sign);
  const c=contacts.find(q=>q.id===cid);
  need(c&&!consumed.has(cid)&&c.nodeId===anchor.id&&c.axis===axis&&c.sign===sign&&c.gapMm===gap&&(c.bilateral??false)===bilateral&&finite(c.frictionCoefficient)&&c.frictionCoefficient>=0&&(!Object.hasOwn(c,'normalStiffnessNPerMm')||finite(c.normalStiffnessNPerMm)&&c.normalStiffnessNPerMm>0)&&(!Object.hasOwn(c,'tangentialStiffnessNPerMm')||finite(c.tangentialStiffnessNPerMm)&&c.tangentialStiffnessNPerMm>0),'inconsistent signed side face '+cid);
  consumed.add(cid);details.push((bilateral?'±':sign>0?'+':'−')+row.axis+' reaction; gap '+gap+' mm; normal stiffness '+(c.normalStiffnessNPerMm==null?'unset':c.normalStiffnessNPerMm+' N/mm'));
 };
 for(const r of rows){
  need(validGap(r.neg)&&validGap(r.pos),'invalid side clearance '+id);
  const a=r.axis.toLowerCase();
  if(r.neg===0&&r.pos===0){
   if(held[a]===true){hard.push(a);details.push('±'+r.axis+' ideal restraint');}
   else contact(r,1,0,true);
  }else{
   need(!held[a],'nonzero/free/unknown side cannot be rigid '+id);
   for(const [sign,gap] of [[1,r.neg],[-1,r.pos]])if(finite(gap))contact(r,sign,gap,false);
   if(r.neg===null||r.pos===null)details.push(r.axis+' clearance unset');
  }
 }
 need(consumed.size===contacts.length&&Object.keys(held).length===hard.length,'extra, duplicate or contradictory side law '+id);
 return {type:preset==='STOP'?'support':'guide',kinds:preset==='GUIDE_STOP'?['GUIDE','LINESTOP']:[preset==='GUIDE'?'GUIDE':'LINESTOP'],hard,details,contacts:structuredClone(contacts)};
}
