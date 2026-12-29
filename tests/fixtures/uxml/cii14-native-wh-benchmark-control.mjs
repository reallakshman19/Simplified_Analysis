import {memberNativeText} from './cii14-native-member-control.mjs';
import {graph,envelope} from './cii14-native-evidence-control.mjs';
import {toUxmlXml} from '../../../src/core/pcd/pcdApi.js';
import {syntheticReport} from './cii14-native-auxiliary-control.mjs';
export {syntheticReport};
const line=xs=>'  '+xs.map(x=>String(x).padStart(13,' ')).join('');
export async function weightHangerBenchmarkEnvelope(){
 const rows=memberNativeText().split('\r\n'),ctl=rows.indexOf('#$ CONTROL');
 rows[ctl+1]=line([1,0,1,0,0,0]);rows[ctl+2]=line([0,0,0,1,0,0]);rows[ctl+3]=line([0,0,0,0,0,0]);
 const el=rows.indexOf('#$ ELEMENTS'),rs=rows.indexOf('#$ RESTRANT'),v=Array(48).fill(0);
 v.splice(0,6,30,40,99.8,.499,0,114.3);v[6]=6;v[7]=20;v[27]=203400000;v[28]=.292;v[29]=.0078;v[30]=.00014;v[31]=.000999;
 rows.splice(el+1,rs-el-1,...Array.from({length:8},(_,j)=>line(v.slice(j*6,j*6+6))),...Array.from({length:7},()=>line([0,0,0,0,0,0])));
 const rr=rows.indexOf('#$ RESTRANT'),ds=rows.indexOf('#$ DISPLMNT'),misc=rows.indexOf('#$ MISCEL_1');
 const slot=(a,b)=>[line(a),line(b),'           0 ','           0 '],k=1751270000000;
 rows.splice(rr+1,misc-rr-1,...slot([30,1,k,0,0,0],[0,0,0]),...Array.from({length:5},()=>slot([0,0,0,0,0,0],[0,0,0])).flat());
 const mi=rows.indexOf('#$ MISCEL_1');rows[mi+1]=line([106]);
 const g=graph();g.components=g.components.filter(x=>['P2','SUP'].includes(x.id));g.anchors=g.anchors.filter(x=>['P2','SUP'].includes(x.componentId));g.segments=g.segments.filter(x=>x.componentId==='P2');g.ports=g.ports.filter(x=>['P2','SUP'].includes(x.componentId));
 const p=g.components.find(x=>x.id==='P2');Object.assign(p.rawAttributes,{'CII-ELEMENT':1,'CII-FROM-NODE':30,'CII-TO-NODE':40,'WALL-THICKNESS':6});
 const c=g.components.find(x=>x.id==='SUP');c.rawAttributes['SUPPORT-KIND']='ANCHOR';g.supports[0].supportKind='ANCHOR';g.supports[0].restraint={kind:'ANCHOR',frame:'GLOBAL',unilateral:false,frictionCoefficient:0,ciiRestraintCode:1};
 return envelope(toUxmlXml(g),rows.join('\r\n'));
}
