const xyz = node => [node.x,node.y,node.z];

function axisAlong(delta) {
  const magnitudes = delta.map(Math.abs);
  const largest = Math.max(...magnitudes);
  if (!Number.isFinite(largest) || largest < 1e-6) return null;
  const index = magnitudes.indexOf(largest);
  return (delta[index]<0?'-':'+')+'XYZ'[index];
}

function outwardAxis(seg,start,end,fromStart) {
  if (!start || !end) return null;
  const from=fromStart?start:end, other=fromStart?end:start;
  const arc=seg.meta?.arc;
  if (arc?.centerMm && arc.normal && arc.sweepRad) {
    const [nx,ny,nz]=arc.normal, [x,y,z]=xyz(from).map((value,i)=>value-arc.centerMm[i]);
    const tangent=[ny*z-nz*y,nz*x-nx*z,nx*y-ny*x];
    const sign=Math.sign(arc.sweepRad)*(fromStart?-1:1);
    const axis=axisAlong(tangent.map(value=>value*sign));
    if (axis) return axis;
  }
  const opposite=xyz(other);
  return axisAlong(xyz(from).map((value,i)=>value-opposite[i]));
}

// Derive the direction from the current sketch so imports and Undo/Redo need no extra state.
export function automaticIsoRouteAxis(doc,originId) {
  const nodes=new Map(doc.nodes.map(node=>[node.id,node]));
  let lastAxis;
  for (let index=doc.segments.length-1;index>=0;index--) {
    const seg=doc.segments[index], start=nodes.get(seg.startNodeId), end=nodes.get(seg.endNodeId);
    if (seg.startNodeId===originId || seg.endNodeId===originId) {
      const axis=outwardAxis(seg,start,end,seg.startNodeId===originId);
      if (axis) return axis;
    }
    lastAxis ??= outwardAxis(seg,start,end,false);
  }
  return lastAxis ?? '+X';
}
