// Default → project → case → component (component applied in solver).
// Undefined means inherit; explicit zero is never discarded. Preserve provenance.
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
function overlay(target,source,label,origins,prefix=''){
 if(prefix.endsWith('.loads')&&record(source)){source={...source};for(const [m,r] of [['mx','rx'],['my','ry'],['mz','rz']])if(Object.hasOwn(source,m)){if(Object.hasOwn(source,r)&&source[r]!==source[m])throw Error('Conflicting moment inputs '+m+' / '+r);source[r]=source[m];delete source[m];}}
 for(const [k,v] of Object.entries(source??{})){
  if(v===undefined||['__proto__','constructor','prototype'].includes(k))continue;
  const path=prefix?prefix+'.'+k:k;
  if(record(v)){if(!record(target[k]))target[k]={};overlay(target[k],v,label,origins,path);}
  else{target[k]=structuredClone(v);for(const old of Object.keys(origins))if(old.startsWith(path+'.'))delete origins[old];}
  origins[path]=label;
 }
}
export function mergeEngineeringSettings(...sources){const out={};for(const s of sources)overlay(out,s,'override',{});return out;}
export function resolveFrameSettings(defaults={},project={},loadCase={}){
 const values={},origins={};const base={material:defaults.defaultMaterial,tInstall:defaults.defaultInstallTemp_F,tOperate:defaults.defaultOperateTemp_F,corrosionMm:defaults.corrosionAllowance_in===undefined?undefined:defaults.corrosionAllowance_in*25.4,millTolerance:defaults.millTolerance_pct};
 overlay(values,base,'application',origins);overlay(values,project,'project',origins);overlay(values,loadCase,'load-case',origins);
 return {values,origins};
}

// Legacy stores keep concrete display values, but distinguish explicit overrides from inherited
// values. A legacy saved file without override provenance migrates using the old default comparison.
export function inheritedValue({current,previous,next,explicit=false,force=false}){
 return force||current==null||(!explicit&&previous!==undefined&&current===previous)?next:current;
}
