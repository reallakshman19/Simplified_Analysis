import {graph as base} from './cii14-compound-vector-control.mjs';
import {toUxmlXml} from '../../../src/core/pcd/pcdApi.js';
const line=xs=>'  '+xs.map(x=>String(x).padStart(13,' ')).join('');
export function graph(){
 const g=base(),c=g.components.find(r=>r.id==='SUP'),s=g.supports[0];
 c.rawAttributes['CII-NODE']=30;s.restraint.ciiRestraintCode=14;s.restraint.additionalRestraints[0].ciiRestraintCode=8;s.restraint.additionalRestraints[1].ciiRestraintCode=9;
 g.diagnostics.push({severity:'warning',code:'CII_UXML_RESTRAINT_TYPE_NOT_MAPPED',message:'Synthetic omitted raw type',slot:{node:40,type:36,stiffness:100,gap:12,friction:500,cnode:0,cosines:[1,0,0],el:3}});
 g.diagnostics.push({severity:'warning',code:'CII_UXML_RESTRAINT_CNODE',message:'Synthetic connected anchor',slot:{node:10,type:1,stiffness:1751270000000,gap:0,friction:0,cnode:60,cosines:[0,0,0],el:1}});
 g.diagnostics.push({severity:'warning',code:'CII_HANGER_NOT_SUPPORTED',message:'Synthetic one omitted hanger'});
 g.diagnostics.push({severity:'warning',code:'CII_UXML_DISPLAY_RESIDUAL',message:'Synthetic competing source delta',element:3,affectedNodes:[30,40],sourceDeltaMm:[100,0,0],displayDeltaMm:[99.8,0,.499],gapMm:.537});
 return g;
}
export function nativeText(){
 const slot=(a,b)=>[line(a),line(b),'           0 ','           0 '];
 return ['#$ VERSION',line([5,14,10]),'#$ CONTROL',line([4,0,1,0,0,0]),line([0,0,0,1,0,0]),line([0,0,0,0,0,0]),line([0]),'#$ ELEMENTS','#$ RESTRANT',
 ...slot([30,14,1751270000000,0,.3,0],[0,1,0]),...slot([30,8,1751270000000,0,0,0],[1,0,0]),...slot([30,9,1751270000000,1,0,0],[1,0,0]),...slot([40,36,100,12,500,0],[1,0,0]),...slot([10,1,1751270000000,0,0,60],[0,0,0]),...slot([0,0,0,0,0,0],[0,0,0]),
 '#$ UNITS',line([25.4,4.44822,.453592,0,0,0]),line([0,0,0,0,0,0]),line([0,0,0,0,0,0]),line([0,0,0,0]),'SI (mm)','ON','mm.','N.'].join('\r\n')+'\r\n';
}
export async function envelope(model=toUxmlXml(graph()),original=nativeText()){
 const enc=new TextEncoder(),bytes=enc.encode(original),data=Buffer.from(bytes).toString('base64'),digest=Buffer.from(await crypto.subtle.digest('SHA-256',enc.encode(model+'\0'+data))).toString('base64');
 return model.replace('  <Sources>\n','  <Sources>\n    <Item data="{&quot;kind&quot;:&quot;cii14-source-v1&quot;,&quot;payload&quot;:&quot;'+digest+'.'+data+'&quot;}"/>\n');
}
