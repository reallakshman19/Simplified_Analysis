import {nativeAuxText} from './cii14-native-auxiliary-control.mjs';
import {envelope} from './cii14-native-evidence-control.mjs';
const line=xs=>'  '+xs.map(x=>String(x).padStart(13,' ')).join('');
export function memberNativeText({bar=false}={}){
 const rows=nativeAuxText().split('\r\n'),e=rows.indexOf('#$ ELEMENTS');
 const data=[[10,20,100,0,0],[20,30,.2,0,0],[30,40,99.8,.499,0],[50,60,100,0,0]];
 const blocks=data.flatMap((x,i)=>{
  const v=Array(48).fill(0);v.splice(0,5,...x);
  v[5]=114.3;v[6]=6;v[7]=20;v[8]=1;v[9]=350;v[10]=200;v[18]=bar?2:200;v[19]=bar?10:1000;
  v[27]=i===1?0:bar?203400:203400000;v[28]=.292;v[29]=i===1?0:i===2?1e-16:.0078;v[30]=.00014;v[31]=.000999;v[35]=bar?5:500;v[36]=i===1?0:bar?190000:190000000;
  return [...Array.from({length:8},(_,j)=>line(v.slice(6*j,6*j+6))),line([0,0,0,0,0]),'           0 ','           0 ',line([0,0]),line([0,0,0,0,0,0]),line([0,0,0,i===0?1:0,0,0]),line([0,0,0])];
 });
 rows.splice(e+1,0,...blocks);
 const u=rows.indexOf('#$ UNITS');
 rows[u+2]=line([.555556,-17.7778,bar?.0689476:6.89476,bar?.00689476:6.89476,.02768,.02768]);rows[u+3]=line([.02768,1.75127,.112985,1.75127,1,6.89476]);
 if(bar){rows[u+15]='bars';rows[u+16]='MPa';}
 return rows.join('\r\n');
}
export const memberEnvelope=async options=>envelope(undefined,memberNativeText(options));
