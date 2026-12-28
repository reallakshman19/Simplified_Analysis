import {memberNativeText} from './cii14-native-member-control.mjs';
import {graph,envelope} from './cii14-native-evidence-control.mjs';
import {toUxmlXml} from '../../../src/core/pcd/pcdApi.js';
import {syntheticReport} from './cii14-native-auxiliary-control.mjs';
export {syntheticReport};
const line=x=>'  '+x.map(v=>String(v).padStart(13,' ')).join('');
export async function weightHangerEnvelope({mu=0}={}){
 const rows=memberNativeText().split('\r\n'),ctl=rows.indexOf('#$ CONTROL');
 rows[ctl+2]=line([0,0,0,1,0,0]);
 const ds=rows.indexOf('#$ DISPLMNT'),allow=rows.indexOf('#$ ALLOWBLS');rows.splice(ds,allow-ds);
 const rs=rows.indexOf('#$ RESTRANT'),end=rows.indexOf('#$ ALLOWBLS');
 const slot=(a,b)=>[line(a),line(b),'           0 ','           0 '],k=1751270000000;
 rows.splice(rs+1,end-rs-1,...slot([30,1,k,0,0,0],[0,0,0]),...slot([40,14,k,0,mu,0],[0,1,0]),...slot([40,2,k,0,0,0],[1,0,0]),...slot([40,2,k,0,0,0],[1,0,0]),...slot([0,0,0,0,0,0],[0,0,0]),...slot([0,0,0,0,0,0],[0,0,0]));
 const g=graph(),orig=g.supports[0],c=g.components.find(x=>x.id==='SUP');
 orig.supportKind='ANCHOR';orig.restraint={kind:'ANCHOR',frame:'GLOBAL',unilateral:false,frictionCoefficient:0,ciiRestraintCode:1};c.rawAttributes['SUPPORT-KIND']='ANCHOR';
 const p=g.anchors.find(x=>x.id==='P2:EP2');g.anchors.push({...p,id:'SUP40:a',componentId:'SUP40',role:'SUPPORT_POINT'});g.components.push({...c,id:'SUP40',anchorIds:['SUP40:a'],rawAttributes:{...c.rawAttributes,'SUPPORT-KIND':'REST','CII-NODE':40}});
 g.supports.push({...orig,id:'SUP40:s',componentId:'SUP40',supportAnchorId:'SUP40:a',supportKind:'REST',restraint:{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,frictionCoefficient:mu,ciiRestraintCode:14,additionalRestraints:[{kind:'RESTRAINT',frame:'GLOBAL',direction:'X',unilateral:false,frictionCoefficient:0,ciiRestraintCode:2}]},hostCandidates:[{componentId:'P2',segmentId:'P2:SEG',stationMm:99.8,distanceMm:0,confidence:'EXPLICIT_ENGINEERING'}]});
 return envelope(toUxmlXml(g),rows.join('\r\n'));
}
