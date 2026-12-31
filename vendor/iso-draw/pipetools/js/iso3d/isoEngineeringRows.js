import {engineeringInventory} from './isoEngineeringInventory.js';
import {engineeringCoverage,componentChecks} from './isoEngineeringCoverage.js';
import {evaluateIsoReadiness} from '../../../src/iso3d/isoSolverReadiness.js';
import {engineeringIssues} from '../../../src/iso3d/isoEngineeringIssues.js';
import {isoMaterialSolverConfig} from './isoMaterialLoader.js';

export function engineeringRows(iso,{doc,config},mode) {
  let settings=config,ready;
  try{settings=isoMaterialSolverConfig({...iso,doc,solverConfig:config});ready=evaluateIsoReadiness(doc,mode,settings);}
  catch(error){
    ready={ready:false,blockers:[error.message],warnings:[],resolvedSolverId:'Compilation failed',
      geometry:{nodes:[],segments:[]},baseSettings:{},compileError:error.message};
  }
  const review=engineeringIssues(doc);
  const groups={};
  const row=(id,cells,value,extra={})=>({id,cells,value,...extra});
  const group=(cols,rows)=>({cols,rows});
  const source=doc.sourceMap?.graph;
  const issues=(doc.exchangeRestraintIssues??[]).map(issue=>{
    const d=doc.restraintDecisions?.[issue],s=source?.supports?.find(s=>issue.startsWith(s.id+': '));
    const anchor=source?.anchors?.find(a=>a.id===s?.supportAnchorId);
    return row(issue,[review.pending.includes(issue)?'Open':d?.nodeId??'Excluded',s?.supportKind,s?.id??issue],
      {nodeId:d?.nodeId??'',reason:d?.reason??''},{note:issue+' · Source coordinates '+JSON.stringify(anchor?.point??anchor?.coords??null),canRemove:!!d});
  });
  const runtime=[];
  if(iso.rustError)runtime.push(iso.rustError);
  if(iso.job?.status==='ERROR'&&iso.job.error)runtime.push(iso.job.error);
  if(iso.job?.status==='DONE'){
    if(iso.job.raw?.contactFailure)runtime.push('Contact equilibrium failed. '+iso.job.raw.contactFailure.reason);
    for(const [id,c] of Object.entries(iso.job.cases??{})){
      if(!c.ok&&c.reason&&(id!=='OPE2'||doc.caseInputs?.OPE2?.enabled))runtime.push(id+' · '+c.reason);
    }
  }
  const entries=[...new Set([...ready.blockers,...runtime])].filter(b=>!review.pending.includes(b));
  const blockers=entries.map(b=>{
    const repair=ready.repairs?.find(r=>r.message===b);
    if(repair)return row(b,['Blocked',repair.sheet,b],b,{jump:repair.sheet,target:repair.targets[0],targets:repair.targets,
      field:repair.field,readonly:true});
    const tokens=new Set(b.split(/[^\w-]+/));
    const target=[...doc.nodes,...doc.segments].find(r=>tokens.has(r.id));
    const sheet=/HYD|OPE2/.test(b)?'Cases':target?doc.nodes.includes(target)?/spring|gap|support/i.test(b)?'Supports':'Nodes':'Members':
      /pipe segment|wall|reducer|rigid link|arc |temperature|material|section/i.test(b)?'Members':
      /restrain|mechanism|support near|stable|rigid body/i.test(b)?'Supports':
      /contact|control|friction|default|increment|tolerance|stiffness|ramp|gap/i.test(b)?'Settings':'Inputs';
    const historical=!ready.blockers.includes(b)&&iso.rustError!==b;
    const field=iso.rustError===b?(/Poisson ratio/i.test(b)?'meta.poisson':/elastic modulus/i.test(b)?'meta.modulusMPa':
      /rigid dry mass/i.test(b)?'meta.massKg':/COG centreline|COG override/i.test(b)?'meta.massCenterFraction':
      /clearance|source gaps|gap and friction/i.test(b)?'clearances':/finite normal stiffness/i.test(b)?'normalStiffnessNPerMm':undefined):undefined;
    return row(b,[historical?'Last run':'Blocked',sheet,b],b,{jump:sheet,target:/HYD/.test(b)?'hydrotest':/OPE2/.test(b)?'OPE2':target?.id,field,readonly:true,
      note:historical?'Previous solve only. Apply any corrections and run Check again.':null});
  });
  const residuals=iso.job?.status==='DONE'?[iso.job.raw,...Object.values(iso.job.cases??{})]
    .flatMap(c=>c?.contactFailure?.nodes??[]).filter((r,i,all)=>all.findIndex(q=>q.contactId===r.contactId&&q.message===r.message)===i):[];
  const contacts=residuals.map((r,i)=>row('contact-'+i,['Last run','Nodes',r.nodeId+' · '+r.message],r,
    {jump:'Nodes',target:r.nodeId,readonly:true}));
  groups.Issues=group(['State','Repair','Source or diagnostic'],[...issues.filter(r=>r.cells[0]==='Open'),...blockers,...contacts,...issues.filter(r=>r.cells[0]!=='Open')]);
  groups.Members=group(['ID','Type','From','To','OD mm','Wall mm','P MPa','T °F','Material'],doc.segments.map(s=>
    row(s.id,[s.id,s.type,s.startNodeId,s.endNodeId,s.diameter,s.thickness,s.meta?.internalMPa,s.meta?.tOperate,s.material],s)));
  groups.Nodes=group(['ID','X mm','Y mm','Z mm','Restraint','CII'],doc.nodes.map(n=>row(n.id,[n.id,n.x,n.y,n.z,n.restraint,n.meta?.ciiNode],n)));
  groups.Supports=group(['Node','Preset','Boundary','Faces','Spring N/mm'],doc.nodes.map(n=>{
    const m=n.meta??{},s=m.isoSupport??{};
    return row(n.id,[n.id,s.preset,n.restraint,m.contacts?.length,m.springs?.z],{preset:s.preset??'FREE',
      tangentAxis:s.tangentAxis,clearances:s.clearances,stiffnessNPerMm:m.springs?.z,frictionCoefficient:m.contacts?.[0]?.frictionCoefficient,
      gapMm:m.contacts?.[0]?.gapMm,normalStiffnessNPerMm:m.contacts?.[0]?.normalStiffnessNPerMm},
      {note:'Replace the support preset at '+n.id+'. This rebuilds its restraints, springs and contacts. Use Nodes for individual DOFs and contact faces.'});
  }));
  const defaults={OPE2:{enabled:false,nodeOverrides:{},memberOverrides:{}},hydrotest:{fluidDensityKgM3:1000,memberPressuresMPa:{}},operatingRange:false,registry:{}};
  groups.Cases=group(['Profile','Status'],Object.entries(defaults).map(([id,v])=>row(id,[id,doc.caseInputs?.[id]!=null?'Configured':'Inherit / unset'],
    doc.caseInputs?.[id]??v,{canRemove:doc.caseInputs?.[id]!=null,note:id==='hydrotest'?'Set internalMPa or memberPressuresMPa by member ID. Applies to HYD only in Auto and piping cases.':'Base SUS and OPE1 use the member and node sheets. OPE2 uses optional overrides.'})));
  groups.Settings=group(['Input','Value'],[row('Solver',['Solver settings',Object.keys(config).length+' fields'],config,{canRemove:false})]);
  groups.Effective=group(['Owner','Record'],[
    row('settings',['Solver','Compiled defaults and contacts'],ready.baseSettings),
    ...ready.geometry.segments.map(s=>row(s.id,[s.id,s.type],s,{jump:'Members',target:s.id})),
    ...ready.geometry.nodes.map(n=>row(n.id,[n.id,'Node'],n,{jump:'Nodes',target:n.id})),
    ...Object.entries(iso.job?.raw?.raw?.results?.cases??{}).map(([k,v])=>row(k,[k,'Previous run · '+iso.job.status],v.effectiveSettings??{})),
  ].map(r=>({...r,readonly:true})));
  const last=iso.job?.raw;
  const notices=new Set(ready.warnings);
  if(iso.job?.error)notices.add('Last run · '+iso.job.error);
  if(iso.rustError)notices.add('Rust cold reference · '+iso.rustError);
  if(last){
    notices.add('Last run · '+iso.job.status+' · '+last.status);
    for(const w of last.raw?.warnings??last.warnings??[])notices.add('Last run · '+w);
    for(const [name,c] of Object.entries(last.companionChecks??{})){
      for(const w of [...(c.checkWarnings??[]),...(c.warnings??[])])notices.add('Last run · '+name+' · '+w);
    }
  }
  groups.Notices=group(['#','Message'],[...notices].map((w,i)=>row(i,[i+1,w],w,{readonly:true})));
  const coverage=engineeringCoverage(iso.job,doc);
  if(coverage.length)groups['Last solve']=group(['State','Case','Members','Finding'],coverage);
  const checks=componentChecks(iso.job);
  if(checks.length)groups['Component checks']=group(['Case','Member','Check','Result','Ratio'],checks);
  let inventory;
  Object.defineProperty(groups,'Inputs',{get(){return inventory??=engineeringInventory(doc,config,ready,settings,iso);}});
  return {groups,ready,runtime};
}
