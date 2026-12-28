import {graph as base,envelope,nativeText} from './cii14-native-evidence-control.mjs';
import {toUxmlXml} from '../../../src/core/pcd/pcdApi.js';
const line=xs=>'  '+xs.map(x=>String(x).padStart(13,' ')).join('');
export function topologyGraph(){
 const g=base();g.anchors.find(x=>x.id==='Independent:EP2').point.x=0;
 for(const [i,id] of ['P1','R1','P2','Independent'].entries())g.components.find(x=>x.id===id).rawAttributes['CII-ELEMENT']=i+1;
 const a={...g.anchors.find(x=>x.id==='P2:EP2'),id:'Loop:EP1',componentId:'Loop',role:'EP1'},b={...g.anchors.find(x=>x.id==='P1:EP1'),id:'Loop:EP2',componentId:'Loop',role:'EP2'};
 g.anchors.push(a,b);g.components.push({id:'Loop',type:'PIPE',normalizedType:'PIPE',anchorIds:[a.id,b.id],segmentIds:['Loop:SEG'],bore:100,rawAttributes:{SOURCE:'cii-to-uxml','CII-ELEMENT':5,'OUTSIDE-DIAMETER':114.3,'WALL-THICKNESS':6.02,LENGTH:200}});g.segments.push({id:'Loop:SEG',componentId:'Loop',type:'PIPE_AXIS',startAnchorId:a.id,endAnchorId:b.id,bore:100});return g;
}
export function topologyNativeText(){
 const rows=nativeText().split('\r\n'),ctl=rows.indexOf('#$ CONTROL');rows[ctl+1]=line([5,0,1,0,0,0]);
 const e=rows.indexOf('#$ ELEMENTS');const data=[[10,20,100,0,0,114.3],[20,30,.2,0,0,114.3],[30,40,99.8,.499,0,114.3],[50,60,-100.2,0,0,114.3],[40,10,-199,-.499,0,114.3]];
 rows.splice(e+1,0,...data.flatMap(x=>[line(x),...Array.from({length:14},()=>line([0,0,0,0,0,0]))]));
 rows.splice(rows.length-1,0,'#$ COORDS',line([1]),line([10,0,0,0]));
 return rows.join('\r\n');
}
export const topologyEnvelope=async()=>envelope(toUxmlXml(topologyGraph()),topologyNativeText());
