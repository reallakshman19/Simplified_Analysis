import {graph} from './cii14-geometry-review-control.mjs';
export function fittingGraph(){
 const g=graph();g.components=g.components.filter(c=>['P1','P2'].includes(c.id));g.anchors=g.anchors.filter(a=>['P1','P2'].includes(a.componentId));g.segments=g.segments.filter(s=>['P1','P2'].includes(s.componentId));g.supports=[];
 const point=(x,y)=>({x,y,z:0});const a=g.anchors.find(a=>a.id==='P1:EP2'),b=g.anchors.find(a=>a.id==='P2:EP1'),c=g.anchors.find(a=>a.id==='P2:EP2');a.point=point(300,0);b.point=a.point;b.meta.ciiStationId=a.meta.ciiStationId;c.point=point(300,300);
 for(const [i,owner] of g.components.entries()){Object.assign(owner.rawAttributes,{'CII-ELEMENT':i+1,'CII-FROM-NODE':i===0?10:20,'CII-TO-NODE':i===0?20:40,'LENGTH':300,MATERIAL:'A106-B'});}
 const id='SyntheticBend',anchorIds=['EP1','CP','EP2'].map(role=>id+':'+role);
 g.components.push({id,type:'ELBOW',normalizedType:'ELBOW',anchorIds,segmentIds:[],bore:100,rawAttributes:{SOURCE:'cii-to-uxml','CII-ELEMENT':1,'CII-FROM-NODE':10,'CII-TO-NODE':20,'CII-ELEMENT-TYPE':'BEND',ANGLE:90,'BEND-RADIUS-MM':100,MATERIAL:'A106-B'},derived:{engineeringGeometry:{odMm:114.3,wallThicknessMm:6.02}}});
 g.anchors.push({id:anchorIds[0],componentId:id,role:'EP1',point:point(200,0)},{id:anchorIds[1],componentId:id,role:'CP',point:point(300,0),meta:{ciiStationId:'20'}},{id:anchorIds[2],componentId:id,role:'EP2',point:point(300,100)});
 return g;
}
