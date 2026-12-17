import * as THREE from 'three';
import {createInstanceAabbIndex} from './instanceAabbIndex.js';
const indexes=new WeakMap();
function boundsFor(mesh,slot){
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  const matrix=new THREE.Matrix4();mesh.getMatrixAt(slot,matrix);
  if(matrix.determinant()===0)return null;
  const b=mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
  return [...b.min.toArray(),...b.max.toArray()];
}
export function refreshInstanceIndex(mesh,slots,full){
  let index=indexes.get(mesh);
  if(full||!index){index=createInstanceAabbIndex(Array.from({length:mesh.count},(_,i)=>boundsFor(mesh,i)));indexes.set(mesh,index);}
  else index.refitMany(slots.map(i=>[i,boundsFor(mesh,i)]));
}
// Preserve Three's exact triangle intersection, distance and original instanceId.
export function indexedInstanceRaycast(raycaster,intersections){
  return raycastInstances.call(this, raycaster, intersections);
}
function raycastInstances(raycaster, intersections, recoverSeam) {
  const index=indexes.get(this);
  if(!index)return THREE.InstancedMesh.prototype.raycast.call(this,raycaster,intersections);
  // The conservative batch sphere rejects nonintersecting rays before narrow phase.
  if(this.boundingSphere&&!raycaster.ray.intersectsSphere(this.boundingSphere.clone().applyMatrix4(this.matrixWorld)))return;
  const inverse=new THREE.Matrix4().copy(this.matrixWorld).invert();
  const ray=raycaster.ray.clone().applyMatrix4(inverse);
  const proxy=new THREE.Mesh(this.geometry,this.material),matrix=new THREE.Matrix4(),hits=[];
  proxy.matrixAutoUpdate=false;
  for(const slot of index.query(ray.origin.toArray(),ray.direction.toArray())){
    this.getMatrixAt(slot,matrix);
    if(matrix.determinant()===0)continue;
    proxy.matrixWorld.multiplyMatrices(this.matrixWorld,matrix);
    proxy.raycast(raycaster,hits);
    if (!hits.length && recoverSeam) {
      const hit = recoverSeam(raycaster, this, proxy);
      if (hit) hits.push(hit);
    }
    for(const hit of hits){hit.object=this;hit.instanceId=slot;intersections.push(hit);}
    hits.length=0;
  }
}

// Match the closed octagonal prism used by the pipe renderer. The standard
// triangle raycast can reject both adjoining faces on a shared edge after a
// long, rotated instance transform. Clip the ray to the same solid only on a
// triangle miss; there is no wider pick tolerance and no change to other meshes.
export const PIPE_SIDE_COUNT = 8;
const PIPE_PLANES = [
  [0, 1, 0, .5], [0, -1, 0, .5],
  ...Array.from({length: PIPE_SIDE_COUNT}, (_, i) => {
    const a = (i + .5) * 2 * Math.PI / PIPE_SIDE_COUNT;
    return [Math.sin(a), 0, Math.cos(a), Math.cos(Math.PI / PIPE_SIDE_COUNT)];
  }),
];
function pipeSeamHit(raycaster, mesh, proxy) {
  const inverse = new THREE.Matrix4().copy(proxy.matrixWorld).invert();
  const ray = raycaster.ray.clone().applyMatrix4(inverse);
  let entry = -Infinity, exit = Infinity;
  for (const [x, y, z, h] of PIPE_PLANES) {
    const origin = ray.origin.x*x + ray.origin.y*y + ray.origin.z*z;
    const direction = ray.direction.x*x + ray.direction.y*y + ray.direction.z*z;
    if (Math.abs(direction) < Number.EPSILON) {
      if (origin > h) return null;
    } else if (direction < 0) {
      entry = Math.max(entry, (h-origin)/direction);
    } else {
      exit = Math.min(exit, (h-origin)/direction);
    }
    if (entry > exit) return null;
  }
  if (!Number.isFinite(entry) || entry < 0) return null;
  const point = ray.at(entry, new THREE.Vector3()).applyMatrix4(proxy.matrixWorld);
  const distance = raycaster.ray.origin.distanceTo(point);
  return distance >= raycaster.near && distance <= raycaster.far ? {distance, point, object: mesh} : null;
}
export function indexedPipeInstanceRaycast(raycaster, intersections) {
  return raycastInstances.call(this, raycaster, intersections, pipeSeamHit);
}
