import test from 'node:test';import assert from 'node:assert/strict';
import {events} from '@react-three/fiber';
import {guardCanvasEventManager} from '../src/core/viewport/canvasEventLifecycle.js';
import {safeCanvasEvents} from '../src/core/viewport/safeCanvasEvents.js';
function store(){let state={events:null};const s={getState:()=>state,set:f=>{state={...state,...(typeof f==='function'?f(state):f)};}};state.set=s.set;return s;}
const target=()=>{const added=[],removed=[];return {isConnected:true,added,removed,addEventListener:(...a)=>added.push(a),removeEventListener:(...a)=>removed.push(a)};};
test('reproduce real r3f pointer factory null target and guard retired Canvas connection; normal pointer handlers preserved',()=>{
 const original=store();original.getState().events=events(original);assert.throws(()=>original.getState().events.connect(null),/addEventListener/);
 const s=store();const wrapped=safeCanvasEvents(s);s.getState().events=wrapped;
 assert.doesNotThrow(()=>wrapped.connect(null));assert.ok(!s.getState().events.connected);
 const live=target();wrapped.connect(live);assert.equal(s.getState().events.connected,live);assert.ok(live.added.length>0);assert.equal(live.added.length,Object.keys(wrapped.handlers).length);
 const dead=target();dead.isConnected=false;wrapped.connect(dead);assert.equal(dead.added.length,0);assert.equal(live.removed.length,live.added.length);assert.ok(!s.getState().events.connected);
 const later=target();wrapped.connect(later);assert.equal(later.added.length,live.added.length);wrapped.disconnect();assert.equal(later.removed.length,later.added.length);
});
test('invalid target does not replace active handlers with a fabricated event target',()=>{
 let calls=0,disconnect=0;const wrapped=guardCanvasEventManager({handlers:{onClick:()=>{}},connect(){calls++;},disconnect(){disconnect++;}});
 for(const p of [undefined,null,{},false])wrapped.connect(p);
 assert.equal(calls,0);assert.equal(disconnect,4);assert.equal(typeof wrapped.handlers.onClick,'function');
});
