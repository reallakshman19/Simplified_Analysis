export const PREF_KEY='calc3d.workspace.v1';
export function validPrefs(x){if(!x||typeof x!=='object')return {};const p={};for(const [key,min,max] of [['leftWidth',180,420],['rightWidth',340,560],['resultHeight',180,480],['labelBudget',1,500]])if(Number.isFinite(x[key]))p[key]=Math.max(min,Math.min(max,key==='labelBudget'?Math.round(x[key]):x[key]));for(const key of ['leftClosed','rightClosed','resultsOpen','showPipeLabels','showSupportTags'])if(typeof x[key]==='boolean')p[key]=x[key];if(['auto','all','supports','none'].includes(x.labels))p.labels=x.labels;if(['left','right'].includes(x.priority))p.priority=x.priority;return p;}
const acquire=storage=>typeof storage==='function'?storage():storage;
export function loadPrefs(storage){try{return validPrefs(JSON.parse(acquire(storage).getItem(PREF_KEY)));}catch{return {};}}
export function savePrefs(storage,prefs){try{acquire(storage).setItem(PREF_KEY,JSON.stringify(validPrefs(prefs)));return true;}catch{return false;}}

export function clearPrefs(storage){try{acquire(storage).removeItem(PREF_KEY);return true;}catch{return false;}}
