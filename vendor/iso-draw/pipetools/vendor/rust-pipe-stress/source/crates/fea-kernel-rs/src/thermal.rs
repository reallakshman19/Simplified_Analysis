use crate::frames::{cross3, norm3};
use crate::types::ElementType;
use faer::linalg::solvers::Solve;
use faer::sparse::{SparseColMat, Triplet};
use faer::{Col, Par, Side};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ThermalBoundary {
    FixedTemperature {
        node_indices: Vec<u32>,
        temperature: f64,
    },
    Convection {
        surface_tris: Vec<u32>,
        nodes_per_tri: usize,
        h_w_m2k: f64,
        ambient_temp: f64,
    },
    HeatFlux {
        surface_tris: Vec<u32>,
        nodes_per_tri: usize,
        flux_w_m2: f64,
    },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ThermalConfig {
    pub element_type: ElementType,
    pub conductivity_w_mk: f64,
    pub volumetric_heat_w_m3: Option<f64>,
    pub boundaries: Vec<ThermalBoundary>,
    pub num_threads: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThermalAudit {
    pub total_heat_in_w: f64,
    pub total_heat_out_w: f64,
    pub energy_balance_rel_error: f64,
}

#[derive(Debug, Clone)]
pub struct ThermalOutput {
    pub node_count: usize,
    pub nodal_temp_f64: Vec<f64>,
    pub nodal_temp_f32: Vec<f32>,
    pub nodal_flux_vec_f32: Vec<f32>,
    pub nodal_flux_mag_f32: Vec<f32>,
    pub min_temp: f64,
    pub max_temp: f64,
    pub max_flux_w_m2: f64,
    pub audit: ThermalAudit,
}

const ALPHA: f64 = 0.5854101966249685;
const BETA: f64 = 0.1381966011250105;
const TET_GAUSS_4: [[f64; 4]; 4] = [
    [BETA, BETA, BETA, 1.0 / 24.0],
    [ALPHA, BETA, BETA, 1.0 / 24.0],
    [BETA, ALPHA, BETA, 1.0 / 24.0],
    [BETA, BETA, ALPHA, 1.0 / 24.0],
];

const A1: f64 = 0.816847572980459;
const B1: f64 = 0.091576213509771;
const W1: f64 = 0.054975871827661;
const A2: f64 = 0.108103018168070;
const B2: f64 = 0.445948490915965;
const W2: f64 = 0.1116907948390055;
const TRI_GAUSS_6: [[f64; 3]; 6] = [
    [A1, B1, W1], [B1, A1, W1], [B1, B1, W1],
    [A2, B2, W2], [B2, A2, W2], [B2, B2, W2],
];

fn eval_tri_surf(r: f64, s: f64, n_tri: usize, n: &mut [f64; 6], dr: &mut [f64; 6], ds: &mut [f64; 6]) {
    let l0 = 1.0 - r - s;
    if n_tri == 3 {
        n[0] = l0; n[1] = r; n[2] = s;
        dr[0] = -1.0; dr[1] = 1.0; dr[2] = 0.0;
        ds[0] = -1.0; ds[1] = 0.0; ds[2] = 1.0;
    } else {
        n[0] = l0 * (2.0 * l0 - 1.0);
        n[1] = r * (2.0 * r - 1.0);
        n[2] = s * (2.0 * s - 1.0);
        n[3] = 4.0 * l0 * r;
        n[4] = 4.0 * r * s;
        n[5] = 4.0 * s * l0;
        let d0 = -(4.0 * l0 - 1.0);
        dr[0] = d0;             ds[0] = d0;
        dr[1] = 4.0 * r - 1.0;  ds[1] = 0.0;
        dr[2] = 0.0;            ds[2] = 4.0 * s - 1.0;
        dr[3] = 4.0 * (l0 - r); ds[3] = -4.0 * r;
        dr[4] = 4.0 * s;        ds[4] = 4.0 * r;
        dr[5] = -4.0 * s;       ds[5] = 4.0 * (l0 - s);
    }
}

fn eval_tet10_ref(
    xi: f64, eta: f64, zeta: f64,
    n: &mut [f64; 10], d_xi: &mut [f64; 10], d_eta: &mut [f64; 10], d_zeta: &mut [f64; 10],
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

fn invert_3x3(j: &[f64; 9], inv: &mut [f64; 9]) -> f64 {
    let (a, b, c, d, e, f, g, h, i) = (j[0], j[1], j[2], j[3], j[4], j[5], j[6], j[7], j[8]);
    let c00 = e * i - f * h;
    let c01 = -(d * i - f * g);
    let c02 = d * h - e * g;
    let det = a * c00 + b * c01 + c * c02;
    if det.abs() < 1e-24 { return 0.0; }
    let id = 1.0 / det;
    inv[0] = c00 * id; inv[1] = -(b * i - c * h) * id; inv[2] = (b * f - c * e) * id;
    inv[3] = c01 * id; inv[4] = (a * i - c * g) * id;  inv[5] = -(a * f - c * d) * id;
    inv[6] = c02 * id; inv[7] = -(a * h - b * g) * id; inv[8] = (a * e - b * d) * id;
    det
}

struct ThermalElemData {
    ke: Vec<f64>,
    fe_gen: Vec<f64>,
    volume_m3: f64,
}

fn compute_thermal_elem(
    coords: &[f64],
    elem_nodes: &[u32],
    elem_type: ElementType,
    k_cond: f64,
    q_vol: f64,
) -> Result<ThermalElemData, String> {
    let n_nodes = match elem_type { ElementType::Tet4 => 4, ElementType::Tet10 => 10 };
    let mut ke = vec![0.0; n_nodes * n_nodes];
    let mut fe_gen = vec![0.0; n_nodes];
    let mut j = [0.0; 9];
    let mut inv_j = [0.0; 9];

    match elem_type {
        ElementType::Tet4 => {
            let (i0, i1, i2, i3) = (
                elem_nodes[0] as usize * 3, elem_nodes[1] as usize * 3,
                elem_nodes[2] as usize * 3, elem_nodes[3] as usize * 3,
            );
            j[0] = coords[i1] - coords[i0];     j[1] = coords[i2] - coords[i0];     j[2] = coords[i3] - coords[i0];
            j[3] = coords[i1 + 1] - coords[i0 + 1]; j[4] = coords[i2 + 1] - coords[i0 + 1]; j[5] = coords[i3 + 1] - coords[i0 + 1];
            j[6] = coords[i1 + 2] - coords[i0 + 2]; j[7] = coords[i2 + 2] - coords[i0 + 2]; j[8] = coords[i3 + 2] - coords[i0 + 2];
            let det = invert_3x3(&j, &mut inv_j);
            if det <= 1e-24 { return Err("Inverted Tet4 in thermal solve.".into()); }
            let vol = det / 6.0;
            let dnx = [-(inv_j[0] + inv_j[3] + inv_j[6]), inv_j[0], inv_j[3], inv_j[6]];
            let dny = [-(inv_j[1] + inv_j[4] + inv_j[7]), inv_j[1], inv_j[4], inv_j[7]];
            let dnz = [-(inv_j[2] + inv_j[5] + inv_j[8]), inv_j[2], inv_j[5], inv_j[8]];
            let kv = k_cond * vol;
            for a in 0..4 {
                fe_gen[a] = q_vol * vol * 0.25;
                for b in a..4 {
                    let v = kv * (dnx[a] * dnx[b] + dny[a] * dny[b] + dnz[a] * dnz[b]);
                    ke[a * 4 + b] = v;
                    ke[b * 4 + a] = v;
                }
            }
            Ok(ThermalElemData { ke, fe_gen, volume_m3: vol })
        }
        ElementType::Tet10 => {
            let mut n = [0.0; 10];
            let (mut d_xi, mut d_eta, mut d_zeta) = ([0.0; 10], [0.0; 10], [0.0; 10]);
            let (mut dnx, mut dny, mut dnz) = ([0.0; 10], [0.0; 10], [0.0; 10]);
            let mut vol = 0.0;
            for &[xi, eta, zeta, wq] in &TET_GAUSS_4 {
                eval_tet10_ref(xi, eta, zeta, &mut n, &mut d_xi, &mut d_eta, &mut d_zeta);
                j = [0.0; 9];
                for a in 0..10 {
                    let idx = elem_nodes[a] as usize * 3;
                    let (px, py, pz) = (coords[idx], coords[idx + 1], coords[idx + 2]);
                    j[0] += px * d_xi[a]; j[1] += px * d_eta[a]; j[2] += px * d_zeta[a];
                    j[3] += py * d_xi[a]; j[4] += py * d_eta[a]; j[5] += py * d_zeta[a];
                    j[6] += pz * d_xi[a]; j[7] += pz * d_eta[a]; j[8] += pz * d_zeta[a];
                }
                let det = invert_3x3(&j, &mut inv_j);
                if det <= 1e-24 { return Err("Inverted Tet10 in thermal solve.".into()); }
                let dv = wq * det;
                vol += dv;
                for a in 0..10 {
                    dnx[a] = inv_j[0] * d_xi[a] + inv_j[3] * d_eta[a] + inv_j[6] * d_zeta[a];
                    dny[a] = inv_j[1] * d_xi[a] + inv_j[4] * d_eta[a] + inv_j[7] * d_zeta[a];
                    dnz[a] = inv_j[2] * d_xi[a] + inv_j[5] * d_eta[a] + inv_j[8] * d_zeta[a];
                }
                let kdv = k_cond * dv;
                for a in 0..10 {
                    fe_gen[a] += q_vol * dv * n[a];
                    for b in a..10 {
                        let v = kdv * (dnx[a] * dnx[b] + dny[a] * dny[b] + dnz[a] * dnz[b]);
                        ke[a * 10 + b] += v;
                        if a != b { ke[b * 10 + a] += v; }
                    }
                }
            }
            Ok(ThermalElemData { ke, fe_gen, volume_m3: vol })
        }
    }
}

pub fn solve_steady_thermal(
    node_coords: &[f64],
    elem_conn: &[u32],
    config: &ThermalConfig,
) -> Result<ThermalOutput, String> {
    if !config.conductivity_w_mk.is_finite() || config.conductivity_w_mk <= 0.0 {
        return Err("Thermal conductivity must be positive.".into());
    }
    let node_count = node_coords.len() / 3;
    let stride = match config.element_type { ElementType::Tet4 => 4, ElementType::Tet10 => 10 };
    let elem_count = elem_conn.len() / stride;
    let q_vol = config.volumetric_heat_w_m3.unwrap_or(0.0);

    if let Some(threads) = config.num_threads {
        if threads == 1 { faer::set_global_parallelism(Par::Seq); }
        else { faer::set_global_parallelism(Par::rayon(threads)); }
    }

    let mut fixed_mask = vec![false; node_count];
    let mut fixed_temp = vec![0.0f64; node_count];
    let mut has_reference_temp = false;

    for bc in &config.boundaries {
        match bc {
            ThermalBoundary::FixedTemperature { node_indices, temperature } => {
                has_reference_temp = true;
                for &idx in node_indices {
                    let i = idx as usize;
                    if i >= node_count { return Err("Thermal BC node out of bounds.".into()); }
                    fixed_mask[i] = true;
                    fixed_temp[i] = *temperature;
                }
            }
            ThermalBoundary::Convection { h_w_m2k, .. } => {
                if *h_w_m2k > 0.0 { has_reference_temp = true; }
            }
            ThermalBoundary::HeatFlux { .. } => {}
        }
    }
    if !has_reference_temp {
        return Err("Thermal problem has no fixed temperature or convection boundary (singular).".into());
    }

    let elem_data: Vec<_> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            compute_thermal_elem(node_coords, nodes, config.element_type, config.conductivity_w_mk, q_vol)
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut rhs_ext = vec![0.0f64; node_count];
    for (e, ed) in elem_data.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            rhs_ext[nodes[a] as usize] += ed.fe_gen[a];
        }
    }

    let mut conv_entries: Vec<(usize, usize, f64)> = Vec::new();
    let mut n = [0.0; 6];
    let mut dr = [0.0; 6];
    let mut ds = [0.0; 6];

    for bc in &config.boundaries {
        match bc {
            ThermalBoundary::HeatFlux { surface_tris, nodes_per_tri, flux_w_m2 } => {
                for tri in surface_tris.chunks_exact(*nodes_per_tri) {
                    for &[r, s, w] in &TRI_GAUSS_6 {
                        eval_tri_surf(r, s, *nodes_per_tri, &mut n, &mut dr, &mut ds);
                        let (mut gr, mut gs) = ([0.0; 3], [0.0; 3]);
                        for a in 0..*nodes_per_tri {
                            let idx = tri[a] as usize * 3;
                            for k in 0..3 {
                                gr[k] += dr[a] * node_coords[idx + k];
                                gs[k] += ds[a] * node_coords[idx + k];
                            }
                        }
                        let da = w * norm3(cross3(gr, gs));
                        for a in 0..*nodes_per_tri {
                            rhs_ext[tri[a] as usize] += flux_w_m2 * da * n[a];
                        }
                    }
                }
            }
            ThermalBoundary::Convection { surface_tris, nodes_per_tri, h_w_m2k, ambient_temp } => {
                for tri in surface_tris.chunks_exact(*nodes_per_tri) {
                    for &[r, s, w] in &TRI_GAUSS_6 {
                        eval_tri_surf(r, s, *nodes_per_tri, &mut n, &mut dr, &mut ds);
                        let (mut gr, mut gs) = ([0.0; 3], [0.0; 3]);
                        for a in 0..*nodes_per_tri {
                            let idx = tri[a] as usize * 3;
                            for k in 0..3 {
                                gr[k] += dr[a] * node_coords[idx + k];
                                gs[k] += ds[a] * node_coords[idx + k];
                            }
                        }
                        let hda = *h_w_m2k * w * norm3(cross3(gr, gs));
                        for a in 0..*nodes_per_tri {
                            let na = tri[a] as usize;
                            rhs_ext[na] += hda * *ambient_temp * n[a];
                            for b in 0..*nodes_per_tri {
                                let nb = tri[b] as usize;
                                conv_entries.push((na, nb, hda * n[a] * n[b]));
                            }
                        }
                    }
                }
            }
            ThermalBoundary::FixedTemperature { .. } => {}
        }
    }

    let mut rhs_solve = rhs_ext.clone();
    let mut triplets: Vec<Triplet<usize, usize, f64>> = Vec::new();

    for (e, ed) in elem_data.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            let row = nodes[a] as usize;
            for b in 0..stride {
                let col = nodes[b] as usize;
                let v = ed.ke[a * stride + b];
                if v.abs() < 1e-24 { continue; }
                if !fixed_mask[row] && !fixed_mask[col] && row >= col {
                    triplets.push(Triplet::new(row, col, v));
                } else if !fixed_mask[row] && fixed_mask[col] {
                    rhs_solve[row] -= v * fixed_temp[col];
                }
            }
        }
    }
    for &(row, col, v) in &conv_entries {
        if v.abs() < 1e-24 { continue; }
        if !fixed_mask[row] && !fixed_mask[col] && row >= col {
            triplets.push(Triplet::new(row, col, v));
        } else if !fixed_mask[row] && fixed_mask[col] {
            rhs_solve[row] -= v * fixed_temp[col];
        }
    }
    for i in 0..node_count {
        if fixed_mask[i] {
            triplets.push(Triplet::new(i, i, 1.0));
            rhs_solve[i] = fixed_temp[i];
        }
    }

    let k_mat = SparseColMat::<usize, f64>::try_new_from_triplets(node_count, node_count, &triplets)
        .map_err(|e| format!("Thermal matrix build failed: {e:?}"))?;
    let llt = k_mat.sp_cholesky(Side::Lower)
        .map_err(|e| format!("Thermal Cholesky failed: {e:?}"))?;
    let b_col = Col::<f64>::from_fn(node_count, |i| rhs_solve[i]);
    let t_col = llt.solve(&b_col);
    let nodal_temp_f64: Vec<f64> = (0..node_count).map(|i| t_col[i]).collect();

    let mut flux_sum = vec![[0.0f64; 3]; node_count];
    let mut vol_w = vec![0.0f64; node_count];
    let mut internal_q = vec![0.0f64; node_count];

    for (e, ed) in elem_data.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            let mut sum = 0.0;
            for b in 0..stride {
                sum += ed.ke[a * stride + b] * nodal_temp_f64[nodes[b] as usize];
            }
            internal_q[nodes[a] as usize] += sum;
        }
        let mut j = [0.0; 9];
        let mut inv_j = [0.0; 9];
        let mut grad = [0.0; 3];
        if config.element_type == ElementType::Tet4 {
            let (i0, i1, i2, i3) = (
                nodes[0] as usize * 3, nodes[1] as usize * 3,
                nodes[2] as usize * 3, nodes[3] as usize * 3,
            );
            j[0] = node_coords[i1] - node_coords[i0];     j[1] = node_coords[i2] - node_coords[i0];     j[2] = node_coords[i3] - node_coords[i0];
            j[3] = node_coords[i1 + 1] - node_coords[i0 + 1]; j[4] = node_coords[i2 + 1] - node_coords[i0 + 1]; j[5] = node_coords[i3 + 1] - node_coords[i0 + 1];
            j[6] = node_coords[i1 + 2] - node_coords[i0 + 2]; j[7] = node_coords[i2 + 2] - node_coords[i0 + 2]; j[8] = node_coords[i3 + 2] - node_coords[i0 + 2];
            invert_3x3(&j, &mut inv_j);
            let dnx = [-(inv_j[0] + inv_j[3] + inv_j[6]), inv_j[0], inv_j[3], inv_j[6]];
            let dny = [-(inv_j[1] + inv_j[4] + inv_j[7]), inv_j[1], inv_j[4], inv_j[7]];
            let dnz = [-(inv_j[2] + inv_j[5] + inv_j[8]), inv_j[2], inv_j[5], inv_j[8]];
            for a in 0..4 {
                let ta = nodal_temp_f64[nodes[a] as usize];
                grad[0] += dnx[a] * ta; grad[1] += dny[a] * ta; grad[2] += dnz[a] * ta;
            }
        } else {
            let (mut n10, mut dx, mut dy, mut dz) = ([0.0; 10], [0.0; 10], [0.0; 10], [0.0; 10]);
            eval_tet10_ref(0.25, 0.25, 0.25, &mut n10, &mut dx, &mut dy, &mut dz);
            for a in 0..10 {
                let idx = nodes[a] as usize * 3;
                for r in 0..3 {
                    j[r * 3] += node_coords[idx + r] * dx[a];
                    j[r * 3 + 1] += node_coords[idx + r] * dy[a];
                    j[r * 3 + 2] += node_coords[idx + r] * dz[a];
                }
            }
            invert_3x3(&j, &mut inv_j);
            for a in 0..10 {
                let ta = nodal_temp_f64[nodes[a] as usize];
                grad[0] += (inv_j[0] * dx[a] + inv_j[3] * dy[a] + inv_j[6] * dz[a]) * ta;
                grad[1] += (inv_j[1] * dx[a] + inv_j[4] * dy[a] + inv_j[7] * dz[a]) * ta;
                grad[2] += (inv_j[2] * dx[a] + inv_j[5] * dy[a] + inv_j[8] * dz[a]) * ta;
            }
        }
        let q_vec = [
            -config.conductivity_w_mk * grad[0],
            -config.conductivity_w_mk * grad[1],
            -config.conductivity_w_mk * grad[2],
        ];
        for a in 0..stride {
            let ni = nodes[a] as usize;
            vol_w[ni] += ed.volume_m3;
            for k in 0..3 { flux_sum[ni][k] += q_vec[k] * ed.volume_m3; }
        }
    }

    let mut conv_q = vec![0.0f64; node_count];
    for &(row, col, v) in &conv_entries {
        conv_q[row] += v * nodal_temp_f64[col];
    }

    let mut total_in = 0.0f64;
    let mut total_out = 0.0f64;
    for i in 0..node_count {
        let dirichlet_react = if fixed_mask[i] {
            (internal_q[i] + conv_q[i]) - rhs_ext[i]
        } else {
            0.0
        };
        let net_boundary_q = dirichlet_react + rhs_ext[i] - conv_q[i];
        if net_boundary_q >= 0.0 {
            total_in += net_boundary_q;
        } else {
            total_out += -net_boundary_q;
        }
    }

    let mut nodal_temp_f32 = Vec::with_capacity(node_count);
    let mut nodal_flux_vec_f32 = Vec::with_capacity(node_count * 3);
    let mut nodal_flux_mag_f32 = Vec::with_capacity(node_count);
    let (mut min_t, mut max_t, mut max_flux) = (f64::INFINITY, f64::NEG_INFINITY, 0.0f64);

    for i in 0..node_count {
        let t = nodal_temp_f64[i];
        min_t = min_t.min(t);
        max_t = max_t.max(t);
        nodal_temp_f32.push(t as f32);

        let inv_v = if vol_w[i] > 0.0 { 1.0 / vol_w[i] } else { 0.0 };
        let qx = flux_sum[i][0] * inv_v;
        let qy = flux_sum[i][1] * inv_v;
        let qz = flux_sum[i][2] * inv_v;
        let qm = (qx * qx + qy * qy + qz * qz).sqrt();
        max_flux = max_flux.max(qm);
        nodal_flux_vec_f32.extend_from_slice(&[qx as f32, qy as f32, qz as f32]);
        nodal_flux_mag_f32.push(qm as f32);
    }

    let scale = total_in.max(total_out).max(1e-12);
    Ok(ThermalOutput {
        node_count,
        nodal_temp_f64,
        nodal_temp_f32,
        nodal_flux_vec_f32,
        nodal_flux_mag_f32,
        min_temp: min_t,
        max_temp: max_t,
        max_flux_w_m2: max_flux,
        audit: ThermalAudit {
            total_heat_in_w: total_in,
            total_heat_out_w: total_out,
            energy_balance_rel_error: (total_in - total_out).abs() / scale,
        },
    })
}
