import {solveEngineeringProject} from './solveEngineeringProject.js';
// Worker is optional; explicit synchronous fallback when unavailable, with same solver.
export function runEngineeringAsync(input,{signal,workerFactory}={}){
 if(signal?.aborted)return Promise.reject(new Error('Calculation cancelled'));
 if(!workerFactory&&typeof Worker==='undefined')return Promise.resolve().then(()=>solveEngineeringProject(input));
 return new Promise((resolve,reject)=>{
  let w,done=false;
  const finish=(error,value)=>{if(done)return;done=true;signal?.removeEventListener('abort',abort);w?.terminate();error?reject(error):resolve(value);};
  const abort=()=>finish(new Error('Calculation cancelled'));
  try{w=workerFactory?workerFactory():new Worker(new URL('./engineeringWorker.js',import.meta.url),{type:'module'});}
  catch(e){signal?.addEventListener('abort',abort,{once:true});Promise.resolve().then(()=>{if(signal?.aborted)throw Error('Calculation cancelled');return solveEngineeringProject(input);}).then(v=>finish(null,v),e=>finish(e));return;}
  signal?.addEventListener('abort',abort,{once:true});
  w.onmessage=({data})=>{if(data.id===1)finish(data.error?new Error(data.error):null,data.result);};
  w.onerror=e=>finish(new Error(e.message||'Calculation worker failed; retry calculation.'));
  try{w.postMessage({id:1,input});}catch(e){finish(e);}
 });
}
