import * as THREE from 'three';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import {resolveScreenPick as candidate} from '../src/sketcher/viewport/screenPick.js';
const base=process.env.SKETCHER_INDEX_BASELINE;
if(!base)throw Error('Set SKETCHER_INDEX_BASELINE to exact paired checkout.');
const {resolveScreenPick:baseline}=await import(pathToFileURL(resolve(base,'src/sketcher/viewport/screenPick.js')).href);
const oraclePath=process.env.SKETCHER_INDEX_ORACLE;
if(!oraclePath)throw Error('Provide exact baseline source with only candidate cutoff replaced by Infinity (exhaustive oracle).');
const {resolveScreenPick:oracle}=await import(pathToFileURL(resolve(oraclePath)).href);
const p95=a=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1];
const elapsed=(fn)=>{const t=process.hrtime.bigint(),result=fn();return {result,ms:Number(process.hrtime.bigint()-t)/1e6};};
const size={width:1366,height:768};
function graph(count,layout){
 const nodes={},segments=[];
 for(let i=0;i<count;i++){
   const x=(i%250)*1000-125000,y=Math.floor(i/250)*1000-100000;
   const a='A'+i,b='B'+i,scale=layout==='wide'?1:.04;
   nodes[a]={pos:[x*scale,y*scale,0]};nodes[b]={pos:[(x+900)*scale,y*scale,0]};
   segments.push({id:'S'+i,startNode:a,endNode:b});
 }
 return {nodes,segments};
}
function camera(){const c=new THREE.OrthographicCamera(-10000,10000,5600,-5600,.1,1000000);c.position.set(0,0,50000);c.lookAt(0,0,0);c.updateProjectionMatrix();return c;}
const picks=[baseline,candidate],name=['baseline','candidate'];
for(const count of [1000,10000,50000])for(const layout of ['wide','dense']){
 const g=graph(count,layout),cams=[camera(),camera()],data=[{cold:[],warm:[]},{cold:[],warm:[]}],resolvedDifferences=[];
 // Alternate variant order per pose; same graph and projected pointer sequence.
 for(let i=0;i<11;i++){
   const order=i%2?[1,0]:[0,1],out=[[],[]],points=[{x:683+i,y:384},...Array.from({length:i>0?10:0},(_,k)=>({x:50+((i*67+k*59)%1250),y:50+((i*31+k*37)%650)}))];
   for(const j of order){
     const c=cams[j];c.position.x=i*25;c.lookAt(i*25,0,0);c.updateMatrixWorld(true);
     const args={...g,camera:c,size,hoverPass:true};
     const first=elapsed(()=>picks[j]({...args,pointerPx:{x:683+i,y:384}}));data[j].cold.push(first.ms);out[j].push(first.result);
     if(i>0)for(let k=0;k<10;k++){
       const x=50+((i*67+k*59)%1250),y=50+((i*31+k*37)%650);
       const hit=elapsed(()=>picks[j]({...args,pointerPx:{x,y}}));data[j].warm.push(hit.ms);out[j].push(hit.result);
     }
   }
   for(let k=0;k<out[0].length;k++){
     try{assert.deepEqual(out[0][k],out[1][k]);}
     catch{const expected=oracle({...g,camera:cams[1],size,hoverPass:true,pointerPx:points[k]});assert.deepEqual(out[1][k],expected,'Cached result differs from exhaustive oracle');resolvedDifferences.push({pose:i,point:points[k],old:out[0][k],correct:expected});}
   }
 }
 const report={count,layout,pairedPicks:111,resolvedDifferences,variants:Object.fromEntries(data.map((d,i)=>[name[i],{coldGraphMs:d.cold[0],coldCameraP95:p95(d.cold.slice(1)),warmP95:p95(d.warm),warmSamples:d.warm.length}]))};
 console.log(JSON.stringify(report));
}
