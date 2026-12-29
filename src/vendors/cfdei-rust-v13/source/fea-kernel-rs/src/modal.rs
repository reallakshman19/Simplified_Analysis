use crate::elements::{compute_element_stiffness, ElasticConstants};
use crate::frames::{build_node_frames, rotate_block_3x3};
use crate::types::{BoundaryConstraint, ElementType, MaterialProps};
use faer::linalg::solvers::Solve;
use faer::sparse::{SparseColMat, Triplet};
use faer::{Mat, Par, Side};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ModalConfig {
    pub element_type: ElementType,
    pub material: MaterialProps,
    pub constraints: Vec<BoundaryConstraint>,
    pub num_modes: usize,
    pub shift_omega_sq: Option<f64>,
    pub max_iterations: Option<usize>,
    pub rel_tol: Option<f64>,
    pub num_threads: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModeSummary {
    pub mode_index: usize,
    pub frequency_hz: f64,
    pub omega_rad_s: f64,
    pub participation_factors: [f64; 3],
    pub effective_mass_kg: [f64; 3],
    pub effective_mass_ratio: [f64; 3],
}

#[derive(Debug, Clone)]
pub struct ModalOutput {
    pub dof_count: usize,
    pub total_mass_kg: f64,
    pub iterations: usize,
    pub converged: bool,
    pub modes: Vec<ModeSummary>,
    pub mode_shapes_f32: Vec<f32>,
}

fn gl4_unit() -> ([f64; 4], [f64; 4]) {
    let t = (6.0_f64 / 5.0_f64).sqrt();
    let r1 = ((3.0 - 2.0 * t) / 7.0).sqrt();
    let r2 = ((3.0 + 2.0 * t) / 7.0).sqrt();
    let s30 = 30.0_f64.sqrt();
    let w1 = (18.0 + s30) / 72.0;
    let w2 = (18.0 - s30) / 72.0;
    (
        [0.5 * (1.0 - r2), 0.5 * (1.0 - r1), 0.5 * (1.0 + r1), 0.5 * (1.0 + r2)],
        [w2, w1, w1, w2],
    )
}

fn gl3_unit() -> ([f64; 3], [f64; 3]) {
    let r = (3.0_f64 / 5.0_f64).sqrt();
    (
        [0.5 * (1.0 - r), 0.5, 0.5 * (1.0 + r)],
        [5.0 / 18.0, 8.0 / 18.0, 5.0 / 18.0],
    )
}

#[inline]
fn eval_tet10_shape_and_derivs(
    xi: f64,
    eta: f64,
    zeta: f64,
    n: &mut [f64; 10],
    d_xi: &mut [f64; 10],
    d_eta: &mut [f64; 10],
    d_zeta: &mut [f64; 10],
) {
    let l0 = 1.0 - xi - eta - zeta;
    let (l1, l2, l3) = (xi, eta, zeta);
    n[0] = l0 * (2.0 * l0 - 1.0);
    n[1] = l1 * (2.0 * l1 - 1.0);
    n[2] = l2 * (2.0 * l2 - 1.0);
    n[3] = l3 * (2.0 * l3 - 1.0);
    n[4] = 4.0 * l0 * l1;
    n[5] = 4.0 * l1 * l2;
    n[6] = 4.0 * l2 * l0;
    n[7] = 4.0 * l0 * l3;
    n[8] = 4.0 * l2 * l3;
    n[9] = 4.0 * l1 * l3;

    let d0 = -(4.0 * l0 - 1.0);
    d_xi[0] = d0;              d_eta[0] = d0;              d_zeta[0] = d0;
    d_xi[1] = 4.0 * l1 - 1.0;  d_eta[1] = 0.0;             d_zeta[1] = 0.0;
    d_xi[2] = 0.0;             d_eta[2] = 4.0 * l2 - 1.0;  d_zeta[2] = 0.0;
    d_xi[3] = 0.0;             d_eta[3] = 0.0;             d_zeta[3] = 4.0 * l3 - 1.0;
    d_xi[4] = 4.0 * (l0 - l1); d_eta[4] = -4.0 * l1;       d_zeta[4] = -4.0 * l1;
    d_xi[5] = 4.0 * l2;        d_eta[5] = 4.0 * l1;        d_zeta[5] = 0.0;
    d_xi[6] = -4.0 * l2;       d_eta[6] = 4.0 * (l0 - l2); d_zeta[6] = -4.0 * l2;
    d_xi[7] = -4.0 * l3;       d_eta[7] = -4.0 * l3;       d_zeta[7] = 4.0 * (l0 - l3);
    d_xi[8] = 0.0;             d_eta[8] = 4.0 * l3;        d_zeta[8] = 4.0 * l2;
    d_xi[9] = 4.0 * l3;        d_eta[9] = 0.0;             d_zeta[9] = 4.0 * l1;
}

pub fn compute_element_scalar_mass(
    coords: &[f64],
    elem_nodes: &[u32],
    elem_type: ElementType,
    density: f64,
    tet4_volume_m3: f64,
) -> Result<(Vec<f64>, f64), String> {
    if !density.is_finite() || density <= 0.0 {
        return Err("Material density must be finite and positive for modal analysis.".into());
    }
    match elem_type {
        ElementType::Tet4 => {
            let mut m = vec![0.0; 16];
            let coeff = density * tet4_volume_m3 / 20.0;
            for a in 0..4 {
                for b in 0..4 {
                    m[a * 4 + b] = if a == b { 2.0 * coeff } else { coeff };
                }
            }
            Ok((m, density * tet4_volume_m3))
        }
        ElementType::Tet10 => {
            let (u_pts, u_wts) = gl4_unit();
            let (v_pts, v_wts) = gl3_unit();
            let (w_pts, w_wts) = gl3_unit();

            let mut m = vec![0.0; 100];
            let mut vol = 0.0;
            let mut n = [0.0; 10];
            let mut d_xi = [0.0; 10];
            let mut d_eta = [0.0; 10];
            let mut d_zeta = [0.0; 10];

            for iu in 0..4 {
                let u = u_pts[iu];
                let om_u = 1.0 - u;
                let du = u_wts[iu] * om_u * om_u;
                for iv in 0..3 {
                    let v = v_pts[iv];
                    let om_v = 1.0 - v;
                    let duv = du * v_wts[iv] * om_v;
                    let eta = om_u * v;
                    for iw in 0..3 {
                        let w = w_pts[iw];
                        let zeta = om_u * om_v * w;
                        let w_duffy = duv * w_wts[iw];

                        eval_tet10_shape_and_derivs(
                            u, eta, zeta, &mut n, &mut d_xi, &mut d_eta, &mut d_zeta,
                        );

                        let mut j = [0.0; 9];
                        for a in 0..10 {
                            let idx = elem_nodes[a] as usize * 3;
                            let (px, py, pz) = (coords[idx], coords[idx + 1], coords[idx + 2]);
                            j[0] += px * d_xi[a]; j[1] += px * d_eta[a]; j[2] += px * d_zeta[a];
                            j[3] += py * d_xi[a]; j[4] += py * d_eta[a]; j[5] += py * d_zeta[a];
                            j[6] += pz * d_xi[a]; j[7] += pz * d_eta[a]; j[8] += pz * d_zeta[a];
                        }
                        let det = j[0] * (j[4] * j[8] - j[5] * j[7])
                            - j[1] * (j[3] * j[8] - j[5] * j[6])
                            + j[2] * (j[3] * j[7] - j[4] * j[6]);
                        if det <= 1e-24 {
                            return Err("Degenerate Tet10 Jacobian during mass integration.".into());
                        }
                        let dv = w_duffy * det;
                        vol += dv;
                        let dm = density * dv;

                        for a in 0..10 {
                            let na = dm * n[a];
                            for b in a..10 {
                                m[a * 10 + b] += na * n[b];
                            }
                        }
                    }
                }
            }
            for a in 0..10 {
                for b in 0..a {
                    m[a * 10 + b] = m[b * 10 + a];
                }
            }
            Ok((m, density * vol))
        }
    }
}

fn invert_lower_triangular(l: &Mat<f64>) -> Mat<f64> {
    let q = l.nrows();
    let mut inv = Mat::<f64>::zeros(q, q);
    for i in 0..q {
        inv[(i, i)] = 1.0 / l[(i, i)];
        for j in 0..i {
            let mut sum = 0.0;
            for k in j..i {
                sum += l[(i, k)] * inv[(k, j)];
            }
            inv[(i, j)] = -sum / l[(i, i)];
        }
    }
    inv
}

fn init_subspace(dof_count: usize, q: usize, fixed_mask: &[bool]) -> Mat<f64> {
    let mut x = Mat::<f64>::zeros(dof_count, q);
    let mut state: u64 = 0x9E37_79B9_7F4A_7C15;
    for col in 0..q {
        for row in 0..dof_count {
            if fixed_mask[row] {
                continue;
            }
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            let val = ((state as f64) / (u64::MAX as f64)) * 2.0 - 1.0;
            x[(row, col)] = val;
        }
    }
    x
}

pub fn solve_modal(
    node_coords: &[f64],
    elem_conn: &[u32],
    config: &ModalConfig,
) -> Result<ModalOutput, String> {
    if node_coords.len() % 3 != 0 || node_coords.is_empty() {
        return Err("Invalid node_coords for modal solve.".into());
    }
    let node_count = node_coords.len() / 3;
    let dof_count = node_count * 3;
    let stride = match config.element_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    if elem_conn.is_empty() || elem_conn.len() % stride != 0 {
        return Err("Invalid elem_conn for modal solve.".into());
    }
    let elem_count = elem_conn.len() / stride;

    if let Some(threads) = config.num_threads {
        if threads == 1 {
            faer::set_global_parallelism(Par::Seq);
        } else {
            faer::set_global_parallelism(Par::rayon(threads));
        }
    }

    let ec = ElasticConstants::from_material(&config.material)?;
    let frames = build_node_frames(node_coords, &config.constraints)?;

    let mut fixed_mask = vec![false; dof_count];
    let mut free_dofs = 0usize;
    for (n, f) in frames.iter().enumerate() {
        for c in 0..3 {
            if f.fixed_local[c] {
                fixed_mask[n * 3 + c] = true;
            } else {
                free_dofs += 1;
            }
        }
    }
    if free_dofs == 0 {
        return Err("All DOFs are constrained; no vibration modes exist.".into());
    }

    let num_modes = config.num_modes.clamp(1, free_dofs);
    let q = (num_modes * 2).max(num_modes + 8).min(free_dofs);
    let sigma = config.shift_omega_sq.unwrap_or(0.0).max(0.0);
    let max_iter = config.max_iterations.unwrap_or(40);
    let rel_tol = config.rel_tol.unwrap_or(1e-7);

    let elem_km: Vec<_> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            let k_data = compute_element_stiffness(
                node_coords,
                nodes,
                config.element_type,
                &ec,
                None,
                config.material.density_kg_m3,
            )?;
            let (m_scalar, elem_mass) = compute_element_scalar_mass(
                node_coords,
                nodes,
                config.element_type,
                config.material.density_kg_m3,
                k_data.volume_m3,
            )?;
            Ok::<_, String>((k_data.ke, m_scalar, elem_mass))
        })
        .collect::<Result<Vec<_>, _>>()?;

    let total_mass_kg: f64 = elem_km.iter().map(|(_, _, mass)| *mass).sum();

    let dim = stride * 3;
    let mut k_triplets: Vec<Triplet<usize, usize, f64>> = Vec::new();
    let mut m_triplets: Vec<Triplet<usize, usize, f64>> = Vec::new();
    let mut m_full_unconstrained: Vec<Triplet<usize, usize, f64>> = Vec::new();

    for (e, (ke, m_scalar, _)) in elem_km.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            let na = nodes[a] as usize;
            let fa = &frames[na];
            for b in a..stride {
                let nb = nodes[b] as usize;
                let fb = &frames[nb];

                let mut k_ab = [[0.0; 3]; 3];
                for r in 0..3 {
                    let off = (a * 3 + r) * dim + b * 3;
                    k_ab[r][0] = ke[off];
                    k_ab[r][1] = ke[off + 1];
                    k_ab[r][2] = ke[off + 2];
                }
                let k_rot = rotate_block_3x3(&k_ab, fa, fb);

                let m_val = m_scalar[a * stride + b];
                let m_ab = [[m_val, 0.0, 0.0], [0.0, m_val, 0.0], [0.0, 0.0, m_val]];
                let m_rot = rotate_block_3x3(&m_ab, fa, fb);

                for r in 0..3 {
                    let gr = na * 3 + r;
                    for c in 0..3 {
                        let gc = nb * 3 + c;
                        let kv = k_rot[r][c];
                        let mv = m_rot[r][c];
                        let ksv = kv + sigma * mv;

                        if r == c && m_val.abs() > 1e-24 {
                            m_full_unconstrained.push(Triplet::new(gr, gc, m_val));
                            if a != b {
                                m_full_unconstrained.push(Triplet::new(gc, gr, m_val));
                            }
                        }

                        let pairs: &[(usize, usize)] = if a == b {
                            if gr >= gc { &[(gr, gc)] } else { &[] }
                        } else {
                            &[(gr, gc), (gc, gr)]
                        };

                        for &(row, col) in pairs {
                            if fixed_mask[row] || fixed_mask[col] {
                                continue;
                            }
                            if ksv.abs() > 1e-24 && row >= col {
                                k_triplets.push(Triplet::new(row, col, ksv));
                            }
                            if mv.abs() > 1e-24 {
                                m_triplets.push(Triplet::new(row, col, mv));
                                if a == b && row != col {
                                    m_triplets.push(Triplet::new(col, row, mv));
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    for d in 0..dof_count {
        if fixed_mask[d] {
            k_triplets.push(Triplet::new(d, d, 1.0));
        }
    }

    let k_sigma = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &k_triplets)
        .map_err(|e| format!("Failed to build modal K_sigma: {e:?}"))?;
    let m_mat = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &m_triplets)
        .map_err(|e| format!("Failed to build modal M: {e:?}"))?;
    let m_global = SparseColMat::<usize, f64>::try_new_from_triplets(
        dof_count,
        dof_count,
        &m_full_unconstrained,
    )
    .map_err(|e| format!("Failed to build global M: {e:?}"))?;

    let llt = k_sigma.sp_cholesky(Side::Lower).map_err(|e| {
        format!(
            "Modal K_sigma factorization failed (provide shift_omega_sq > 0 for unconstrained models): {e:?}"
        )
    })?;

    let mut x = init_subspace(dof_count, q, &fixed_mask);
    let mut prev_eigs = vec![0.0f64; num_modes];
    let mut curr_eigs = vec![0.0f64; num_modes];
    let mut converged = false;
    let mut iter_done = 0usize;

    for iter in 1..=max_iter {
        iter_done = iter;
        let mx = &m_mat * &x;
        let x_bar = llt.solve(&mx);
        let m_xbar = &m_mat * &x_bar;

        let mut m_r = x_bar.transpose() * &m_xbar;
        let mut k_r = x_bar.transpose() * &mx;

        for i in 0..q {
            for j in 0..q {
                let ms = 0.5 * (m_r[(i, j)] + m_r[(j, i)]);
                let ks = 0.5 * (k_r[(i, j)] + k_r[(j, i)]) - sigma * ms;
                m_r[(i, j)] = ms;
                k_r[(i, j)] = ks;
            }
        }

        let m_chol = m_r
            .llt(Side::Lower)
            .map_err(|_| "Subspace mass matrix lost positive definiteness.".to_string())?;
        let l_inv = invert_lower_triangular(&m_chol.L().to_owned());
        let mut a_std = &l_inv * &k_r * l_inv.transpose();
        for i in 0..q {
            for j in (i + 1)..q {
                let s = 0.5 * (a_std[(i, j)] + a_std[(j, i)]);
                a_std[(i, j)] = s;
                a_std[(j, i)] = s;
            }
        }

        let eig = a_std
            .self_adjoint_eigen(Side::Lower)
            .map_err(|e| format!("Subspace eigensolve failed: {e:?}"))?;
        let s_vec = eig.S().column_vector();
        let u_mat = eig.U();

        let mut order: Vec<usize> = (0..q).collect();
        order.sort_by(|&a, &b| s_vec[a].total_cmp(&s_vec[b]));

        let mut u_sorted = Mat::<f64>::zeros(q, q);
        for (new_c, &old_c) in order.iter().enumerate() {
            for r in 0..q {
                u_sorted[(r, new_c)] = u_mat[(r, old_c)];
            }
        }

        let z = l_inv.transpose() * &u_sorted;
        x = &x_bar * &z;

        let mut max_rel_change = 0.0f64;
        for m in 0..num_modes {
            let lam = s_vec[order[m]].max(0.0);
            curr_eigs[m] = lam;
            if iter > 1 {
                let denom = lam.abs().max(1e-6);
                max_rel_change = max_rel_change.max((lam - prev_eigs[m]).abs() / denom);
            }
            prev_eigs[m] = lam;
        }

        if iter > 1 && max_rel_change < rel_tol {
            converged = true;
            break;
        }
    }

    let mut unit_dirs = Mat::<f64>::zeros(dof_count, 3);
    for n in 0..node_count {
        unit_dirs[(n * 3, 0)] = 1.0;
        unit_dirs[(n * 3 + 1, 1)] = 1.0;
        unit_dirs[(n * 3 + 2, 2)] = 1.0;
    }
    let m_unit_dirs = &m_global * &unit_dirs;

    let mut modes = Vec::with_capacity(num_modes);
    let mut mode_shapes_f32 = Vec::with_capacity(num_modes * dof_count);

    for m in 0..num_modes {
        let mut phi_glob = vec![0.0f64; dof_count];
        for n in 0..node_count {
            let loc = [x[(n * 3, m)], x[(n * 3 + 1, m)], x[(n * 3 + 2, m)]];
            let g = frames[n].to_global(loc);
            phi_glob[n * 3] = g[0];
            phi_glob[n * 3 + 1] = g[1];
            phi_glob[n * 3 + 2] = g[2];
            mode_shapes_f32.push(g[0] as f32);
            mode_shapes_f32.push(g[1] as f32);
            mode_shapes_f32.push(g[2] as f32);
        }

        let mut gamma = [0.0f64; 3];
        for d in 0..dof_count {
            gamma[0] += phi_glob[d] * m_unit_dirs[(d, 0)];
            gamma[1] += phi_glob[d] * m_unit_dirs[(d, 1)];
            gamma[2] += phi_glob[d] * m_unit_dirs[(d, 2)];
        }
        let eff_mass = [gamma[0] * gamma[0], gamma[1] * gamma[1], gamma[2] * gamma[2]];
        let eff_ratio = [
            eff_mass[0] / total_mass_kg.max(1e-24),
            eff_mass[1] / total_mass_kg.max(1e-24),
            eff_mass[2] / total_mass_kg.max(1e-24),
        ];

        let omega = curr_eigs[m].max(0.0).sqrt();
        modes.push(ModeSummary {
            mode_index: m + 1,
            frequency_hz: omega / (2.0 * PI),
            omega_rad_s: omega,
            participation_factors: gamma,
            effective_mass_kg: eff_mass,
            effective_mass_ratio: eff_ratio,
        });
    }

    Ok(ModalOutput {
        dof_count,
        total_mass_kg,
        iterations: iter_done,
        converged,
        modes,
        mode_shapes_f32,
    })
}
