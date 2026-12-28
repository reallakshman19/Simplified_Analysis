// Persist a reviewed group blank-fill as a separately named UXML variant and
// a source-bound replay draft. Neither modifies the archived original model.
import {fromUxmlXml,escapeUxmlAttribute as escapeXml,unescapeUxmlAttribute as unescapeXml} from '../../core/pcd/pcdApi.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {preparePtsNativeProjectCases} from './ptsNativeProjectCases.js';
import {localSolidInputHash as digest} from './ptsNativeLocalSolidReview.js';
const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x,same=(a,b)=>JSON.stringify(sort(a))===JSON.stringify(sort(b)),need=(q,m)=>{if(!q)throw Error(m);},hold=message=>({status:'NOT_QUALIFIED',message,engineeringQualified:false});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
export function writeNativeCaseVariant(rawText,caseInputs){
  // Preserve original writer's raw header/geometry and every non-Adapter byte.
  // The generic PCD parser inserts a generated creation timestamp on import;
  // reserializing the normalized graph would make the variant nondeterministic.
  const matches=[...rawText.matchAll(/<Adapter data="([^"]*)"\s*\/>/g)];need(matches.length===1,'Exact original native Adapter record required.');
  const hit=matches[0],adapter=JSON.parse(unescapeXml(hit[1]));need(adapter?.kind==='ISO3D_ROUNDTRIP_ADAPTER'&&adapter?.isoDocState,'Original native case profile unavailable');adapter.isoDocState.caseInputs=structuredClone(caseInputs);
  const offset=hit.index+'<Adapter data="'.length,xml=rawText.slice(0,offset)+escapeXml(JSON.stringify(adapter))+rawText.slice(offset+hit[1].length),opened=fromUxmlXml(xml),expected=structuredClone(fromUxmlXml(rawText).adapter);expected.isoDocState.caseInputs=structuredClone(caseInputs);need(same(opened.adapter,expected),'Variant UXML re-open did not preserve exact intended case data');
  const originalImport=prepareSourceImport('uxml',rawText),variantImport=prepareSourceImport('uxml',xml);need(same(originalImport.nodes,variantImport.nodes)&&same(originalImport.segments,variantImport.segments)&&same(originalImport.sourceModel.records,variantImport.sourceModel.records)&&same(originalImport.sourceModel.sourceSupports,variantImport.sourceModel.sourceSupports),'Variant changed original physical source evidence');
  return xml;
}
export async function buildNativeOpe2Variant(state,request,settings=null){
 try{
  const p=preparePtsNativeProjectCases(state,{confirmed:true,reviewedFlexibleSource:true,ope2Group:request},settings);need(p.status==='READY',p.message??'Current reviewed OPE2 group required');
  const sourceSha256=await hash(p.rawText),xml=writeNativeCaseVariant(p.rawText,p.groupReview.profile);
  const draft={schema:'sa-pts-ope2-group-draft/v1',sourceSha256,variantSha256:await hash(xml),groupRequest:structuredClone(request),ledgerSha256:await digest(p.groupReview),nativeInputSha256:await digest(p.request),engineeringQualified:false};
  return {status:'READY',draft,xml,groupReview:p.groupReview,snapshot:p.snapshot,rawText:p.rawText,engineeringQualified:false};
 }catch(e){return hold(e.message);}
}
export async function restoreNativeOpe2VariantDraft(state,draft,settings=null){
 try{
  need(draft&&Object.keys(draft).length===7&&draft.schema==='sa-pts-ope2-group-draft/v1'&&draft.engineeringQualified===false&&['sourceSha256','variantSha256','ledgerSha256','nativeInputSha256'].every(k=>/^[a-f0-9]{64}$/.test(draft[k])),'Invalid or unsupported reviewed OPE2 draft');
  const b=await buildNativeOpe2Variant(state,draft.groupRequest,settings);need(b.status==='READY',b.message);need(same(b.draft,draft),'Draft source, reviewed ledger or native case inputs do not match current source');
  return b;
 }catch(e){return hold(e.message);}
}
