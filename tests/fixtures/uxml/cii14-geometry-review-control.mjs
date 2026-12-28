export const graph=()=>{
 const g={schemaVersion:'uxml-topology-v1',profile:'UXML-TOPOLOGY-FULL',header:{purpose:'geometry-review-only',analysisRelease:'BLOCKED',axes:{version:'uxml-axes/1',stored:{id:'PSI116_XYZ_MM',up:'+Z',unit:'mm'},source:{format:'CII 14',up:'+Y',map:'X,-Z,Y'}}},units:{coordinates:'MM',length:'MM',bore:'MM',weight:'KG'},adapter:{name:'cii-to-uxml',version:'1',schema:'piping-adapter/v1'},components:[],anchors:[],ports:[],segments:[],supports:[],sources:[],mappings:[],pipelines:[],topologyHints:[],rayEvidence:[],lossContract:[],diagnostics:[{severity:'warning',code:'SYNTHETIC_SOURCE_HOLD',message:'Synthetic original source review'}]};
 const add=(id,type,axis,stations,points)=>{
  const anchorIds=['EP1','EP2'].map(q=>id+':'+q),rawAttributes={SOURCE:'cii-to-uxml','OUTSIDE-DIAMETER':114.3,'WALL-THICKNESS':6.02,LENGTH:Math.abs(points[1]-points[0]),...(axis==='RIGID_AXIS'?{'CII-ELEMENT-TYPE':'RIGID','CII-RIGID-TYPE':2,'CII-RIGID-WEIGHT-N':0}: {})};
  g.components.push({id,type,normalizedType:type,anchorIds,segmentIds:[id+':SEG'],bore:100,rawAttributes});
  anchorIds.forEach((aid,i)=>g.anchors.push({id:aid,componentId:id,role:i?'EP2':'EP1',point:{x:points[i],y:0,z:0},meta:{ciiStationId:stations[i]}}));
  g.segments.push({id:id+':SEG',componentId:id,type:axis,startAnchorId:anchorIds[0],endAnchorId:anchorIds[1],bore:100});
 };
 // Short source span replaces neither physical body nor another coincident
 // station. Remote repeats stay separate, same station bucket kept together.
 add('P1','PIPE','PIPE_AXIS',['10','20'],[0,100]);
 add('R1','UNKNOWN','RIGID_AXIS',['20','30'],[100,100.2]);
 add('P2','PIPE','PIPE_AXIS',['30','40'],[100.2,200]);
 add('Independent','PIPE','PIPE_AXIS',['50','60'],[100.2,300]);
 const sid='SUP';g.components.push({id:sid,type:'SUPPORT',anchorIds:[sid+':a'],segmentIds:[],rawAttributes:{SOURCE:'cii-to-uxml','SUPPORT-KIND':'REST'}});
 g.anchors.push({id:sid+':a',componentId:sid,role:'SUPPORT_POINT',point:{x:100.2,y:0,z:0},meta:{ciiStationId:'30'}});
 g.supports.push({id:sid+':s',componentId:sid,supportAnchorId:sid+':a',supportKind:'REST',restraint:{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:2,stiffness:null,frictionCoefficient:.3}});
 return g;
};
