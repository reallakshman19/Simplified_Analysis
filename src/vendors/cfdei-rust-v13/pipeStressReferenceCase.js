// Generated locally from frozen CFDEI TypeScript; do not edit.
/** Named, explicitly reviewed mechanical-only replay; not a licensed code load case by inference. */



export const validPipeStressReferenceCase=(v                                  )                             =>!!v&&typeof v.id==="string"&&v.id.trim().length>0&&v.id.length<=100&&["W","W+H"].includes(v.formula)&&["OWNER_BENCHMARK_REFERENCE","CAESAR_REPORTED_CASE"].includes(v.authority)&&typeof v.evidenceRef==="string"&&v.evidenceRef.trim().length>0&&v.verified===true&&(v.beamTheory===undefined||v.beamTheory==="EULER_BERNOULLI_SOURCE_REFERENCE")&&(v.precisionMethod===undefined||v.precisionMethod==="DOUBLE_DOUBLE_SPARSE_REFERENCE"&&v.beamTheory==="EULER_BERNOULLI_SOURCE_REFERENCE")&&(v.loadFractions===undefined||Array.isArray(v.loadFractions)&&v.loadFractions.length>0&&v.loadFractions.length<=256&&v.loadFractions.at(-1)===1&&v.loadFractions.every((x,i)=>Number.isFinite(x)&&x>0&&x<=1&&(i===0||x>v.loadFractions [i-1])));
