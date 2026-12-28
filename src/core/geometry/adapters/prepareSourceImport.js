import {isPtsNativeProject,readPtsNativeProject} from './uxmlPtsNativeProject.js';
import {readCii14GeometryReview} from './cii14GeometryReview.js';
import {legacyCiiGeometry,isLegacyMarker} from './legacyCiiGeometry.js';
import {parseAuthoredUxml} from '../../../sketcher/adapters/exportAuthoredUxml.js';
import { reconciliationNote } from './accdbNodeCoordinates.js';
import {sourceOrientation,rotateSourceProjection} from '../projectFrame.js';
import {fromUxmlXml} from '../../pcd/pcdApi.js';
import {uxmlToCanonical} from './uxmlToCanonical.js';
import {uxmlOrientation} from './uxmlAxes.js';
import {canonicalGeometryToSketcher} from './sketcherToCanonicalGeometry.js';
import {parsePcfWithDiagnostics} from '../../../pcf/pcfParser.js';
import {pcfToCanonicalGeometry} from './pcfToCanonicalGeometry.js';
import {stagedToSketch} from '../../../sketcher/adapters/stagedToSketch.js';

export const SOURCE_IMPORT_SCHEMA='engineering-source-import/v1';

export function sourceFormatForFile(name){
  if(/\.pcf$/i.test(name))return 'pcf';
  if(/\.(uxml|xml)$/i.test(name))return 'uxml';
  if(/\.json$/i.test(name))return 'staged';
  throw Error('Choose a PCF, staged JSON, or UXML file.');
}

const stagedPortFields=[['APOS','arrive'],['LPOS','leave'],['POS','position'],['BPOS','branch']];
const pcfPortFields=[['centrePoint','centre'],['branch1Point','branch-1'],['branch2Point','branch-2'],['branch3Point','branch-3'],['coOrds','support-position']];
const valid=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const port=(id,role,point)=>({id:id+':'+role,role,point});
function idsByOwner(list,key,id){
  const index=new Map();
  for(const entity of list){
    const owner=key(entity);
    if(owner==null)continue;
    if(!index.has(owner))index.set(owner,[]);
    index.get(owner).push(id(entity));
  }
  return index;
}

/** Create one editable graph and one source record per original component.
 * Source roles and attachment evidence are not solver assignments.
 * The raw input uses its format's coordinate basis; only the editable projection is in mm.
 */
export function prepareSourceImport(format,payload,{verticalAxis='Z',orientation:requested=null}={}){
  if(format==='uxml'&&typeof payload==='string'&&/^\s*(?:<\?xml[^>]*\?>\s*)?<UXML\b[^>]*\bschemaVersion=["']uxml-topology-v1-cii14-review["']/.test(payload))throw Error('Open the versioned CII14 reviewed exchange through the verified source-import path.');
  // Authored contract restores its explicit native frame and reconstructs
  // graph from independently checked neutral anchor/port/segment witnesses.
  if(format==='uxml'&&typeof payload==='string'&&payload.includes('sketcher-authored-uxml/')){
    const {native,loss}=parseAuthoredUxml(payload);
    return {...native,authoredDocument:native,sourceModel:null,summary:{sourceFormat:'authored-uxml'},diagnostics:loss.map(x=>({severity:'warn',code:'AUTHORED_UXML_REVIEW',message:x.entity+': '+x.message}))};
  }
  // A UXML states its own axes (always Z up); the other formats do not, so the user declares them.
  const uxml=format==='uxml',orientation=uxml?uxmlOrientation(verticalAxis,requested):requested;
  const mapping=orientation?sourceOrientation(orientation.sourceUpAxis,verticalAxis):null;
  if(orientation&&orientation.projectUpAxis!==verticalAxis)throw Error('Project up-axis changed; preview the source orientation again.');
  const result=prepareNativeSource(format,payload,mapping?.sourceUpAxis??verticalAxis);
  if(!mapping)return result;
  const projected=rotateSourceProjection(result,mapping);
  return {...projected,sourceModel:{...result.sourceModel,sourceFrame:{...result.sourceModel.sourceFrame,
    verticalAxis:mapping.sourceUpAxis,orientationBasis:uxml?'UXML_CONTRACT':'USER_DECLARED'},appliedOrientation:mapping}};
}

function prepareNativeSource(format,payload,verticalAxis){
  if(format==='staged'){
    const parsed=typeof payload==='string'?JSON.parse(payload):payload;
    const data=Array.isArray(parsed)?{schema:'inputxml-managed-stage/v1',objects:parsed}:parsed;
    const result=stagedToSketch(data);
    const {objects,...metadata}=data;
    return finish(format,{...result,sourceModel:{...result.sourceModel,
      metadata,sourceFrame:{coordinates:null,verticalAxis:null},
      records:result.sourceModel.records.map(r=>({...r,ports:stagedPortFields.flatMap(([field,role])=>{
        const point=r.raw.attributes?.[field];
        return valid(point)?[port(r.id,role,point)]:[];
      })})),
    }});
  }
  if(typeof payload!=='string'||!payload.trim())throw Error('The source file is empty.');
  if(format==='uxml'){
    const clean=payload.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim();
    const graph=fromUxmlXml(clean);
    if(isPtsNativeProject(graph))return finish(format,readPtsNativeProject(graph,payload));
    const cii14=readCii14GeometryReview(graph),legacy=cii14?null:legacyCiiGeometry(graph),result=cii14??legacy??uxmlToCanonical(payload,{verticalAxis,graph});
    const legacyCiiUnrepresented=legacy||cii14?[]:graph.components.filter(isLegacyMarker).map(c=>c.id);
    const sketch=canonicalGeometryToSketcher(result.geometry);
    const anchors=idsByOwner(graph.anchors,a=>a.componentId,a=>a);
    const ports=idsByOwner(graph.ports,p=>p.componentId,p=>p);
    const supportEvidence=new Map(result.sourceRestraints.map(r=>[r.componentId,r]));
    const pieces=idsByOwner(result.geometry.segments,s=>s.sourceComponentId,s=>s.id);
    return finish(format,{...sketch,summary:result.geometry.summary,
      diagnostics:[...result.notes.map(message=>({severity:'warn',code:'UXML_SOURCE_NOTE',message})),...(cii14?(graph.diagnostics??[]).map(d=>({severity:'warn',code:String(d.code??'CII14_SOURCE_REVIEW'),message:String(d.message??d.code??'Original source diagnostic'),sourceSeverity:d.severity??null})):[]),...legacyCiiUnrepresented.map(id=>({severity:'warn',code:'ANALYSIS_SOURCE_CRITICAL_HOLD',message:id+': legacy CII direct body requires specific source topology review.'}))],
      sourceModel:{schema:'uxml-source/v1',rawText:payload,notes:result.notes,...(cii14?{cii14GeometryReview:cii14.cii14GeometryReview}:{}),...(legacy?{legacyCiiProjection:legacy.legacyCiiProjection}:{}),...(legacyCiiUnrepresented.length?{legacyCiiUnrepresented}:{}),
        ...(reconciliationNote(graph.header?.accdbCoordinateReconciliation)?{coordinateReconciliation:graph.header.accdbCoordinateReconciliation}:{}),
        ...(graph.components.some(c=>c.rawAttributes?.['ACCDB-BEND-RADIUS-BASIS']==='BOUNDED_SOURCE_TAKEOUT_ROUNDING')?{bendRoundings:true}:{}),
        sourceFrame:{coordinates:graph.units?.coordinates??null,verticalAxis:'Z',orientationBasis:'UXML_CONTRACT'},axes:result.axes,legacyRestraintAxis:verticalAxis,
        links:[],topologyHints:graph.topologyHints,sourceSegments:graph.segments,sourceSupports:graph.supports,
        records:graph.components.map(c=>({
          id:c.id,type:c.type,name:c.name,raw:c,
          entityIds:[...(pieces.get(c.id)??[]),...(result.pointRecordNodes?.has(c.id)?[result.pointRecordNodes.get(c.id)]:[]),...(supportEvidence.get(c.id)?.nodeId?[supportEvidence.get(c.id).nodeId]:[])],
          ports:anchors.get(c.id)??[],portReferences:ports.get(c.id)??[],
          ...(supportEvidence.has(c.id)?{restraintEvidence:supportEvidence.get(c.id)}:{}),
        })),
      },
    });
  }
  if(format==='pcf'){
    const parsed=parsePcfWithDiagnostics(payload);
    const geometry=pcfToCanonicalGeometry(parsed.components);
    const reviewCodes=new Set(['PCF_SUPPORT_UNATTACHED','PCF_SUPPORT_NO_COORDS']);
    const diagnostics=[...parsed.diagnostics,...geometry.diagnostics].map(d=>reviewCodes.has(d.code)?{...d,severity:'warn'}:d);
    const error=diagnostics.find(d=>d.severity==='error');
    if(error)throw Error(error.message);
    const sketch=canonicalGeometryToSketcher(geometry);
    const pieces=idsByOwner(geometry.segments,s=>s.sourceComponentUid,s=>s.id);
    const stations=new Map(),components=new Map(parsed.components.map(c=>[c.id,c]));
    const connected=new Set(geometry.segments.flatMap(s=>[s.startNodeId,s.endNodeId]));
    for(const n of geometry.nodes){
      const supportIds=n.meta?.supportComponentUids??[];
      if(!supportIds.length)continue;
      const node=sketch.nodes[n.id];
      // An ordinary PCF support tag is evidence, not an explicit solver DOF.
      delete node.supportType;
      delete node.supportTag;
      node.type='free';
      node.meta.sourceSupportEvidence=supportIds.map(id=>({recordId:id,name:id,attributes:components.get(id)?.attributes??{}}));
      for(const id of supportIds)stations.set(id,n.id);
    }
    markPcfTeeJunctions(sketch);
    return finish(format,{...sketch,summary:geometry.summary,diagnostics,
      sourceModel:{schema:'pcf-source/v1',rawText:payload,sourceFrame:{coordinates:parsed.summary.sourceUnits.coordinates,verticalAxis:null},
        sourceUnits:parsed.summary.sourceUnits,links:[],
        records:parsed.components.map(c=>({id:c.id,type:c.type,raw:c,
          ports:[...c.points.map((p,i)=>port(c.id,'end-'+(i+1),p)),...pcfPortFields.flatMap(([field,role])=>valid(c[field])?[port(c.id,role,c[field])]:[])],
          entityIds:[...(pieces.get(c.id)??[]),...(stations.has(c.id)?[stations.get(c.id)]:[])],
          ...(c.type==='SUPPORT'?{attachmentStatus:connected.has(stations.get(c.id))?'ON_PROJECTED_NODE':stations.has(c.id)?'UNATTACHED':'NO_COORDINATE'}:{}),
        })),
      },
    });
  }
  throw Error('Unsupported engineering source format: '+format);
}
function finish(format,result){
  if(!result.segments.length)throw Error('The source has no usable pipe route to load.');
  const records=result.sourceModel.records;
  if(records.some(r=>!r.id)||new Set(records.map(r=>r.id)).size!==records.length)throw Error('The source component IDs are missing or duplicated.');
  return {...result,sourceModel:{...result.sourceModel,importSchema:SOURCE_IMPORT_SCHEMA,format},
    summary:{...result.summary,sourceFormat:format,records:records.length,
      represented:records.filter(r=>r.entityIds.length).length,unrepresented:records.filter(r=>!r.entityIds.length).length}};
}

// Carry the junction identity from PCF's labelled ports into the Sketcher.
function markPcfTeeJunctions(sketch){
  const incident=new Map();
  for(const span of sketch.segments)for(const id of [span.startNode,span.endNode]){
    if(!incident.has(id))incident.set(id,[]);
    incident.get(id).push(span);
  }
  for(const [id,node] of Object.entries(sketch.nodes)){
    if(!node.meta?.sourceRoles?.includes('tee-origin'))continue;
    const legs=incident.get(id)??[];
    if(legs.length!==3)continue;
    const owner=legs[0].properties.sourceComponentUid;
    if(!owner||!legs.every(s=>s.properties.type==='TEE'&&s.properties.sourceComponentUid===owner))continue;
    const ends=legs.map(s=>s.startNode===id?[s.properties.startRole,s.properties.endRole,s.id]:
      [s.properties.endRole,s.properties.startRole,s.id]);
    if(ends.some(([at])=>at!=='tee-origin'))continue;
    const runStart=ends.find(([,role])=>role==='run-start');
    const runEnd=ends.find(([,role])=>role==='run-end');
    const branch=ends.find(([,role])=>/^branch-[1-3]$/.test(role));
    if(!runStart||!runEnd||!branch)continue;
    node.type='tee';
    node.meta.pcfTeeJunction={sourceComponentUid:owner,runSegmentIds:[runStart[2],runEnd[2]],branchSegmentId:branch[2]};
  }
}
