export const resultTabs=[['movements','Movements'],['supports','Support loads'],['stress','Code stress'],['flanges','Flanges'],['nozzles','Nozzles'],['equipment','Equipment Loads'],['modes','Modes']];
// The source result may carry an original member ID containing arbitrary characters.
// Never guess a destination when two identity families can match the same string.
export function resultIndex(nodes,segments){
 const counts=new Map();for(const s of segments)counts.set(s.id,(counts.get(s.id)??0)+1);
 return {nodes,counts};
}
export function indexedResultTarget(row,tab,index){
 if(!row||tab==='modes')return null;
 const raw=tab==='supports'||tab==='nozzles'?row.nodeId:tab==='flanges'?row.segmentId??row.id:row.id??row.segmentId;
 if(raw==null)return null;
 const id=String(raw),node=Object.hasOwn(index.nodes,id),pipe=index.counts.get(id)===1;
 if(['supports','nozzles','movements'].includes(tab))return node?{kind:'node',id}:null;
 if(tab==='stress'){
  const corner=/^elbow (.+)$/.exec(id)?.[1],elbow=corner&&Object.hasOwn(index.nodes,corner);
  if(elbow&&index.counts.has(id))return null;
  if(elbow)return {kind:'node',id:corner};
 }
 return pipe?{kind:'pipe',id}:null;
}
export function resultTarget(row,tab,nodes,segments){return indexedResultTarget(row,tab,resultIndex(nodes,segments));}
export function navigationFor(row){if(row.kind==='case')return {tab:'supports',caseId:row.id};if(row.kind==='check')return {section:'properties'};if(row.kind!=='result')return {section:'properties'};if(row.id==='flange')return {tab:'flanges'};if(row.id==='nozzle')return {tab:'nozzles'};if(row.id==='modes')return {tab:'modes'};if(row.section==='stress')return {tab:'stress',category:row.id.startsWith('code-')?row.id.slice(5):null};return {tab:'supports'};}
export function matchesTarget(target,state){return target?.kind==='node'?state.selectedNodeId===target.id:target?.kind==='pipe'?state.selectedSegmentIds.has(target.id):false;}
export function diagnosticCounts(findings){return Object.fromEntries(['error','warning','info'].map(k=>[k,findings.filter(f=>f.level===k).length]));}
