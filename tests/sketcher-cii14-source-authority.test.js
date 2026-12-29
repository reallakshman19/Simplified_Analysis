import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {verifyCii14NativeReview} from '../src/core/geometry/adapters/cii14NativeReview.js';
import {nativeRestraintAuthority,nativeRestraintWitness} from '../src/core/geometry/adapters/cii14RestraintWitness.js';
import {nativeRigidSpanTransferWitness} from '../src/core/geometry/adapters/cii14RigidSpanAuthority.js';
import {fromUxmlXml} from '../src/core/pcd/pcdApi.js';
const raw=fs.readFileSync(new URL('fixtures/uxml/cii14-pointer-source-law-control.uxml',import.meta.url),'utf8'),native=await verifyCii14NativeReview(raw),g=fromUxmlXml(raw);
const plan=(n=native,graph=g,id='SUP:s')=>nativeRestraintAuthority(n,graph,id);
const marker='    <Item data="{&quot;kind&quot;:&quot;cii14-source-v1&quot;,&quot;payload&quot;:&quot;',end='&quot;}"/>\n';
function pointerFixture(edits){const idx=raw.indexOf(marker),last=raw.indexOf(end,idx),old=raw.slice(idx+marker.length,last).split('.')[1],rows=Buffer.from(old,'base64').toString('utf8').split('\n'),first=rows.findIndex(l=>l.startsWith('#$')&&l.slice(2).trim()==='ELEMENTS')+1;
 for(const [el,ptr] of edits){const i=first+(el-1)*15+12,row=rows[i];rows[i]=row.slice(0,41)+String(ptr).padStart(13)+row.slice(54);}
 const payload=Buffer.from(rows.join('\n')).toString('base64'),model=raw.slice(0,idx)+raw.slice(last+end.length),digest=createHash('sha256').update(model+'\0'+payload).digest('base64');return raw.slice(0,idx)+marker+digest+'.'+payload+end+raw.slice(last+end.length);
}
test('Source authority reads the exact native RESTRANT block pointer and matches all three compound slots',()=>{const p=plan();assert.ok(p.ok,p.reason);assert.equal(native.restraintOwnership.rows.length,1);assert.equal(native.restraintOwnership.rows[0].element,3);assert.equal(native.restraintOwnership.rows[0].record,1);assert.deepEqual(p.rows.map(r=>[r.record,r.slot]),[[1,1],[1,2],[1,3]]);assert.equal(p.rows.every(r=>r.pointerLine===native.restraintOwnership.rows[0].pointerLine),true);});
test('Double-acting axial scalar clearance means one full gap each side, not total width or cardinal snapping',()=>{const p=plan();assert.ok(p.ok,p.reason);const stop=p.rows.find(r=>r.type===9),guide=p.rows.find(r=>r.type===8);assert.equal(stop.negativeGapMm,1);assert.equal(stop.positiveGapMm,1);assert.equal(stop.positiveFree,false);assert.equal(stop.gapBasis,'NATIVE_EQUAL_SIDE_GAPS');assert.ok(stop.axis[2]>0&&stop.axis[2]<.01);assert.deepEqual([guide.negativeGapMm,guide.positiveGapMm],[0,0]);});
test('Source signed free directions retain one-way and bilateral values, exact native marker is not a chosen mechanical spring',()=>{const p=plan(native,g,'SUP-GLOBAL:s');assert.ok(p.ok,p.reason);const x=p.rows[0];assert.deepEqual(x.positiveFreeAxis,[0,-1,0]);assert.deepEqual([x.negativeGapMm,x.positiveGapMm,x.positiveFree],[0,null,true]);assert.equal(x.stiffnessNPerMm,175127000000);assert.equal(x.stiffnessMode,null);assert.equal(x.stiffnessAuthority,'RAW_NATIVE_RIGID_MARKER_NOT_EFFECTIVE_SPRING');assert.equal(p.rows[1].positiveFree,false);assert.equal(p.rows[1].positiveGapMm,0);});
test('Wrong, missing or multiply-owned block pointer cannot qualify source face authority',async()=>{for(const mutations of [[[3,0]],[[3,0],[2,1]],[[2,1]],[[3,2]]]){const n=await verifyCii14NativeReview(pointerFixture(mutations));assert.equal(n.status,'VERIFIED_ORIGINAL_BYTES');assert.equal(plan(n).ok,false);assert.ok(nativeRestraintWitness(n,g,'SUP:s').ok);}});
test('Unsupported source pointer/slot, mismatched geometry carrier and tampered original evidence cannot authorize a plan',async()=>{const n=structuredClone(native);n.rows[0].slot=0;assert.equal(plan(n).ok,false);const graph=structuredClone(g);graph.supports[0].hostCandidates[0].componentId='P1';assert.equal(plan(native,graph).ok,false);assert.equal((await verifyCii14NativeReview(raw.replace('cii14-source-v1','cii14-source-v2'))).status,'HOLD');});
test('Review/export plan is source-bound, rederivable and never mutates original graph or native bytes',()=>{const before=JSON.stringify(g),pn=JSON.stringify(native),p=plan();assert.ok(p.ok);assert.equal(p.sourceSha256,native.sourceSha256);assert.equal(p.status,'VERIFIED_NATIVE_SOURCE_FACE_LAWS_NOT_ASSIGNED');assert.equal(p.analysisRelease,'BLOCKED');assert.equal(JSON.stringify(g),before);assert.equal(JSON.stringify(native),pn);assert.deepEqual(JSON.parse(JSON.stringify(p)),p);});
test('Rigid shortening that moves error onto a previously exact neighbor is not dimensional resolution',()=>{const n={status:'VERIFIED_ORIGINAL_BYTES',upAxis:'Y',sourceSha256:'source',geometry:{status:'NATIVE_FIELDS_REVIEWED',elements:[{element:10,from:1,to:2,deltaMm:[100,0,0]},{element:11,from:2,to:3,deltaMm:[800,0,0]}],cycles:[{id:'loop',magnitudeMm:2.35,residualMm:[-2.35,0,0],walk:[{element:10},{element:11}]}]},rigids:{rows:[{element:10,weightN:420}]}},station=[{id:'a',station:1,point:[0,0,0]},{id:'b',station:2,point:[102.35,0,0]},{id:'c',station:3,point:[902.35,0,0]}],members=[{id:'R',a:'a',b:'b',element:10},{id:'P',a:'b',b:'c',element:11}],p={ok:true,element:10,nodeId:'b',newPoint:[100,0,0],rigidMemberId:'R',pipeMemberId:'P'},before=JSON.stringify(station);
 const t=nativeRigidSpanTransferWitness(n,p,station,members),close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);assert.equal(t.authority,'SOURCE_DIMENSION_RESIDUAL_TRANSFER_NOT_RESOLUTION');close(t.rows[0].beforeMagnitudeMm,2.35);close(t.rows[0].afterMagnitudeMm,0);close(t.rows[1].beforeMagnitudeMm,0);close(t.rows[1].afterMagnitudeMm,2.35);assert.equal(t.exactDryBodyWeightN,420);assert.equal(t.cycles.length,1);assert.equal(t.analysisRelease,'BLOCKED');assert.equal(JSON.stringify(station),before);assert.equal(nativeRigidSpanTransferWitness(n,p,station,[{...members[0],a:'else'},members[1]]),null);});

import {createPortableLawWorksheet,verifyPortableLawWorksheet} from '../src/core/geometry/adapters/cii14LawWorksheetPortable.js';

// C28 transfer functions use genuine verified native fixture data. The
// independent checksum re-seal makes original-row falsifiers stronger than
// testing only accidental file corruption.
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const reseal=x=>{const {worksheetSha256,...body}=x;return {...body,worksheetSha256:createHash('sha256').update(canonical(body)).digest('hex')};};
const ids=['SUP:s','SUP-GLOBAL:s'];
function authoredChoices(){return Object.fromEntries(ids.map(id=>[id,Object.fromEntries(plan(native,g,id).rows.map((r,i)=>[[r.record,r.slot,r.line].join(':'),i%2?{mode:'FINITE_NORMAL',stiffnessNPerMm:123.45}:{mode:'IDEAL_NORMAL'}]))]));}
test('C28 portable v2 exact source and both owner scopes roundtrip, no effective assignment',async()=>{
 const before=JSON.stringify([native,g]),choices=authoredChoices(),built=await createPortableLawWorksheet(native,g,ids,choices);assert.ok(built.ok,built.reason);
 const exported=JSON.parse(JSON.stringify(built.worksheet)),loaded=await verifyPortableLawWorksheet(exported,native,g);assert.ok(loaded.ok,loaded.reason);
 assert.equal(loaded.integrity,'CHECKSUM_VERIFIED_NOT_SIGNATURE');assert.equal(loaded.recorded,6);assert.equal(loaded.unresolved,0);assert.deepEqual(loaded.choices,choices);assert.equal(loaded.workingAssignment,false);
 assert.deepEqual((await createPortableLawWorksheet(native,g,loaded.ownerIds,loaded.choices)).worksheet,exported);assert.equal(JSON.stringify([native,g]),before);
});
test('C28 tampered choice checksum, stale verified source, and duplicate identities rejected',async()=>{
 const {worksheet}=await createPortableLawWorksheet(native,g,ids,authoredChoices());
 let x=structuredClone(worksheet);x.owners[0].rows[0].decision.mode='FINITE_NORMAL';assert.match((await verifyPortableLawWorksheet(x,native,g)).reason,/checksum mismatch/);
 x=structuredClone(worksheet);x.owners.push(x.owners[0]);assert.match((await verifyPortableLawWorksheet(reseal(x),native,g)).reason,/unique/);
 x=structuredClone(worksheet);x.owners[0].rows.push(x.owners[0].rows[0]);assert.match((await verifyPortableLawWorksheet(reseal(x),native,g)).reason,/Duplicate/);
 const changed=await verifyCii14NativeReview(pointerFixture([[3,0]]));assert.equal(changed.status,'VERIFIED_ORIGINAL_BYTES');assert.notEqual(changed.sourceSha256,native.sourceSha256);
 assert.match((await verifyPortableLawWorksheet(worksheet,changed,g)).reason,/SHA-256 differs/);
});
test('C28 re-sealed tampered original owner, pointer, signed axis/gap or raw marker rejected against actual source',async()=>{
 const {worksheet}=await createPortableLawWorksheet(native,g,ids,authoredChoices());
 for(const mutate of [o=>{o.station++;},o=>{o.carrierElement++;},o=>{o.componentId='wrong';},o=>{o.rows[0].original.pointerLine++;},o=>{o.rows[0].original.record++;},o=>{o.rows[0].original.slot++;},o=>{o.rows[0].original.line++;},o=>{o.rows[0].original.axis[0]*=-1;o.rows[0].original.axis[2]+=.1;},o=>{o.rows[0].original.negativeGapMm+=1;},o=>{o.rows[0].original.positiveFree=!o.rows[0].original.positiveFree;},o=>{o.rows[0].original.originalStiffnessNPerCm+=1;}]){
  const x=structuredClone(worksheet);mutate(x.owners[0]);const v=await verifyPortableLawWorksheet(reseal(x),native,g);assert.equal(v.ok,false,v.reason);
 }
 const badGraph=structuredClone(g);badGraph.supports.find(q=>q.id==='SUP:s').hostCandidates[0].componentId='P1';assert.equal((await verifyPortableLawWorksheet(worksheet,native,badGraph)).ok,false);
});
test('C28 re-sealed invalid effective values, unauthorized assignment, unverified source, and wrong scope rejected',async()=>{
 const {worksheet}=await createPortableLawWorksheet(native,g,ids,authoredChoices());
 for(const force of [0,-1,null,Infinity]){const x=structuredClone(worksheet);x.owners[0].rows[0].decision.mode='FINITE_NORMAL';x.owners[0].rows[0].decision.stiffnessNPerMm=force;assert.equal((await verifyPortableLawWorksheet(reseal(x),native,g)).ok,false);}
 const x=structuredClone(worksheet);x.workingAssignment=true;assert.equal((await verifyPortableLawWorksheet(reseal(x),native,g)).ok,false);
 assert.equal((await verifyPortableLawWorksheet(worksheet,{...native,status:'HOLD'},g)).ok,false);
 assert.equal((await createPortableLawWorksheet(native,g,['missing'],{})).ok,false);
});
test('C28 exact old v1 worksheet portability is explicitly legacy without decision checksum',async()=>{
 const {worksheet}=await createPortableLawWorksheet(native,g,ids,authoredChoices());
 for(const payload of [worksheet.owners[0],{schema:'cii14-source-law-decision-worksheets/v1',owners:worksheet.owners,workingAssignment:false}]){
  const r=await verifyPortableLawWorksheet(payload,native,g);assert.ok(r.ok,r.reason);assert.equal(r.integrity,'LEGACY_NO_DECISION_CHECKSUM');assert.equal(r.workingAssignment,false);
  const changed=structuredClone(payload);(changed.owners?.[0]??changed).rows[0].original.line++;assert.equal((await verifyPortableLawWorksheet(changed,native,g)).ok,false);
 }
});
test('C28 general: explicit empty portable scope source-bound and re-export deterministic; no guessed choices',async()=>{
 const {worksheet}=await createPortableLawWorksheet(native,g,[],{}),r=await verifyPortableLawWorksheet(worksheet,native,g);
 assert.ok(r.ok,r.reason);assert.deepEqual(r.ownerIds,[]);assert.deepEqual(r.choices,{});assert.equal(r.recorded,0);assert.equal(r.workingAssignment,false);
 assert.deepEqual((await createPortableLawWorksheet(native,g,r.ownerIds,r.choices)).worksheet,worksheet);
 assert.equal((await verifyPortableLawWorksheet({schema:'cii14-source-law-decision-worksheets/v1',owners:[],workingAssignment:false},native,g)).ok,false);
});
