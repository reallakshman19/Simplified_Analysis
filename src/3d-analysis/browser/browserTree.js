import {nativePtsContactLaws,sourceReactionLabel} from '../../core/geometry/adapters/uxmlPtsNativeContactReview.js';
import {uxmlSourceKinds} from '../../core/geometry/adapters/uxmlSupportEvidence.js';
import {stagedSupportName} from '../../sketcher/adapters/stagedSupportRecognition.js';
import {componentShape} from '../view/modelAppearance.js';
import { supportKind,resolveRestraint,pipeAxesAt } from '../model/supportPresets.js';
import { odMm,wallMm,norm,sub } from '../view/vectorMath.js';
import {convertDisplay,isImperial} from '../advanced/units.js';
import {equipmentNodeId} from '../model/equipmentConfig.js';
const fmt=(n,d=1)=>Number.isFinite(n)?n.toFixed(d):'—';
export function browserTree({nodes,segments,elbowPlan,results={},query='',verticalAxis,caseRows=[],findings=[],unitSystem='si',connections=[]}){
  const sections=[['nodes','Nodes'],['pipes','Pipes'],['elbows','Elbows'],['supports','Supports'],['equipment','Equipment'],['fittings','Fittings'],['cases','Load cases'],['results','Results'],['checks','Checks']].map(([key,title])=>({key,title,rows:[]}));
  const by=Object.fromEntries(sections.map(s=>[s.key,s.rows]));
  const row=(kind,id,text,extra={})=>({kind,id,text,...extra});
  const incident=new Map();for(const s of segments)for(const id of [s.startNode,s.endNode]){if(!incident.has(id))incident.set(id,[]);incident.get(id).push(s);}
  for(const [id,n] of Object.entries(nodes)){
    const kind=supportKind(n.supportType||n.type);
    // Retain explicitly recognized source classes without assigning a solver restraint.
    const staged=(n.rawProperties?.sketcherSourceMeta?.sourceSupportEvidence||[]).filter(e=>e.classification).map(e=>stagedSupportName(e.classification.kind));
    const source=[...new Set([...staged,...uxmlSourceKinds(n.meta?.uxmlSupportRecords||n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords)])];
    const laws=nativePtsContactLaws(n);
    const name=n.label&&n.label!==id?`${id} · ${n.label}`:id;
    const sourceLabel=source.length?` · ${source.join(' / ')} (source)${kind?(laws.length?' · contact review':` · ${kind} assigned`):''}`:` · ${kind||n.type||'Node'}`;
    by.nodes.push(row('node',id,name+sourceLabel,{nodeId:id,searchText:source.map(v=>v+' (source)').join(' ')}));
    if(kind){const flags=resolveRestraint(kind,n.restraint,{verticalAxis,pipeAxes:pipeAxesAt(id,incident.get(id)??[],k=>nodes[k]?.pos)});const held=Object.keys(flags).filter(k=>flags[k]).map(k=>k.toUpperCase()).join(', ');
      const hanger=kind==='spring'&&n.springMount==='hanger';
      by.supports.push(row('support',id,`${hanger?n.supportTag||`SH-${id}`:n.label||id} · ${laws.length?'Source contact '+laws.map(sourceReactionLabel).join(' / '):hanger?'Spring hanger':kind} · ${laws.length?(held?'Working held: '+held:'No ideal DOF assigned'):(held||'free')}`,{nodeId:id,icon:hanger?'hanger':null}));}
  }
  for(const connection of connections){if(connection.kind!=='pump')continue;const nodeId=equipmentNodeId(connection,segments);if(nodes[nodeId])by.equipment.push(row('equipment',connection.id,`${connection.id} · ${nodes[nodeId].supportTag||nodeId}`,{nodeId,icon:'pump'}));}
  for(const s of segments){const a=nodes[s.startNode]?.pos,b=nodes[s.endNode]?.pos;const length=a&&b?norm(sub(b,a)):NaN,od=convertDisplay(odMm(s),'length',unitSystem),wall=convertDisplay(wallMm(s),'length',unitSystem),l=convertDisplay(length,'length',unitSystem);
    const item=row('pipe',s.id,`${s.id} · ${s.startNode}→${s.endNode} · ${componentShape(s.compType)||'PIPE'} · ${fmt(od.value)}×${fmt(wall.value,2)} ${od.unit} · ${fmt(isImperial(unitSystem)?l.value:length/1000,2)} ${isImperial(unitSystem)?l.unit:'m'}`,{segmentId:s.id,searchText:[s.nps,s.schedule,s.material,s.pipe?.material,s.pipe?.nps,s.pipe?.schedule].filter(Boolean).join(' ')});
    by.pipes.push(item);if(['TEE','VALVE','FLANGE','REDUCER'].includes(s.compType))by.fittings.push({...item,kind:'fitting',text:`${s.compType} · ${item.text}`});}
  for(const a of elbowPlan.arcs)by.elbows.push(row('elbow',a.corner,`${a.corner} · R ${fmt(convertDisplay(a.R_mm,'length',unitSystem).value,isImperial(unitSystem)?2:0)} ${convertDisplay(a.R_mm,'length',unitSystem).unit} · ${fmt(a.angleRad*180/Math.PI,0)}°${a.solverReason?' · display only':''}`,{nodeId:a.corner}));
  for(const a of elbowPlan.sharp)by.elbows.push(row('elbow',a.corner,`${a.corner} · sharp (${a.reason})`,{nodeId:a.corner}));
  for(const c of caseRows)by.cases.push(row('case',c.id,`${c.id} · ${c.loads??c.kind??''}`,{section:'supports'}));
  const support=results.supportLoads;if(support&&!support.pending&&!support.failed&&support.supportReactions?.length)by.results.push(row('result','support',`Support loads · ${support.methodId}`,{section:'supports'}));
  const code=results.codeStress?.status==='done'?results.codeStress.code:!support?.pending?support?.loadCases?.code:null;
  for(const c of code??[]){const rows=(c.rows??[]).filter(r=>Number.isFinite(r.ratio));if(!rows.length)continue;const max=rows.reduce((a,b)=>b.ratio>a.ratio?b:a);const id=String(max.segmentId),corner=/^elbow (.+)$/.exec(id)?.[1];by.results.push(row('result',`code-${c.category??c.id??by.results.length}`,`Code ${c.category??c.id??''} · ${fmt(max.ratio,3)} · ${id}`,{section:'stress',color:'stress',...(corner?{nodeId:corner}:{segmentId:id})}));}
  const legs=(results.legResults??[]).map(r=>({...r,ratio:r.ratio??(Number(results.Sa_psi)>0?r.Sb_psi/results.Sa_psi:NaN)})).filter(r=>Number.isFinite(r.ratio));
  if(legs.length){const r=legs.reduce((a,b)=>b.ratio>a.ratio?b:a);by.results.push(row('result','legs',`Per-leg · ${fmt(r.ratio,3)}`,{section:'stress',color:'stress',segmentId:r.legId??r.id}));}
  if(results.flangeChecks?.rows?.length)by.results.push(row('result','flange','Flange checks',{section:'stress'}));
  if(results.nozzleChecks?.length)by.results.push(row('result','nozzle','Nozzle checks',{section:'stress'}));
  const f=results.modesResult?.modes?.[0]?.frequencyHz;if(Number.isFinite(f))by.results.push(row('result','modes',`Modes · f1 ${fmt(f,3)} Hz`,{section:'supports'}));
  for(const [i,f] of findings.entries())by.checks.push(row('check',`${f.code}-${i}`,`${f.code} · ${f.text}`,{nodeId:f.nodeId,segmentId:f.segmentId,section:'properties'}));
  const q=query.trim().toLowerCase();return sections.filter(s=>s.key!=='equipment'||s.rows.length).map(s=>({...s,count:s.rows.length,rows:q?s.rows.filter(r=>`${r.id} ${r.text} ${r.searchText??''}`.toLowerCase().includes(q)):s.rows}));
}
