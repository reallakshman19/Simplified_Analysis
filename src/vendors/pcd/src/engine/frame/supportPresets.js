// Global Cartesian restraint presets. A guide restrains the two translations
// transverse to the named pipe axis, not rotation. No artificial stiffness.
export const DOF_KEYS=['x','y','z','rx','ry','rz'];
export const SUPPORT_PRESETS=['FREE','ANCHOR','VERTICAL','PIN','GUIDE_X','GUIDE_Y','GUIDE_Z','STOP_X','STOP_Y','STOP_Z'];
export function supportPreset(kind){
 const k=String(kind??'FREE').toUpperCase();
 const fixed=k==='ANCHOR'?DOF_KEYS:k==='PIN'?DOF_KEYS.slice(0,3):k==='VERTICAL'||k==='SUPPORT'?['z']:k.startsWith('GUIDE_')?['x','y','z'].filter(d=>d!==k.at(-1).toLowerCase()):k.startsWith('STOP_')?[k.at(-1).toLowerCase()]:[];
 return Object.fromEntries(DOF_KEYS.map(d=>[d,fixed.includes(d)]));
}
export function modelRestraint(node={}){
 return node.meta?.sketcherSupport?.restraint??supportPreset(node.restraint);
}
export function supportKind(node={}){
 const model=modelRestraint(node);
 return SUPPORT_PRESETS.find(k=>DOF_KEYS.every(d=>Boolean(model[d])===supportPreset(k)[d]))??'CUSTOM';
}
