// Case-local immutable result ownership. Exact plain-data equality, no rounding,
// hash collisions, JSON coercion, or removal of engineering fields.
const plain=v=>v!==null&&typeof v==='object'&&(Array.isArray(v)||Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const keysEqual=(a,b)=>a.length===b.length&&a.every((k,i)=>k===b[i]);
export function sameCaseData(a,b){
 if(Object.is(a,b))return true;
 if(!plain(a)||!plain(b)||Object.getPrototypeOf(a)!==Object.getPrototypeOf(b)||Array.isArray(a)&&a.length!==b.length)return false;
 const keys=Object.keys(a);return keysEqual(keys,Object.keys(b))&&keys.every(k=>sameCaseData(a[k],b[k]));
}
export function createCaseRecordOwner(){
 const owned=new WeakSet();
 function share(value,prior,memo=new WeakMap()){
  if(!plain(value))return value;
  if(owned.has(value))return value;
  if(memo.has(value))return memo.get(value);
  const array=Array.isArray(value),keys=Object.keys(value);
  const comparable=plain(prior)&&owned.has(prior)&&Object.getPrototypeOf(value)===Object.getPrototypeOf(prior)&&(!array||value.length===prior.length);
  let identical=comparable&&keysEqual(keys,Object.keys(prior));
  if(identical&&keys.every(k=>{const v=value[k];return !plain(v)&&Object.is(v,prior[k]);})){
   memo.set(value,prior);return prior;
  }
  const out=array?new Array(value.length):Object.create(Object.getPrototypeOf(value));
  memo.set(value,out);
  for(const k of keys){
   const v=share(value[k],comparable&&Object.hasOwn(prior,k)?prior[k]:undefined,memo);
   if(!comparable||!Object.hasOwn(prior,k)||!Object.is(v,prior[k]))identical=false;
   if(k==='__proto__')Object.defineProperty(out,k,{value:v,enumerable:true,writable:true,configurable:true});else out[k]=v;
  }
  if(identical){memo.set(value,prior);return prior;}
  Object.freeze(out);owned.add(out);return out;
 }
 function compactCase(record,prior){
  const a=record.frame.results,b=prior?.frame?.results,memo=new WeakMap();
  // All result keys remain ordinary enumerable data and retain their original
  // JSON and structured-clone representation. Detach before sharing.
  for(const key of ['physicalProject','inputRecords','memberResults','codeAssessments','massCoverage','pressureActions','nodeResults','elementResults','componentResults','componentMesh','physicalOwnerResults','massProperties','clearanceBasis','localComponentEnds','boundaryOwnerReactions','rigidResults','junctionResults','rigidLinkResults','contactResults']){
   if(plain(a[key]))a[key]=share(a[key],b?.[key],memo);
  }
  for(const key of ['members','stateScreens'])if(plain(record[key]))record[key]=share(record[key],prior?.[key],memo);
  return record;
 }
 return {share,compactCase};
}
