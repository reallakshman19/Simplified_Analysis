// Content-based input identity, independent of object identity and UI rendering.
function canonical(value){
 if(value===undefined)return ['undefined'];
 if(value===null)return ['null'];
 if(typeof value==='number')return ['number',Number.isFinite(value)?value:String(value)];
 if(typeof value==='boolean'||typeof value==='string')return [typeof value,value];
 if(Array.isArray(value))return ['array',value.map(canonical)];
 if(typeof value==='object')return ['object',Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>[k,canonical(value[k])])];
 throw Error('Unsupported engineering input type: '+typeof value);
}
export const inputKey=(input,session=0)=>JSON.stringify(canonical({session,input}));
function revisionId(key){let h=14695981039346656037n;for(let i=0;i<key.length;i++){h=BigInt.asUintN(64,(h^BigInt(key.charCodeAt(i)))*1099511628211n);}return 'eng-'+h.toString(16).padStart(16,'0');}
export function captureCalculation(input,session=0){
 const snapshot=structuredClone(input),key=inputKey(snapshot,session);
 return {input:snapshot,key,revision:revisionId(key),session};
}
export function resultFreshness(record,currentKey){return !record?'UNAVAILABLE':record.key===currentKey?'CURRENT':'HISTORICAL';}
export function calculationProvenance(record,currentKey){return {inputRevision:record.revision,inputSession:record.session,freshness:resultFreshness(record,currentKey)};}
export function attachCalculationResult(capture,result,reference=null){return {...capture,result,reference};}
