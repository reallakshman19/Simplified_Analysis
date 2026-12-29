// Field order is fixed here; node and segment order remain exactly as the solver sees them.
const fields=Object.freeze([
  'nodes','segments','fittingData','params','importDiagnostics','includeSIF','expansionRule',
  'calcMethod','forceConvention','ignoreShortDrops','frictionFactor','verticalAxis',
  'supportLoadMethod','nozzleLoadBasis','weightDefaults','loadCases','codeBasis','flangeCheck',
  'sketcherInput','sourceOrientationReceipt','supportReviewReceipt','temperatureBasis','archivedSourceSketch','sourceCustodyWitness','sourceCriticalHolds','sourceArchiveRequired',
]);
const select=(state,settings)=>({
  ...Object.fromEntries(fields.map(k=>[k,state[k]])),
  // Source-independent authored archives are not solver authority and can be
  // very large. Bind retained source-bearing archives only.
  archivedSourceSketch:state.archivedSourceSketch?.document?.sourceModel?state.archivedSourceSketch:null,
  sketcherInput:state.sketcherInput??state.savedSketcherInput??null,
  settings,
});

function fingerprint(text){
  // The short code is for the UI/receipt only. Publication checks the exact input text.
  let a=2166136261,b=0x9e3779b9;
  for(let i=0;i<text.length;i++){
    const x=text.charCodeAt(i);
    a=Math.imul(a^x,16777619);
    b=Math.imul(b^x,2246822519);
  }
  return '3DC-'+[a,b].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('');
}

export const analysisFieldWitness=state=>Object.fromEntries([...fields,'savedSketcherInput'].map(k=>[k,state[k]]));

export function changedAnalysisFields(a,b){
  return a.savedSketcherInput!==b.savedSketcherInput||fields.some(k=>a[k]!==b[k]);
}

export function captureAnalysisInput(state,settings,revision){
  const text=JSON.stringify(select(state,settings));
  const input=JSON.parse(text);
  const receipt={
    schema:'3d-calc-input-receipt/v1',fingerprint:fingerprint(text),revision,
    sketchRevision:input.sketcherInput?.revision??null,
    scope:input.sketcherInput?.scope??input.sourceCustodyWitness?.scope??'3D_CALC_MODEL',
    nodes:Object.keys(input.nodes??{}).length,pieces:input.segments?.length??0,
    verticalAxis:input.verticalAxis,method:input.calcMethod,supportMethod:input.supportLoadMethod,
    reviewedSupports:input.supportReviewReceipt?.mappedStations??0,
  };
  return {input,receipt,matches:(current,currentSettings)=>text===JSON.stringify(select(current,currentSettings))};
}

export const reviewFrameMessage='Reviewed restraints use a different up-axis. Restore that axis, or re-review and re-send the model from Sketcher.';
export function reviewFrameMismatch(state){
 const r=state.supportReviewReceipt;
 return r?.mappedStations>0&&Boolean(r.verticalAxis)&&r.verticalAxis!==state.verticalAxis;
}