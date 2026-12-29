// Full explicit named case profile editor for the existing bounded native
// mechanical source bridge. Separate variant only; no source or default change.
import {fromUxmlXml} from '../../core/pcd/pcdApi.js';
import {preparePtsNativeProjectCases} from './ptsNativeProjectCases.js';
import {compilePtsNativeNamedCases} from './ptsNativeNamedCaseInputs.js';
import {writeNativeCaseVariant} from './ptsNativeOpe2VariantDraft.js';
import {localSolidInputHash as digest} from './ptsNativeLocalSolidReview.js';
const finite=Number.isFinite,plain=x=>x&&typeof x==='object'&&!Array.isArray(x),only=(x,keys)=>plain(x)&&Object.keys(x).every(k=>keys.includes(k)),need=(q,m)=>{if(!q)throw Error(m);},sort=x=>Array.isArray(x)?x.map(sort):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x,same=(a,b)=>JSON.stringify(sort(a))===JSON.stringify(sort(b)),hold=message=>({status:'NOT_QUALIFIED',message,engineeringQualified:false});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
export const CASE_PHYSICAL_FIELDS=['tOperate','tInstall','internalMPa','externalMPa','fluidDensityKgM3','insulationMm','insulationDensityKgM3','axialBasis'];
export const CASE_LOAD_FIELDS=['x','y','z','mx','my','mz'],CASE_MOVEMENT_FIELDS=['x','y','z','rx','ry','rz'];
const allowedAxial=['CLOSED_END_EXTENSION']; // only already-reviewed source closed-end mechanics
function physical(raw){need(only(raw,CASE_PHYSICAL_FIELDS),'Unsupported physical case field');const r={};for(const k of CASE_PHYSICAL_FIELDS.slice(0,-1)){const v=raw[k];if(v===undefined||v===null||v==='')continue;need(finite(v)&&(k.startsWith('t')?v>=-459.67:v>=0),'Invalid physical case value '+k);r[k]=v;}if(raw.axialBasis!==undefined&&raw.axialBasis!==''){need(allowedAxial.includes(raw.axialBasis),'Only explicit closed-end pressure basis in this reviewed variant');r.axialBasis=raw.axialBasis;}return r;}
export function normalizeNativeCaseProfile(input,geometry){
 need(only(input,['OPE2','hydrotest','operatingRange'])&&plain(input.OPE2)&&typeof input.OPE2.enabled==='boolean'&&typeof input.operatingRange==='boolean'&&plain(input.hydrotest),'Explicit OPE2, HYD and operating range required');
 const ids=new Set(geometry.segments.map(s=>s.id)),nodes=new Set(geometry.nodes.map(n=>n.id)),op=input.OPE2;
 need(only(op,['enabled','nodeOverrides','memberOverrides',...CASE_PHYSICAL_FIELDS]),'Unsupported OPE2 case field');const c=physical(Object.fromEntries(Object.entries(op).filter(([k])=>CASE_PHYSICAL_FIELDS.includes(k)))),no=op.nodeOverrides??{},mo=op.memberOverrides??{};
 need(plain(no)&&plain(mo),'Explicit node/member maps required');
 const no2=Object.fromEntries(Object.entries(no).map(([id,x])=>{need(nodes.has(id)&&only(x,['loads','movement']),'Unknown source node or unqualified restraint/stiffness override '+id);const r={};for(const [k,v] of Object.entries(x)){need(only(v,k==='loads'?CASE_LOAD_FIELDS:CASE_MOVEMENT_FIELDS)&&Object.values(v).every(finite),'Invalid signed source nodal '+k);if(Object.keys(v).length)r[k]={...v};}return [id,r];}).filter(([,v])=>Object.keys(v).length));
 const mo2=Object.fromEntries(Object.entries(mo).map(([id,x])=>{need(ids.has(id),'Unknown source member '+id);return [id,physical(x)];}));
 const {axialBasis,...common}=c,ope2={enabled:op.enabled,...common,nodeOverrides:no2,...(axialBasis?{axialBasis}:{}),...(op.memberOverrides!==undefined?{memberOverrides:mo2}:{})};
 need(op.enabled||!input.operatingRange,'Operating range requires enabled OPE2');
 const h=input.hydrotest;need(only(h,['fluidDensityKgM3','internalMPa','memberPressuresMPa']),'Unsupported hydrotest field');const hydro={};
 for(const k of ['fluidDensityKgM3','internalMPa'])if(h[k]!==undefined&&h[k]!==null&&h[k]!==''){need(finite(h[k])&&h[k]>=0,'Invalid hydrotest '+k);hydro[k]=h[k];}
 if(h.memberPressuresMPa!==undefined){need(plain(h.memberPressuresMPa)&&Object.entries(h.memberPressuresMPa).every(([id,v])=>ids.has(id)&&finite(v)&&v>=0),'Invalid hydrotest member pressure');hydro.memberPressuresMPa={...h.memberPressuresMPa};}
 return {OPE2:ope2,operatingRange:input.operatingRange,hydrotest:hydro};
}
function flat(o,p='',out={}){if(plain(o)){for(const [k,v] of Object.entries(o))flat(v,p?(p+'.'+k):k,out);}else out[p]=o;return out;}
export function caseProfileLedger(before,after){const a=flat(before),b=flat(after);return [...new Set([...Object.keys(a),...Object.keys(b)])].sort().filter(k=>!same(a[k],b[k])).map(k=>({field:k,before:a[k]??null,after:b[k]??null}));}
export function readNativeCaseProfile(state,settings=null){
 try{const p=preparePtsNativeProjectCases(state,{confirmed:true,reviewedFlexibleSource:true},settings);need(p.status==='READY',p.message??'Current original flexible source required');const raw=fromUxmlXml(p.rawText).adapter.isoDocState.caseInputs??{};
 const profile={OPE2:structuredClone(raw.OPE2??{enabled:false,nodeOverrides:{}}),operatingRange:raw.operatingRange??false,hydrotest:structuredClone(raw.hydrotest??{})};
 return {status:'READY',profile,geometry:p.request.geometry,snapshot:p.snapshot,rawText:p.rawText,request:p.request,engineeringQualified:false};
 }catch(e){return hold(e.message);}
}
export async function buildNativeCaseProfileVariant(state,input,settings=null){
 try{const p=readNativeCaseProfile(state,settings);need(p.status==='READY',p.message);const profile=normalizeNativeCaseProfile(input,p.geometry),ledger=caseProfileLedger(p.profile,profile);need(ledger.length>0,'No case profile changes.');
 const compiled=compilePtsNativeNamedCases(p.geometry,profile,{reviewedFrictionlessSupport:true}),nativeRequest={...p.request,cases:compiled.cases,ranges:compiled.ranges};
 // This editor cannot change any base sustained or OPE1 mechanical state.
 for(const id of ['SUS','OPE1'])need(same(p.request.cases.find(c=>c.id===id),nativeRequest.cases.find(c=>c.id===id)),'Base source case changed');
 const xml=writeNativeCaseVariant(p.rawText,profile),draft={schema:'sa-pts-case-profile-draft/v1',sourceSha256:await hash(p.rawText),variantSha256:await hash(xml),profile,ledgerSha256:await digest(ledger),nativeInputSha256:await digest(nativeRequest),engineeringQualified:false};
 return {status:'READY',draft,xml,ledger,nativeRequest,snapshot:p.snapshot,engineeringQualified:false};
 }catch(e){return hold(e.message);}
}
export async function restoreNativeCaseProfileVariant(state,draft,settings=null){
 try{need(only(draft,['schema','sourceSha256','variantSha256','profile','ledgerSha256','nativeInputSha256','engineeringQualified'])&&Object.keys(draft).length===7&&draft.schema==='sa-pts-case-profile-draft/v1'&&draft.engineeringQualified===false&&['sourceSha256','variantSha256','ledgerSha256','nativeInputSha256'].every(k=>/^[a-f0-9]{64}$/.test(draft[k])),'Invalid source case profile draft');
 const p=await buildNativeCaseProfileVariant(state,draft.profile,settings);need(p.status==='READY',p.message);need(same(p.draft,draft),'Current source, case ledger or native input differs from saved draft');return p;
 }catch(e){return hold(e.message);}
}
