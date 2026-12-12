/** Source-owned cylinder cross-flow wind settings for the existing PCD OCC path.
 * No implicit pressure, direction, drag, source or combination. Missing inputs stay unavailable.
 */
export function normalizeNativeWind(raw){
 if(!raw||raw.enabled!==true)return null;
 const {pressurePa,dragCoefficient,direction,source,combineSeismic}=raw;
 if(!Number.isFinite(pressurePa)||pressurePa<0||!Number.isFinite(dragCoefficient)||dragCoefficient<0||!Array.isArray(direction)||direction.length!==3||![0,1,2].every(i=>Number.isFinite(direction[i]))||!Number.isFinite(Math.hypot(...direction))||Math.hypot(...direction)===0||typeof source!=='string'||!source.trim()||typeof combineSeismic!=='boolean')return null;
 return {enabled:true,pressurePa,dragCoefficient,direction:[...direction],source:source.trim(),combineSeismic};
}
export function nativeOccasional(occasional,acceleration,G_MM_S2,solverId){
 const wind=normalizeNativeWind(occasional?.wind);
 const notes=[];
 const windRequested=occasional?.wind?.enabled===true;
 if(windRequested&&!wind)notes.push('Wind inputs are incomplete; no native wind loads were applied.');
 const supported=solverId==='piping-load-cases';
 if(wind&&!supported)notes.push('Native wind is available only in Load cases (PCD); this method does not solve wind.');
 const useG=occasional?.enabled===true&&(!windRequested||occasional.wind.combineSeismic===true);
 const useWind=!!wind&&supported;
 if(!useG&&!useWind)return {entry:null,notes};
 const g=useG?[occasional.gx,occasional.gy,occasional.gz].map(x=>Number(x)||0):[0,0,0];
 const settings={thermalStrain:0,accelerationMmS2:acceleration.map((a,i)=>a+g[i]*G_MM_S2)};
 if(useWind){const {combineSeismic:ignored,...spec}=wind;settings.wind=spec;}
 const label=useWind?(useG?'OCC: weight + g-load + wind':'OCC: weight + wind'):'OCC: weight + g-load';
 return {entry:{id:'OCC',kind:'OCCASIONAL',category:'OCCASIONAL',occasionalIncludesSustained:true,settings},label,notes};
}
