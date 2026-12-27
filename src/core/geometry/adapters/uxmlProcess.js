// Explicit disclosed values only; no assumed units or line-level fallback.
// A unit is disclosed either inline ("250 C") or, for a bare number, by the
// document <Units> header for that quantity (UXML temperature / pressure /
// length). A bare number with no declared unit is still rejected.
const finite=Number.isFinite;
const NUMBER=/^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?)\s*$/i;
const unitValue=(value,units,declared)=>{
  const bare=typeof value==='number'?value:typeof value==='string'&&NUMBER.test(value)?Number(value):null;
  if(bare!==null){const convert=typeof declared==='string'&&units[declared.trim().replace(/^°/,'').toUpperCase()];return convert&&finite(bare)?convert(bare):null;}
  if(typeof value!=='string')return null;
  const m=/^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?)\s*°?([A-Z/]+)\s*$/i.exec(value);
  const convert=m&&units[m[2].toUpperCase()];
  return convert&&finite(Number(m[1]))?convert(Number(m[1])):null;
};
const positiveOrZero=value=>{
  if((typeof value!=='number'&&typeof value!=='string')||(typeof value==='string'&&!value.trim()))return null;
  const n=Number(value);
  return finite(n)&&n>=0?n:null;
};
const identity=n=>n;
const TEMP={C:identity,F:n=>(n-32)*5/9};
const PRESS={KPA:n=>n/1000,MPA:identity,BAR:n=>n/10,BARG:n=>n/10,PSIG:n=>n*0.006894757293168};
const LENGTH={MM:identity,IN:n=>n*25.4};
const values={
  'INSTALLATION-TEMPERATURE':['temperatureInstall_C',(v,d)=>unitValue(v,TEMP,d?.temperature)],
  'EXTERNAL-PRESSURE':['externalPressure_MPa',(v,d)=>unitValue(v,PRESS,d?.pressure)],
  'TEMPERATURE-1':['temperature_C',(v,d)=>unitValue(v,TEMP,d?.temperature)],
  'TEMPERATURE-2':['temperature2_C',(v,d)=>unitValue(v,TEMP,d?.temperature)],
  'TEMPERATURE-3':['temperature3_C',(v,d)=>unitValue(v,TEMP,d?.temperature)],
  'PRESSURE-1':['pressure_MPa',(v,d)=>unitValue(v,PRESS,d?.pressure)],
  'PRESSURE-2':['pressure2_MPa',(v,d)=>unitValue(v,PRESS,d?.pressure)],
  'CORROSION-ALLOWANCE':['corrosion_mm',(v,d)=>unitValue(v,LENGTH,d?.length)],
  'MATERIAL-DENSITY-KG-M3':['metalDensity_kg_m3',positiveOrZero],
  'FLUID-DENSITY-KG-M3':['fluidDensity_kg_m3',positiveOrZero],
  'INSULATION-THICKNESS':['insulation_mm',positiveOrZero],
  'INSULATION-DENSITY-KG-M3':['insulationDensity_kg_m3',positiveOrZero],
  'DRY-MASS-KG':['dryMass_kg',positiveOrZero],
};

// A named body from an ACCDB rigid row has a gravity rule independent of
// equivalent-section stiffness. Catalog and user-authored UXML do not inherit it.
function caesarNamedRigidWeight(component,topology,dryMassKg){
  const a=component.rawAttributes??{};
  if(!['VALVE','FLANGE'].includes(component.type)||topology?.kind!=='SPAN'||typeof a['ACCDB-SHA256']!=='string'||!/^[a-f0-9]{64}$/i.test(a['ACCDB-SHA256']))return null;
  let row;
  try{row=JSON.parse(a['ACCDB-SOURCE-RECORD']);}catch{return null;}
  const pointer=row?.rawAttributes?.RIGID_PTR;
  if(!Number.isInteger(pointer)||pointer<=0||component.id!=='E'+row?.accdbElementId||row.fromNodeId!==topology.i||row.toNodeId!==topology.j||!Array.isArray(row.childFeatures))return null;
  const rigid=row.childFeatures.filter(child=>child?.kind==='RIGID');
  const raw=rigid.length===1?rigid[0].rawAttributes:null;
  const type=raw?.TYPE;
  if(typeof type!=='string'||!(component.type==='VALVE'?/^valve$/i:/^flange(?: pair)?$/i).test(type.trim())||
     !Number.isFinite(raw.WEIGHT)||raw.WEIGHT<0||(raw.WEIGHT===0)!==(dryMassKg===0))return null;
  return {basis:'CAESAR_ACCDB_NAMED_RIGID',pointer,sourceType:type.trim(),dryMassKg};
}

export function uxmlProcessProperties(component,singlePiece,verifiedGenericRigid,topology,documentUnits=null){
  const attrs=component.rawAttributes??{},source={},bad=[];
  for(const [key,[name,read]] of Object.entries(values)){
    if(!Object.hasOwn(attrs,key))continue;
    const v=read(attrs[key],documentUnits);
    if(!finite(v)||(name.startsWith('temperature')?v<=-273.15:v<0))bad.push(key);
    else source[name]=v;
  }
  if(Object.hasOwn(attrs,'PRESSURE-AXIAL-BASIS')){
    const basis=attrs['PRESSURE-AXIAL-BASIS'];
    if(typeof basis==='string'&&basis.trim())source.pressureAxialBasis=basis.trim();
    else bad.push('PRESSURE-AXIAL-BASIS');
  }
  if(attrs.SOURCE==='pipetools-iso3d'){source.sourceWriter='PIPETOOLS_ISO3D';if(typeof attrs.MATERIAL==='string'&&attrs.MATERIAL.trim())source.sourceMaterial=attrs.MATERIAL.trim();}
  const processBasisErrors=bad.filter(k=>['INSTALLATION-TEMPERATURE','EXTERNAL-PRESSURE','PRESSURE-AXIAL-BASIS'].includes(k));
  if(processBasisErrors.length)source.processBasisErrors=processBasisErrors;
  const dryApproved=singlePiece&&(['VALVE','FLANGE'].includes(component.type)||verifiedGenericRigid?.basis==='CAESAR_ACCDB_UNSPECIFIED')&&source.dryMass_kg!=null;
  if(source.dryMass_kg!=null&&!dryApproved)bad.push('DRY-MASS-KG (unassigned: shared or unsupported component body)');
  const digest=attrs['ACCDB-SHA256'];
  if(typeof digest==='string'&&/^[a-f0-9]{64}$/i.test(digest)){
    source.accdbSha256=digest;
    if(attrs['ACCDB-ELASTIC-P1']){
      let x;
      try{x=JSON.parse(attrs['ACCDB-ELASTIC-P1']);}catch{/* An invalid declaration cannot drive stiffness. */}
      if(x?.material===attrs.MATERIAL&&typeof x?.material==='string'&&finite(x.E_MPa)&&x.E_MPa>0&&
        finite(x.poisson)&&x.poisson>-1&&x.poisson<.5)source.accdbElastic={E_MPa:x.E_MPa,poisson:x.poisson,material:x.material};
      else bad.push('ACCDB-ELASTIC-P1');
    }
  }
  const namedRigid=dryApproved?caesarNamedRigidWeight(component,topology,source.dryMass_kg):null;
  if(namedRigid)source.caesarRigidWeight=namedRigid;
  if(!bad.length&&!Object.keys(source).length)return {properties:{},bad};
  return {properties:{
    sourceProcess:{format:'UXML',sourceComponentId:component.id,caseIndex:1,...source},
    ...(source.metalDensity_kg_m3>0?{materialDensity_kg_m3:source.metalDensity_kg_m3}:{}),
    ...(source.fluidDensity_kg_m3!=null?{fluidDensity_kg_m3:source.fluidDensity_kg_m3}:{}),
    ...(source.insulation_mm!=null?{insulationThickness_mm:source.insulation_mm}:{}),
    ...(source.insulationDensity_kg_m3>0?{insulationDensity_kg_m3:source.insulationDensity_kg_m3}:{}),
    ...(dryApproved?{component:{componentWeight_kg:source.dryMass_kg,weightIncludesBody:true}}:{}),
  },bad};
}

export function sourceProcessPressureIssue(p){
 if(p?.processBasisErrors!=null&&(!Array.isArray(p.processBasisErrors)||p.processBasisErrors.some(k=>k==='EXTERNAL-PRESSURE'||k==='PRESSURE-AXIAL-BASIS')))return 'invalid declared source pressure basis';
 if(p?.externalPressure_MPa!==undefined&&p.externalPressure_MPa!==0)return 'nonzero or invalid declared external pressure is outside this native source case';
 if(p?.pressureAxialBasis!==undefined&&p.pressureAxialBasis!=='CLOSED_END_EXTENSION')return 'declared source axial pressure basis '+p.pressureAxialBasis+' is outside the native closed-end extension case';
 return null;
}
