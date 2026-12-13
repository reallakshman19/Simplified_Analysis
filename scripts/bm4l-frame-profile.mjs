import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {pcdLocalStiffness3d} from '../src/core/pcd/pcdApi.js';

const REVIEWED_LFEA='ccfb42ff1c9e3a06534f1affd0f3e4419d413ff4';
export async function compileBm4lFrameBasis(lfea, archive, geometry) {
  const files=join(lfea,'src');
  const rev=execFileSync('git',['-C',lfea,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
  if(rev!==REVIEWED_LFEA)throw Error('Use the pinned, reviewed LFEA revision '+REVIEWED_LFEA+' to regenerate this benchmark profile.');
  if(execFileSync('git',['-C',lfea,'status','--porcelain','--untracked-files=no','--','src','benchmarks/LFEA/CAESAR_ACCDB'],{encoding:'utf8'}).trim())throw Error('Reviewed LFEA inputs have local changes.');
  const read=name=>import(pathToFileURL(join(files,name)).href);
  const p='core/linear-piping-analysis-consumer/';
  const {createLinearPipingAccdbSession,prepareLinearPipingAccdbPreFlight}=await read('workspace/linear-piping-accdb-intake.js');
  const {compileInputXmlProductionBendComponents}=await read(p+'inputxml-production-bend-components.js');
  const {inputXmlStiffnessFrameElementProfile}=await read(p+'inputxml-linear-stiffness-profile.js');
  const {PRODUCTION_CAPABILITY_PROFILE}=await read(p+'production-capability-profile.js');
  const {sealInputXmlProductionBendFactorAuthority}=await read(p+'inputxml-production-bend-factor-authority.js');
  const requestedCaseIds=['IXP-W','IXP-WP'];
  const {intake,sourceBundle}=createLinearPipingAccdbSession(archive.tables,{fileName:archive.fileName,requestedCaseIds});
  const pf=prepareLinearPipingAccdbPreFlight(intake,sourceBundle,{bourdonMode:'TRANSLATION_AND_ROTATION'});
  assert.notEqual(pf.status,'BLOCK');
  const {sourcePreparation,structuralPreparation}=pf.preparation;
  const compiled=compileInputXmlProductionBendComponents({sourcePreparation,structuralPreparation,
    frameElementProfile:inputXmlStiffnessFrameElementProfile(),capabilityProfile:PRODUCTION_CAPABILITY_PROFILE,
    factorAuthority:sealInputXmlProductionBendFactorAuthority({authorityId:'BM4L-SA-ARC',editionProfileId:'B31_3_2022_B31J_2017',sourceId:'BM4L_SOURCE_STIFFNESS',sourceRevision:'1',smooth90FlexibilityCorrection:true})});
  const xyz=p=>[p[0]*1000,-p[2]*1000,p[1]*1000], minus=(a,b)=>a.map((x,i)=>x-b[i]);
  const nodes=new Map(geometry.nodes.map(n=>[n.id,[n.x,n.y,n.z]]));
  const arcs=compiled.pipingComponents.map(b=>{
    const m=b.componentId.match(/\.E(\d+)\.BEND$/),owner='BEND-'+m?.[1];
    const s=geometry.segments.find(s=>s.meta.elbow?.sourceElbowId===owner);
    assert.ok(s&&s.meta.arc,'Missing source arc '+owner);
    const a=nodes.get(s.startNodeId),end=nodes.get(s.endNodeId);
    const {centerMm:c,normal:n,sweepRad:w}=s.meta.arc;
    const r=minus(a,c),q=[n[1]*r[2]-n[2]*r[1],n[2]*r[0]-n[0]*r[2],n[0]*r[1]-n[1]*r[0]];
    const sourcePoints=compiled.bendGeometryByComponent.get(b.componentId).points.map(xyz);
    if(Math.hypot(...minus(sourcePoints[0],a))>.01)sourcePoints.reverse();
    assert.ok(Math.hypot(...minus(sourcePoints.at(-1),end))<.01,owner+' tangent end');
    const chordCount=b.elements.length;
    assert.equal(sourcePoints.length,chordCount+1);
    sourcePoints.forEach((v,i)=>{
      const t=w*i/chordCount,expected=c.map((u,j)=>u+r[j]*Math.cos(t)+q[j]*Math.sin(t));
      assert.ok(Math.hypot(...minus(v,expected))<=.01,owner+' chord '+i);
    });
    let rigidity;
    for(const e of b.elements){
      const f=e.frameElement,{elasticModulus:E,shearModulus:G}=f.material,{area:A,secondMomentY:Iy,secondMomentZ:Iz,polarMoment:J}=f.section;
      const k=e.stiffnessCorrection.factor;
      assert.equal(e.stiffnessCorrection.kind,'BENDING_FLEXIBILITY_CORRECTION_V1');
      assert.equal(f.shearCorrection.y.value,.5);assert.equal(f.shearCorrection.z.value,.5);
      const next={EA_N:E*A,GJ_Nmm2:G*J*1e6,EIy_Nmm2:E*Iy*1e6/k,EIz_Nmm2:E*Iz*1e6/k,GAy_N:G*A/2,GAz_N:G*A/2};
      if(rigidity)assert.deepEqual(next,rigidity);else rigidity=next;
      const matrix=pcdLocalStiffness3d(f.geometry.length*1000,next.EA_N,next.EIy_Nmm2,next.GJ_Nmm2,null,
        {EIy:next.EIy_Nmm2,EIz:next.EIz_Nmm2},next);
      const flat=e.effectiveLocalStiffness;
      matrix.forEach((row,i)=>row.forEach((value,j)=>{
        const scale=k=>k%6<3?1000:1, expected=1000*flat[i*12+j]/(scale(i)*scale(j));
        assert.ok(Math.abs(expected-value)<=Math.max(1e-7,Math.abs(expected)*1e-12),owner+' matrix '+i+','+j);
      }));
    }
    return {owner,chordCount,rigidity};
  });
  assert.equal(arcs.length,12);
  return {method:'LFEA_TIMOSHENKO_V1',source:'LFEA '+rev+'; pinned BM4_L six-chord bends and CAESAR_PIPE_SHEAR_COEFFICIENT_2; checked against all 72 native elastic matrices.',arcs};
}
