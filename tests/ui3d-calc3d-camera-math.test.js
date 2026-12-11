import test from 'node:test';
import assert from 'node:assert/strict';
import { fitCamera, upVector, viewDirection, gridPlacement } from '../src/3d-analysis/view/cameraMath.js';
const close = (a,b,tol=1e-6) => assert.ok(Math.abs(a-b)<=tol, `${a} != ${b}`);
const pts = [[0,0,0],[6000,0,0]];
const base = {points:pts,direction:[0,0,1],up:[0,1,0],width:1000,height:500,pad:0};
test('U1: up vectors',()=>{ assert.deepEqual(upVector('Z'),[0,0,1]); assert.deepEqual(upVector('Y'),[0,1,0]); });
test('U2: eight view directions',()=>{for(const [axis,dirs] of Object.entries({Z:{top:[0,-.001,1],front:[0,-1,0],right:[1,0,0],iso:[1,-1,1]},Y:{top:[0,1,.001],front:[0,0,1],right:[1,0,0],iso:[1,1,1]}}))for(const [view,expected] of Object.entries(dirs)){const d=viewDirection(view,axis); close(Math.hypot(...d),1,1e-9); d.forEach((v,i)=>close(v,expected[i]/Math.hypot(...expected),1e-9));}});
test('U3: ortho hand calculation',()=>{ const f=fitCamera({...base,ortho:true}); assert.deepEqual(f.target,[3000,0,0]); assert.deepEqual(f.position,[3000,0,12000]); close(f.zoom,.14166666666666666); });
test('U4: perspective hand calculation',()=>{ const f=fitCamera(base); close(f.position[2],3377.6,.1); });
test('U5: single point',()=>{const f=fitCamera({...base,points:[[1000,2000,3000]],ortho:true});assert.deepEqual(f.target,[1000,2000,3000]);close(f.zoom,.85); close(f.position[2],5000);});
test('U6: grid elevation and plane',()=>{const p=[[0,-500,-100],[1000,200,400]],z=gridPlacement({points:p,verticalAxis:'Z',maxOd:168.3}),y=gridPlacement({points:p,verticalAxis:'Y',maxOd:168.3});close(z.position[2],-268.3);close(y.position[1],-668.3);assert.deepEqual(z.rotation,[Math.PI/2,0,0]);assert.deepEqual(y.rotation,[0,0,0]);});
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>a.map(v=>v/Math.hypot(...a));
function project(p,f,d,up,w,h,ortho){const forward=d.map(v=>-v),r=unit(cross(forward,up)),u=cross(r,forward),v=sub(p,f.position),depth=dot(v,forward),t=Math.tan(25*Math.PI/180);return ortho?[dot(v,r)*f.zoom*2/w,dot(v,u)*f.zoom*2/h]:[dot(v,r)/(depth*t*w/h),dot(v,u)/(depth*t)];}
const route=[[0,0,0],[7620,0,0],[7620,4572,0],[7620,4572,3048]];
test('Critical 1: no clipping across 48 route projections',()=>{for(const axis of ['Y','Z'])for(const view of ['top','front','right','iso'])for(const [width,height] of [[320,900],[1000,500],[1800,300]])for(const ortho of [true,false]){const d=viewDirection(view,axis),up=upVector(axis),f=fitCamera({points:route,direction:d,up,width,height,ortho,pad:420.75});for(const p of route){const xy=project(p,f,d,up,width,height,ortho);assert.ok(xy.every(v=>Math.abs(v)<=1+1e-9));}}});
test('Critical 2: Z-up orthographic top collapses vertical leg',()=>{const d=viewDirection('top','Z'),up=upVector('Z'),f=fitCamera({points:route,direction:d,up,width:1000,height:500,ortho:true});const a=project(route[2],f,d,up,1000,500,true),b=project(route[3],f,d,up,1000,500,true);assert.ok(Math.hypot((a[0]-b[0])*500,(a[1]-b[1])*250)<3);});
test('Critical 3: front Z-up projects higher node above lower',()=>{const d=viewDirection('front','Z'),up=upVector('Z'),f=fitCamera({points:route,direction:d,up,width:1000,height:500,ortho:true});const a=project(route[2],f,d,up,1000,500,true),b=project(route[3],f,d,up,1000,500,true);close(a[0],b[0]);assert.ok(b[1]>a[1]);});
test('General 1: translation invariance',()=>{const offset=[1e6,-2e6,3e6];const f=fitCamera(base),g=fitCamera({...base,points:pts.map(p=>p.map((v,i)=>v+offset[i]))}); f.position.forEach((v,i)=>close(g.position[i]-offset[i],v));close(f.zoom,g.zoom);});
test('General 2: grid division cap and horizontal centre',()=>{const g=gridPlacement({points:[[0,0,0],[1e6,500,100]],verticalAxis:'Z',maxOd:168.3});assert.equal(g.divisions,200);assert.deepEqual(g.position,[500000,250,-168.3]);});

test('X-up compatibility: exact axis and horizontal grid',()=>{assert.deepEqual(upVector('X'),[1,0,0]);assert.deepEqual(viewDirection('front','X'),[0,0,-1]);const g=gridPlacement({points:[[-100,0,0],[1000,100,400]],verticalAxis:'X',maxOd:168.3});close(g.position[0],-268.3);assert.deepEqual(g.rotation,[0,0,-Math.PI/2]);});
