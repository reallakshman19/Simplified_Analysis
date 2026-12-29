// Source records are evidence, never solver assignments. Reparse retained raw
// UXML/PCF rather than treating cached projected support rows as authority.
import {CII14_REVIEW_HOLD} from '../../core/geometry/adapters/cii14GeometryReview.js';
import {PTS_NATIVE_PROJECT_HOLD} from '../../core/geometry/adapters/uxmlPtsNativeProject.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {liveSupportCustody} from './liveSupportCustody.js';

const cache=new Map();
const sourceMeta=n=>n?.rawProperties?.sketcherSourceMeta??n?.meta??{};
const stable=v=>JSON.stringify(v,(_key,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const keyOf=n=>JSON.stringify(n?.pos??null);
function recordRows(nodes){
 const out=new Map();
 for(const [id,n] of Object.entries(nodes??{})){
  const m=sourceMeta(n);
  for(const [kind,rs] of [['uxml',m.uxmlSupportRecords??[]],['pcf',m.sourceSupportEvidence??[]]]){
   for(const r of Array.isArray(rs)?rs:[]){const key=r?.componentId??r?.recordId;if(!key)continue;
    if(!out.has(key))out.set(key,[]);
    out.get(key).push({id,kind,basis:stable(r),pos:keyOf(n)});
   }
  }
 }
 return out;
}
function rawProjection(source,verticalAxis){
 if(!['uxml','pcf'].includes(source?.format))return null;
 if(typeof source.rawText!=='string'||!source.rawText.trim())throw Error('Retained original source text is missing.');
 const axis=source.appliedOrientation?.projectUpAxis??verticalAxis;
 const orientation=source.appliedOrientation??null;
 const key=JSON.stringify([source.format,source.rawText,axis,orientation]);
 if(cache.has(key))return cache.get(key);
 const parsed=prepareSourceImport(source.format,source.rawText,{verticalAxis:axis,orientation});
 const cornerShoeIds=new Set();
 for(const n of Object.values(parsed.nodes??{}))if(n.meta?.uxmlElbows?.length)for(const r of n.meta.uxmlSupportRecords??[])if(parsed.sourceModel?.sourceSupports?.some(x=>x.componentId===r.componentId&&String(x.supportKind).toUpperCase()==='SHOE'))cornerShoeIds.add(r.componentId);
 const result={cii14GeometryReview:parsed.sourceModel?.cii14GeometryReview??null,ptsNativeProject:parsed.sourceModel?.ptsNativeProject===true,cornerShoeIds,records:new Map((parsed.sourceModel?.records??[]).map(r=>[r.id,r])),rows:recordRows(parsed.nodes),supports:parsed.sourceModel?.sourceSupports??[],legacyCiiProjection:parsed.sourceModel?.legacyCiiProjection??null,legacyCiiUnrepresented:parsed.sourceModel?.legacyCiiUnrepresented??[]};
 cache.set(key,result);if(cache.size>3)cache.delete(cache.keys().next().value);
 return result;
}

// A CII bend-end support may move only to its explicit physical far tangent.
// This establishes geometric custody, never a mechanical restraint assignment.
function reviewedCiiFarTangent(raw,source,state,recordId,original,hit){
 if(!raw?.cii14GeometryReview||original.id!==hit.id)return false;
 const node=state.nodes[hit.id],meta=sourceMeta(node),m=meta.ciiReviewedFarTangent;
 const r=(source.cii14GeometryReview?.fittingReviews??[]).find(x=>x.recordId===m?.recordId&&x.relocatedSupport?.nodeId===hit.id);
 const move=r?.relocatedSupport,owner=raw.records.get(r?.recordId),support=raw.records.get(recordId);
 const station=String(owner?.raw?.rawAttributes?.['CII-TO-NODE']??''),nativeStation=String(support?.raw?.rawAttributes?.['CII-NODE']??'');
 if(!move||!station||station!==nativeStation||station!==move.station||station!==String(meta.sourceNodeId)||stable(move.originalCorner)!==original.pos||stable(move.farTangent)!==hit.pos||stable(m.originalCorner)!==original.pos||stable(r.tangentPorts?.[1])!==hit.pos)return false;
 if(!raw.cii14GeometryReview.sourceIssues?.some(x=>x.code==='CII_UXML_RESTRAINT_AT_BEND_CORNER'&&String(x.message??'').match(/bend(?:s)? (?:ends|end) at:\s*([0-9,\s]+)/i)?.[1].split(/[,\s]+/).includes(station)))return false;
 const arc=(state.segments??[]).filter(s=>s.properties?.sourceRecordId===r.recordId&&s.properties?.type==='ELBOW'&&s.endNode===hit.id&&stable(s.properties?.sourceElbowArc?.departure)===hit.pos);
 return arc.length===1;
}

// A connected selection may deliberately exclude genuinely independent
// source groups. Use both live station owners and source branch membership;
// never use proximity to imply a connection or reclaim an orphan.
export function sourceCustodyAuthority(state,nodes,segments,scope,verticalAxis){
 const source=state.sourceModel,holds=[],expected=[];
 if(!source)return {holds,expected};
 const live=recordRows(state.nodes),selected=recordRows(nodes);
 const branches=new Set(segments.map(s=>s.properties?.sourceBranchId??s.rawProperties?.sourceBranchId).filter(Boolean));
 const currentRecords=new Map((source.records??[]).map(r=>[r.id,r]));
 const inScope=(id,rawRecord,original)=>scope==='FULL_MODEL'||selected.has(id)||original?.some(r=>Object.hasOwn(nodes,r.id))||branches.has(rawRecord?.branchId)||branches.has(currentRecords.get(id)?.branchId);
 try{
  const raw=rawProjection(source,verticalAxis);
  if(raw){
   if(raw.cii14GeometryReview)holds.push(CII14_REVIEW_HOLD);
   if(raw.ptsNativeProject)holds.push(PTS_NATIVE_PROJECT_HOLD);
   if(raw.legacyCiiProjection||raw.legacyCiiUnrepresented.length)holds.push('Original source contains legacy CII rigid bodies; body kinematics and material authority remain unqualified.');
   const shoeIndex=rows=>{const m=new Map();for(const x of rows)if(String(x.supportKind).toUpperCase()==='SHOE'){const a=m.get(x.componentId)??[];a.push(x);m.set(x.componentId,a);}return m;};
   const rawShoeIndex=shoeIndex(raw.supports),currentShoeIndex=shoeIndex(source.sourceSupports??[]);
   for(const [id,r] of raw.records){
    if(r.type!=='SUPPORT'&&!r.restraintEvidence)continue;
    const originals=raw.rows.get(id)??[];
    if(!inScope(id,r,originals))continue;
    const current=currentRecords.get(id),hits=live.get(id)??[];
    if(source.shoeFaceReviews?.[id]||live.get(id)?.some(x=>sourceMeta(state.nodes[x.id]).reviewedShoeFaces))holds.push(id+': Signed source SHOE contact inputs are review-only; no native directional mechanics authority.');
    if(raw.cornerShoeIds.has(id))holds.push(id+': Original source SHOE corner arm and bend mechanics remain unqualified.');
    const rawShoes=rawShoeIndex.get(id)??[];
    const currentShoes=currentShoeIndex.get(id)??[];
    if((rawShoes.length||currentShoes.length)&&stable(rawShoes)!==stable(currentShoes)){holds.push(id+': source SHOE hardware or station record differs from original source.');continue;}
    if(!current||stable(current.restraintEvidence)!==stable(r.restraintEvidence)){
     holds.push(id+': retained source support record differs from original source. Review source custody.');continue;
    }
    // Keep every declared row exactly; a source position may be explicitly
    // reattached in Sketcher, but not silently converted into another law.
    if(originals.length&&(hits.length!==1||originals.length!==1||hits[0].basis!==originals[0].basis)){
     holds.push(id+': original source support law is missing, duplicated or differs in the editable model. Review source custody.');continue;
    }
    if(originals.length&&hits.length===1&&Object.hasOwn(nodes,hits[0].id)){
     const original=originals[0],hit=hits[0],attach=sourceMeta(state.nodes[hit.id]).sourceSupportAttachment;
     const reviewed=reviewedCiiFarTangent(raw,source,state,id,original,hit)||attach?.status==='USER_RECONCILED_PIPE_INTERIOR'&&stable(attach.originalPosition)===original.pos&&stable(attach.position)===hit.pos&&Number.isFinite(attach.distanceMm)&&Number.isFinite(attach.maximumDisplacementMm)&&attach.distanceMm<=attach.maximumDisplacementMm;
     if((original.id!==hit.id||original.pos!==hit.pos)&&!reviewed)
      holds.push(id+': source restraint station changed without a reviewed attachment. Review source custody.');
     expected.push({recordId:id,...hit});
    }
   }
  }
 }catch(e){holds.push('Source custody cannot be verified: '+e.message);}
 const custody=liveSupportCustody(state.nodes,state.segments,source);
 for(const r of custody){
  if(!inScope(r.recordId,currentRecords.get(r.recordId),live.get(r.recordId)))continue;
  if(r.status!=='CONNECTED'||!r.restraintAssigned)holds.push(r.recordId+': source support custody '+r.status+(r.restraintAssigned?'':' / restraint not assigned')+'. Review source before solving.');
 }
 return {holds:[...new Set(holds)],expected};
}

export function projectedCustodyHolds(nodes,witness){
 const rows=recordRows(nodes),holds=[];
 for(const record of witness?.expected??[]){
  const hits=rows.get(record.recordId)??[];
  if(hits.length!==1||hits[0].id!==record.id||hits[0].basis!==record.basis||hits[0].pos!==record.pos)
   holds.push(record.recordId+': source station or law differs from reviewed Sketcher handoff. Reopen source and resend.');
 }
 return holds;
}
