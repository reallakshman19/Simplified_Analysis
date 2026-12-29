import {graph as base} from './cii14-geometry-review-control.mjs';
export function graph(){
 const g=base(),s=g.supports[0],p=g.anchors.find(x=>x.id==='P2:EP2');
 p.point.z=.499; // explicit positive slope, not a cardinal stop
 s.hostCandidates=[{componentId:'P2',segmentId:'P2:SEG',stationMm:0,distanceMm:0,confidence:'EXPLICIT_ENGINEERING'}];
 s.restraint={kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:null,stiffness:null,frictionCoefficient:.3,
 additionalRestraints:[{kind:'GUIDE',frame:'PIPE',direction:'LATERAL',unilateral:false,gap:null,stiffness:null,frictionCoefficient:0},{kind:'LINESTOP',frame:'PIPE',direction:'AXIAL',unilateral:false,gap:1,stiffness:null,frictionCoefficient:0}]};
 return g;
}
