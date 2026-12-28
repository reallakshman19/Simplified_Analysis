import {memberNativeText} from './cii14-native-member-control.mjs';
import {graph,envelope} from './cii14-native-evidence-control.mjs';
import {toUxmlXml} from '../../../src/core/pcd/pcdApi.js';
const line=x=>'  '+x.map(v=>String(v).padStart(13,' ')).join('');
export async function rigidEnvelope({weight=12.34567,type=4,converterWeight=12.3457,duplicate=false}={}){
 const rows=memberNativeText({bar:true}).split('\r\n'),ctl=rows.indexOf('#$ CONTROL'),el=rows.indexOf('#$ ELEMENTS');
 const counts=rows[ctl+2].trim().split(/\s+/).map(Number);counts[1]=1;rows[ctl+2]=line(counts);
 rows[el+1+15+12]=line([0,1,0,0,0,0]);if(duplicate)rows[el+1+12]=line([0,1,0,0,0,0]);
 rows.splice(rows.indexOf('#$ RESTRANT'),0,'#$ RIGID',line([weight,type]));
 const g=graph(),r=g.components.find(x=>x.id==='R1');
 Object.assign(r.rawAttributes,{'CII-ELEMENT':2,'CII-FROM-NODE':20,'CII-TO-NODE':30,'CII-RIGID-TYPE':type,'CII-RIGID-WEIGHT-N':converterWeight,'CII-RIGID-TYPE-NAME':'synthetic type label'});
 return envelope(toUxmlXml(g),rows.join('\r\n'));
}
