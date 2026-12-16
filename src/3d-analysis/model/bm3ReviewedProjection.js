const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// A recalculation may replace reviewed mechanical factors, not the imported
// physical route, load case, restraint declarations, or source receipt.
export function acceptBm3Reprojection(source,{payload,conversion},request){
 const original=source.project, candidate=conversion.project;
 if(conversion.accdbSha256!==source.expectedDigest||conversion.uxmlSha256!==source.uxmlSha256||
    payload!==source.payload||candidate?.jobProfileSha256!==original.jobProfileSha256||
    !same(candidate?.sustainedReplay,original.sustainedReplay)||candidate?.sourceEdition!==original.edition||
    !same(candidate?.projectionOverride,request)||candidate.edition!==(request.edition??original.edition)||
    candidate.bourdon!==original.bourdon||!same(candidate.thermalBasis,original.thermalBasis)||
    candidate.includeRigidTeeLoad!==original.includeRigidTeeLoad)
  throw Error('Recalculated mechanics do not match the original model, case or requested change.');
 const before=original.mechanicalInputs, after=candidate.mechanicalInputs;
 if(!same(before.members,after.members)||!same(before.boundaries,after.boundaries))
  throw Error('Recalculation changed source members or boundary inputs.');
 if(!request.edition){
  const target=request.unflanged?.owner;
  const rest=({bends,...basis})=>({...basis,bends:bends.filter(b=>b.owner!==target)});
  if(!same(rest(before),rest(after)))throw Error('Flange recalculation changed mechanics outside the selected bend.');
 }
 if(request.unflanged){
  const b=after.bends.find(b=>b.owner===request.unflanged.owner);
  if(b?.flangedEnds?.count!==0||b.flangedEnds.pointer!==request.unflanged.pointer||b.flangedEnds.sourceCount!==1)
   throw Error('The selected flange correction was not removed from the requested bend.');
 }
 return {...source,project:candidate,reference:[],referenceOutputs:undefined};
}
