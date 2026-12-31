export function normalizeMomentKeys(nodeLoads = {}, caseLoads = {}) {
  const norm = (src) => {
    const out = { ...(src || {}) };
    for (const [m, r] of [['mx', 'rx'], ['my', 'ry'], ['mz', 'rz']]) {
      if (Object.hasOwn(out, m)) { out[r] = out[r] ?? out[m]; delete out[m]; }
    }
    return out;
  };
  return { ...norm(nodeLoads), ...norm(caseLoads) };
}


// Ordered terms preserve source loads and explicit zero.
export function applyNodeLoadTerms(loads,nodeId,terms=[]){
 const out={...loads};for(const t of terms){if(t.nodeId!==nodeId)continue;const k=({mx:'rx',my:'ry',mz:'rz'})[t.dof]??t.dof;if(!['x','y','z','rx','ry','rz'].includes(k)||!Number.isFinite(t.value)||!['ADD','REPLACE'].includes(t.mode))throw Error('Invalid nodal load term on '+nodeId);out[k]=t.mode==='ADD'?(out[k]??0)+t.value:t.value;}return out;
}

/** Reject only malformed optional terms, retaining the source records and all valid load terms. */
export function partitionNodeLoadTerms(input,index){
 const terms=[],unapplied=[],warnings=[];
 if(!Array.isArray(input))return {terms,unapplied:[{term:input,reason:'Expected an array'}],warnings:['Invalid nodal load term list; base loads retained.']};
 input.forEach((term,i)=>{
  const key=({mx:'rx',my:'ry',mz:'rz'})[term?.dof]??term?.dof;
  const reason=!index.has(term?.nodeId)?'target not found':!['x','y','z','rx','ry','rz'].includes(key)||!Number.isFinite(term?.value)||!['ADD','REPLACE'].includes(term?.mode)?'invalid degree of freedom, mode or value':null;
  if(reason){unapplied.push({index:i,term,reason});warnings.push('Nodal load term '+(i+1)+' '+(term?.nodeId??'unknown')+': '+reason+'; remaining loads retained.');}
  else terms.push(term);
 });return {terms,unapplied,warnings};
}
