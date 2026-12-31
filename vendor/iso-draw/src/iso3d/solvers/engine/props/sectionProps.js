import {resolveMassInputs,massInputIssues} from './massInputBasis.js';
import {memberSourceProperty} from './engineeringData.js';
import {isoScreeningMaterialDensity} from './materialProps.js';
import { integrate01,taperedSectionAt,frustumAreaMean,frustumBoreMean } from '../frame/taperedMember.js';
import {quadraticVariation} from '../frame/distributedLoads.js';
import { readFinite } from '../../validation/preSolveChecks.js';

export function circularSection({ od, wall, corrosion = 0, millTolerance = 0 } = {}) {
  const dOut = readFinite(od);
  const tNom = readFinite(wall);
  const ca = readFinite(corrosion ?? 0);
  const mill = readFinite(millTolerance ?? 0);
  if (!(dOut > 0) || !(tNom > 0) || 2 * tNom >= dOut || ca === null || ca < 0 || mill === null || mill < 0 || mill >= 100) return null;
  const tEff = tNom * (1 - mill / 100) - ca;
  if (!(tEff > 0) || 2 * tEff >= dOut) return null;
  const id = dOut - 2 * tEff;
  // Factored differences avoid subtracting nearly equal powers for thin sections.
  const area = Math.PI * tEff * (dOut - tEff);
  const inertia = Math.PI / 64 * (2 * tEff) * (dOut + id) * (dOut ** 2 + id ** 2);
  const sectionModulus = inertia / (dOut / 2);
  const meanRadius = (dOut - tEff) / 2;
  return { od: dOut, nominalWall: tNom, effectiveWall: tEff, id, area, inertia, polarInertia: 2 * inertia, sectionModulus, meanRadius };
}

export function sectionForSegment(seg = {}, settings = {}) {
  const meta = seg.meta || {};
  const pipe = meta.pipe || {};
  const od = pipe.od_mm ?? meta.od_mm ?? seg.diameter;
  const wall = pipe.wall_mm ?? meta.wall_mm ?? seg.thickness;
  const allowances = { corrosion:meta.corrosionMm ?? settings.corrosionMm ?? 0,
    millTolerance:meta.millTolerance ?? settings.millTolerance ?? 0 };
  const nominalBasis = settings.structuralWallBasis === 'NOMINAL';
  const frameAllowances = nominalBasis ? {} : allowances;
  const a = circularSection({ od, wall, ...frameAllowances });
  if (!a) throw new Error(`Invalid or missing pipe section for segment ${seg.id || '?'}`);

  let A = a.area;
  let I = a.inertia;
  let Z = a.sectionModulus;
  let taper=null;
  if (seg.type === 'REDUCER') {
    const b = circularSection({ od: meta.outletOdMm, wall: meta.outletWallMm, ...frameAllowances });
    if (!b) throw new Error(`Reducer outlet section missing for segment ${seg.id || '?'}`);
    taper={start:a,end:b};
    A=1/integrate01(t=>1/taperedSectionAt(a,b,t).A);
    I=1/integrate01(t=>1/taperedSectionAt(a,b,t).I);
    Z=Math.min(Z,b.sectionModulus);
  }
  const factor = meta.stiffnessFactor ?? settings.componentFactors?.[seg.type] ?? 1;
  if (!(typeof factor === 'number' && Number.isFinite(factor) && factor > 0)) {
    throw new Error(`Invalid component stiffness factor on ${seg.id || '?'}`);
  }
  return {
    A, I, Z, J: 2 * I, factor,taper, recoveryArea:taper?Math.min(taper.start.area,taper.end.area):A,
    nominalOD: od, nominalWall: wall, effectiveWall: a.effectiveWall,
    nominalSection: circularSection({ od, wall }),
    effectiveSection: a,
    ...(nominalBasis ? { wallBasis:'NOMINAL', allowanceAdjustedWallMm:circularSection({ od, wall, ...allowances })?.effectiveWall ?? null } : {}),
  };
}

export function massForSegment(seg = {}, lengthMm, settings = {}) {
  const meta = seg.meta || {};
  const pipe = meta.pipe || {};
  const od = pipe.od_mm ?? meta.od_mm ?? seg.diameter;
  const wall = pipe.wall_mm ?? meta.wall_mm ?? seg.thickness;
  const nom = circularSection({ od, wall });
  if (!nom) throw new Error(`Missing nominal section for mass on ${seg.id || '?'}`);

  let area = nom.area;
  let bore = (Math.PI / 4) * (nom.id ** 2);
  let meanOd = nom.od;
  if (seg.type === 'REDUCER') {
    const end = circularSection({ od: meta.outletOdMm, wall: meta.outletWallMm });
    if (!end) throw new Error(`Missing reducer outlet mass section on ${seg.id || '?'}`);
    area=frustumAreaMean(nom,end);
    bore=frustumBoreMean(nom,end);
    meanOd=(nom.od+end.od)/2;
  }

  const inputBasis=resolveMassInputs(meta,settings);
  if(inputBasis.density.value===null){const source=memberSourceProperty(seg,settings,'density');if(source)inputBasis.density={value:source.value,basis:source.basis,source};}
  const explicit = meta.massKg;
  const rate=meta.massKgPerM;
  if(inputBasis.density.value===null&&explicit==null&&rate==null){
    const screening=isoScreeningMaterialDensity(seg,settings);
    if(screening)inputBasis.density=screening;
  }
  const density = inputBasis.density.value ?? 0;
  const fluidDensity = inputBasis.fluid.value ?? 0;
  const insMm = inputBasis.thickness.value ?? 0;
  const insDensity = inputBasis.insulation.value ?? 0;
  if(rate!=null&&(!Number.isFinite(rate)||rate<0))throw Error('Invalid mass per metre on '+seg.id);
  if (![density,fluidDensity,insMm,insDensity].every(v=>Number.isFinite(v)&&v>=0)|| (explicit!=null&&(!Number.isFinite(explicit)||explicit<0)))throw Error('Invalid mass basis on '+seg.id);
  if (!Number.isFinite(lengthMm) || lengthMm < 0) throw Error('Invalid mass length on '+seg.id);
  const lenM = lengthMm / 1000;
  const steelKg = explicit ?? (rate!=null?rate*lenM:area * 1e-6 * lenM * density);
  const fluidKg = bore * 1e-6 * lenM * fluidDensity;
  // Constant radial thickness: cross-sectional annular area is linear in OD.
  // Its axial mean is exact for a linearly tapered concentric annulus.
  const insArea = Math.PI * insMm * (meanOd + insMm);
  const insKg = insMm > 0 ? insArea * 1e-6 * lenM * insDensity : 0;
  let massVariationKg=[0,0];
  if(String(seg.type).toUpperCase()==='REDUCER'){
    const end=circularSection({od:meta.outletOdMm,wall:meta.outletWallMm});
    const profile=t=>{const od=nom.od+(end.od-nom.od)*t,id=nom.id+(end.id-nom.id)*t;
      const dry=explicit!=null||rate!=null?steelKg:Math.PI/4*(od-id)*(od+id)*1e-6*lenM*density;
      return dry+Math.PI/4*id*id*1e-6*lenM*fluidDensity+Math.PI*insMm*(od+insMm)*1e-6*lenM*insDensity;};
    massVariationKg=quadraticVariation(profile(0),profile(.5),profile(1));
  }
  const dryMassKnown=meta.dryMassUnavailable!==true&&(explicit!=null||rate!=null||inputBasis.density.value!==null);
  const inputIssues=massInputIssues(inputBasis,{explicitDry:explicit!=null||rate!=null});
  if(inputBasis.density.basis==='PROJECT_SCREENING')inputIssues.push('DRY_DENSITY_ASSUMED');
  if(!dryMassKnown&&!inputIssues.includes('DRY_DENSITY_UNKNOWN'))inputIssues.push('DRY_DENSITY_UNKNOWN');
  const screening=inputBasis.density.basis==='PROJECT_SCREENING';
  return { inputBasis,inputIssues,dryMassKnown,knownDryKg:steelKg,massVariationKg,steelKg, fluidKg, insKg, totalKg: steelKg + fluidKg + insKg,massKgPerM:rate??null,basis:screening?'GEOMETRIC_SCREENING_ESTIMATE':meta.massBasis==='UNAVAILABLE'?'GEOMETRIC_ESTIMATE':meta.massBasis??(explicit!=null?'USER_OVERRIDE':'GEOMETRIC_ESTIMATE'),sourceStatus:meta.massBasis==='UNAVAILABLE'?'UNAVAILABLE':null,source:meta.massSource??(screening?inputBasis.density.source:null),catalogRowId:meta.catalogRowId??null,sourceRow:meta.massSourceRow??null,weightKey:meta.massWeightKey??null };
}
