import {graph as base} from './cii14-geometry-review-control.mjs';
// Invented geometry-only review, no owner records. Long review list and a
// joint between two rigid axes are deliberately retained instead of solving.
export const graph=()=>{
 const g=base(),c=g.components.find(x=>x.id==='P2'),s=g.segments.find(x=>x.id==='P2:SEG'),sup=g.supports[0];
 c.type=c.normalizedType='UNKNOWN';Object.assign(c.rawAttributes,{'CII-ELEMENT-TYPE':'RIGID','CII-RIGID-TYPE':2,'CII-RIGID-WEIGHT-N':0});s.type='RIGID_AXIS';
 const hint=JSON.stringify({clearances:[{role:'rest',axis:'Z',neg:0,pos:'free'}],mappedRest:true});
 g.components.find(x=>x.id==='SUP').rawAttributes['PIPETOOLS-SUPPORT-CLEARANCES']=hint;sup.restraint.gap=null;
 sup.hostCandidates=[{componentId:'R1',segmentId:'R1:SEG',stationMm:.2,distanceMm:0,confidence:'EXPLICIT_ENGINEERING'},{componentId:'P2',segmentId:'P2:SEG',stationMm:0,distanceMm:0,confidence:'TOPOLOGY_INFERRED'}];
 // Separate source records at a common station exercise the review list only.
 // This deliberately does not assert a combined restraint or mechanical validity.
 for(let i=1;i<=10;i++){
   const id='Review'+String(i).padStart(2,'0');
   g.components.push({id,type:'SUPPORT',anchorIds:[id+':a'],segmentIds:[],rawAttributes:{SOURCE:'cii-to-uxml','SUPPORT-KIND':'REST','PIPETOOLS-SUPPORT-CLEARANCES':hint}});
   g.anchors.push({id:id+':a',componentId:id,role:'SUPPORT_POINT',point:{x:0,y:0,z:0},meta:{ciiStationId:'10'}});
   g.supports.push({id:id+':s',componentId:id,supportAnchorId:id+':a',supportKind:'REST',restraint:{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:null,stiffness:null,frictionCoefficient:.3},hostCandidates:[{componentId:'P1',segmentId:'P1:SEG',stationMm:0,distanceMm:0,confidence:'EXPLICIT_ENGINEERING'}]});
 }
 return g;
};
