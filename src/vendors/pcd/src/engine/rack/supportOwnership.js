import {DOF_KEYS,modelRestraint,supportPreset,SUPPORT_PRESETS} from '../frame/supportPresets.js';
export function rackEndPreset(line,bay,global,end){
 const raw=line.bayEndRestraints?.[bay.id]?.[end]??bay[end+'Preset']??global[end+'Preset'];
 return {preset:SUPPORT_PRESETS.includes(raw)?raw:'ANCHOR',explicit:SUPPORT_PRESETS.includes(raw),invalid:raw!=null&&!SUPPORT_PRESETS.includes(raw)};
}
export function applyRackEnd(node,spec,tier){
 const tag='A-'+Math.round(node.x);
 const restrained=spec.preset!=='FREE';
 return {...node,restraint:spec.preset,meta:{...node.meta,rackEnd:spec,sketcherType:spec.preset.toLowerCase(),sketcherSupport:{restraint:supportPreset(spec.preset),supportTag:restrained?tag:null},rackGroup:restrained?tag+'-T'+tier:undefined}};
}
// Co-located bay endpoints describe one physical node, not two independent anchors.
// Explicit declarations replace legacy assumptions; two differing explicit physical
// supports act together at the common station and are reported.
export function mergeRackBoundary(a,b){
 const ea=a.meta?.rackEnd,eb=b.meta?.rackEnd;
 if(!ea||!eb)return {node:a,warnings:[]};
 const ra=modelRestraint(a),rb=modelRestraint(b);
 const different=DOF_KEYS.some(k=>Boolean(ra[k])!==Boolean(rb[k]));
 if(ea.explicit!==eb.explicit){const chosen=ea.explicit?a:b;return {node:{...chosen,id:a.id},warnings:different?['Shared bay station '+a.x+' mm: explicit end restraint replaces legacy anchor assumption.']:[]};}
 if(!different)return {node:a,warnings:[]};
 const restraint=Object.fromEntries(DOF_KEYS.map(k=>[k,Boolean(ra[k]||rb[k])]));
 const tag=a.meta?.rackGroup??b.meta?.rackGroup;
 return {node:{...a,restraint:'CUSTOM',meta:{...a.meta,rackGroup:tag,sketcherSupport:{restraint,supportTag:a.meta?.sketcherSupport?.supportTag??b.meta?.sketcherSupport?.supportTag},rackEnd:{preset:'CUSTOM',explicit:true}}},warnings:['Shared bay station '+a.x+' mm: differing explicit end restraints combined at the same physical node; review the declared support directions.']};
}
