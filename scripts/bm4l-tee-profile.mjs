// Source units: LFEA operates in metres, newtons and radians. SA uses
// model Z-up coordinates and N/mm/radian frame units.
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
export async function compileBm4lTeeProfile(lfea,archive){
 const read=name=>import(pathToFileURL(join(lfea,'src',name)).href);
 const {createLinearPipingAccdbSession,prepareLinearPipingAccdbPreFlight}=await read('workspace/linear-piping-accdb-intake.js');
 const {compileInputXmlProductionBranchModifiers}=await read('core/linear-piping-analysis-consumer/inputxml-production-branch-modifiers.js');
 const {sealInputXmlProductionBranchFactorAuthority}=await read('core/linear-piping-analysis-consumer/inputxml-production-branch-factor-authority.js');
 const requestedCaseIds=['IXP-W','IXP-WP','IXP-WPT'];
 const {intake,sourceBundle}=createLinearPipingAccdbSession(archive.tables,{fileName:archive.fileName,requestedCaseIds});
 const result=prepareLinearPipingAccdbPreFlight(intake,sourceBundle,{bourdonMode:'TRANSLATION_AND_ROTATION'});
 if(result.status==='BLOCK')throw Error('LFEA did not prepare the pinned tee authority.');
 const {sourcePreparation,structuralPreparation}=result.preparation;
 const compiled=compileInputXmlProductionBranchModifiers({sourcePreparation,structuralPreparation,
   factorAuthority:sealInputXmlProductionBranchFactorAuthority({authorityId:'BM4L-SA-TEE',editionProfileId:'B31_3_2022_B31J_2017',sourceId:'BM4L_SOURCE_TEES',sourceRevision:'1'})});
 const xyz=(v,f=1)=>[v[0]*f,-v[2]*f,v[1]*f];
 const id=m=>m.sourceSegmentId.replace('ACCDB.','');
 const mods=[...compiled.modifierByElementId.values()];
 const tees=mods.filter(x=>x.role==='BRANCH').map(m=>{
   const [spring]=m.rotationalSprings;
   if(m.rotationalSprings.length!==1||spring.dof!=='RY'||spring.end!==m.junctionEnd)throw Error('Unsupported branch spring arrangement '+m.sourceSegmentId);
   return {nodeId:'N:'+m.junctionNodeId,branchId:id(m),end:m.junctionEnd==='I'?'START':'END',offsetMm:xyz(m.rigidOffset,1000),
    referenceY:xyz(m.referenceVector),spring_NmmPerRad:spring.stiffness*1000,
    runIds:mods.filter(x=>x.role==='RUN'&&x.junctionNodeId===m.junctionNodeId).map(id).sort(),
    source:m.factorSourceIdentity.ruleId+' / '+m.factorResultSemanticHash};
 });
 if(tees.length!==2||!['N:20160','N:20295'].every(n=>tees.some(t=>t.nodeId===n)))throw Error('Pinned BM4_L tee coverage did not match the two audited junctions.');
 return tees;
}
