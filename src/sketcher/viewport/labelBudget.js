// Bound display-only sprite work without changing selection or engineering graph.
// Active individual selections take priority over group labels.
export function limitViewportLabels(nodes,segments,selectedNodeId,selectedSegmentId,limit){
  if(!Number.isSafeInteger(limit)||limit<=0||nodes.length+segments.length<=limit)return {nodes,segments};
  const n=nodes.find(([id])=>id===selectedNodeId),s=segments.find(x=>x.id===selectedSegmentId);
  const outN=n?[n]:[],outS=s&&outN.length<limit?[s]:[];
  let ni=0,si=0;
  while(outN.length+outS.length<limit&&(ni<nodes.length||si<segments.length)){
    if(ni<nodes.length){const x=nodes[ni++];if(x!==n)outN.push(x);}
    if(outN.length+outS.length<limit&&si<segments.length){const x=segments[si++];if(x!==s)outS.push(x);}
  }
  return {nodes:outN,segments:outS};
}
