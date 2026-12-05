// Default → project → case → component (component applied in solver).
// Undefined means inherit; explicit zero is never discarded. Preserve provenance.
const overlay=(target,source,label,origins)=>{for(const [k,v] of Object.entries(source??{}))if(v!==undefined){target[k]=structuredClone(v);origins[k]=label;}};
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
