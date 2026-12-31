// Link actual solver diagnostics to the editable physical member. Partial
// coverage and failed assessments do not become preflight input blockers.
export function engineeringCoverage(job,doc){
 const rows=[],raw=job?.raw?.raw,results=raw?.results;
 if(!results||job.status!=='DONE')return rows;
 const valid=new Set(doc.segments.map(s=>s.id));
 const add=(state,run,ids,detail,field)=>{
  const targets=[...new Set(ids.map(id=>valid.has(id)?id:id.split('::arc:')[0]).filter(id=>valid.has(id)))];
  if(!targets.length)return;
  rows.push({id:'coverage-'+rows.length,cells:[state,run,targets.length,detail],value:targets.join(', '),
   readonly:true,jump:'Members',target:targets[0],targets,field,note:detail});
 };
 if(job.result?.solverId==='spatial-frame-3d'){
  for(const [id,member] of Object.entries(job.result.elementStresses??{})){
   if(member.ratio>1&&valid.has(id)&&!results.rigidResults?.[id]?.sectionAssessment)
    add('Failed','Frame',[id],id+' · frame stress ratio '+member.ratio.toFixed(3),'meta.allowableMPa');
  }
 }
 const cases=results.cases??{Frame:{frame:results.frame??raw}};
 for(const [name,c] of Object.entries({...cases,...results.ranges})){
  const frame=c.frame,coverage=frame?.results?.coverage;
  const members=Object.entries(c.members??{});
  for(const [id,m] of members.filter(([,m])=>m.status==='FAILED').sort((a,b)=>b[1].ratio-a[1].ratio)){
   const value=v=>Number.isFinite(v)?v.toFixed(3):'unavailable';
   add('Failed',name,[id],id+' · stress '+value(m.stressMPa)+' MPa · ratio '+value(m.ratio));
  }
  add('Partial',name,members.filter(([,m])=>m.status==='PARTIAL').map(([id])=>id),
   'Incomplete local assessment. Check rigid bodies, reducers and the case warnings.');
  if(!coverage)continue;
  for(const [id,rigid] of Object.entries(frame.results.rigidResults??{})){
   const check=rigid.sectionAssessment;
   if(check?.status==='FAILED'&&c.members?.[id]?.status!=='FAILED')
    add('Failed',name,[id],id+' · rigid assessment ratio '+check.ratio.toFixed(3),'meta.rigidSection.allowableMPa');
  }
  add('Partial',name,coverage.incompletePressure,'Pressure recovery incomplete. Check axial basis and taper model.','meta.axialBasis');
  add('Partial',name,[...coverage.missingRigidMass,...coverage.unavailableDry],'Dry mass unavailable. Verify source and mass ownership.','meta.massKg');
  add('Review',name,coverage.unavailableFluid,'Fluid mass unavailable. Verify density and internal volume.','meta.fluidVolumeMm3');
  add('Review',name,coverage.unavailableInsulation??[],'Check insulation thickness, density and rigid envelope OD.','meta.insulationMm');
  add('Review',name,coverage.assumedDry??[],'Material density assumed. Enter a sourced density.','meta.densityKgM3');
  add('Review',name,coverage.suggestedInsulation??[],'Suggested insulation. Verify density and rigid envelope OD.','meta.insulationDensityKgM3');
  add('Review',name,coverage.suggestedFluid??[],'Suggested fluid data applied. Confirm phase, cavity volume and fill.','meta.fluidDensityKgM3');
  add('Partial',name,coverage.unverifiedBodies??[],'Verify component data and enter sourced hotspot coefficients.','meta.rigidSection.coverageSource');
  const bends=frame.warnings.filter(w=>w.includes(': Automatic bend factors unavailable')).map(w=>w.split(': Automatic')[0]);
  add('Partial',name,bends,'Bend method outside applicability. Check angle, end conditions and sourced factors.','meta.bendFactors');
 }
 for(const leg of results.legResults??[]){
  if(leg.ratio>1)add('Failed','Screen',[leg.segmentId],leg.segmentId+' · screening ratio '+leg.ratio.toFixed(3));
 }
 return rows;
}

export function componentChecks(job){
 const raw=job?.raw?.raw,results=raw?.results,rows=[];
 if(!results||job.status!=='DONE')return rows;
 const format=v=>Number.isFinite(v)?v.toFixed(3):'—';
 for(const [name,c] of Object.entries(results.cases??{Frame:{frame:results.frame??raw}})){
  const r=c.frame?.results;
  if(!r)continue;
  function push(id,kind,detail,field,value,ratio){
   rows.push({id:JSON.stringify([name,id,kind]),cells:[name,id,kind,detail,format(ratio)],value,readonly:true,
    jump:'Members',target:id,field,note:'Last solved state. Verify inputs and rerun after editing.'});
  }
  function transfers(id,solid,limit){
   if(!solid?.fine?.uniform)return;
   for(const [key,label] of [['uniform','Uniform end shear'],['tangential','Tangential shear flow']]){
    const peak=solid.fine[key];
    push(id,label,format(peak.stressMPa)+' MPa · '+format(peak.positionMm)+' mm',
     'meta.localSolid',peak,limit>0?peak.stressMPa/limit:null);
   }
  }
  for(const [id,item] of Object.entries(r.rigidResults??{})){
   const check=item.sectionAssessment;
   const solid=check?.solid;
   transfers(id,solid,c.members?.[id]?.allowableMPa??check?.allowableMPa);
   if(solid)push(id,'Body solid',solid.peak?format(solid.stressMPa)+' MPa · mesh Δ '+format(solid.meshChangePct)+'%':solid.warnings[0],
    'meta.localSolid',solid,solid.stressMPa/(c.members?.[id]?.allowableMPa??check.allowableMPa));
   if(check&&item.mass)push(id,'Rigid fluid',format(item.mass.fluidKg)+' kg · '+item.mass.fluidBasis,'meta.fluidVolumeMm3',item.mass);
   if(check){
    const member=c.members?.[id]??check;
    push(id,member.basis==='SUPPLIED_GLOBAL_ROOT_INFLUENCE'?'Body hotspot':member.basis==='RIGID_SOLID_ENVELOPE'?'Body controls':'Root envelope',format(member.stressMPa)+' MPa',
     'meta.rigidSection.odMm',check,member.ratio);
   }
  }
  for(const [id,item] of Object.entries(r.elementResults??{})){
   const check=item.reducerRecovery;
   if(check?.solid){
    const solid=check.solid;
    transfers(id,solid,c.members?.[id]?.allowableMPa);
    push(id,'Reducer solid',solid.peak?format(solid.stressMPa)+' MPa · mesh Δ '+format(solid.meshChangePct)+'%':solid.warnings[0],
     'meta.localSolid',solid,solid.stressMPa/c.members?.[id]?.allowableMPa);
   }
   if(check)push(id,'Reducer',format(check.peak?.result.governing.vonMisesMPa)+' MPa','meta.reducerSection.coneLengthMm',check,c.members?.[id]?.ratio);
  }
  for(const [id,item] of Object.entries(r.componentResults??{})){
   const f=item.fittingResolution?.factors;
   if(f)push(id,'Bend','SIF '+format(f.sifInPlane)+' / '+format(f.sifOutOfPlane),'meta.bendFactorMethod',f);
  }
 }
 return rows.sort((a,b)=>Number(b.cells[4]>1)-Number(a.cells[4]>1));
}
