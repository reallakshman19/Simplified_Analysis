import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {fromUxmlXml} from '../src/core/pcd/pcdApi.js';
import {reviewedNativeSupport} from '../src/3d-analysis/run/ptsNativeReviewedSupports.js';
const g=fromUxmlXml(fs.readFileSync('tests/fixtures/uxml/pts-reviewed-contact-route/source-project.uxml','utf8'));
const anchor=id=>structuredClone(g.anchors.find(a=>a.id===id));
test('retains exact original contact normals, clearances and spring, not working display restraints',()=>{
 const n=anchor('N3'),out=reviewedNativeSupport(n);assert.equal(out.restraint,'FREE');assert.deepEqual(out.contacts,n.meta.contacts);assert.equal(out.contacts.length,3);assert.deepEqual(out.meta.sketcherSupport.restraint,{});
 assert.equal(reviewedNativeSupport(anchor('N2')).meta.springs.z,250);
});
test('refuses unverified friction, finite normal stiffness, conflicting restraint, mismatched clearance, disabled/duplicate face and invalid spring',()=>{
 for(const mutate of [n=>n.meta.contacts[0].frictionCoefficient=.1,n=>n.meta.contacts[0].normalStiffnessNPerMm=1000,n=>n.meta.sketcherSupport.restraint.z=true,n=>n.meta.isoSupport.clearances[0].neg=2,n=>n.meta.contacts[0].enabled=false,n=>n.meta.contacts[1].id=n.meta.contacts[0].id,n=>n.meta.contacts[0].nodeId='N4',n=>n.meta.contacts[0].sign=-1,n=>n.meta.contacts[1].axis='x']){
  const n=anchor('N3');mutate(n);assert.throws(()=>reviewedNativeSupport(n),/Unreviewed/);
 }
 for(const mutate of [n=>n.meta.springs.z=0,n=>n.meta.springs.x=5,n=>n.meta.preloadN=100]){
  const n=anchor('N2');mutate(n);assert.throws(()=>reviewedNativeSupport(n),/Unreviewed/);
 }
});
