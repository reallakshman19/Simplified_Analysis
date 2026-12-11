import { settingsFor } from '../frame/loadCases.js';
import { NMM_PER_INLBF, N_PER_LBF, PSI_TO_MPA, UNIT_CONTRACTS } from '../units.js';
import { resolveFlangePressureBasis } from '../props/catalogBridge.js';
import { solveSpatialFrameKernel } from '../frame/solveSpatialFrame.js';
import { combineWrenches, fromFrameReaction, toNozzleLoads } from './wrench3d.js';
import { fromFrameMemberEnd } from './memberEndWrench.js';
import { flangeScreen, mistShell, vendorInteraction } from './nozzleEval.js';

export function solveEquipmentProjectKernel({ geometry, project = {}, assets = {}, solvedFrames = {} } = {}) {
  const frames = Object.assign(Object.create(null),solvedFrames);
  const connections = Object.create(null);
  const warnings = [];
  const baseSettings = { componentRows:assets.componentRows??[],...(project.frameSettings || {}) };

  for (const c of (project.frameCases || [])) {
    if (!c?.id || Object.hasOwn(frames, c.id)) {
      warnings.push('Duplicate or missing frame case ID.');
      continue;
    }
    try{frames[c.id] = solveSpatialFrameKernel(geometry,settingsFor(baseSettings,c));
      warnings.push(...(frames[c.id].warnings ?? []).map(message => `${c.id}: ${message}`));}
    catch(e){frames[c.id]={status:'UNDEFINED',warnings:[e.message]};warnings.push(c.id+': '+e.message);}
  }

  for (const conn of (project.connections || [])) {
    if (!conn?.id || Object.hasOwn(connections, conn.id)) {
      warnings.push('Duplicate or missing equipment connection ID.');
      continue;
    }
    const records = Object.create(null);
    connections[conn.id] = { id: conn.id, nodeId: conn.nodeId, records };
    for (const combo of (conn.combinations || [])) {
      try {
        if (!combo?.id || Object.hasOwn(records, combo.id)) throw new Error('Duplicate or missing combination ID.');
        const point = conn.pointMm;
        for(const t of combo.terms??[]){if(t.frameCase&&(t.factor??1)!==0&&frames[t.frameCase]?.results?.contact?.converged===false)throw Error(t.frameCase+': nonconverged contact iterate cannot represent the requested full-case equipment load; partial frame remains available.');}
        const terms = (combo.terms || []).map((t) => ({
          factor: t.factor ?? 1,
          wrench: t.frameCase ? ((conn.loadSource==='MEMBER_END'||conn.memberId)?fromFrameMemberEnd(frames[t.frameCase],geometry,conn.memberId,conn.end??conn.memberEnd):fromFrameReaction(frames[t.frameCase], geometry, conn.nodeId)) : t.wrench,
        }));
        const nonlinear=(combo.terms??[]).filter(t=>t.frameCase&&frames[t.frameCase]?.results?.contact?.records?.length);
        const nonlinearCombination=nonlinear.length>0&&(combo.terms??[]).length>1&&combo.mode!=='STATE_RANGE';
        if(nonlinearCombination)warnings.push(conn.id+'/'+combo.id+': arithmetic combination of independently solved contact states is not a static equilibrium load case.');
        const wrench = combineWrenches(terms, point);
        const local = toNozzleLoads(wrench, point, conn.orientation);
        const vendor = vendorInteraction(local, combo.allowables??conn.allowables, combo.interactionMethod ?? conn.interactionMethod ?? 'max');
        const imp = { F_r: local.F_r / N_PER_LBF, M_l: local.M_l / NMM_PER_INLBF, M_c: local.M_c / NMM_PER_INLBF };
        const sh = conn.shell;
        const mist = sh ? mistShell({
          R: sh.radiusMm / 25.4, T: sh.wallMm / 25.4, r: sh.nozzleRadiusMm / 25.4,
          f: sh.designStressMPa / PSI_TO_MPA, ...imp, coefficients: sh.coefficients,
        }) : null;
        const fs = conn.flange;
        const basis = fs ? resolveFlangePressureBasis({ ...fs, ...combo.flange }, assets) : null;
        warnings.push(...(basis?.warnings ?? []).map(message => `${conn.id}/${combo.id}: ${message}`));
        const flange = fs ? flangeScreen({
          ...imp,
          G: basis.gasketGIn,
          P_R: basis.ratingPsi,
          P_D: (combo.flange?.designPressureMPa ?? fs.designPressureMPa ?? 0) / PSI_TO_MPA,
          F_M: combo.flange?.F_M ?? fs.F_M ?? 1,
          axialCoefficient: fs.axialCoefficient ?? 4,
          momentCoefficient: fs.momentCoefficient ?? 16,
        }) : null;
        const checks = {
          vendor: { status: vendor.status, missing: vendor.missing },
          shell: { status: mist?.status ?? 'NOT_APPLICABLE' },
          flange: { status: flange?.legacyStatus ?? 'NOT_APPLICABLE', ratingSource: basis?.ratingSource, gasketSource: basis?.gasketSource },
          equivalentPressure: { status: flange?.equivalentPressureStatus ?? 'NOT_APPLICABLE' },
        };
        const incomplete = Object.entries(checks)
          .filter(([, ck]) => ['UNDEFINED', 'PARTIAL'].includes(ck.status) || (ck.missing?.length ?? 0) > 0)
          .map(([k]) => k);
        if(project.requireAllowableSource&&!String(conn.allowableSource??'').trim())incomplete.push('ALLOWABLE_SOURCE');
        if(nonlinearCombination)incomplete.push('NONLINEAR_STATE_COMBINATION');
        if((combo.terms??[]).some(t=>t.frameCase&&frames[t.frameCase]?.status!=='CALCULATED'))incomplete.push('PARTIAL_FRAME_SOURCE');
        const anyExceed = vendor.status === 'EXCEEDS' || mist?.status === 'EXCEEDS' || flange?.legacyStatus === 'EXCEEDS' || flange?.equivalentPressureStatus === 'EXCEEDS';
        records[combo.id] = {
          id: combo.id,
          status: anyExceed ? 'FAILED' : incomplete.length ? 'PARTIAL' : 'CALCULATED',
          checks, incomplete, wrench, local, vendor, mist, flange, flangeBasis: basis,allowableSource:combo.allowableSource??conn.allowableSource??null,interactionMethod:combo.interactionMethod??conn.interactionMethod??'max',combinationMode:combo.mode??'SIGNED_COMBINATION',
        };
      } catch (err) {
        if (combo?.id && !Object.hasOwn(records, combo.id)) {
          records[combo.id] = { id: combo.id, status: 'UNDEFINED', diagnostic: err.message };
        }
        warnings.push(`${conn.id}/${combo?.id ?? '?'}: ${err.message}`);
      }
    }
  }

  const all = Object.values(connections).flatMap((c) => Object.values(c.records));
  const status = !all.length ? 'UNDEFINED'
    : all.some((r) => r.status === 'FAILED') ? 'FAILED'
      : all.every((r) => r.status === 'CALCULATED') ? 'CALCULATED'
        : all.some((r) => r.status === 'CALCULATED' || r.status === 'PARTIAL') ? 'PARTIAL' : 'UNDEFINED';

  return {
    methodId: 'EQUIPMENT_LOAD_SCREENING',
    engineeringLevel: 'SCREENING',
    unitSystem: UNIT_CONTRACTS.METRIC_FRAME,
    status,
    formulaIds: ['WRENCH_TRANSFER_3D', 'NOZZLE_BASIS_ROTATION', 'MIST_SHELL_SHAKEDOWN', 'KOVES_EQUIVALENT_PRESSURE'],
    warnings,
    results: { frames, connections },
  };
}
