use crate::elements::{
    compute_element_stiffness, recover_element_stresses_and_forces, ElasticConstants,
    ElementAssemblyData,
};
use crate::frames::{build_node_frames, cross3, dot3, norm3, normalize3, rotate_block_3x3};
use crate::stress::von_mises_from_tensor;
use crate::surface::{
    integrate_consistent_pressure, integrate_consistent_total_force,
    integrate_elastic_foundation_blocks,
};
use crate::types::{BoundaryConstraint, ElementType, MaterialProps, SurfaceOrBodyLoad};
use faer::linalg::solvers::Solve;
use faer::sparse::{SparseColMat, Triplet};
use faer::{Col, Par, Side};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::f64::consts::PI;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct RigidPlaneContactZone {
    pub id: String,
    /// Solid mesh node indices belonging to the contact face
    pub node_indices: Vec<u32>,
    /// Point on the rigid mating plane (m)
    pub plane_origin: [f64; 3],
    /// Outward unit normal pointing INTO the feasible half-space where the solid resides
    /// (gap g_n = (x + u - plane_origin) . normal >= 0 => separation; g_n < 0 => penetration)
    pub plane_normal: [f64; 3],
    /// Coulomb friction coefficient mu >= 0 (0.0 = frictionless, ~0.15-0.30 = steel-on-steel)
    pub friction_mu: f64,
    /// Optional elastic gasket / foundation compliance stiffness (N/m^3).
    /// When Some(k_gasket), contact behaves as a unilateral compression-only Winkler gasket
    /// (zero tension on lift-off); when None, enforces hard zero-penetration Augmented-Lagrangian contact.
    #[serde(default)]
    pub gasket_stiffness_n_m3: Option<f64>,
    /// Optional per-node tributary contact area (m^2) for computing contact pressure (Pa) and gasket stiffness
    #[serde(default)]
    pub nodal_areas_m2: Option<Vec<f64>>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct BoltPretensionSpec {
    pub id: String,
    /// Washer / bolt-head node indices pulled toward the mating plane (or bottom washer group)
    pub top_washer_nodes: Vec<u32>,
    /// Optional bottom washer node indices (if None, bolt anchors against the fixed mating symmetry plane)
    #[serde(default)]
    pub bottom_washer_nodes: Option<Vec<u32>>,
    /// Unit bolt tension axis pointing from bottom toward top washer
    pub axis_dir: [f64; 3],
    /// Target Step-1 bolt preload force F_pre (N, positive = tension clamping the joint)
    pub preload_force_n: f64,
    /// Effective bolt shank axial stiffness k_b = E_b * A_b / L_b (N/m) used in Step 2 (locked nut)
    pub bolt_stiffness_n_m: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TiedShellSolidMpcSpec {
    pub id: String,
    /// Master 6-DOF pilot / shell-edge reference point x_m (m)
    pub master_point: [f64; 3],
    /// Applied 6-DOF external load at master node [Fx, Fy, Fz, Mx, My, Mz] (N, N*m)
    pub master_load_6dof: [f64; 6],
    /// Optional 6-DOF master support mask [ux, uy, uz, rx, ry, rz]
    #[serde(default)]
    pub master_fixed_6dof: [bool; 6],
    /// Slave 3-DOF solid face nodes tied kinematically: u_i = u_m + theta_m x (x_i - x_m)
    pub slave_solid_nodes: Vec<u32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ContactMpcSolveConfig {
    pub element_type: ElementType,
    pub material: MaterialProps,
    pub constraints: Vec<BoundaryConstraint>,
    /// Step-2 operating loads (pressure, gravity, external forces); Step 1 applies bolt preload only
    pub operating_loads: Vec<SurfaceOrBodyLoad>,
    #[serde(default)]
    pub contact_zones: Vec<RigidPlaneContactZone>,
    #[serde(default)]
    pub bolts: Vec<BoltPretensionSpec>,
    #[serde(default)]
    pub tied_mpcs: Vec<TiedShellSolidMpcSpec>,
    pub max_uzawa_iters: Option<usize>,
    pub max_newton_iters: Option<usize>,
    pub num_threads: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ContactZoneSummary {
    pub id: String,
    pub total_nodes: usize,
    pub closed_nodes: usize,
    pub sticking_nodes: usize,
    pub sliding_nodes: usize,
    pub open_liftoff_nodes: usize,
    pub total_normal_force_n: f64,
    pub total_friction_force_n: f64,
    pub max_contact_pressure_mpa: f64,
    pub min_contact_pressure_mpa: f64,
    pub max_penetration_mm: f64,
    pub max_liftoff_gap_mm: f64,
    pub max_slip_mm: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BoltStepResult {
    pub id: String,
    pub preload_force_n: f64,
    pub operating_force_n: f64,
    pub prying_increase_pct: f64,
    pub bolt_elongation_mm: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct TiedMpcAudit {
    pub id: String,
    pub master_disp_m: [f64; 3],
    pub master_rot_rad: [f64; 3],
    pub max_kinematic_error_m: f64,
    pub transferred_force_n: [f64; 3],
    pub transferred_moment_nm: [f64; 3],
}

#[derive(Debug, Clone)]
pub struct ContactMpcSolveOutput {
    pub dof_count: usize,
    pub converged: bool,
    pub uzawa_iters: usize,
    pub max_displacement_m: f64,
    pub max_von_mises_pa: f64,
    pub contact_summaries: Vec<ContactZoneSummary>,
    pub bolt_results: Vec<BoltStepResult>,
    pub mpc_audits: Vec<TiedMpcAudit>,
    pub nodal_disp_f32: Vec<f32>,
    pub nodal_von_mises_f32: Vec<f32>,
    pub nodal_contact_pressure_mpa: Vec<f32>,
}

fn tangent_basis(n: [f64; 3]) -> Result<([f64; 3], [f64; 3]), String> {
    let ref_v = if n[0].abs() < 0.85 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] };
    let p = dot3(ref_v, n);
    let t1 = normalize3([ref_v[0] - p * n[0], ref_v[1] - p * n[1], ref_v[2] - p * n[2]])?;
    let t2 = cross3(n, t1);
    Ok((t1, t2))
}

#[inline]
fn skew_cross(r: [f64; 3]) -> [[f64; 3]; 3] {
    [
        [0.0, -r[2], r[1]],
        [r[2], 0.0, -r[0]],
        [-r[1], r[0], 0.0],
    ]
}

/// Core Augmented-Lagrangian solver for 3D Tet4/Tet10 solids with unilateral Coulomb contact,
/// 2-step ASME bolt pretension/prying, and tied 6-DOF-to-3-DOF kinematic MPCs.
pub fn solve_contact_bolt_mpc(
    node_coords: &[f64],
    elem_conn: &[u32],
    config: &ContactMpcSolveConfig,
) -> Result<ContactMpcSolveOutput, String> {
    if node_coords.len() % 3 != 0 || node_coords.is_empty() {
        return Err("node_coords must be a non-empty flat [x,y,z,...] f64 slice.".into());
    }
    let ec = ElasticConstants::from_material(&config.material)?;
    if let Some(threads) = config.num_threads {
        if threads == 1 { faer::set_global_parallelism(Par::Seq); }
        else { faer::set_global_parallelism(Par::rayon(threads)); }
    }

    let node_count = node_coords.len() / 3;
    let solid_dofs = node_count * 3;
    let mpc_count = config.tied_mpcs.len();
    let total_dofs = solid_dofs + mpc_count * 6;
    let stride = match config.element_type { ElementType::Tet4 => 4, ElementType::Tet10 => 10 };
    if elem_conn.is_empty() || elem_conn.len() % stride != 0 {
        return Err("elem_conn length mismatch.".into());
    }
    let elem_count = elem_conn.len() / stride;

    let frames = build_node_frames(node_coords, &config.constraints)?;
    let mut fixed_mask = vec![false; total_dofs];
    let mut prescribed_local = vec![0.0f64; total_dofs];
    for (n, f) in frames.iter().enumerate() {
        for c in 0..3 {
            if f.fixed_local[c] {
                fixed_mask[n * 3 + c] = true;
                prescribed_local[n * 3 + c] = f.prescribed_local[c];
            }
        }
    }
    for (mi, mpc) in config.tied_mpcs.iter().enumerate() {
        let base = solid_dofs + mi * 6;
        for c in 0..6 {
            fixed_mask[base + c] = mpc.master_fixed_6dof[c];
        }
    }

    // 1. Assemble constant linear elastic stiffness K_el (in local nodal frames) & gravity once
    let mut gravity_sum = [0.0f64; 3];
    let mut has_gravity = false;
    for l in &config.operating_loads {
        if let SurfaceOrBodyLoad::Gravity { acceleration_m_s2 } = l {
            gravity_sum[0] += acceleration_m_s2[0];
            gravity_sum[1] += acceleration_m_s2[1];
            gravity_sum[2] += acceleration_m_s2[2];
            has_gravity = true;
        }
    }
    let elem_data: Vec<ElementAssemblyData> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            compute_element_stiffness(
                node_coords,
                &elem_conn[e * stride..(e + 1) * stride],
                config.element_type,
                &ec,
                has_gravity.then_some(gravity_sum),
                config.material.density_kg_m3,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;

    // Assemble symmetric linear stiffness matrix K_el (full for fast K*u products, lower for sparse Cholesky)
    let mut k_el_full_trips: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(elem_count * stride * stride * 9);
    let mut k_el_lower_base: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(elem_count * stride * stride * 5);
    let mut diag_sum = 0.0f64;
    let mut diag_cnt = 0usize;

    for (e, ed) in elem_data.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        let dim = stride * 3;
        for a in 0..stride {
            let na = nodes[a] as usize;
            for b in a..stride {
                let nb = nodes[b] as usize;
                let mut blk = [[0.0f64; 3]; 3];
                for r in 0..3 {
                    for c in 0..3 {
                        blk[r][c] = ed.ke[(a * 3 + r) * dim + (b * 3 + c)];
                    }
                }
                let rot = rotate_block_3x3(&blk, &frames[na], &frames[nb]);
                for r in 0..3 {
                    let row = na * 3 + r;
                    for c in 0..3 {
                        let col = nb * 3 + c;
                        let v = rot[r][c];
                        if v.abs() <= 1e-24 { continue; }
                        if row == col { diag_sum += v; diag_cnt += 1; }
                        k_el_full_trips.push(Triplet::new(row, col, v));
                        if a != b { k_el_full_trips.push(Triplet::new(col, row, v)); }
                        if !fixed_mask[row] && !fixed_mask[col] {
                            if row >= col { k_el_lower_base.push(Triplet::new(row, col, v)); }
                            else if a != b { k_el_lower_base.push(Triplet::new(col, row, v)); }
                        }
                    }
                }
            }
        }
    }

    let mut elastic_blocks = Vec::new();
    for c in &config.constraints {
        if let BoundaryConstraint::ElasticFoundation { surface_tris, nodes_per_tri, stiffness_n_m3 } = c {
            for (na, nb, val) in integrate_elastic_foundation_blocks(node_coords, surface_tris, *nodes_per_tri, *stiffness_n_m3)? {
                elastic_blocks.push((na, nb, [[val, 0.0, 0.0], [0.0, val, 0.0], [0.0, 0.0, val]]));
            }
        }
    }
    for &(na, nb, blk) in &elastic_blocks {
        let rot = rotate_block_3x3(&blk, &frames[na], &frames[nb]);
        for r in 0..3 {
            let row = na * 3 + r;
            for c in 0..3 {
                let col = nb * 3 + c;
                let v = rot[r][c];
                if v.abs() <= 1e-24 { continue; }
                k_el_full_trips.push(Triplet::new(row, col, v));
                if !fixed_mask[row] && !fixed_mask[col] && row >= col {
                    k_el_lower_base.push(Triplet::new(row, col, v));
                }
            }
        }
    }

    let k_el_full = SparseColMat::<usize, f64>::try_new_from_triplets(total_dofs, total_dofs, &k_el_full_trips)
        .map_err(|e| format!("Contact K_el build failed: {e:?}"))?;
    let avg_diag = (diag_sum / (diag_cnt.max(1) as f64)).max(1e6);
    let eps_contact = avg_diag * 2.0; // Well-conditioned AL penalty (Uzawa eliminates penetration!)
    let eps_mpc = avg_diag * 50.0;

    // 2. Assemble operating external load vector (global -> local nodal frames)
    let mut f_op_global = vec![0.0f64; solid_dofs];
    for (e, ed) in elem_data.iter().enumerate() {
        if !has_gravity { continue; }
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            let g3 = nodes[a] as usize * 3;
            f_op_global[g3] += ed.fe_gravity[a * 3];
            f_op_global[g3 + 1] += ed.fe_gravity[a * 3 + 1];
            f_op_global[g3 + 2] += ed.fe_gravity[a * 3 + 2];
        }
    }
    for load in &config.operating_loads {
        match load {
            SurfaceOrBodyLoad::Gravity { .. } => {}
            SurfaceOrBodyLoad::Pressure { surface_tris, nodes_per_tri, pressure_pa } => {
                integrate_consistent_pressure(node_coords, surface_tris, *nodes_per_tri, *pressure_pa, &mut f_op_global)?;
            }
            SurfaceOrBodyLoad::TotalFaceForce { surface_tris, nodes_per_tri, force_n } => {
                integrate_consistent_total_force(node_coords, surface_tris, *nodes_per_tri, *force_n, &mut f_op_global)?;
            }
        }
    }
    let mut f_op_local = vec![0.0f64; total_dofs];
    for n in 0..node_count {
        let g3 = n * 3;
        let fl = frames[n].to_local([f_op_global[g3], f_op_global[g3 + 1], f_op_global[g3 + 2]]);
        f_op_local[g3] = fl[0]; f_op_local[g3 + 1] = fl[1]; f_op_local[g3 + 2] = fl[2];
    }
    for (mi, mpc) in config.tied_mpcs.iter().enumerate() {
        let base = solid_dofs + mi * 6;
        for c in 0..6 { f_op_local[base + c] += mpc.master_load_6dof[c]; }
    }

    // 3. Prepare contact zone frames & AL multiplier state
    struct ZoneState {
        normal: [f64; 3],
        t1: [f64; 3],
        t2: [f64; 3],
        g0: Vec<f64>,
        areas: Vec<f64>,
        lam_n: Vec<f64>,
        lam_t: Vec<[f64; 2]>,
    }
    let mut zones: Vec<ZoneState> = Vec::with_capacity(config.contact_zones.len());
    for z in &config.contact_zones {
        let n = normalize3(z.plane_normal)?;
        let (t1, t2) = tangent_basis(n)?;
        let m = z.node_indices.len();
        let mut g0 = Vec::with_capacity(m);
        for &ni in &z.node_indices {
            let i3 = ni as usize * 3;
            let rel = [
                node_coords[i3] - z.plane_origin[0],
                node_coords[i3 + 1] - z.plane_origin[1],
                node_coords[i3 + 2] - z.plane_origin[2],
            ];
            g0.push(dot3(rel, n));
        }
        let areas = z.nodal_areas_m2.clone().unwrap_or_else(|| vec![1e-4; m]);
        zones.push(ZoneState { normal: n, t1, t2, g0, areas, lam_n: vec![0.0; m], lam_t: vec![[0.0; 2]; m] });
    }

    // Prepare MPC AL multipliers (3 multipliers per slave node)
    let mut mpc_lams: Vec<Vec<[f64; 3]>> = config
        .tied_mpcs
        .iter()
        .map(|m| vec![[0.0; 3]; m.slave_solid_nodes.len()])
        .collect();

    // Prepare Bolt normalized axes
    let bolt_axes: Vec<[f64; 3]> = config
        .bolts
        .iter()
        .map(|b| normalize3(b.axis_dir))
        .collect::<Result<Vec<_>, _>>()?;
    let mut bolt_delta_lock = vec![0.0f64; config.bolts.len()];

    let max_uzawa = config.max_uzawa_iters.unwrap_or(20).clamp(3, 60);
    let max_newton = config.max_newton_iters.unwrap_or(18).clamp(4, 40);

    // Helper closure to solve one equilibrium stage (Stage 1 = Preload-only if bolts exist, Stage 2 = Operating)
    let mut u_loc = vec![0.0f64; total_dofs];
    for d in 0..total_dofs {
        if fixed_mask[d] { u_loc[d] = prescribed_local[d]; }
    }

    let run_stage = |is_preload_stage: bool,
                     u_loc: &mut Vec<f64>,
                     zones: &mut Vec<ZoneState>,
                     mpc_lams: &mut Vec<Vec<[f64; 3]>>,
                     bolt_delta_lock: &[f64]|
     -> Result<(bool, usize), String> {
        let mut converged_outer = false;
        let mut outer_used = 0usize;

        // Build stage external load vector
        let mut f_stage = if is_preload_stage {
            vec![0.0f64; total_dofs]
        } else {
            f_op_local.clone()
        };

        // In preload stage, apply explicit axial bolt preload force F_pre pulling top/bottom washers together
        if is_preload_stage {
            for (bi, bolt) in config.bolts.iter().enumerate() {
                let ax = bolt_axes[bi];
                let nt = bolt.top_washer_nodes.len().max(1) as f64;
                let ft = [-bolt.preload_force_n * ax[0] / nt, -bolt.preload_force_n * ax[1] / nt, -bolt.preload_force_n * ax[2] / nt];
                for &nid in &bolt.top_washer_nodes {
                    let i = nid as usize;
                    let fl = frames[i].to_local(ft);
                    for c in 0..3 { f_stage[i * 3 + c] += fl[c]; }
                }
                if let Some(bot) = &bolt.bottom_washer_nodes {
                    let nb = bot.len().max(1) as f64;
                    let fb = [bolt.preload_force_n * ax[0] / nb, bolt.preload_force_n * ax[1] / nb, bolt.preload_force_n * ax[2] / nb];
                    for &nid in bot {
                        let i = nid as usize;
                        let fl = frames[i].to_local(fb);
                        for c in 0..3 { f_stage[i * 3 + c] += fl[c]; }
                    }
                }
            }
        }

        let mut f_ref_sq = 0.0;
        for d in 0..total_dofs {
            if !fixed_mask[d] { f_ref_sq += f_stage[d] * f_stage[d]; }
        }
        let f_ref = f_ref_sq.sqrt().max(1.0);

        let eval_contact_state = |u_vec: &[f64], zones_cur: &[ZoneState], mpc_cur: &[Vec<[f64; 3]>], allow_seed: bool| -> (Vec<f64>, Vec<f64>, f64, Vec<Triplet<usize, usize, f64>>) {
            let mut u_glob = vec![0.0f64; solid_dofs];
            for n in 0..node_count {
                let g3 = n * 3;
                let vg = frames[n].to_global([u_vec[g3], u_vec[g3 + 1], u_vec[g3 + 2]]);
                u_glob[g3] = vg[0]; u_glob[g3 + 1] = vg[1]; u_glob[g3 + 2] = vg[2];
            }

            let u_col = Col::<f64>::from_fn(total_dofs, |i| u_vec[i]);
            let f_el_col = &k_el_full * &u_col;
            let mut f_int = vec![0.0f64; total_dofs];
            for d in 0..total_dofs { f_int[d] = f_el_col[d]; }

            let mut extra_trips: Vec<Triplet<usize, usize, f64>> = Vec::new();
            let mut add_global_3x3 = |na: usize, nb: usize, blk: [[f64; 3]; 3]| {
                let rot = rotate_block_3x3(&blk, &frames[na], &frames[nb]);
                for r in 0..3 {
                    let row = na * 3 + r;
                    if fixed_mask[row] { continue; }
                    for c in 0..3 {
                        let col = nb * 3 + c;
                        if fixed_mask[col] || row < col { continue; }
                        if rot[r][c].abs() > 1e-24 { extra_trips.push(Triplet::new(row, col, rot[r][c])); }
                    }
                }
            };

            // (A) Unilateral Contact + Coulomb Friction contributions
            for (zi, zcfg) in config.contact_zones.iter().enumerate() {
                let zs = &zones_cur[zi];
                let mu = zcfg.friction_mu.max(0.0);
                let is_gasket = zcfg.gasket_stiffness_n_m3.is_some();
                let k_gask_base = zcfg.gasket_stiffness_n_m3.unwrap_or(0.0);

                for (k, &ni) in zcfg.node_indices.iter().enumerate() {
                    let n_idx = ni as usize;
                    let u_n = [u_glob[n_idx * 3], u_glob[n_idx * 3 + 1], u_glob[n_idx * 3 + 2]];
                    let gn = zs.g0[k] + dot3(u_n, zs.normal);
                    let area_k = zs.areas.get(k).copied().unwrap_or(1e-4).max(1e-8);
                    let kn = if is_gasket { k_gask_base * area_k } else { eps_contact };
                    let kt = eps_contact;

                    let pn_raw = if is_gasket { -kn * gn } else { zs.lam_n[k] - kn * gn };
                    let active = pn_raw > 0.0 || (allow_seed && gn <= 1e-11);
                    if !active { continue; }
                    let pn = pn_raw.max(0.0);

                    let mut f_glob_node = [-pn * zs.normal[0], -pn * zs.normal[1], -pn * zs.normal[2]];
                    let mut k_blk = [[0.0f64; 3]; 3];
                    for r in 0..3 {
                        for c in 0..3 {
                            k_blk[r][c] += kn * zs.normal[r] * zs.normal[c];
                        }
                    }

                    if mu > 1e-9 {
                        let gt = [dot3(u_n, zs.t1), dot3(u_n, zs.t2)];
                        let tt_tr = [zs.lam_t[k][0] - kt * gt[0], zs.lam_t[k][1] - kt * gt[1]];
                        let tt_norm = tt_tr[0].hypot(tt_tr[1]);
                        let tmax = mu * pn;
                        let stick = tt_norm <= tmax || (allow_seed && !is_gasket);
                        let tt = if stick {
                            for r in 0..3 {
                                for c in 0..3 {
                                    k_blk[r][c] += kt * (zs.t1[r] * zs.t1[c] + zs.t2[r] * zs.t2[c]);
                                }
                            }
                            tt_tr
                        } else {
                            let inv = 1.0 / tt_norm.max(1e-24);
                            let sh = [tt_tr[0] * inv, tt_tr[1] * inv];
                            let svec = [sh[0] * zs.t1[0] + sh[1] * zs.t2[0], sh[0] * zs.t1[1] + sh[1] * zs.t2[1], sh[0] * zs.t1[2] + sh[1] * zs.t2[2]];
                            let coeff = kt * (tmax * inv);
                            let k_reg = kt * 1e-6;
                            for r in 0..3 {
                                for c in 0..3 {
                                    k_blk[r][c] += coeff * (zs.t1[r] * zs.t1[c] + zs.t2[r] * zs.t2[c] - svec[r] * svec[c])
                                        + k_reg * svec[r] * svec[c];
                                }
                            }
                            [tmax * sh[0], tmax * sh[1]]
                        };
                        for r in 0..3 {
                            f_glob_node[r] -= tt[0] * zs.t1[r] + tt[1] * zs.t2[r];
                        }
                    }

                    let fl = frames[n_idx].to_local(f_glob_node);
                    for c in 0..3 { f_int[n_idx * 3 + c] += fl[c]; }
                    add_global_3x3(n_idx, n_idx, k_blk);
                }
            }

            // (B) Operating Stage Clamped Bolt Stiffness & Prying Reaction
            if !is_preload_stage {
                for (bi, bolt) in config.bolts.iter().enumerate() {
                    let ax = bolt_axes[bi];
                    let nt = bolt.top_washer_nodes.len().max(1);
                    let inv_nt = 1.0 / (nt as f64);
                    let mut u_top_avg = 0.0;
                    for &nid in &bolt.top_washer_nodes {
                        let i3 = nid as usize * 3;
                        u_top_avg += dot3([u_glob[i3], u_glob[i3 + 1], u_glob[i3 + 2]], ax) * inv_nt;
                    }
                    let mut u_bot_avg = 0.0;
                    if let Some(bot) = &bolt.bottom_washer_nodes {
                        let inv_nb = 1.0 / (bot.len().max(1) as f64);
                        for &nid in bot {
                            let i3 = nid as usize * 3;
                            u_bot_avg += dot3([u_glob[i3], u_glob[i3 + 1], u_glob[i3 + 2]], ax) * inv_nb;
                        }
                    }
                    let delta = u_top_avg - u_bot_avg;
                    let f_bolt = (bolt.bolt_stiffness_n_m * (delta - bolt_delta_lock[bi])).max(0.0);
                    if f_bolt <= 0.0 { continue; }

                    for &nid in &bolt.top_washer_nodes {
                        let i = nid as usize;
                        let fl = frames[i].to_local([f_bolt * inv_nt * ax[0], f_bolt * inv_nt * ax[1], f_bolt * inv_nt * ax[2]]);
                        for c in 0..3 { f_int[i * 3 + c] += fl[c]; }
                    }
                    let kb_tt = bolt.bolt_stiffness_n_m * inv_nt * inv_nt;
                    let mut blk_tt = [[0.0f64; 3]; 3];
                    for r in 0..3 { for c in 0..3 { blk_tt[r][c] = kb_tt * ax[r] * ax[c]; } }
                    for &na in &bolt.top_washer_nodes {
                        for &nb in &bolt.top_washer_nodes {
                            add_global_3x3(na as usize, nb as usize, blk_tt);
                        }
                    }
                    if let Some(bot) = &bolt.bottom_washer_nodes {
                        let inv_nb = 1.0 / (bot.len().max(1) as f64);
                        for &nid in bot {
                            let i = nid as usize;
                            let fl = frames[i].to_local([-f_bolt * inv_nb * ax[0], -f_bolt * inv_nb * ax[1], -f_bolt * inv_nb * ax[2]]);
                            for c in 0..3 { f_int[i * 3 + c] += fl[c]; }
                        }
                        let kb_bb = bolt.bolt_stiffness_n_m * inv_nb * inv_nb;
                        let mut blk_bb = [[0.0f64; 3]; 3];
                        for r in 0..3 { for c in 0..3 { blk_bb[r][c] = kb_bb * ax[r] * ax[c]; } }
                        for &na in bot { for &nb in bot { add_global_3x3(na as usize, nb as usize, blk_bb); } }
                        let kb_tb = -bolt.bolt_stiffness_n_m * inv_nt * inv_nb;
                        let mut blk_tb = [[0.0f64; 3]; 3];
                        for r in 0..3 { for c in 0..3 { blk_tb[r][c] = kb_tb * ax[r] * ax[c]; } }
                        for &na in &bolt.top_washer_nodes {
                            for &nb in bot {
                                add_global_3x3(na as usize, nb as usize, blk_tb);
                                add_global_3x3(nb as usize, na as usize, blk_tb);
                            }
                        }
                    }
                }
            }

            // (C) Tied 6-DOF Shell-to-Solid Kinematic MPCs
            for (mi, mpc) in config.tied_mpcs.iter().enumerate() {
                let m_base = solid_dofs + mi * 6;
                let u_m = [u_vec[m_base], u_vec[m_base + 1], u_vec[m_base + 2]];
                let th_m = [u_vec[m_base + 3], u_vec[m_base + 4], u_vec[m_base + 5]];
                for (si, &snid) in mpc.slave_solid_nodes.iter().enumerate() {
                    let s_idx = snid as usize;
                    let r_arm = [
                        node_coords[s_idx * 3] - mpc.master_point[0],
                        node_coords[s_idx * 3 + 1] - mpc.master_point[1],
                        node_coords[s_idx * 3 + 2] - mpc.master_point[2],
                    ];
                    let th_x_r = cross3(th_m, r_arm);
                    let c_vec = [
                        u_glob[s_idx * 3] - u_m[0] - th_x_r[0],
                        u_glob[s_idx * 3 + 1] - u_m[1] - th_x_r[1],
                        u_glob[s_idx * 3 + 2] - u_m[2] - th_x_r[2],
                    ];
                    let f_tie = [
                        mpc_cur[mi][si][0] + eps_mpc * c_vec[0],
                        mpc_cur[mi][si][1] + eps_mpc * c_vec[1],
                        mpc_cur[mi][si][2] + eps_mpc * c_vec[2],
                    ];
                    let fl_s = frames[s_idx].to_local(f_tie);
                    for c in 0..3 { f_int[s_idx * 3 + c] += fl_s[c]; }
                    let m_tie = cross3(r_arm, f_tie);
                    for c in 0..3 {
                        f_int[m_base + c] -= f_tie[c];
                        f_int[m_base + 3 + c] -= m_tie[c];
                    }

                    let r_skew = skew_cross(r_arm);
                    let qs = &frames[s_idx].q;
                    let mut g9 = [[0.0f64; 9]; 3];
                    for row in 0..3 {
                        for col in 0..3 {
                            g9[row][col] = qs[col][row];
                            g9[row][3 + col] = if row == col { -1.0 } else { 0.0 };
                            g9[row][6 + col] = r_skew[row][col];
                        }
                    }
                    let dofs9 = [
                        s_idx * 3, s_idx * 3 + 1, s_idx * 3 + 2,
                        m_base, m_base + 1, m_base + 2, m_base + 3, m_base + 4, m_base + 5,
                    ];
                    for a in 0..9 {
                        let ra = dofs9[a];
                        if fixed_mask[ra] { continue; }
                        for b in a..9 {
                            let cb = dofs9[b];
                            if fixed_mask[cb] { continue; }
                            let v = eps_mpc * (g9[0][a] * g9[0][b] + g9[1][a] * g9[1][b] + g9[2][a] * g9[2][b]);
                            if v.abs() <= 1e-24 { continue; }
                            if ra >= cb { extra_trips.push(Triplet::new(ra, cb, v)); }
                            else { extra_trips.push(Triplet::new(cb, ra, v)); }
                        }
                    }
                }
            }

            let mut res = vec![0.0f64; total_dofs];
            let mut res_sq = 0.0;
            for d in 0..total_dofs {
                if !fixed_mask[d] {
                    let rv = f_stage[d] - f_int[d];
                    res[d] = rv;
                    res_sq += rv * rv;
                }
            }
            (f_int, res, res_sq, extra_trips)
        };

        for outer in 0..max_uzawa {
            outer_used = outer + 1;
            for inner in 0..max_newton {
                let (_, res, res_sq, extra_trips) =
                    eval_contact_state(&*u_loc, &*zones, &*mpc_lams, outer == 0 && inner == 0);
                if res_sq.sqrt() / f_ref <= 1e-7 && inner > 0 {
                    break;
                }

                let mut all_trips = Vec::with_capacity(k_el_lower_base.len() + extra_trips.len() + total_dofs);
                all_trips.extend_from_slice(&k_el_lower_base);
                all_trips.extend_from_slice(&extra_trips);
                for d in 0..total_dofs {
                    if fixed_mask[d] { all_trips.push(Triplet::new(d, d, 1.0)); }
                }

                let k_sp = SparseColMat::<usize, f64>::try_new_from_triplets(total_dofs, total_dofs, &all_trips)
                    .map_err(|e| format!("Contact/MPC tangent build failed: {e:?}"))?;
                let llt = k_sp.sp_cholesky(Side::Lower)
                    .map_err(|e| format!("Contact/MPC Cholesky failed (under-constrained?): {e:?}"))?;
                let rhs_col = Col::<f64>::from_fn(total_dofs, |i| res[i]);
                let du_col = llt.solve(&rhs_col);

                // Safeguarded backtracking line search to avoid active-set/Coulomb blowup
                let mut u_trial = vec![0.0f64; total_dofs];
                let mut accepted = false;
                for &alpha in &[1.0_f64, 0.5, 0.25, 0.125, 0.0625, 0.03125] {
                    for d in 0..total_dofs {
                        u_trial[d] = if fixed_mask[d] { u_loc[d] } else { u_loc[d] + alpha * du_col[d] };
                    }
                    let (_, _, trial_res_sq, _) = eval_contact_state(&u_trial, &*zones, &*mpc_lams, false);
                    if trial_res_sq <= res_sq * 1.02 {
                        accepted = true;
                        break;
                    }
                }
                if !accepted {
                    let fallback = if inner == 0 { 1.0 } else { 0.03125 };
                    for d in 0..total_dofs {
                        u_trial[d] = if fixed_mask[d] { u_loc[d] } else { u_loc[d] + fallback * du_col[d] };
                    }
                }

                let mut du_sq = 0.0_f64;
                let mut u_sq = 0.0_f64;
                for d in 0..total_dofs {
                    if !fixed_mask[d] {
                        let step_d = u_trial[d] - u_loc[d];
                        u_loc[d] = u_trial[d];
                        du_sq += step_d * step_d;
                        u_sq += u_loc[d] * u_loc[d];
                    }
                }
                if du_sq.sqrt() / u_sq.sqrt().max(1e-12) < 1e-8 && res_sq.sqrt() / f_ref < 1e-6 {
                    break;
                }
            }

            // Uzawa outer Augmented-Lagrangian multiplier updates
            let mut u_glob = vec![0.0f64; solid_dofs];
            for n in 0..node_count {
                let g3 = n * 3;
                let vg = frames[n].to_global([u_loc[g3], u_loc[g3 + 1], u_loc[g3 + 2]]);
                u_glob[g3] = vg[0]; u_glob[g3 + 1] = vg[1]; u_glob[g3 + 2] = vg[2];
            }

            let mut max_d_lam = 0.0f64;
            let mut max_lam_ref = 1.0f64;

            for (zi, zcfg) in config.contact_zones.iter().enumerate() {
                if zcfg.gasket_stiffness_n_m3.is_some() { continue; } // Gasket uses exact Winkler stiffness
                let zs = &mut zones[zi];
                let mu = zcfg.friction_mu.max(0.0);
                for (k, &ni) in zcfg.node_indices.iter().enumerate() {
                    let n_idx = ni as usize;
                    let u_n = [u_glob[n_idx * 3], u_glob[n_idx * 3 + 1], u_glob[n_idx * 3 + 2]];
                    let gn = zs.g0[k] + dot3(u_n, zs.normal);
                    let prev_n = zs.lam_n[k];
                    let next_n = (prev_n - eps_contact * gn).max(0.0);
                    zs.lam_n[k] = next_n;
                    max_d_lam = max_d_lam.max((next_n - prev_n).abs());
                    max_lam_ref = max_lam_ref.max(next_n);

                    if next_n > 0.0 && mu > 1e-9 {
                        let gt = [dot3(u_n, zs.t1), dot3(u_n, zs.t2)];
                        let tt_tr = [zs.lam_t[k][0] - eps_contact * gt[0], zs.lam_t[k][1] - eps_contact * gt[1]];
                        let tnorm = tt_tr[0].hypot(tt_tr[1]);
                        let tmax = mu * next_n;
                        let next_t = if tnorm <= tmax { tt_tr } else { [tmax * tt_tr[0] / tnorm, tmax * tt_tr[1] / tnorm] };
                        max_d_lam = max_d_lam.max((next_t[0] - zs.lam_t[k][0]).hypot(next_t[1] - zs.lam_t[k][1]));
                        zs.lam_t[k] = next_t;
                    } else {
                        max_d_lam = max_d_lam.max(zs.lam_t[k][0].hypot(zs.lam_t[k][1]));
                        zs.lam_t[k] = [0.0, 0.0];
                    }
                }
            }

            for (mi, mpc) in config.tied_mpcs.iter().enumerate() {
                let m_base = solid_dofs + mi * 6;
                let u_m = [u_loc[m_base], u_loc[m_base + 1], u_loc[m_base + 2]];
                let th_m = [u_loc[m_base + 3], u_loc[m_base + 4], u_loc[m_base + 5]];
                for (si, &snid) in mpc.slave_solid_nodes.iter().enumerate() {
                    let s_idx = snid as usize;
                    let r_arm = [
                        node_coords[s_idx * 3] - mpc.master_point[0],
                        node_coords[s_idx * 3 + 1] - mpc.master_point[1],
                        node_coords[s_idx * 3 + 2] - mpc.master_point[2],
                    ];
                    let th_x_r = cross3(th_m, r_arm);
                    for c in 0..3 {
                        let cv = u_glob[s_idx * 3 + c] - u_m[c] - th_x_r[c];
                        let dl = eps_mpc * cv;
                        mpc_lams[mi][si][c] += dl;
                        max_d_lam = max_d_lam.max(dl.abs());
                        max_lam_ref = max_lam_ref.max(mpc_lams[mi][si][c].abs());
                    }
                }
            }

            if max_d_lam <= 1e-6 * max_lam_ref {
                converged_outer = true;
                break;
            }
        }
        Ok((converged_outer, outer_used))
    };

    // Execute Stage 1 (Bolt Pretension) if bolts exist, then lock bolt nut free-length and run Stage 2 (Operating)
    if !config.bolts.is_empty() {
        run_stage(true, &mut u_loc, &mut zones, &mut mpc_lams, &bolt_delta_lock)?;
        let mut u_pre_glob = vec![0.0f64; solid_dofs];
        for n in 0..node_count {
            let g3 = n * 3;
            let vg = frames[n].to_global([u_loc[g3], u_loc[g3 + 1], u_loc[g3 + 2]]);
            u_pre_glob[g3] = vg[0]; u_pre_glob[g3 + 1] = vg[1]; u_pre_glob[g3 + 2] = vg[2];
        }
        for (bi, bolt) in config.bolts.iter().enumerate() {
            let ax = bolt_axes[bi];
            let inv_nt = 1.0 / (bolt.top_washer_nodes.len().max(1) as f64);
            let mut u_top = 0.0;
            for &nid in &bolt.top_washer_nodes {
                let i3 = nid as usize * 3;
                u_top += dot3([u_pre_glob[i3], u_pre_glob[i3 + 1], u_pre_glob[i3 + 2]], ax) * inv_nt;
            }
            let mut u_bot = 0.0;
            if let Some(bot) = &bolt.bottom_washer_nodes {
                let inv_nb = 1.0 / (bot.len().max(1) as f64);
                for &nid in bot {
                    let i3 = nid as usize * 3;
                    u_bot += dot3([u_pre_glob[i3], u_pre_glob[i3 + 1], u_pre_glob[i3 + 2]], ax) * inv_nb;
                }
            }
            bolt_delta_lock[bi] = (u_top - u_bot) - bolt.preload_force_n / bolt.bolt_stiffness_n_m.max(1.0);
        }
    }

    let (converged, uzawa_iters) = run_stage(false, &mut u_loc, &mut zones, &mut mpc_lams, &bolt_delta_lock)?;

    // 4. Final Global Displacements, Stresses, Contact Audits, Bolt Prying & MPC Equilibrium
    let mut u_glob = vec![0.0f64; solid_dofs];
    let mut nodal_disp_f32 = Vec::with_capacity(solid_dofs);
    let mut max_disp = 0.0f64;
    for n in 0..node_count {
        let g3 = n * 3;
        let vg = frames[n].to_global([u_loc[g3], u_loc[g3 + 1], u_loc[g3 + 2]]);
        u_glob[g3] = vg[0]; u_glob[g3 + 1] = vg[1]; u_glob[g3 + 2] = vg[2];
        nodal_disp_f32.extend_from_slice(&[vg[0] as f32, vg[1] as f32, vg[2] as f32]);
        max_disp = max_disp.max(norm3(vg));
    }

    let recoveries: Vec<_> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            recover_element_stresses_and_forces(
                node_coords,
                &elem_conn[e * stride..(e + 1) * stride],
                config.element_type,
                &ec,
                &u_glob,
                &elem_data[e].ke,
            )
        })
        .collect();

    let mut s_sum = vec![[0.0f64; 6]; node_count];
    let mut w_sum = vec![0.0f64; node_count];
    for (e, rec) in recoveries.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        let w = rec.volume_m3.max(1e-24);
        for a in 0..stride {
            let n = nodes[a] as usize;
            w_sum[n] += w;
            for c in 0..6 { s_sum[n][c] += rec.nodal_stresses[a][c] * w; }
        }
    }
    let mut nodal_von_mises_f32 = Vec::with_capacity(node_count);
    let mut max_vm = 0.0f64;
    for n in 0..node_count {
        let inv = if w_sum[n] > 0.0 { 1.0 / w_sum[n] } else { 0.0 };
        let s = [s_sum[n][0] * inv, s_sum[n][1] * inv, s_sum[n][2] * inv, s_sum[n][3] * inv, s_sum[n][4] * inv, s_sum[n][5] * inv];
        let vm = von_mises_from_tensor(s);
        max_vm = max_vm.max(vm);
        nodal_von_mises_f32.push(vm as f32);
    }

    let mut nodal_contact_pressure_mpa = vec![0.0f32; node_count];
    let mut contact_summaries = Vec::with_capacity(config.contact_zones.len());
    for (zi, zcfg) in config.contact_zones.iter().enumerate() {
        let zs = &zones[zi];
        let is_gasket = zcfg.gasket_stiffness_n_m3.is_some();
        let k_gask = zcfg.gasket_stiffness_n_m3.unwrap_or(0.0);
        let (mut closed, mut stick, mut slide, mut open_cnt) = (0usize, 0usize, 0usize, 0usize);
        let (mut tot_fn, mut tot_ft, mut max_p, mut min_p) = (0.0_f64, 0.0_f64, 0.0_f64, f64::INFINITY);
        let (mut max_pen, mut max_gap, mut max_slip) = (0.0f64, 0.0f64, 0.0f64);

        for (k, &ni) in zcfg.node_indices.iter().enumerate() {
            let n_idx = ni as usize;
            let u_n = [u_glob[n_idx * 3], u_glob[n_idx * 3 + 1], u_glob[n_idx * 3 + 2]];
            let gn = zs.g0[k] + dot3(u_n, zs.normal);
            let area_k = zs.areas.get(k).copied().unwrap_or(1e-4).max(1e-8);
            let fn_k = if is_gasket { (-k_gask * area_k * gn).max(0.0) } else { zs.lam_n[k] };
            let p_mpa = (fn_k / area_k) / 1e6;
            nodal_contact_pressure_mpa[n_idx] = p_mpa as f32;

            if fn_k > 1e-4 {
                closed += 1;
                tot_fn += fn_k;
                max_p = max_p.max(p_mpa);
                min_p = min_p.min(p_mpa);
                if gn < 0.0 { max_pen = max_pen.max(-gn * 1000.0); }
                let gt_mag = dot3(u_n, zs.t1).hypot(dot3(u_n, zs.t2));
                max_slip = max_slip.max(gt_mag * 1000.0);
                let ft_k = zs.lam_t[k][0].hypot(zs.lam_t[k][1]);
                tot_ft += ft_k;
                if zcfg.friction_mu > 1e-9 {
                    if ft_k >= 0.99 * zcfg.friction_mu * fn_k { slide += 1; } else { stick += 1; }
                } else {
                    slide += 1;
                }
            } else {
                open_cnt += 1;
                min_p = 0.0;
                if gn > 0.0 { max_gap = max_gap.max(gn * 1000.0); }
            }
        }
        contact_summaries.push(ContactZoneSummary {
            id: zcfg.id.clone(),
            total_nodes: zcfg.node_indices.len(),
            closed_nodes: closed,
            sticking_nodes: stick,
            sliding_nodes: slide,
            open_liftoff_nodes: open_cnt,
            total_normal_force_n: tot_fn,
            total_friction_force_n: tot_ft,
            max_contact_pressure_mpa: max_p,
            min_contact_pressure_mpa: if min_p.is_finite() { min_p } else { 0.0 },
            max_penetration_mm: max_pen,
            max_liftoff_gap_mm: max_gap,
            max_slip_mm: max_slip,
        });
    }

    let mut bolt_results = Vec::with_capacity(config.bolts.len());
    for (bi, bolt) in config.bolts.iter().enumerate() {
        let ax = bolt_axes[bi];
        let inv_nt = 1.0 / (bolt.top_washer_nodes.len().max(1) as f64);
        let mut u_top = 0.0;
        for &nid in &bolt.top_washer_nodes {
            let i3 = nid as usize * 3;
            u_top += dot3([u_glob[i3], u_glob[i3 + 1], u_glob[i3 + 2]], ax) * inv_nt;
        }
        let mut u_bot = 0.0;
        if let Some(bot) = &bolt.bottom_washer_nodes {
            let inv_nb = 1.0 / (bot.len().max(1) as f64);
            for &nid in bot {
                let i3 = nid as usize * 3;
                u_bot += dot3([u_glob[i3], u_glob[i3 + 1], u_glob[i3 + 2]], ax) * inv_nb;
            }
        }
        let delta = u_top - u_bot;
        let f_op = (bolt.bolt_stiffness_n_m * (delta - bolt_delta_lock[bi])).max(0.0);
        let pry_pct = if bolt.preload_force_n > 1.0 {
            ((f_op - bolt.preload_force_n) / bolt.preload_force_n) * 100.0
        } else {
            0.0
        };
        bolt_results.push(BoltStepResult {
            id: bolt.id.clone(),
            preload_force_n: bolt.preload_force_n,
            operating_force_n: f_op,
            prying_increase_pct: pry_pct,
            bolt_elongation_mm: (delta - bolt_delta_lock[bi]) * 1000.0,
        });
    }

    let mut mpc_audits = Vec::with_capacity(config.tied_mpcs.len());
    for (mi, mpc) in config.tied_mpcs.iter().enumerate() {
        let m_base = solid_dofs + mi * 6;
        let u_m = [u_loc[m_base], u_loc[m_base + 1], u_loc[m_base + 2]];
        let th_m = [u_loc[m_base + 3], u_loc[m_base + 4], u_loc[m_base + 5]];
        let mut max_err = 0.0f64;
        let mut f_tot = [0.0; 3];
        let mut m_tot = [0.0; 3];
        for (si, &snid) in mpc.slave_solid_nodes.iter().enumerate() {
            let s_idx = snid as usize;
            let r_arm = [
                node_coords[s_idx * 3] - mpc.master_point[0],
                node_coords[s_idx * 3 + 1] - mpc.master_point[1],
                node_coords[s_idx * 3 + 2] - mpc.master_point[2],
            ];
            let th_x_r = cross3(th_m, r_arm);
            let err = norm3([
                u_glob[s_idx * 3] - u_m[0] - th_x_r[0],
                u_glob[s_idx * 3 + 1] - u_m[1] - th_x_r[1],
                u_glob[s_idx * 3 + 2] - u_m[2] - th_x_r[2],
            ]);
            max_err = max_err.max(err);
            let f_i = [-mpc_lams[mi][si][0], -mpc_lams[mi][si][1], -mpc_lams[mi][si][2]];
            let m_i = cross3(r_arm, f_i);
            for c in 0..3 { f_tot[c] += f_i[c]; m_tot[c] += m_i[c]; }
        }
        mpc_audits.push(TiedMpcAudit {
            id: mpc.id.clone(),
            master_disp_m: u_m,
            master_rot_rad: th_m,
            max_kinematic_error_m: max_err,
            transferred_force_n: f_tot,
            transferred_moment_nm: m_tot,
        });
    }

    Ok(ContactMpcSolveOutput {
        dof_count: total_dofs,
        converged,
        uzawa_iters,
        max_displacement_m: max_disp,
        max_von_mises_pa: max_vm,
        contact_summaries,
        bolt_results,
        mpc_audits,
        nodal_disp_f32,
        nodal_von_mises_f32,
        nodal_contact_pressure_mpa,
    })
}

// ==============================================================================
// INDUSTRY SUB-MODEL 1: 3D BOLTED FLANGE GASKET SEATING & PRYING (ASME PCC-1)
// ==============================================================================

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct BoltedFlangeSubmodelConfig {
    /// Flange bore radius R_i (m)
    pub inner_radius_m: f64,
    /// Flange outer radius R_o (m)
    pub outer_radius_m: f64,
    /// Raised-face gasket outer radius R_g (m) (inner = R_i)
    pub gasket_outer_radius_m: f64,
    /// Bolt circle radius R_bolt (m)
    pub bolt_circle_radius_m: f64,
    /// Flange ring thickness (m)
    pub flange_thickness_m: f64,
    /// Number of bolts around full 360-deg flange (e.g. 8, 12, 16)
    pub num_bolts: usize,
    /// Per-bolt axial preload force F_pre (N)
    pub bolt_preload_n: f64,
    /// Per-bolt shank axial stiffness k_b = E*A_b/L_b (N/m)
    pub bolt_stiffness_n_m: f64,
    /// Gasket compression-only foundation stiffness (N/m^3, e.g. 2e10 for spiral-wound)
    pub gasket_stiffness_n_m3: f64,
    /// Operating internal pressure (Pa)
    pub internal_pressure_pa: f64,
    /// Optional external axial separating tension (N, full flange) from pipe thermal/bending
    pub external_axial_tension_n: f64,
    /// Minimum gasket seating stress to prevent leakage (MPa, ASME m*P)
    pub min_gasket_seating_mpa: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct RadialContactProfilePoint {
    pub radius_mm: f64,
    pub contact_pressure_mpa: f64,
    pub axial_gap_mm: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BoltedFlangeSubmodelResult {
    pub dof_count: usize,
    pub converged: bool,
    pub bolt_preload_kn: f64,
    pub bolt_operating_kn: f64,
    pub prying_increase_pct: f64,
    pub gasket_avg_pressure_mpa: f64,
    pub gasket_min_pressure_mpa: f64,
    pub gasket_max_pressure_mpa: f64,
    pub gasket_liftoff_fraction: f64,
    pub max_flange_vm_mpa: f64,
    pub passes_leak_tightness: bool,
    pub radial_profile: Vec<RadialContactProfilePoint>,
}

/// Generates a symmetric 1-bolt 3D Tet10 flange sector (angle = 360 / num_bolts),
/// seats the unilateral compression-only gasket in Step 1 (Bolt Pretension),
/// then applies operating hydrostatic end thrust + pressure + external tension in Step 2!
pub fn run_bolted_flange_contact_submodel(
    cfg: &BoltedFlangeSubmodelConfig,
) -> Result<BoltedFlangeSubmodelResult, String> {
    let n_bolts = cfg.num_bolts.clamp(4, 36);
    if cfg.outer_radius_m <= cfg.bolt_circle_radius_m || cfg.bolt_circle_radius_m <= cfg.inner_radius_m {
        return Err("Flange requires outer_radius_m > bolt_circle_radius_m > inner_radius_m.".into());
    }
    let sector_rad = (2.0 * PI) / (n_bolts as f64);
    let half_th = 0.5 * sector_rad;

    // Structured cylindrical sector Tet10 mesh (nr=6 radial, nt=2 circumferential, nz=2 axial)
    let (nr, nt, nz) = (6usize, 2usize, 2usize);
    let mut coords: Vec<f64> = Vec::new();
    let mut edge_mid: HashMap<(u32, u32), u32> = HashMap::new();

    for iz in 0..=nz {
        let z = cfg.flange_thickness_m * (iz as f64) / (nz as f64);
        for it in 0..=nt {
            let th = -half_th + sector_rad * (it as f64) / (nt as f64);
            for ir in 0..=nr {
                let r = cfg.inner_radius_m + (cfg.outer_radius_m - cfg.inner_radius_m) * (ir as f64) / (nr as f64);
                coords.extend_from_slice(&[r * th.cos(), r * th.sin(), z]);
            }
        }
    }
    let vid = |ir: usize, it: usize, iz: usize| -> u32 {
        ((iz * (nt + 1) + it) * (nr + 1) + ir) as u32
    };
    let mut get_mid = |a: u32, b: u32, coords: &mut Vec<f64>| -> u32 {
        let key = if a < b { (a, b) } else { (b, a) };
        if let Some(&id) = edge_mid.get(&key) { return id; }
        let (ax, ay, az) = (coords[a as usize * 3], coords[a as usize * 3 + 1], coords[a as usize * 3 + 2]);
        let (bx, by, bz) = (coords[b as usize * 3], coords[b as usize * 3 + 1], coords[b as usize * 3 + 2]);
        let rm = 0.5 * (ax.hypot(ay) + bx.hypot(by));
        let tm = 0.5 * (ay.atan2(ax) + by.atan2(bx));
        let id = (coords.len() / 3) as u32;
        coords.extend_from_slice(&[rm * tm.cos(), rm * tm.sin(), 0.5 * (az + bz)]);
        edge_mid.insert(key, id);
        id
    };

    let mut conn: Vec<u32> = Vec::new();
    for iz in 0..nz {
        for it in 0..nt {
            for ir in 0..nr {
                let c000 = vid(ir, it, iz); let c100 = vid(ir + 1, it, iz);
                let c110 = vid(ir + 1, it + 1, iz); let c010 = vid(ir, it + 1, iz);
                let c001 = vid(ir, it, iz + 1); let c101 = vid(ir + 1, it, iz + 1);
                let c111 = vid(ir + 1, it + 1, iz + 1); let c011 = vid(ir, it + 1, iz + 1);
                for [v0, v1, v2, v3] in [
                    [c000, c100, c110, c111], [c000, c110, c010, c111], [c000, c010, c011, c111],
                    [c000, c011, c001, c111], [c000, c001, c101, c111], [c000, c101, c100, c111],
                ] {
                    let m01 = get_mid(v0, v1, &mut coords); let m12 = get_mid(v1, v2, &mut coords);
                    let m20 = get_mid(v2, v0, &mut coords); let m03 = get_mid(v0, v3, &mut coords);
                    let m23 = get_mid(v2, v3, &mut coords); let m13 = get_mid(v1, v3, &mut coords);
                    conn.extend_from_slice(&[v0, v1, v2, v3, m01, m12, m20, m03, m23, m13]);
                }
            }
        }
    }

    let n_total = coords.len() / 3;
    let n_sym_neg = [(-half_th).sin(), -(-half_th).cos(), 0.0];
    let n_sym_pos = [-half_th.sin(), half_th.cos(), 0.0];
    let mut sym_neg = Vec::new();
    let mut sym_pos = Vec::new();
    let mut gasket_nodes = Vec::new();
    let mut gasket_areas = Vec::new();
    let mut washer_nodes = Vec::new();
    let mut hub_top_tris = Vec::new();

    let dr = (cfg.outer_radius_m - cfg.inner_radius_m) / (nr as f64);
    let r_gask_eff = cfg.gasket_outer_radius_m.clamp(cfg.inner_radius_m + dr, cfg.outer_radius_m);

    for n in 0..n_total {
        let (x, y, z) = (coords[n * 3], coords[n * 3 + 1], coords[n * 3 + 2]);
        let r = x.hypot(y);
        if (x * n_sym_neg[0] + y * n_sym_neg[1]).abs() < 1e-6 { sym_neg.push(n as u32); }
        if (x * n_sym_pos[0] + y * n_sym_pos[1]).abs() < 1e-6 { sym_pos.push(n as u32); }

        // Bottom mating face z = 0 within raised-face gasket zone
        if z.abs() < 1e-6 && r <= r_gask_eff + 1e-5 {
            gasket_nodes.push(n as u32);
            // Tributary area per node in the raised-face sector
            let sector_gask_area = 0.5 * sector_rad * (r_gask_eff * r_gask_eff - cfg.inner_radius_m * cfg.inner_radius_m);
            gasket_areas.push(sector_gask_area); // normalized below after counting
        }
        // Top washer ring around bolt circle radius at z = flange_thickness_m
        if (z - cfg.flange_thickness_m).abs() < 1e-6 && (r - cfg.bolt_circle_radius_m).abs() <= dr * 0.75 {
            washer_nodes.push(n as u32);
        }
    }
    let g_cnt = gasket_nodes.len().max(1) as f64;
    for a in &mut gasket_areas { *a /= g_cnt; }
    if washer_nodes.is_empty() {
        // Fallback: closest top-surface node ring to bolt circle
        let ir_bolt = (((cfg.bolt_circle_radius_m - cfg.inner_radius_m) / dr).round() as usize).clamp(1, nr - 1);
        for it in 0..=nt { washer_nodes.push(vid(ir_bolt, it, nz)); }
    }

    // Inner-ring top face Tri6 (ir = 0..1 at z = thickness) receives hydrostatic end thrust + external tension
    for it in 0..nt {
        let a = vid(0, it, nz); let b = vid(1, it, nz);
        let c = vid(1, it + 1, nz); let d = vid(0, it + 1, nz);
        let mab = get_mid(a, b, &mut coords); let mbc = get_mid(b, c, &mut coords);
        let mca = get_mid(c, a, &mut coords); let mcd = get_mid(c, d, &mut coords);
        let mda = get_mid(d, a, &mut coords);
        hub_top_tris.extend_from_slice(&[a, b, c, mab, mbc, mca]);
        hub_top_tris.extend_from_slice(&[a, c, d, mca, mcd, mda]);
    }

    // Sector hydrostatic end thrust = P * (pi * R_i^2) / N_bolts + external_tension / N_bolts (pulling +Z)
    let f_hydro_sector = (cfg.internal_pressure_pa * PI * cfg.inner_radius_m * cfg.inner_radius_m
        + cfg.external_axial_tension_n) / (n_bolts as f64);

    let out = solve_contact_bolt_mpc(
        &coords,
        &conn,
        &ContactMpcSolveConfig {
            element_type: ElementType::Tet10,
            material: MaterialProps {
                youngs_modulus_pa: 200e9,
                poissons_ratio: 0.3,
                density_kg_m3: 7850.0,
                yield_strength_pa: 250e6,
                strength_knockdown: None,
            },
            constraints: vec![
                BoundaryConstraint::SlidingPlane { node_indices: sym_neg, normal: n_sym_neg },
                BoundaryConstraint::SlidingPlane { node_indices: sym_pos, normal: n_sym_pos },
            ],
            operating_loads: vec![SurfaceOrBodyLoad::TotalFaceForce {
                surface_tris: hub_top_tris,
                nodes_per_tri: 6,
                force_n: [0.0, 0.0, f_hydro_sector],
            }],
            contact_zones: vec![RigidPlaneContactZone {
                id: "gasket_rf".into(),
                node_indices: gasket_nodes.clone(),
                plane_origin: [0.0, 0.0, 0.0],
                plane_normal: [0.0, 0.0, 1.0],
                friction_mu: 0.0,
                gasket_stiffness_n_m3: Some(cfg.gasket_stiffness_n_m3),
                nodal_areas_m2: Some(gasket_areas),
            }],
            bolts: vec![BoltPretensionSpec {
                id: "flange_bolt_1".into(),
                top_washer_nodes: washer_nodes,
                bottom_washer_nodes: None,
                axis_dir: [0.0, 0.0, 1.0],
                preload_force_n: cfg.bolt_preload_n,
                bolt_stiffness_n_m: cfg.bolt_stiffness_n_m,
            }],
            tied_mpcs: vec![],
            max_uzawa_iters: Some(15),
            max_newton_iters: Some(15),
            num_threads: None,
        },
    )?;

    let cz = &out.contact_summaries[0];
    let br = &out.bolt_results[0];
    let mut radial_profile: Vec<RadialContactProfilePoint> = (0..=nr)
        .filter_map(|ir| {
            let r = cfg.inner_radius_m + dr * (ir as f64);
            if r > r_gask_eff + 1e-5 { return None; }
            let nid = vid(ir, nt / 2, 0) as usize;
            Some(RadialContactProfilePoint {
                radius_mm: r * 1000.0,
                contact_pressure_mpa: out.nodal_contact_pressure_mpa[nid] as f64,
                axial_gap_mm: (out.nodal_disp_f32[nid * 3 + 2] as f64) * 1000.0,
            })
        })
        .collect();
    radial_profile.sort_by(|a, b| a.radius_mm.total_cmp(&b.radius_mm));

    let g_avg = if !radial_profile.is_empty() {
        radial_profile.iter().map(|p| p.contact_pressure_mpa).sum::<f64>() / (radial_profile.len() as f64)
    } else {
        0.0
    };
    let liftoff_frac = (cz.open_liftoff_nodes as f64) / (cz.total_nodes.max(1) as f64);

    Ok(BoltedFlangeSubmodelResult {
        dof_count: out.dof_count,
        converged: out.converged,
        bolt_preload_kn: br.preload_force_n / 1000.0,
        bolt_operating_kn: br.operating_force_n / 1000.0,
        prying_increase_pct: br.prying_increase_pct,
        gasket_avg_pressure_mpa: g_avg,
        gasket_min_pressure_mpa: cz.min_contact_pressure_mpa,
        gasket_max_pressure_mpa: cz.max_contact_pressure_mpa,
        gasket_liftoff_fraction: liftoff_frac,
        max_flange_vm_mpa: out.max_von_mises_pa / 1e6,
        passes_leak_tightness: liftoff_frac < 0.05 && cz.min_contact_pressure_mpa >= cfg.min_gasket_seating_mpa,
        radial_profile,
    })
}

// ==============================================================================
// INDUSTRY SUB-MODEL 2: 3D PIPE-SHOE UNILATERAL LIFT-OFF & COULOMB SLIDING
// ==============================================================================

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PipeShoeContactConfig {
    pub shoe_length_m: f64,
    pub shoe_width_m: f64,
    pub shoe_height_m: f64,
    /// Steel-on-steel or PTFE slide-pad friction coefficient mu (0.05 PTFE, 0.30 steel)
    pub friction_mu: f64,
    /// Vertical pipe load applied to top of shoe (N; negative = downward gravity, positive = uplift)
    pub vertical_load_n: f64,
    /// Lateral thermal/vibration load applied along +X on top of shoe (N)
    pub lateral_load_n: f64,
    /// Optional weak lateral spring restraint simulating connected pipe axial stiffness (N/m)
    pub pipe_lateral_stiffness_n_m: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PipeShoeContactResult {
    pub dof_count: usize,
    pub converged: bool,
    pub state_label: String, // "STICK" | "SLIDING" | "LIFT_OFF"
    pub normal_reaction_kn: f64,
    pub friction_reaction_kn: f64,
    pub coulomb_breakaway_kn: f64,
    pub max_lateral_disp_mm: f64,
    pub max_liftoff_gap_mm: f64,
    pub max_penetration_mm: f64,
    pub max_von_mises_mpa: f64,
}

/// Runs a 3D Tet10 pipe-shoe resting on a rigid rack beam with Augmented-Lagrangian
/// unilateral lift-off + Coulomb stick-slip friction.
pub fn run_pipe_shoe_liftoff_submodel(
    cfg: &PipeShoeContactConfig,
) -> Result<PipeShoeContactResult, String> {
    let l = cfg.shoe_length_m.max(0.05);
    let w = cfg.shoe_width_m.max(0.05);
    let h = cfg.shoe_height_m.max(0.02);

    // 2x1x1 Tet10 brick representing the steel shoe baseplate + web
    let (nx, ny, nz) = (2usize, 1usize, 1usize);
    let mut coords: Vec<f64> = Vec::new();
    let mut edge_mid: HashMap<(u32, u32), u32> = HashMap::new();
    for iz in 0..=nz {
        for iy in 0..=ny {
            for ix in 0..=nx {
                coords.extend_from_slice(&[
                    l * (ix as f64) / (nx as f64),
                    h * (iy as f64) / (ny as f64),
                    w * (iz as f64) / (nz as f64),
                ]);
            }
        }
    }
    let vid = |ix: usize, iy: usize, iz: usize| -> u32 {
        ((iz * (ny + 1) + iy) * (nx + 1) + ix) as u32
    };
    let mut get_mid = |a: u32, b: u32, coords: &mut Vec<f64>| -> u32 {
        let key = if a < b { (a, b) } else { (b, a) };
        if let Some(&id) = edge_mid.get(&key) { return id; }
        let id = (coords.len() / 3) as u32;
        coords.extend_from_slice(&[
            0.5 * (coords[a as usize * 3] + coords[b as usize * 3]),
            0.5 * (coords[a as usize * 3 + 1] + coords[b as usize * 3 + 1]),
            0.5 * (coords[a as usize * 3 + 2] + coords[b as usize * 3 + 2]),
        ]);
        edge_mid.insert(key, id);
        id
    };

    let mut conn = Vec::new();
    for iz in 0..nz {
        for iy in 0..ny {
            for ix in 0..nx {
                let c000 = vid(ix, iy, iz); let c100 = vid(ix + 1, iy, iz);
                let c110 = vid(ix + 1, iy + 1, iz); let c010 = vid(ix, iy + 1, iz);
                let c001 = vid(ix, iy, iz + 1); let c101 = vid(ix + 1, iy, iz + 1);
                let c111 = vid(ix + 1, iy + 1, iz + 1); let c011 = vid(ix, iy + 1, iz + 1);
                for [v0, v1, v2, v3] in [
                    [c000, c100, c110, c111], [c000, c110, c010, c111], [c000, c010, c011, c111],
                    [c000, c011, c001, c111], [c000, c001, c101, c111], [c000, c101, c100, c111],
                ] {
                    let m01 = get_mid(v0, v1, &mut coords); let m12 = get_mid(v1, v2, &mut coords);
                    let m20 = get_mid(v2, v0, &mut coords); let m03 = get_mid(v0, v3, &mut coords);
                    let m23 = get_mid(v2, v3, &mut coords); let m13 = get_mid(v1, v3, &mut coords);
                    conn.extend_from_slice(&[v0, v1, v2, v3, m01, m12, m20, m03, m23, m13]);
                }
            }
        }
    }

    let n_total = coords.len() / 3;
    let mut bottom_nodes = Vec::new();
    let mut z0_nodes = Vec::new();
    for n in 0..n_total {
        if coords[n * 3 + 1].abs() < 1e-7 { bottom_nodes.push(n as u32); }
        if coords[n * 3 + 2].abs() < 1e-7 { z0_nodes.push(n as u32); }
    }

    // Top face Tri6 (y = h) receives vertical + lateral pipe loads and weak elastic pipe stiffness
    let mut top_tris = Vec::new();
    for iz in 0..nz {
        for ix in 0..nx {
            let a = vid(ix, ny, iz); let b = vid(ix + 1, ny, iz);
            let c = vid(ix + 1, ny, iz + 1); let d = vid(ix, ny, iz + 1);
            let mab = get_mid(a, b, &mut coords); let mbc = get_mid(b, c, &mut coords);
            let mca = get_mid(c, a, &mut coords); let mcd = get_mid(c, d, &mut coords);
            let mda = get_mid(d, a, &mut coords);
            top_tris.extend_from_slice(&[a, c, b, mca, mbc, mab]);
            top_tris.extend_from_slice(&[a, d, c, mda, mcd, mca]);
        }
    }

    let top_area = l * w;
    let k_found = (cfg.pipe_lateral_stiffness_n_m.max(1e3)) / top_area;
    let b_areas = vec![top_area / (bottom_nodes.len().max(1) as f64); bottom_nodes.len()];

    let out = solve_contact_bolt_mpc(
        &coords,
        &conn,
        &ContactMpcSolveConfig {
            element_type: ElementType::Tet10,
            material: MaterialProps {
                youngs_modulus_pa: 200e9,
                poissons_ratio: 0.3,
                density_kg_m3: 7850.0,
                yield_strength_pa: 250e6,
                strength_knockdown: None,
            },
            constraints: vec![
                BoundaryConstraint::SlidingPlane { node_indices: z0_nodes, normal: [0.0, 0.0, 1.0] },
                BoundaryConstraint::ElasticFoundation {
                    surface_tris: top_tris.clone(),
                    nodes_per_tri: 6,
                    stiffness_n_m3: k_found,
                },
            ],
            operating_loads: vec![SurfaceOrBodyLoad::TotalFaceForce {
                surface_tris: top_tris,
                nodes_per_tri: 6,
                force_n: [cfg.lateral_load_n, cfg.vertical_load_n, 0.0],
            }],
            contact_zones: vec![RigidPlaneContactZone {
                id: "rack_beam_top".into(),
                node_indices: bottom_nodes,
                plane_origin: [0.0, 0.0, 0.0],
                plane_normal: [0.0, 1.0, 0.0],
                friction_mu: cfg.friction_mu.max(0.0),
                gasket_stiffness_n_m3: None,
                nodal_areas_m2: Some(b_areas),
            }],
            bolts: vec![],
            tied_mpcs: vec![],
            max_uzawa_iters: Some(25),
            max_newton_iters: Some(18),
            num_threads: None,
        },
    )?;

    let cz = &out.contact_summaries[0];
    let max_ux = (0..n_total)
        .map(|n| (out.nodal_disp_f32[n * 3] as f64).abs())
        .fold(0.0f64, f64::max);
    let state_label = if cz.closed_nodes == 0 {
        "LIFT_OFF"
    } else if cz.sticking_nodes == 0 || cz.max_slip_mm > 0.05 || cz.sliding_nodes == cz.closed_nodes {
        "SLIDING"
    } else {
        "STICK"
    }
    .to_string();

    Ok(PipeShoeContactResult {
        dof_count: out.dof_count,
        converged: out.converged,
        state_label,
        normal_reaction_kn: cz.total_normal_force_n / 1000.0,
        friction_reaction_kn: cz.total_friction_force_n / 1000.0,
        coulomb_breakaway_kn: (cfg.friction_mu.max(0.0) * cz.total_normal_force_n) / 1000.0,
        max_lateral_disp_mm: max_ux * 1000.0,
        max_liftoff_gap_mm: cz.max_liftoff_gap_mm,
        max_penetration_mm: cz.max_penetration_mm,
        max_von_mises_mpa: out.max_von_mises_pa / 1e6,
    })
}
