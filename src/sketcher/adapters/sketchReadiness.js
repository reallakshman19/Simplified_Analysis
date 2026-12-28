import {cornerFittingRows} from '../commands/cornerFittingReview.js';
import {buildSketchAnalysisInput} from './sketchAnalysisInput.js';
import {validateSketchTopology,connectedGroups} from '../topology/validateSketchTopology.js';
import {resolvePipeDimensions} from '../../core/geometry/pipeSchedules.js';
import {analysisProperties} from './analysisProperties.js';
import {connectionIndex} from '../commands/connectionIndex.js';
export function sketchReadiness(s,scope='FULL_MODEL',verticalAxis='Z'){
 const input=buildSketchAnalysisInput(s,scope,{verticalAxis}),priorImport=new Set(s.lastImportDiagnostics??s.diagnostics??[]),issues=[],add=(severity,code,kind,id,message,stage="Readiness",evidence=null)=>issues.push({severity,code,kind,id,message,stage,evidence});
 if(!input.segments.length)add('HOLD','EMPTY','model',null,'No connected physical members in selected scope.');
 const t=validateSketchTopology(input.nodes,input.segments);
 const scopeMemberIds=new Set(input.segments.map(m=>m.id));
 for(const row of cornerFittingRows(s).filter(r=>input.nodes[r.id]&&r.legs.every(id=>scopeMemberIds.has(id))))add('REVIEW','FITTING_CORNER_REVIEW','node',row.id,row.angle+'° pipe corner · '+row.status.replaceAll('_',' ')+' · local fitting stress unassessed.','Fitting review',{nodeId:row.id,memberIds:row.legs,status:row.status});
 for(const d of t.issues)add(d.severity==='error'?'HOLD':'REVIEW',d.code,d.data?.segmentId?'member':d.data?.nodeId?'node':'model',d.data?.segmentId??d.data?.nodeId??null,d.message,"Topology",d.data);
 for(const d of input.settings.sourceDiagnostics??[]){const id=d.data?.segmentId??d.data?.nodeId??null;add(d.code.includes('HOLD')||d.code==='ANALYSIS_AUTHORED_FITTING_REVIEW'||d.severity==='error'?'HOLD':'REVIEW',d.code,d.data?.segmentId?'member':d.data?.nodeId?'node':'model',id,d.message,priorImport.has(d)&&d.severity!=="error"&&!d.code.includes("HOLD")&&d.code!=="ANALYSIS_AUTHORED_FITTING_REVIEW"?"Historical import":"Source",d.data);}
 for(const row of s.sourceModel?.cii14GeometryReview?.coordinateDisagreements??[]){
  if(!input.nodes[row.nodeId]&&!input.nodes[row.referenceNodeId])continue;
  const id=input.nodes[row.nodeId]?row.nodeId:row.referenceNodeId;
  add('REVIEW','CII14_STATION_COORDINATE_CONFLICT','node',id,'Station '+row.station+' has distinct source positions '+row.distanceMm.toPrecision(6)+' mm apart. Review exact source anchors in TopoFix; no automatic join.','Source',row);
 }
 const idx=connectionIndex(input.segments);
 for(const m of input.segments){const p=m.properties??{},q=p.pipe??{},a=analysisProperties(p);let od=q.od_mm??p.od_mm,wall=q.wall_mm??p.wall_mm;
  if(od==null&&wall==null&&(q.dn_mm??p.bore)>0&&(q.schedule??p.schedule)){const dims=resolvePipeDimensions(q.dn_mm??p.bore,q.schedule??p.schedule);if(dims.isQualified){od=dims.od;wall=dims.wt;}}
  if(!Number.isFinite(od)||!Number.isFinite(wall)||!(wall>0&&od>2*wall))add('HOLD','SECTION_REQUIRED','member',m.id,'Positive verified OD/wall required; no placeholder section assumed.');
  if(!a.material||a.material==='UNKNOWN')add('REVIEW','MATERIAL_REVIEW','member',m.id,'Explicit material basis not declared.');
  if(a.designTemperature_C==null||a.designPressure_barg==null)add('REVIEW','OPERATING_REVIEW','member',m.id,'Operating temperature/gauge pressure not both explicitly declared. Review applicable calculation defaults.');
 }
 for(const [id,n] of Object.entries(input.nodes))if(idx.byNode.get(id)?.length===1&&(!n.supportType||n.supportType==='free')&&n.type==='free'&&!n.meta?.authoredSupport)add('REVIEW','TERMINAL_REVIEW','node',id,'Free terminal: confirm actual end boundary condition; no anchor inferred.');
 const groups=connectedGroups(input.nodes,input.segments);for(const g of groups)if(!g.nodeIds.some(id=>{const n=input.nodes[id];return ['anchor','rest','support','guide','spring'].includes(n.type)||Object.values(n.restraint??{}).some(Boolean);})){add('HOLD','NO_RESTRAINT','node',g.nodeIds[0],'Connected system has no declared restraint; review physical stability.');}
 if(input.settings.deferRun&&!issues.some(x=>x.severity==='HOLD'))add('HOLD','SOURCE_REVIEW','model',null,'Source or authored input is held for review before solving.');
 return {input,issues,groups:groups.length,geometryStatus:t.ok&&input.segments.length?'GEOMETRY_READY':'GEOMETRY_INVALID',analysisStatus:issues.some(x=>x.severity==='HOLD')?'HOLD':issues.length?'REVIEW':'INPUT_READY'};
}
