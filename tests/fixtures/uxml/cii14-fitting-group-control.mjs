import {fittingGraph} from './cii14-fitting-review-control.mjs';
import {toUxmlXml} from '../../../src/core/pcd/pcdApi.js';
export function exactTangentFixture(){const g=fittingGraph();g.anchors.find(a=>a.id==='P2:EP2').point={x:300,y:100,z:0};g.components.find(c=>c.id==='P2').rawAttributes.LENGTH=100;return toUxmlXml(g);}
export function farSupportFixture(){
 const g=fittingGraph();g.anchors.find(a=>a.id==='P1:EP1').point={x:200,y:0,z:0};g.components.find(c=>c.id==='P1').rawAttributes.LENGTH=100;
 const id='CornerSupport';g.components.push({id,type:'SUPPORT',anchorIds:[id+':a'],segmentIds:[],rawAttributes:{SOURCE:'cii-to-uxml','SUPPORT-KIND':'REST','CII-NODE':20,NAME:id}});
 g.anchors.push({id:id+':a',componentId:id,role:'SUPPORT_POINT',point:{x:300,y:0,z:0},meta:{ciiStationId:'20'}});
 g.supports.push({id:id+':s',componentId:id,supportAnchorId:id+':a',supportKind:'REST',restraint:{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:0,frictionCoefficient:.3}});
 g.diagnostics.push({severity:'warning',code:'CII_UXML_RESTRAINT_AT_BEND_CORNER',message:'1 restraint(s) sit on the node a bend ends at: 20. Their supports are written at the bend corner.'});
 return toUxmlXml(g);
}
