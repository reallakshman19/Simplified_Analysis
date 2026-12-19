import {connectionIndex} from '../commands/connectionIndex.js';
import {componentSymbol,flangeFace,symbolClass} from '../../core/graphics/componentSymbol.js';
import {hasAuthoredProfile} from '../commands/authoredRevolvedProfile.js';
import {blindDiskDimensions} from '../commands/blindFlangeDisk.js';
const typeOf=s=>String(s?.properties?.type??s?.type??'PIPE').toUpperCase();
export const pipeOd=s=>{const od=Number(s?.properties?.pipe?.od_mm??s?.properties?.od_mm??s?.od_mm??s?.properties?.pipeOdMm??s?.pipeOdMm);return Number.isFinite(od)&&od>0?od:null;};
/** A part the protocol can draw. */
export const hasComponentSymbol=s=>Boolean(symbolClass(typeOf(s)))&&pipeOd(s)!==null&&s.properties?.componentLengthBasis!=='CATALOGUE_DISK_THICKNESS_ONLY';

export function hasWeldNeckBody(s){
  return s.properties?.componentLengthBasis==='CATALOGUE_WN_LENGTH'&&!!s.properties.catalogueRecord?.weldNeckEnvelope&&['start','end'].includes(s.properties.flangeFacePort);
}
export function hasCatalogueEnvelope(s){return s.properties?.catalogueEnvelopeOnly===true&&s.properties.od_mm>0&&s.properties.componentLength_mm>0;}
/** Measured profiles, weld-neck rows, blinds and catalogue envelopes keep their own exact bodies. */
export const hasExactBody=s=>Boolean(hasAuthoredProfile(s)||blindDiskDimensions(s)||hasWeldNeckBody(s)||hasCatalogueEnvelope(s));
export const drawnByProtocol=s=>hasComponentSymbol(s)&&!hasExactBody(s);

export function sketchComponentSymbol(segment,a,b,segments,verticalAxis,detailTier){
 const type=typeOf(segment),kind=symbolClass(type),p=segment.properties??{},row=p.catalogueRecord,raw=row?.rawCatalogueRow??row;
 const near=id=>(connectionIndex(segments).byNode.get(id)??[]).filter(s=>s.id!==segment.id);
 const [at,to]=[near(segment.startNode),near(segment.endNode)],own=pipeOd(segment);
 // A reducer record has one OD; its ends take the OD of the pipe each end meets.
 const endOd=list=>list.map(pipeOd).find(Boolean)??own;
 const face=p.flangeFacePort==='start'?'EP1':p.flangeFacePort==='end'?'EP2':flangeFace(at.map(typeOf),to.map(typeOf));
 const stem=p.valveDisplayEnvelope;
 return componentSymbol({id:segment.id,type,name:[p.componentType,row?.valveType,p.masterDbProvenance?.displayName].filter(Boolean).join(' '),start:a,end:b,verticalAxis,detailTier,
  od_mm:kind==='REDUCER'?endOd(at):own,endOd_mm:kind==='REDUCER'?endOd(to):null,face,
  catalogue:{flangeOdMm:Number(raw?.flangeOdMm)||null,flangeThicknessMm:Number(raw?.flangeThicknessMm)||null},
  // The envelope height runs from the pipe axis; the protocol's overall height starts under the body.
  explicit:stem?{operatorDir:stem.stemDirection,valveOverallHeightMm:stem.heightMm+own*.6,valveHandwheelDiaMm:stem.wheelDiameterMm}:{}});
}
