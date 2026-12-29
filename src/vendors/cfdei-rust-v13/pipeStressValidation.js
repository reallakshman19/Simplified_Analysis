// Generated locally from frozen CFDEI TypeScript; do not edit.
import { validPipeStressReferenceCase } from "./pipeStressReferenceCase.js";
import { preparePipeJunction } from "./pipeStressJunction.js";
import { createRigidProjection } from "./pipeStressRigidProjection.js";
                                                                   
const n = (v         )              => typeof v === "number" && Number.isFinite(v);
const pos = (v         )              => n(v) && v > 0;
const nonneg = (v         )              => n(v) && v >= 0;
const v3 = (v         )                                => Array.isArray(v) && v.length === 3 && v.every(n);
/** Refuse invalid mechanical inputs rather than silently clamp or stabilize. */
export function validatePipeStressSpec(s                         )       {
  const fail = (reason        )        => { throw new Error("Pipe stress HOLD: " + reason); };
  if (s.nodesM.length < 2 || !s.elements.length || !s.nodesM.every(v3)) fail("invalid nodes or empty system.");
  const idx = (i        ) => Number.isInteger(i) && i >= 0 && i < s.nodesM.length;
  if (!pos(s.youngsModulusPa) || !n(s.poissonsRatio) || s.poissonsRatio < 0 || s.poissonsRatio >= .5 ||
    !pos(s.metalDensityKgM3) || (!s.mechanicalReferenceMaterialByElement&&(!n(s.thermalAlphaPerK) || !pos(s.allowableScPa) || !pos(s.allowableShPa))) ||
    (s.cyclicFactorF !== undefined && !pos(s.cyclicFactorF))) fail("invalid material or allowable.");
  if(s.mechanicalReferenceMaterialByElement){const m=s.mechanicalReferenceMaterialByElement,ids=new Set(s.elements.map(e=>e.id));if(s.referenceCase?.beamTheory!=="EULER_BERNOULLI_SOURCE_REFERENCE"||s.supportStabilityProfile!=="EXACT_NORMAL_REFERENCE"||s.materialByElement||s.thermalAlphaPerK!==undefined||s.allowableScPa!==undefined||s.allowableShPa!==undefined||Object.keys(m).length!==ids.size||Object.entries(m).some(([id,x])=>!ids.has(id)||!pos(x.youngsModulusPa)||!nonneg(x.poissonsRatio)||x.poissonsRatio>=.5||!pos(x.metalDensityKgM3)||Object.keys(x).some(k=>!["youngsModulusPa","poissonsRatio","metalDensityKgM3"].includes(k))))fail("incomplete mechanical-only source material authority");}
  if(s.materialByElement){
    const ids=new Set(s.elements.map(e=>e.id));if(Object.keys(s.materialByElement).some(id=>!ids.has(id)))fail("material references unknown member.");
    for(const el of s.elements){const m=s.materialByElement[el.id];if(!m||!pos(m.youngsModulusPa)||!nonneg(m.poissonsRatio)||m.poissonsRatio>=.5||!pos(m.metalDensityKgM3)||!n(m.thermalAlphaPerK)||!pos(m.allowableScPa)||!pos(m.allowableShPa))fail("missing/invalid per-member material: "+el.id);}
  }
  if(s.supportStabilityProfile!==undefined&&s.supportStabilityProfile!=="ACTIVE_RIGID_MODE_RANK"&&s.supportStabilityProfile!=="EXACT_NORMAL_REFERENCE")fail("unrecognized support stability profile");
  if(s.referenceCase){
    if(!validPipeStressReferenceCase(s.referenceCase))fail("incomplete named reference case authority.");
    if(s.elements.some(e=>e.pressurePa!==0||e.deltaTempC!==0)||s.occasionalForces?.length||s.extraThermalScaleCases?.length||s.seismicAccelG?.some(x=>x!==0)||s.referenceCase.formula==="W"&&s.supports.some(q=>q.kind==="spring_hanger"&&q.coldLoadN!==0))fail("named W/W+H reference inputs must match verified formula: pressure, thermal, occasional and seismic omitted; W excludes H preload.");
  }
  const adjacency = s.nodesM.map(() => []            ), ids = new Set        ();
  for (const e of s.elements) {
    if (!e.id || ids.has(e.id)) fail("duplicate or empty member ID: " + e.id);
    ids.add(e.id);
    if (!idx(e.startNode) || !idx(e.endNode) || e.startNode === e.endNode) fail("invalid member endpoints: " + e.id);
    if (Math.hypot(...s.nodesM[e.startNode].map((x, i) => x - s.nodesM[e.endNode][i])) < 1e-6) fail("zero length: " + e.id);
    if(e.sourceChord){const c=e.sourceChord,L=Math.hypot(...s.nodesM[e.startNode].map((x,i)=>x-s.nodesM[e.endNode][i]));if(s.referenceCase?.beamTheory!=="EULER_BERNOULLI_SOURCE_REFERENCE"||e.fittingKind!=="straight"||e.physicalArc||e.physicalTaper||!c.sourceMemberId||!nonneg(c.startStationM)||!pos(c.endStationM)||!pos(c.physicalLengthM)||Math.abs(c.endStationM-c.startStationM-c.physicalLengthM)>1e-8*Math.max(1,c.physicalLengthM)||c.physicalLengthM<L*(1-1e-7)||c.physicalLengthM>L*1.01)fail("invalid reviewed source chord: "+e.id);}
    if(e.fittingKind==="reducer"&&!e.physicalTaper)fail("reducer requires explicit physical taper: "+e.id);
    if(e.physicalTaper){const t=e.physicalTaper;if(e.physicalArc||e.fittingKind!=="reducer"||t.concentric!==true||!pos(t.endOuterDiameterMm)||!pos(t.endWallThicknessMm)||2*t.endWallThicknessMm>=t.endOuterDiameterMm||(e.corrosionAllowanceMm??0)>=t.endWallThicknessMm||!pos(t.sifInPlane)||!pos(t.sifOutOfPlane))fail("invalid explicit concentric taper: "+e.id);
      if(t.endInsulationMassKgM!==undefined&&(!nonneg(t.endInsulationMassKgM)||s.referenceCase?.beamTheory!=="EULER_BERNOULLI_SOURCE_REFERENCE"))fail("unqualified source taper insulation: "+e.id);
      if(e.pressurePa!==0)fail("pressure thrust ownership not qualified for taper.");
      if(s.seismicAccelG?.some(x=>x!==0))fail("physical taper inertia loading not yet qualified.");
    }
    if(e.physicalArc){if(s.referenceCase?.beamTheory==="EULER_BERNOULLI_SOURCE_REFERENCE")fail("source chord reference requires reviewed chord mesh, not native arc");const a=e.physicalArc;
      if(e.fittingKind!=="welding_elbow"||!v3(a.centerM)||!v3(a.normal)||!n(a.sweepRad)||Math.abs(a.sweepRad)<1e-9||Math.abs(a.sweepRad)>Math.PI+1e-8||![a.inPlaneFlexibility,a.outOfPlaneFlexibility,a.torsionFlexibility,a.sifInPlane,a.sifOutOfPlane].every(pos))fail("invalid explicit physical arc: "+e.id);
      if(s.seismicAccelG?.some(x=>x!==0))fail("physical arc inertia loading not yet qualified.");
    }
    adjacency[e.startNode].push(e.endNode); adjacency[e.endNode].push(e.startNode);
    if (!pos(e.outerDiameterMm) || !pos(e.wallThicknessMm) || e.wallThicknessMm * 2 >= e.outerDiameterMm ||
      !nonneg(e.corrosionAllowanceMm ?? 0) || (e.corrosionAllowanceMm ?? 0) >= e.wallThicknessMm ||
      !nonneg(e.pressurePa) || !n(e.deltaTempC) || !nonneg(e.fluidDensityKgM3) || !nonneg(e.insulationMassKgM ?? 0)) fail("invalid member properties: " + e.id);
  }
  const anchors = new Set        (),exact=s.supportStabilityProfile==="EXACT_NORMAL_REFERENCE";
  if(s.referenceCase?.precisionMethod&&(!exact||s.junctions?.length||s.elements.some(e=>e.physicalArc||!["straight","reducer"].includes(e.fittingKind))))fail("high precision source reference requires exact straight/chord/taper physical assembly; arbitrary junction held");
  if(s.referenceCase?.loadFractions&&!exact)fail("reviewed source load fractions require exact reference profile");
  if(exact&&!s.referenceCase)fail("exact normal constraint profile requires explicitly named cold reference");
  if(exact&&s.supports.some(q=>!["anchor","spring_hanger","normal_constraint","fixed_dof"].includes(q.kind)))fail("exact normal profile cannot mix legacy penalty or unqualified support laws");
  for (const q of s.supports) {
    if (!idx(q.nodeIndex)) fail("invalid support node index.");
    if (q.kind === "anchor") { if (anchors.has(q.nodeIndex)) fail("duplicate anchor."); anchors.add(q.nodeIndex); continue; }
    if(q.kind==="fixed_dof"){if(!exact||!Number.isInteger(q.dof)||q.dof<0||q.dof>5)fail("invalid exact zero DOF constraint");continue;}
    if(q.kind==="normal_constraint"){if(!exact||!v3(q.direction)||Math.abs(Math.hypot(...q.direction)-1)>1e-8||!nonneg(q.gapM)||typeof q.bilateral!=="boolean"||q.bilateral&&q.gapM!==0||!nonneg(q.frictionMu)||q.frictionMu>0&&q.stiffnessNm!==undefined||q.stiffnessNm!==undefined&&!pos(q.stiffnessNm))fail("invalid or unqualified exact normal support (positive friction requires ideal normal)");if(q.bilinear&&(!pos(q.stiffnessNm)||q.frictionMu!==0||q.bilinear.basis!=="MONOTONIC_ELASTIC_BRANCH"||!nonneg(q.bilinear.yieldForceN)||!nonneg(q.bilinear.postYieldStiffnessNm)))fail("invalid source monotonic bilinear elastic branch");continue;}
    if (q.kind === "spring_hanger") { if (!nonneg(q.coldLoadN) || !nonneg(q.springRateNm)) fail("invalid spring preload/rate."); continue; }
    if (q.stiffnessNm !== undefined && !pos(q.stiffnessNm)) fail("invalid restraint stiffness.");
    if (q.kind === "rest_y") { if (!nonneg(q.gapM) || !nonneg(q.frictionMu)) fail("invalid rest gap/friction."); continue; }
    if (!v3(q.direction) || Math.hypot(...q.direction) < 1e-12) fail("invalid restraint direction.");
    if (q.kind === "guide_gap" ? !nonneg(q.gapM) : !nonneg(q.posGapM) || (q.negGapM !== undefined && !nonneg(q.negGapM))) fail("invalid directional gap.");
  }
  if(s.rigidBodies?.length){
    if(s.elements.some(e=>e.pressurePa!==0))fail("rigid-body pressure thrust ownership not qualified.");
    if(s.seismicAccelG?.some(x=>x!==0))fail("rigid-body seismic inertia not qualified.");
    for(const b of s.rigidBodies){
      if(ids.has(b.id)||b.zeroThermalStrainReviewed!==true||!v3(b.cogM)||!idx(b.startNode)||!idx(b.endNode)||!nonneg(b.massKg))fail("invalid/unreviewed rigid body");
      ids.add(b.id);adjacency[b.startNode].push(b.endNode);adjacency[b.endNode].push(b.startNode);
    }
    createRigidProjection(s.nodesM,s.rigidBodies,[...anchors]);
  }
  if(s.kinematicLinks?.length){if(!exact)fail("explicit exact reference required for kinematic-only CNode links");
   for(const l of s.kinematicLinks){if(!l.id||ids.has(l.id)||!idx(l.startNode)||!idx(l.endNode)||l.startNode===l.endNode||!l.evidenceRef?.trim()||Math.hypot(...s.nodesM[l.startNode].map((v,i)=>v-s.nodesM[l.endNode][i]))>1e-10)fail("invalid or noncoincident kinematic-only CNode link");ids.add(l.id);adjacency[l.startNode].push(l.endNode);adjacency[l.endNode].push(l.startNode);}
  }
  if(s.junctions?.length){
    if(s.elements.some(e=>e.pressurePa!==0))fail("junction pressure ownership not qualified.");
    for(const j of s.junctions){
      if(!j.id||ids.has(j.id)||!idx(j.startNode)||!idx(j.endNode)||j.startNode===j.endNode||!v3(j.axis)||!v3(j.planeNormal)||!j.evidenceRef?.trim())fail("invalid/unreviewed junction.");
      ids.add(j.id);preparePipeJunction(j,s.nodesM);adjacency[j.startNode].push(j.endNode);adjacency[j.endNode].push(j.startNode);
    }
  }
  const seen = new Set        ();
  for (let i = 0; i < adjacency.length; i++) {
    if (!adjacency[i].length) fail("isolated node " + i);
    if (seen.has(i)) continue;
    const group = [i]; seen.add(i);
    for (let j = 0; j < group.length; j++) for (const k of adjacency[group[j]]) if (!seen.has(k)) { seen.add(k); group.push(k); }
    if (!group.some(k => anchors.has(k))&&s.supportStabilityProfile!=="ACTIVE_RIGID_MODE_RANK"&&!exact) fail("unanchored connected component " + i);
  }
  for (const f of s.occasionalForces ?? []) if (!idx(f.nodeIndex) || !v3(f.forceN)) fail("invalid occasional load.");
  if (s.seismicAccelG && !v3(s.seismicAccelG)) fail("invalid seismic acceleration.");
  if (s.extraThermalScaleCases?.some(x => !n(x))) fail("invalid thermal scale.");
}
