import React,{useMemo} from 'react';
import {Html} from '@react-three/drei';
import {Quaternion,Vector3} from 'three';
import {sourceRestraintGlyphs} from '../core/geometry/adapters/sourceRestraintGlyphs.js';

const colors={REST:'#4ade80',GUIDE:'#67e8f9',LINESTOP:'#f8ce67',LIMITSTOP:'#f8ce67'};
const labels={REST:'Rest',GUIDE:'Guide',LINESTOP:'Line Stop',LIMITSTOP:'Line Stop'};

function Arrow({dir,size,clearance,color}) {
  const q=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),new Vector3(...dir));
  const head=size*.3;
  return <group quaternion={q} position={dir.map(v=>-v*clearance)}>
    <mesh renderOrder={15} position={[0,-(size+head)/2,0]}><cylinderGeometry args={[size*.055,size*.055,size-head,10]}/><meshBasicMaterial color={color} toneMapped={false} depthTest={false} depthWrite={false}/></mesh>
    <mesh renderOrder={15} position={[0,-head/2,0]}><coneGeometry args={[size*.13,head,12]}/><meshBasicMaterial color={color} toneMapped={false} depthTest={false} depthWrite={false}/></mesh>
  </group>;
}

export function SourceRestraintGlyph({id,nodes,segments,verticalAxis}) {
  const {items,diameter}=useMemo(()=>sourceRestraintGlyphs(id,nodes[id],nodes,segments,verticalAxis),[id,nodes,segments,verticalAxis]);
  const node=nodes[id];
  if(!node||!items.length)return null;
  const size=Math.min(320,Math.max(140,diameter*.62));
  const clearance=Math.max(86,diameter*.52);
  const normal=dir=>{const d=new Vector3(...dir);const basis=Math.abs(d.z)<.95?new Vector3(0,0,1):new Vector3(0,1,0);return basis.addScaledVector(d,-basis.dot(d)).normalize().multiplyScalar(clearance+size*.18).toArray();};
  return <group position={node.pos}>
    {items.flatMap((item,i)=>(item.dirs??(item.dir?[item.dir]:[])).map((dir,k)=><group key={item.id+':'+k} position={['LINESTOP','LIMITSTOP'].includes(item.kind)?normal(dir):[0,0,0]}>
      <Arrow dir={dir} size={size+i*30} clearance={clearance+i*22} color={colors[item.kind]??'#c4b5fd'}/>
      {!item.oneWay&&<Arrow dir={dir.map(x=>-x)} size={size+i*30} clearance={clearance+i*22} color={colors[item.kind]??'#c4b5fd'}/>}
    </group>))}
    <Html position={[0,0,clearance+size*.6]} center zIndexRange={[7,1]} style={{pointerEvents:'none'}}>
      <div aria-label="Selected source restraints" className="rounded border border-sky-600 bg-slate-950/95 px-2 py-1 text-xs text-white whitespace-nowrap">
        {items.map(item=><div key={item.id} data-direction-known={Boolean(item.dir||item.dirs)}>{item.tag} · {labels[item.kind]??item.kind} · source{item.problem?' · not understood: '+item.problem:!item.dir&&!item.dirs?' · direction not shown':''}</div>)}
      </div>
    </Html>
  </group>;
}
