import type { PipeStressReferenceCase } from "./pipeStressReferenceCase";
import type { Vec3 } from "./math3d";

export type PipeFittingKind =
  | "straight"
  | "reducer"
  | "welding_elbow"
  | "unreinforced_tee"
  | "reinforced_tee"
  | "forged_tee"
  | "weldolet";

/** Explicit reviewed circular arc. Factors are physical inputs, not inferred from glyphs. */
export interface PipeStressPhysicalArc {
  centerM:Vec3; normal:Vec3; sweepRad:number;
  inPlaneFlexibility:number; outOfPlaneFlexibility:number; torsionFlexibility:number;
  sifInPlane:number; sifOutOfPlane:number;
}
export interface PipeStressPhysicalTaper {endOuterDiameterMm:number;endWallThicknessMm:number;concentric:true;sifInPlane:number;sifOutOfPlane:number;endInsulationMassKgM?:number;}
export interface PipeStressSourceChord {sourceMemberId:string;startStationM:number;endStationM:number;physicalLengthM:number;}
export interface PipeStressElementSpec {
  id: string;
  startNode: number;
  endNode: number;
  outerDiameterMm: number;
  wallThicknessMm: number;
  corrosionAllowanceMm?: number;
  fittingKind: PipeFittingKind;
  bendRadiusM?: number;
  physicalArc?: PipeStressPhysicalArc;
  physicalTaper?: PipeStressPhysicalTaper;
  sourceChord?:PipeStressSourceChord;
  padThicknessMm?: number;
  branchOdMm?: number;
  branchWallMm?: number;
  pressurePa: number;
  deltaTempC: number;
  fluidDensityKgM3: number;
  insulationMassKgM?: number;
}

export type NonlinearPipeSupportSpec =
  | { kind: "anchor"; nodeIndex: number }
  | { kind:"normal_constraint"; nodeIndex:number; direction:Vec3;gapM:number;bilateral:boolean;frictionMu:number;stiffnessNm?:number;bilinear?:{yieldForceN:number;postYieldStiffnessNm:number;basis:"MONOTONIC_ELASTIC_BRANCH"} }
  | { kind:"fixed_dof"; nodeIndex:number;dof:number }
  | { kind: "rest_y"; nodeIndex: number; gapM: number; frictionMu: number; stiffnessNm?: number }
  | { kind: "guide_gap"; nodeIndex: number; direction: Vec3; gapM: number; stiffnessNm?: number }
  | { kind: "limit_stop"; nodeIndex: number; direction: Vec3; posGapM: number; negGapM?: number; stiffnessNm?: number }
  | { kind: "spring_hanger"; nodeIndex: number; coldLoadN: number; springRateNm: number };

export interface OccasionalNodalForceSpec {
  nodeIndex: number;
  forceN: Vec3;
}

export interface PipeStressMechanicalMaterialSpec {youngsModulusPa:number;poissonsRatio:number;metalDensityKgM3:number;}
export interface PipeStressMaterialSpec {
  youngsModulusPa:number; poissonsRatio:number; metalDensityKgM3:number; thermalAlphaPerK:number; allowableScPa:number; allowableShPa:number;
}
/** Reviewed two-port rigid link; zero thermal strain is an explicit physical assumption, not inferred from its class. */
export interface ReviewedMaterialReceipt{code:"3";number:number;name:string;ordinal:number;sourceRevision:string;temperatureC:number;evidenceRef:string;properties:PipeStressMaterialSpec;}
export interface PipeStressKinematicLinkSpec {id:string;startNode:number;endNode:number;evidenceRef:string;}
export interface PipeStressKinematicLinkLoad {id:string;startNode:number;endNode:number;start:PipeStressRigidPortWrench;end:PipeStressRigidPortWrench;}
export interface PipeStressRigidBodySpec {id:string;startNode:number;endNode:number;massKg:number;cogM:Vec3;zeroThermalStrainReviewed:true;evidenceRef?:string;}
/** Explicit dimensioned local stiffness for coincident physical connection ports, in N/m and Nm/rad. */
export interface PipeStressJunctionSpec {id:string;startNode:number;endNode:number;axis:Vec3;planeNormal:Vec3;stiffness:number[][];evidenceRef:string;}
export interface PipeStressJunctionResult {id:string;relativeLocalDof:number[];localWrench:number[];energyNm:number;evidenceRef:string;}
export interface NonlinearPipeStressSpec {
  referenceCase?:PipeStressReferenceCase;
  supportStabilityProfile?:"ACTIVE_RIGID_MODE_RANK"|"EXACT_NORMAL_REFERENCE";
  junctions?:PipeStressJunctionSpec[];
  rigidBodies?:PipeStressRigidBodySpec[];
  kinematicLinks?:PipeStressKinematicLinkSpec[];
  name?: string;
  materialByElement?: Record<string,PipeStressMaterialSpec>;
  mechanicalReferenceMaterialByElement?:Record<string,PipeStressMechanicalMaterialSpec>;
  reviewedSource?: { networkId: string; nodeIds: string[]; supportRecordIds: string[]; priorCanonical?:{sourceSha256:string;inputSha256:string;priorResultSha256:string;scheduleReceiptSha256:string;precisionManifestSha256:string;coordinateTransform:"X_Z_MINUS_Y_MM_TO_M";sourceMemberIds:string[];materialBasisByMember:Record<string,string>}; excludedVisualMarkerIds?: string[]; reviewedArcProjectionIds?:string[]; reviewedTeeProjectionIds?:string[]; reviewedOutletProjectionIds?:string[]; reviewedCiiIdentityProjectionIds?:string[]; reviewedCiiSectionProjectionIds?:string[]; reviewedMaterialBySegment?:Record<string,ReviewedMaterialReceipt>; excludedGraphicAnchorId?:string; originalOperatingBySegment?:Record<string,{pressurePa:number;deltaTempC:number}>; originalSpringPreloadByRecord?:Record<string,number> };
  nodesM: Vec3[];
  elements: PipeStressElementSpec[];
  supports: NonlinearPipeSupportSpec[];
  occasionalForces?: OccasionalNodalForceSpec[];
  youngsModulusPa: number;
  poissonsRatio: number;
  metalDensityKgM3: number;
  thermalAlphaPerK?: number;
  allowableScPa?: number;
  allowableShPa?: number;
  cyclicFactorF?: number;
  useLiberalAllowable?: boolean;
  numModes?: number;
  seismicAccelG?: Vec3;
  extraThermalScaleCases?: number[];
}

export interface B313FittingFactors {
  characteristicH: number;
  flexibilityK: number;
  b31jKIb?: number;
  b31jKOb?: number;
  b31jKTb?: number;
  sifInPlaneIi: number;
  sifOutPlaneIo: number;
}

export interface PipeSupportReactionResult {
  supportIndex: number;
  nodeIndex: number;
  kind: string;
  susStatus: string;
  opeStatus: string;
  susReactionN: Vec3;
  opeReactionN: Vec3;
  opeMomentNm: Vec3;
  opeFrictionN: number;
  opeDispMm: Vec3;
}

export interface PipeElementStressResult {
  elementId: string;
  fittingKind: PipeFittingKind;
  flexibilityK: number;
  sifIi: number;
  sifIo: number;
  susStressMpa: number;
  susAllowableMpa: number|null;
  susRatio: number|null;
  expStressMpa: number|null;
  expAllowableMpa: number|null;
  expRatio: number|null;
  occStressMpa: number|null;
  occAllowableMpa: number|null;
  occRatio: number|null;
  physicalLengthM?: number;
  stressRecoveryBasis?: string;
}

export interface ExactContactHistoryReceipt {supportIndex:number;nodeIndex:number;status:string;normalForceN:number;frictionN:[number,number];clearanceM:number;relativeTangentM:[number,number];committedReferenceM:[number,number];frictionLimitN:number;normalClosureResidualM:number;coulombResidualN:number;slipOppositionResidualN:number;bilinearYieldForceN?:number;bilinearYieldMarginN?:number;bilinearLawStatus?:"ELASTIC"|"OPEN";}
export interface PipeStressHistoryStep {
  caseId: string; fraction: number; accepted: boolean; residual: number | null; iterations: number; reason?: string; exactContacts?:ExactContactHistoryReceipt[];
}

export interface PipeStressRigidPortWrench {forceN:Vec3;momentNm:Vec3;}
export interface PipeStressRigidBodyWrenchReceipt {bodyId:string;startNode:number;endNode:number;massKg:number;cogM:Vec3;start:PipeStressRigidPortWrench;end:PipeStressRigidPortWrench;gravity:PipeStressRigidPortWrench;forceRelative:number;momentRelative:number;}
export interface PipeStressCaseResult {
  rigidBodyPortLoads?:PipeStressRigidBodyWrenchReceipt[];
  kinematicLinkLoads?:PipeStressKinematicLinkLoad[];
  junctionResults?:PipeStressJunctionResult[];
  caseId: string;
  nodeDofs: number[][]; // translations in m; rotations in rad
  supportReactions: Array<{ supportIndex: number; nodeIndex: number; status: string; forceN: Vec3; momentNm: Vec3 }>;
  memberEndForces: Array<{ elementId: string; localEndForces: number[] }>; // N and Nm
  equilibrium: { forceN: Vec3; momentNm: Vec3; forceRelative: number; momentRelative: number };
}
export interface NonlinearPipeStressResult {
  referenceCase?:PipeStressReferenceCase;
  codeAssessmentStatus?:"NOT_EVALUATED_REFERENCE_CASE";
  modalStatus?: string;
  caseHistory?: PipeStressHistoryStep[];
  caseResults?: PipeStressCaseResult[];
  dofCount: number;
  susConverged: boolean;
  opeConverged: boolean;
  occConverged: boolean;
  maxSusRatio: number|null;
  maxExpRatio: number|null;
  maxOccRatio: number|null;
  passesB313: boolean|null;
  liftedSupportCountOpe: number;
  maxOpeDispMm: number;
  coldModesHz: number[];
  hotOperatingModesHz: number[];
  supportReactions: PipeSupportReactionResult[];
  elementStresses: PipeElementStressResult[];
  opeDispM: Vec3[];
}

export interface PipeStressPort {
  computeB313Factors(
    fitting: PipeFittingKind,
    odMm: number,
    wallMm: number,
    bendRadiusM?: number,
    padMm?: number,
    pressurePa?: number,
    eModPa?: number
  ): B313FittingFactors;
  parseCaesarCii(ciiText: string, name?: string): NonlinearPipeStressSpec;
  solvePipeStressFastTs(spec: NonlinearPipeStressSpec): NonlinearPipeStressResult;
  solvePipeStressWasm(spec: NonlinearPipeStressSpec): Promise<NonlinearPipeStressResult>;
  cancelPipeStressWasm?(): void;
}
