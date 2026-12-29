// Generated locally from frozen CFDEI TypeScript; do not edit.
                                                                                                                     
import { validatePipeStressSpec } from "./pipeStressValidation.js";

/** Separate candidate single-thread Rust artifact. Other FEA entry points retain the existing threaded binary. */
export async function solvePipeStressWasmCandidate(spec                         )                                     {
    validatePipeStressSpec(spec);
    const wasm = await import("./wasm-pkg-seq/fea_kernel_rs.js");
    await wasm.default();
    const raw = wasm.run_nonlinear_pipe_stress_wasm({
      nodes_m: spec.nodesM,
      support_stability_profile:spec.supportStabilityProfile??null,
      reference_case:spec.referenceCase?{id:spec.referenceCase.id,formula:spec.referenceCase.formula,authority:spec.referenceCase.authority,evidence_ref:spec.referenceCase.evidenceRef,verified:spec.referenceCase.verified,load_fractions:spec.referenceCase.loadFractions??null,beam_theory:spec.referenceCase.beamTheory??null,precision_method:spec.referenceCase.precisionMethod??null}:null,
      junctions:(spec.junctions??[]).map(j=>({id:j.id,start_node:j.startNode,end_node:j.endNode,axis:j.axis,plane_normal:j.planeNormal,stiffness:j.stiffness,evidence_ref:j.evidenceRef})),
      kinematic_links:(spec.kinematicLinks??[]).map(l=>({id:l.id,start_node:l.startNode,end_node:l.endNode,evidence_ref:l.evidenceRef})),
      rigid_bodies:(spec.rigidBodies??[]).map(b=>({id:b.id,start_node:b.startNode,end_node:b.endNode,mass_kg:b.massKg,cog_m:b.cogM,zero_thermal_strain_reviewed:b.zeroThermalStrainReviewed})),
      mechanical_reference_material_by_element:spec.mechanicalReferenceMaterialByElement?Object.fromEntries(Object.entries(spec.mechanicalReferenceMaterialByElement).map(([id,m])=>[id,{youngs_modulus_pa:m.youngsModulusPa,poissons_ratio:m.poissonsRatio,metal_density_kg_m3:m.metalDensityKgM3}])):null,
      material_by_element:spec.materialByElement?Object.fromEntries(Object.entries(spec.materialByElement).map(([id,m])=>[id,{youngs_modulus_pa:m.youngsModulusPa,poissons_ratio:m.poissonsRatio,metal_density_kg_m3:m.metalDensityKgM3,thermal_alpha_per_k:m.thermalAlphaPerK,allowable_sc_pa:m.allowableScPa,allowable_sh_pa:m.allowableShPa}])):null,
      elements: spec.elements.map((e) => ({
        id: e.id, start_node: e.startNode, end_node: e.endNode,
        outer_diameter_mm: e.outerDiameterMm, wall_thickness_mm: e.wallThicknessMm,
        corrosion_allowance_mm: e.corrosionAllowanceMm ?? null, fitting_kind: e.fittingKind,
        bend_radius_m: e.bendRadiusM ?? null, pad_thickness_mm: e.padThicknessMm ?? null,
        branch_od_mm: e.branchOdMm ?? null, branch_wall_mm: e.branchWallMm ?? null,
        physical_taper:e.physicalTaper?{end_outer_diameter_mm:e.physicalTaper.endOuterDiameterMm,end_wall_thickness_mm:e.physicalTaper.endWallThicknessMm,concentric:e.physicalTaper.concentric,sif_in_plane:e.physicalTaper.sifInPlane,sif_out_of_plane:e.physicalTaper.sifOutOfPlane,end_insulation_mass_kg_m:e.physicalTaper.endInsulationMassKgM??null}:null,
        source_chord:e.sourceChord?{source_member_id:e.sourceChord.sourceMemberId,start_station_m:e.sourceChord.startStationM,end_station_m:e.sourceChord.endStationM,physical_length_m:e.sourceChord.physicalLengthM}:null,
        physical_arc:e.physicalArc?{center_m:e.physicalArc.centerM,normal:e.physicalArc.normal,sweep_rad:e.physicalArc.sweepRad,in_plane_flexibility:e.physicalArc.inPlaneFlexibility,out_of_plane_flexibility:e.physicalArc.outOfPlaneFlexibility,torsion_flexibility:e.physicalArc.torsionFlexibility,sif_in_plane:e.physicalArc.sifInPlane,sif_out_of_plane:e.physicalArc.sifOutOfPlane}:null,
        pressure_pa: e.pressurePa, delta_temp_c: e.deltaTempC,
        fluid_density_kg_m3: e.fluidDensityKgM3, insulation_mass_kg_m: e.insulationMassKgM ?? 0,
      })),
      supports: spec.supports.map((s) =>
        s.kind === "anchor" ? { kind: "anchor", node_index: s.nodeIndex }
        : s.kind === "normal_constraint"?{kind:"normal_constraint",node_index:s.nodeIndex,direction:s.direction,gap_m:s.gapM,bilateral:s.bilateral,friction_mu:s.frictionMu,stiffness_n_m:s.stiffnessNm??null,bilinear:s.bilinear?{yield_force_n:s.bilinear.yieldForceN,post_yield_stiffness_n_m:s.bilinear.postYieldStiffnessNm,basis:s.bilinear.basis}:null}
        : s.kind === "fixed_dof"?{kind:"fixed_dof",node_index:s.nodeIndex,dof:s.dof}
        : s.kind === "rest_y" ? { kind: "rest_y", node_index: s.nodeIndex, gap_m: s.gapM, friction_mu: s.frictionMu, stiffness_n_m: s.stiffnessNm ?? null }
        : s.kind === "guide_gap" ? { kind: "guide_gap", node_index: s.nodeIndex, direction: s.direction, gap_m: s.gapM, stiffness_n_m: s.stiffnessNm ?? null }
        : s.kind === "limit_stop" ? { kind: "limit_stop", node_index: s.nodeIndex, direction: s.direction, pos_gap_m: s.posGapM, neg_gap_m: s.negGapM ?? null, stiffness_n_m: s.stiffnessNm ?? null }
        : { kind: "spring_hanger", node_index: s.nodeIndex, cold_load_n: s.coldLoadN, spring_rate_n_m: s.springRateNm }
      ),
      occasional_forces: (spec.occasionalForces ?? []).map((f) => ({ node_index: f.nodeIndex, force_n: f.forceN })),
      youngs_modulus_pa: spec.youngsModulusPa, poissons_ratio: spec.poissonsRatio,
      metal_density_kg_m3: spec.metalDensityKgM3, thermal_alpha_per_k: spec.thermalAlphaPerK??null,
      allowable_sc_pa: spec.allowableScPa??null, allowable_sh_pa: spec.allowableShPa??null,
      cyclic_factor_f: spec.cyclicFactorF ?? 1.0, use_liberal_allowable: spec.useLiberalAllowable !== false,
      num_modes: spec.numModes ?? 4, seismic_accel_g: spec.seismicAccelG ?? null, extra_thermal_scale_cases: spec.extraThermalScaleCases ?? null,
    });
    if (!raw.sus_converged || !raw.ope_converged || !raw.occ_converged) throw new Error("Pipe stress HOLD: WASM did not converge all required cases.");
    return {
      referenceCase:raw.reference_case?{id:raw.reference_case.id,formula:raw.reference_case.formula,authority:raw.reference_case.authority,evidenceRef:raw.reference_case.evidence_ref,verified:raw.reference_case.verified,...(raw.reference_case.load_fractions?{loadFractions:raw.reference_case.load_fractions}:{}),...(raw.reference_case.beam_theory?{beamTheory:raw.reference_case.beam_theory}:{}),...(raw.reference_case.precision_method?{precisionMethod:raw.reference_case.precision_method}:{})}:undefined,codeAssessmentStatus:raw.code_assessment_status??undefined,
      modalStatus:raw.modal_status??undefined,
      caseResults: (raw.case_results ?? []).map((r     )=>({caseId:r.case_id,...(r.kinematic_link_loads?.length?{kinematicLinkLoads:r.kinematic_link_loads.map((l    )=>({id:l.id,startNode:l.start_node,endNode:l.end_node,start:{forceN:l.start.force_n,momentNm:l.start.moment_nm},end:{forceN:l.end.force_n,momentNm:l.end.moment_nm}}))}:{}),junctionResults:(r.junction_results??[]).map((j    )=>({id:j.id,relativeLocalDof:j.relative_local_dof,localWrench:j.local_wrench,energyNm:j.energy_nm,evidenceRef:j.evidence_ref})),rigidBodyPortLoads:(r.rigid_body_port_loads??[]).map((b    )=>({bodyId:b.body_id,startNode:b.start_node,endNode:b.end_node,massKg:b.mass_kg,cogM:b.cog_m,start:{forceN:b.start.force_n,momentNm:b.start.moment_nm},end:{forceN:b.end.force_n,momentNm:b.end.moment_nm},gravity:{forceN:b.gravity.force_n,momentNm:b.gravity.moment_nm},forceRelative:b.force_relative,momentRelative:b.moment_relative})),nodeDofs:r.node_dofs,supportReactions:r.support_reactions.map((q    )=>({supportIndex:q.support_index,nodeIndex:q.node_index,status:q.status,forceN:q.force_n,momentNm:q.moment_nm})),memberEndForces:r.member_end_forces.map((q    )=>({elementId:q.element_id,localEndForces:q.local_end_forces})),equilibrium:{forceN:r.equilibrium.force_n,momentNm:r.equilibrium.moment_nm,forceRelative:r.equilibrium.force_relative,momentRelative:r.equilibrium.moment_relative}})),
      caseHistory: (raw.case_history ?? []).map((s                        )=>({caseId:s.case_id          , fraction:s.fraction          , accepted:Boolean(s.accepted), residual:s.residual               , iterations:s.iterations          , reason:(s.reason??undefined)                    ,...(Array.isArray(s.exact_contacts)?{exactContacts:(s.exact_contacts         ).map(c=>({supportIndex:c.support_index,nodeIndex:c.node_index,status:c.status,normalForceN:c.normal_force_n,frictionN:c.friction_n,clearanceM:c.clearance_m,relativeTangentM:c.relative_tangent_m,committedReferenceM:c.committed_reference_m,frictionLimitN:c.friction_limit_n,normalClosureResidualM:c.normal_closure_residual_m,coulombResidualN:c.coulomb_residual_n,slipOppositionResidualN:c.slip_opposition_residual_n,...(c.bilinear_yield_force_n==null?{}:{bilinearYieldForceN:c.bilinear_yield_force_n,bilinearYieldMarginN:c.bilinear_yield_margin_n,bilinearLawStatus:c.bilinear_law_status})}))}:{})})),
      dofCount: raw.dof_count, susConverged: Boolean(raw.sus_converged), opeConverged: Boolean(raw.ope_converged),
      occConverged: Boolean(raw.occ_converged), maxSusRatio: raw.max_sus_ratio??null, maxExpRatio: raw.max_exp_ratio??null,
      maxOccRatio: raw.max_occ_ratio??null, passesB313: raw.reference_case?null:Boolean(raw.sus_converged && raw.ope_converged && raw.occ_converged && raw.passes_b313),
      liftedSupportCountOpe: raw.lifted_support_count_ope, maxOpeDispMm: raw.max_ope_disp_mm,
      coldModesHz: raw.cold_modes_hz ?? [], hotOperatingModesHz: raw.hot_operating_modes_hz ?? [],
      supportReactions: (raw.support_reactions ?? []).map((r                         ) => ({
        supportIndex: r.support_index          , nodeIndex: r.node_index          , kind: r.kind          ,
        susStatus: r.sus_status          , opeStatus: r.ope_status          ,
        susReactionN: r.sus_reaction_n        , opeReactionN: r.ope_reaction_n        , opeMomentNm: (r.ope_moment_nm ?? [0, 0, 0])        ,
        opeFrictionN: r.ope_friction_n          , opeDispMm: r.ope_disp_mm        ,
      })),
      elementStresses: (raw.element_stresses ?? []).map((e                         ) => ({
        physicalLengthM:(e.physical_length_m??undefined)                    ,stressRecoveryBasis:(e.stress_recovery_basis??undefined)                    ,
        elementId: e.element_id          , fittingKind: e.fitting_kind                   ,
        flexibilityK: e.flexibility_k          , sifIi: e.sif_ii          , sifIo: e.sif_io          ,
        susStressMpa: e.sus_stress_mpa          , susAllowableMpa: (e.sus_allowable_mpa??null)               , susRatio: (e.sus_ratio??null)               ,
        expStressMpa: (e.exp_stress_mpa??null)               , expAllowableMpa: (e.exp_allowable_mpa??null)               , expRatio: (e.exp_ratio??null)               ,
        occStressMpa: (e.occ_stress_mpa??null)               , occAllowableMpa: (e.occ_allowable_mpa??null)               , occRatio: (e.occ_ratio??null)               ,
      })),
      opeDispM: raw.ope_disp_m ?? [],
    };
}
