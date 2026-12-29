use crate::frames::{cross3, dot3, norm3, normalize3};
use faer::linalg::solvers::Solve;
use faer::sparse::{SparseColMat, Triplet};
use faer::{Col, Mat, Side};
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;
use crate::pipe_stress_support_rank::{support_rigid_groups,assert_support_rigid_mode_rank,assert_mixed_support_rigid_mode_rank,friction_tangent_directions,ActiveSupportDirection};
use crate::pipe_junction::{PipeStressJunctionSpec,PreparedPipeJunction,PipeJunctionResult};
use crate::pipe_rigid_projection::{RigidProjection,PipeStressRigidBodySpec,rigid_body_load,RigidBodyWrenchReceipt,recover_rigid_body_port_wrenches};
use crate::pipe_dd_reference::{Dd,DdEntry,dd_product,relative_member_lower,lower_dd_entries};
use crate::pipe_physical_member::{physical_member_candidate, PhysicalMemberConfig, PhysicalPathSpec};

const G_ACCEL: f64 = 9.80665;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PipeFittingKind {
    Straight,
    Reducer,
    WeldingElbow,
    UnreinforcedTee,
    ReinforcedTee,
    ForgedTee,
    Weldolet,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PipePhysicalArc {pub center_m:[f64;3],pub normal:[f64;3],pub sweep_rad:f64,pub in_plane_flexibility:f64,pub out_of_plane_flexibility:f64,pub torsion_flexibility:f64,pub sif_in_plane:f64,pub sif_out_of_plane:f64}
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PipePhysicalTaper{pub end_outer_diameter_mm:f64,pub end_wall_thickness_mm:f64,pub concentric:bool,pub sif_in_plane:f64,pub sif_out_of_plane:f64,#[serde(default)]pub end_insulation_mass_kg_m:Option<f64>}
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PipeSourceChord{pub source_member_id:String,pub start_station_m:f64,pub end_station_m:f64,pub physical_length_m:f64}
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PipeStressElementSpec {
    pub id: String,
    pub start_node: usize,
    pub end_node: usize,
    pub outer_diameter_mm: f64,
    pub wall_thickness_mm: f64,
    /// Corrosion / mill-tolerance allowance subtracted for stress section modulus (mm, default 0)
    #[serde(default)]
    pub corrosion_allowance_mm: Option<f64>,
    #[serde(default = "default_fitting")]
    pub fitting_kind: PipeFittingKind,
    /// Bend radius R_b (m) for WeldingElbow (e.g. 1.5 * NPS)
    #[serde(default)]
    pub bend_radius_m: Option<f64>,
    #[serde(default)]
    pub physical_arc: Option<PipePhysicalArc>,
    #[serde(default)]pub physical_taper:Option<PipePhysicalTaper>,
    #[serde(default)]pub source_chord:Option<PipeSourceChord>,
    /// Reinforcing pad thickness t_e (mm) for ReinforcedTee
    #[serde(default)]
    pub pad_thickness_mm: Option<f64>,
    /// Optional branch OD (mm) for ASME B31J branch-to-header flexibility matrix (k_ib, k_ob, k_tb)
    #[serde(default)]
    pub branch_od_mm: Option<f64>,
    /// Optional branch wall thickness (mm) for ASME B31J branch flexibility
    #[serde(default)]
    pub branch_wall_mm: Option<f64>,
    /// Operating internal pressure P (Pa)
    pub pressure_pa: f64,
    /// Thermal expansion delta_T = T_oper - T_install (K or deg C)
    pub delta_temp_c: f64,
    /// Process fluid density inside pipe (kg/m^3)
    pub fluid_density_kg_m3: f64,
    /// Insulation + cladding mass per unit length (kg/m)
    #[serde(default)]
    pub insulation_mass_kg_m: Option<f64>,
}

fn default_fitting() -> PipeFittingKind {
    PipeFittingKind::Straight
}

#[derive(Debug,Clone,Deserialize,Serialize)]
pub struct ReviewedBilinearBranch{pub yield_force_n:f64,pub post_yield_stiffness_n_m:f64,pub basis:String}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum NonlinearPipeSupport {
    /// Rigid 6-DOF anchor (all translations and rotations fixed)
    Anchor { node_index: usize },
    NormalConstraint { node_index:usize,direction:[f64;3],gap_m:f64,bilateral:bool,friction_mu:f64,stiffness_n_m:Option<f64>,#[serde(default)]bilinear:Option<ReviewedBilinearBranch> },
    FixedDof { node_index:usize,dof:usize },
    /// Unilateral +Y resting rack shoe with optional initial gap g0 >= 0 (m) and Coulomb friction mu >= 0 in XZ
    RestY {
        node_index: usize,
        gap_m: f64,
        friction_mu: f64,
        stiffness_n_m: Option<f64>,
    },
    /// Bilateral lateral guide with symmetric deadband [-gap_m, +gap_m] along unit `direction`
    GuideGap {
        node_index: usize,
        direction: [f64; 3],
        gap_m: f64,
        stiffness_n_m: Option<f64>,
    },
    /// Unilateral or bilateral axial limit stop along `direction`
    LimitStop {
        node_index: usize,
        direction: [f64; 3],
        pos_gap_m: f64,
        neg_gap_m: Option<f64>,
        stiffness_n_m: Option<f64>,
    },
    /// Variable spring hanger with cold preset upward load F_cold (N) and spring rate k_s (N/m)
    SpringHanger {
        node_index: usize,
        cold_load_n: f64,
        spring_rate_n_m: f64,
    },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct OccasionalNodalForce {
    pub node_index: usize,
    /// Occasional external force vector [Fx, Fy, Fz] (N) e.g. from V1.1 pulsation or V1.2 surge thrust
    pub force_n: [f64; 3],
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct PipeStressMechanicalMaterialSpec {pub youngs_modulus_pa:f64,pub poissons_ratio:f64,pub metal_density_kg_m3:f64}
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PipeStressMaterialSpec {pub youngs_modulus_pa:f64,pub poissons_ratio:f64,pub metal_density_kg_m3:f64,pub thermal_alpha_per_k:f64,pub allowable_sc_pa:f64,pub allowable_sh_pa:f64}
#[derive(Debug,Clone,Deserialize,Serialize)]
pub struct PipeStressReferenceCase{pub id:String,pub formula:String,pub authority:String,pub evidence_ref:String,pub verified:bool,#[serde(default,skip_serializing_if="Option::is_none")]pub load_fractions:Option<Vec<f64>>,#[serde(default,skip_serializing_if="Option::is_none")]pub beam_theory:Option<String>,#[serde(default,skip_serializing_if="Option::is_none")]pub precision_method:Option<String>}
#[derive(Debug,Clone,Deserialize,Serialize)]
pub struct PipeStressKinematicLinkSpec{pub id:String,pub start_node:usize,pub end_node:usize,pub evidence_ref:String}
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct NonlinearPipeStressConfig {
    #[serde(default)]pub support_stability_profile:Option<String>,
    #[serde(default)]pub reference_case:Option<PipeStressReferenceCase>,
    #[serde(default)]pub junctions:Vec<PipeStressJunctionSpec>,
    #[serde(default)]pub rigid_bodies:Vec<PipeStressRigidBodySpec>,
    #[serde(default)]pub kinematic_links:Vec<PipeStressKinematicLinkSpec>,
    #[serde(default)]pub material_by_element:Option<std::collections::HashMap<String,PipeStressMaterialSpec>>,
    #[serde(default)]pub mechanical_reference_material_by_element:Option<std::collections::HashMap<String,PipeStressMechanicalMaterialSpec>>,
    /// 3D coordinates [[x, y, z], ...] (m), with +Y vertical up
    pub nodes_m: Vec<[f64; 3]>,
    pub elements: Vec<PipeStressElementSpec>,
    pub supports: Vec<NonlinearPipeSupport>,
    #[serde(default)]
    pub occasional_forces: Vec<OccasionalNodalForce>,
    pub youngs_modulus_pa: f64,
    pub poissons_ratio: f64,
    pub metal_density_kg_m3: f64,
    /// Thermal expansion coefficient alpha (1/K, e.g. 12e-6 carbon steel, 17e-6 stainless)
    #[serde(default)]pub thermal_alpha_per_k: Option<f64>,
    /// ASME B31.3 cold allowable stress S_c (Pa, e.g. 138e6 for A106 Gr.B)
    #[serde(default)]pub allowable_sc_pa: Option<f64>,
    /// ASME B31.3 hot allowable stress S_h (Pa, e.g. 138e6)
    #[serde(default)]pub allowable_sh_pa: Option<f64>,
    /// Cyclic stress range reduction factor f (ASME B31.3 Table 302.3.5, default 1.0 for <= 7000 cycles)
    #[serde(default)]
    pub cyclic_factor_f: Option<f64>,
    /// Include ASME B31.3 liberal expansion allowable credit +(S_h - S_L) (default true)
    #[serde(default = "default_true")]
    pub use_liberal_allowable: bool,
    /// Number of cold & hot operating natural modes to extract (default 4)
    #[serde(default)]
    pub num_modes: Option<usize>,
    /// Optional seismic/wind uniform occasional acceleration [gx, gy, gz] in multiples of g (e.g. [0.25, 0, 0.25])
    #[serde(default)]
    pub seismic_accel_g: Option<[f64; 3]>,
    /// Optional additional thermal envelope scale factors (e.g. [-0.5, 1.25] for cold shutdown / upset T2/T3)
    #[serde(default)]
    pub extra_thermal_scale_cases: Option<Vec<f64>>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct B313FittingFactors {
    pub characteristic_h: f64,
    pub flexibility_k: f64,
    /// ASME B31J branch in-plane / out-of-plane / torsional flexibility factors
    pub b31j_k_ib: f64,
    pub b31j_k_ob: f64,
    pub b31j_k_tb: f64,
    pub sif_in_plane_ii: f64,
    pub sif_out_plane_io: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PipeSupportReactionResult {
    pub support_index: usize,
    pub node_index: usize,
    pub kind: String,
    pub sus_status: String,
    pub ope_status: String,
    pub sus_reaction_n: [f64; 3],
    pub ope_reaction_n: [f64; 3],
    pub ope_moment_nm: [f64; 3],
    pub ope_friction_n: f64,
    pub ope_disp_mm: [f64; 3],
}

#[derive(Debug, Clone, Serialize)]
pub struct PipeElementStressResult {
    pub element_id: String,
    pub fitting_kind: PipeFittingKind,
    pub flexibility_k: f64,
    pub sif_ii: f64,
    pub sif_io: f64,
    pub sus_stress_mpa: f64,
    pub sus_allowable_mpa: Option<f64>,
    pub sus_ratio: Option<f64>,
    pub exp_stress_mpa: Option<f64>,
    pub exp_allowable_mpa: Option<f64>,
    pub exp_ratio: Option<f64>,
    pub occ_stress_mpa: Option<f64>,
    pub occ_allowable_mpa: Option<f64>,
    pub occ_ratio: Option<f64>,
    pub physical_length_m: Option<f64>,
    pub stress_recovery_basis: Option<String>,
}

#[derive(Debug,Clone,Serialize)]
pub struct ExactContactHistoryReceipt{pub support_index:usize,pub node_index:usize,pub status:String,pub normal_force_n:f64,pub friction_n:[f64;2],pub clearance_m:f64,pub relative_tangent_m:[f64;2],pub committed_reference_m:[f64;2],pub friction_limit_n:f64,pub normal_closure_residual_m:f64,pub coulomb_residual_n:f64,pub slip_opposition_residual_n:f64,#[serde(skip_serializing_if="Option::is_none")]pub bilinear_yield_force_n:Option<f64>,#[serde(skip_serializing_if="Option::is_none")]pub bilinear_yield_margin_n:Option<f64>,#[serde(skip_serializing_if="Option::is_none")]pub bilinear_law_status:Option<String>}
#[derive(Debug, Clone, Serialize)]
pub struct PipeHistoryStep {
    pub case_id: String, pub fraction: f64, pub accepted: bool, pub residual: Option<f64>, pub iterations: usize, pub reason: Option<String>,
    #[serde(skip_serializing_if="Option::is_none")]pub exact_contacts:Option<Vec<ExactContactHistoryReceipt>>,
}
#[derive(Debug, Clone, Serialize)]
pub struct PipeCaseSupport {pub support_index:usize,pub node_index:usize,pub status:String,pub force_n:[f64;3],pub moment_nm:[f64;3]}
#[derive(Debug, Clone, Serialize)]
pub struct PipeCaseMember {pub element_id:String,pub local_end_forces:[f64;12]}
#[derive(Debug, Clone, Serialize)]
pub struct PipeCaseEquilibrium {pub force_n:[f64;3],pub moment_nm:[f64;3],pub force_relative:f64,pub moment_relative:f64}
#[derive(Debug, Clone, Serialize)]
pub struct PipeKinematicLinkLoad{pub id:String,pub start_node:usize,pub end_node:usize,pub start:crate::pipe_rigid_projection::RigidPortWrench,pub end:crate::pipe_rigid_projection::RigidPortWrench}
#[derive(Debug, Clone, Serialize)]
pub struct PipeCaseResult {pub case_id:String,#[serde(skip_serializing_if="Vec::is_empty")]pub kinematic_link_loads:Vec<PipeKinematicLinkLoad>,pub junction_results:Vec<PipeJunctionResult>,pub rigid_body_port_loads:Vec<RigidBodyWrenchReceipt>,pub node_dofs:Vec<[f64;6]>,pub support_reactions:Vec<PipeCaseSupport>,pub member_end_forces:Vec<PipeCaseMember>,pub equilibrium:PipeCaseEquilibrium}
#[derive(Debug, Clone, Serialize)]
pub struct NonlinearPipeStressResult {
    pub reference_case:Option<PipeStressReferenceCase>,pub code_assessment_status:Option<String>,
    pub modal_status: Option<String>,
    pub case_results: Vec<PipeCaseResult>,
    pub case_history: Vec<PipeHistoryStep>,
    pub dof_count: usize,
    pub sus_converged: bool,
    pub ope_converged: bool,
    pub occ_converged: bool,
    pub max_sus_ratio: Option<f64>,
    pub max_exp_ratio: Option<f64>,
    pub max_occ_ratio: Option<f64>,
    pub passes_b313: Option<bool>,
    pub lifted_support_count_ope: usize,
    pub max_ope_disp_mm: f64,
    pub cold_modes_hz: Vec<f64>,
    pub hot_operating_modes_hz: Vec<f64>,
    pub support_reactions: Vec<PipeSupportReactionResult>,
    pub element_stresses: Vec<PipeElementStressResult>,
    /// Operating nodal translations [ux, uy, uz, ...] in meters for 3D viewport display
    pub ope_disp_m: Vec<[f64; 3]>,
}

/// Exact ASME B31.3 Appendix D / ASME B31J flexibility factor k (with Bourdon pressure stiffening)
/// and in-plane / out-of-plane Stress Intensification Factors (i_i, i_o).
pub fn asme_b313_b31j_factors(
    fitting: PipeFittingKind,
    od_mm: f64,
    wall_mm: f64,
    bend_radius_m: Option<f64>,
    pad_mm: Option<f64>,
    pressure_pa: f64,
    e_mod: f64,
) -> B313FittingFactors {
    asme_b31j_full_factors(fitting, od_mm, wall_mm, None, None, bend_radius_m, pad_mm, pressure_pa, e_mod)
}

/// Full ASME B31.3 Appendix D + ASME B31J Table 1-1 flexibility factors (k_ib, k_ob, k_tb) & SIFs (i_i, i_o).
pub fn asme_b31j_full_factors(
    fitting: PipeFittingKind,
    od_mm: f64,
    wall_mm: f64,
    branch_od_mm: Option<f64>,
    branch_wall_mm: Option<f64>,
    bend_radius_m: Option<f64>,
    pad_mm: Option<f64>,
    pressure_pa: f64,
    e_mod: f64,
) -> B313FittingFactors {
    let t = (wall_mm * 0.001).max(1e-4);
    let d_h = (od_mm * 0.001).max(0.01);
    let rm = ((od_mm - wall_mm) * 0.001 * 0.5).max(1e-3);
    let d_t = d_h / t;
    let d_b = (branch_od_mm.unwrap_or(od_mm * 0.65) * 0.001).clamp(0.01, d_h);
    let t_b = (branch_wall_mm.unwrap_or(wall_mm * 0.85) * 0.001).max(1e-4);
    let d_ratio = (d_b / d_h).clamp(0.1, 1.0);
    let t_ratio = (t_b / t).clamp(0.2, 1.5);

    match fitting {
        PipeFittingKind::Straight | PipeFittingKind::Reducer => B313FittingFactors {
            characteristic_h: 1.0, flexibility_k: 1.0, b31j_k_ib: 1.0, b31j_k_ob: 1.0, b31j_k_tb: 1.0,
            sif_in_plane_ii: 1.0, sif_out_plane_io: 1.0,
        },
        PipeFittingKind::WeldingElbow => {
            let rb = bend_radius_m.unwrap_or(rm * 3.0).max(rm * 1.5);
            let h = (t * rb) / (rm * rm);
            let k0 = (1.65 / h).max(1.0);
            let p_term = if pressure_pa > 0.0 && e_mod > 0.0 {
                6.0 * (pressure_pa / e_mod) * (rm / t).powf(7.0 / 3.0) * (rb / rm).powf(1.0 / 3.0)
            } else {
                0.0
            };
            let k = (k0 / (1.0 + p_term)).max(1.0);
            let ii = (0.9 / h.powf(2.0 / 3.0)).max(1.0);
            let io = (0.75 / h.powf(2.0 / 3.0)).max(1.0);
            B313FittingFactors {
                characteristic_h: h, flexibility_k: k, b31j_k_ib: k, b31j_k_ob: k, b31j_k_tb: 1.0,
                sif_in_plane_ii: ii, sif_out_plane_io: io,
            }
        }
        PipeFittingKind::UnreinforcedTee => {
            let h = t / rm;
            let io = (0.9 / h.powf(2.0 / 3.0)).max(1.0);
            let ii = (0.75 * io + 0.25).max(1.0);
            // ASME B31J Table 1-1 unreinforced fabricated tee branch flexibility (strongly governed by D/T & d/D)
            let k_ib = (0.15 * d_t.powf(1.1) * d_ratio.powf(0.5) * t_ratio).max(1.0);
            let k_ob = (0.28 * d_t.powf(1.35) * d_ratio.powf(0.85) * t_ratio).max(1.0);
            let k_tb = (0.12 * d_t.powf(1.0) * d_ratio.powf(0.5) * t_ratio).max(1.0);
            let k_eff = if branch_od_mm.is_some() { 0.5 * (k_ib + k_ob) } else { 1.0 };
            B313FittingFactors {
                characteristic_h: h, flexibility_k: k_eff, b31j_k_ib: k_ib, b31j_k_ob: k_ob, b31j_k_tb: k_tb,
                sif_in_plane_ii: ii, sif_out_plane_io: io,
            }
        }
        PipeFittingKind::ReinforcedTee => {
            let te = (pad_mm.unwrap_or(wall_mm) * 0.001).clamp(0.0, 1.5 * t);
            let t_eff = t + 0.5 * te;
            let h = t_eff.powf(2.5) / (t.powf(1.5) * rm);
            let io = (0.9 / h.powf(2.0 / 3.0)).max(1.0);
            let ii = (0.75 * io + 0.25).max(1.0);
            let dt_eff = d_h / t_eff;
            let k_ib = (0.12 * dt_eff.powf(1.05) * d_ratio.powf(0.5) * t_ratio).max(1.0);
            let k_ob = (0.22 * dt_eff.powf(1.25) * d_ratio.powf(0.85) * t_ratio).max(1.0);
            let k_tb = (0.10 * dt_eff.powf(0.95) * d_ratio.powf(0.5) * t_ratio).max(1.0);
            let k_eff = if branch_od_mm.is_some() { 0.5 * (k_ib + k_ob) } else { 1.0 };
            B313FittingFactors {
                characteristic_h: h, flexibility_k: k_eff, b31j_k_ib: k_ib, b31j_k_ob: k_ob, b31j_k_tb: k_tb,
                sif_in_plane_ii: ii, sif_out_plane_io: io,
            }
        }
        PipeFittingKind::ForgedTee => {
            let h = (4.4 * t) / rm;
            let io = (0.9 / h.powf(2.0 / 3.0)).max(1.0);
            let ii = (0.75 * io + 0.25).max(1.0);
            let k_ob = (0.09 * d_t.powf(0.95) * d_ratio.powf(0.5)).max(1.0);
            let k_ib = (0.06 * d_t.powf(0.85) * d_ratio.powf(0.4)).max(1.0);
            B313FittingFactors {
                characteristic_h: h, flexibility_k: 1.0, b31j_k_ib: k_ib, b31j_k_ob: k_ob, b31j_k_tb: 1.0,
                sif_in_plane_ii: ii, sif_out_plane_io: io,
            }
        }
        PipeFittingKind::Weldolet => {
            let h = (3.3 * t) / rm;
            let io = (0.9 / h.powf(2.0 / 3.0)).max(1.0);
            let ii = (0.75 * io + 0.25).max(1.0);
            let k_ob = (0.14 * d_t.powf(1.05) * d_ratio.powf(0.6)).max(1.0);
            let k_ib = (0.08 * d_t.powf(0.90) * d_ratio.powf(0.45)).max(1.0);
            B313FittingFactors {
                characteristic_h: h, flexibility_k: 1.0, b31j_k_ib: k_ib, b31j_k_ob: k_ob, b31j_k_tb: 1.0,
                sif_in_plane_ii: ii, sif_out_plane_io: io,
            }
        }
    }
}

fn hollow_pipe_kappa(ri: f64, ro: f64, nu: f64) -> f64 {
    let m = (ri / ro.max(1e-9)).clamp(0.0, 0.999);
    let m2 = m * m;
    let om2 = (1.0 + m2).powi(2);
    let num = 6.0 * (1.0 + nu) * om2;
    let den = (7.0 + 6.0 * nu) * om2 + (20.0 + 12.0 * nu) * m2;
    (num / den).clamp(0.5, 0.95)
}

fn beam_frame(p0: [f64; 3], p1: [f64; 3]) -> Result<([[f64; 3]; 3], f64), String> {
    let d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    let len = norm3(d);
    if len < 1e-6 { return Err("Zero-length pipe beam element.".into()); }
    let ex = [d[0] / len, d[1] / len, d[2] / len];
    let ref_up = if ex[1].abs() < 0.92 { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] };
    let ez = normalize3(cross3(ex, ref_up))?;
    let ey = cross3(ez, ex);
    Ok(([ex, ey, ez], len))
}

fn rotate_12x12(mat_loc: &[[f64; 12]; 12], r3: &[[f64; 3]; 3]) -> [[f64; 12]; 12] {
    let mut tmp = [[0.0f64; 12]; 12];
    for r in 0..12 {
        for blk in 0..4 {
            let off = blk * 3;
            for c in 0..3 {
                tmp[r][off + c] = mat_loc[r][off] * r3[0][c]
                    + mat_loc[r][off + 1] * r3[1][c]
                    + mat_loc[r][off + 2] * r3[2][c];
            }
        }
    }
    let mut out = [[0.0f64; 12]; 12];
    for blk in 0..4 {
        let off = blk * 3;
        for r in 0..3 {
            for c in 0..12 {
                out[off + r][c] = r3[0][r] * tmp[off][c]
                    + r3[1][r] * tmp[off + 1][c]
                    + r3[2][r] * tmp[off + 2][c];
            }
        }
    }
    out
}

fn to_local_12(u_glob: &[f64; 12], r3: &[[f64; 3]; 3]) -> [f64; 12] {
    let mut out = [0.0f64; 12];
    for blk in 0..4 {
        let off = blk * 3;
        for r in 0..3 {
            out[off + r] = r3[r][0] * u_glob[off] + r3[r][1] * u_glob[off + 1] + r3[r][2] * u_glob[off + 2];
        }
    }
    out
}

fn to_global_12(f_loc: &[f64; 12], r3: &[[f64; 3]; 3]) -> [f64; 12] {
    let mut out = [0.0f64; 12];
    for blk in 0..4 {
        let off = blk * 3;
        for c in 0..3 {
            out[off + c] = r3[0][c] * f_loc[off] + r3[1][c] * f_loc[off + 1] + r3[2][c] * f_loc[off + 2];
        }
    }
    out
}

struct PreparedPipeElem {
    start: usize,
    end: usize,
    len: f64,
    r3: [[f64; 3]; 3],
    a_metal: f64,
    z_mod: f64,
    od_m: f64,
    t_eff_m: f64,
    factors: B313FittingFactors,
    physical_arc: Option<PipePhysicalArc>, physical_length: Option<f64>, taper:Option<(PipePhysicalTaper,[f64;3],f64)>, gravity:[f64;3],sc_mpa:f64,sh_mpa:f64,
    k_loc: [[f64; 12]; 12],
    k_glob: [[f64; 12]; 12],
    m_glob: [[f64; 12]; 12],
    f_grav_loc: [f64; 12],
    f_grav_glob: [f64; 12],
    f_therm_loc: [f64; 12],
    f_therm_glob: [f64; 12],
    f_press_loc: [f64; 12],
    f_press_glob: [f64; 12],
}

fn build_prepared_elem(
    cfg: &NonlinearPipeStressConfig,
    el: &PipeStressElementSpec,
) -> Result<PreparedPipeElem, String> {
    let (r3, len) = beam_frame(cfg.nodes_m[el.start_node], cfg.nodes_m[el.end_node])?;
    let od = el.outer_diameter_mm * 0.001;
    let t_nom = el.wall_thickness_mm * 0.001;
    let corr = el.corrosion_allowance_mm.unwrap_or(0.0) * 0.001;
    let t_eff = t_nom - corr;
    let ro = 0.5 * od;
    let ri = ro - t_nom;
    let ri_eff = ro - t_eff;

    let a_metal = PI * (ro * ro - ri * ri);
    let a_fluid = PI * ri * ri;
    let i_bend = (PI / 4.0) * (ro.powi(4) - ri.powi(4));
    let i_eff = (PI / 4.0) * (ro.powi(4) - ri_eff.powi(4));
    let z_mod = i_eff / ro;
    let j_tors = 2.0 * i_bend;

    let material=cfg.material_by_element.as_ref().and_then(|m|m.get(&el.id));
    let mm=cfg.mechanical_reference_material_by_element.as_ref().and_then(|m|m.get(&el.id));
    let e_mod=mm.map_or(material.map_or(cfg.youngs_modulus_pa,|m|m.youngs_modulus_pa),|m|m.youngs_modulus_pa);
    let nu=mm.map_or(material.map_or(cfg.poissons_ratio,|m|m.poissons_ratio),|m|m.poissons_ratio);
    let density=mm.map_or(material.map_or(cfg.metal_density_kg_m3,|m|m.metal_density_kg_m3),|m|m.metal_density_kg_m3);
    let alpha=material.map_or(cfg.thermal_alpha_per_k.unwrap_or(0.),|m|m.thermal_alpha_per_k);
    let sc_mpa=material.map_or(cfg.allowable_sc_pa.unwrap_or(0.),|m|m.allowable_sc_pa)/1e6;
    let sh_mpa=material.map_or(cfg.allowable_sh_pa.unwrap_or(0.),|m|m.allowable_sh_pa)/1e6;
    let g_mod = e_mod / (2.0 * (1.0 + nu));

    let mut factors = asme_b31j_full_factors(
        el.fitting_kind, el.outer_diameter_mm, el.wall_thickness_mm,
        el.branch_od_mm, el.branch_wall_mm, el.bend_radius_m, el.pad_thickness_mm, el.pressure_pa, e_mod,
    );
    if let Some(a)=&el.physical_arc{factors.flexibility_k=a.in_plane_flexibility.max(a.out_of_plane_flexibility);factors.sif_in_plane_ii=a.sif_in_plane;factors.sif_out_plane_io=a.sif_out_of_plane;}


    if let Some(t)=&el.physical_taper{factors.flexibility_k=1.0;factors.sif_in_plane_ii=t.sif_in_plane;factors.sif_out_plane_io=t.sif_out_of_plane;}
    let ei = (e_mod * i_bend) / factors.flexibility_k;
    let ea = e_mod * a_metal;
    let gj = g_mod * j_tors;
    let kappa = hollow_pipe_kappa(ri, ro, nu);
    let phi = if cfg.reference_case.as_ref().and_then(|c|c.beam_theory.as_deref())==Some("EULER_BERNOULLI_SOURCE_REFERENCE"){0.0}else{(12.0 * ei) / (kappa * g_mod * a_metal * len * len).max(1e-18)};
    let den = 1.0 + phi;
    let l2 = len * len;
    let l3 = l2 * len;

    let mut kl = [[0.0f64; 12]; 12];
    let ka = ea / len;
    kl[0][0] = ka; kl[0][6] = -ka; kl[6][0] = -ka; kl[6][6] = ka;
    let kt = gj / len;
    kl[3][3] = kt; kl[3][9] = -kt; kl[9][3] = -kt; kl[9][9] = kt;

    let c12 = 12.0 * ei / (l3 * den);
    let c6 = 6.0 * ei / (l2 * den);
    let c4 = (4.0 + phi) * ei / (len * den);
    let c2 = (2.0 - phi) * ei / (len * den);

    kl[1][1] = c12;  kl[1][5] = c6;   kl[1][7] = -c12;  kl[1][11] = c6;
    kl[5][1] = c6;   kl[5][5] = c4;   kl[5][7] = -c6;   kl[5][11] = c2;
    kl[7][1] = -c12; kl[7][5] = -c6;  kl[7][7] = c12;   kl[7][11] = -c6;
    kl[11][1] = c6;  kl[11][5] = c2;  kl[11][7] = -c6;  kl[11][11] = c4;

    kl[2][2] = c12;  kl[2][4] = -c6;  kl[2][8] = -c12;  kl[2][10] = -c6;
    kl[4][2] = -c6;  kl[4][4] = c4;   kl[4][8] = c6;    kl[4][10] = c2;
    kl[8][2] = -c12; kl[8][4] = c6;   kl[8][8] = c12;   kl[8][10] = c6;
    kl[10][2] = -c6; kl[10][4] = c2;  kl[10][8] = c6;   kl[10][10] = c4;

    // Consistent mass matrix (metal + fluid + insulation)
    let m_per_m = (density * a_metal + el.fluid_density_kg_m3 * a_fluid + el.insulation_mass_kg_m.unwrap_or(0.0).max(0.0))*el.source_chord.as_ref().map_or(1.,|c|c.physical_length_m/len);
    let tot_m = m_per_m * len;
    let cm = tot_m / 420.0;
    let mt = density * j_tors * el.source_chord.as_ref().map_or(len,|c|c.physical_length_m);
    let mut ml = [[0.0f64; 12]; 12];
    ml[0][0] = tot_m / 3.0; ml[0][6] = tot_m / 6.0; ml[6][0] = tot_m / 6.0; ml[6][6] = tot_m / 3.0;
    ml[3][3] = mt / 3.0;    ml[3][9] = mt / 6.0;    ml[9][3] = mt / 6.0;    ml[9][9] = mt / 3.0;
    ml[1][1] = 156.0 * cm; ml[1][5] = 22.0 * len * cm; ml[1][7] = 54.0 * cm; ml[1][11] = -13.0 * len * cm;
    ml[5][1] = 22.0 * len * cm; ml[5][5] = 4.0 * l2 * cm; ml[5][7] = 13.0 * len * cm; ml[5][11] = -3.0 * l2 * cm;
    ml[7][1] = 54.0 * cm; ml[7][5] = 13.0 * len * cm; ml[7][7] = 156.0 * cm; ml[7][11] = -22.0 * len * cm;
    ml[11][1] = -13.0 * len * cm; ml[11][5] = -3.0 * l2 * cm; ml[11][7] = -22.0 * len * cm; ml[11][11] = 4.0 * l2 * cm;
    ml[2][2] = 156.0 * cm; ml[2][4] = -22.0 * len * cm; ml[2][8] = 54.0 * cm; ml[2][10] = 13.0 * len * cm;
    ml[4][2] = -22.0 * len * cm; ml[4][4] = 4.0 * l2 * cm; ml[4][8] = -13.0 * len * cm; ml[4][10] = -3.0 * l2 * cm;
    ml[8][2] = 54.0 * cm; ml[8][4] = -13.0 * len * cm; ml[8][8] = 156.0 * cm; ml[8][10] = 22.0 * len * cm;
    ml[10][2] = 13.0 * len * cm; ml[10][4] = -3.0 * l2 * cm; ml[10][8] = 22.0 * len * cm; ml[10][10] = 4.0 * l2 * cm;

    // Consistent distributed gravity load (global -Y -> projected onto local beam axes)
    let w_glob = [0.0, -m_per_m * G_ACCEL, 0.0];
    let wx = dot3(w_glob, r3[0]);
    let wy = dot3(w_glob, r3[1]);
    let wz = dot3(w_glob, r3[2]);
    let mut f_grav_loc = [
        0.5 * wx * len, 0.5 * wy * len, 0.5 * wz * len, 0.0, -wz * l2 / 12.0, wy * l2 / 12.0,
        0.5 * wx * len, 0.5 * wy * len, 0.5 * wz * len, 0.0, wz * l2 / 12.0, -wy * l2 / 12.0,
    ];


    // Equivalent thermal expansion axial nodal forces: F_th = E*A*alpha*dT (pushes node 0 in -ex, node 1 in +ex)
    let f_th_ax = ea * alpha * el.delta_temp_c;
    let mut f_therm_loc = [-f_th_ax, 0.0, 0.0, 0.0, 0.0, 0.0, f_th_ax, 0.0, 0.0, 0.0, 0.0, 0.0];


    // Pressure axial Bourdon/Poisson elongation force: F_p = P * A_i * (1 - 2*nu)
    let f_p_ax = el.pressure_pa * a_fluid * (1.0 - 2.0 * nu);
    let mut f_press_loc = [-f_p_ax, 0.0, 0.0, 0.0, 0.0, 0.0, f_p_ax, 0.0, 0.0, 0.0, 0.0, 0.0];
    let mut physical_length=el.source_chord.as_ref().map(|c|c.physical_length_m);let mut taper=None;
    let mut kg=rotate_12x12(&kl,&r3);
    if let Some(a)=&el.physical_arc{
      let config=|q:[f64;3],strain:f64|PhysicalMemberConfig{path:PhysicalPathSpec::Arc{start_m:cfg.nodes_m[el.start_node],end_m:cfg.nodes_m[el.end_node],center_m:a.center_m,normal:a.normal,sweep_rad:a.sweep_rad},od_m:od,wall_m:t_nom,end_od_m:None,end_wall_m:None,youngs_modulus_pa:e_mod,shear_modulus_pa:g_mod,in_plane_flexibility:a.in_plane_flexibility,out_of_plane_flexibility:a.out_of_plane_flexibility,torsion_flexibility:a.torsion_flexibility,uniform_load_n_per_m:q,load_linear_n_per_m:None,load_quadratic_n_per_m:None,uniform_axial_strain:strain};
      let gravity=physical_member_candidate(&config(w_glob,0.0))?;
      let thermal=physical_member_candidate(&config([0.0;3],f_th_ax/ea))?;
      let press=physical_member_candidate(&config([0.0;3],f_p_ax/ea))?;
      kg=gravity.global_stiffness;let rt=std::array::from_fn(|i|std::array::from_fn(|j|r3[j][i]));
      kl=rotate_12x12(&kg,&rt);physical_length=Some(gravity.physical_length_m);
      f_grav_loc=to_local_12(&gravity.equivalent_load,&r3);f_therm_loc=to_local_12(&thermal.equivalent_load,&r3);f_press_loc=to_local_12(&press.equivalent_load,&r3);
    }else if let Some(t)=&el.physical_taper{
      let end_od=t.end_outer_diameter_mm/1000.0;let end_wall=t.end_wall_thickness_mm/1000.0;
      let weight=|x:f64|{let d=od+(end_od-od)*x;let wall=t_nom+(end_wall-t_nom)*x;let ri=d/2.0-wall;-G_ACCEL*(density*PI*((d/2.0).powi(2)-ri.powi(2))+el.fluid_density_kg_m3*PI*ri.powi(2)+el.insulation_mass_kg_m.unwrap_or(0.0)+(t.end_insulation_mass_kg_m.unwrap_or(el.insulation_mass_kg_m.unwrap_or(0.))-el.insulation_mass_kg_m.unwrap_or(0.))*x)};
      let q0=weight(0.0);let q_end=weight(1.0);let q2=2.0*(q_end+q0-2.0*weight(0.5));let q1=q_end-q0-q2;
      let config=|q:[f64;3],linear:Option<[f64;3]>,quadratic:Option<[f64;3]>,strain:f64|PhysicalMemberConfig{path:PhysicalPathSpec::Straight{start_m:cfg.nodes_m[el.start_node],end_m:cfg.nodes_m[el.end_node]},od_m:od,wall_m:t_nom,end_od_m:Some(end_od),end_wall_m:Some(end_wall),youngs_modulus_pa:e_mod,shear_modulus_pa:g_mod,in_plane_flexibility:1.0,out_of_plane_flexibility:1.0,torsion_flexibility:1.0,uniform_load_n_per_m:q,load_linear_n_per_m:linear,load_quadratic_n_per_m:quadratic,uniform_axial_strain:strain};
      let gravity=physical_member_candidate(&config([0.,q0,0.],Some([0.,q1,0.]),Some([0.,q2,0.]),0.))?;
      let thermal=physical_member_candidate(&config([0.;3],None,None,f_th_ax/ea))?;
      kg=gravity.global_stiffness;let rt=std::array::from_fn(|i|std::array::from_fn(|j|r3[j][i]));kl=rotate_12x12(&kg,&rt);
      physical_length=Some(gravity.physical_length_m);taper=Some((t.clone(),[q0,q1,q2],t_nom));
      f_grav_loc=to_local_12(&gravity.equivalent_load,&r3);f_therm_loc=to_local_12(&thermal.equivalent_load,&r3);f_press_loc=[0.;12];
    }

    let f_grav_glob=to_global_12(&f_grav_loc,&r3);let f_therm_glob=to_global_12(&f_therm_loc,&r3);let f_press_glob=to_global_12(&f_press_loc,&r3);

    Ok(PreparedPipeElem {
        start: el.start_node,
        end: el.end_node,
        len,
        r3,
        a_metal,
        z_mod,
        od_m: od,
        t_eff_m: t_eff,
        factors,
        k_loc: kl,
        physical_arc:el.physical_arc.clone(),physical_length,taper,gravity:w_glob,sc_mpa,sh_mpa,
        k_glob: kg,
        m_glob: rotate_12x12(&ml, &r3),
        f_grav_loc,
        f_grav_glob,
        f_therm_loc,
        f_therm_glob,
        f_press_loc,
        f_press_glob,
    })
}

fn physical_arc_wrenches(start:[f64;3],a:&PipePhysicalArc,root_chord:&[f64;12],r3:&[[f64;3];3],q:[f64;3])->Vec<[f64;6]>{
 let global=to_global_12(root_chord,r3);let f0=[-global[0],-global[1],-global[2]];let m0=[-global[3],-global[4],-global[5]];
 let sub=|a:[f64;3],b:[f64;3]|-> [f64;3]{std::array::from_fn(|i|a[i]-b[i])};
 let add=|a:[f64;3],b:[f64;3]|-> [f64;3]{std::array::from_fn(|i|a[i]+b[i])};
 let mul=|a:[f64;3],k:f64| a.map(|v|v*k);
 let n=mul(a.normal,1.0/norm3(a.normal));let r=sub(start,a.center_m);let rv=cross3(n,r);let l=norm3(r)*a.sweep_rad.abs();
 (0..=128).map(|i|{let s=l*i as f64/128.0;let theta=a.sweep_rad*s/l;let pos=add(a.center_m,add(mul(r,theta.cos()),mul(rv,theta.sin())));
 let t=mul(add(mul(r,-theta.sin()),mul(rv,theta.cos())),a.sweep_rad/l);let y=cross3(n,t);
 let im=add(mul(sub(a.center_m,pos),s),mul(add(mul(r,theta.sin()),mul(rv,1.0-theta.cos())),l/a.sweep_rad));
 let f=sub(f0,mul(q,s));let m=sub(sub(m0,cross3(sub(pos,start),f0)),cross3(im,q));
 [dot3(f,t),dot3(f,y),dot3(f,n),dot3(m,t),dot3(m,y),dot3(m,n)]}).collect()
}

#[derive(Clone)]
struct SupportEval {
    status: String,
    reaction_n: [f64; 3],
    moment_nm: [f64; 3],
    friction_n: f64,
    lifted: bool,
}

#[derive(Clone)]
struct PipeTrial {
    u: Vec<f64>, u_low:Vec<f64>, converged: bool, sups: Vec<SupportEval>, k: Vec<Triplet<usize,usize,f64>>,
    slip: Vec<[f64;2]>, residual: f64, iterations: usize,exact_contacts:Option<Vec<ExactContactHistoryReceipt>>,kinematic_link_loads:Vec<PipeKinematicLinkLoad>
}

fn advance_pipe_path<F>(case_id:&str, from:&[f64], to:&[f64], initial:Option<&PipeTrial>, history:bool, solve:&F, receipts:&mut Vec<PipeHistoryStep>,schedule:Option<&[f64]>) -> Result<PipeTrial,String>
where F: Fn(&[f64],Option<&PipeTrial>,f64)->Result<PipeTrial,String> {
    let mut state:Option<PipeTrial>=None; let mut fraction=0.0_f64;
    let cap=if history {1.0/8.0} else {1.0}; let mut step=cap;
    for attempt in 0..512 {
        if fraction>=1.0-1e-12 {return state.ok_or_else(||"No accepted state".into());}
        let target=if let Some(v)=schedule{*v.get(attempt).ok_or_else(||"Reviewed load fractions did not reach full load".to_owned())?}else{(fraction+step).min(1.0)};
        let f:Vec<f64>=from.iter().zip(to).map(|(a,b)|a+target*(b-a)).collect();
        match solve(&f,state.as_ref().or(initial),target) {
            Ok(trial) => {
                receipts.push(PipeHistoryStep{case_id:case_id.into(),fraction:target,accepted:trial.converged,residual:if trial.residual.is_finite(){Some(trial.residual)}else{None},iterations:trial.iterations,reason:if trial.converged{None}else{Some("Residual did not converge".into())},exact_contacts:if trial.converged{trial.exact_contacts.clone()}else{None}});
                if trial.converged {state=Some(trial);fraction=target;step=(step*2.0).min(cap);continue;}
            }
            Err(e)=>receipts.push(PipeHistoryStep{case_id:case_id.into(),fraction:target,accepted:false,residual:None,iterations:0,reason:Some(e),exact_contacts:None}),
        }
        if schedule.is_some(){return Err(format!("Pipe stress HOLD: {case_id} reviewed fraction {target} rejected; no changed source schedule. Cause: {}.",receipts.last().and_then(|r|r.reason.as_deref()).unwrap_or("Residual did not converge")));}
        step/=2.0;
        if step<1.0/1024.0 { return Err(format!("Pipe stress HOLD: {case_id} rejected near fraction {target}; no accepted final state. Cause: {}.",receipts.last().and_then(|r|r.reason.as_deref()).unwrap_or("Residual did not converge"))); }
    }
    Err(format!("Pipe stress HOLD: {case_id} step limit."))
}

fn invert_lower(l: &Mat<f64>) -> Mat<f64> {
    let q = l.nrows();
    let mut inv = Mat::<f64>::zeros(q, q);
    for i in 0..q {
        inv[(i, i)] = 1.0 / l[(i, i)];
        for j in 0..i {
            let mut s = 0.0;
            for k in j..i { s += l[(i, k)] * inv[(k, j)]; }
            inv[(i, j)] = -s / l[(i, i)];
        }
    }
    inv
}

/// Trial friction return map. A rejected Newton/load step cannot change committed slip.
fn friction_return(u:[f64;2],committed:[f64;2],k:f64,normal:f64,mu:f64)->([f64;2],[f64;2],bool,[f64;3]){
    if normal<=0.0 || mu<=0.0{return ([0.0;2],u,false,[0.0;3]);}
    let tx=-k*(u[0]-committed[0]);let tz=-k*(u[1]-committed[1]);let norm=tx.hypot(tz);let cap=mu*normal;
    if norm<=cap{return ([tx,tz],committed,false,[k,k,0.0]);}
    let sx=tx/norm;let sz=tz/norm;let rx=cap*sx;let rz=cap*sz;let ct=k*cap/norm;
    ([rx,rz],[u[0]+rx/k,u[1]+rz/k],true,[ct*(1.0-sx*sx),ct*(1.0-sz*sz),-ct*sx*sz])
}

#[cfg(test)]
#[test]
fn nonlinear_pipe_friction_memory_reversal_and_liftoff() {
    let (a,slip,_,_)=friction_return([0.1,0.0],[0.0,0.0],1000.0,100.0,0.3);
    assert!((a[0]+30.0).abs()<1e-10);
    let (b,slip,_,_)=friction_return([0.09,0.0],slip,1000.0,100.0,0.3);
    assert!((b[0]+20.0).abs()<1e-10);
    let (c,slip,_,_)=friction_return([0.02,0.0],slip,1000.0,100.0,0.3);
    assert!((c[0]-30.0).abs()<1e-10);
    let (open,slip,_,_)=friction_return([0.23,0.04],slip,1000.0,0.0,0.3);
    assert_eq!(open,[0.0;2]);let (closed,_,_,_)=friction_return([0.23,0.04],slip,1000.0,100.0,0.3);
    assert_eq!(closed,[0.0;2]);
}

/// Evaluates nonlinear support forces & symmetric tangent stiffness contributions at current displacement vector `u`.
fn eval_supports(
    supports: &[NonlinearPipeSupport],
    u: &[f64],
    default_k: f64,
    f_int: &mut [f64],
    extra_trips: &mut Vec<Triplet<usize, usize, f64>>,
    fixed_mask: &[bool],
    committed_slip: &[[f64;2]], trial_slip: &mut [[f64;2]],
    boundary_tangent:bool,trial_rows:&mut Vec<ActiveSupportDirection>,strict_rows:&mut Vec<ActiveSupportDirection>,
) -> Vec<SupportEval> {
    let mut out = Vec::with_capacity(supports.len());
    let mut rank=|node:usize,dir:[f64;3],strict:bool|{if boundary_tangent{trial_rows.push((node,dir));if strict{strict_rows.push((node,dir));}}};
    let mut add_k = |r: usize, c: usize, v: f64| {
        if fixed_mask[r] || fixed_mask[c] || v.abs() <= 1e-24 { return; }
        if r >= c { extra_trips.push(Triplet::new(r, c, v)); }
        else { extra_trips.push(Triplet::new(c, r, v)); }
    };

    for (si,sup) in supports.iter().enumerate() {
        match sup {
            NonlinearPipeSupport::Anchor { node_index } => {
                out.push(SupportEval {
                    status: "ANCHORED".into(),
                    reaction_n: [0.0; 3],
                    moment_nm: [0.0; 3],
                    friction_n: 0.0,
                    lifted: false,
                });
                let _ = node_index;
            }
            NonlinearPipeSupport::NormalConstraint{..}|NonlinearPipeSupport::FixedDof{..}=>unreachable!("Validated exact normal support cannot enter legacy penalty solver"),
            NonlinearPipeSupport::RestY { node_index, gap_m, friction_mu, stiffness_n_m } => {
                let d0 = node_index * 6;
                let ky = stiffness_n_m.unwrap_or(default_k);
                let kt = ky;
                let g0 = gap_m.max(0.0);
                let uy = u[d0 + 1];
                let pen = -g0 - uy; // > 0 when resting on shoe
                if pen > 0.0 || boundary_tangent&&pen==0.0 {
                    let ny = ky * pen.max(0.0);rank(*node_index,[0.,1.,0.],ny>0.0);
                    f_int[d0 + 1] -= ny;
                    add_k(d0 + 1, d0 + 1, ky);

                    let (reaction,slip,sliding,tangent)=friction_return([u[d0],u[d0+2]],committed_slip[si],kt,ny,*friction_mu);
                    trial_slip[si]=slip;
                    let [rx,rz]=reaction;let [a,b,c]=tangent;for dir in friction_tangent_directions(tangent){rank(*node_index,dir,ny>0.0);}
                    f_int[d0]-=rx;f_int[d0+2]-=rz;
                    add_k(d0,d0,a);add_k(d0+2,d0+2,b);add_k(d0+2,d0,c);
                    let st=if ny<=0.0{"TOUCHING"}else if *friction_mu<=0.0{"CLOSED"}else if sliding{"SLIDING"}else{"STICK"};
                    out.push(SupportEval { status: st.into(), reaction_n: [rx, ny, rz], moment_nm: [0.0; 3], friction_n: rx.hypot(rz), lifted: false });
                } else {
                    trial_slip[si]=[u[d0],u[d0+2]];
                    out.push(SupportEval { status: "LIFT_OFF".into(), reaction_n: [0.0; 3], moment_nm: [0.0; 3], friction_n: 0.0, lifted: true });
                }
            }
            NonlinearPipeSupport::GuideGap { node_index, direction, gap_m, stiffness_n_m } => {
                let d0 = node_index * 6;
                let dir = normalize3(*direction).unwrap_or([0.0, 0.0, 1.0]);
                let kg = stiffness_n_m.unwrap_or(default_k);
                let g = gap_m.max(0.0);
                let u_d = u[d0] * dir[0] + u[d0 + 1] * dir[1] + u[d0 + 2] * dir[2];
                let excess = if u_d > g { u_d - g } else if u_d < -g { u_d + g } else { 0.0 };
                if excess.abs() > 0.0 || boundary_tangent&&(g==0.0||u_d.abs()==g) {
                    rank(*node_index,dir,excess!=0.0||g==0.0);let f_mag = -kg * excess; // reaction on pipe opposing displacement
                    for c in 0..3 { f_int[d0 + c] -= f_mag * dir[c]; }
                    for r in 0..3 {
                        for c in r..3 { add_k(d0 + c, d0 + r, kg * dir[r] * dir[c]); }
                    }
                    out.push(SupportEval {
                        status: "GAP_CLOSED".into(),
                        reaction_n: [f_mag * dir[0], f_mag * dir[1], f_mag * dir[2]],
                        moment_nm: [0.0; 3],
                        friction_n: 0.0,
                        lifted: false,
                    });
                } else {
                    out.push(SupportEval { status: "GAP_OPEN".into(), reaction_n: [0.0; 3], moment_nm: [0.0; 3], friction_n: 0.0, lifted: false });
                }
            }
            NonlinearPipeSupport::LimitStop { node_index, direction, pos_gap_m, neg_gap_m, stiffness_n_m } => {
                let d0 = node_index * 6;
                let dir = normalize3(*direction).unwrap_or([1.0, 0.0, 0.0]);
                let ks = stiffness_n_m.unwrap_or(default_k);
                let u_d = u[d0] * dir[0] + u[d0 + 1] * dir[1] + u[d0 + 2] * dir[2];
                let excess = if u_d > pos_gap_m.max(0.0) {
                    u_d - pos_gap_m.max(0.0)
                } else if let Some(ng) = neg_gap_m {
                    if u_d < -ng.max(0.0) { u_d + ng.max(0.0) } else { 0.0 }
                } else {
                    0.0
                };
                let bilateral_zero=*pos_gap_m==0.0&&*neg_gap_m==Some(0.0);
                if excess.abs() > 0.0 || boundary_tangent&&(bilateral_zero||u_d==*pos_gap_m||neg_gap_m.is_some_and(|ng|u_d == -ng)) {
                    rank(*node_index,dir,excess!=0.0||bilateral_zero);let f_mag = -ks * excess;
                    for c in 0..3 { f_int[d0 + c] -= f_mag * dir[c]; }
                    for r in 0..3 {
                        for c in r..3 { add_k(d0 + c, d0 + r, ks * dir[r] * dir[c]); }
                    }
                    out.push(SupportEval {
                        status: "STOP_ACTIVE".into(),
                        reaction_n: [f_mag * dir[0], f_mag * dir[1], f_mag * dir[2]],
                        moment_nm: [0.0; 3],
                        friction_n: 0.0,
                        lifted: false,
                    });
                } else {
                    out.push(SupportEval { status: "STOP_OPEN".into(), reaction_n: [0.0; 3], moment_nm: [0.0; 3], friction_n: 0.0, lifted: false });
                }
            }
            NonlinearPipeSupport::SpringHanger { node_index, cold_load_n, spring_rate_n_m } => {
                let d0 = node_index * 6;
                let ks = spring_rate_n_m.max(0.0);if ks>0.0{rank(*node_index,[0.,1.,0.],true);}
                let fy = *cold_load_n - ks * u[d0 + 1];
                f_int[d0 + 1] -= fy;
                add_k(d0 + 1, d0 + 1, ks);
                out.push(SupportEval { status: "SPRING".into(), reaction_n: [0.0, fy, 0.0], moment_nm: [0.0; 3], friction_n: 0.0, lifted: false });
            }
        }
    }
    out
}

/// Extracts lowest `num_modes` natural frequencies at a linearized tangent matrix (K_base + K_supports_active).
fn extract_linearized_modes(
    dof_count: usize,
    fixed_mask: &[bool],
    k_base_lower: &[Triplet<usize, usize, f64>],
    k_sup_trips: &[Triplet<usize, usize, f64>],
    m_base_lower: &[Triplet<usize, usize, f64>],
    num_modes: usize,
) -> Vec<f64> {
    let free_map: Vec<usize> = (0..dof_count).filter(|&d| !fixed_mask[d]).collect();
    let n_free = free_map.len();
    if n_free == 0 || n_free > 420 {
        return vec![];
    }
    let mut g2f = vec![usize::MAX; dof_count];
    for (fi, &gd) in free_map.iter().enumerate() { g2f[gd] = fi; }

    let mut k_dense = Mat::<f64>::zeros(n_free, n_free);
    let mut m_dense = Mat::<f64>::zeros(n_free, n_free);

    for t in k_base_lower.iter().chain(k_sup_trips.iter()) {
        let (fr, fc) = (g2f[t.row], g2f[t.col]);
        if fr == usize::MAX || fc == usize::MAX { continue; }
        k_dense[(fr, fc)] += t.val;
        if fr != fc { k_dense[(fc, fr)] += t.val; }
    }
    for t in m_base_lower {
        let (fr, fc) = (g2f[t.row], g2f[t.col]);
        if fr == usize::MAX || fc == usize::MAX { continue; }
        m_dense[(fr, fc)] += t.val;
        if fr != fc { m_dense[(fc, fr)] += t.val; }
    }

    let Ok(m_chol) = m_dense.llt(Side::Lower) else { return vec![]; };
    let l_inv = invert_lower(&m_chol.L().to_owned());
    let mut a_std = &l_inv * &k_dense * l_inv.transpose();
    for i in 0..n_free {
        for j in (i + 1)..n_free {
            let s = 0.5 * (a_std[(i, j)] + a_std[(j, i)]);
            a_std[(i, j)] = s; a_std[(j, i)] = s;
        }
    }
    let Ok(eig) = a_std.self_adjoint_eigen(Side::Lower) else { return vec![]; };
    let s_vec = eig.S().column_vector();
    let mut eigs: Vec<f64> = (0..n_free).map(|i| s_vec[i].max(0.0)).collect();
    eigs.sort_by(|a, b| a.total_cmp(b));
    let k_out = num_modes.clamp(1, n_free);
    (0..k_out).map(|i| eigs[i].sqrt() / (2.0 * PI)).collect()
}

fn validate_pipe_config(cfg: &NonlinearPipeStressConfig) -> Result<(), String> {
    let n = cfg.nodes_m.len();
    let finite = |x:f64| x.is_finite();
    let pos = |x:f64| x.is_finite() && x>0.0;
    let nonneg = |x:f64| x.is_finite() && x>=0.0;
    let invalid = |why:&str| Err(format!("Pipe stress HOLD: {why}"));
    if n<2 || cfg.elements.is_empty() || !cfg.nodes_m.iter().flatten().all(|&x| finite(x)) { return invalid("invalid geometry"); }
    if !pos(cfg.youngs_modulus_pa) || !nonneg(cfg.poissons_ratio) || cfg.poissons_ratio>=0.5 || !pos(cfg.metal_density_kg_m3) || (cfg.mechanical_reference_material_by_element.is_none()&&(!cfg.thermal_alpha_per_k.is_some_and(finite)||!cfg.allowable_sc_pa.is_some_and(pos)||!cfg.allowable_sh_pa.is_some_and(pos))) || !pos(cfg.cyclic_factor_f.unwrap_or(1.0)) { return invalid("invalid material"); }
    if let Some(materials)=&cfg.mechanical_reference_material_by_element{if cfg.reference_case.as_ref().and_then(|r|r.beam_theory.as_deref())!=Some("EULER_BERNOULLI_SOURCE_REFERENCE")||cfg.support_stability_profile.as_deref()!=Some("EXACT_NORMAL_REFERENCE")||cfg.material_by_element.is_some()||cfg.thermal_alpha_per_k.is_some()||cfg.allowable_sc_pa.is_some()||cfg.allowable_sh_pa.is_some()||materials.len()!=cfg.elements.len()||cfg.elements.iter().any(|e|materials.get(&e.id).is_none_or(|m|!pos(m.youngs_modulus_pa)||!nonneg(m.poissons_ratio)||m.poissons_ratio>=0.5||!pos(m.metal_density_kg_m3))){return invalid("incomplete mechanical-only source material authority");}}
    if let Some(materials)=&cfg.material_by_element{
      if materials.keys().any(|id|!cfg.elements.iter().any(|e|&e.id==id)){return invalid("material references unknown member");}
      for e in &cfg.elements{
       let m=materials.get(&e.id).ok_or_else(||format!("Missing material for {}",e.id))?;
       if !pos(m.youngs_modulus_pa)||!nonneg(m.poissons_ratio)||m.poissons_ratio>=0.5||!pos(m.metal_density_kg_m3)||!finite(m.thermal_alpha_per_k)||!pos(m.allowable_sc_pa)||!pos(m.allowable_sh_pa){return invalid("invalid per-member material");}
      }
    }
    if let Some(c)=&cfg.reference_case{
      if c.id.trim().is_empty()||c.id.len()>100||!["W","W+H"].contains(&c.formula.as_str())||!["OWNER_BENCHMARK_REFERENCE","CAESAR_REPORTED_CASE"].contains(&c.authority.as_str())||c.evidence_ref.trim().is_empty()||!c.verified||c.beam_theory.as_deref().is_some_and(|v|v!="EULER_BERNOULLI_SOURCE_REFERENCE")||c.precision_method.as_deref().is_some_and(|v|v!="DOUBLE_DOUBLE_SPARSE_REFERENCE"||c.beam_theory.as_deref()!=Some("EULER_BERNOULLI_SOURCE_REFERENCE")){return invalid("incomplete named reference case authority");}
      if cfg.elements.iter().any(|e|e.pressure_pa!=0.0||e.delta_temp_c!=0.0)||!cfg.occasional_forces.is_empty()||cfg.extra_thermal_scale_cases.as_ref().is_some_and(|v|!v.is_empty())||cfg.seismic_accel_g.is_some_and(|g|g.iter().any(|&v|v!=0.0))||(c.formula=="W"&&cfg.supports.iter().any(|s|matches!(s,NonlinearPipeSupport::SpringHanger{cold_load_n,..} if *cold_load_n!=0.0))){return invalid("named W/W+H reference inputs must match verified formula");}
    }
    let mut adj=vec![Vec::<usize>::new();n]; let mut ids=std::collections::HashSet::new();
    for e in &cfg.elements {
        if e.id.is_empty() || !ids.insert(&e.id) || e.start_node>=n || e.end_node>=n || e.start_node==e.end_node { return invalid("invalid member identity/endpoints"); }
        if !pos(e.outer_diameter_mm) || !pos(e.wall_thickness_mm) || 2.0*e.wall_thickness_mm>=e.outer_diameter_mm || !nonneg(e.corrosion_allowance_mm.unwrap_or(0.0)) || e.corrosion_allowance_mm.unwrap_or(0.0)>=e.wall_thickness_mm || !nonneg(e.pressure_pa) || !finite(e.delta_temp_c) || !nonneg(e.fluid_density_kg_m3) || !nonneg(e.insulation_mass_kg_m.unwrap_or(0.0)) { return invalid("invalid member physical properties"); }
        if let Some(c)=&e.source_chord{let l=norm3(std::array::from_fn(|i|cfg.nodes_m[e.end_node][i]-cfg.nodes_m[e.start_node][i]));if cfg.reference_case.as_ref().and_then(|r|r.beam_theory.as_deref())!=Some("EULER_BERNOULLI_SOURCE_REFERENCE")||e.fitting_kind!=PipeFittingKind::Straight||e.physical_arc.is_some()||e.physical_taper.is_some()||c.source_member_id.is_empty()||!nonneg(c.start_station_m)||!pos(c.end_station_m)||!pos(c.physical_length_m)||(c.end_station_m-c.start_station_m-c.physical_length_m).abs()>1e-8*c.physical_length_m.max(1.)||c.physical_length_m<l*(1.-1e-7)||c.physical_length_m>l*1.01{return invalid("invalid reviewed source chord");}}
        if e.fitting_kind==PipeFittingKind::Reducer&&e.physical_taper.is_none(){return invalid("reducer requires explicit physical taper");}
        if let Some(t)=&e.physical_taper{
          if e.physical_arc.is_some()||e.fitting_kind!=PipeFittingKind::Reducer||!t.concentric||!pos(t.end_outer_diameter_mm)||!pos(t.end_wall_thickness_mm)||2.0*t.end_wall_thickness_mm>=t.end_outer_diameter_mm||e.corrosion_allowance_mm.unwrap_or(0.0)>=t.end_wall_thickness_mm||!pos(t.sif_in_plane)||!pos(t.sif_out_of_plane){return invalid("invalid explicit concentric taper");}
          if t.end_insulation_mass_kg_m.is_some_and(|m|!nonneg(m)||cfg.reference_case.as_ref().and_then(|c|c.beam_theory.as_deref())!=Some("EULER_BERNOULLI_SOURCE_REFERENCE")){return invalid("unqualified source taper insulation");}
          if e.pressure_pa!=0.0{return invalid("pressure thrust ownership not qualified for taper");}
          if cfg.seismic_accel_g.is_some_and(|g|g.iter().any(|&v|v!=0.0)){return invalid("physical taper inertia loading not yet qualified");}
        }
        if let Some(a)=&e.physical_arc{
            if cfg.reference_case.as_ref().and_then(|c|c.beam_theory.as_deref())==Some("EULER_BERNOULLI_SOURCE_REFERENCE"){return invalid("source chord reference requires reviewed chord mesh, not native arc");}
            if e.fitting_kind!=PipeFittingKind::WeldingElbow||!a.center_m.iter().all(|&v|finite(v))||!a.normal.iter().all(|&v|finite(v))||!finite(a.sweep_rad)||a.sweep_rad.abs()<1e-9||a.sweep_rad.abs()>PI+1e-8||![a.in_plane_flexibility,a.out_of_plane_flexibility,a.torsion_flexibility,a.sif_in_plane,a.sif_out_of_plane].iter().all(|&v|pos(v)){return invalid("invalid explicit physical arc");}
            if cfg.seismic_accel_g.is_some_and(|g|g.iter().any(|&v|v!=0.0)){return invalid("physical arc inertia loading not yet qualified");}
        }
        adj[e.start_node].push(e.end_node); adj[e.end_node].push(e.start_node);
    }
    let mut anchors=std::collections::HashSet::new();
    let dir_ok=|d:&[f64;3]| d.iter().all(|&v| finite(v)) && norm3(*d)>1e-12;
    let exact=cfg.support_stability_profile.as_deref()==Some("EXACT_NORMAL_REFERENCE");
    if cfg.reference_case.as_ref().and_then(|c|c.precision_method.as_deref()).is_some()&&(!exact||!cfg.junctions.is_empty()||cfg.elements.iter().any(|e|e.physical_arc.is_some()||![PipeFittingKind::Straight,PipeFittingKind::Reducer].contains(&e.fitting_kind))){return invalid("high precision source reference requires exact straight/chord/taper physical assembly; arbitrary junction held");}
    if let Some(v)=cfg.reference_case.as_ref().and_then(|c|c.load_fractions.as_ref()){if !exact||v.is_empty()||v.len()>256||v.last()!=Some(&1.)||v.iter().enumerate().any(|(i,x)|!x.is_finite()||*x<=0.||*x>1.||i>0&&*x<=v[i-1]){return invalid("invalid reviewed source load fractions");}}
    if exact&&cfg.reference_case.is_none(){return invalid("exact normal constraint profile requires explicitly named cold reference");}
    if exact&&cfg.supports.iter().any(|s|!matches!(s,NonlinearPipeSupport::Anchor{..}|NonlinearPipeSupport::SpringHanger{..}|NonlinearPipeSupport::NormalConstraint{..}|NonlinearPipeSupport::FixedDof{..})){return invalid("exact normal profile cannot mix legacy penalty or unqualified support laws");}
    for s in &cfg.supports {
        let (i,ok)=match s {
            NonlinearPipeSupport::Anchor{node_index} => (*node_index,anchors.insert(*node_index)),
            NonlinearPipeSupport::NormalConstraint{node_index,direction,gap_m,bilateral,friction_mu,stiffness_n_m,bilinear}=> (*node_index,exact&&dir_ok(direction)&&(norm3(*direction)-1.).abs()<1e-8&&nonneg(*gap_m)&&(!*bilateral||*gap_m==0.)&&nonneg(*friction_mu)&&(*friction_mu==0.||stiffness_n_m.is_none())&&stiffness_n_m.is_none_or(pos)&&bilinear.as_ref().is_none_or(|b|stiffness_n_m.is_some_and(pos)&&*friction_mu==0.&&b.basis=="MONOTONIC_ELASTIC_BRANCH"&&nonneg(b.yield_force_n)&&nonneg(b.post_yield_stiffness_n_m))),
            NonlinearPipeSupport::FixedDof{node_index,dof}=>(*node_index,exact&&*dof<6),
            NonlinearPipeSupport::RestY{node_index,gap_m,friction_mu,stiffness_n_m} => (*node_index,nonneg(*gap_m)&&nonneg(*friction_mu)&&stiffness_n_m.is_none_or(pos)),
            NonlinearPipeSupport::GuideGap{node_index,direction,gap_m,stiffness_n_m} => (*node_index,dir_ok(direction)&&nonneg(*gap_m)&&stiffness_n_m.is_none_or(pos)),
            NonlinearPipeSupport::LimitStop{node_index,direction,pos_gap_m,neg_gap_m,stiffness_n_m} => (*node_index,dir_ok(direction)&&nonneg(*pos_gap_m)&&neg_gap_m.is_none_or(nonneg)&&stiffness_n_m.is_none_or(pos)),
            NonlinearPipeSupport::SpringHanger{node_index,cold_load_n,spring_rate_n_m} => (*node_index,nonneg(*cold_load_n)&&nonneg(*spring_rate_n_m)),
        };
        if i>=n || !ok {return invalid("invalid support law or node");}
    }
    if !cfg.rigid_bodies.is_empty(){
      if cfg.elements.iter().any(|e|e.pressure_pa!=0.0){return invalid("rigid-body pressure thrust ownership not qualified");}
      if cfg.seismic_accel_g.is_some_and(|a|a.iter().any(|&v|v!=0.0)){return invalid("rigid-body seismic inertia not qualified");}
      RigidProjection::build(&cfg.nodes_m,&cfg.rigid_bodies,&anchors.iter().copied().collect::<Vec<_>>())?;
      for b in &cfg.rigid_bodies{if !ids.insert(&b.id){return invalid("duplicate rigid body ID");}adj[b.start_node].push(b.end_node);adj[b.end_node].push(b.start_node);}
    }
    if !cfg.kinematic_links.is_empty(){
      if !exact{return invalid("explicit exact reference required for kinematic-only CNode links");}
      for l in &cfg.kinematic_links{if l.id.is_empty()||!ids.insert(&l.id)||l.start_node>=n||l.end_node>=n||l.start_node==l.end_node||l.evidence_ref.trim().is_empty(){return invalid("invalid kinematic-only CNode link");}
      let a=cfg.nodes_m[l.start_node];let b=cfg.nodes_m[l.end_node];if norm3([a[0]-b[0],a[1]-b[1],a[2]-b[2]])>1e-10{return invalid("noncoincident kinematic-only CNode link");}
      adj[l.start_node].push(l.end_node);adj[l.end_node].push(l.start_node);}
    }
    if !cfg.junctions.is_empty(){
      if cfg.elements.iter().any(|e|e.pressure_pa!=0.0){return invalid("junction pressure ownership not qualified");}
      for j in &cfg.junctions{PreparedPipeJunction::prepare(j,&cfg.nodes_m)?;if !ids.insert(&j.id){return invalid("duplicate junction ID");}adj[j.start_node].push(j.end_node);adj[j.end_node].push(j.start_node);}
    }
    if cfg.support_stability_profile.as_ref().is_some_and(|s|s!="ACTIVE_RIGID_MODE_RANK"&&s!="EXACT_NORMAL_REFERENCE"){return invalid("unrecognized support stability profile");}
    let mut visited=vec![false;n];
    for i in 0..n {
        if adj[i].is_empty(){return invalid("isolated node");}
        if visited[i]{continue;}
        let mut q=vec![i]; visited[i]=true; let mut k=0;
        while k<q.len(){for &j in &adj[q[k]]{if !visited[j]{visited[j]=true;q.push(j);}}k+=1;}
        if !q.iter().any(|v| anchors.contains(v))&&cfg.support_stability_profile.as_deref()!=Some("ACTIVE_RIGID_MODE_RANK")&&!exact{return invalid("unanchored component");}
    }
    if cfg.occasional_forces.iter().any(|f|f.node_index>=n||!f.force_n.iter().all(|&v|finite(v))) || cfg.seismic_accel_g.is_some_and(|d|!d.iter().all(|&v|finite(v))) || cfg.extra_thermal_scale_cases.as_ref().is_some_and(|v|v.iter().any(|&x|!finite(x))) {return invalid("invalid load");}
    Ok(())
}

/// Solves a full 3D nonlinear piping system across ASME B31.3 Sustained (SUS), Operating (OPE),
/// Expansion Range (EXP = OPE - SUS), and Occasional (OCC) cases, plus Cold & Hot Operating Modes.
fn exact_contact_tangent_basis(n:[f64;3])->[[f64;3];2]{
 if let Some(axis)=n.iter().position(|v|v.abs()==1.){let a=(0..3).filter(|i|*i!=axis).collect::<Vec<_>>();return [a[0],a[1]].map(|i|[0,1,2].map(|j|if i==j{1.}else{0.}));}
 let t=cross3(if n[2].abs()<0.9{[0.,0.,1.]}else{[0.,1.,0.]},n);let l=norm3(t);let a=t.map(|v|v/l);[a,cross3(n,a)]
}
fn solve_exact_normal_pipe_case(cfg:&NonlinearPipeStressConfig,full:&[Triplet<usize,usize,f64>],full_dd:Option<&[DdEntry]>,f_ext:&[f64],seed:Option<&PipeTrial>,fraction:f64)->Result<PipeTrial,String>{
 use crate::pipe_exact_constraints::ExactConstraintRow;
 use crate::pipe_ideal_normal::{IdealNormalContact,IdealFrictionState,solve_exact_normal_contacts_precision};
 let n=f_ext.len();let mut k=full.iter().filter(|t|t.row>=t.col).cloned().collect::<Vec<_>>();let mut kdd=full_dd.map(|v|v.to_vec());let mut f=f_ext.to_vec();let mut base=Vec::new();let mut contacts=Vec::new();let mut by_support=std::collections::HashMap::new();let mut contact_by_support=std::collections::HashMap::new();
 for(i,s)in cfg.supports.iter().enumerate(){match s{
  NonlinearPipeSupport::Anchor{node_index}|NonlinearPipeSupport::FixedDof{node_index,..}=>{let ds=match s{NonlinearPipeSupport::FixedDof{dof,..}=>vec![*dof],_=>vec![0,1,2,3,4,5]};let mut ids=Vec::new();for d in ds{ids.push((d,base.len()));base.push(ExactConstraintRow{id:format!("support:{i}:{d}"),terms:vec![(6*node_index+d,1.)],value:0.});}by_support.insert(i,ids);}
  NonlinearPipeSupport::NormalConstraint{node_index,direction,gap_m,bilateral,stiffness_n_m,friction_mu,..}=>{contact_by_support.insert(i,contacts.len());let terms=|d:[f64;3]|d.iter().enumerate().filter(|(_,v)|**v!=0.).map(|(j,v)|(6*node_index+j,*v)).collect::<Vec<_>>();let basis=exact_contact_tangent_basis(*direction);let friction=if *friction_mu>0.{Some(IdealFrictionState{mu:*friction_mu,tangents:basis.map(terms),reference_m:seed.map(|s|s.slip[i]).unwrap_or([0.;2]),initial_force_n:basis.map(|t|dot3(t,seed.map(|s|s.sups[i].reaction_n).unwrap_or([0.;3])))})}else{None};contacts.push(IdealNormalContact{id:format!("support:{i}"),terms:terms(*direction),gap_m:*gap_m,bilateral:*bilateral,stiffness_nm:*stiffness_n_m,friction});}
  NonlinearPipeSupport::SpringHanger{node_index,cold_load_n,spring_rate_n_m}=>{let d=6*node_index+1;k.push(Triplet::new(d,d,*spring_rate_n_m));if let Some(v)=&mut kdd{v.push(DdEntry{row:d,col:d,value:Dd::new(*spring_rate_n_m)});}f[d]+=cold_load_n*fraction;}
  _=>return Err("Exact normal HOLD: legacy penalty support".into()),
 }}
 for b in &cfg.rigid_bodies{let(a,z)=(6*b.start_node,6*b.end_node);let r=[0,1,2].map(|j|cfg.nodes_m[b.end_node][j]-cfg.nodes_m[b.start_node][j]);let q=[[0.,r[2],-r[1]],[-r[2],0.,r[0]],[r[1],-r[0],0.]];for j in 0..3{let mut t=vec![(z+j,1.),(a+j,-1.)];for i in 0..3{if q[j][i]!=0.{t.push((a+i+3,-q[j][i]));}}base.push(ExactConstraintRow{id:format!("{}:u{}",b.id,j),terms:t,value:0.});base.push(ExactConstraintRow{id:format!("{}:r{}",b.id,j),terms:vec![(z+j+3,1.),(a+j+3,-1.)],value:0.});}}
 let link_rows=cfg.kinematic_links.iter().map(|l|{let indices=(0..6).map(|j|{let i=base.len();base.push(ExactConstraintRow{id:format!("{}:{j}",l.id),terms:vec![(6*l.end_node+j,1.),(6*l.start_node+j,-1.)],value:0.});i}).collect::<Vec<_>>();(l,indices)}).collect::<Vec<_>>();
 let prior=seed.map(|s|contacts.iter().map(|c|c.bilateral||c.gap_m+c.terms.iter().map(|&(i,v)|v*s.u[i]).sum::<f64>()<=1e-10).collect::<Vec<_>>());
 let result=solve_exact_normal_contacts_precision(n,&k,kdd.as_deref(),&f,&base,&contacts,prior.as_deref())?;let u=result.linear.displacements.clone();let u_low=result.linear.displacement_low.clone();
 let mut rank=Vec::new();let mut rot_rank=Vec::new();for(i,s) in cfg.supports.iter().enumerate(){match s{
 NonlinearPipeSupport::NormalConstraint{node_index,direction,bilateral,..}=>{let c=&result.contacts[contact_by_support[&i]];if c.active&&(*bilateral||c.normal_force_n>0.){rank.push((*node_index,*direction));let basis=exact_contact_tangent_basis(*direction);if c.mode=="STICK"{for t in basis{rank.push((*node_index,t));}}else if c.mode=="SLIP"{let v=c.relative_tangent_m;let l=v[0].hypot(v[1]);if l>0.{rank.push((*node_index,[0,1,2].map(|j|(-v[1]*basis[0][j]+v[0]*basis[1][j])/l)));}}}}
 NonlinearPipeSupport::FixedDof{node_index,dof}=>{let d=[0,1,2].map(|j|if j==dof%3{1.}else{0.});if *dof>=3{rot_rank.push((*node_index,d));}else{rank.push((*node_index,d));}}
 NonlinearPipeSupport::SpringHanger{node_index,spring_rate_n_m,..} if *spring_rate_n_m>0.=>rank.push((*node_index,[0.,1.,0.])),
 _=>{}
 }}assert_mixed_support_rigid_mode_rank(&cfg.nodes_m,&support_rigid_groups(cfg),&rank,&rot_rank,"accepted exact normal")?;
 for(i,s) in cfg.supports.iter().enumerate(){if let NonlinearPipeSupport::NormalConstraint{bilinear:Some(b),..}=s{let c=&result.contacts[contact_by_support[&i]];if c.active&&c.normal_force_n.abs()>b.yield_force_n+1e-6{return Err(format!("Exact normal HOLD: original bilinear yield exceeded for support {i}; post-yield path not qualified"));}}}
 let mut sups=Vec::new();
 for(i,s) in cfg.supports.iter().enumerate(){let mut rx=[0.;3];let mut mom=[0.;3];let mut lifted=false;let mut friction_n=0.;let status=if let Some(ids)=by_support.get(&i){for &(d,j)in ids{if d<3{rx[d]=result.linear.constraint_reactions[j];}else{mom[d-3]=result.linear.constraint_reactions[j];}}if matches!(s,NonlinearPipeSupport::Anchor{..}){"ANCHORED"}else{"FIXED_DOF"}}else{match s{
 NonlinearPipeSupport::NormalConstraint{bilateral,friction_mu,..}=>{let c=&result.contacts[contact_by_support[&i]];for &(d,v) in &c.reaction{rx[d%6]+=v;}friction_n=c.friction_n[0].hypot(c.friction_n[1]);lifted=!c.active;if c.active{if *friction_mu>0.{if c.mode=="SLIP"{"SLIDING"}else{"STICK"}}else if *bilateral{"BILATERAL_CLOSED"}else{"CONTACT_CLOSED"}}else{"CONTACT_OPEN"}}
 NonlinearPipeSupport::SpringHanger{node_index,cold_load_n,spring_rate_n_m}=>{rx[1]=cold_load_n*fraction-spring_rate_n_m*u[6*node_index+1];"SPRING"}
 _=>return Err("Exact normal HOLD: unknown support result".into()),
 }};sups.push(SupportEval{status:status.into(),reaction_n:rx,moment_nm:mom,friction_n,lifted});}
 let kinematic_link_loads=link_rows.iter().map(|(l,ids)|{let end=ids.iter().map(|&i|result.linear.constraint_reactions[i]).collect::<Vec<_>>();let z=crate::pipe_rigid_projection::RigidPortWrench{force_n:[end[0],end[1],end[2]],moment_nm:[end[3],end[4],end[5]]};let a=crate::pipe_rigid_projection::RigidPortWrench{force_n:z.force_n.map(|x|-x),moment_nm:z.moment_nm.map(|x|-x)};PipeKinematicLinkLoad{id:l.id.clone(),start_node:l.start_node,end_node:l.end_node,start:a,end:z}}).collect();
 let exact_contacts=cfg.supports.iter().enumerate().filter_map(|(i,s)|if let NonlinearPipeSupport::NormalConstraint{node_index,bilateral,friction_mu,stiffness_n_m,bilinear,..}=s{let c=&result.contacts[contact_by_support[&i]];let cap=friction_mu*if *bilateral{c.normal_force_n.abs()}else{c.normal_force_n.max(0.)};let slip=c.relative_tangent_m[0].hypot(c.relative_tangent_m[1]);Some(ExactContactHistoryReceipt{support_index:i,node_index:*node_index,status:c.mode.clone(),normal_force_n:c.normal_force_n,friction_n:c.friction_n,clearance_m:c.clearance_m,relative_tangent_m:c.relative_tangent_m,committed_reference_m:c.reference_m,friction_limit_n:cap,normal_closure_residual_m:if c.active{(c.clearance_m+stiffness_n_m.map(|v|c.normal_force_n/v).unwrap_or(0.)).abs()}else{(-c.clearance_m).max(0.)},coulomb_residual_n:(c.friction_n[0].hypot(c.friction_n[1])-cap).max(0.),slip_opposition_residual_n:if c.mode=="SLIP"&&slip>0.{let v=[0,1].map(|j|c.friction_n[j]+cap*c.relative_tangent_m[j]/slip);v[0].hypot(v[1])}else{0.},bilinear_yield_force_n:bilinear.as_ref().map(|b|b.yield_force_n),bilinear_yield_margin_n:bilinear.as_ref().map(|b|b.yield_force_n-c.normal_force_n.abs()),bilinear_law_status:bilinear.as_ref().map(|_|if c.active{"ELASTIC".into()}else{"OPEN".into()})})}else{None}).collect::<Vec<_>>();
 Ok(PipeTrial{u,u_low,converged:true,sups,k:vec![],exact_contacts:Some(exact_contacts),kinematic_link_loads,slip:cfg.supports.iter().enumerate().map(|(i,s)|if matches!(s,NonlinearPipeSupport::NormalConstraint{..}){result.contacts[contact_by_support[&i]].reference_m}else{[0.;2]}).collect(),residual:result.free_residual,iterations:result.iterations})
}

pub fn solve_nonlinear_pipe_stress(
    cfg: &NonlinearPipeStressConfig,
) -> Result<NonlinearPipeStressResult, String> {
    validate_pipe_config(cfg)?;
    let n_nodes = cfg.nodes_m.len();
    if n_nodes < 2 || cfg.elements.is_empty() {
        return Err("Pipe stress system requires >= 2 nodes and >= 1 element.".into());
    }
    let dof_count = n_nodes * 6;
    let elems: Vec<PreparedPipeElem> = cfg
        .elements
        .iter()
        .map(|el| build_prepared_elem(cfg, el))
        .collect::<Result<Vec<_>, _>>()?;

    let mut fixed_mask = vec![false; dof_count];
    for sup in &cfg.supports {
        if let NonlinearPipeSupport::Anchor { node_index } = sup {
            if *node_index >= n_nodes { return Err("Anchor node out of bounds.".into()); }
            for d in 0..6 { fixed_mask[node_index * 6 + d] = true; }
        }
    }

    let rigid=if cfg.rigid_bodies.is_empty(){None}else{Some(RigidProjection::build(&cfg.nodes_m,&cfg.rigid_bodies,&cfg.supports.iter().filter_map(|s|match s{NonlinearPipeSupport::Anchor{node_index}=>Some(*node_index),_=>None}).collect::<Vec<_>>())?)};
    let solve_fixed=rigid.as_ref().map(|p|p.fixed.as_slice()).unwrap_or(&fixed_mask);
    let stability_profile=cfg.support_stability_profile.as_deref()==Some("ACTIVE_RIGID_MODE_RANK");let groups=if stability_profile{support_rigid_groups(cfg)}else{vec![]};
    // Assemble linear pipe beam stiffness K_base, consistent mass M_base, and load vectors
    let precise=cfg.reference_case.as_ref().and_then(|c|c.precision_method.as_deref())==Some("DOUBLE_DOUBLE_SPARSE_REFERENCE");
    let mut dd_full=if precise{Some(Vec::new())}else{None};
    let mut k_full_trips: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(elems.len() * 144);
    let mut k_lower_base: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(elems.len() * 80);
    let mut m_lower_base: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(elems.len() * 80);
    let mut f_sus = vec![0.0f64; dof_count];
    let mut f_ope = vec![0.0f64; dof_count];
    let mut diag_sum = 0.0;


    for pe in &elems {
        let dofs = [
            pe.start * 6, pe.start * 6 + 1, pe.start * 6 + 2, pe.start * 6 + 3, pe.start * 6 + 4, pe.start * 6 + 5,
            pe.end * 6, pe.end * 6 + 1, pe.end * 6 + 2, pe.end * 6 + 3, pe.end * 6 + 4, pe.end * 6 + 5,
        ];
        if let Some(v)=&mut dd_full{let delta=std::array::from_fn(|i|cfg.nodes_m[pe.end][i]-cfg.nodes_m[pe.start][i]);v.extend(relative_member_lower(dofs,delta,&pe.k_glob));}
        for i in 0..12 {
            let ri = dofs[i];
            f_sus[ri] += pe.f_grav_glob[i] + pe.f_press_glob[i];
            f_ope[ri] += pe.f_grav_glob[i] + pe.f_press_glob[i] + pe.f_therm_glob[i];
            for j in 0..12 {
                let cj = dofs[j];
                let kv = pe.k_glob[i][j];
                let mv = pe.m_glob[i][j];
                if kv.abs() > 1e-24 {
                    k_full_trips.push(Triplet::new(ri, cj, kv));
                    if ri == cj { diag_sum += kv; }
                    if !fixed_mask[ri] && !fixed_mask[cj] && ri >= cj {
                        k_lower_base.push(Triplet::new(ri, cj, kv));
                    }
                }
                if mv.abs() > 1e-24 && !fixed_mask[ri] && !fixed_mask[cj] && ri >= cj {
                    m_lower_base.push(Triplet::new(ri, cj, mv));
                }
            }
        }
    }

    if let Some(v)=dd_full.take(){dd_full=Some(lower_dd_entries(dof_count,v)?);}
    let joints=cfg.junctions.iter().map(|j|PreparedPipeJunction::prepare(j,&cfg.nodes_m)).collect::<Result<Vec<_>,_>>()?;
    for j in &joints{for p in 0..12{for q in 0..12{let ri=j.dofs[p];let cj=j.dofs[q];let kv=j.kg[p][q];if kv.abs()>1e-24{k_full_trips.push(Triplet::new(ri,cj,kv));if ri==cj{diag_sum+=kv;}if !fixed_mask[ri]&&!fixed_mask[cj]&&ri>=cj{k_lower_base.push(Triplet::new(ri,cj,kv));}}}}}
    for b in &cfg.rigid_bodies{
      let (f,m)=rigid_body_load(b,&cfg.nodes_m,[0.0,-G_ACCEL,0.0]);let d=6*b.start_node;
      for j in 0..3{f_sus[d+j]+=f[j];f_ope[d+j]+=f[j];f_sus[d+j+3]+=m[j];f_ope[d+j+3]+=m[j];}
    }
    let mut f_occ = f_sus.clone();
    if let Some(sg) = cfg.seismic_accel_g {
        for pe in &elems {
            // Lumped nodal mass from vertical gravity load magnitude |f_grav_y| / g
            let m_half = (pe.f_grav_glob[1].abs() + pe.f_grav_glob[7].abs()) * 0.5 / G_ACCEL;
            for &nid in &[pe.start, pe.end] {
                let d0 = nid * 6;
                f_occ[d0] += m_half * sg[0] * G_ACCEL;
                f_occ[d0 + 1] += m_half * sg[1] * G_ACCEL;
                f_occ[d0 + 2] += m_half * sg[2] * G_ACCEL;
            }
        }
    }
    for of in &cfg.occasional_forces {
        if of.node_index < n_nodes {
            let d0 = of.node_index * 6;
            f_occ[d0] += of.force_n[0];
            f_occ[d0 + 1] += of.force_n[1];
            f_occ[d0 + 2] += of.force_n[2];
        }
    }

    let k_full = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &k_full_trips)
        .map_err(|e| format!("Pipe K_full build failed: {e:?}"))?;
    let default_sup_k = ((diag_sum / (dof_count.max(1) as f64)) * 20.0).clamp(1e8, 1e11);

    // Nonlinear Newton-Raphson solver for a given load vector
    let solve_case = |f_ext: &[f64], seed: Option<&PipeTrial>,fraction:f64| -> Result<PipeTrial, String> {
        if cfg.support_stability_profile.as_deref()==Some("EXACT_NORMAL_REFERENCE"){return solve_exact_normal_pipe_case(cfg,&k_full_trips,dd_full.as_deref(),f_ext,seed,fraction);}
        let mut u = seed.map(|s| s.u.clone()).unwrap_or_else(|| vec![0.0; dof_count]);
        let committed_slip=seed.map(|s|s.slip.clone()).unwrap_or_else(||vec![[0.0;2];cfg.supports.len()]);
        let mut last_slip=committed_slip.clone();
        let mut residual=f64::INFINITY;let mut iterations=0;
        for d in 0..dof_count { if fixed_mask[d] { u[d] = 0.0; } }
        let projected_external=rigid.as_ref().map(|p|p.project_force(f_ext)).unwrap_or_else(||f_ext.to_vec());let mut refs=[0.0_f64;2];
        for d in 0..dof_count {if !solve_fixed[d]{refs[if d%6>=3{1}else{0}]+=projected_external[d]*projected_external[d];}}
        let force_ref=refs[0].sqrt().max(1.0); let moment_ref=refs[1].sqrt().max(1.0);

        let mut converged = false;
        let mut last_evals = Vec::new();
        let mut last_sup_trips = Vec::new();

        for iter in 0..35 {
            iterations=iter+1;let mut trial_slip=committed_slip.clone();
            let u_col = Col::<f64>::from_fn(dof_count, |i| u[i]);
            let fi_col = &k_full * &u_col;
            let mut f_int = vec![0.0; dof_count];
            for d in 0..dof_count { f_int[d] = fi_col[d]; }

            let mut sup_trips = Vec::new();
            let mut trial_rows=Vec::new();let mut strict_rows=Vec::new();
            let evals = eval_supports(&cfg.supports, &u, default_sup_k, &mut f_int, &mut sup_trips, &fixed_mask,&committed_slip,&mut trial_slip,stability_profile,&mut trial_rows,&mut strict_rows);
            last_evals = evals;last_slip=trial_slip;
            last_sup_trips = sup_trips.clone();

            let raw_res=f_ext.iter().zip(&f_int).map(|(a,b)|a-b).collect::<Vec<_>>();
            let mut res=rigid.as_ref().map(|p|p.project_force(&raw_res)).unwrap_or(raw_res);
            let mut res_sq=[0.0_f64;2];for d in 0..dof_count{if solve_fixed[d]{res[d]=0.0;}else{res_sq[if d%6>=3{1}else{0}]+=res[d]*res[d];}}
            residual=(res_sq[0].sqrt()/force_ref).max(res_sq[1].sqrt()/moment_ref);
            if residual <= 1e-6 && iter > 0 {
                assert_support_rigid_mode_rank(&cfg.nodes_m,&groups,&strict_rows,"accepted")?;converged = true;
                break;
            }

            assert_support_rigid_mode_rank(&cfg.nodes_m,&groups,&trial_rows,"trial")?;
            let mut all_trips = Vec::with_capacity(k_lower_base.len() + sup_trips.len() + dof_count);
            all_trips.extend_from_slice(&k_lower_base);
            all_trips.extend_from_slice(&sup_trips);
            if let Some(p)=&rigid{all_trips=p.project_lower(&all_trips);}
            for d in 0..dof_count { if solve_fixed[d] { all_trips.push(Triplet::new(d, d, 1.0)); } }

            let scale=if stability_profile{
               let mut diag=vec![0.0_f64;dof_count];for t in &all_trips{if t.row==t.col{diag[t.row]+=t.val;}}
               if diag.iter().any(|x|!x.is_finite()||*x<=0.0){return Err("Pipe stress HOLD: invalid stiffness diagonal".into());}
               let s=diag.iter().map(|x|1./x.sqrt()).collect::<Vec<_>>();for t in &mut all_trips{t.val*=s[t.row]*s[t.col];}s
            }else{vec![1.;dof_count]};
            let k_sp = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &all_trips)
                .map_err(|e| format!("Nonlinear pipe K build failed: {e:?}"))?;
            let llt = k_sp.sp_cholesky(Side::Lower)
                .map_err(|e| format!("Nonlinear pipe Cholesky failed (check supports/anchors): {e:?}"))?;
            let rhs_col = Col::<f64>::from_fn(dof_count, |i| res[i]*scale[i]);
            let dq=llt.solve(&rhs_col);let du=(0..dof_count).map(|d|dq[d]*scale[d]).collect::<Vec<_>>();
            let du=rigid.as_ref().map(|p|p.expand(&du)).unwrap_or(du);
            for d in 0..dof_count {if !fixed_mask[d]{u[d]+=du[d];}}
        }

        // Fill anchor reactions from K*u - F_ext
        let u_col = Col::<f64>::from_fn(dof_count, |i| u[i]);
        let fi_col = &k_full * &u_col;
        let support_node=|s:&NonlinearPipeSupport|match s{NonlinearPipeSupport::Anchor{node_index}|NonlinearPipeSupport::RestY{node_index,..}|NonlinearPipeSupport::GuideGap{node_index,..}|NonlinearPipeSupport::LimitStop{node_index,..}|NonlinearPipeSupport::SpringHanger{node_index,..}|NonlinearPipeSupport::NormalConstraint{node_index,..}|NonlinearPipeSupport::FixedDof{node_index,..}=>*node_index};
        let mut raw_reaction=(0..dof_count).map(|d|fi_col[d]-f_ext[d]).collect::<Vec<_>>();
        for (i,s) in cfg.supports.iter().enumerate(){if !matches!(s,NonlinearPipeSupport::Anchor{..}){let d=6*support_node(s);for j in 0..3{raw_reaction[d+j]-=last_evals[i].reaction_n[j];raw_reaction[d+j+3]-=last_evals[i].moment_nm[j];}}}
        let anchor_reaction=rigid.as_ref().map(|p|p.project_force(&raw_reaction)).unwrap_or(raw_reaction);
        for(si,sup)in cfg.supports.iter().enumerate(){if let NonlinearPipeSupport::Anchor{node_index}=sup{let d=6*node_index;for j in 0..3{last_evals[si].reaction_n[j]=anchor_reaction[d+j];last_evals[si].moment_nm[j]=anchor_reaction[d+j+3];}}}

        Ok(PipeTrial{u,u_low:vec![],converged,sups:last_evals,k:last_sup_trips,slip:last_slip,residual,iterations,exact_contacts:None,kinematic_link_loads:vec![]})
    };

    let mut case_history=Vec::new();
    let history=cfg.supports.iter().any(|s|matches!(s,NonlinearPipeSupport::RestY{friction_mu,..}|NonlinearPipeSupport::NormalConstraint{friction_mu,..} if *friction_mu>0.0));
    let sus=advance_pipe_path(cfg.reference_case.as_ref().map(|c|c.id.as_str()).unwrap_or("SUS"),&vec![0.0;dof_count],&f_sus,None,history,&solve_case,&mut case_history,cfg.reference_case.as_ref().and_then(|c|c.load_fractions.as_deref()))?;
    let ope=if cfg.reference_case.is_some(){sus.clone()}else{advance_pipe_path("OPE",&f_sus,&f_ope,Some(&sus),history,&solve_case,&mut case_history,None)?};
    let occ=if cfg.reference_case.is_some(){sus.clone()}else{advance_pipe_path("OCC",&f_sus,&f_occ,Some(&sus),history,&solve_case,&mut case_history,None)?};
    let (u_sus,sus_ok,sus_sups,k_sup_cold)=(&sus.u,sus.converged,&sus.sups,&sus.k);
    let (u_ope,ope_ok,ope_sups,k_sup_hot)=(&ope.u,ope.converged,&ope.sups,&ope.k);
    let (u_occ,occ_ok)=(&occ.u,occ.converged);
    let mut extra_ope_sols: Vec<(f64, PipeTrial, Vec<f64>)> = Vec::new();
    if let Some(scales) = &cfg.extra_thermal_scale_cases {
        for &sc in scales {
            let mut f_t = f_sus.clone();
            for pe in &elems {
                let dofs = [
                    pe.start * 6, pe.start * 6 + 1, pe.start * 6 + 2, pe.start * 6 + 3, pe.start * 6 + 4, pe.start * 6 + 5,
                    pe.end * 6, pe.end * 6 + 1, pe.end * 6 + 2, pe.end * 6 + 3, pe.end * 6 + 4, pe.end * 6 + 5,
                ];
                for i in 0..12 { f_t[dofs[i]] += sc * pe.f_therm_glob[i]; }
            }
            let ex=advance_pipe_path(&format!("THERMAL_{sc}"),&f_sus,&f_t,Some(&sus),history,&solve_case,&mut case_history,None)?;
            extra_ope_sols.push((sc,ex,f_t));
        }
    }

    // Extract Cold (SUS) and Hot Operating (OPE) active-support natural frequencies!
    let n_modes = cfg.num_modes.unwrap_or(4);
    let modal_held=stability_profile||cfg.reference_case.is_some()||rigid.is_some()||!joints.is_empty()||elems.iter().any(|p|p.physical_arc.is_some()||p.taper.is_some());
    let cold_modes_hz=if modal_held{vec![]}else{extract_linearized_modes(dof_count,&fixed_mask,&k_lower_base,&k_sup_cold,&m_lower_base,n_modes)};
    let hot_operating_modes_hz=if modal_held{vec![]}else{extract_linearized_modes(dof_count,&fixed_mask,&k_lower_base,&k_sup_hot,&m_lower_base,n_modes)};

    // Helper: recover local element end forces [Fx0, Fy0, Fz0, Mx0, My0, Mz0, Fx1, Fy1, Fz1, Mx1, My1, Mz1]
    let elem_local_forces = |pe: &PreparedPipeElem, u_vec: &[f64], low:&[f64], include_therm: bool, include_press: bool| -> [f64; 12] {
        if !low.is_empty(){let delta=std::array::from_fn(|i|cfg.nodes_m[pe.end][i]-cfg.nodes_m[pe.start][i]);let kg=relative_member_lower(std::array::from_fn(|i|i),delta,&pe.k_glob);let u=(0..12).map(|i|{let d=if i<6{6*pe.start+i}else{6*pe.end+i-6};Dd{hi:u_vec[d],lo:low[d]}}).collect::<Vec<_>>();let g=dd_product(12,&kg,&u);let gu=std::array::from_fn(|i|g[i].value());let l=to_local_12(&gu,&pe.r3);return std::array::from_fn(|i|l[i]-pe.f_grav_loc[i]-if include_therm{pe.f_therm_loc[i]}else{0.}-if include_press{pe.f_press_loc[i]}else{0.});}
        let mut ug = [0.0; 12];
        for c in 0..6 {
            ug[c] = u_vec[pe.start * 6 + c];
            ug[6 + c] = u_vec[pe.end * 6 + c];
        }
        let ul = to_local_12(&ug, &pe.r3);
        let mut fl = [0.0; 12];
        for r in 0..12 {
            let mut s = -pe.f_grav_loc[r];
            for c in 0..12 { s += pe.k_loc[r][c] * ul[c]; }
            if include_therm { s -= pe.f_therm_loc[r]; }
            if include_press { s -= pe.f_press_loc[r]; }
            fl[r] = s;
        }
        fl
    };

    let case_result=|case_id:&str,state:&PipeTrial,f:&[f64],thermal_scale:f64|->Result<PipeCaseResult,String>{
        let mut force=[0.0;3];let mut moment=[0.0;3];let mut force_scale=0.0;let mut moment_scale=0.0;
        let mut add=|i:usize,v:[f64;3],m:[f64;3]|{
            let r=[cfg.nodes_m[i][0]-cfg.nodes_m[0][0],cfg.nodes_m[i][1]-cfg.nodes_m[0][1],cfg.nodes_m[i][2]-cfg.nodes_m[0][2]];
            let mr=cross3(r,v);
            for j in 0..3{force[j]+=v[j];moment[j]+=m[j]+mr[j];}
            force_scale+=norm3(v);moment_scale+=norm3(m)+norm3(r)*norm3(v);
        };
        for i in 0..n_nodes{add(i,[f[6*i],f[6*i+1],f[6*i+2]],[f[6*i+3],f[6*i+4],f[6*i+5]]);}
        let support_reactions:Vec<PipeCaseSupport>=state.sups.iter().enumerate().map(|(i,r)|{
            let node_index=match &cfg.supports[i]{NonlinearPipeSupport::Anchor{node_index}|NonlinearPipeSupport::RestY{node_index,..}|NonlinearPipeSupport::GuideGap{node_index,..}|NonlinearPipeSupport::LimitStop{node_index,..}|NonlinearPipeSupport::SpringHanger{node_index,..}|NonlinearPipeSupport::NormalConstraint{node_index,..}|NonlinearPipeSupport::FixedDof{node_index,..}=>*node_index};
            add(node_index,r.reaction_n,r.moment_nm);PipeCaseSupport{support_index:i,node_index,status:r.status.clone(),force_n:r.reaction_n,moment_nm:r.moment_nm}
        }).collect();
        drop(add);
        let force_relative=norm3(force)/force_scale.max(1.0);let moment_relative=norm3(moment)/moment_scale.max(1.0);
        if force_relative>1e-6||moment_relative>1e-6{return Err(format!("Pipe stress HOLD: {case_id} global equilibrium failed."));}
        let node_dofs=(0..n_nodes).map(|i|{let mut d=[0.0;6];d.copy_from_slice(&state.u[6*i..6*i+6]);d}).collect();
        let member_end_forces=elems.iter().enumerate().map(|(i,pe)|{let mut v=elem_local_forces(pe,&state.u,&state.u_low,false,true);for k in 0..12{v[k]-=thermal_scale*pe.f_therm_loc[k];}PipeCaseMember{element_id:cfg.elements[i].id.clone(),local_end_forces:v}}).collect();
        let rigid_body_port_loads=if rigid.is_some(){
          let mut raw=if let Some(k)=&dd_full{let u=state.u.iter().zip(&state.u_low).map(|(&hi,&lo)|Dd{hi,lo}).collect::<Vec<_>>();dd_product(dof_count,k,&u).iter().zip(f).map(|(a,b)|a.sub(Dd::new(*b)).value()).collect::<Vec<_>>()}else{let u_col=Col::<f64>::from_fn(dof_count,|i|state.u[i]);let internal=&k_full*&u_col;(0..dof_count).map(|d|internal[d]-f[d]).collect::<Vec<_>>()};
          for q in &support_reactions{let d=6*q.node_index;for j in 0..3{raw[d+j]-=q.force_n[j];raw[d+j+3]-=q.moment_nm[j];}}
          for l in &state.kinematic_link_loads{for (i,w) in [(l.start_node,&l.start),(l.end_node,&l.end)]{for j in 0..3{raw[6*i+j]-=w.force_n[j];raw[6*i+j+3]-=w.moment_nm[j];}}}
          recover_rigid_body_port_wrenches(&cfg.nodes_m,&cfg.rigid_bodies,&raw)?
        }else{vec![]};
        Ok(PipeCaseResult{case_id:case_id.into(),kinematic_link_loads:state.kinematic_link_loads.clone(),junction_results:joints.iter().map(|j|j.recover(&state.u)).collect(),rigid_body_port_loads,node_dofs,support_reactions,member_end_forces,equilibrium:PipeCaseEquilibrium{force_n:force,moment_nm:moment,force_relative,moment_relative}})
    };
    let mut case_results=if let Some(c)=&cfg.reference_case{vec![case_result(&c.id,&sus,&f_sus,0.0)?]}else{vec![case_result("SUS",&sus,&f_sus,0.0)?,case_result("OPE",&ope,&f_ope,1.0)?,case_result("OCC",&occ,&f_occ,0.0)?]};
    for (sc,ex,f) in &extra_ope_sols{case_results.push(case_result(&format!("THERMAL_{sc}"),ex,f,*sc)?);}

    // Evaluate ASME B31.3 Sustained (SL), Expansion Range (SE = OPE - SUS), and Occasional (SOCC) stresses
    let f_cyc = cfg.cyclic_factor_f.unwrap_or(1.0).clamp(0.1, 1.2);


    let mut element_stresses = Vec::with_capacity(elems.len());
    let (mut max_sus_r, mut max_exp_r, mut max_occ_r) = (0.0f64, 0.0f64, 0.0f64);

    for (ei, pe) in elems.iter().enumerate() {
        let sc_mpa=pe.sc_mpa;let sh_mpa=pe.sh_mpa;let occ_allow_mpa=1.33*sh_mpa;
        let el_spec = &cfg.elements[ei];
        let f_loc_sus = elem_local_forces(pe, &u_sus, &sus.u_low, false, true);
        let f_loc_ope = elem_local_forces(pe, &u_ope, &ope.u_low, true, true);
        let f_loc_occ = elem_local_forces(pe, &u_occ, &occ.u_low, false, true);

        let ii = pe.factors.sif_in_plane_ii;
        let io = pe.factors.sif_out_plane_io;
        let ii_sus = (0.75 * ii).max(1.0);
        let io_sus = (0.75 * io).max(1.0);
        let s_p_long_mpa = ((el_spec.pressure_pa * pe.od_m) / (4.0 * pe.t_eff_m)) / 1e6;

        let eval_b313_end = |fl: &[f64], end_off: usize, s_p: f64, is_exp: bool, area:f64,z:f64| -> f64 {
            let fax = fl[end_off].abs();
            let mt = fl[end_off + 3].abs();
            let mo = fl[end_off + 4].abs(); // local Y bending
            let mi = fl[end_off + 5].abs(); // local Z bending
            let (ci, co) = if is_exp { (ii, io) } else { (ii_sus, io_sus) };
            let sb = ((ci * mi).hypot(co * mo) / z) / 1e6;
            let st = (mt / (2.0 * z)) / 1e6;
            if is_exp {
                (sb * sb + 4.0 * st * st).sqrt()
            } else {
                let sa = s_p + (fax / area) / 1e6;
                ((sa + sb).powi(2) + 4.0 * st * st).sqrt()
            }
        };

        let peak=|fl:&[f64;12],sp:f64,is_exp:bool|->f64{
            if let Some((t,weights,wall))=&pe.taper{
                let l=pe.physical_length.unwrap();let corr=el_spec.corrosion_allowance_mm.unwrap_or(0.)/1000.;
                (0..=128).map(|i|{
                  let f=i as f64/128.;let s=f*l;
                  let fy=if is_exp{0.}else{l*(weights[0]*f+weights[1]*f*f/2.+weights[2]*f.powi(3)/3.)};
                  let first=if is_exp{0.}else{l*l*(weights[0]*f*f/2.+weights[1]*f.powi(3)/3.+weights[2]*f.powi(4)/4.)};
                  let w=[-fl[0]-pe.r3[0][1]*fy,-fl[1]-pe.r3[1][1]*fy,-fl[2]-pe.r3[2][1]*fy,-fl[3],-fl[4]-s*fl[2]+pe.r3[2][1]*(first-s*fy),-fl[5]+s*fl[1]-pe.r3[1][1]*(first-s*fy)];
                  let d=pe.od_m+(t.end_outer_diameter_mm/1000.-pe.od_m)*f;let wall=*wall+(t.end_wall_thickness_mm/1000.-*wall)*f;let r=d/2.;let ri=r-wall;let rie=r-(wall-corr);
                  eval_b313_end(&w,0,sp,is_exp,PI*(r*r-ri*ri),PI/4.*(r.powi(4)-rie.powi(4))/r)
                }).fold(0.0_f64,f64::max)
            }else if let Some(a)=&pe.physical_arc{
                physical_arc_wrenches(cfg.nodes_m[pe.start],a,fl,&pe.r3,if is_exp{[0.0;3]}else{pe.gravity}).iter().map(|w|eval_b313_end(w,0,sp,is_exp,pe.a_metal,pe.z_mod)).fold(0.0_f64,f64::max)
            }else{eval_b313_end(fl,0,sp,is_exp,pe.a_metal,pe.z_mod).max(eval_b313_end(fl,6,sp,is_exp,pe.a_metal,pe.z_mod))}
        };
        let source_nominal=cfg.reference_case.as_ref().and_then(|c|c.beam_theory.as_deref())==Some("EULER_BERNOULLI_SOURCE_REFERENCE");
        let sus_mpa=if source_nominal{if let Some((t,w,wall))=&pe.taper{crate::pipe_nominal_reference::nominal_taper_peak(&f_loc_sus,pe.len,*w,pe.r3,pe.od_m,*wall,t.end_outer_diameter_mm/1000.,t.end_wall_thickness_mm/1000.)}else{let r=pe.od_m/2.;let ri=r-el_spec.wall_thickness_mm/1000.;crate::pipe_nominal_reference::nominal_uniform_peak(&f_loc_sus,pe.len,std::array::from_fn(|i|dot3(pe.r3[i],pe.gravity)),pe.a_metal,PI/4.*(r.powi(4)-ri.powi(4))/r)}}else{peak(&f_loc_sus,s_p_long_mpa,false)};let occ_mpa=if source_nominal{sus_mpa}else{peak(&f_loc_occ,s_p_long_mpa,false)};
        let mut df_exp=[0.0;12];for k in 0..12{df_exp[k]=f_loc_ope[k]-f_loc_sus[k];}
        let mut exp_mpa=peak(&df_exp,0.0,true);
        for (sc,ex,_) in &extra_ope_sols{
            let mut f_ex=elem_local_forces(pe,&ex.u,&ex.u_low,false,true);for k in 0..12{f_ex[k]-=*sc*pe.f_therm_loc[k];}
            let mut da=[0.0;12];let mut db=[0.0;12];for k in 0..12{da[k]=f_ex[k]-f_loc_sus[k];db[k]=f_loc_ope[k]-f_ex[k];}
            exp_mpa=exp_mpa.max(peak(&da,0.0,true)).max(peak(&db,0.0,true));
        }

        let sa_base = f_cyc * (1.25 * sc_mpa + 0.25 * sh_mpa);
        let sa_allow = if cfg.use_liberal_allowable {
            sa_base + f_cyc * (sh_mpa - sus_mpa).max(0.0)
        } else {
            sa_base
        };

        let r_sus = sus_mpa / sh_mpa.max(1e-3);
        let r_exp = exp_mpa / sa_allow.max(1e-3);
        let r_occ = occ_mpa / occ_allow_mpa.max(1e-3);
        max_sus_r = max_sus_r.max(r_sus);
        max_exp_r = max_exp_r.max(r_exp);
        max_occ_r = max_occ_r.max(r_occ);

        element_stresses.push(PipeElementStressResult {
            physical_length_m:pe.physical_length,stress_recovery_basis:if source_nominal{Some("SOURCE_NOMINAL_EXTREME_FIBER_NOT_CODE_CHECK".into())}else if pe.taper.is_some(){Some("PHYSICAL_TAPER_129_STATION_DIAGNOSTIC_NOT_CERTIFIED".into())}else{pe.physical_arc.as_ref().map(|_|"PHYSICAL_ARC_129_STATION_DIAGNOSTIC_NOT_CERTIFIED".into())},
            element_id: el_spec.id.clone(),
            fitting_kind: el_spec.fitting_kind,
            flexibility_k: pe.factors.flexibility_k,
            sif_ii: ii,
            sif_io: io,
            sus_stress_mpa: sus_mpa,
            sus_allowable_mpa: if cfg.reference_case.is_some(){None}else{Some(sh_mpa)},
            sus_ratio: if cfg.reference_case.is_some(){None}else{Some(r_sus)},
            exp_stress_mpa: if cfg.reference_case.is_some(){None}else{Some(exp_mpa)},
            exp_allowable_mpa: if cfg.reference_case.is_some(){None}else{Some(sa_allow)},
            exp_ratio: if cfg.reference_case.is_some(){None}else{Some(r_exp)},
            occ_stress_mpa: if cfg.reference_case.is_some(){None}else{Some(occ_mpa)},
            occ_allowable_mpa: if cfg.reference_case.is_some(){None}else{Some(occ_allow_mpa)},
            occ_ratio: if cfg.reference_case.is_some(){None}else{Some(r_occ)},
        });
    }

    let mut support_reactions = Vec::with_capacity(cfg.supports.len());
    let mut lifted_cnt = 0usize;
    for (si, sup) in cfg.supports.iter().enumerate() {
        let (nid, kind_str) = match sup {
            NonlinearPipeSupport::Anchor { node_index } => (*node_index, "Anchor"),
            NonlinearPipeSupport::RestY { node_index, .. } => (*node_index, "RestY (+Y Lift/Fric)"),
            NonlinearPipeSupport::GuideGap { node_index, .. } => (*node_index, "GuideGap"),
            NonlinearPipeSupport::LimitStop { node_index, .. } => (*node_index, "LimitStop"),
            NonlinearPipeSupport::SpringHanger { node_index, .. } => (*node_index, "SpringHanger"),
            NonlinearPipeSupport::NormalConstraint { node_index,.. } => (*node_index,"ExactNormal"),
            NonlinearPipeSupport::FixedDof{node_index,..}=>(*node_index,"FixedDof"),
        };
        if ope_sups[si].lifted { lifted_cnt += 1; }
        let d0 = nid * 6;
        support_reactions.push(PipeSupportReactionResult {
            support_index: si,
            node_index: nid,
            kind: kind_str.into(),
            sus_status: sus_sups[si].status.clone(),
            ope_status: ope_sups[si].status.clone(),
            sus_reaction_n: sus_sups[si].reaction_n,
            ope_reaction_n: ope_sups[si].reaction_n,
            ope_moment_nm: ope_sups[si].moment_nm,
            ope_friction_n: ope_sups[si].friction_n,
            ope_disp_mm: [u_ope[d0] * 1000.0, u_ope[d0 + 1] * 1000.0, u_ope[d0 + 2] * 1000.0],
        });
    }

    let mut ope_disp_m = Vec::with_capacity(n_nodes);
    let mut max_ope_disp_mm = 0.0f64;
    for n in 0..n_nodes {
        let d = [u_ope[n * 6], u_ope[n * 6 + 1], u_ope[n * 6 + 2]];
        max_ope_disp_mm = max_ope_disp_mm.max(norm3(d) * 1000.0);
        ope_disp_m.push(d);
    }

    Ok(NonlinearPipeStressResult {
        reference_case:cfg.reference_case.clone(),code_assessment_status:cfg.reference_case.as_ref().map(|_|"NOT_EVALUATED_REFERENCE_CASE".into()),
        modal_status:if cfg.reference_case.is_some(){Some("HOLD: named mechanical reference only; modal case not evaluated".into())}else if modal_held{Some("HOLD: physical member consistent mass/modal qualification pending".into())}else{None},
        case_results, case_history,
        dof_count,
        sus_converged: sus_ok,
        ope_converged: ope_ok,
        occ_converged: occ_ok,
        max_sus_ratio: if cfg.reference_case.is_some(){None}else{Some(max_sus_r)},
        max_exp_ratio: if cfg.reference_case.is_some(){None}else{Some(max_exp_r)},
        max_occ_ratio: if cfg.reference_case.is_some(){None}else{Some(max_occ_r)},
        passes_b313: if cfg.reference_case.is_some(){None}else{Some(sus_ok && ope_ok && occ_ok && max_sus_r <= 1.0 && max_exp_r <= 1.0 && max_occ_r <= 1.0)},
        lifted_support_count_ope: lifted_cnt,
        max_ope_disp_mm,
        cold_modes_hz,
        hot_operating_modes_hz,
        support_reactions,
        element_stresses,
        ope_disp_m,
    })
}

#[cfg(test)]
mod dd_pipe_controls {
 use super::*;
 #[test]
 fn exact_source_dd_industrial_cantilever(){
  let n=1000usize;let l=10.;let od:f64=0.2191;let wall:f64=0.00818;let e=200e9;let rho=7850.;
  let a=PI/4.*(od*od-(od-2.*wall).powi(2));let i=PI/64.*(od.powi(4)-(od-2.*wall).powi(4));let w=rho*a*G_ACCEL;
  let elements=(0..n).map(|j|PipeStressElementSpec{id:format!("P{j}"),start_node:j,end_node:j+1,outer_diameter_mm:od*1000.,wall_thickness_mm:wall*1000.,corrosion_allowance_mm:None,fitting_kind:PipeFittingKind::Straight,bend_radius_m:None,physical_arc:None,physical_taper:None,source_chord:None,pad_thickness_mm:None,branch_od_mm:None,branch_wall_mm:None,pressure_pa:0.,delta_temp_c:0.,fluid_density_kg_m3:0.,insulation_mass_kg_m:Some(0.)}).collect();
  let material=(0..n).map(|j|(format!("P{j}"),PipeStressMechanicalMaterialSpec{youngs_modulus_pa:e,poissons_ratio:0.3,metal_density_kg_m3:rho})).collect();
  let cfg=NonlinearPipeStressConfig{support_stability_profile:Some("EXACT_NORMAL_REFERENCE".into()),reference_case:Some(PipeStressReferenceCase{id:"W-DD-6006".into(),formula:"W".into(),authority:"OWNER_BENCHMARK_REFERENCE".into(),evidence_ref:"Synthetic analytical 1000-member cantilever".into(),verified:true,load_fractions:Some(vec![1.]),beam_theory:Some("EULER_BERNOULLI_SOURCE_REFERENCE".into()),precision_method:Some("DOUBLE_DOUBLE_SPARSE_REFERENCE".into())}),junctions:vec![],rigid_bodies:vec![],kinematic_links:vec![],material_by_element:None,mechanical_reference_material_by_element:Some(material),nodes_m:(0..=n).map(|j|[l*j as f64/n as f64,0.,0.]).collect(),elements,supports:vec![NonlinearPipeSupport::Anchor{node_index:0}],occasional_forces:vec![],youngs_modulus_pa:e,poissons_ratio:0.3,metal_density_kg_m3:rho,thermal_alpha_per_k:None,allowable_sc_pa:None,allowable_sh_pa:None,cyclic_factor_f:None,use_liberal_allowable:false,num_modes:None,seismic_accel_g:None,extra_thermal_scale_cases:None};
  let start=std::time::Instant::now();let r=solve_nonlinear_pipe_stress(&cfg).unwrap();let c=&r.case_results[0];let d=-w*l.powi(4)/(8.*e*i);let err=(c.node_dofs[n][1]-d).abs()/d.abs();
  eprintln!("DD physical 6006 DOFs: {:.3}s analytic tip rel {:.3e}; force/moment closure {:.3e}/{:.3e}; accepted residual {:?}",start.elapsed().as_secs_f64(),err,c.equilibrium.force_relative,c.equilibrium.moment_relative,r.case_history[0].residual);
  assert!(err<1e-7&&c.equilibrium.force_relative<1e-8&&c.equilibrium.moment_relative<1e-8);
  assert!((c.support_reactions[0].force_n[1]-w*l).abs()<1e-6&&(c.support_reactions[0].moment_nm[2]-w*l*l/2.).abs()<1e-5);
  assert!(r.case_history[0].residual.unwrap()<1e-8&&r.passes_b313.is_none());
 }
}
