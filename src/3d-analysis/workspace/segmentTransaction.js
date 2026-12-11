import {changedBatchPatch,mergeBatchPatch} from './batchDraft.js';
const sectionKeys=['od_in','wt_in','corrosionAllowance_in','millTolerance_pct'];
// Plan one atomic state update. The caller supplies the existing native section/material functions.
// Keep legacy shared-material behavior, but never replace a valid modulus with an unresolved value.
export function segmentTransaction(state,segIds,updates,engineeringBatch,{fittingDataForSegment,getMaterialProperties,computeAllowableSa}){
 const {segments,fittingData,params}=state,ids=[...new Set(Array.isArray(segIds)?segIds:[segIds])];
 const nextSegments=[...segments],nextFitting={...fittingData},index=new Map(),ambiguous=new Set();
 segments.forEach((s,i)=>{if(index.has(s.id))ambiguous.add(s.id);else index.set(s.id,i);});
 let changedCount=0,materialMember=null;const warnings=[];
 for(const id of ids){
  if(ambiguous.has(id)){warnings.push(`${id}: duplicate member identity; no edit applied.`);continue;}
  if(!index.has(id))continue;
  const i=index.get(id),before=segments[i],actual=engineeringBatch?changedBatchPatch(before,updates):updates;
  if(!Object.keys(actual).length)continue;
  const edited={...before,...(engineeringBatch?mergeBatchPatch(before,actual):actual)};
  nextSegments[i]=edited;changedCount++;
  if(actual.material&&!materialMember)materialMember=edited;
  if(sectionKeys.some(k=>actual[k]!==undefined)){
   edited.od_mm=edited.od_in==null?null:edited.od_in*25.4;
   edited.wall_mm=edited.wt_in==null?null:edited.wt_in*25.4;
   edited.pipe={...edited.pipe,od_mm:edited.od_mm,wall_mm:edited.wall_mm};
   edited.pipeSectionSource='manual-3d-segment-properties';
   const data=fittingDataForSegment(edited,params);
   if(data)nextFitting[id]=data;else delete nextFitting[id];
  }
 }
 if(!changedCount)return {patch:null,changedCount,warnings};
 let nextParams=params;
 if(materialMember){
  const props=getMaterialProperties(updates.material,(params.designTemp_F-32)*5/9,materialMember.od_in*25.4,materialMember.wt_in*25.4);
  const modulus=Number(props?.E),alpha=Number(props?.alpha);
  if(Number.isFinite(modulus)&&modulus>0&&Number.isFinite(alpha)){
   nextParams={...params,E_psi:modulus/.00689476,alpha_in_in_F:alpha/1.8,Sa_psi:computeAllowableSa(params.f,params.Sc_psi,params.Sh_psi)};
  }else warnings.push(`Material ${updates.material}: shared modulus/expansion could not be resolved; previous basis retained. Review solver material settings.`);
 }
 return {patch:{segments:nextSegments,fittingData:nextFitting,...(nextParams!==params?{params:nextParams}:{})},changedCount,warnings};
}
