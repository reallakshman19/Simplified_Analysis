// The pinned PTS ISO writer resolveSupportSpec exports only vertical,
// bilateral, zero-installed-load SPRING as raw stiffness in N/mm. This is
// specific to that writer's generated support and does not assign units to
// an arbitrary legacy UXML stiffness. A named rate/preload may independently
// establish a law, but only when both values are explicit and consistent.
const finite = v => typeof v==='number' && Number.isFinite(v);
const rowShape = (r, up) => r && r.kind==='SPRING' && r.frame==='GLOBAL' &&
  r.direction===up && r.unilateral===false && r.gap==null;
const keysOnly=(r,keys)=>Object.keys(r).every(k=>keys.includes(k));
const baseKeys=['kind','frame','direction','unilateral','gap','stiffness'];
const namedKeys=[...baseKeys,'springRateNPerMm','coldLoadN'];

export function verifiedSpringLaw(record, up='Z'){
  if(!record?.declared||record?.invalid||record?.review?.length||record?.rows?.length!==1)return null;
  const r=record.rows[0];
  if(!rowShape(r,up))return null;
  // Never accept conflicting private and shared rate/preload. The private
  // record is in stored Z-up, while source rows may already be rotated.
  const privateRows=record.attributes?.['ENGINEERING-RESTRAINTS'];
  if(privateRows!=null&&privateRows!=='')try{
    const rows=typeof privateRows==='string'?JSON.parse(privateRows):privateRows;
    if(!Array.isArray(rows)||rows.length!==1||!keysOnly(rows[0],namedKeys)||
      !rowShape(rows[0],'Z')||
      ['stiffness','springRateNPerMm','coldLoadN'].some(k=>(rows[0][k]??null)!==(r[k]??null)))return null;
  }catch{return null;}

  // An explicit-unit source row, including explicitly specified zero preload.
  if(keysOnly(r,namedKeys)&&finite(r.springRateNPerMm)&&r.springRateNPerMm>0&&
    finite(r.coldLoadN)&&r.coldLoadN>=0&&r.stiffness==null)
    return {rate:r.springRateNPerMm,preload:r.coldLoadN,basis:'EXPLICIT_N_PER_MM_AND_N'};
  const p=record.ptsSpringLaw;
  if(p?.basis==='PTS_ISO_GENERATED_VERTICAL_SPRING'&&p.rate===r.stiffness&&p.preload===0&&
    keysOnly(r,baseKeys)&&finite(r.stiffness)&&r.stiffness>0)
    return {rate:r.stiffness,preload:0,basis:p.basis};
  return null;
}

// Bind raw PTS stiffness semantics to an actual, exactly hosted generated
// support record (the exchange writer's SUP_<editorNode> identity).
export function bindPtsGeneratedSpring(graph,component,support,evidence,exactHost,indices){
  const cid=component.id, raw=component.rawAttributes??{},r=evidence.rows?.[0];
  if(!exactHost||evidence.invalid||evidence.review?.length||!evidence.contract||evidence.rows.length!==1||
    graph.header?.axes?.source?.format!=='PipeTools 3D Iso Draw' ||
    graph.header?.axes?.stored?.unit!=='mm'||graph.units?.length!=='MM'||
    !/^SUP_N[0-9]+$/.test(cid)||component.confidence!=='EXACT_SOURCE'||
    raw['SUPPORT-KIND']!=='SPRING'||!keysOnly(raw,['SUPPORT-KIND','PIPELINE-REFERENCE'])||
    support?.id!==cid+':SUPPORT'||support.componentId!==cid||
    support.supportAnchorId!==cid+':a1'||support.supportKind!=='SPRING'||
    support.diagnostics?.length||!rowShape(r,'Z')||!keysOnly(r,baseKeys)||!finite(r.stiffness)||!(r.stiffness>0))return;
  const anchor=indices.anchors.get(support.supportAnchorId);
  if(anchor?.componentId!==cid||anchor?.meta?.isoEditorNodeId!==cid.slice(4)||anchor.role!=='SUPPORT_POINT'||anchor.confidence!=='EXACT_SOURCE')return;
  const candidates=support.hostCandidates??[];
  if(candidates.length!==1)return;
  const h=candidates[0], member=indices.segments.get(h.segmentId);
  if(h.confidence!=='EXPLICIT_ENGINEERING'||h.componentId!==evidence.hostId||
     h.distanceMm!==0||member?.componentId!==h.componentId||member?.type!=='PIPE_AXIS')return;
  const a=indices.anchors.get(member.startAnchorId)?.point;
  const b=indices.anchors.get(member.endAnchorId)?.point;
  const q=anchor.point,xyz=p=>[p?.x,p?.y,p?.z];
  if(![a,b,q].every(p=>xyz(p).every(finite)))return;
  const delta=xyz(b).map((v,i)=>v-xyz(a)[i]),length=Math.hypot(...delta);
  if(!(length>0)||!finite(h.stationMm)||h.stationMm<0||h.stationMm>length+1e-6)return;
  if(Math.hypot(...xyz(q).map((v,i)=>v-xyz(a)[i]-h.stationMm*delta[i]/length))>1e-6)return;
  evidence.ptsSpringLaw={basis:'PTS_ISO_GENERATED_VERTICAL_SPRING',rate:r.stiffness,preload:0};
}
