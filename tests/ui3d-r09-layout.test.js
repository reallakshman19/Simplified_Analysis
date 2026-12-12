import test from 'node:test';import assert from 'node:assert/strict';import {fitDocks} from '../src/3d-analysis/browser/dockLayout.js';import {pageRows} from '../src/3d-analysis/browser/pageRows.js';
test('five desktop widths preserve modelling space with requested open docks',()=>{for(const w of [1024,1280,1366,1440,1920])assert.ok(fitDocks(w,240,380,false,false).canvas>=520);});
test('large requested panels shrink rather than force zero canvas',()=>{assert.ok(fitDocks(1100,420,560,false,false).canvas>=520);});
test('manual priority opens left rather than right at constrained width',()=>{const v=fitDocks(1024,240,380,false,false,'left');assert.equal(v.rightCollapsed,true);assert.equal(v.leftCollapsed,false);});
test('all four explicitly requested dock states survive wide layout',()=>{for(const l of [false,true])for(const r of [false,true]){const v=fitDocks(1920,240,380,l,r);assert.equal(v.leftCollapsed,l);assert.equal(v.rightCollapsed,r);}});
test('maximum requested width has sane geometry at 1024px',()=>{for(const p of ['left','right']){const v=fitDocks(1024,420,560,false,false,p);assert.ok(v.canvas>=520);assert.ok(v.left>=40&&v.right>=40);}});
test('bounded pages preserve all 10001 identities without gaps',()=>{const a=Array.from({length:10001},(_,i)=>i);const all=[];for(let i=0;i<101;i++)all.push(...pageRows(a,i,100).rows);assert.deepEqual(all,a);});
test('empty group and stale page after search recover',()=>{assert.deepEqual(pageRows([],100,100),{rows:[],page:0,count:1});assert.equal(pageRows([1,2,3],100,2).page,1);});
