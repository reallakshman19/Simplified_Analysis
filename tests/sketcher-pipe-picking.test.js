import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {refreshInstanceIndex, indexedPipeInstanceRaycast} from '../src/sketcher/viewport/instancePicking.js';

test('pipe picking closes a geometric seam without expanding the rendered footprint', () => {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,8), new THREE.MeshBasicMaterial(), 2);
  mesh.position.set(-5000,0,0);
  mesh.updateMatrixWorld(true);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(1,0,0));
  for (let i=0;i<2;i++) mesh.setMatrixAt(i, new THREE.Matrix4().compose(
    new THREE.Vector3(2500+i*5000,0,0), q, new THREE.Vector3(40,5000,40),
  ));
  mesh.computeBoundingSphere();
  refreshInstanceIndex(mesh, [], true);
  const pick = (x, y, far=Infinity) => {
    const hits=[];
    const ray = new THREE.Raycaster(new THREE.Vector3(x,y,10000), new THREE.Vector3(0,0,-1), 0, far);
    indexedPipeInstanceRaycast.call(mesh,ray,hits);
    return hits;
  };
  for (const x of [-4000,-2520,-2506,-2501,-2500,-2499,2500]) {
    const hits = pick(x,0);
    assert.equal(hits.length,1);
    assert.equal(hits[0].instanceId,x<0?0:1);
    assert.ok(hits[0].point.distanceTo(new THREE.Vector3(x,0,40))<1e-6);
  }
  assert.equal(pick(-2520,41).length,0);
  assert.equal(pick(-5001,0).length,0);
  assert.equal(pick(-2520,0,9959).length,0);

  mesh.setMatrixAt(0,new THREE.Matrix4().makeScale(0,0,0));
  refreshInstanceIndex(mesh,[0],false);
  assert.equal(pick(-2520,0).length,0);
});
