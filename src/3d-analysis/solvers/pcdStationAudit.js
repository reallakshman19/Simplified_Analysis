// Explicit mesh ownership drives station coordinates; solver element names
// are not parsed for positions. Both sides of a shared node are retained.
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function stationOwners(frame){
  const positions=new Map(),elements=frame?.results?.elementResults??{};
  for(const [ownerId,mesh] of Object.entries(frame?.results?.componentMesh??{}))
    for(const s of mesh.stations??[]){
      const e=elements[s.childId];
      if(!e||!Number.isFinite(s.startMm)||!Number.isFinite(s.endMm)||!(e.lengthMm>0))continue;
      positions.set(s.childId,{ownerId,start:s.startMm,end:s.endMm,reversed:s.reversed===true,length:e.lengthMm});
    }
  return positions;
}
export function stationMm(record,local){
  if(!record||!Number.isFinite(local)||local< -1e-7||local>record.length+1e-7)return null;
  const fraction=Math.max(0,Math.min(1,local/record.length));
  return record.start+(record.end-record.start)*(record.reversed?1-fraction:fraction);
}

export function pcdStationAudit(run,input,edition){
  const cold=run.results?.cases?.SUS?.frame,hot=run.results?.cases?.OPE?.frame;
  const resolved=frame=>frame?.results?.contactConverged!==false&&Boolean(frame?.results?.elementResults);
  const pieces=new Map(input.geometry.segments.map(s=>[s.id,s]));
  const rows=(frame,subtract)=>{
    if(!resolved(frame)||(subtract&&!resolved(subtract)))return [];
    const map=stationOwners(frame),out=[];
    for(const [id,e] of Object.entries(frame.results.elementResults)){
      const w=map.get(id),piece=pieces.get(w?.ownerId);
      if(!w||!piece)continue;
      const from=subtract?.results?.elementResults?.[id];
      const q=e.localEndForces;
      if(q?.length!==12||!q.every(Number.isFinite))continue;
      if(subtract&&(!from||from.startNodeId!==e.startNodeId||from.endNodeId!==e.endNodeId||from.lengthMm!==e.lengthMm||
        !eq(from.localAxes,e.localAxes)||!eq(from.recoverySection,e.recoverySection)||
        from.localEndForces?.length!==12||!from.localEndForces.every(Number.isFinite)))continue;
      const actions=subtract?q.map((x,i)=>x-from.localEndForces[i]):q;
      const info=input.setup?.pieceOf?.[piece.id];
      for(const [i,end] of ['START','END'].entries()){
        const station=stationMm(w,i?e.lengthMm:0);
        if(station===null)continue;
        const offset=6*i,sourceId=piece.meta.elbow?.sourceElbowId??info?.segmentId??piece.id;
        out.push({sourceId,solverMemberId:id,physicalPieceId:piece.id,end,
          nodeId:i?e.endNodeId:e.startNodeId,station_mm:(info?.offset_mm??0)+station,
          moment_Nm:actions.slice(offset+3,offset+6).map(v=>v/1000),
          force_N:actions.slice(offset,offset+3),section:{od_mm:e.recoverySection.odMm,nominalWall_mm:e.recoverySection.nominalWallMm},
          localBasis:'SOLVED_MEMBER_LOCAL_AXES',
        });
      }
    }
    return out;
  };
  return {codeEdition:edition??null,caseBasis:{SUS:'Sustained member-end actions',EXP:'Operating minus sustained at identical mesh and local axes'},
    stressBasis:'Mechanical endpoint actions; not a code stress or utilization comparison.',
    cases:[{id:'SUS',rows:rows(cold,null)},{id:'EXP',rows:rows(hot,cold)}],
  };
}
