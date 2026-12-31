import { resolveSourceProperty } from './solvers/engine/props/engineeringData.js';
import { ISO_PROCESS_DEFAULTS } from './isoProcessDefaults.js';

export const ISO_EXP_BASIS = '1.25 × (Sc + Sh)';
export const ISO_CASE_ALLOWABLE_FIELDS = ['coldAllowableMPa','hotAllowableMPa','hot2AllowableMPa'];
const positive = value => Number.isFinite(value) && value>0;

export function resolveIsoSc(seg,registry,coldTemperature) {
  const m=seg.meta??{};
  const temperatureF=coldTemperature??(Number.isFinite(m.tInstall)?m.tInstall:ISO_PROCESS_DEFAULTS.tInstall);
  if (positive(m.coldAllowableMPa)) {
    const reference=m.caseAllowableSource?.trim();
    const sourced=reference && reference!==ISO_PROCESS_DEFAULTS.caseAllowableSource;
    return {value:m.coldAllowableMPa,basis:'USER_ENTERED',temperatureF,source:reference??null,
      warning:sourced?null:'Sc was entered without an engineering source reference.'};
  }
  const selected=m.scMaterialId && m.scMaterialBasis===(m.originalMaterial??seg.material??null) ? m.scMaterialId : seg.material;
  const matched=resolveSourceProperty(registry,selected,'basicAllowable',temperatureF,
    m.pipe?.wall_mm??seg.thickness,{type:seg.type,odMm:m.pipe?.od_mm??seg.diameter});
  if (positive(matched?.value) && matched.source.accessBasis!=='REPOSITORY_UNRECONCILED' &&
      (!m.codeEdition || matched.codeEdition===m.codeEdition)) {
    return {...matched,basis:'MAPPED',...(matched.source.provisional?{warning:'Material library code edition is not identified; verify against the applicable project code.'}:{})};
  }
  return {value:null,basis:'UNASSESSED',temperatureF,
    warning:'Sc unavailable. Set installation temperature and match a sourced material, or enter Sc with a reference.'};
}

export function resolveIsoScreeningSc(seg,registry,coldTemperature) {
  const sc = resolveIsoSc(seg,registry,coldTemperature);
  if((seg.meta?.bundledMaterialId||seg.meta?.bundledMaterialUnavailable) && sc.value==null)return sc;
  return sc.value==null ? {...sc,value:ISO_PROCESS_DEFAULTS.coldAllowableMPa,basis:'PROJECT_DEFAULT',
    source:ISO_PROCESS_DEFAULTS.caseAllowableSource,warning:'Sc uses the 137 MPa project screening default. Confirm the material allowable.'} : sc;
}

export function isoCaseAllowables(segments,registry,caseId,profile) {
  return Object.fromEntries(segments.map(seg=>{
    const op2=['OPE2','SUS2','EXP2','EXP12'].includes(caseId);
    const sc=resolveIsoScreeningSc(seg,registry,op2?(profile?.memberOverrides?.[seg.id]?.tInstall??profile?.tInstall):null), m=seg.meta??{};
    const hot=op2?m.hot2AllowableMPa:m.hotAllowableMPa;
    const temperatureF=(op2?(profile?.memberOverrides?.[seg.id]?.tOperate??profile?.tOperate):null)??m.tOperate;
    const selected=m.scMaterialId && m.scMaterialBasis===(m.originalMaterial??seg.material??null)?m.scMaterialId:seg.material;
    const mapped=resolveSourceProperty(registry,selected,'basicAllowable',temperatureF,m.pipe?.wall_mm??seg.thickness,{type:seg.type,odMm:m.pipe?.od_mm??seg.diameter});
    const validMapped=positive(mapped?.value)&&mapped.source.accessBasis!=='REPOSITORY_UNRECONCILED'&&(!m.codeEdition||mapped.codeEdition===m.codeEdition);
    const sh=positive(hot)?{value:hot,basis:'USER_ENTERED',source:m.caseAllowableSource??null}
      : validMapped?{...mapped,basis:'MAPPED'}:(m.bundledMaterialId||m.bundledMaterialUnavailable)?{value:null,basis:'UNASSESSED'}
      : {value:sc.value,basis:sc.value==null?'UNASSESSED':'SC_FALLBACK'};
    const range=caseId.startsWith('EXP');
    const warnings=[];
    let value=sh.value, equation=null;
    if (sh.basis==='SC_FALLBACK') warnings.push('Sh assumed equal to Sc. Enter the hot allowable.');
    if(sh.basis==='UNASSESSED') warnings.push('Hot allowable is unavailable at this operating temperature. Enter a sourced Sh.');
    if(sh.basis==='MAPPED'&&sh.source.provisional) warnings.push('Mapped Sh is provisional; source code edition unspecified.');
    if ((range || !positive(hot)) && sc.warning) warnings.push(sc.warning);
    if (range) {
      equation=ISO_EXP_BASIS;
      value=positive(sc.value)&&positive(sh.value)?1.25*(sc.value+sh.value):null;
    }
    if (positive(hot) && (!sh.source || sh.source.trim()===ISO_PROCESS_DEFAULTS.caseAllowableSource)) warnings.push('Sh was entered without an engineering source reference.');
    return [seg.id,{value,sc,sh,equation,warnings,
      provisional:value!=null && warnings.length>0}];
  }));
}
