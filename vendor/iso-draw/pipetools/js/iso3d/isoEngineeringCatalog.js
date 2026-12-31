import {ISO_TABLE_PROCESS_FIELDS,ISO_TABLE_WALL_FIELDS} from '../../../src/iso3d/isoModelTableEdit.js';
import {ISO_CONTACT_NUMBERS} from '../../../src/iso3d/isoContactControls.js';
import {FRAME_OPTIONS} from '../../../src/iso3d/isoEngineeringSettings.js';
import {solidTemplate} from '../../../src/iso3d/solvers/engine/frame/localSolid.js';
import {hotspotTemplate} from '../../../src/iso3d/solvers/engine/frame/rigidHotspots.js';
import {DOF_KEYS} from '../../../src/iso3d/solvers/engine/frame/supportPresets.js';
import {PROPERTY_UNITS,ENGINEERING_DATA_SCHEMA} from '../../../src/iso3d/solvers/engine/props/engineeringData.js';

const process=[...ISO_TABLE_PROCESS_FIELDS,...ISO_TABLE_WALL_FIELDS].map(([k])=>k);
const operating=['tOperate','tInstall','internalMPa','externalMPa','axialBasis','fluidDensityKgM3','insulationMm','insulationDensityKgM3'];
const dofs=groups=>groups.flatMap(group=>DOF_KEYS.map(k=>group+'.'+k));
export const overrides=[...dofs(['restraint','loads','movement','springs']),'loads.mx','loads.my','loads.mz'];
export const byMember=operating;
const member=[...process,'outletOdMm','outletWallMm','massKg','massKgPerM','rigid','bendRadiusMm','bendPressureCorrection',
  'bendFactorMethod','bendingFlexibility','bendingStressFactor','bendFactors','bendFlexibilityOption','bendRigidCorrection',
  'arc','arcMaxAngleDeg','localPlaneNormal','localZDirection','stressPlaneNormal','rigidEndOffsetsMm','massCenterOffsetMm',
  'massCenterFraction','inertiaKgMm2','fluidMassKg','fluidVolumeMm3','fluidVolumeSource','fluidDensitySource','insulationSource','insulationOdMm','componentStiffness','wind','codeProperties',
  'thermalStrain','modulusMPa','shearModulusMPa','poisson','stiffnessFactor','materialCode','materialNumber',
  'useCatalogSection','catalogSectionOrientation','allowablesMPa','pressureAxialBasis','pressureMPa',
  'massOwnerSpec','massScope','massBasis','massOwnerId','massSourceRow','weightKg','localSolid','localSolid.solidStations','rigidSection','rigidSection.coverageVerified','rigidSection.coverageSource','rigidSection.rigidHotspots','reducerSection',
  'materialRangePolicy','scMaterialId','scMaterialBasis','schedule','rating','lineNo','catalogRowId','catalogWeightKey',
  'sectionBasis','branchOdMm','branchWallMm','taperPressureModel','localEndIndices','localEndRuleRequests','materialOptions','materialCurves','allowFamilyScreening','explicitModulusOverride',
  'explicitStrainOverride','massCenter','massWeightKey','auxiliaryRefs','pressure','massSource','codeEdition'];
export const fieldPaths={
  Members:['diameter','thickness','material',...member.map(k=>'meta.'+k)],
  Nodes:['restraint',...['massKg','contacts','componentPointMasses','inertiaKgMm2','branchJunction','loads.mx','loads.my','loads.mz',
    ...dofs(['loads','movement','springs','sketcherSupport.restraint'])].map(k=>'meta.'+k)],
  Settings:['accelerationMmS2','spatialPath','reverseThermalFactor','contactRecovery','contactBasis','contactFriction','contactRampSustained','contactSustainedFriction',
    'contactWarmStart','assumeUndefinedSupportGaps','structuralWallBasis','pressureAxialBasis','bendPressureCorrection',
    ...ISO_CONTACT_NUMBERS.map(o=>o.key),'tOperate','tInstall','densityKgM3','fluidDensityKgM3','insulationMm',
    'insulationDensityKgM3','corrosionMm','millTolerance','allowableMPa','qualityFactor','weldStrengthFactor','coefficientY',
    'pressureMPa','millTolerancePct','source','materialDataCode','Sa_psi','junctions','modalOptions',...FRAME_OPTIONS],
  Supports:['stiffnessNPerMm','gapMm','frictionCoefficient','normalStiffnessNPerMm','tangentialStiffnessNPerMm','sideFriction'],
  hydrotest:['internalMPa','fluidDensityKgM3'],
  OPE2:['enabled',...operating],
  registry:['sources','materials'],
};
export const vector=()=>[0,0,0];
const wind=()=>({pressurePa:null,dragCoefficient:null,direction:vector(),source:''});
export const templates={
  localSolid:solidTemplate,
  rigidSection:()=>({enabled:true,coverageVerified:false,coverageSource:'',odMm:null,effectiveWallMm:null,normalFactor:1,torsionFactor:1,allowableMPa:null,source:''}),
  reducerSection:()=>({concentric:false,coneLengthMm:null,normalWallMm:null}),
  accelerationMmS2:vector,inertiaKgMm2:vector,massCenterOffsetMm:vector,normal:vector,localZDirection:vector,
  localPlaneNormal:vector,stressPlaneNormal:vector,rigidEndOffsetsMm:()=>[0,0],
  componentFactors:()=>({}),bendingStressFactors:()=>({}),materialCurves:()=>({}),materialOptions:()=>({}),
  flexibilityOptions:()=>({}),allowablesMPa:()=>({}),massOwnerSpec:()=>({massKg:null,massSource:'',massBasis:'USER_OVERRIDE'}),
  auxiliaryData:()=>({revision:'',records:[]}),modalOptions:()=>({count:6}),pressureOverrides:()=>({}),pressure:()=>({internalMPa:null,externalMPa:0}),
  rackCompatibilityMovements:()=>({}),responseSpectrum:()=>({points:[]}),localEndRuleRequests:()=>({}),auxiliaryRefs:()=>({}),
  massCenter:()=>({positionFraction:null,offsetLocalMm:vector()}),
  wind,arc:()=>({centerMm:vector(),normal:vector(),sweepRad:null}),
  componentStiffness:()=>({EA_N:null,EIy_Nmm2:null,EIz_Nmm2:null,GJ_Nmm2:null}),
  bendFactors:()=>({flexibilityInPlane:null,flexibilityOutOfPlane:null,sifInPlane:null,sifOutOfPlane:null,source:''}),
  bendRigidCorrection:()=>({edition:'ASME B31J-2017',ends:null,k:null,i:null,source:''}),
  sideFriction:()=>({guide:0,stop:0}),codeProperties:()=>({referenceModulusMPa:null,internalAllowanceMm:0,externalAllowanceMm:0,factorSource:''}),
  branchJunction:()=>({}),localEndIndices:()=>({}),
};
export const items={
  solidStations:()=>({fraction:null,odMm:null,effectiveWallMm:null}),
  rigidHotspots:hotspotTemplate,
  fittingIndexRules:()=>({id:'',family:'',edition:'',configuration:'',source:'',location:'PHYSICAL_PORT',
    role:'',geometry:{},axial:null,inPlane:null,outOfPlane:null,torsion:null}),
  records:()=>({id:'',source:'',locator:'',family:'',identity:''}),
  contactLoadStages:()=>({m:null,t:null,steps:1}),
  junctions:()=>({id:'',startNodeId:'',endNodeId:'',axis:vector(),stiffness:Array(6).fill(null),hotspots:[],source:''}),
  hotspots:()=>({id:'',stressCoefficients:Array(6).fill(null)}),
  contacts:()=>({id:'',axis:'z',sign:1,gapMm:0,frictionCoefficient:0,bilateral:false,enabled:true}),
  componentPointMasses:()=>({id:'',massKg:null,offsetMm:vector(),inertiaKgMm2:vector()}),
  nodeLoadTerms:()=>({nodeId:'',dof:'z',mode:'ADD',value:null}),
  rigidLinks:()=>({id:'',masterNodeId:'',slaveNodeId:''}),
  constraints:()=>({id:'',value:0,terms:[]}),terms:()=>({nodeId:'',dof:'x',coefficient:1}),
  pressureThrusts:()=>({actionId:'',nodeId:'',forceN:vector(),momentNmm:vector()}),
  pressureSurfaces:()=>({id:'',kind:'CLOSED_END',segmentId:'',end:'END',pressureMPa:null}),
  ports:()=>({segmentId:'',end:'END'}),
  sources:()=>({id:'',title:'',edition:'',reference:'',accessBasis:'USER_AUTHORIZED'}),
  materials:()=>({id:'',specification:'',specificationEdition:'',grade:'',productForm:'',condition:'',properties:{}}),
  points:()=>[null,null],
};
export const newRegistry=()=>({schema:ENGINEERING_DATA_SCHEMA,revision:'',sources:[],materials:[]});
export const propertyNames=Object.keys(PROPERTY_UNITS);
export const newProperty=name=>({unit:PROPERTY_UNITS[name],sourceId:'',locator:'',points:[items.points()],
  ...(name==='basicAllowable'?{codeEdition:''}:{}),...(name==='expansion'?{referenceTemperatureF:null}:{})});
export const isBoolean=k=>['thermalEnabled','trackContactTrials','profileExecution','useCatalogSection',
  'enabled','coverageVerified','contactRecovery','contactFriction','contactRampSustained','contactSustainedFriction','contactWarmStart',
  'allowFamilyScreening','explicitModulusOverride','explicitStrainOverride','includeMovements','includeNodeLoads',
  'incrementalContact','assumeUndefinedSupportGaps','rigid','memberMatrixReuse','memberRecoveryReuse','bilateral'].includes(k);
export const isText=k=>/material|source|service|scope|basis|method|correction|option|policy|model|formulation|solver|schedule|rating|lineNo|catalog|edition|loadPath|spatialPath|weightKey|ownership|restraint|Id$/i.test(k);
