// Generated locally from frozen CFDEI TypeScript; do not edit.
                                   
                                                                                                                                                                      
                                                                                                                                                                                                                                   
const sub=(a     ,b     )=>a.map((x,i)=>x-b[i])        , dot=(a     ,b     )=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a     ,b     )     =>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
/** Recreate earlier user-reviewed source CHORD_MESH without overwriting physical source geometry. */
export function buildPriorChordReference(a                   ){
 if(!a.id||!a.startNodeId||!a.endNodeId||a.startNodeId===a.endNodeId||![...a.startM,...a.endM,...a.centerM,...a.normal,a.sweepRad,a.maxAngleDeg].every(Number.isFinite)||Math.abs(a.sweepRad)<1e-8||Math.abs(a.sweepRad)>=2*Math.PI||a.maxAngleDeg<=0||a.maxAngleDeg>45)throw Error("Chord reference HOLD: invalid reviewed arc");
 const radiusVec=sub(a.startM,a.centerM),R=Math.hypot(...radiusVec),nl=Math.hypot(...a.normal),n=a.normal.map(x=>x/nl)        ;
 if(!(R>0&&nl>0)||Math.abs(dot(n,radiusVec))>R*1e-7)throw Error("Chord reference HOLD: invalid reviewed plane");
 const v=cross(n,radiusVec),at=(t       )=>a.centerM.map((x,i)=>x+radiusVec[i]*Math.cos(t*a.sweepRad)+v[i]*Math.sin(t*a.sweepRad))        ;
 if(Math.hypot(...sub(at(1),a.endM))>Math.max(1e-8,R*1e-7))throw Error("Chord reference HOLD: source arc endpoint disagrees");
 const count=Math.max(2,Math.ceil(Math.abs(a.sweepRad)*180/Math.PI/a.maxAngleDeg));if(count>4096)throw Error("Chord reference HOLD: source chord count exceeds bound");
 const physicalLengthM=R*Math.abs(a.sweepRad),nodes=Array.from({length:count+1},(_,i)=>({id:i===0?a.startNodeId:i===count?a.endNodeId:a.id+"::arc-node:"+i,positionM:i===0?a.startM:i===count?a.endM:at(i/count)})),members                       =[];
 for(let i=1;i<=count;i++){const physical=physicalLengthM/count,elastic=Math.hypot(...sub(nodes[i].positionM,nodes[i-1].positionM));if(!(elastic>0))throw Error("Chord reference HOLD: zero elastic chord");members.push({id:a.id+"::arc:"+i,sourceMemberId:a.id,startNodeId:nodes[i-1].id,endNodeId:nodes[i].id,startStationM:physicalLengthM*(i-1)/count,endStationM:physicalLengthM*i/count,physicalLengthM:physical,elasticLengthM:elastic,massPerElasticLengthFactor:physical/elastic});}
 return{nodes,members,physicalLengthM,meshAngleDeg:Math.abs(a.sweepRad)*180/Math.PI/count};
}
