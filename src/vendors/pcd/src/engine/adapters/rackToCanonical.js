import {rackEndPreset,applyRackEnd} from '../rack/supportOwnership.js';
import { MM_PER_FT } from '../units.js';
import { resolveRackLineSection } from '../props/catalogBridge.js';
import { resolveMaterialProperties } from '../props/materialProps.js';

import {supportPreset,SUPPORT_PRESETS} from '../frame/supportPresets.js';

export function projectRackLineToCanonical(line = {}, opts = {}) {
  const g = opts.globalSettings || {};
  const bay = opts.bay || { id: 'B1', spanFt: g.anchorDistanceFt ?? 200, centerFraction: 0.5, startMm: 0 };
  const assets = opts.assets || {};
  const pipe=resolveRackLineSection(line,assets);
  if (pipe.missing) return null;

  const materialOptions={
    rangePolicy: line.materialRangePolicy ?? g.materialRangePolicy,
    allowFamilyScreening:line.allowFamilyScreening??g.allowFamilyScreening,
    materialCurves: line.materialCurves ?? g.materialCurves?.[line.material],
    modulusPsi: line.modulusPsi ?? line.materialProps?.modulusPsi,
    expansionInPer100ft: line.expansionInPer100ft ?? line.materialProps?.expansionInPer100ft,
  };
  const mat=resolveMaterialProperties(line.material||'Carbon Steel',line.tOperate??70,line.tInstall??g.tInstall??70,materialOptions);

  const startMm = Number(bay.startMm || 0);
  const spanMm = Number(bay.spanFt ?? g.anchorDistanceFt ?? 200) * MM_PER_FT;
  const centerMm = startMm + spanMm * Number(bay.centerFraction ?? 0.5);
  const baseX = Number(opts.x_mm ?? line.spacing_override ?? 0);
  const elevZ = Number(opts.y_mm ?? 4600);
  const tier = Number(line.tier || 1);

  const wMm = Number(opts.widthMm ?? (Number(line.loopOverrides?.W_ft ?? opts.defaultW_ft ?? 10) * MM_PER_FT));
  const dirSign = line.loopDir === 'South' ? 1 : -1;
  const hMm = dirSign * Number(opts.heightMm ?? (Number(line.loopOverrides?.H_ft ?? opts.defaultH_ft ?? 10) * MM_PER_FT));

  const x1 = centerMm - wMm / 2;
  const x2 = centerMm + wMm / 2;
  const apexY = baseX + hMm;
  const leftSup = startMm + Math.min(spanMm * 0.1, Math.max(500, (x1 - startMm) / 2));
  const rightSup = startMm + spanMm - Math.min(spanMm * 0.1, Math.max(500, (startMm + spanMm - x2) / 2));

  let rawPts = Math.abs(hMm) >= 1
    ? [
      [startMm, baseX, 'ANCHOR', `A-${Math.round(startMm)}`],
      [leftSup, baseX, 'SUPPORT', `S-${Math.round(leftSup)}`],
      [x1, baseX, 'FREE', null],
      [x1, apexY, 'FREE', null],
      [x2, apexY, 'FREE', null],
      [x2, baseX, 'FREE', null],
      [rightSup, baseX, 'SUPPORT', `S-${Math.round(rightSup)}`],
      [startMm + spanMm, baseX, 'ANCHOR', `A-${Math.round(startMm + spanMm)}`],
    ]
    : [
      [startMm, baseX, 'ANCHOR', `A-${Math.round(startMm)}`],
      [leftSup, baseX, 'SUPPORT', `S-${Math.round(leftSup)}`],
      [rightSup, baseX, 'SUPPORT', `S-${Math.round(rightSup)}`],
      [startMm + spanMm, baseX, 'ANCHOR', `A-${Math.round(startMm + spanMm)}`],
    ];
  const warnings=[];
  const stations=bay.supportStationsFt??g.supportStationsFt;
  if(Array.isArray(stations)){
    rawPts=rawPts.filter(p=>p[2]!=='SUPPORT');
    const valid=[];
    for(const v of stations){
      if(!Number.isFinite(v)||v<=0||v*MM_PER_FT>=spanMm){warnings.push('Support station '+v+' ft is outside the open bay interval; not applied.');continue;}
      const x=startMm+v*MM_PER_FT;
      if(!valid.some(s=>Math.abs(s-x)<1e-6))valid.push(x);
    }
    for(const x of valid.sort((a,b)=>a-b)){
      const tag='S-'+Number(x.toFixed(6));
      const at=rawPts.findIndex(p=>Math.abs(p[0]-x)<1e-6&&Math.abs(p[1]-baseX)<1e-6);
      if(at>=0){rawPts[at]=[x,baseX,'SUPPORT',tag];continue;}
      const i=rawPts.findIndex((p,i)=>i>0&&Math.abs(p[1]-baseX)<1e-6&&Math.abs(rawPts[i-1][1]-baseX)<1e-6&&x>rawPts[i-1][0]&&x<p[0]);
      if(i<0){warnings.push('Support station '+((x-startMm)/MM_PER_FT)+' ft does not intersect the baseline pipe route; not applied.');continue;}
      rawPts.splice(i,0,[x,baseX,'SUPPORT',tag]);
    }
  }else warnings.push('Legacy generated support positions; supply actual bay support stations for physical rack load schedules.');
  const pts = rawPts.filter((p, i) => i === 0 || Math.hypot(p[0] - rawPts[i - 1][0], p[1] - rawPts[i - 1][1]) >= 1e-3);

  const props = {
    ...(line.useCatalogPipeWeight??g.useCatalogPipeWeight?{catalogRowId:pipe.sourceId??pipe.catalog.sourceId??'PIPE|UNAVAILABLE',catalogWeightKey:'weightKgPerM'}:{}),
    pipeSectionSource:pipe.sourceId,pipeSectionBasis:pipe.sectionBasis,
    od_mm: pipe.odMm,
    wall_mm: pipe.wallMm,
    corrosionMm: line.corrosionMm ?? 0,
    millTolerance: line.millTolerance ?? 0,
    thermalStrain: mat.thermalStrain,thermalDerived:true,materialOptions,tOperate:line.tOperate??70,tInstall:line.tInstall??g.tInstall??70,
    materialBasis: mat.basis,
    materialWarnings: mat.warnings,
    modulusMPa: mat.E_MPa,
    fluidDensityKgM3: line.fluidDensityKgM3 ?? g.fluidDensityKgM3,
    densityKgM3: line.densityKgM3 ?? g.densityKgM3,
    insulationMm: line.insulationThk,
    insulationDensityKgM3: line.insulationDensityKgM3 ?? g.insulationDensityKgM3,
  };

  const prefix = `${line.id}-${bay.id || 'B1'}`;
  let nodes = pts.map(([x, y, restraint, tag], i) => ({
    id: `${prefix}-N${i}`,
    x,
    y,
    z: elevZ,
    restraint,
    meta: {
      ...(tag ? { sketcherSupport: { restraint: supportPreset(restraint==='ANCHOR'?'ANCHOR':SUPPORT_PRESETS.includes(line.supportPreset??g.supportPreset)?(line.supportPreset??g.supportPreset):'VERTICAL'), supportTag: tag }, rackGroup: `${tag}-T${tier}` } : {}),
      sketcherType: restraint.toLowerCase(),
    },
  }));

  const ends=['start','end'];for(const [i,end] of ends.entries()){const spec=rackEndPreset(line,bay,g,end);if(spec.invalid)warnings.push('Unrecognized '+end+' support preset; legacy anchor retained.');const n=i===0?0:nodes.length-1;nodes[n]=applyRackEnd(nodes[n],spec,tier);}
  const contact=line.supportContact??g.supportContact;
  if(contact?.enabled===true)for(const n of nodes)if(n.restraint==='SUPPORT'){
    n.meta.sketcherSupport.restraint={};
    n.meta.contacts=[{axis:'z',sign:1,gapMm:contact.gapMm??0,frictionCoefficient:contact.frictionCoefficient??0}];
  }
  const segments = [];
  for (let i = 1; i < nodes.length; i += 1) {
    segments.push({
      id: `${prefix}-S${i}`,
      startNodeId: nodes[i - 1].id,
      endNodeId: nodes[i].id,
      type: 'PIPE',
      material: line.material ?? mat.materialKey,
      diameter: pipe.odMm,
      thickness: pipe.wallMm,
      meta: { ...props },
    });
  }

  return { unit: 'mm', nodes, segments, baySpanMm: spanMm, startMm, endMm: startMm + spanMm,warnings };
}
