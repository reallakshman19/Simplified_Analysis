// Source-style case reference resolution, no engineering-code qualification.
// Exact supplied basic-allowable points only, no extrapolation/null bridging.
const record=x=>x&&typeof x==='object'&&!Array.isArray(x),only=(x,keys)=>record(x)&&Object.keys(x).every(k=>keys.includes(k));
const finite=Number.isFinite,positive=x=>finite(x)&&x>0,text=x=>typeof x==='string'&&x.trim().length>0,need=(q,m)=>{if(!q)throw Error(m);};
export function validateAllowableRegistry(registry){
 if(registry==null)return;
 need(only(registry,['schema','revision','sources','materials'])&&registry.schema==='engineering-material-data/v1'&&text(registry.revision)&&Array.isArray(registry.sources)&&Array.isArray(registry.materials)&&registry.sources.length<=200&&registry.materials.length<=1000,'Explicit bounded material registry required');
 need(new Set(registry.sources.map(s=>s.id)).size===registry.sources.length&&registry.sources.every(s=>only(s,['id','title','edition','reference','accessBasis','provisional','authority','standard'])&&[s.id,s.title,s.edition,s.reference].every(text)&&(s.provisional===undefined||typeof s.provisional==='boolean')&&['USER_AUTHORIZED','PUBLIC_SOURCE','REPOSITORY_UNRECONCILED'].includes(s.accessBasis)),'Incomplete or duplicate source reference');
 need(new Set(registry.materials.map(m=>m.id)).size===registry.materials.length,'Duplicate material identity');
 for(const m of registry.materials){
  const a=m.applicability??{},p=m.properties?.basicAllowable;
  need(only(m,['id','specification','specificationEdition','grade','productForm','condition','applicability','properties'])&&only(m.properties,['basicAllowable'])&&only(p,['unit','codeEdition','sourceId','locator','points','wallRangeMm','valueBasis'])&&[m.id,m.specification,m.specificationEdition,m.grade,m.productForm,m.condition].every(text)&&p&&p.unit==='MPa'&&text(p.codeEdition)&&text(p.locator)&&registry.sources.some(s=>s.id===p.sourceId),'Exact material product/condition/property source required');
  need(only(a,['memberTypes','minOdMm','maxOdMm','wallRangeMm'])&&(a.memberTypes===undefined||Array.isArray(a.memberTypes)&&a.memberTypes.length>0&&a.memberTypes.every(text))&&(a.minOdMm===undefined||positive(a.minOdMm))&&(a.maxOdMm===undefined||positive(a.maxOdMm))&&(a.minOdMm===undefined||a.maxOdMm===undefined||a.minOdMm<=a.maxOdMm),'Invalid product applicability');
  const walls=x=>x===undefined||Array.isArray(x)&&x.length===2&&x.every(finite)&&x[0]>=0&&x[1]>=x[0];need(walls(a.wallRangeMm)&&walls(p.wallRangeMm),'Invalid material wall applicability');
  need(Array.isArray(p.points)&&p.points.length>0&&p.points.length<=200&&p.points.every((x,i)=>Array.isArray(x)&&x.length===2&&finite(x[0])&&(x[1]===null||positive(x[1]))&&(!i||x[0]>p.points[i-1][0])),'Invalid allowable temperature points');
 }
}
export function mappedAllowable(registry,member,temperatureF){
 const m=member.meta??{},selected=m.scMaterialId&&m.scMaterialBasis===(m.originalMaterial??member.material??null)?m.scMaterialId:member.material,row=registry?.materials.find(x=>x.id===selected),p=row?.properties?.basicAllowable,a=row?.applicability??{},wall=m.pipe?.wall_mm??member.thickness,od=m.pipe?.od_mm??member.diameter;
 if(!row||!p||!finite(temperatureF))return null;
 const src=registry.sources.find(s=>s.id===p.sourceId),inside=(range,x)=>!range||finite(x)&&x>=range[0]&&x<=range[1];
 if(!src||src.accessBasis==='REPOSITORY_UNRECONCILED'||m.codeEdition&&m.codeEdition!==p.codeEdition||a.memberTypes&&!a.memberTypes.includes(member.type)||a.minOdMm!=null&&(!finite(od)||od<a.minOdMm)||a.maxOdMm!=null&&(!finite(od)||od>a.maxOdMm)||!inside(a.wallRangeMm,wall)||!inside(p.wallRangeMm,wall))return null;
 let value=null;for(let i=0;i<p.points.length;i++){const [t,y]=p.points[i],next=p.points[i+1];if(temperatureF===t){value=y;break;}if(next&&temperatureF>t&&temperatureF<next[0]&&positive(y)&&positive(next[1])){value=y+(temperatureF-t)*(next[1]-y)/(next[0]-t);break;}}
 return positive(value)?{value,basis:'MAPPED',temperatureF,registryRevision:registry.revision,materialId:row.id,source:{...src,locator:p.locator},codeEdition:p.codeEdition,specification:row.specification,specificationEdition:row.specificationEdition,grade:row.grade,productForm:row.productForm,condition:row.condition}:null;
}
function resolveReference(member,registry,caseId,ope2={}){
 need(['SUS','OPE1','OPE2','SUS2','HYD','EXP','EXP2','EXP12'].includes(caseId),'Unknown source reference case');const m=member.meta??{},op2=['OPE2','SUS2','EXP2','EXP12'].includes(caseId),per=ope2.memberOverrides?.[member.id]??{},coldF=(op2?per.tInstall??ope2.tInstall:undefined)??m.tInstall,hotF=(op2?per.tOperate??ope2.tOperate:undefined)??m.tOperate;
 need(finite(coldF)&&finite(hotF),'Explicit installation and operating temperature required');
 const reference=m.caseAllowableSource,sourced=text(reference)&&reference.trim()!=='137',fromUser=(v,t)=>({value:v,basis:'USER_ENTERED',temperatureF:t,source:reference??null}),fallback={value:137,basis:'PROJECT_DEFAULT',temperatureF:coldF,source:'Original ISO project screening default — not a sourced material allowable'};
 const cold=positive(m.coldAllowableMPa)?fromUser(m.coldAllowableMPa,coldF):mappedAllowable(registry,member,coldF),sc=cold??(m.bundledMaterialId||m.bundledMaterialUnavailable?{value:null,basis:'UNASSESSED',temperatureF:coldF}:fallback);
 const hot=op2?m.hot2AllowableMPa:m.hotAllowableMPa,sh=positive(hot)?fromUser(hot,hotF):mappedAllowable(registry,member,hotF)??(m.bundledMaterialId||m.bundledMaterialUnavailable?{value:null,basis:'UNASSESSED',temperatureF:hotF}:{value:sc.value,basis:sc.value==null?'UNASSESSED':'SC_FALLBACK',temperatureF:hotF});
 const range=caseId.startsWith('EXP'),allowableMPa=range?(positive(sc.value)&&positive(sh.value)?1.25*(sc.value+sh.value):null):sh.value;
 const warnings=[];
 if(sc.basis==='PROJECT_DEFAULT')warnings.push('Sc uses the original 137 MPa project screening default; confirm sourced material.');
 if(sc.basis==='UNASSESSED')warnings.push('Sc unavailable at the explicit installation temperature.');
 if(sh.basis==='SC_FALLBACK')warnings.push('Sh assumed equal to Sc; enter a sourced hot reference.');
 if(sh.basis==='UNASSESSED')warnings.push('Sh unavailable at the operating temperature.');
 if(sc.source?.provisional===true||sh.source?.provisional===true)warnings.push('Mapped material source is provisional; verify edition.');
 if((sc.basis==='USER_ENTERED'||sh.basis==='USER_ENTERED')&&!sourced)warnings.push('Explicit reference entered without an engineering source.');
 return {caseId,sc,sh,allowableMPa,equation:range?'1.25 × (Sc + Sh)':null,engineeringQualified:false,provisional:positive(allowableMPa)&&warnings.length>0,warnings,status:positive(allowableMPa)?'REFERENCE_ONLY':'UNASSESSED'};
}

export function reviewedAllowableReference(member,registry,caseId,ope2={}){validateAllowableRegistry(registry);return resolveReference(member,registry,caseId,ope2);}
export function reviewedAllowableReferenceTable(members,registry,caseIds,ope2={}){validateAllowableRegistry(registry);return Object.fromEntries(caseIds.map(id=>[id,Object.fromEntries(members.map(m=>[m.id,resolveReference(m,registry,id,ope2)]))]));}
