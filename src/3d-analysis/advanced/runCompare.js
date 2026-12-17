import {primaryRunState} from '../professional/runStatus.js';
import {movementRows,supportRows,stressRows,codeRows,codeCategories} from '../professional/resultRows.js';
const clone=x=>JSON.parse(JSON.stringify(x));
const topology=s=>({nodes:Object.keys(s.nodes).sort(),segments:s.segments.map(x=>[x.id,x.startNode,x.endNode]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))});
const uniq=rows=>{const m=new Map();for(const r of rows){const k=JSON.stringify([r.id,r.nodeId??null,r.category??null]);if(m.has(k))m.set(k,null);else m.set(k,r);}return m;};
export function captureRun(s,view) {
  const state=primaryRunState(s);if(!state.current||s.viewRun.end==null||s.viewSupportLoads?.failed||s.codeStress?.status==='failed')return null;
  const supports=view.supportLoads;
  const caseId=view.current?.id??null;
  const movementSource=view.movementSource??(view.current?(supports?.loadCases?.cases?.includes(view.current)?supports.methodId:'CODE_PCD'):(supports?.frame?.nodeDisplacements?supports.methodId:null));
  const code=codeCategories(s.codeStress,supports,s.calcMethod);
  const stress=s.calcMethod==='CODE_PCD'?codeRows(code):stressRows({calcMethod:s.calcMethod,codeStress:s.codeStress,legResults:s.legResults,Sa_psi:s.params?.Sa_psi});
  return clone({revision:s.analysisRevision,topology:topology(s),geometry:{nodes:s.nodes,segments:s.segments},inputs:{params:s.params,loadCases:s.loadCases,weightDefaults:s.weightDefaults,codeBasis:s.codeBasis,fittingData:s.fittingData},basis:{vertical:s.verticalAxis,stress:s.calcMethod,forceConvention:s.forceConvention,support:supports?.methodId??null,caseId,movementSource,allowableSource:s.codeBasis?.source??null},
    coverage:{support:supports?.loadCases?.windCoverage??null,stress:s.codeStress?.windCoverage??null},rows:{movement:movementRows(view.ds),support:supportRows(supports,caseId,s.verticalAxis),stress}});
}
export const fields={stress:['ratio','stress','allowable'],movement:['dx','dy','dz','rx','ry','rz'],support:['FX','FY','FZ','MX','MY','MZ','reported']};
export function compareRuns(a,b,family,field) {
  if(!a||!b||!fields[family]?.includes(field))return {reason:'Capture two runs and choose a field.',rows:[]};
  const same=(...keys)=>keys.every(k=>a.basis[k]===b.basis[k]);
  if(JSON.stringify(a.topology)!==JSON.stringify(b.topology))return {reason:'Topology or directed member identity changed. No automatic matching.',rows:[]};
  if(!(family==='stress'?same('stress','forceConvention','allowableSource'):family==='support'?same('support','vertical','caseId'):same('movementSource','vertical','caseId')))return {reason:'Incompatible result basis or case.',rows:[]};
  const am=uniq(a.rows[family]),bm=uniq(b.rows[family]);
  const rows=[...new Set([...am.keys(),...bm.keys()])].map(key=>{const x=am.get(key),y=bm.get(key),id=x??y??{};const av=x?.[field],bv=y?.[field];return {key,id:id.id??'Ambiguous',category:id.category,nodeId:id.nodeId,a:av??null,b:bv??null,delta:Number.isFinite(av)&&Number.isFinite(bv)?bv-av:null};});
  const coverage=[a,b].map(r=>family==='support'?r.coverage?.support:family==='stress'?r.coverage?.stress:r.basis.movementSource==='CODE_PCD'?r.coverage?.stress:r.coverage?.support);
  const warning=coverage.some(c=>c&&c.state!=='complete')?'Incomplete wind coverage in A or B; differences are available values, not complete demand.':null;
  return {reason:null,rows,warning};
}
export function deltaColors(comparison,category){const rows=(comparison.rows??[]).filter(r=>r.category===category),max=rows.reduce((m,r)=>Number.isFinite(r.delta)?Math.max(m,Math.abs(r.delta)):m,0);return Object.fromEntries(rows.filter(r=>Number.isFinite(r.delta)).map(r=>[r.id,r.delta===0?'#94a3b8':r.delta>0?(Math.abs(r.delta)>=max/2?'#ef4444':'#fca5a5'):(Math.abs(r.delta)>=max/2?'#2563eb':'#93c5fd')]));}
