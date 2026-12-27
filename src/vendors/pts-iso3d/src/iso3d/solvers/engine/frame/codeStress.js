import { isB31JElbowMethod } from '../props/bendFactors.js';
import { circularSection } from '../props/sectionProps.js';
import { interpolateCurve,validCurve } from '../props/materialProps.js';
import { recoverMemberSections } from './memberRecovery.js';

// ASME B31.3-2022 319.4.4 eqs. 17–18, 320.2 eqs. 23a–d.
// Equation evaluation on supplied frame forces, not a full code compliance assessment.
// Reference: Bentley AutoPIPE B31.3-2022 sustained and expansion stress documentation.
export const B313_2022='ASME B31.3-2022';
const finite=Number.isFinite,positive=v=>finite(v)&&v>0;
const identity=v=>String(v??'').trim().toUpperCase();
const supplied=v=>v!==null&&v!==undefined&&v!=='';

// Equal known pressure states only; zero pressure needs no thrust ownership.
export function sameDisplacementPressure(hot,cold){
 if(!hot||!cold||![hot.pressureMPa,cold.pressureMPa].every(v=>Number.isFinite(v)&&v>=0)||hot.pressureMPa!==cold.pressureMPa)return false;
 if((hot.externalMPa??0)!==(cold.externalMPa??0)||[hot.externalMPa,cold.externalMPa].some(v=>v!=null&&(!Number.isFinite(v)||v!==0)))return false;
 if(hot.pressureMPa===0)return true;
 return ['MEMBRANE','ALREADY_IN_FRAME'].includes(hot.pressureAxialBasis)&&hot.pressureAxialBasis===cold.pressureAxialBasis;
}

export function resolveCodeAllowable({spec={},material,edition,temperatureF,category}={}){
 const missing=reason=>({valueMPa:null,basis:'UNAVAILABLE',source:null,warning:reason});
 if(!identity(material)||identity(spec.material)!==identity(material)||spec.edition!==edition||!String(spec.allowableSource??'').trim())return missing('Allowable source must identify the exact material/product form and selected code edition.');
 if(!['SUSTAINED','OCCASIONAL','DISPLACEMENT_RANGE'].includes(category))return missing('No applicable code allowable for this load category.');
 const explicit=category==='DISPLACEMENT_RANGE'?spec.rangeAllowableMPa:category==='OCCASIONAL'?spec.occasionalAllowableMPa:spec.sustainedAllowableMPa;
 if(supplied(explicit))return positive(explicit)?{valueMPa:explicit,basis:'USER_SUPPLIED_CATEGORY_ALLOWABLE',source:spec.allowableSource}:missing('Invalid explicit category allowable.');
 if(category==='OCCASIONAL')return missing('Provide applicable occasional allowable including duration/event basis; basic hot allowable alone is insufficient.');
 if(category==='DISPLACEMENT_RANGE')return missing('Provide the applicable displacement range allowable (including fatigue factor); basic hot allowable is not a range allowable.');
 if(!validCurve(spec.allowableCurveMPa)||!spec.allowableCurveMPa.every(([,v])=>positive(v)))return missing('Basic allowable curve missing or invalid.');
 const valueMPa=interpolateCurve(spec.allowableCurveMPa,temperatureF,'unavailable');
 return positive(valueMPa)?{valueMPa,basis:'USER_SOURCED_GRADE_CURVE',source:spec.allowableSource}:missing('Metal temperature outside allowable table or unavailable; no extrapolation.');
}

// Compare the actual constitutive and factor basis, not serialization order or unrelated metadata.
export function sameRangeFittingBasis(hot,cold){
 const a=hot?.bendFactors,b=cold?.bendFactors;if(!a||!b)return false;
 const keys=['method','source','flexibilityInPlane','flexibilityOutOfPlane','sifAxial','sifInPlane','sifOutOfPlane','sifTorsion','pressureCorrection','pressureMPa','modulusMPa','rigidEnds','flexibilityOption'];
 return keys.every(k=>(a[k]??null)===(b[k]??null))&&['edition','ends','source','k','i'].every(k=>(a.rigidCorrection?.[k]??null)===(b.rigidCorrection?.[k]??null));
}
function sectionForCode(section,spec,range){
 if(!section)return null;
 const nominal=circularSection({od:section.odMm,wall:section.nominalWallMm});
 if(!nominal||section.taper)return null;
 if(range)return {A:nominal.area,Z:nominal.sectionModulus,id:nominal.id,basis:'NOMINAL'};
 const inside=spec.internalAllowanceMm,outside=spec.externalAllowanceMm;
 if(![inside,outside].every(v=>finite(v)&&v>=0))return null;
 const inner=nominal.id+2*inside,outer=nominal.od-2*outside;
 const z=circularSection({od:outer,wall:(outer-inner)/2});
 const a=circularSection({od:nominal.od,wall:(nominal.od-inner)/2});
 return z&&a?{A:a.area,Z:z.sectionModulus,id:inner,basis:'NOMINAL_LESS_APPLICABLE_ALLOWANCES'}:null;
}

export function evaluateB313Member({member,source,settings={},category,pressureMPa,pressureAxialBasis,endForces,distributedLoad,distributedVariation,coldMember,complete=true,displacementOnly=false,recoverPeak,occasionalIncludesSustained=false}={}){
 const edition=settings.codeEdition;
 if(!edition||edition==='SCREENING')return null;
 const warnings=[],range=category==='DISPLACEMENT_RANGE',equation=range?'319.4.4 (17–18)':category==='OCCASIONAL'?'302.3.6(a), 320.2 (23a–d)':'320.2 (23a–d)';
 const componentType=String(source?.type??member?.type??'').toUpperCase(),codeSource=source?.meta?.codeProperties??{},assessmentSource={memberId:source?.id??null,componentType,material:member?.propertyTrace?.material??source?.material??null,referenceModulusMPa:range?codeSource.referenceModulusMPa??null:null,internalAllowanceMm:range?null:codeSource.internalAllowanceMm??null,externalAllowanceMm:range?null:codeSource.externalAllowanceMm??null,declaredFactorSource:codeSource.factorSource??null,flexibilitySource:member?.bendFactors?.source??source?.meta?.bendFactors?.source??null};
 const out={edition,equation,assessmentSource,stressMPa:null,allowableMPa:null,ratio:null,positionMm:null,status:'PARTIAL',warnings};
 const unavailable=w=>{warnings.push(w);return out;};
 if(edition!==B313_2022)return unavailable('Selected edition has no implemented equation evaluator.');
 if(!range&&!['SUSTAINED','OCCASIONAL'].includes(category))return null;
 if(member?.curveRecord&&!recoverPeak)return unavailable('Native curved indexed section recovery unavailable for this result; actual nominal curved section results retained.');
 if(category==='OCCASIONAL'&&!occasionalIncludesSustained){warnings.push('Occasional state not declared as combined sustained plus occasional loading.');complete=false;}
 const spec=source?.meta?.codeProperties??{},type=String(source?.type??member.type??'').toUpperCase();
 const bend=Boolean(source?.meta?.arc)&&['PIPE','ELBOW','BEND','ARC'].includes(type);
 const straight=type==='PIPE'&&!source?.meta?.arc;
 if(!straight&&!bend)return unavailable('Component-specific code section and factor model not implemented; nominal results retained.');
 const sec=sectionForCode(member.recoverySection,spec,range);
 if(!sec)return unavailable('Code section unavailable: supply applicable internal/external allowances for sustained stress, or valid nominal section.');
 const prefix=range?'range':'sustained';
 const keys=['Axial','InPlane','OutOfPlane','Torsion'];
 const derived=isB31JElbowMethod(member.bendFactors?.method)?member.bendFactors:null;
 const computed=derived?(range?[derived.sifAxial,derived.sifInPlane,derived.sifOutOfPlane,derived.sifTorsion]:[1,Math.max(1,0.75*derived.sifInPlane),Math.max(1,0.75*derived.sifOutOfPlane),1]):[];
 const factors=keys.map((k,i)=>spec[prefix+k]??(straight?1:computed[i]??null));
 if(!factors.every(v=>finite(v)&&v>=1))return unavailable('Four applicable axial, in-plane, out-of-plane and torsional indices are required.');
 if(((bend&&!derived)||keys.some(k=>supplied(spec[prefix+k])))&&(!String(spec.factorSource??'').trim()||spec.edition!==edition))return unavailable('Supplied component indices require a source and matching edition.');
 if(straight&&factors[1]!==factors[2])return unavailable('Straight section requires equal directional indices unless a defined component plane is modeled.');
 if(bend){const k=member.bendFactors??source.meta.bendFactors;if(!String(k?.source??'').trim()||![k.flexibilityInPlane,k.flexibilityOutOfPlane].every(v=>finite(v)&&v>=1)){warnings.push('Bend flexibility basis incomplete; equation computed from available frame forces only.');complete=false;}}
 const [ia,ii,io,it]=factors;
 const f=[...(endForces??member.localEndForces??[])],q=[...(distributedLoad??member.distributedLoad??[])];
 let axialOffsetN=0;
 if(!recoverPeak&&(f.length!==12||q.length!==3||![...f,...q].every(finite)))return unavailable('Member force result unavailable.');
 if(!range){
   if(!finite(pressureMPa)||pressureMPa<0){warnings.push('Internal pressure unavailable; equation uses available mechanical forces only.');complete=false;}
   else if(pressureMPa>0){
     if(pressureAxialBasis==='MEMBRANE'){axialOffsetN=pressureMPa*Math.PI*sec.id**2/4;if(!recoverPeak)f[0]-=axialOffsetN;if((settings.pressureSurfaces??[]).length){warnings.push('Check axial pressure ownership: explicit pressure surfaces also present.');complete=false;}}
     else if(pressureAxialBasis!=='ALREADY_IN_FRAME'){warnings.push('Longitudinal pressure force ownership unspecified.');complete=false;}
   }
 }else{
   const hotMaterial=member.propertyTrace?.material??source?.material,coldMaterial=coldMember?.propertyTrace?.material;
   if(identity(coldMaterial)&&identity(hotMaterial)&&identity(coldMaterial)!==identity(hotMaterial)){warnings.push('Endpoint material identities differ; common displacement-range material basis not established.');complete=false;}
   const reference=spec.referenceModulusMPa;
   if(!positive(reference)||!coldMember||![member.E_MPa,coldMember.E_MPa].every(v=>finite(v)&&Math.abs(v-reference)<=1e-8*reference)){warnings.push('Endpoint forces not established at the specified 70°F reference modulus.');complete=false;}
   if(bend&&!sameRangeFittingBasis(member,coldMember)){warnings.push('Endpoint bend factors differ; common displacement-range factor basis not established.');complete=false;}
   const hotSection=member.recoverySection,coldSection=coldMember?.recoverySection;
   if(coldSection&&hotSection&&['odMm','nominalWallMm'].some(k=>!finite(hotSection[k])||!finite(coldSection[k])||Math.abs(hotSection[k]-coldSection[k])>1e-8*Math.max(1,Math.abs(hotSection[k])))){warnings.push('Endpoint section dimensions differ; common displacement-range section basis not established.');complete=false;}
   if(!displacementOnly){warnings.push('Endpoint force range not identified as displacement-only; equation value is a force-range screen.');complete=false;}
 }
 let peak;
 if(recoverPeak){peak=recoverPeak({section:sec,factors:{axial:ia,inPlane:ii,outOfPlane:io,torsion:it},axialOffsetN});if(!peak||!finite(peak.stressMPa))return unavailable('Physical section stress recovery unavailable.');}
 else{
 const variation=(distributedVariation??member.distributedVariation)?.map((v,i)=>v.map(x=>i===0?x*ia:x));
 f[0]*=ia;q[0]*=ia;f[3]*=it;
 const recovered=recoverMemberSections({lengthMm:member.lengthMm,endForces:f,distributedLoad:q,distributedVariation:variation,section:sec,bendingFactors:{y:io,z:ii}});
 peak=recovered.sections.map(s=>{const Sa=s.axialN/sec.A,Sb=s.intensifiedBendingNmm/sec.Z,St=s.torsionNmm/(2*sec.Z);return {positionMm:s.positionMm,Sa,Sb,St,stressMPa:Math.hypot(Math.abs(Sa)+Sb,2*St)};}).reduce((a,b)=>b.stressMPa>a.stressMPa?b:a);
 }
 const temperatureF=member.propertyTrace?.operatingF??settings.caseOperateF??settings.tOperateOverrideF??source?.meta?.tOperate??settings.tOperate;
 const allow=resolveCodeAllowable({spec,material:member.propertyTrace?.material??source?.material,edition,temperatureF,category});
 if(allow.warning)warnings.push(allow.warning);
 if(!complete)warnings.push('Incomplete load basis; equation result retained without utilization.');
 const ratio=complete&&positive(allow.valueMPa)?peak.stressMPa/allow.valueMPa:null;
 return {...out,...peak,sectionBasis:sec.basis,factors:{axial:ia,inPlane:ii,outOfPlane:io,torsion:it,source:spec.factorSource??derived?.source??'STRAIGHT_PIPE_UNITY'},allowableMPa:allow.valueMPa,allowableBasis:allow.basis,allowableSource:allow.source,allowableTemperatureF:finite(temperatureF)?temperatureF:null,loadCategory:category,loadBasisComplete:complete,pressureBasis:{pressureMPa:finite(pressureMPa)?pressureMPa:null,axialBasis:pressureAxialBasis??null},ratio,status:ratio===null?'PARTIAL':ratio>1?'FAILED':'CALCULATED'};
}
