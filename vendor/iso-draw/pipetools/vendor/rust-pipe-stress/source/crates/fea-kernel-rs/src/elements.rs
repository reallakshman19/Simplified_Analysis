use crate::types::{ElementType, MaterialProps};

#[derive(Debug, Clone, Copy)]
pub struct ElasticConstants {
    pub c11: f64, // lambda + 2*mu
    pub c12: f64, // lambda
    pub mu: f64,  // shear modulus G
}

impl ElasticConstants {
    pub fn from_material(m: &MaterialProps) -> Result<Self, String> {
        if !m.youngs_modulus_pa.is_finite() || m.youngs_modulus_pa <= 0.0 {
            return Err("Young's modulus must be finite and positive.".into());
        }
        if !m.poissons_ratio.is_finite() || m.poissons_ratio <= -0.99 || m.poissons_ratio >= 0.495 {
            return Err("Poisson's ratio must be in (-0.99, 0.495) for compressible elasticity.".into());
        }
        let mu = m.youngs_modulus_pa / (2.0 * (1.0 + m.poissons_ratio));
        let lambda = (m.youngs_modulus_pa * m.poissons_ratio)
            / ((1.0 + m.poissons_ratio) * (1.0 - 2.0 * m.poissons_ratio));
        Ok(Self {
            c11: lambda + 2.0 * mu,
            c12: lambda,
            mu,
        })
    }
}

const ALPHA: f64 = 0.5854101966249685; // (5 + 3*sqrt(5)) / 20
const BETA: f64 = 0.1381966011250105;  // (5 - sqrt(5)) / 20
const TET_GAUSS_4: [[f64; 4]; 4] = [
    [BETA, BETA, BETA, 1.0 / 24.0],
    [ALPHA, BETA, BETA, 1.0 / 24.0],
    [BETA, ALPHA, BETA, 1.0 / 24.0],
    [BETA, BETA, ALPHA, 1.0 / 24.0],
];

const EXTRAP_A: f64 = 1.9270509831248422;  // (1 + 3*sqrt(5)) / 4
const EXTRAP_B: f64 = -0.30901699437494745; // (1 - sqrt(5)) / 4

const TET10_MIDSIDE_EDGES: [(usize, usize); 6] = [
    (0, 1), // node 4
    (1, 2), // node 5
    (2, 0), // node 6
    (0, 3), // node 7
    (2, 3), // node 8 (Gmsh ordering)
    (1, 3), // node 9 (Gmsh ordering)
];

#[inline]
fn eval_tet10_ref(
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
    d_xi[0] = d0;
    d_eta[0] = d0;
    d_zeta[0] = d0;
    d_xi[1] = 4.0 * l1 - 1.0;
    d_eta[1] = 0.0;
    d_zeta[1] = 0.0;
    d_xi[2] = 0.0;
    d_eta[2] = 4.0 * l2 - 1.0;
    d_zeta[2] = 0.0;
    d_xi[3] = 0.0;
    d_eta[3] = 0.0;
    d_zeta[3] = 4.0 * l3 - 1.0;
    d_xi[4] = 4.0 * (l0 - l1);
    d_eta[4] = -4.0 * l1;
    d_zeta[4] = -4.0 * l1;
    d_xi[5] = 4.0 * l2;
    d_eta[5] = 4.0 * l1;
    d_zeta[5] = 0.0;
    d_xi[6] = -4.0 * l2;
    d_eta[6] = 4.0 * (l0 - l2);
    d_zeta[6] = -4.0 * l2;
    d_xi[7] = -4.0 * l3;
    d_eta[7] = -4.0 * l3;
    d_zeta[7] = 4.0 * (l0 - l3);
    d_xi[8] = 0.0;
    d_eta[8] = 4.0 * l3;
    d_zeta[8] = 4.0 * l2;
    d_xi[9] = 4.0 * l3;
    d_eta[9] = 0.0;
    d_zeta[9] = 4.0 * l1;
}

#[inline]
fn invert_3x3(j: &[f64; 9], inv: &mut [f64; 9]) -> f64 {
    let (a, b, c) = (j[0], j[1], j[2]);
    let (d, e, f) = (j[3], j[4], j[5]);
    let (g, h, i) = (j[6], j[7], j[8]);

    let c00 = e * i - f * h;
    let c01 = -(d * i - f * g);
    let c02 = d * h - e * g;
    let det = a * c00 + b * c01 + c * c02;
    if det.abs() < 1e-24 {
        return 0.0;
    }
    let id = 1.0 / det;

    inv[0] = c00 * id;
    inv[1] = -(b * i - c * h) * id;
    inv[2] = (b * f - c * e) * id;
    inv[3] = c01 * id;
    inv[4] = (a * i - c * g) * id;
    inv[5] = -(a * f - c * d) * id;
    inv[6] = c02 * id;
    inv[7] = -(a * h - b * g) * id;
    inv[8] = (a * e - b * d) * id;
    det
}

#[inline]
fn accumulate_btdb(
    dnx: &[f64],
    dny: &[f64],
    dnz: &[f64],
    n_nodes: usize,
    weight: f64,
    ec: &ElasticConstants,
    ke: &mut [f64],
) {
    let dim = n_nodes * 3;
    for a in 0..n_nodes {
        let (bx, by, bz) = (dnx[a], dny[a], dnz[a]);
        let ra = a * 3;
        for b in a..n_nodes {
            let (gx, gy, gz) = (dnx[b], dny[b], dnz[b]);
            let cb = b * 3;

            let k00 = weight * (ec.c11 * bx * gx + ec.mu * (by * gy + bz * gz));
            let k01 = weight * (ec.c12 * bx * gy + ec.mu * by * gx);
            let k02 = weight * (ec.c12 * bx * gz + ec.mu * bz * gx);

            let k10 = weight * (ec.c12 * by * gx + ec.mu * bx * gy);
            let k11 = weight * (ec.c11 * by * gy + ec.mu * (bx * gx + bz * gz));
            let k12 = weight * (ec.c12 * by * gz + ec.mu * bz * gy);

            let k20 = weight * (ec.c12 * bz * gx + ec.mu * bx * gz);
            let k21 = weight * (ec.c12 * bz * gy + ec.mu * by * gz);
            let k22 = weight * (ec.c11 * bz * gz + ec.mu * (bx * gx + by * gy));

            ke[(ra + 0) * dim + (cb + 0)] += k00;
            ke[(ra + 0) * dim + (cb + 1)] += k01;
            ke[(ra + 0) * dim + (cb + 2)] += k02;
            ke[(ra + 1) * dim + (cb + 0)] += k10;
            ke[(ra + 1) * dim + (cb + 1)] += k11;
            ke[(ra + 1) * dim + (cb + 2)] += k12;
            ke[(ra + 2) * dim + (cb + 0)] += k20;
            ke[(ra + 2) * dim + (cb + 1)] += k21;
            ke[(ra + 2) * dim + (cb + 2)] += k22;

            if a != b {
                ke[(cb + 0) * dim + (ra + 0)] += k00;
                ke[(cb + 1) * dim + (ra + 0)] += k01;
                ke[(cb + 2) * dim + (ra + 0)] += k02;
                ke[(cb + 0) * dim + (ra + 1)] += k10;
                ke[(cb + 1) * dim + (ra + 1)] += k11;
                ke[(cb + 2) * dim + (ra + 1)] += k12;
                ke[(cb + 0) * dim + (ra + 2)] += k20;
                ke[(cb + 1) * dim + (ra + 2)] += k21;
                ke[(cb + 2) * dim + (ra + 2)] += k22;
            }
        }
    }
}

pub struct ElementAssemblyData {
    pub ke: Vec<f64>,
    pub fe_gravity: Vec<f64>,
    pub volume_m3: f64,
}

pub fn compute_element_stiffness(
    coords: &[f64],
    elem_nodes: &[u32],
    elem_type: ElementType,
    ec: &ElasticConstants,
    gravity_accel: Option<[f64; 3]>,
    density: f64,
) -> Result<ElementAssemblyData, String> {
    let n_nodes = match elem_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    let dim = n_nodes * 3;
    let mut ke = vec![0.0; dim * dim];
    let mut fe_gravity = vec![0.0; dim];
    let mut j = [0.0; 9];
    let mut inv_j = [0.0; 9];

    match elem_type {
        ElementType::Tet4 => {
            let i0 = elem_nodes[0] as usize * 3;
            let i1 = elem_nodes[1] as usize * 3;
            let i2 = elem_nodes[2] as usize * 3;
            let i3 = elem_nodes[3] as usize * 3;

            j[0] = coords[i1] - coords[i0];
            j[1] = coords[i2] - coords[i0];
            j[2] = coords[i3] - coords[i0];
            j[3] = coords[i1 + 1] - coords[i0 + 1];
            j[4] = coords[i2 + 1] - coords[i0 + 1];
            j[5] = coords[i3 + 1] - coords[i0 + 1];
            j[6] = coords[i1 + 2] - coords[i0 + 2];
            j[7] = coords[i2 + 2] - coords[i0 + 2];
            j[8] = coords[i3 + 2] - coords[i0 + 2];

            let det = invert_3x3(&j, &mut inv_j);
            if det <= 1e-24 {
                return Err(format!("Inverted or degenerate Tet4 element (detJ={det:.3e})."));
            }
            let vol = det / 6.0;
            let dnx = [-(inv_j[0] + inv_j[3] + inv_j[6]), inv_j[0], inv_j[3], inv_j[6]];
            let dny = [-(inv_j[1] + inv_j[4] + inv_j[7]), inv_j[1], inv_j[4], inv_j[7]];
            let dnz = [-(inv_j[2] + inv_j[5] + inv_j[8]), inv_j[2], inv_j[5], inv_j[8]];

            accumulate_btdb(&dnx, &dny, &dnz, 4, vol, ec, &mut ke);

            if let Some(g) = gravity_accel {
                let scale = density * vol * 0.25;
                for a in 0..4 {
                    fe_gravity[a * 3] = scale * g[0];
                    fe_gravity[a * 3 + 1] = scale * g[1];
                    fe_gravity[a * 3 + 2] = scale * g[2];
                }
            }
            Ok(ElementAssemblyData {
                ke,
                fe_gravity,
                volume_m3: vol,
            })
        }
        ElementType::Tet10 => {
            let mut n = [0.0; 10];
            let mut d_xi = [0.0; 10];
            let mut d_eta = [0.0; 10];
            let mut d_zeta = [0.0; 10];
            let mut dnx = [0.0; 10];
            let mut dny = [0.0; 10];
            let mut dnz = [0.0; 10];
            let mut vol = 0.0;

            for &[xi, eta, zeta, wq] in &TET_GAUSS_4 {
                eval_tet10_ref(xi, eta, zeta, &mut n, &mut d_xi, &mut d_eta, &mut d_zeta);
                j = [0.0; 9];
                for a in 0..10 {
                    let idx = elem_nodes[a] as usize * 3;
                    let (px, py, pz) = (coords[idx], coords[idx + 1], coords[idx + 2]);
                    j[0] += px * d_xi[a];
                    j[1] += px * d_eta[a];
                    j[2] += px * d_zeta[a];
                    j[3] += py * d_xi[a];
                    j[4] += py * d_eta[a];
                    j[5] += py * d_zeta[a];
                    j[6] += pz * d_xi[a];
                    j[7] += pz * d_eta[a];
                    j[8] += pz * d_zeta[a];
                }
                let det = invert_3x3(&j, &mut inv_j);
                if det <= 1e-24 {
                    return Err(format!("Inverted Tet10 Gauss point (detJ={det:.3e})."));
                }
                let weight = wq * det;
                vol += weight;

                for a in 0..10 {
                    dnx[a] = inv_j[0] * d_xi[a] + inv_j[3] * d_eta[a] + inv_j[6] * d_zeta[a];
                    dny[a] = inv_j[1] * d_xi[a] + inv_j[4] * d_eta[a] + inv_j[7] * d_zeta[a];
                    dnz[a] = inv_j[2] * d_xi[a] + inv_j[5] * d_eta[a] + inv_j[8] * d_zeta[a];
                }

                accumulate_btdb(&dnx, &dny, &dnz, 10, weight, ec, &mut ke);

                if let Some(g) = gravity_accel {
                    let scale = density * weight;
                    for a in 0..10 {
                        let na = scale * n[a];
                        fe_gravity[a * 3] += na * g[0];
                        fe_gravity[a * 3 + 1] += na * g[1];
                        fe_gravity[a * 3 + 2] += na * g[2];
                    }
                }
            }
            Ok(ElementAssemblyData {
                ke,
                fe_gravity,
                volume_m3: vol,
            })
        }
    }
}

/// Computes consistent element thermal load f_th = (c11 + 2*c12) * alpha * integral(dT * grad(N) dV)
/// using exact 1-pt (Tet4) or 4-pt Gauss (Tet10) quadrature.
pub fn compute_element_thermal_force(
    coords: &[f64],
    elem_nodes: &[u32],
    elem_type: ElementType,
    ec: &ElasticConstants,
    alpha: f64,
    t_ref: f64,
    nodal_temps: &[f64],
) -> Vec<f64> {
    let n_nodes = match elem_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    let mut fe_th = vec![0.0; n_nodes * 3];
    let beta_th = (ec.c11 + 2.0 * ec.c12) * alpha;
    let mut j = [0.0; 9];
    let mut inv_j = [0.0; 9];

    match elem_type {
        ElementType::Tet4 => {
            let (i0, i1, i2, i3) = (
                elem_nodes[0] as usize * 3,
                elem_nodes[1] as usize * 3,
                elem_nodes[2] as usize * 3,
                elem_nodes[3] as usize * 3,
            );
            j[0] = coords[i1] - coords[i0];
            j[1] = coords[i2] - coords[i0];
            j[2] = coords[i3] - coords[i0];
            j[3] = coords[i1 + 1] - coords[i0 + 1];
            j[4] = coords[i2 + 1] - coords[i0 + 1];
            j[5] = coords[i3 + 1] - coords[i0 + 1];
            j[6] = coords[i1 + 2] - coords[i0 + 2];
            j[7] = coords[i2 + 2] - coords[i0 + 2];
            j[8] = coords[i3 + 2] - coords[i0 + 2];
            let vol = invert_3x3(&j, &mut inv_j) / 6.0;
            let dt_avg =
                0.25 * (0..4).map(|a| nodal_temps[elem_nodes[a] as usize] - t_ref).sum::<f64>();
            let dnx = [-(inv_j[0] + inv_j[3] + inv_j[6]), inv_j[0], inv_j[3], inv_j[6]];
            let dny = [-(inv_j[1] + inv_j[4] + inv_j[7]), inv_j[1], inv_j[4], inv_j[7]];
            let dnz = [-(inv_j[2] + inv_j[5] + inv_j[8]), inv_j[2], inv_j[5], inv_j[8]];
            let scale = beta_th * dt_avg * vol;
            for a in 0..4 {
                fe_th[a * 3] = scale * dnx[a];
                fe_th[a * 3 + 1] = scale * dny[a];
                fe_th[a * 3 + 2] = scale * dnz[a];
            }
        }
        ElementType::Tet10 => {
            let (mut n, mut d_xi, mut d_eta, mut d_zeta) =
                ([0.0; 10], [0.0; 10], [0.0; 10], [0.0; 10]);
            for &[xi, eta, zeta, wq] in &TET_GAUSS_4 {
                eval_tet10_ref(xi, eta, zeta, &mut n, &mut d_xi, &mut d_eta, &mut d_zeta);
                j = [0.0; 9];
                let mut dt_gp = 0.0;
                for a in 0..10 {
                    let ni = elem_nodes[a] as usize;
                    dt_gp += n[a] * (nodal_temps[ni] - t_ref);
                    let idx = ni * 3;
                    j[0] += coords[idx] * d_xi[a];
                    j[1] += coords[idx] * d_eta[a];
                    j[2] += coords[idx] * d_zeta[a];
                    j[3] += coords[idx + 1] * d_xi[a];
                    j[4] += coords[idx + 1] * d_eta[a];
                    j[5] += coords[idx + 1] * d_zeta[a];
                    j[6] += coords[idx + 2] * d_xi[a];
                    j[7] += coords[idx + 2] * d_eta[a];
                    j[8] += coords[idx + 2] * d_zeta[a];
                }
                let det = invert_3x3(&j, &mut inv_j);
                let scale = beta_th * dt_gp * wq * det;
                for a in 0..10 {
                    fe_th[a * 3] +=
                        scale * (inv_j[0] * d_xi[a] + inv_j[3] * d_eta[a] + inv_j[6] * d_zeta[a]);
                    fe_th[a * 3 + 1] +=
                        scale * (inv_j[1] * d_xi[a] + inv_j[4] * d_eta[a] + inv_j[7] * d_zeta[a]);
                    fe_th[a * 3 + 2] +=
                        scale * (inv_j[2] * d_xi[a] + inv_j[5] * d_eta[a] + inv_j[8] * d_zeta[a]);
                }
            }
        }
    }
    fe_th
}

#[inline]
fn stress_from_gradients(
    dnx: &[f64],
    dny: &[f64],
    dnz: &[f64],
    ue: &[f64],
    n_nodes: usize,
    ec: &ElasticConstants,
) -> [f64; 6] {
    let (mut exx, mut eyy, mut ezz, mut gxy, mut gyz, mut gzx) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    for a in 0..n_nodes {
        let (ux, uy, uz) = (ue[a * 3], ue[a * 3 + 1], ue[a * 3 + 2]);
        exx += dnx[a] * ux;
        eyy += dny[a] * uy;
        ezz += dnz[a] * uz;
        gxy += dny[a] * ux + dnx[a] * uy;
        gyz += dnz[a] * uy + dny[a] * uz;
        gzx += dnx[a] * uz + dnz[a] * ux;
    }
    let sxx = ec.c11 * exx + ec.c12 * (eyy + ezz);
    let syy = ec.c11 * eyy + ec.c12 * (exx + ezz);
    let szz = ec.c11 * ezz + ec.c12 * (exx + eyy);
    let txy = ec.mu * gxy;
    let tyz = ec.mu * gyz;
    let tzx = ec.mu * gzx;
    [sxx, syy, szz, txy, tyz, tzx]
}

pub struct ElementRecovery {
    /// Extrapolated 6-component Cauchy stress [sxx, syy, szz, txy, tyz, tzx] at each element node
    pub nodal_stresses: Vec<[f64; 6]>,
    /// Exact internal force vector f_int = Ke * u_e in global coordinates
    pub internal_forces: Vec<f64>,
    pub volume_m3: f64,
}

pub fn recover_element_stresses_and_forces(
    coords: &[f64],
    elem_nodes: &[u32],
    elem_type: ElementType,
    ec: &ElasticConstants,
    u_global: &[f64],
    ke: &[f64],
) -> ElementRecovery {
    let n_nodes = match elem_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    let dim = n_nodes * 3;
    let mut ue = vec![0.0; dim];
    for a in 0..n_nodes {
        let g = elem_nodes[a] as usize * 3;
        ue[a * 3] = u_global[g];
        ue[a * 3 + 1] = u_global[g + 1];
        ue[a * 3 + 2] = u_global[g + 2];
    }

    let mut internal_forces = vec![0.0; dim];
    for r in 0..dim {
        let row = &ke[r * dim..(r + 1) * dim];
        let mut s = 0.0;
        for c in 0..dim {
            s += row[c] * ue[c];
        }
        internal_forces[r] = s;
    }

    let mut j = [0.0; 9];
    let mut inv_j = [0.0; 9];

    match elem_type {
        ElementType::Tet4 => {
            let i0 = elem_nodes[0] as usize * 3;
            let i1 = elem_nodes[1] as usize * 3;
            let i2 = elem_nodes[2] as usize * 3;
            let i3 = elem_nodes[3] as usize * 3;
            j[0] = coords[i1] - coords[i0];
            j[1] = coords[i2] - coords[i0];
            j[2] = coords[i3] - coords[i0];
            j[3] = coords[i1 + 1] - coords[i0 + 1];
            j[4] = coords[i2 + 1] - coords[i0 + 1];
            j[5] = coords[i3 + 1] - coords[i0 + 1];
            j[6] = coords[i1 + 2] - coords[i0 + 2];
            j[7] = coords[i2 + 2] - coords[i0 + 2];
            j[8] = coords[i3 + 2] - coords[i0 + 2];
            let vol = (invert_3x3(&j, &mut inv_j) / 6.0).max(0.0);
            let dnx = [-(inv_j[0] + inv_j[3] + inv_j[6]), inv_j[0], inv_j[3], inv_j[6]];
            let dny = [-(inv_j[1] + inv_j[4] + inv_j[7]), inv_j[1], inv_j[4], inv_j[7]];
            let dnz = [-(inv_j[2] + inv_j[5] + inv_j[8]), inv_j[2], inv_j[5], inv_j[8]];
            let sig = stress_from_gradients(&dnx, &dny, &dnz, &ue, 4, ec);
            ElementRecovery {
                nodal_stresses: vec![sig; 4],
                internal_forces,
                volume_m3: vol,
            }
        }
        ElementType::Tet10 => {
            let mut n = [0.0; 10];
            let mut d_xi = [0.0; 10];
            let mut d_eta = [0.0; 10];
            let mut d_zeta = [0.0; 10];
            let mut dnx = [0.0; 10];
            let mut dny = [0.0; 10];
            let mut dnz = [0.0; 10];

            let mut gp_stress = [[0.0; 6]; 4];
            let mut vol = 0.0;

            for (gp_idx, &[xi, eta, zeta, wq]) in TET_GAUSS_4.iter().enumerate() {
                eval_tet10_ref(xi, eta, zeta, &mut n, &mut d_xi, &mut d_eta, &mut d_zeta);
                j = [0.0; 9];
                for a in 0..10 {
                    let idx = elem_nodes[a] as usize * 3;
                    let (px, py, pz) = (coords[idx], coords[idx + 1], coords[idx + 2]);
                    j[0] += px * d_xi[a];
                    j[1] += px * d_eta[a];
                    j[2] += px * d_zeta[a];
                    j[3] += py * d_xi[a];
                    j[4] += py * d_eta[a];
                    j[5] += py * d_zeta[a];
                    j[6] += pz * d_xi[a];
                    j[7] += pz * d_eta[a];
                    j[8] += pz * d_zeta[a];
                }
                let det = invert_3x3(&j, &mut inv_j);
                vol += (wq * det).max(0.0);
                for a in 0..10 {
                    dnx[a] = inv_j[0] * d_xi[a] + inv_j[3] * d_eta[a] + inv_j[6] * d_zeta[a];
                    dny[a] = inv_j[1] * d_xi[a] + inv_j[4] * d_eta[a] + inv_j[7] * d_zeta[a];
                    dnz[a] = inv_j[2] * d_xi[a] + inv_j[5] * d_eta[a] + inv_j[8] * d_zeta[a];
                }
                gp_stress[gp_idx] = stress_from_gradients(&dnx, &dny, &dnz, &ue, 10, ec);
            }

            let mut nodal_stresses = vec![[0.0; 6]; 10];
            for comp in 0..6 {
                let sum_gp = gp_stress[0][comp]
                    + gp_stress[1][comp]
                    + gp_stress[2][comp]
                    + gp_stress[3][comp];
                for c in 0..4 {
                    nodal_stresses[c][comp] =
                        EXTRAP_A * gp_stress[c][comp] + EXTRAP_B * (sum_gp - gp_stress[c][comp]);
                }
                for (m_idx, &(a, b)) in TET10_MIDSIDE_EDGES.iter().enumerate() {
                    nodal_stresses[4 + m_idx][comp] =
                        0.5 * (nodal_stresses[a][comp] + nodal_stresses[b][comp]);
                }
            }

            ElementRecovery {
                nodal_stresses,
                internal_forces,
                volume_m3: vol,
            }
        }
    }
}
