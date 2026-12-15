// Explicit disclosed values only; no assumed units or line-level fallback.
const finite=Number.isFinite;
const unitValue=(value,units)=>{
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
const values={
  'TEMPERATURE-1':['temperature_C',v=>unitValue(v,{C:identity,F:n=>(n-32)*5/9})],
  'TEMPERATURE-2':['temperature2_C',v=>unitValue(v,{C:identity,F:n=>(n-32)*5/9})],
  'TEMPERATURE-3':['temperature3_C',v=>unitValue(v,{C:identity,F:n=>(n-32)*5/9})],
  'PRESSURE-1':['pressure_MPa',v=>unitValue(v,{KPA:n=>n/1000,MPA:identity,BAR:n=>n/10,BARG:n=>n/10,PSIG:n=>n*0.006894757293168})],
  'PRESSURE-2':['pressure2_MPa',v=>unitValue(v,{KPA:n=>n/1000,MPA:identity,BAR:n=>n/10,BARG:n=>n/10,PSIG:n=>n*0.006894757293168})],
  'CORROSION-ALLOWANCE':['corrosion_mm',v=>unitValue(v,{MM:identity,IN:n=>n*25.4})],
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

export function uxmlProcessProperties(component,singlePiece,verifiedGenericRigid,topology){
  const attrs=component.rawAttributes??{},source={},bad=[];
  for(const [key,[name,read]] of Object.entries(values)){
    if(!Object.hasOwn(attrs,key))continue;
    const v=read(attrs[key]);
    if(!finite(v)||(name.startsWith('temperature')?v<=-273.15:v<0))bad.push(key);
    else source[name]=v;
  }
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
