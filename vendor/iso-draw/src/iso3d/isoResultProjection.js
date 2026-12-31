/** Pure selector projecting any isolated solver output into 3D Iso visual & summary telemetry. */
const parentId = id => id.replace(/::arc:\d+$/, '');
function rollupArcStresses(stresses) {
  for (const [id, record] of Object.entries(stresses)) {
    const parent=parentId(id);
    if (parent===id) continue;
    const aggregate=stresses[parent] ?? { stressMPa:null, ratio:null };
    for (const [field,origin] of [['stressMPa','peakStressMemberId'],['ratio','peakRatioMemberId']]) {
      if (Number.isFinite(record[field]) && (!Number.isFinite(aggregate[field]) || record[field]>aggregate[field])) {
        aggregate[field]=record[field]; aggregate[origin]=id;
        if (record.caseStress) aggregate[field==='stressMPa'?'caseStress':'governingUtilization']=record.caseStress;
      }
    }
    stresses[parent]=aggregate;
  }
}
export function projectIsoSolveResult(solveOut, selectedCase = null) {
  if (!solveOut || !solveOut.ok || !solveOut.raw || solveOut.contactFailure) {
    return {
      ok: false,
      solverId: solveOut?.solverId ?? null,
      status: solveOut?.status ?? 'IDLE',
      nodeDisplacements: {},
      nodeRotations: {},
      nodeReactions: {},
      elementStresses: {},
      maxDispNodeId: null,
      maxStressMPa: null,
      maxDispMm: null,
      maxRatio: null,
      equilibriumBalance: null,
      warnings: solveOut?.warnings ?? [],
      ...(solveOut?.contactFailure ? {contactFailure:solveOut.contactFailure} : {}),
    };
  }
  const raw = solveOut.raw;
  const r = raw.results ?? {};
  const sid = solveOut.solverId;
  let frameRes = r;
  let loadCaseMembers = null;
  if (selectedCase) {
    frameRes=selectedCase.frame;
    loadCaseMembers=selectedCase.members;
  } else if (sid === 'piping-load-cases' || sid === 'physical-flexibility-cases') {
    const c = r.cases?.OPE1?.frame ? r.cases.OPE1 : r.cases?.OPE ?? Object.values(r.cases ?? {})[0];
    frameRes = c?.frame?.results ?? {};
    loadCaseMembers = c?.members ?? null;
  } else if (sid === 'contact-history') {
    frameRes = r.steps?.find(s => s.id === r.lastConvergedStep)?.frame?.results ?? {};
  } else if (sid === 'gc3d-cantilever' || sid === 'branch-screening') {
    frameRes = r.frame?.results ?? {};
  } else if (sid === 'piping-stress-project') {
    frameRes = r.frames?.OPE?.results ?? r.frames?.SUS?.results ?? Object.values(r.frames ?? {})[0]?.results ?? {};
    const exp = r.combinations?.C_EXP?.records ?? {};
    const sus = r.combinations?.C_SUS?.records ?? {};
    loadCaseMembers = {};
    for (const id of new Set([...Object.keys(exp), ...Object.keys(sus)])) {
      const a = sus[id], b = exp[id];
      const rA = a?.ratio ?? (a?.stressMPa != null && a?.allowableMPa > 0 ? a.stressMPa / a.allowableMPa : null);
      const rB = b?.ratio ?? (b?.stressMPa != null && b?.allowableMPa > 0 ? b.stressMPa / b.allowableMPa : null);
      const pick = (rB ?? -1) >= (rA ?? -1) ? b : a;
      const ratio = (rB ?? -1) >= (rA ?? -1) ? rB : rA;
      if (pick) loadCaseMembers[id] = { stressMPa: pick.stressMPa, ratio };
    }
  }
  const nodeDisplacements = {};
  const nodeRotations = {};
  const nodeReactions = {};
  let maxDispMm = null;
  let maxDispNodeId = null;
  for (const [id, n] of Object.entries(frameRes.nodeResults ?? {})) {
    const d = Array.isArray(n.displacement) ? n.displacement : [0, 0, 0, 0, 0, 0];
    const mag = Math.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0);
    if (maxDispMm === null || mag >= maxDispMm) {
      if (mag > maxDispMm || !maxDispNodeId) maxDispNodeId = id;
      maxDispMm = mag;
    }
    nodeDisplacements[id] = [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
    nodeRotations[id] = [d[3] ?? 0, d[4] ?? 0, d[5] ?? 0];
    if (Array.isArray(n.reaction) && (n.reaction.some((v) => Math.abs(v) > 1e-4)||selectedCase?.supportIds?.has(id))) {
      nodeReactions[id] = n.reaction;
    }
  }
  const elementStresses = {};
  const arcParts = new Map();
  let maxStressMPa = null;
  let maxRatio = null;
  let governingSegmentId = null;
  const limits=new Map((solveOut.readiness?.geometry?.segments??[]).map(s=>[s.id,s.meta?.allowableMPa]));
  for (const [id, el] of Object.entries(frameRes.elementResults ?? frameRes.memberResults ?? {})) {
    const lc = loadCaseMembers?.[id];
    if(parentId(id)!==id&&Number.isFinite(el.physicalLengthMm)&&el.physicalLengthMm>0&&el.startNodeId&&el.endNodeId){
      const parent=parentId(id),parts=arcParts.get(parent)??[];
      parts.push({id,start:el.startNodeId,end:el.endNodeId,length:el.physicalLengthMm});arcParts.set(parent,parts);
    }
    const stress = selectedCase?.members ? lc?.stressMPa : lc?.stressMPa
      ?? el.pressureCombinedPeak?.result?.governing?.vonMisesMPa
      ?? el.maxEquivalentStressMPa
      ?? el.sampledNominalVMMPa
      ?? el.nominalMaxEquivalentStressMPa
      ?? el.stressSummary?.maxVonMisesMPa
      ?? null;
    const limit=solveOut.allowableMPa??limits.get(parentId(id));
    const ratio = selectedCase?.members ? lc?.ratio : lc?.ratio ?? el.ratio ?? (
      (sid === 'contact-history' || sid === 'spatial-frame-3d') && limit > 0 && Number.isFinite(stress) && stress >= 0
        ? stress / limit
        : null
    );
    if (Number.isFinite(stress) && (maxStressMPa === null || stress >= maxStressMPa)) {
      if (stress > maxStressMPa || !governingSegmentId) governingSegmentId = id;
      maxStressMPa = stress;
    }
    if (Number.isFinite(ratio)) maxRatio = maxRatio === null ? ratio : Math.max(maxRatio, ratio);
    elementStresses[id] = { stressMPa: Number.isFinite(stress) ? stress : null, ratio:Number.isFinite(ratio)?ratio:null };
    if (selectedCase && lc) {
      const basis=selectedCase.allowables[parentId(id)];
      elementStresses[id].caseStress={memberId:id,stressMPa:elementStresses[id].stressMPa,
        ratio:elementStresses[id].ratio,allowableMPa:lc.allowableMPa??null,basis,
        stressBasis:lc.basis??null,status:lc.status,positionMm:lc.physicalStationMm??lc.positionMm??null};
    }
  }
  if (sid === 'gc3d-cantilever' || sid === 'branch-screening') {
    // Rank the screening legs on their own basis. The enclosed frame can
    // have a different pressure-combined peak at the same station.
    maxStressMPa=null;maxRatio=null;governingSegmentId=null;
    for (const leg of r.legResults ?? []) {
      const stress = Number.isFinite(leg.SE_psi) ? leg.SE_psi * 0.006894757293168361 : (leg.stressMPa ?? null);
      if (Number.isFinite(stress) && (maxStressMPa===null || stress > maxStressMPa)){
        maxStressMPa=stress;governingSegmentId=leg.segmentId;
      }
      const ratio = leg.ratio ?? null;
      if (Number.isFinite(ratio)) maxRatio = maxRatio === null ? ratio : Math.max(maxRatio, ratio);
      elementStresses[leg.segmentId] = { stressMPa: stress, ratio };
    }
    if (r.maxRatio != null) maxRatio = r.maxRatio;
  }
  for(const [id,r] of Object.entries(frameRes.rigidResults??{})){
    if(r.sectionAssessment&&Array.isArray(solveOut.raw.results?.legResults))continue;
    const check=loadCaseMembers?.[id]??r.sectionAssessment;
    if(!Number.isFinite(check?.stressMPa))continue;
    elementStresses[id]={stressMPa:check.stressMPa,ratio:check.ratio,basis:check.basis};
    if(maxStressMPa==null||check.stressMPa>maxStressMPa){maxStressMPa=check.stressMPa;governingSegmentId=id;}
    if(Number.isFinite(check.ratio))maxRatio=Math.max(maxRatio??0,check.ratio);
  }
  const arcStations={};
  for(const [parent,parts] of arcParts){
    parts.sort((a,b)=>Number(a.id.split(':').at(-1))-Number(b.id.split(':').at(-1)));
    if(!parts.every((p,i)=>i===0||p.start===parts[i-1].end))continue;
    const total=parts.reduce((sum,p)=>sum+p.length,0);let station=0;
    arcStations[parent]=[{nodeId:parts[0].start,t:0},...parts.map(p=>({nodeId:p.end,t:(station+=p.length)/total}))];
    let offset=0;
    for (const part of parts) {
      const row=elementStresses[part.id]?.caseStress;
      if (Number.isFinite(row?.positionMm)) row.positionMm+=offset;
      offset+=part.length;
    }
  }
  rollupArcStresses(elementStresses);
  if (governingSegmentId) governingSegmentId=parentId(governingSegmentId);
  const pressureDesign = sid === 'straight-pipe-pressure-design' ? r : (solveOut.companionChecks?.pressure?.results ?? null);
  const modalRecord = solveOut.companionChecks?.modal;
  const modalResult = modalRecord?.results?.modal ?? frameRes.modal;
  const modalFrequenciesHz = modalResult?.modes?.map(m => m.frequencyHz) ?? null;
  const modalCheck = modalRecord || modalResult ? {
    status: modalRecord?.status ?? raw.status, modalStatus: modalResult?.status,
    basis: modalResult?.basis, operatingBasis: modalRecord?.operatingBasis,
    warnings: [...(modalResult?.warnings ?? []), ...(modalRecord?.checkWarnings ?? [])],
  } : null;
  if (sid === 'straight-pipe-pressure-design') {
    maxRatio = r.utilization ?? null;
    maxStressMPa = null;
    governingSegmentId = r.segmentId ?? governingSegmentId;
  }
  if (maxRatio === null && (sid === 'contact-history' || sid === 'spatial-frame-3d') && solveOut.allowableMPa > 0 && maxStressMPa > 0) {
    maxRatio = maxStressMPa / solveOut.allowableMPa;
  }
  return {
    ok: true,
    solverId: sid,
    status: solveOut.status,
    nodeDisplacements,
    nodeRotations,
    nodeReactions,
    elementStresses,
    arcStations,
    governingSegmentId,
    maxDispNodeId,
    maxStressMPa: Number.isFinite(maxStressMPa) ? maxStressMPa : null,
    maxDispMm: Object.keys(nodeDisplacements).length ? maxDispMm : null,
    maxRatio,
    equilibriumBalance: frameRes.globalEquilibrium ?? raw.residualMetrics?.globalEquilibrium ?? null,
    freeResidualMax: frameRes.freeResidualMax ?? raw.residualMetrics?.freeResidualMax ?? null,
    modalFrequenciesHz,
    modalCheck,
    pressureDesign,
    warnings: solveOut.warnings ?? [],
  };
}
