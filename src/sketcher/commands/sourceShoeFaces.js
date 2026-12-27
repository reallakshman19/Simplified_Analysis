// ISO05E2: review imported hardware at its exact, original straight pipe station.
// Signed input definitions only. Never turn a clearanced guide into a hard hold.
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {buildSupportReview} from './supportMapper.js';
import {appendHistory} from './historyRetention.js';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b), axes=['X','Y','Z'];
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function previewSourceShoeFaces(s,id,upAxis,negativeGap,positiveGap,mu){
 const source=s.sourceModel;
 if(s.interactionMode!=='edit'||source?.format!=='uxml'||!axes.includes(upAxis)||typeof source.rawText!=='string'||source.rawText.length>2e6||!finite(negativeGap)||!finite(positiveGap)||!finite(mu)||mu>1||negativeGap===0&&positiveGap===0&&mu===0)return null;
 const current=buildSupportReview(s,upAxis).find(r=>r.recordId===id);
 if(!current||!current.live||current.manual||current.decision||current.shoe?.kind!=='GUIDE'||current.shoe.error||current.hosts.length!==2)return null;
 let raw;try{raw=prepareSourceImport('uxml',source.rawText,{verticalAxis:source.appliedOrientation?.projectUpAxis??upAxis,orientation:source.appliedOrientation??null});}catch{return null;}
 const original=buildSupportReview(raw,upAxis).find(r=>r.recordId===id);
 const rawRecord=raw.sourceModel.records.find(r=>r.id===id),record=source.records.find(r=>r.id===id);
 if(!original||!same(original.shoe,current.shoe)||!same(original.hosts,current.hosts)||!same(rawRecord,record)||!same(raw.sourceModel.sourceSupports.filter(x=>x.componentId===id),source.sourceSupports.filter(x=>x.componentId===id))||Object.values(s.nodes).filter(n=>n.meta?.uxmlSupportRecords?.some(r=>r.componentId===id)).length!==1)return null;
 const tangent=current.hosts[0].axis,vertical=axes.map(a=>+(a===upAxis));
 const n=[vertical[1]*tangent[2]-vertical[2]*tangent[1],vertical[2]*tangent[0]-vertical[0]*tangent[2],vertical[0]*tangent[1]-vertical[1]*tangent[0]],length=Math.hypot(...n),i=n.findIndex(v=>Math.abs(v/length)>1-1e-8);
 if(i<0||!Number.isFinite(length)||length<1e-8)return null;
 const pos=s.nodes[current.nodeId].pos,d=current.hosts.map(h=>h.point.map((v,j)=>v-pos[j]));
 if(d[0].reduce((sum,v,j)=>sum+v*d[1][j],0)>=0)return null;
 const receipt={basis:'SOURCE_SHOE_SIGNED_INPUT_ONLY',recordId:id,nodeId:current.nodeId,position:pos,upAxis,hostIds:current.hosts.map(h=>h.id),axis:axes[i],faces:[{side:'NEG',sign:1,gapMm:negativeGap,frictionCoefficient:mu},{side:'POS',sign:-1,gapMm:positiveGap,frictionCoefficient:mu}]};
 return {receipt,baseNodes:s.nodes,baseSegments:s.segments,baseSource:source,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitSourceShoeFaces(s,p){
 if(!p||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.baseSource!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const r=p.receipt,now=previewSourceShoeFaces(s,r.recordId,r.upAxis,r.faces[0].gapMm,r.faces[1].gapMm,r.faces[0].frictionCoefficient);
 if(!now||!same(r,now.receipt))return null;
 const n=s.nodes[r.nodeId];
 return {nodes:{...s.nodes,[r.nodeId]:{...n,meta:{...n.meta,reviewedShoeFaces:r}}},sourceModel:{...s.sourceModel,shoeFaceReviews:{...s.sourceModel.shoeFaceReviews,[r.recordId]:r}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]}};
}
