import test from 'node:test';
import assert from 'node:assert/strict';
import {renderIsoCanvasLabels as donor} from '../vendor/iso-draw/pipetools/js/iso3d/isoCanvasLabels.js';
import {renderIsoCanvasLabels as indexed} from '../vendor/iso-draw-adaptations/pipetools/js/iso3d/isoCanvasLabels.js';
test('large-scene label bucket filter preserves donor SVG, priority, hit metadata and all boxes exactly',()=>{
 let seed=197;const rng=()=>((seed=(1664525*seed+1013904223)>>>0)/2**32);
 for(const [n,width,height] of [[10,390,240],[1000,390,240],[2000,1440,900],[10000,984,620],[50000,1440,900]]){
  const view={width,height};
  const nodes=Array.from({length:2*n},()=>({x:(rng()-.2)*width*1.5,y:(rng()-.2)*height*1.5}));
  nodes.push({x:-1e12,y:1e12},{x:width+9,y:height},{x:0,y:0},{x:32,y:32},{x:64,y:64});
  const labels=Array.from({length:n},(_,i)=>({id:'S'+i,x:nodes[i*2].x,y:nodes[i*2].y-15,anchorY:nodes[i*2].y,text:'Pipe '+i+' · 1.10 m',priority:i%53===0?5:i%17===0?3:0,hit:i%2?'length':'segment'}));
  assert.deepEqual(indexed(labels,view,nodes),donor(labels,view,nodes),n+' labels');
 }
 const nodes=Array.from({length:1000},(_,i)=>({x:15*i,y:0}));nodes.push({x:Infinity,y:NaN});
 assert.deepEqual(indexed([{id:'one',x:64,y:64,text:'one',priority:5,hit:'nodeLabel'}],{width:300,height:200},nodes),donor([{id:'one',x:64,y:64,text:'one',priority:5,hit:'nodeLabel'}],{width:300,height:200},nodes));
});
