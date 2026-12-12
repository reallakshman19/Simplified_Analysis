import {finitePoint,odMm,sub,norm} from '../view/vectorMath.js';
import {trimmedEnds} from '../view/elbowGeometry.js';
// Opt-in component-colour/select mode only. Non-eligible components retain individual meshes.
export function batchStraightPipes({segments,nodes,trims,selected,enabled,colorMode,tool,elbowLegs}){
 const rows=[],individual=[],seen=new Set(),counts=new Map();
 for(const s of segments)counts.set(s.id,(counts.get(s.id)??0)+1);
 for(const s of segments){
  const type=String(s.compType??s.type).toUpperCase(),a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos,od=odMm(s);
  const straight=type==='PIPE'||type==='ELBOW'&&elbowLegs?.has(s.id);
  const ends=finitePoint(a)&&finitePoint(b)?trimmedEnds(a,b,trims[s.id]):null;
  if(!enabled||colorMode!=='type'||tool!=='select'||!straight||s.rigid||selected.has(s.id)||counts.get(s.id)!==1||seen.has(s.id)||!(od>0&&Number.isFinite(od))||!ends){individual.push(s);continue;}
  const vector=sub(ends.end,ends.start),length=norm(vector);
  if(!(length>0)){individual.push(s);continue;}
  seen.add(s.id);rows.push({id:s.id,mid:ends.start.map((v,i)=>(v+ends.end[i])/2),axis:vector.map(v=>v/length),length,radius:od/2});
 }
 return {rows,individual};
}
export const instanceId=(rows,index)=>Number.isInteger(index)&&index>=0&&index<rows.length?rows[index].id:null;

// Hover changes update at most the former and new instance; row changes rebuild the index.
export function instanceIndex(rows){return new Map(rows.map((r,i)=>[r.id,i]));}
export function hoverPaintChanges(index,previous,next){if(previous===next)return [];const changes=[];if(index.has(previous))changes.push({index:index.get(previous),highlight:false});if(index.has(next))changes.push({index:index.get(next),highlight:true});return changes;}
// Canvas hit takes precedence; browser tree hover remains available when pointer leaves canvas.
export function effectiveInstanceHover(index, canvasTip, browserHover) {
  if (canvasTip) return canvasTip.kind === 'pipe' && index.has(canvasTip.id) ? canvasTip.id : null;
  return index.has(browserHover) ? browserHover : null;
}
export function colorUpdateRanges(changes) {
  return [...new Set(changes.map(c => c.index).filter(i => Number.isInteger(i) && i >= 0))].sort((a,b)=>a-b).map(i=>({start:i*3,count:3}));
}
// If a mesh is rebuilt before its next draw, a full color upload is still pending.
// A later hover must not restrict that upload to just two indices.
export function hoverUploadRanges(changes,fullPending){return fullPending?[]:colorUpdateRanges(changes);}
export const retainedInstanceHover=(index,id)=>index.has(id)?id:null;
