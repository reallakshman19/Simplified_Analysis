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
    for(const hit of hits){hit.object=this;hit.instanceId=slot;intersections.push(hit);}
    hits.length=0;
  }
}
