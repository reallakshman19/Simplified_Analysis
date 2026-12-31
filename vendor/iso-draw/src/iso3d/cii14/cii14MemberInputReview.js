// Bounded source element-property review. Original neutral inputs, not
// case definitions or inferred material properties. Zero can be unspecified.
const label=x=>(x??'').trim().replace(/[.\s]/g,'').toUpperCase();
const finite=Number.isFinite;
const check=(ok,why)=>{if(!ok)throw Error(why);};
const factor=(unit,value)=>{
 const pair={KPA:[.001,6.89476],MPA:[1,.00689476],BARS:[.1,.0689476],BAR:[.1,.0689476]}[unit];
 check(pair&&finite(value)&&Math.abs(value-pair[1])<.0001*Math.max(1,pair[1]),'Source pressure/modulus unit conversion does not match its label.');return pair[0];
};
export function decodeCii14NativeMemberInputs(s,fields,elementCount,materials,allowables){
 try {
  const el=s.get('ELEMENTS'),u=s.get('UNITS'),row0=fields(u?.rows[0],6).values,row1=fields(u?.rows[1],6).values,row2=fields(u?.rows[2],6).values;
  check(el&&el.rows.length===15*elementCount,'Unqualified CII14 member layout.');
  const pressureUnit=label(u.rows[14]),modulusUnit=label(u.rows[15]),pressureToMPa=factor(pressureUnit,row1[2]),modulusToMPa=factor(modulusUnit,row1[3]);
  check(label(u.rows[12])==='C'&&Math.abs(row1[0]-5/9)<.001&&Math.abs(row1[1]+160/9)<.001,'Source temperature scale not qualified.');
  check([16,17,18].every(i=>['KG/CUCM','KGCUCM'].includes(label(u.rows[i])))&&[row1[4],row1[5],row2[0]].every(x=>Math.abs(x-.02768)<.0001),'Source kg/cm³ densities not verified.');
  check(Array.isArray(materials)&&materials.length===elementCount,'Native material ID array must match element inventory.');
  const codes=new Map((allowables??[]).map(x=>[x.record,x.pipingCodeId]));
  const rows=[];
  for(let i=0;i<elementCount;i++){
   const k=15*i,v=Array.from({length:8},(_,j)=>fields(el.rows[k+j],6).values).flat(),p=fields(el.rows[k+13],6).values,ptr=p[3];
   check(Number.isInteger(ptr)&&ptr>=0&&(ptr===0||codes.has(ptr)),'Invalid original allowable auxiliary pointer.');
   const material=materials[i];check(material.element===i+1,'Material element identity disagreement.');
   const code=ptr?codes.get(ptr):null;
   rows.push({element:i+1,sourceLine:el.line+k+1,from:v[0],to:v[1],odMm:v[5],wallMm:v[6],insulationMm:v[7],corrosionMm:v[8],temperatureOrExpansionRaw:v.slice(9,18),
    // Keep all raw ordinals; explicit source case combination not inferred.
    pressureVectorsMPa:v.slice(18,27).map(x=>x*pressureToMPa),coldModulusRawMPa:v[27]*modulusToMPa,coldModulusMPa:v[27]>0?v[27]*modulusToMPa:null,
    poissonRaw:v[28],poisson:v[28]>0&&v[28]<.5?v[28]:null,
    pipeDensityRawKgM3:v[29]*1e6,pipeDensityKgM3:v[29]>0?v[29]*1e6:null,pipeDensityStatus:v[29]===0?'ZERO_UNSPECIFIED':v[29]>0&&v[29]*1e6<1?'TINY_EXPLICIT_REVIEW_REQUIRED':v[29]>0?'RECORDED':'INVALID',insulationDensityRawKgM3:v[30]*1e6,fluidDensityRawKgM3:v[31]*1e6,
    millToleranceRaw:v.slice(32,34),hydroPressureMPa:v[35]*pressureToMPa,hotModulusRawMPa:v.slice(36,45).map(x=>x*modulusToMPa),materialId:material.materialId,allowablePointer:ptr,explicitCodeId:code,
    zeroSemantics:'NATIVE_ZERO_MAY_MEAN_UNSPECIFIED_NO_AUTOMATIC_DEFAULT'});
  }
  return {status:'NATIVE_FIELDS_REVIEWED',rows,units:{pressureUnit,modulusUnit,pressureToMPa,modulusToMPa,density:'kg/cm3→kg/m3'},authority:'READ_ONLY_ORIGINAL_ORDINALS_NOT_CASE_OR_CODE_SELECTION'};
 }catch(e){return {status:'HOLD',message:String(e.message??e),rows:[]};}
}
