import {sourceOrientation,rotateSourceProjection} from '../projectFrame.js';
import {fromUxmlXml} from '../../pcd/pcdApi.js';
import {uxmlToCanonical} from './uxmlToCanonical.js';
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
export function prepareSourceImport(format,payload,{verticalAxis='Z',orientation=null}={}){
  const mapping=orientation?sourceOrientation(orientation.sourceUpAxis,verticalAxis):null;
  if(orientation&&orientation.projectUpAxis!==verticalAxis)throw Error('Project up-axis changed; preview the source orientation again.');
  const result=prepareNativeSource(format,payload,mapping?.sourceUpAxis??verticalAxis);
  if(!mapping)return result;
  const projected=rotateSourceProjection(result,mapping);
  return {...projected,sourceModel:{...result.sourceModel,sourceFrame:{...result.sourceModel.sourceFrame,
    verticalAxis:mapping.sourceUpAxis,orientationBasis:'USER_DECLARED'},appliedOrientation:mapping}};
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
    const result=uxmlToCanonical(payload,{verticalAxis,graph});
    const sketch=canonicalGeometryToSketcher(result.geometry);
    const anchors=idsByOwner(graph.anchors,a=>a.componentId,a=>a);
    const ports=idsByOwner(graph.ports,p=>p.componentId,p=>p);
    const supportEvidence=new Map(result.sourceRestraints.map(r=>[r.componentId,r]));
    const pieces=idsByOwner(result.geometry.segments,s=>s.sourceComponentId,s=>s.id);
    return finish(format,{...sketch,summary:result.geometry.summary,
      diagnostics:result.notes.map(message=>({severity:'warn',code:'UXML_SOURCE_NOTE',message})),
      sourceModel:{schema:'uxml-source/v1',rawText:payload,notes:result.notes,
        sourceFrame:{coordinates:graph.units?.coordinates??null,verticalAxis:null},legacyRestraintAxis:verticalAxis,
        links:[],topologyHints:graph.topologyHints,sourceSegments:graph.segments,sourceSupports:graph.supports,
        records:graph.components.map(c=>({
          id:c.id,type:c.type,name:c.name,raw:c,
          entityIds:[...(pieces.get(c.id)??[]),...(supportEvidence.get(c.id)?.nodeId?[supportEvidence.get(c.id).nodeId]:[])],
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
