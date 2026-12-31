// Linear stress influence coefficients obtained from a component-specific
// analysis. Global root loads [N, N mm] and gauge pressures [MPa] give MPa.
// Superpose signed tensor components BEFORE calculating equivalent stress.
export const tensorKeys=['xx','yy','zz','xy','yz','zx'];
export const loadKeys=['Fx','Fy','Fz','Mx','My','Mz','internalMPa','externalMPa'];
export function hotspotTemplate(){
 return {name:'',source:'',allowableMPa:null,
  coefficients:Object.fromEntries(tensorKeys.map(k=>[k,Object.fromEntries(loadKeys.map(l=>[l,null]))]))};
}
export function hotspotIssue(h){
 if(!String(h?.name??'').trim()||!String(h?.source??'').trim())return 'Provide a hotspot name and coefficient source.';
 if(!Number.isFinite(h.allowableMPa)||h.allowableMPa<=0)return 'Provide a positive hotspot allowable in MPa.';
 for(const t of tensorKeys)for(const k of loadKeys)
  if(!Number.isFinite(h.coefficients?.[t]?.[k]))return 'Enter a finite coefficient for '+t+' / '+k+' (including explicit zeros).';
 return null;
}
export function assessHotspots(rows,rigid,p,factor){
 const loads=[...rigid.forceAtRootN,...rigid.momentAtRootNmm,p.internalMPa*factor,(p.externalMPa??0)*factor];
 return rows.map(h=>{
  const issue=hotspotIssue(h);
  if(issue)return {status:'UNAVAILABLE',reason:issue};
  const tensor=Object.fromEntries(tensorKeys.map(t=>[t,loadKeys.reduce((sum,k,i)=>sum+h.coefficients[t][k]*loads[i],0)]));
  const {xx,yy,zz,xy,yz,zx}=tensor;
  const stressMPa=Math.sqrt(((xx-yy)**2+(yy-zz)**2+(zz-xx)**2)/2+3*(xy**2+yz**2+zx**2));
  const ratio=stressMPa/h.allowableMPa;
  if(!Number.isFinite(ratio))return {status:'UNAVAILABLE',reason:'Check loads and coefficient magnitudes.'};
  return {name:h.name,source:h.source,tensor,stressMPa,allowableMPa:h.allowableMPa,ratio,
   status:ratio>1?'FAILED':'CALCULATED',basis:'SUPPLIED_GLOBAL_ROOT_INFLUENCE'};
 });
}
