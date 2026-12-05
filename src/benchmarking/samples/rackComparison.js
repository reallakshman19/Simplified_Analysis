export function rackComparisonValue(r,k){
 const [kind,id,...rest]=k.split(".");
 if(k==="layoutWidthMm")return r.layout?.width_mm;
 if(k==="totalMassKg")return r.totalMassKg;
 if(kind==="layout")return r.layout?.layout.find(x=>x.id===id)?.[rest[0]];
 if(kind==="section")return r.layout?.pairs.find(x=>x.a+"-"+x.b===id)?.clearanceMm;
 if(kind==="bay")return r.bayResults?.find(x=>x.id===id)?.lines.find(x=>x.id===rest[0])?.[rest[1]];
 if(kind==="frame"){let f=r.frameResults?.[id];if(rest[0]==="totalMassKg")return f?.totalMassKg;let [a,b,...tail]=rest;return tail.reduce((v,key)=>v?.[key],(a==="node"?f?.nodeResults:f?.elementResults)?.[b]);}
 if(kind==="supportForce")return r.totalSupportForceN?.[Number(id)];
 if(kind==="clearance")return r.clearancePairs?.find(x=>x.a+"-"+x.b===id)?.minimumClearanceMm;
}
export function compareRackReference(r,reference){
 const rows=Object.entries(reference.expected).map(([key,expected])=>{const actual=rackComparisonValue(r,key),error=Number.isFinite(actual)?Math.abs(actual-expected):null,tolerance=Math.max(key.includes("displacement")?reference.tolerance.displacementAbs:reference.tolerance.abs,Math.abs(expected)*reference.tolerance.relative);return {key,expected,actual:actual??null,error,tolerance,passed:error!==null&&error<=tolerance}});
 const passed=rows.filter(x=>x.passed).length;
 return {id:reference.id,scope:reference.basis,recordedAt:new Date().toISOString(),passed,total:rows.length,percent:100*passed/rows.length,rows,result:r};
}
