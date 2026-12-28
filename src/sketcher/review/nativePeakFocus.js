// Exact read-only solved peak marker, never a native input or stress claim.
import {reviewElbowPeaks} from './sketchReview.js';
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function snapshot(s,c,up){return {up,nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,modelRevision:s.modelRevision,analysisRevision:c.analysisRevision,inputReceipt:c.inputReceipt,sketcherInput:c.sketcherInput,archive:c.archivedSourceSketch,sketcherOutOfDate:c.sketcherOutOfDate,witness:c.sketcherResultWitness,loads:c.supportLoads,code:c.codeStress,calcNodes:c.nodes,calcSegments:c.segments};}
export function createNativePeakFocus(s,c,{caseId,plane,rowId,which,up}){
 if(!['planar','normal'].includes(which))return null;
 const r=reviewElbowPeaks(s,c,caseId,plane);
 if(r.status!=='REVIEW_DIAGNOSTIC'||!r.fingerprint)return null;
 const rows=r.rows.filter(x=>x.id===rowId),row=rows[0],m=row?.nativePeakMarkers?.[which];
 if(rows.length!==1||!m||!vec(m.point)||!vec(m.displacement)||typeof m.solverNodeId!=='string'||!Number.isFinite(m.stationMm)||!Number.isFinite(m.t))return null;
 // Draw both signed displacement endpoint and physical base when comparing
 // true-scale. Marker itself identifies the achieved physical mesh station.
 const moved=m.point.map((v,i)=>v+m.displacement[i]);
 return {kind:'NATIVE_ELBOW_PEAK_REVIEW',which,caseId,plane,rowId,up,fingerprint:r.fingerprint,solverOwner:m.solverOwner,solverNodeId:m.solverNodeId,stationMm:m.stationMm,t:m.t,point:m.point,movedPoint:moved,displacement:m.displacement,valueMm:which==='planar'?row.planarMm:row.normalPeak.normalMm,binding:snapshot(s,c,up)};
}
export function currentNativePeakFocus(s,c,focus,up){
 if(focus?.kind!=='NATIVE_ELBOW_PEAK_REVIEW'||!focus.binding||focus.fingerprint!==c.inputReceipt?.fingerprint)return null;
 const now=snapshot(s,c,up);if(!Object.keys(now).every(k=>now[k]===focus.binding[k]))return null;
 const q=createNativePeakFocus(s,c,{caseId:focus.caseId,plane:focus.plane,rowId:focus.rowId,which:focus.which,up});
 if(!q)return null;
 const {binding:_,...a}=q,{binding:__,...b}=focus;
 return same(a,b)?q:null;
}
