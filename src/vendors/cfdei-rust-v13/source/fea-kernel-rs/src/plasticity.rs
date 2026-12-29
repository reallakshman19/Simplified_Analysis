use crate::elements::ElasticConstants;
use crate::frames::{build_node_frames, norm3, rotate_block_3x3};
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

const ALPHA_GP: f64 = 0.5854101966249685; // (5 + 3*sqrt(5)) / 20
const BETA_GP: f64 = 0.1381966011250105;  // (5 - sqrt(5)) / 20
const TET_GAUSS_4: [[f64; 4]; 4] = [
    [BETA_GP, BETA_GP, BETA_GP, 1.0 / 24.0],
    [ALPHA_GP, BETA_GP, BETA_GP, 1.0 / 24.0],
    [BETA_GP, ALPHA_GP, BETA_GP, 1.0 / 24.0],
    [BETA_GP, BETA_GP, ALPHA_GP, 1.0 / 24.0],
];
const EXTRAP_A: f64 = 1.9270509831248422;
const EXTRAP_B: f64 = -0.30901699437494745;
const TET10_MIDSIDE_EDGES: [(usize, usize); 6] = [(0, 1), (1, 2), (2, 0), (0, 3), (2, 3), (1, 3)];

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum J2HardeningModel {
    /// ASME Section VIII Div. 2 Part 5 Limit-Load (elastic-perfectly-plastic, H = 0)
    PerfectlyPlastic,
    /// Bilinear isotropic hardening defined by tangent modulus E_t in (0, E)
    LinearIsotropic { tangent_modulus_pa: f64 },
    /// Nonlinear Voce saturation + linear hardening:
    /// sigma_y(p) = sy0 + linear_h_pa * p + (saturation_stress_pa - sy0) * (1 - exp(-exponent_delta * p))
    VoceSaturation {
        linear_h_pa: f64,
        saturation_stress_pa: f64,
        exponent_delta: f64,
    },
}

impl J2HardeningModel {
    #[inline]
    pub fn yield_stress(&self, sy0: f64, e_mod: f64, peeq: f64) -> f64 {
        let p = peeq.max(0.0);
        match *self {
            Self::PerfectlyPlastic => sy0,
            Self::LinearIsotropic { tangent_modulus_pa } => {
                let et = tangent_modulus_pa.clamp(0.0, e_mod * 0.999);
                let h = if et > 0.0 { (e_mod * et) / (e_mod - et) } else { 0.0 };
                sy0 + h * p
            }
            Self::VoceSaturation {
                linear_h_pa,
                saturation_stress_pa,
                exponent_delta,
            } => {
                let s_inf = saturation_stress_pa.max(sy0);
                let d = exponent_delta.max(0.0);
                sy0 + linear_h_pa.max(0.0) * p + (s_inf - sy0) * (1.0 - (-d * p).exp())
            }
        }
    }

    #[inline]
    pub fn hardening_slope(&self, sy0: f64, e_mod: f64, peeq: f64) -> f64 {
        let p = peeq.max(0.0);
        match *self {
            Self::PerfectlyPlastic => 0.0,
            Self::LinearIsotropic { tangent_modulus_pa } => {
                let et = tangent_modulus_pa.clamp(0.0, e_mod * 0.999);
                if et > 0.0 { (e_mod * et) / (e_mod - et) } else { 0.0 }
            }
            Self::VoceSaturation {
                linear_h_pa,
                saturation_stress_pa,
                exponent_delta,
            } => {
                let s_inf = saturation_stress_pa.max(sy0);
                let d = exponent_delta.max(0.0);
                linear_h_pa.max(0.0) + (s_inf - sy0) * d * (-d * p).exp()
            }
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct GaussPlasticState {
    /// Converged plastic engineering strain [ep_xx, ep_yy, ep_zz, gp_xy, gp_yz, gp_zx]
    pub eps_p: [f64; 6],
    /// Converged accumulated equivalent plastic strain (PEEQ)
    pub peeq: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct RadialReturnOutput {
    pub stress: [f64; 6],
    pub eps_p_new: [f64; 6],
    pub peeq_new: f64,
    pub c_ep: [[f64; 6]; 6],
    pub yielded: bool,
}

/// Exact J2 Von Mises Radial Return Mapping & Simo-Taylor Algorithmic Consistent Tangent C_ep (6x6)
/// in engineering Voigt notation: eps = [exx, eyy, ezz, gxy, gyz, gzx], sig = [sxx, syy, szz, txy, tyz, tzx].
pub fn radial_return_j2(
    eps_total: [f64; 6],
    state_n: &GaussPlasticState,
    e_mod: f64,
    nu: f64,
    sy0: f64,
    hardening: &J2HardeningModel,
) -> RadialReturnOutput {
    let g = e_mod / (2.0 * (1.0 + nu));
    let k = e_mod / (3.0 * (1.0 - 2.0 * nu));
    let lam = k - (2.0 / 3.0) * g;

    let mut ee = [0.0f64; 6];
    for i in 0..6 {
        ee[i] = eps_total[i] - state_n.eps_p[i];
    }
    let tr_e = ee[0] + ee[1] + ee[2];
    let s_tr = [
        lam * tr_e + 2.0 * g * ee[0],
        lam * tr_e + 2.0 * g * ee[1],
        lam * tr_e + 2.0 * g * ee[2],
        g * ee[3],
        g * ee[4],
        g * ee[5],
    ];

    let p_m = (s_tr[0] + s_tr[1] + s_tr[2]) / 3.0;
    let dev = [
        s_tr[0] - p_m,
        s_tr[1] - p_m,
        s_tr[2] - p_m,
        s_tr[3],
        s_tr[4],
        s_tr[5],
    ];
    let dev_norm = (dev[0] * dev[0]
        + dev[1] * dev[1]
        + dev[2] * dev[2]
        + 2.0 * (dev[3] * dev[3] + dev[4] * dev[4] + dev[5] * dev[5]))
        .sqrt();
    let q_tr = 1.5_f64.sqrt() * dev_norm;
    let sy_n = hardening.yield_stress(sy0, e_mod, state_n.peeq);

    if q_tr <= sy_n + 1e-12 * sy_n.max(1.0) || dev_norm <= 1e-24 {
        let mut c_el = [[0.0f64; 6]; 6];
        for i in 0..3 {
            for j in 0..3 {
                c_el[i][j] = if i == j { lam + 2.0 * g } else { lam };
            }
        }
        c_el[3][3] = g;
        c_el[4][4] = g;
        c_el[5][5] = g;
        return RadialReturnOutput {
            stress: s_tr,
            eps_p_new: state_n.eps_p,
            peeq_new: state_n.peeq,
            c_ep: c_el,
            yielded: false,
        };
    }

    // Solve scalar consistency equation g(dgam) = q_tr - 3*G*dgam - sigma_y(peeq_n + dgam) = 0
    let hp0 = hardening.hardening_slope(sy0, e_mod, state_n.peeq);
    let mut dgam = ((q_tr - sy_n) / (3.0 * g + hp0)).max(0.0);
    for _ in 0..20 {
        let p_try = state_n.peeq + dgam;
        let res = q_tr - 3.0 * g * dgam - hardening.yield_stress(sy0, e_mod, p_try);
        if res.abs() <= 1e-12 * sy0.max(1.0) {
            break;
        }
        let dg = -3.0 * g - hardening.hardening_slope(sy0, e_mod, p_try);
        dgam = (dgam - res / dg).max(0.0);
    }

    let peeq_new = state_n.peeq + dgam;
    let inv_dn = 1.0 / dev_norm;
    let n_hat = [
        dev[0] * inv_dn,
        dev[1] * inv_dn,
        dev[2] * inv_dn,
        dev[3] * inv_dn,
        dev[4] * inv_dn,
        dev[5] * inv_dn,
    ];

    let theta = (1.0 - (3.0 * g * dgam) / q_tr).max(0.0);
    let stress = [
        p_m + theta * dev[0],
        p_m + theta * dev[1],
        p_m + theta * dev[2],
        theta * dev[3],
        theta * dev[4],
        theta * dev[5],
    ];

    let s32 = 1.5_f64.sqrt();
    let eps_p_new = [
        state_n.eps_p[0] + s32 * dgam * n_hat[0],
        state_n.eps_p[1] + s32 * dgam * n_hat[1],
        state_n.eps_p[2] + s32 * dgam * n_hat[2],
        state_n.eps_p[3] + 2.0 * s32 * dgam * n_hat[3],
        state_n.eps_p[4] + 2.0 * s32 * dgam * n_hat[4],
        state_n.eps_p[5] + 2.0 * s32 * dgam * n_hat[5],
    ];

    let hp_new = hardening.hardening_slope(sy0, e_mod, peeq_new);
    let theta_bar = (3.0 * g) / (3.0 * g + hp_new) - (1.0 - theta);

    // Build exact symmetric 6x6 Simo-Taylor consistent elastoplastic tangent C_ep
    let two_g_th = 2.0 * g * theta;
    let two_g_tb = 2.0 * g * theta_bar;
    let mut c_ep = [[0.0f64; 6]; 6];
    for i in 0..6 {
        for j in 0..6 {
            let vol = if i < 3 && j < 3 { k } else { 0.0 };
            let i_dev = if i == j {
                if i < 3 { 2.0 / 3.0 } else { 0.5 }
            } else if i < 3 && j < 3 {
                -1.0 / 3.0
            } else {
                0.0
            };
            c_ep[i][j] = vol + two_g_th * i_dev - two_g_tb * n_hat[i] * n_hat[j];
        }
    }

    RadialReturnOutput {
        stress,
        eps_p_new,
        peeq_new,
        c_ep,
        yielded: true,
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PlasticitySolveConfig {
    pub element_type: ElementType,
    pub material: MaterialProps,
    pub hardening: J2HardeningModel,
    pub constraints: Vec<BoundaryConstraint>,
    pub loads: Vec<SurfaceOrBodyLoad>,
    /// Target load multiplier (e.g. 1.0 for working load, 1.5 for ASME Limit-Load, 2.4 for Elastic-Plastic)
    pub target_load_factor: f64,
    /// Initial number of equal load increments
    pub num_load_steps: usize,
    pub max_newton_iters: Option<usize>,
    pub force_rel_tol: Option<f64>,
    pub max_cutbacks: Option<usize>,
    /// ASME VIII Div. 2 Part 5 required design collapse margin (default 1.5)
    pub asme_required_margin: Option<f64>,
    pub num_threads: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LoadStepPoint {
    pub step_index: usize,
    pub load_factor: f64,
    pub max_disp_m: f64,
    pub max_von_mises_pa: f64,
    pub max_peeq: f64,
    pub yielded_gp_fraction: f64,
    pub newton_iters: usize,
    pub final_residual_rel: f64,
}

#[derive(Debug, Clone)]
pub struct PlasticitySolveOutput {
    pub dof_count: usize,
    pub reached_target_load: bool,
    pub collapse_detected: bool,
    pub achieved_load_factor: f64,
    pub first_yield_load_factor: Option<f64>,
    pub max_displacement_m: f64,
    pub max_von_mises_pa: f64,
    pub max_peeq: f64,
    pub max_triaxiality: f64,
    pub asme_limit_load_passes: bool,
    pub total_newton_iters: usize,
    pub load_curve: Vec<LoadStepPoint>,
    pub nodal_disp_f32: Vec<f32>,
    pub nodal_von_mises_f32: Vec<f32>,
    pub nodal_peeq_f32: Vec<f32>,
    pub nodal_triaxiality_f32: Vec<f32>,
}

/// Precomputed Gauss-point shape derivatives (dnx, dny, dnz) and quadrature weights for fast Newton loops.
struct ElemGpCache {
    gp_count: usize,
    n_nodes: usize,
    volume_m3: f64,
    /// Flattened [gp][node] derivatives (len = gp_count * n_nodes)
    dnx: Vec<f64>,
    dny: Vec<f64>,
    dnz: Vec<f64>,
    weights: Vec<f64>,
}

#[inline]
fn eval_tet10_derivs(xi: f64, eta: f64, zeta: f64) -> ([f64; 10], [f64; 10], [f64; 10]) {
    let l0 = 1.0 - xi - eta - zeta;
    let (l1, l2, l3) = (xi, eta, zeta);
    let d0 = -(4.0 * l0 - 1.0);
    let d_xi = [d0, 4.0 * l1 - 1.0, 0.0, 0.0, 4.0 * (l0 - l1), 4.0 * l2, -4.0 * l2, -4.0 * l3, 0.0, 4.0 * l3];
    let d_eta = [d0, 0.0, 4.0 * l2 - 1.0, 0.0, -4.0 * l1, 4.0 * l1, 4.0 * (l0 - l2), -4.0 * l3, 4.0 * l3, 0.0];
    let d_zeta = [d0, 0.0, 0.0, 4.0 * l3 - 1.0, -4.0 * l1, 0.0, -4.0 * l2, 4.0 * (l0 - l3), 4.0 * l2, 4.0 * l1];
    (d_xi, d_eta, d_zeta)
}

#[inline]
fn invert_3x3(j: &[f64; 9]) -> ([f64; 9], f64) {
    let (a, b, c, d, e, f, g, h, i) = (j[0], j[1], j[2], j[3], j[4], j[5], j[6], j[7], j[8]);
    let c00 = e * i - f * h;
    let c01 = -(d * i - f * g);
    let c02 = d * h - e * g;
    let det = a * c00 + b * c01 + c * c02;
    if det.abs() < 1e-24 {
        return ([0.0; 9], 0.0);
    }
    let id = 1.0 / det;
    let inv = [
        c00 * id, -(b * i - c * h) * id, (b * f - c * e) * id,
        c01 * id, (a * i - c * g) * id, -(a * f - c * d) * id,
        c02 * id, -(a * h - b * g) * id, (a * e - b * d) * id,
    ];
    (inv, det)
}

fn build_elem_gp_cache(
    node_coords: &[f64],
    nodes: &[u32],
    elem_type: ElementType,
) -> Result<ElemGpCache, String> {
    let n_nodes = nodes.len();
    match elem_type {
        ElementType::Tet4 => {
            let mut x = [0.0; 4]; let mut y = [0.0; 4]; let mut z = [0.0; 4];
            for a in 0..4 {
                let i = nodes[a] as usize * 3;
                x[a] = node_coords[i]; y[a] = node_coords[i + 1]; z[a] = node_coords[i + 2];
            }
            let j = [
                x[1] - x[0], x[2] - x[0], x[3] - x[0],
                y[1] - y[0], y[2] - y[0], y[3] - y[0],
                z[1] - z[0], z[2] - z[0], z[3] - z[0],
            ];
            let (inv, det) = invert_3x3(&j);
            if det <= 1e-24 {
                return Err(format!("Inverted Tet4 element (detJ={det:.3e})."));
            }
            let d_xi = [-1.0, 1.0, 0.0, 0.0];
            let d_eta = [-1.0, 0.0, 1.0, 0.0];
            let d_zeta = [-1.0, 0.0, 0.0, 1.0];
            let mut dnx = vec![0.0; 4]; let mut dny = vec![0.0; 4]; let mut dnz = vec![0.0; 4];
            for a in 0..4 {
                dnx[a] = inv[0] * d_xi[a] + inv[3] * d_eta[a] + inv[6] * d_zeta[a];
                dny[a] = inv[1] * d_xi[a] + inv[4] * d_eta[a] + inv[7] * d_zeta[a];
                dnz[a] = inv[2] * d_xi[a] + inv[5] * d_eta[a] + inv[8] * d_zeta[a];
            }
            let vol = det / 6.0;
            Ok(ElemGpCache { gp_count: 1, n_nodes: 4, volume_m3: vol, dnx, dny, dnz, weights: vec![vol] })
        }
        ElementType::Tet10 => {
            let mut x = [0.0; 10]; let mut y = [0.0; 10]; let mut z = [0.0; 10];
            for a in 0..10 {
                let i = nodes[a] as usize * 3;
                x[a] = node_coords[i]; y[a] = node_coords[i + 1]; z[a] = node_coords[i + 2];
            }
            let mut dnx = vec![0.0; 40]; let mut dny = vec![0.0; 40]; let mut dnz = vec![0.0; 40];
            let mut weights = Vec::with_capacity(4);
            let mut vol = 0.0;
            for (gp, &[xi, eta, zeta, w_ref]) in TET_GAUSS_4.iter().enumerate() {
                let (d_xi, d_eta, d_zeta) = eval_tet10_derivs(xi, eta, zeta);
                let mut j = [0.0; 9];
                for a in 0..10 {
                    j[0] += d_xi[a] * x[a]; j[1] += d_eta[a] * x[a]; j[2] += d_zeta[a] * x[a];
                    j[3] += d_xi[a] * y[a]; j[4] += d_eta[a] * y[a]; j[5] += d_zeta[a] * y[a];
                    j[6] += d_xi[a] * z[a]; j[7] += d_eta[a] * z[a]; j[8] += d_zeta[a] * z[a];
                }
                let (inv, det) = invert_3x3(&j);
                if det <= 1e-24 {
                    return Err(format!("Inverted Tet10 at GP {gp} (detJ={det:.3e})."));
                }
                let w = w_ref * det;
                vol += w;
                weights.push(w);
                let off = gp * 10;
                for a in 0..10 {
                    dnx[off + a] = inv[0] * d_xi[a] + inv[3] * d_eta[a] + inv[6] * d_zeta[a];
                    dny[off + a] = inv[1] * d_xi[a] + inv[4] * d_eta[a] + inv[7] * d_zeta[a];
                    dnz[off + a] = inv[2] * d_xi[a] + inv[5] * d_eta[a] + inv[8] * d_zeta[a];
                }
            }
            Ok(ElemGpCache { gp_count: 4, n_nodes, volume_m3: vol, dnx, dny, dnz, weights })
        }
    }
}

/// Evaluates element tangent K_t, internal nodal force f_int, and trial GP plastic states for a single element.
fn eval_element_nonlinear(
    cache: &ElemGpCache,
    nodes: &[u32],
    u_global: &[f64],
    gp_states_n: &[GaussPlasticState],
    e_mod: f64,
    nu: f64,
    sy0: f64,
    hardening: &J2HardeningModel,
) -> (Vec<f64>, Vec<f64>, Vec<GaussPlasticState>, Vec<[f64; 6]>, usize) {
    let n_nodes = cache.n_nodes;
    let dim = n_nodes * 3;
    let mut kt = vec![0.0f64; dim * dim];
    let mut f_int = vec![0.0f64; dim];
    let mut next_states = Vec::with_capacity(cache.gp_count);
    let mut gp_stresses = Vec::with_capacity(cache.gp_count);
    let mut yielded_count = 0usize;

    for gp in 0..cache.gp_count {
        let off = gp * n_nodes;
        let w = cache.weights[gp];

        // Compute 6-component engineering strain eps = B * u_e
        let (mut exx, mut eyy, mut ezz, mut gxy, mut gyz, mut gzx) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        for a in 0..n_nodes {
            let ni = nodes[a] as usize * 3;
            let (ux, uy, uz) = (u_global[ni], u_global[ni + 1], u_global[ni + 2]);
            let (bx, by, bz) = (cache.dnx[off + a], cache.dny[off + a], cache.dnz[off + a]);
            exx += bx * ux;
            eyy += by * uy;
            ezz += bz * uz;
            gxy += by * ux + bx * uy;
            gyz += bz * uy + by * uz;
            gzx += bz * ux + bx * uz;
        }

        let rr = radial_return_j2([exx, eyy, ezz, gxy, gyz, gzx], &gp_states_n[gp], e_mod, nu, sy0, hardening);
        if rr.yielded {
            yielded_count += 1;
        }
        next_states.push(GaussPlasticState { eps_p: rr.eps_p_new, peeq: rr.peeq_new });
        gp_stresses.push(rr.stress);

        let s = rr.stress;
        let c = rr.c_ep;
        // Accumulate f_int += w * B^T * sigma and K_t += w * B^T * C_ep * B
        for a in 0..n_nodes {
            let (bx, by, bz) = (cache.dnx[off + a], cache.dny[off + a], cache.dnz[off + a]);
            let ra = a * 3;
            f_int[ra] += w * (bx * s[0] + by * s[3] + bz * s[5]);
            f_int[ra + 1] += w * (by * s[1] + bx * s[3] + bz * s[4]);
            f_int[ra + 2] += w * (bz * s[2] + by * s[4] + bx * s[5]);

            // Precompute M_a = B_a^T * C_ep (3 x 6)
            let mut m_a = [[0.0f64; 6]; 3];
            for col in 0..6 {
                m_a[0][col] = bx * c[0][col] + by * c[3][col] + bz * c[5][col];
                m_a[1][col] = by * c[1][col] + bx * c[3][col] + bz * c[4][col];
                m_a[2][col] = bz * c[2][col] + by * c[4][col] + bx * c[5][col];
            }

            for b in a..n_nodes {
                let (gx, gy, gz) = (cache.dnx[off + b], cache.dny[off + b], cache.dnz[off + b]);
                let cb = b * 3;
                for r_i in 0..3 {
                    let k0 = w * (m_a[r_i][0] * gx + m_a[r_i][3] * gy + m_a[r_i][5] * gz);
                    let k1 = w * (m_a[r_i][1] * gy + m_a[r_i][3] * gx + m_a[r_i][4] * gz);
                    let k2 = w * (m_a[r_i][2] * gz + m_a[r_i][4] * gy + m_a[r_i][5] * gx);
                    kt[(ra + r_i) * dim + cb] += k0;
                    kt[(ra + r_i) * dim + cb + 1] += k1;
                    kt[(ra + r_i) * dim + cb + 2] += k2;
                    if a != b {
                        kt[cb * dim + (ra + r_i)] += k0;
                        kt[(cb + 1) * dim + (ra + r_i)] += k1;
                        kt[(cb + 2) * dim + (ra + r_i)] += k2;
                    }
                }
            }
        }
    }

    (kt, f_int, next_states, gp_stresses, yielded_count)
}

/// Full Newton-Raphson incremental J2 Elastoplastic & ASME VIII Div. 2 Limit-Load Solver on Tet4/Tet10 solids.
pub fn solve_j2_elastoplastic(
    node_coords: &[f64],
    elem_conn: &[u32],
    config: &PlasticitySolveConfig,
) -> Result<PlasticitySolveOutput, String> {
    if node_coords.len() % 3 != 0 || node_coords.is_empty() {
        return Err("node_coords must be a non-empty flat [x,y,z,...] f64 slice.".into());
    }
    let _ec = ElasticConstants::from_material(&config.material)?;
    let e_mod = config.material.youngs_modulus_pa;
    let nu = config.material.poissons_ratio;
    let sy0 = config.material.yield_strength_pa * config.material.strength_knockdown.unwrap_or(1.0);
    if sy0 <= 0.0 {
        return Err("Yield strength must be positive.".into());
    }

    if let Some(threads) = config.num_threads {
        if threads == 1 { faer::set_global_parallelism(Par::Seq); }
        else { faer::set_global_parallelism(Par::rayon(threads)); }
    }

    let node_count = node_coords.len() / 3;
    let dof_count = node_count * 3;
    let stride = match config.element_type { ElementType::Tet4 => 4, ElementType::Tet10 => 10 };
    let gp_per_elem = match config.element_type { ElementType::Tet4 => 1, ElementType::Tet10 => 4 };
    if elem_conn.is_empty() || elem_conn.len() % stride != 0 {
        return Err("elem_conn length mismatch for element type.".into());
    }
    let elem_count = elem_conn.len() / stride;

    let frames = build_node_frames(node_coords, &config.constraints)?;
    let mut fixed_mask = vec![false; dof_count];
    let mut prescribed_local_unit = vec![0.0f64; dof_count];
    for (n, f) in frames.iter().enumerate() {
        for c in 0..3 {
            if f.fixed_local[c] {
                fixed_mask[n * 3 + c] = true;
                prescribed_local_unit[n * 3 + c] = f.prescribed_local[c];
            }
        }
    }

    // 1. Precompute Gauss-point geometry cache in parallel
    let caches: Vec<ElemGpCache> = (0..elem_count)
        .into_par_iter()
        .map(|e| build_elem_gp_cache(node_coords, &elem_conn[e * stride..(e + 1) * stride], config.element_type))
        .collect::<Result<Vec<_>, _>>()?;

    // 2. Assemble unit (lambda = 1.0) external mechanical load vector (gravity + Tri3/Tri6 surface tractions)
    let mut f_ext_unit_global = vec![0.0f64; dof_count];
    let mut gravity_sum = [0.0f64; 3];
    let mut has_gravity = false;
    for load in &config.loads {
        match load {
            SurfaceOrBodyLoad::Gravity { acceleration_m_s2 } => {
                gravity_sum[0] += acceleration_m_s2[0];
                gravity_sum[1] += acceleration_m_s2[1];
                gravity_sum[2] += acceleration_m_s2[2];
                has_gravity = true;
            }
            SurfaceOrBodyLoad::Pressure { surface_tris, nodes_per_tri, pressure_pa } => {
                integrate_consistent_pressure(node_coords, surface_tris, *nodes_per_tri, *pressure_pa, &mut f_ext_unit_global)?;
            }
            SurfaceOrBodyLoad::TotalFaceForce { surface_tris, nodes_per_tri, force_n } => {
                integrate_consistent_total_force(node_coords, surface_tris, *nodes_per_tri, *force_n, &mut f_ext_unit_global)?;
            }
        }
    }
    if has_gravity {
        for e in 0..elem_count {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            let m_per_node = config.material.density_kg_m3 * caches[e].volume_m3 / (stride as f64);
            for &nid in nodes {
                let g3 = nid as usize * 3;
                f_ext_unit_global[g3] += m_per_node * gravity_sum[0];
                f_ext_unit_global[g3 + 1] += m_per_node * gravity_sum[1];
                f_ext_unit_global[g3 + 2] += m_per_node * gravity_sum[2];
            }
        }
    }

    // Rotate unit external force vector into nodal local frames
    let mut f_ext_unit_local = vec![0.0f64; dof_count];
    for n in 0..node_count {
        let g3 = n * 3;
        let fl = frames[n].to_local([f_ext_unit_global[g3], f_ext_unit_global[g3 + 1], f_ext_unit_global[g3 + 2]]);
        f_ext_unit_local[g3] = fl[0]; f_ext_unit_local[g3 + 1] = fl[1]; f_ext_unit_local[g3 + 2] = fl[2];
    }

    // Elastic foundation blocks (added linearly to tangent & internal force)
    let mut elastic_blocks = Vec::new();
    for c in &config.constraints {
        if let BoundaryConstraint::ElasticFoundation { surface_tris, nodes_per_tri, stiffness_n_m3 } = c {
            for (na, nb, val) in integrate_elastic_foundation_blocks(node_coords, surface_tris, *nodes_per_tri, *stiffness_n_m3)? {
                elastic_blocks.push((na, nb, [[val, 0.0, 0.0], [0.0, val, 0.0], [0.0, 0.0, val]]));
            }
        }
    }

    // 3. Incremental Load Stepping with Adaptive Cutback
    let target_lam = config.target_load_factor.max(1e-4);
    let base_steps = config.num_load_steps.clamp(1, 200);
    let max_iters = config.max_newton_iters.unwrap_or(18).clamp(5, 60);
    let rel_tol = config.force_rel_tol.unwrap_or(1e-6).clamp(1e-11, 1e-2);
    let max_cutbacks = config.max_cutbacks.unwrap_or(6);

    let mut d_lam = target_lam / (base_steps as f64);
    let min_d_lam = d_lam / (2.0_f64.powi(max_cutbacks as i32));

    let mut lam_conv = 0.0f64;
    let mut u_local_conv = vec![0.0f64; dof_count];
    let mut gp_states_conv = vec![vec![GaussPlasticState::default(); gp_per_elem]; elem_count];
    let mut last_gp_stresses = vec![vec![[0.0f64; 6]; gp_per_elem]; elem_count];

    let mut load_curve = Vec::new();
    let mut first_yield_lam: Option<f64> = None;
    let mut total_newton_iters = 0usize;
    let mut collapse_detected = false;
    let mut cutbacks_consecutive = 0usize;
    let mut step_idx = 0usize;

    let to_global_vec = |u_loc: &[f64]| -> Vec<f64> {
        let mut ug = vec![0.0f64; dof_count];
        for n in 0..node_count {
            let g3 = n * 3;
            let v = frames[n].to_global([u_loc[g3], u_loc[g3 + 1], u_loc[g3 + 2]]);
            ug[g3] = v[0]; ug[g3 + 1] = v[1]; ug[g3 + 2] = v[2];
        }
        ug
    };

    while lam_conv < target_lam - 1e-9 {
        let lam_try = (lam_conv + d_lam).min(target_lam);
        let mut u_loc = u_local_conv.clone();
        // Enforce scaled prescribed local displacements immediately at start of load increment
        for d in 0..dof_count {
            if fixed_mask[d] {
                u_loc[d] = lam_try * prescribed_local_unit[d];
            }
        }

        let mut f_ext_norm_sq = 0.0;
        for d in 0..dof_count {
            if !fixed_mask[d] {
                let fv = lam_try * f_ext_unit_local[d];
                f_ext_norm_sq += fv * fv;
            }
        }
        let f_ref = f_ext_norm_sq.sqrt().max(1.0);

        let mut converged = false;
        let mut iter_used = 0usize;
        let mut last_rel_res = 1.0f64;
        let mut trial_states_best = gp_states_conv.clone();
        let mut trial_stresses_best = last_gp_stresses.clone();
        let mut yielded_total = 0usize;

        for iter in 1..=max_iters {
            iter_used = iter;
            total_newton_iters += 1;
            let u_glob = to_global_vec(&u_loc);

            // Parallel Gauss-point radial return + consistent tangent assembly
            let elem_evals: Vec<_> = (0..elem_count)
                .into_par_iter()
                .map(|e| {
                    eval_element_nonlinear(
                        &caches[e],
                        &elem_conn[e * stride..(e + 1) * stride],
                        &u_glob,
                        &gp_states_conv[e],
                        e_mod,
                        nu,
                        sy0,
                        &config.hardening,
                    )
                })
                .collect();

            let mut f_int_glob = vec![0.0f64; dof_count];
            yielded_total = 0;
            for (e, (_, fe, st_next, sg_next, y_cnt)) in elem_evals.iter().enumerate() {
                let nodes = &elem_conn[e * stride..(e + 1) * stride];
                for a in 0..stride {
                    let g3 = nodes[a] as usize * 3;
                    f_int_glob[g3] += fe[a * 3];
                    f_int_glob[g3 + 1] += fe[a * 3 + 1];
                    f_int_glob[g3 + 2] += fe[a * 3 + 2];
                }
                trial_states_best[e].clone_from(st_next);
                trial_stresses_best[e].clone_from(sg_next);
                yielded_total += *y_cnt;
            }
            for &(na, nb, blk) in &elastic_blocks {
                let ga = na * 3; let gb = nb * 3;
                for r in 0..3 {
                    for c in 0..3 {
                        f_int_glob[ga + r] += blk[r][c] * u_glob[gb + c];
                    }
                }
            }

            // Compute residual R_local = lam_try * f_ext_local - f_int_local on free DOFs
            let mut r_loc = vec![0.0f64; dof_count];
            let mut res_norm_sq = 0.0;
            for n in 0..node_count {
                let g3 = n * 3;
                let fi_l = frames[n].to_local([f_int_glob[g3], f_int_glob[g3 + 1], f_int_glob[g3 + 2]]);
                for c in 0..3 {
                    let d = g3 + c;
                    if fixed_mask[d] {
                        r_loc[d] = 0.0;
                    } else {
                        let rv = lam_try * f_ext_unit_local[d] - fi_l[c];
                        r_loc[d] = rv;
                        res_norm_sq += rv * rv;
                    }
                }
            }

            let rel_res = res_norm_sq.sqrt() / f_ref;
            last_rel_res = rel_res;
            if rel_res <= rel_tol && iter > 1 {
                converged = true;
                break;
            }

            // Assemble global rotated symmetric lower-triangular tangent K_t
            let mut k_trips: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(elem_count * stride * stride * 5);
            for (e, (ke, _, _, _, _)) in elem_evals.iter().enumerate() {
                let nodes = &elem_conn[e * stride..(e + 1) * stride];
                let dim = stride * 3;
                for a in 0..stride {
                    let na = nodes[a] as usize;
                    for b in a..stride {
                        let nb = nodes[b] as usize;
                        let mut blk = [[0.0f64; 3]; 3];
                        for r in 0..3 {
                            for c in 0..3 {
                                blk[r][c] = ke[(a * 3 + r) * dim + (b * 3 + c)];
                            }
                        }
                        let rot = rotate_block_3x3(&blk, &frames[na], &frames[nb]);
                        for r in 0..3 {
                            let row = na * 3 + r;
                            if fixed_mask[row] { continue; }
                            for c in 0..3 {
                                let col = nb * 3 + c;
                                if fixed_mask[col] { continue; }
                                let v = rot[r][c];
                                if v.abs() <= 1e-24 { continue; }
                                if row >= col {
                                    k_trips.push(Triplet::new(row, col, v));
                                } else if a != b {
                                    k_trips.push(Triplet::new(col, row, v));
                                }
                            }
                        }
                    }
                }
            }
            for &(na, nb, blk) in &elastic_blocks {
                let rot = rotate_block_3x3(&blk, &frames[na], &frames[nb]);
                for r in 0..3 {
                    let row = na * 3 + r;
                    if fixed_mask[row] { continue; }
                    for c in 0..3 {
                        let col = nb * 3 + c;
                        if fixed_mask[col] || row < col { continue; }
                        if rot[r][c].abs() > 1e-24 { k_trips.push(Triplet::new(row, col, rot[r][c])); }
                    }
                }
            }
            for d in 0..dof_count {
                if fixed_mask[d] { k_trips.push(Triplet::new(d, d, 1.0)); }
            }

            let k_sp = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &k_trips)
                .map_err(|e| format!("Plasticity K_t build failed: {e:?}"))?;
            let rhs_col = Col::<f64>::from_fn(dof_count, |i| r_loc[i]);

            let du_col = match k_sp.sp_cholesky(Side::Lower) {
                Ok(llt) => llt.solve(&rhs_col),
                Err(_) => {
                    // Tangent lost positive definiteness (approaching limit-load plastic collapse) -> abort step for cutback
                    break;
                }
            };

            let mut du_norm_sq = 0.0_f64;
            let mut u_norm_sq = 0.0_f64;
            for d in 0..dof_count {
                if !fixed_mask[d] {
                    u_loc[d] += du_col[d];
                    du_norm_sq += du_col[d] * du_col[d];
                    u_norm_sq += u_loc[d] * u_loc[d];
                }
            }
            let rel_du = du_norm_sq.sqrt() / u_norm_sq.sqrt().max(1e-12);
            if rel_res <= rel_tol && rel_du <= 1e-6 {
                converged = true;
                break;
            }
        }

        if converged {
            step_idx += 1;
            lam_conv = lam_try;
            u_local_conv = u_loc;
            gp_states_conv = trial_states_best;
            last_gp_stresses = trial_stresses_best;
            cutbacks_consecutive = 0;

            if first_yield_lam.is_none() && yielded_total > 0 {
                first_yield_lam = Some(lam_conv);
            }

            let u_g = to_global_vec(&u_local_conv);
            let mut max_u = 0.0f64;
            for n in 0..node_count {
                max_u = max_u.max(norm3([u_g[n * 3], u_g[n * 3 + 1], u_g[n * 3 + 2]]));
            }
            let mut max_vm = 0.0f64;
            let mut max_p = 0.0f64;
            for e in 0..elem_count {
                for gp in 0..gp_per_elem {
                    max_vm = max_vm.max(von_mises_from_tensor(last_gp_stresses[e][gp]));
                    max_p = max_p.max(gp_states_conv[e][gp].peeq);
                }
            }
            load_curve.push(LoadStepPoint {
                step_index: step_idx,
                load_factor: lam_conv,
                max_disp_m: max_u,
                max_von_mises_pa: max_vm,
                max_peeq: max_p,
                yielded_gp_fraction: (yielded_total as f64) / ((elem_count * gp_per_elem) as f64),
                newton_iters: iter_used,
                final_residual_rel: last_rel_res,
            });
        } else {
            cutbacks_consecutive += 1;
            d_lam *= 0.5;
            if d_lam < min_d_lam || cutbacks_consecutive > max_cutbacks {
                collapse_detected = true;
                break;
            }
        }
    }

    // 4. Final nodal recovery: extrapolate GP stresses & PEEQ to nodes (exact Tet10 extrapolation)
    let u_final_glob = to_global_vec(&u_local_conv);
    let mut s_sum = vec![[0.0f64; 6]; node_count];
    let mut p_sum = vec![0.0f64; node_count];
    let mut w_sum = vec![0.0f64; node_count];

    for e in 0..elem_count {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        let w = caches[e].volume_m3.max(1e-24);
        if stride == 4 {
            for a in 0..4 {
                let n = nodes[a] as usize;
                w_sum[n] += w;
                p_sum[n] += gp_states_conv[e][0].peeq * w;
                for c in 0..6 { s_sum[n][c] += last_gp_stresses[e][0][c] * w; }
            }
        } else {
            let mut corner_s = [[0.0f64; 6]; 4];
            let mut corner_p = [0.0f64; 4];
            for corner in 0..4 {
                for gp in 0..4 {
                    let ew = if gp == corner { EXTRAP_A } else { EXTRAP_B };
                    corner_p[corner] += ew * gp_states_conv[e][gp].peeq;
                    for c in 0..6 { corner_s[corner][c] += ew * last_gp_stresses[e][gp][c]; }
                }
                corner_p[corner] = corner_p[corner].max(0.0);
                let n = nodes[corner] as usize;
                w_sum[n] += w;
                p_sum[n] += corner_p[corner] * w;
                for c in 0..6 { s_sum[n][c] += corner_s[corner][c] * w; }
            }
            for (mi, &(c0, c1)) in TET10_MIDSIDE_EDGES.iter().enumerate() {
                let n = nodes[4 + mi] as usize;
                w_sum[n] += w;
                p_sum[n] += 0.5 * (corner_p[c0] + corner_p[c1]) * w;
                for c in 0..6 { s_sum[n][c] += 0.5 * (corner_s[c0][c] + corner_s[c1][c]) * w; }
            }
        }
    }

    let mut nodal_disp_f32 = Vec::with_capacity(dof_count);
    let mut nodal_von_mises_f32 = Vec::with_capacity(node_count);
    let mut nodal_peeq_f32 = Vec::with_capacity(node_count);
    let mut nodal_triaxiality_f32 = Vec::with_capacity(node_count);
    let (mut max_u, mut max_vm, mut max_peeq, mut max_triax) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);

    for n in 0..node_count {
        let (ux, uy, uz) = (u_final_glob[n * 3], u_final_glob[n * 3 + 1], u_final_glob[n * 3 + 2]);
        nodal_disp_f32.extend_from_slice(&[ux as f32, uy as f32, uz as f32]);
        max_u = max_u.max(norm3([ux, uy, uz]));

        let inv = if w_sum[n] > 0.0 { 1.0 / w_sum[n] } else { 0.0 };
        let mut s = [0.0; 6];
        for c in 0..6 { s[c] = s_sum[n][c] * inv; }
        let vm = von_mises_from_tensor(s);
        let p_eq = (p_sum[n] * inv).max(0.0);
        let sm = (s[0] + s[1] + s[2]) / 3.0;
        let triax = if vm > 1e3 { sm / vm } else { 0.0 };

        max_vm = max_vm.max(vm);
        max_peeq = max_peeq.max(p_eq);
        if p_eq > 1e-5 { max_triax = max_triax.max(triax); }

        nodal_von_mises_f32.push(vm as f32);
        nodal_peeq_f32.push(p_eq as f32);
        nodal_triaxiality_f32.push(triax as f32);
    }

    let req_margin = config.asme_required_margin.unwrap_or(1.5);
    let asme_passes = lam_conv >= req_margin - 1e-4;

    Ok(PlasticitySolveOutput {
        dof_count,
        reached_target_load: lam_conv >= target_lam - 1e-6,
        collapse_detected,
        achieved_load_factor: lam_conv,
        first_yield_load_factor: first_yield_lam,
        max_displacement_m: max_u,
        max_von_mises_pa: max_vm,
        max_peeq,
        max_triaxiality: max_triax,
        asme_limit_load_passes: asme_passes,
        total_newton_iters,
        load_curve,
        nodal_disp_f32,
        nodal_von_mises_f32,
        nodal_peeq_f32,
        nodal_triaxiality_f32,
    })
}

/// Generates a curved axisymmetric Tet10 thick-walled cylinder sector (r in [r_i, r_o],
/// theta in [0, sector_deg], z in [0, height_m]) with exact symmetry sliding planes and inner pressure Tri6 face.
pub fn build_thick_cylinder_sector_tet10(
    r_inner: f64,
    r_outer: f64,
    height_m: f64,
    sector_deg: f64,
    nr: usize,
    nt: usize,
    nz: usize,
) -> (Vec<f64>, Vec<u32>, Vec<BoundaryConstraint>, Vec<u32>) {
    let nr = nr.max(2);
    let nt = nt.max(1);
    let nz = nz.max(1);
    let th_max = sector_deg.to_radians();

    let mut coords: Vec<f64> = Vec::new();
    let mut edge_mid = std::collections::HashMap::<(u32, u32), u32>::new();
    let mut node_r_idx = Vec::<usize>::new();
    let mut node_t_idx = Vec::<usize>::new();
    let mut node_z_idx = Vec::<usize>::new();

    for iz in 0..=nz {
        let z = height_m * (iz as f64) / (nz as f64);
        for it in 0..=nt {
            let th = th_max * (it as f64) / (nt as f64);
            for ir in 0..=nr {
                let r = r_inner + (r_outer - r_inner) * (ir as f64) / (nr as f64);
                coords.extend_from_slice(&[r * th.cos(), r * th.sin(), z]);
                node_r_idx.push(ir);
                node_t_idx.push(it);
                node_z_idx.push(iz);
            }
        }
    }

    let vid = |ir: usize, it: usize, iz: usize| -> u32 {
        ((iz * (nt + 1) + it) * (nr + 1) + ir) as u32
    };

    // Place midside nodes EXACTLY on cylindrical arc (r_mid, th_mid, z_mid) so curved Tet10 geometry is exact!
    let mut get_mid = |a: u32, b: u32, coords: &mut Vec<f64>| -> u32 {
        let key = if a < b { (a, b) } else { (b, a) };
        if let Some(&id) = edge_mid.get(&key) {
            return id;
        }
        let (ax, ay, az) = (coords[a as usize * 3], coords[a as usize * 3 + 1], coords[a as usize * 3 + 2]);
        let (bx, by, bz) = (coords[b as usize * 3], coords[b as usize * 3 + 1], coords[b as usize * 3 + 2]);
        let ra = ax.hypot(ay);
        let rb = bx.hypot(by);
        let ta = ay.atan2(ax);
        let tb = by.atan2(bx);
        let rm = 0.5 * (ra + rb);
        let tm = 0.5 * (ta + tb);
        let zm = 0.5 * (az + bz);
        let id = (coords.len() / 3) as u32;
        coords.extend_from_slice(&[rm * tm.cos(), rm * tm.sin(), zm]);
        edge_mid.insert(key, id);
        id
    };

    let mut conn: Vec<u32> = Vec::new();
    for iz in 0..nz {
        for it in 0..nt {
            for ir in 0..nr {
                let c000 = vid(ir, it, iz);
                let c100 = vid(ir + 1, it, iz);
                let c110 = vid(ir + 1, it + 1, iz);
                let c010 = vid(ir, it + 1, iz);
                let c001 = vid(ir, it, iz + 1);
                let c101 = vid(ir + 1, it, iz + 1);
                let c111 = vid(ir + 1, it + 1, iz + 1);
                let c011 = vid(ir, it + 1, iz + 1);

                // Standard 6-tet Kuhn decomposition of a hexahedron (positive Jacobian for +r, +theta, +z)
                let tets = [
                    [c000, c100, c110, c111],
                    [c000, c110, c010, c111],
                    [c000, c010, c011, c111],
                    [c000, c011, c001, c111],
                    [c000, c001, c101, c111],
                    [c000, c101, c100, c111],
                ];
                for [v0, v1, v2, v3] in tets {
                    let m01 = get_mid(v0, v1, &mut coords);
                    let m12 = get_mid(v1, v2, &mut coords);
                    let m20 = get_mid(v2, v0, &mut coords);
                    let m03 = get_mid(v0, v3, &mut coords);
                    let m23 = get_mid(v2, v3, &mut coords); // Gmsh node 8
                    let m13 = get_mid(v1, v3, &mut coords); // Gmsh node 9
                    conn.extend_from_slice(&[v0, v1, v2, v3, m01, m12, m20, m03, m23, m13]);
                }
            }
        }
    }

    // Collect all nodes (corner + midside) on symmetry planes: z=0, z=height, theta=0 (y=0), theta=th_max
    let n_total = coords.len() / 3;
    let mut z0_nodes = Vec::new();
    let mut z1_nodes = Vec::new();
    let mut t0_nodes = Vec::new();
    let mut t1_nodes = Vec::new();
    let (n_t1_x, n_t1_y) = (-th_max.sin(), th_max.cos());

    for n in 0..n_total {
        let (x, y, z) = (coords[n * 3], coords[n * 3 + 1], coords[n * 3 + 2]);
        if z.abs() < 1e-7 { z0_nodes.push(n as u32); }
        if (z - height_m).abs() < 1e-7 { z1_nodes.push(n as u32); }
        if y.abs() < 1e-7 { t0_nodes.push(n as u32); }
        if (x * n_t1_x + y * n_t1_y).abs() < 1e-7 { t1_nodes.push(n as u32); }
    }

    // Build outward-oriented Tri6 faces on the inner bore r = r_inner (outward normal points radially INWARD -r!)
    // Since pressure applies traction = -p * n_outward, an inward-pointing n_outward gives radially OUTWARD pressure!
    let mut inner_tris = Vec::new();
    for iz in 0..nz {
        for it in 0..nt {
            let a = vid(0, it, iz);
            let b = vid(0, it + 1, iz);
            let c = vid(0, it + 1, iz + 1);
            let d = vid(0, it, iz + 1);
            // Cross((d-a), (b-a)) = (+Z) x (+theta) = -r (points INTO bore, away from solid!)
            let mab = get_mid(a, b, &mut coords);
            let mbc = get_mid(b, c, &mut coords);
            let mca = get_mid(c, a, &mut coords);
            let mcd = get_mid(c, d, &mut coords);
            let mda = get_mid(d, a, &mut coords);
            inner_tris.extend_from_slice(&[a, c, b, mca, mbc, mab]);
            inner_tris.extend_from_slice(&[a, d, c, mda, mcd, mca]);
        }
    }

    let constraints = vec![
        BoundaryConstraint::SlidingPlane { node_indices: z0_nodes, normal: [0.0, 0.0, 1.0] },
        BoundaryConstraint::SlidingPlane { node_indices: z1_nodes, normal: [0.0, 0.0, 1.0] },
        BoundaryConstraint::SlidingPlane { node_indices: t0_nodes, normal: [0.0, 1.0, 0.0] },
        BoundaryConstraint::SlidingPlane { node_indices: t1_nodes, normal: [n_t1_x, n_t1_y, 0.0] },
    ];

    (coords, conn, constraints, inner_tris)
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ThickCylinderLimitConfig {
    pub inner_radius_m: f64,
    pub outer_radius_m: f64,
    pub youngs_modulus_pa: f64,
    pub poissons_ratio: f64,
    pub yield_strength_pa: f64,
    pub hardening: J2HardeningModel,
    /// Design operating pressure P_design (Pa); ASME Limit-Load checks collapse against required_margin * P_design
    pub design_pressure_pa: f64,
    pub target_load_factor: f64,
    pub num_load_steps: usize,
    pub radial_divisions: Option<usize>,
    pub asme_required_margin: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThickCylinderLimitResult {
    pub dof_count: usize,
    pub lame_initial_yield_mpa: f64,
    pub hill_plastic_collapse_mpa: f64,
    pub achieved_pressure_mpa: f64,
    pub achieved_load_factor: f64,
    pub first_yield_pressure_mpa: Option<f64>,
    pub max_radial_disp_mm: f64,
    pub max_peeq: f64,
    pub max_triaxiality: f64,
    pub collapse_detected: bool,
    pub asme_limit_load_passes: bool,
    pub total_newton_iters: usize,
    pub load_curve: Vec<LoadStepPoint>,
}

/// Runs the industry-standard Lamé-Hill thick-walled pressure vessel Tet10 elastoplastic limit-load benchmark.
pub fn run_thick_cylinder_limit_load(
    cfg: &ThickCylinderLimitConfig,
) -> Result<ThickCylinderLimitResult, String> {
    if cfg.outer_radius_m <= cfg.inner_radius_m || cfg.inner_radius_m <= 1e-4 {
        return Err("Thick cylinder requires outer_radius_m > inner_radius_m > 0.".into());
    }
    let nr = cfg.radial_divisions.unwrap_or(5).clamp(2, 12);
    let height_m = (cfg.outer_radius_m - cfg.inner_radius_m) * 0.4;
    let (coords, conn, constraints, inner_tris) =
        build_thick_cylinder_sector_tet10(cfg.inner_radius_m, cfg.outer_radius_m, height_m, 15.0, nr, 1, 1);

    let out = solve_j2_elastoplastic(
        &coords,
        &conn,
        &PlasticitySolveConfig {
            element_type: ElementType::Tet10,
            material: MaterialProps {
                youngs_modulus_pa: cfg.youngs_modulus_pa,
                poissons_ratio: cfg.poissons_ratio,
                density_kg_m3: 7850.0,
                yield_strength_pa: cfg.yield_strength_pa,
                strength_knockdown: None,
            },
            hardening: cfg.hardening,
            constraints,
            loads: vec![SurfaceOrBodyLoad::Pressure {
                surface_tris: inner_tris,
                nodes_per_tri: 6,
                pressure_pa: cfg.design_pressure_pa,
            }],
            target_load_factor: cfg.target_load_factor,
            num_load_steps: cfg.num_load_steps,
            max_newton_iters: Some(18),
            force_rel_tol: Some(1e-6),
            max_cutbacks: Some(6),
            asme_required_margin: cfg.asme_required_margin,
            num_threads: None,
        },
    )?;

    let k_ratio = cfg.outer_radius_m / cfg.inner_radius_m;
    let sy_mpa = cfg.yield_strength_pa / 1e6;
    // Exact plane-strain Von Mises Lamé initial yield & Hill full plastic collapse pressures:
    let lame_py = (sy_mpa / 3.0_f64.sqrt()) * (1.0 - 1.0 / (k_ratio * k_ratio));
    let hill_plim = (2.0 / 3.0_f64.sqrt()) * sy_mpa * k_ratio.ln();

    Ok(ThickCylinderLimitResult {
        dof_count: out.dof_count,
        lame_initial_yield_mpa: lame_py,
        hill_plastic_collapse_mpa: hill_plim,
        achieved_pressure_mpa: (out.achieved_load_factor * cfg.design_pressure_pa) / 1e6,
        achieved_load_factor: out.achieved_load_factor,
        first_yield_pressure_mpa: out.first_yield_load_factor.map(|l| (l * cfg.design_pressure_pa) / 1e6),
        max_radial_disp_mm: out.max_displacement_m * 1000.0,
        max_peeq: out.max_peeq,
        max_triaxiality: out.max_triaxiality,
        collapse_detected: out.collapse_detected,
        asme_limit_load_passes: out.asme_limit_load_passes,
        total_newton_iters: out.total_newton_iters,
        load_curve: out.load_curve,
    })
}
