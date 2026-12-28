import {envelope,nativeText} from './cii14-native-evidence-control.mjs';
const line=xs=>'  '+xs.map(x=>String(x).padStart(13,' ')).join('');
const zero=()=>Array(6).fill(0);
const free=()=>Array(6).fill(9999.99);
export function nativeAuxText(){
 const rows=nativeText().split('\r\n');
 const ctl=rows.indexOf('#$ CONTROL');
 rows[ctl+2]=line([0,0,0,1,1,1]); rows[ctl+3]=line([0,0,0,1,0,0]);
 const u=rows.indexOf('#$ UNITS');
 const displacement=[line([40]),line([35,9999.99,0,9999.99,9999.99,9999.99]),...Array.from({length:8},()=>line(free())),line([0]),...Array.from({length:9},()=>line(free()))];
 const force=[line([30]),line([1,-2,3,4,-5,6]),...Array.from({length:8},()=>line(zero())),line([0]),...Array.from({length:9},()=>line(zero()))];
 const allow=[line([100,90,80,70,1,1]),line([1,0,250,0,0,53]),...Array.from({length:26},()=>line(zero()))];
 const misc=[line([106,106,177,106]),line([1,25,0,9999.99,1,1]),line([1,0,1,1,1]),line([40]),line([0,25,0,0,0,0]),line([0,9999.99,1,0,0]),'           0 ','           0 ',line([0,0,0,0]),line([0]),line([0]),line([1]),line([0]),...Array.from({length:4},()=>line([0]))];
 rows.splice(u,0,'#$ DISPLMNT',...displacement,'#$ FORCMNT',...force,'#$ ALLOWBLS',...allow,'#$ MISCEL_1',...misc);
 const ui=rows.indexOf('#$ UNITS');
 rows[ui+1]=line([25.4,4.44822,.453592,.112985,.112985,6.89476]);rows[ui+3]=line([.02768,1.75127,.112985,1.75127,1,6.89476]);
 rows.splice(ui+9,0,'kg.','N.m.','N.m.','KPa','C','C','KPa','KPa','kg/cu.cm','kg/cu.cm','kg/cu.cm','N./cm.','N.m./deg');
 return rows.join('\r\n');
}
export const auxiliaryEnvelope=async()=>envelope(undefined,nativeAuxText());

export const syntheticReport=`CAESAR II Ver.14.00.00.0000, (Build 123456)
Job Name: SYNTHETIC
NOTE: Analysis Performed with CAESAR II Ver.11.00. 0.0000
CAESAR II HANGER REPORT (TABLE DATA FROM DESIGN RUNS)
(mm.) ( N.) (N./cm. )
40 1 0.125 87.5 ****** CONSTANT EFFORT SUPPORT *****
** CONSTANT EFFORT SPRING SELECTED
`;
