import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {appendHistory} from '../commands/historyRetention.js';
const finite=Number.isFinite,refuse=reason=>({ok:false,reason}),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
// Only the reported single constant-effort format is recognised. No variable
// spring selection or interpretation of blank manufacturer's values.
export function parseConstantEffortReport(text){
 if(typeof text!=='string'||text.length>100000)return refuse('Paste a bounded CAESAR hanger design report.');
 const version=text.match(/CAESAR II\s+Ver\.\s*([0-9.]+)[^\n]*\(Build\s+([0-9]+)\)/i),job=text.match(/^\s*Job Name:\s*([^\r\n]+)$/mi),analysis=text.match(/Analysis Performed with CAESAR II Ver\.\s*([^\r\n]+)/i);
 if(!version||!job||!text.includes('HANGER REPORT (TABLE DATA FROM DESIGN RUNS)')||!text.includes('(mm.)')||!text.includes('( N.)')||!text.includes('(N./cm. )'))return refuse('Exact supported N/mm-location and N-load hanger report header required.');
 const pattern=/^\s*(\d+)\s+(\d+)\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s+\*+\s*CONSTANT EFFORT SUPPORT\s*\*+\s*$/gm;
 const rows=[...text.matchAll(pattern)];
 if(rows.length!==1||!text.includes('CONSTANT EFFORT SPRING SELECTED'))return refuse('Exactly one explicitly selected constant-effort row is required.');
 const [,node,num,travel,hot]=rows[0],r={station:Number(node),quantity:Number(num),verticalMovementMm:Number(travel),hotLoadN:Number(hot)};
 if(!Number.isInteger(r.station)||r.station<=0||r.quantity!==1||!finite(r.verticalMovementMm)||!finite(r.hotLoadN)||r.hotLoadN<=0)return refuse('Require one positive constant-effort load and finite reported motion.');
 return {ok:true,jobName:job[1].trim(),reportVersion:version[1],reportBuild:version[2],analysisVersion:analysis?.[1].trim()??null,...r};
}
export async function previewCii14HangerDesign(s,text,ownerConfirmed){
 if(s.interactionMode!=='edit'||!ownerConfirmed)return refuse('Edit mode and explicit confirmation that the report belongs to this model are required.');
 const p=parseConstantEffortReport(text);if(!p.ok)return p;
 const src=s.sourceModel;if(!src?.cii14GeometryReview||!src.rawText)return refuse('Original CII14 envelope is required.');
 const native=await verifyCii14NativeReview(src.rawText);
 if(native.status!=='VERIFIED_ORIGINAL_BYTES')return refuse('Original CII integrity could not be verified.');
 const h=native.misc.hangers?.filter(x=>x.node===p.station)??[];
 if(h.length!==1||h[0].cnode!==0||h[0].designStatus!=='DESIGN_REQUIRED_NOT_PREDEFINED')return refuse('Exactly one original unselected ground hanger at the reported station is required.');
 const records=Object.values(s.nodes).filter(n=>String(n.meta?.sourceNodeId)===String(p.station));
 const ids=Object.entries(s.nodes).filter(([,n])=>String(n.meta?.sourceNodeId)===String(p.station)).map(([id])=>id);
 if(records.length!==1||ids.length!==1)return refuse('The original hanger station has no unique live location.');
 const original=prepareSourceImport('uxml',src.rawText,{verticalAxis:src.appliedOrientation?.projectUpAxis??src.sourceFrame?.verticalAxis??'Z',orientation:src.appliedOrientation??null});
 const id=ids[0];if(!same(original.nodes[id]?.pos,s.nodes[id]?.pos))return refuse('Working source hanger station moved or differs from original.');
 const names=new Set(src.records.map(r=>r.raw?.rawAttributes?.['PIPELINE-REFERENCE']).filter(Boolean));
 if(names.size&&!names.has(p.jobName))return refuse('Report job does not match any retained source pipeline reference.');
 const up=src.appliedOrientation?.projectUpAxis??src.sourceFrame?.verticalAxis;if(!['Y','Z'].includes(up))return refuse('Project vertical direction not verified.');
 if((src.cii14GeometryReview.hangerDesignReviews??[]).some(r=>r.station===p.station))return refuse('This hanger already has a reviewed design result; undo before replacing.');
 const receipt={schema:'cii14-owner-hanger-design/v1',station:p.station,nodeId:id,sourceSha256:native.sourceSha256,reportSha256:await sha(text),reportText:text,jobName:p.jobName,reportVersion:p.reportVersion,reportBuild:p.reportBuild,analysisVersion:p.analysisVersion,verticalMovementMm:p.verticalMovementMm,hotLoadN:p.hotLoadN,quantity:p.quantity,kind:'CONSTANT_EFFORT',upAxis:up,
  proposedHForceN:up==='Y'?[0,p.hotLoadN,0]:[0,0,p.hotLoadN],proposedSpringRateNPerMm:0,sourceHangerLine:h[0].line,authority:'OWNER_CONFIRMED_REPORT_REVIEW_ONLY',analysisRelease:'BLOCKED'};
 return {ok:true,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch,receipt};
}
export function commitCii14HangerDesign(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit')return null;
 const src=s.sourceModel,r=p.receipt;
 if(!r||r.authority!=='OWNER_CONFIRMED_REPORT_REVIEW_ONLY'||(src.cii14GeometryReview.hangerDesignReviews??[]).some(x=>x.station===r.station))return null;
 return {sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,hangerDesignReviews:[...(src.cii14GeometryReview.hangerDesignReviews??[]),r]}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
