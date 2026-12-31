use crate::frames::{cross3, dot3, norm3, normalize3};
use crate::tee_shell_mesh::{generate_conformal_pipe_tee_mesh, TeeShellMesh, TeeShellMeshConfig};
use faer::linalg::solvers::Solve;
use faer::sparse::{SparseColMat, Triplet};
use faer::{Col, Mat, Side};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

const GP2: [f64; 2] = [-0.5773502691896258, 0.5773502691896258];

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ShellSupport {
    pub node_index: usize,
    /// 6-DOF mask [ux, uy, uz, rx, ry, rz]
    pub fixed_dofs: [bool; 6],
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ShellNodalLoad {
    pub node_index: usize,
    /// Global 6-DOF load [Fx, Fy, Fz, Mx, My, Mz] in (N, N*m)
    pub load_6dof: [f64; 6],
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ShellStaticConfig {
    pub node_coords: Vec<f64>,
    pub quad_conn: Vec<u32>,
    /// Uniform fallback thickness (m) when elem_thickness_m is None
    pub thickness_m: f64,
    /// Optional per-quad wall thickness (m) for header/pad/branch assemblies
    #[serde(default)]
    pub elem_thickness_m: Option<Vec<f64>>,
    pub youngs_modulus_pa: f64,
    pub poissons_ratio: f64,
    pub density_kg_m3: f64,
    pub supports: Vec<ShellSupport>,
    /// Uniform internal pressure (Pa, acts along outward quad normal +e3)
    #[serde(default)]
    pub uniform_pressure_pa: f64,
    /// Optional gravity acceleration [gx, gy, gz] in m/s^2
    #[serde(default)]
    pub gravity_m_s2: Option<[f64; 3]>,
    /// Optional discrete nodal forces/moments (e.g., branch nozzle loads or end-cap thrust)
    #[serde(default)]
    pub nodal_loads: Vec<ShellNodalLoad>,
}

#[derive(Debug, Clone)]
pub struct ShellStaticOutput {
    pub dof_count: usize,
    pub max_disp_m: f64,
    pub max_von_mises_pa: f64,
    pub max_membrane_vm_pa: f64,
    pub max_bending_vm_pa: f64,
    /// Nodal translational displacements [ux, uy, uz, ...] in meters (len = node_count * 3)
    pub nodal_disp_f32: Vec<f32>,
    /// Full 6-DOF global displacement vector (len = node_count * 6)
    pub full_disp_f64: Vec<f64>,
    /// Nodal governing surface Von Mises stress max(top, bottom) in Pa (len = node_count)
    pub nodal_von_mises_f32: Vec<f32>,
    /// Nodal membrane Von Mises stress in Pa (len = node_count)
    pub nodal_membrane_vm_f32: Vec<f32>,
    /// Nodal bending Von Mises stress in Pa (len = node_count)
    pub nodal_bending_vm_f32: Vec<f32>,
    /// Nodal max principal surface stress in Pa (len = node_count)
    pub nodal_max_principal_f32: Vec<f32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ShellModalConfig {
    pub node_coords: Vec<f64>,
    pub quad_conn: Vec<u32>,
    pub thickness_m: f64,
    #[serde(default)]
    pub elem_thickness_m: Option<Vec<f64>>,
    pub youngs_modulus_pa: f64,
    pub poissons_ratio: f64,
    pub density_kg_m3: f64,
    pub supports: Vec<ShellSupport>,
    pub num_modes: usize,
    /// Target shift frequency (Hz). When > 0, uses exact indefinite sparse LU on (K - sigma*M)
    /// to extract the `num_modes` eigenpairs closest to `shift_freq_hz`!
    pub shift_freq_hz: Option<f64>,
    pub max_iterations: Option<usize>,
    pub rel_tol: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ShellModeSummary {
    pub mode_index: usize,
    pub frequency_hz: f64,
    pub omega_rad_s: f64,
    /// Exact Rayleigh-Ritz eigenpair residual ||K*phi - w^2*M*phi|| / (||K*phi|| + w^2*||M*phi||)
    pub residual_norm: f64,
}

#[derive(Debug, Clone)]
pub struct ShellModalOutput {
    pub dof_count: usize,
    pub total_mass_kg: f64,
    pub converged: bool,
    pub modes: Vec<ShellModeSummary>,
    /// Flattened global mode shapes (6 DOFs/node) for all extracted modes
    pub mode_shapes_f32: Vec<f32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ShellModalBandConfig {
    pub base: ShellModalConfig,
    pub freq_min_hz: f64,
    pub freq_max_hz: f64,
    pub modes_per_shift: Option<usize>,
    pub num_shifts: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeeWeldHotspotAngle {
    pub angle_deg: f64,
    pub header_04t_mpa: f64,
    pub header_10t_mpa: f64,
    pub header_hotspot_mpa: f64,
    pub branch_04t_mpa: f64,
    pub branch_10t_mpa: f64,
    pub branch_hotspot_mpa: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeePressureSubmodelResult {
    pub node_count: usize,
    pub quad_count: usize,
    pub dof_count: usize,
    pub barlow_hoop_mpa: f64,
    pub max_disp_mm: f64,
    pub max_von_mises_mpa: f64,
    pub max_header_hotspot_mpa: f64,
    pub max_branch_hotspot_mpa: f64,
    pub governing_scf: f64,
    pub saddle_hotspot_mpa: f64,
    pub crotch_hotspot_mpa: f64,
    pub polar_hotspots: Vec<TeeWeldHotspotAngle>,
    pub node_coords_f32: Vec<f32>,
    pub quad_conn_u32: Vec<u32>,
    pub nodal_disp_f32: Vec<f32>,
    pub nodal_von_mises_f32: Vec<f32>,
    pub elem_region: Vec<u8>,
    pub weld_toe_ring: Vec<u32>,
}

fn quad_local_frame(p: &[[f64; 3]; 4]) -> Result<([[f64; 3]; 3], [[f64; 2]; 4]), String> {
    let d1 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    let d2 = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]];
    let e3 = normalize3(cross3(d1, d2))?;
    let e1_raw = [
        p[1][0] - p[0][0] + p[2][0] - p[3][0],
        p[1][1] - p[0][1] + p[2][1] - p[3][1],
        p[1][2] - p[0][2] + p[2][2] - p[3][2],
    ];
    let proj = dot3(e1_raw, e3);
    let e1 = normalize3([e1_raw[0] - proj * e3[0], e1_raw[1] - proj * e3[1], e1_raw[2] - proj * e3[2]])?;
    let e2 = cross3(e3, e1);

    let center = [
        0.25 * (p[0][0] + p[1][0] + p[2][0] + p[3][0]),
        0.25 * (p[0][1] + p[1][1] + p[2][1] + p[3][1]),
        0.25 * (p[0][2] + p[1][2] + p[2][2] + p[3][2]),
    ];
    let mut xy = [[0.0f64; 2]; 4];
    for i in 0..4 {
        let rel = [p[i][0] - center[0], p[i][1] - center[1], p[i][2] - center[2]];
        xy[i][0] = dot3(rel, e1);
        xy[i][1] = dot3(rel, e2);
    }
    Ok(([e1, e2, e3], xy))
}

#[inline]
fn eval_q4(r: f64, s: f64) -> ([f64; 4], [f64; 4], [f64; 4]) {
    let n = [
        0.25 * (1.0 - r) * (1.0 - s),
        0.25 * (1.0 + r) * (1.0 - s),
        0.25 * (1.0 + r) * (1.0 + s),
        0.25 * (1.0 - r) * (1.0 + s),
    ];
    let dr = [-0.25 * (1.0 - s), 0.25 * (1.0 - s), 0.25 * (1.0 + s), -0.25 * (1.0 + s)];
    let ds = [-0.25 * (1.0 - r), -0.25 * (1.0 + r), 0.25 * (1.0 + r), 0.25 * (1.0 - r)];
    (n, dr, ds)
}

#[inline]
fn jac_2d(xy: &[[f64; 2]; 4], dr: &[f64; 4], ds: &[f64; 4]) -> ([f64; 4], [f64; 4], f64) {
    let (mut j00, mut j01, mut j10, mut j11) = (0.0, 0.0, 0.0, 0.0);
    for a in 0..4 {
        j00 += dr[a] * xy[a][0];
        j01 += dr[a] * xy[a][1];
        j10 += ds[a] * xy[a][0];
        j11 += ds[a] * xy[a][1];
    }
    let det = j00 * j11 - j01 * j10;
    let inv = if det.abs() > 1e-24 { 1.0 / det } else { 0.0 };
    ([j00, j01, j10, j11], [j11 * inv, -j01 * inv, -j10 * inv, j00 * inv], det)
}

#[inline]
fn vm_2d(sxx: f64, syy: f64, txy: f64) -> f64 {
    (sxx * sxx - sxx * syy + syy * syy + 3.0 * txy * txy).max(0.0).sqrt()
}

#[inline]
fn max_principal_2d(sxx: f64, syy: f64, txy: f64) -> f64 {
    let avg = 0.5 * (sxx + syy);
    let rad = (0.5 * (sxx - syy)).hypot(txy);
    avg + rad
}

/// Computes global 24x24 MITC4 shell stiffness, consistent mass, element area, and outward normal.
pub fn compute_mitc4_element_km(
    p: &[[f64; 3]; 4],
    t: f64,
    e_mod: f64,
    nu: f64,
    rho: f64,
) -> Result<([[f64; 24]; 24], [[f64; 24]; 24], f64, [f64; 3]), String> {
    let (r3, xy) = quad_local_frame(p)?;
    let d_coeff = e_mod / (1.0 - nu * nu);
    let dm = [
        [d_coeff * t, d_coeff * nu * t, 0.0],
        [d_coeff * nu * t, d_coeff * t, 0.0],
        [0.0, 0.0, d_coeff * 0.5 * (1.0 - nu) * t],
    ];
    let t3_12 = t * t * t / 12.0;
    let db = [
        [d_coeff * t3_12, d_coeff * nu * t3_12, 0.0],
        [d_coeff * nu * t3_12, d_coeff * t3_12, 0.0],
        [0.0, 0.0, d_coeff * 0.5 * (1.0 - nu) * t3_12],
    ];
    let g_shear = e_mod / (2.0 * (1.0 + nu));
    let ds_val = (5.0 / 6.0) * g_shear * t;

    let dx_a = 0.5 * (xy[1][0] - xy[0][0]); let dy_a = 0.5 * (xy[1][1] - xy[0][1]);
    let dx_c = 0.5 * (xy[2][0] - xy[3][0]); let dy_c = 0.5 * (xy[2][1] - xy[3][1]);
    let dx_b = 0.5 * (xy[2][0] - xy[1][0]); let dy_b = 0.5 * (xy[2][1] - xy[1][1]);
    let dx_d = 0.5 * (xy[3][0] - xy[0][0]); let dy_d = 0.5 * (xy[3][1] - xy[0][1]);

    let mut b_rz_a = [0.0f64; 24];
    let mut b_rz_c = [0.0f64; 24];
    let mut b_sz_b = [0.0f64; 24];
    let mut b_sz_d = [0.0f64; 24];

    b_rz_a[2] = -0.5;          b_rz_a[6 + 2] = 0.5;
    b_rz_a[3] = -0.5 * dy_a;   b_rz_a[6 + 3] = -0.5 * dy_a;
    b_rz_a[4] = 0.5 * dx_a;    b_rz_a[6 + 4] = 0.5 * dx_a;

    b_rz_c[18 + 2] = -0.5;        b_rz_c[12 + 2] = 0.5;
    b_rz_c[18 + 3] = -0.5 * dy_c; b_rz_c[12 + 3] = -0.5 * dy_c;
    b_rz_c[18 + 4] = 0.5 * dx_c;  b_rz_c[12 + 4] = 0.5 * dx_c;

    b_sz_b[6 + 2] = -0.5;         b_sz_b[12 + 2] = 0.5;
    b_sz_b[6 + 3] = -0.5 * dy_b;  b_sz_b[12 + 3] = -0.5 * dy_b;
    b_sz_b[6 + 4] = 0.5 * dx_b;   b_sz_b[12 + 4] = 0.5 * dx_b;

    b_sz_d[2] = -0.5;             b_sz_d[18 + 2] = 0.5;
    b_sz_d[3] = -0.5 * dy_d;      b_sz_d[18 + 3] = -0.5 * dy_d;
    b_sz_d[4] = 0.5 * dx_d;       b_sz_d[18 + 4] = 0.5 * dx_d;

    let mut k_loc = [[0.0f64; 24]; 24];
    let mut m_loc = [[0.0f64; 24]; 24];
    let mut elem_area = 0.0;

    for &r in &GP2 {
        for &s in &GP2 {
            let (n, dr, ds) = eval_q4(r, s);
            let (_, inv_j, det_j) = jac_2d(&xy, &dr, &ds);
            if det_j <= 1e-24 {
                return Err(format!("Degenerate or inverted MITC4 shell quad (detJ={det_j:.3e})."));
            }
            elem_area += det_j;

            let mut dnx = [0.0f64; 4];
            let mut dny = [0.0f64; 4];
            for a in 0..4 {
                dnx[a] = inv_j[0] * dr[a] + inv_j[1] * ds[a];
                dny[a] = inv_j[2] * dr[a] + inv_j[3] * ds[a];
            }

            let mut bm = [[0.0f64; 24]; 3];
            let mut bb = [[0.0f64; 24]; 3];
            for a in 0..4 {
                let off = a * 6;
                bm[0][off] = dnx[a];     bm[1][off + 1] = dny[a];
                bm[2][off] = dny[a];     bm[2][off + 1] = dnx[a];
                bb[0][off + 4] = dnx[a]; bb[1][off + 3] = -dny[a];
                bb[2][off + 3] = -dnx[a]; bb[2][off + 4] = dny[a];
            }

            let mut bs = [[0.0f64; 24]; 2];
            let c_a = 0.5 * (1.0 - s); let c_c = 0.5 * (1.0 + s);
            let c_d = 0.5 * (1.0 - r); let c_b = 0.5 * (1.0 + r);
            for col in 0..24 {
                let g_rz = c_a * b_rz_a[col] + c_c * b_rz_c[col];
                let g_sz = c_d * b_sz_d[col] + c_b * b_sz_b[col];
                bs[0][col] = inv_j[0] * g_rz + inv_j[1] * g_sz;
                bs[1][col] = inv_j[2] * g_rz + inv_j[3] * g_sz;
            }

            for i in 0..24 {
                let mut dmb_i = [0.0; 3];
                let mut dbb_i = [0.0; 3];
                for pi in 0..3 {
                    dmb_i[pi] = dm[pi][0] * bm[0][i] + dm[pi][1] * bm[1][i] + dm[pi][2] * bm[2][i];
                    dbb_i[pi] = db[pi][0] * bb[0][i] + db[pi][1] * bb[1][i] + db[pi][2] * bb[2][i];
                }
                let bs0_i = ds_val * bs[0][i];
                let bs1_i = ds_val * bs[1][i];
                for j in i..24 {
                    let v_m = dmb_i[0] * bm[0][j] + dmb_i[1] * bm[1][j] + dmb_i[2] * bm[2][j];
                    let v_b = dbb_i[0] * bb[0][j] + dbb_i[1] * bb[1][j] + dbb_i[2] * bb[2][j];
                    let v_s = bs0_i * bs[0][j] + bs1_i * bs[1][j];
                    let v = det_j * (v_m + v_b + v_s);
                    k_loc[i][j] += v;
                    if i != j { k_loc[j][i] += v; }
                }
            }

            let mt = rho * t * det_j;
            let mr = rho * t3_12 * det_j;
            let m_drill = mr * 0.05;
            for a in 0..4 {
                let ra = a * 6;
                for b in a..4 {
                    let cb = b * 6;
                    let nab = n[a] * n[b];
                    let val_t = mt * nab;
                    let val_r = mr * nab;
                    let val_d = m_drill * nab;
                    for d_i in 0..3 {
                        m_loc[ra + d_i][cb + d_i] += val_t;
                        if a != b { m_loc[cb + d_i][ra + d_i] += val_t; }
                    }
                    for d_i in 3..5 {
                        m_loc[ra + d_i][cb + d_i] += val_r;
                        if a != b { m_loc[cb + d_i][ra + d_i] += val_r; }
                    }
                    m_loc[ra + 5][cb + 5] += val_d;
                    if a != b { m_loc[cb + 5][ra + 5] += val_d; }
                }
            }
        }
    }

    let k_drill = 1e-4 * e_mod * t * elem_area;
    for a in 0..4 {
        k_loc[a * 6 + 5][a * 6 + 5] += k_drill;
    }

    let rotate_24 = |mat: &[[f64; 24]; 24]| -> [[f64; 24]; 24] {
        let mut tmp = [[0.0f64; 24]; 24];
        for r in 0..24 {
            for blk in 0..8 {
                let off = blk * 3;
                for c in 0..3 {
                    tmp[r][off + c] = mat[r][off] * r3[0][c]
                        + mat[r][off + 1] * r3[1][c]
                        + mat[r][off + 2] * r3[2][c];
                }
            }
        }
        let mut out = [[0.0f64; 24]; 24];
        for blk in 0..8 {
            let off = blk * 3;
            for r in 0..3 {
                for c in 0..24 {
                    out[off + r][c] = r3[0][r] * tmp[off][c]
                        + r3[1][r] * tmp[off + 1][c]
                        + r3[2][r] * tmp[off + 2][c];
                }
            }
        }
        out
    };

    Ok((rotate_24(&k_loc), rotate_24(&m_loc), elem_area, r3[2]))
}

/// Recovers top, mid (membrane), and bottom surface local Cauchy stresses at the 4 nodes
/// of an MITC4 shell quad (extrapolated from 2x2 Gauss points via bilinear shape functions).
fn recover_mitc4_quad_stresses(
    p: &[[f64; 3]; 4],
    t: f64,
    e_mod: f64,
    nu: f64,
    u_glob_24: &[f64; 24],
) -> Result<([f64; 4], [f64; 4], [f64; 4], [f64; 4], f64), String> {
    let (r3, xy) = quad_local_frame(p)?;
    // Rotate global 24-DOF vector into local quad frame: u_loc = T * u_glob
    let mut u_loc = [0.0f64; 24];
    for blk in 0..8 {
        let off = blk * 3;
        for r in 0..3 {
            u_loc[off + r] = r3[r][0] * u_glob_24[off]
                + r3[r][1] * u_glob_24[off + 1]
                + r3[r][2] * u_glob_24[off + 2];
        }
    }

    let c_el = e_mod / (1.0 - nu * nu);
    let g_el = e_mod / (2.0 * (1.0 + nu));

    // Evaluate membrane & bending stresses at 2x2 Gauss points, then extrapolate via sqrt(3) factor to corners
    let gp_coords = [(-GP2[1], -GP2[1]), (GP2[1], -GP2[1]), (GP2[1], GP2[1]), (-GP2[1], GP2[1])];
    let mut gp_mem = [[0.0f64; 3]; 4];
    let mut gp_bnd = [[0.0f64; 3]; 4];
    let mut area = 0.0;

    for (gi, &(r, s)) in gp_coords.iter().enumerate() {
        let (_, dr, ds) = eval_q4(r, s);
        let (_, inv_j, det_j) = jac_2d(&xy, &dr, &ds);
        area += det_j.max(0.0);

        let (mut exx, mut eyy, mut gxy) = (0.0, 0.0, 0.0);
        let (mut kxx, mut kyy, mut kxy) = (0.0, 0.0, 0.0);
        for a in 0..4 {
            let dnx = inv_j[0] * dr[a] + inv_j[1] * ds[a];
            let dny = inv_j[2] * dr[a] + inv_j[3] * ds[a];
            let off = a * 6;
            exx += dnx * u_loc[off];
            eyy += dny * u_loc[off + 1];
            gxy += dny * u_loc[off] + dnx * u_loc[off + 1];

            kxx += dnx * u_loc[off + 4];
            kyy += -dny * u_loc[off + 3];
            kxy += -dnx * u_loc[off + 3] + dny * u_loc[off + 4];
        }
        gp_mem[gi] = [c_el * (exx + nu * eyy), c_el * (eyy + nu * exx), g_el * gxy];
        let half_t = 0.5 * t;
        gp_bnd[gi] = [
            half_t * c_el * (kxx + nu * kyy),
            half_t * c_el * (kyy + nu * kxx),
            half_t * g_el * kxy,
        ];
    }

    // Bilinear extrapolation from Gauss points (±1/sqrt(3)) to corner nodes (±1): N_i(±sqrt(3), ±sqrt(3))
    let s3 = 3.0_f64.sqrt();
    let corner_nat = [(-s3, -s3), (s3, -s3), (s3, s3), (-s3, s3)];

    let mut vm_gov = [0.0f64; 4];
    let mut vm_mem = [0.0f64; 4];
    let mut vm_bnd = [0.0f64; 4];
    let mut s1_gov = [0.0f64; 4];

    for (ci, &(xi, eta)) in corner_nat.iter().enumerate() {
        let w = [
            0.25 * (1.0 - xi) * (1.0 - eta),
            0.25 * (1.0 + xi) * (1.0 - eta),
            0.25 * (1.0 + xi) * (1.0 + eta),
            0.25 * (1.0 - xi) * (1.0 + eta),
        ];
        let mut sm = [0.0; 3];
        let mut sb = [0.0; 3];
        for g in 0..4 {
            for c in 0..3 {
                sm[c] += w[g] * gp_mem[g][c];
                sb[c] += w[g] * gp_bnd[g][c];
            }
        }
        let s_top = [sm[0] + sb[0], sm[1] + sb[1], sm[2] + sb[2]];
        let s_bot = [sm[0] - sb[0], sm[1] - sb[1], sm[2] - sb[2]];
        vm_mem[ci] = vm_2d(sm[0], sm[1], sm[2]);
        vm_bnd[ci] = vm_2d(sb[0], sb[1], sb[2]);
        vm_gov[ci] = vm_2d(s_top[0], s_top[1], s_top[2]).max(vm_2d(s_bot[0], s_bot[1], s_bot[2]));
        s1_gov[ci] = max_principal_2d(s_top[0], s_top[1], s_top[2])
            .max(max_principal_2d(s_bot[0], s_bot[1], s_bot[2]));
    }
    Ok((vm_gov, vm_mem, vm_bnd, s1_gov, area))
}

/// Static 3D MITC4 Shell Solver supporting internal/external normal pressure, gravity, and nozzle loads.
pub fn solve_shell_static(cfg: &ShellStaticConfig) -> Result<ShellStaticOutput, String> {
    if cfg.node_coords.len() % 3 != 0 || cfg.quad_conn.len() % 4 != 0 || cfg.quad_conn.is_empty() {
        return Err("Invalid shell coordinates or quad connectivity.".into());
    }
    let node_count = cfg.node_coords.len() / 3;
    let dof_count = node_count * 6;
    let quad_count = cfg.quad_conn.len() / 4;

    if let Some(et) = &cfg.elem_thickness_m {
        if et.len() != quad_count {
            return Err("elem_thickness_m length must equal quad_count.".into());
        }
    }

    let mut fixed = vec![false; dof_count];
    for s in &cfg.supports {
        if s.node_index >= node_count {
            return Err(format!("Shell support node {} out of bounds.", s.node_index));
        }
        for d in 0..6 {
            if s.fixed_dofs[d] { fixed[s.node_index * 6 + d] = true; }
        }
    }

    let elems: Vec<_> = (0..quad_count)
        .into_par_iter()
        .map(|q| {
            let b = q * 4;
            let mut p = [[0.0f64; 3]; 4];
            for k in 0..4 {
                let ni = cfg.quad_conn[b + k] as usize * 3;
                p[k] = [cfg.node_coords[ni], cfg.node_coords[ni + 1], cfg.node_coords[ni + 2]];
            }
            let t = cfg.elem_thickness_m.as_ref().map(|v| v[q]).unwrap_or(cfg.thickness_m);
            compute_mitc4_element_km(&p, t, cfg.youngs_modulus_pa, cfg.poissons_ratio, cfg.density_kg_m3)
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut k_trips: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(quad_count * 300);
    let mut rhs = vec![0.0f64; dof_count];

    for (q, (ke, _, area, normal)) in elems.iter().enumerate() {
        let b = q * 4;
        let t = cfg.elem_thickness_m.as_ref().map(|v| v[q]).unwrap_or(cfg.thickness_m);
        let mut dofs = [0usize; 24];
        for a in 0..4 {
            let n = cfg.quad_conn[b + a] as usize;
            for d in 0..6 { dofs[a * 6 + d] = n * 6 + d; }

            // Consistent normal pressure + gravity body force distributed to the 4 corner nodes
            if cfg.uniform_pressure_pa != 0.0 {
                let fp = cfg.uniform_pressure_pa * (*area) * 0.25;
                rhs[n * 6] += fp * normal[0];
                rhs[n * 6 + 1] += fp * normal[1];
                rhs[n * 6 + 2] += fp * normal[2];
            }
            if let Some(g) = cfg.gravity_m_s2 {
                let fm = cfg.density_kg_m3 * t * (*area) * 0.25;
                rhs[n * 6] += fm * g[0];
                rhs[n * 6 + 1] += fm * g[1];
                rhs[n * 6 + 2] += fm * g[2];
            }
        }
        for i in 0..24 {
            let row = dofs[i];
            if fixed[row] { continue; }
            for j in 0..24 {
                let col = dofs[j];
                if fixed[col] || row < col { continue; }
                let v = ke[i][j];
                if v.abs() > 1e-24 { k_trips.push(Triplet::new(row, col, v)); }
            }
        }
    }

    for nl in &cfg.nodal_loads {
        if nl.node_index >= node_count {
            return Err(format!("Shell nodal load node {} out of bounds.", nl.node_index));
        }
        for d in 0..6 {
            rhs[nl.node_index * 6 + d] += nl.load_6dof[d];
        }
    }

    for d in 0..dof_count {
        if fixed[d] {
            k_trips.push(Triplet::new(d, d, 1.0));
            rhs[d] = 0.0;
        }
    }

    let k_mat = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &k_trips)
        .map_err(|e| format!("MITC4 static K build failed: {e:?}"))?;
    let llt = k_mat.sp_cholesky(Side::Lower)
        .map_err(|e| format!("MITC4 static Cholesky failed (check supports): {e:?}"))?;
    let b_col = Col::<f64>::from_fn(dof_count, |i| rhs[i]);
    let u_col = llt.solve(&b_col);
    let full_disp_f64: Vec<f64> = (0..dof_count).map(|i| u_col[i]).collect();

    // Parallel stress recovery on top/mid/bottom surfaces + area-weighted nodal averaging
    let quad_stresses: Vec<_> = (0..quad_count)
        .into_par_iter()
        .map(|q| {
            let b = q * 4;
            let mut p = [[0.0f64; 3]; 4];
            let mut u24 = [0.0f64; 24];
            for a in 0..4 {
                let n = cfg.quad_conn[b + a] as usize;
                p[a] = [cfg.node_coords[n * 3], cfg.node_coords[n * 3 + 1], cfg.node_coords[n * 3 + 2]];
                for d in 0..6 { u24[a * 6 + d] = full_disp_f64[n * 6 + d]; }
            }
            let t = cfg.elem_thickness_m.as_ref().map(|v| v[q]).unwrap_or(cfg.thickness_m);
            recover_mitc4_quad_stresses(&p, t, cfg.youngs_modulus_pa, cfg.poissons_ratio, &u24)
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut sum_vm = vec![0.0f64; node_count];
    let mut sum_mem = vec![0.0f64; node_count];
    let mut sum_bnd = vec![0.0f64; node_count];
    let mut sum_s1 = vec![0.0f64; node_count];
    let mut sum_w = vec![0.0f64; node_count];

    for (q, (vm, mem, bnd, s1, area)) in quad_stresses.iter().enumerate() {
        let w = area.max(1e-24);
        let b = q * 4;
        for a in 0..4 {
            let n = cfg.quad_conn[b + a] as usize;
            sum_w[n] += w;
            sum_vm[n] += vm[a] * w;
            sum_mem[n] += mem[a] * w;
            sum_bnd[n] += bnd[a] * w;
            sum_s1[n] += s1[a] * w;
        }
    }

    let mut nodal_disp_f32 = Vec::with_capacity(node_count * 3);
    let mut nodal_von_mises_f32 = Vec::with_capacity(node_count);
    let mut nodal_membrane_vm_f32 = Vec::with_capacity(node_count);
    let mut nodal_bending_vm_f32 = Vec::with_capacity(node_count);
    let mut nodal_max_principal_f32 = Vec::with_capacity(node_count);

    let (mut max_disp, mut max_vm, mut max_mem, mut max_bnd) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
    for n in 0..node_count {
        let (ux, uy, uz) = (full_disp_f64[n * 6], full_disp_f64[n * 6 + 1], full_disp_f64[n * 6 + 2]);
        nodal_disp_f32.extend_from_slice(&[ux as f32, uy as f32, uz as f32]);
        max_disp = max_disp.max(norm3([ux, uy, uz]));

        let inv = if sum_w[n] > 0.0 { 1.0 / sum_w[n] } else { 0.0 };
        let vm = sum_vm[n] * inv;
        let mem = sum_mem[n] * inv;
        let bnd = sum_bnd[n] * inv;
        let s1 = sum_s1[n] * inv;
        max_vm = max_vm.max(vm);
        max_mem = max_mem.max(mem);
        max_bnd = max_bnd.max(bnd);

        nodal_von_mises_f32.push(vm as f32);
        nodal_membrane_vm_f32.push(mem as f32);
        nodal_bending_vm_f32.push(bnd as f32);
        nodal_max_principal_f32.push(s1 as f32);
    }

    Ok(ShellStaticOutput {
        dof_count,
        max_disp_m: max_disp,
        max_von_mises_pa: max_vm,
        max_membrane_vm_pa: max_mem,
        max_bending_vm_pa: max_bnd,
        nodal_disp_f32,
        full_disp_f64,
        nodal_von_mises_f32,
        nodal_membrane_vm_f32,
        nodal_bending_vm_f32,
        nodal_max_principal_f32,
    })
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

fn init_subspace(dof_count: usize, q: usize, fixed: &[bool]) -> Mat<f64> {
    let mut x = Mat::<f64>::zeros(dof_count, q);
    let mut state: u64 = 0xD1B5_4A32_D192_ED03;
    for col in 0..q {
        for row in 0..dof_count {
            if fixed[row] { continue; }
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            x[(row, col)] = ((state as f64) / (u64::MAX as f64)) * 2.0 - 1.0;
        }
    }
    x
}

/// Extracts lowest or mid-spectrum shifted vibration modes of a 3D MITC4 thin-shell mesh.
/// When `shift_freq_hz > 0`, uses exact indefinite sparse LU (`faer::sp_lu`) on `(K - sigma*M)`
/// and projects onto exact unshifted `(K, M)` with Rayleigh-Ritz residual verification!
pub fn solve_shell_modal(cfg: &ShellModalConfig) -> Result<ShellModalOutput, String> {
    if cfg.node_coords.len() % 3 != 0 || cfg.quad_conn.len() % 4 != 0 || cfg.quad_conn.is_empty() {
        return Err("Invalid shell mesh coordinates or quad connectivity.".into());
    }
    let node_count = cfg.node_coords.len() / 3;
    let dof_count = node_count * 6;
    let quad_count = cfg.quad_conn.len() / 4;

    let mut fixed = vec![false; dof_count];
    let mut free_dofs = dof_count;
    for s in &cfg.supports {
        if s.node_index >= node_count { return Err(format!("Shell support node {} out of bounds.", s.node_index)); }
        for d in 0..6 {
            if s.fixed_dofs[d] && !fixed[s.node_index * 6 + d] {
                fixed[s.node_index * 6 + d] = true;
                free_dofs -= 1;
            }
        }
    }
    if free_dofs == 0 { return Err("All shell DOFs are constrained.".into()); }

    let elems: Vec<_> = (0..quad_count)
        .into_par_iter()
        .map(|q| {
            let b = q * 4;
            let mut p = [[0.0f64; 3]; 4];
            for k in 0..4 {
                let ni = cfg.quad_conn[b + k] as usize * 3;
                p[k] = [cfg.node_coords[ni], cfg.node_coords[ni + 1], cfg.node_coords[ni + 2]];
            }
            let t = cfg.elem_thickness_m.as_ref().map(|v| v[q]).unwrap_or(cfg.thickness_m);
            compute_mitc4_element_km(&p, t, cfg.youngs_modulus_pa, cfg.poissons_ratio, cfg.density_kg_m3)
        })
        .collect::<Result<Vec<_>, _>>()?;

    let total_mass_kg: f64 = elems
        .iter()
        .enumerate()
        .map(|(q, (_, _, area, _))| {
            let t = cfg.elem_thickness_m.as_ref().map(|v| v[q]).unwrap_or(cfg.thickness_m);
            cfg.density_kg_m3 * t * (*area)
        })
        .sum();

    let shift_hz = cfg.shift_freq_hz.unwrap_or(0.0).max(0.0);
    let sigma = (2.0 * PI * shift_hz).powi(2);
    let use_indefinite_lu = shift_hz > 1e-3;

    let mut k_full_trips: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(quad_count * 576);
    let mut m_full_trips: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(quad_count * 576);
    let mut op_trips: Vec<Triplet<usize, usize, f64>> = Vec::with_capacity(quad_count * 576);

    for (q, (ke, me, _, _)) in elems.iter().enumerate() {
        let b = q * 4;
        let mut dofs = [0usize; 24];
        for a in 0..4 {
            let n = cfg.quad_conn[b + a] as usize;
            for d in 0..6 { dofs[a * 6 + d] = n * 6 + d; }
        }
        for i in 0..24 {
            let row = dofs[i];
            if fixed[row] { continue; }
            for j in 0..24 {
                let col = dofs[j];
                if fixed[col] { continue; }
                let kv = ke[i][j];
                let mv = me[i][j];
                if kv.abs() > 1e-24 { k_full_trips.push(Triplet::new(row, col, kv)); }
                if mv.abs() > 1e-24 { m_full_trips.push(Triplet::new(row, col, mv)); }

                let op_v = if use_indefinite_lu { kv - sigma * mv } else { kv };
                if op_v.abs() > 1e-24 && (use_indefinite_lu || row >= col) {
                    op_trips.push(Triplet::new(row, col, op_v));
                }
            }
        }
    }
    for d in 0..dof_count {
        if fixed[d] { op_trips.push(Triplet::new(d, d, 1.0)); }
    }

    let k_mat = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &k_full_trips)
        .map_err(|e| format!("MITC4 K build failed: {e:?}"))?;
    let m_mat = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &m_full_trips)
        .map_err(|e| format!("MITC4 M build failed: {e:?}"))?;
    let op_mat = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &op_trips)
        .map_err(|e| format!("MITC4 shift operator build failed: {e:?}"))?;

    // Factor once: indefinite LU for mid-spectrum shifts (K - sigma*M), SPD Cholesky for sigma = 0
    enum ShiftSolver {
        Spd(faer::sparse::linalg::solvers::Llt<usize, f64>),
        Indef(faer::sparse::linalg::solvers::Lu<usize, f64>),
    }
    let solver = if use_indefinite_lu {
        ShiftSolver::Indef(op_mat.sp_lu().map_err(|e| format!("MITC4 indefinite sp_lu failed: {e:?}"))?)
    } else {
        ShiftSolver::Spd(op_mat.sp_cholesky(Side::Lower).map_err(|e| format!("MITC4 sp_cholesky failed: {e:?}"))?)
    };

    let num_modes = cfg.num_modes.clamp(1, free_dofs);
    let q_dim = (num_modes * 2).max(num_modes + 8).min(free_dofs);
    let max_iter = cfg.max_iterations.unwrap_or(35);
    let rel_tol = cfg.rel_tol.unwrap_or(1e-6);

    let mut x = init_subspace(dof_count, q_dim, &fixed);
    let mut prev_eigs = vec![0.0f64; num_modes];
    let mut curr_eigs = vec![0.0f64; num_modes];
    let mut converged = false;

    for iter in 1..=max_iter {
        let mx = &m_mat * &x;
        let x_bar = match &solver {
            ShiftSolver::Spd(llt) => llt.solve(&mx),
            ShiftSolver::Indef(lu) => lu.solve(&mx),
        };
        let k_xbar = &k_mat * &x_bar;
        let m_xbar = &m_mat * &x_bar;

        let mut k_r = x_bar.transpose() * &k_xbar;
        let mut m_r = x_bar.transpose() * &m_xbar;
        for i in 0..q_dim {
            for j in 0..q_dim {
                let ms = 0.5 * (m_r[(i, j)] + m_r[(j, i)]);
                let ks = 0.5 * (k_r[(i, j)] + k_r[(j, i)]);
                m_r[(i, j)] = ms;
                k_r[(i, j)] = ks;
            }
        }

        let m_chol = m_r.llt(Side::Lower).map_err(|_| "Shell subspace M lost SPD.".to_string())?;
        let l_inv = invert_lower(&m_chol.L().to_owned());
        let mut a_std = &l_inv * &k_r * l_inv.transpose();
        for i in 0..q_dim {
            for j in (i + 1)..q_dim {
                let s = 0.5 * (a_std[(i, j)] + a_std[(j, i)]);
                a_std[(i, j)] = s;
                a_std[(j, i)] = s;
            }
        }

        let eig = a_std.self_adjoint_eigen(Side::Lower).map_err(|e| format!("Shell eigensolve failed: {e:?}"))?;
        let s_vec = eig.S().column_vector();
        let u_mat = eig.U();

        // Sort Ritz values by distance to shift |lambda - sigma| ascending!
        let mut order: Vec<usize> = (0..q_dim).collect();
        order.sort_by(|&a, &b| (s_vec[a] - sigma).abs().total_cmp(&(s_vec[b] - sigma).abs()));

        let mut u_sorted = Mat::<f64>::zeros(q_dim, q_dim);
        for (nc, &oc) in order.iter().enumerate() {
            for r in 0..q_dim { u_sorted[(r, nc)] = u_mat[(r, oc)]; }
        }
        let z = l_inv.transpose() * &u_sorted;
        x = &x_bar * &z;

        let mut max_rel = 0.0f64;
        for m in 0..num_modes {
            let lam = s_vec[order[m]].max(0.0);
            curr_eigs[m] = lam;
            if iter > 1 {
                max_rel = max_rel.max((lam - prev_eigs[m]).abs() / lam.abs().max(1e-6));
            }
            prev_eigs[m] = lam;
        }
        if iter > 1 && max_rel < rel_tol {
            converged = true;
            break;
        }
    }

    // Re-sort extracted modes ascending by frequency and compute exact Rayleigh-Ritz residuals
    let mut idx_sort: Vec<usize> = (0..num_modes).collect();
    idx_sort.sort_by(|&a, &b| curr_eigs[a].total_cmp(&curr_eigs[b]));

    let mut x_final = Mat::<f64>::zeros(dof_count, num_modes);
    for (nc, &oc) in idx_sort.iter().enumerate() {
        for r in 0..dof_count { x_final[(r, nc)] = x[(r, oc)]; }
    }
    let kx_final = &k_mat * &x_final;
    let mx_final = &m_mat * &x_final;

    let mut modes = Vec::with_capacity(num_modes);
    let mut mode_shapes_f32 = Vec::with_capacity(num_modes * dof_count);
    for m in 0..num_modes {
        let lam = curr_eigs[idx_sort[m]];
        let omega = lam.sqrt();
        let (mut res_sq, mut k_sq, mut m_sq) = (0.0, 0.0, 0.0);
        for d in 0..dof_count {
            if fixed[d] { continue; }
            let kv = kx_final[(d, m)];
            let mv = lam * mx_final[(d, m)];
            let r = kv - mv;
            res_sq += r * r;
            k_sq += kv * kv;
            m_sq += mv * mv;
        }
        let res_norm = res_sq.sqrt() / (k_sq.sqrt() + m_sq.sqrt()).max(1e-18);
        modes.push(ShellModeSummary {
            mode_index: m + 1,
            frequency_hz: omega / (2.0 * PI),
            omega_rad_s: omega,
            residual_norm: res_norm,
        });
        for d in 0..dof_count {
            mode_shapes_f32.push(x_final[(d, m)] as f32);
        }
    }

    Ok(ShellModalOutput {
        dof_count,
        total_mass_kg,
        converged,
        modes,
        mode_shapes_f32,
    })
}

/// Multi-shift overlapping AIV frequency-band modal sweep using indefinite `sp_lu`,
/// deduplicating modes by frequency + MAC (Modal Assurance Criterion).
pub fn solve_shell_modal_band(cfg: &ShellModalBandConfig) -> Result<ShellModalOutput, String> {
    if cfg.freq_max_hz <= cfg.freq_min_hz || cfg.freq_min_hz < 0.0 {
        return Err("Invalid modal band frequency bounds.".into());
    }
    let n_shifts = cfg.num_shifts.unwrap_or(3).clamp(1, 8);
    let per_shift = cfg.modes_per_shift.unwrap_or(6).clamp(2, 16);

    let mut collected: Vec<(ShellModeSummary, Vec<f32>)> = Vec::new();
    let mut dof_count = 0;
    let mut total_mass_kg = 0.0;

    for s in 0..n_shifts {
        let frac = (s as f64 + 0.5) / (n_shifts as f64);
        let f_shift = cfg.freq_min_hz + frac * (cfg.freq_max_hz - cfg.freq_min_hz);
        let mut sub_cfg = cfg.base.clone();
        sub_cfg.num_modes = per_shift;
        sub_cfg.shift_freq_hz = Some(f_shift);
        let out = solve_shell_modal(&sub_cfg)?;
        dof_count = out.dof_count;
        total_mass_kg = out.total_mass_kg;

        for (i, mode) in out.modes.into_iter().enumerate() {
            if mode.frequency_hz < cfg.freq_min_hz * 0.98 || mode.frequency_hz > cfg.freq_max_hz * 1.02 {
                continue;
            }
            if mode.residual_norm > 1e-2 {
                continue;
            }
            let shape = out.mode_shapes_f32[i * dof_count..(i + 1) * dof_count].to_vec();
            let is_dup = collected.iter().any(|(prev_m, prev_s)| {
                let df = (prev_m.frequency_hz - mode.frequency_hz).abs() / mode.frequency_hz.max(1.0);
                if df > 0.005 { return false; }
                let mut dot = 0.0f64;
                let mut n1 = 0.0f64;
                let mut n2 = 0.0f64;
                for k in 0..dof_count {
                    let a = prev_s[k] as f64;
                    let b = shape[k] as f64;
                    dot += a * b; n1 += a * a; n2 += b * b;
                }
                let mac = (dot * dot) / (n1 * n2).max(1e-24);
                mac > 0.92
            });
            if !is_dup {
                collected.push((mode, shape));
            }
        }
    }

    collected.sort_by(|a, b| a.0.frequency_hz.total_cmp(&b.0.frequency_hz));
    let mut modes = Vec::with_capacity(collected.len());
    let mut mode_shapes_f32 = Vec::with_capacity(collected.len() * dof_count);
    for (idx, (mut m, s)) in collected.into_iter().enumerate() {
        m.mode_index = idx + 1;
        modes.push(m);
        mode_shapes_f32.extend_from_slice(&s);
    }
    Ok(ShellModalOutput {
        dof_count,
        total_mass_kg,
        converged: !modes.is_empty(),
        modes,
        mode_shapes_f32,
    })
}

/// Evaluates exact 360-degree IIW linear hot-spot stresses along the conformal O-grid 0.4t & 1.0t rings
/// around a 3D pipe-tee branch junction under internal pressure + optional branch nozzle force/moment.
pub fn run_tee_pressure_submodel(
    mesh_cfg: &TeeShellMeshConfig,
    youngs_modulus_pa: f64,
    poissons_ratio: f64,
    density_kg_m3: f64,
    internal_pressure_pa: f64,
    branch_moment_nm: [f64; 3],
) -> Result<TeePressureSubmodelResult, String> {
    let tee: TeeShellMesh = generate_conformal_pipe_tee_mesh(mesh_cfg)?;
    let n_circ = tee.weld_toe_ring.len();
    let mut nodal_loads = Vec::new();

    // Apply closed-end internal pressure axial thrust on branch top ring: F_y = p * pi * r_b^2
    // plus optional branch bending moments M_x, M_z distributed via couple forces around the branch top ring
    let f_cap_per_node = (internal_pressure_pa * PI * tee.branch_mean_radius_m.powi(2)) / (n_circ as f64);
    let m_denom = 0.5 * (n_circ as f64) * tee.branch_mean_radius_m.max(1e-4);

    for (ic, &nid) in tee.branch_top_ring.iter().enumerate() {
        let a = 2.0 * PI * (ic as f64) / (n_circ as f64);
        // Couple vertical force from branch bending moments Mx (about X -> lever z = r*sin a) & Mz (about Z -> lever -x = -r*cos a)
        let f_mx = (branch_moment_nm[0] * a.sin()) / m_denom;
        let f_mz = (-branch_moment_nm[2] * a.cos()) / m_denom;
        let f_my_t = branch_moment_nm[1] / ((n_circ as f64) * tee.branch_mean_radius_m.max(1e-4));
        nodal_loads.push(ShellNodalLoad {
            node_index: nid,
            load_6dof: [-f_my_t * a.sin(), f_cap_per_node + f_mx + f_mz, f_my_t * a.cos(), 0.0, 0.0, 0.0],
        });
    }

    let solved = solve_shell_static(&ShellStaticConfig {
        node_coords: tee.node_coords.clone(),
        quad_conn: tee.quad_conn.clone(),
        thickness_m: mesh_cfg.header_wall_mm * 0.001,
        elem_thickness_m: Some(tee.elem_thickness_m.clone()),
        youngs_modulus_pa,
        poissons_ratio,
        density_kg_m3,
        supports: tee.supports.clone(),
        uniform_pressure_pa: internal_pressure_pa,
        gravity_m_s2: None,
        nodal_loads,
    })?;

    let mut polar = Vec::with_capacity(n_circ);
    let mut max_h_hs = 0.0f64;
    let mut max_b_hs = 0.0f64;
    let mut saddle_hs = 0.0f64;
    let mut crotch_hs = 0.0f64;

    for ic in 0..n_circ {
        let deg = 360.0 * (ic as f64) / (n_circ as f64);
        let h04 = solved.nodal_von_mises_f32[tee.header_04t_ring[ic]] as f64 / 1e6;
        let h10 = solved.nodal_von_mises_f32[tee.header_10t_ring[ic]] as f64 / 1e6;
        let h_hs = (1.67 * h04 - 0.67 * h10).max(h04);

        let b04 = solved.nodal_von_mises_f32[tee.branch_04t_ring[ic]] as f64 / 1e6;
        let b10 = solved.nodal_von_mises_f32[tee.branch_10t_ring[ic]] as f64 / 1e6;
        let b_hs = (1.67 * b04 - 0.67 * b10).max(b04);

        max_h_hs = max_h_hs.max(h_hs);
        max_b_hs = max_b_hs.max(b_hs);
        if ic == 0 || ic == n_circ / 2 {
            saddle_hs = saddle_hs.max(h_hs.max(b_hs));
        }
        if ic == n_circ / 4 || ic == (3 * n_circ) / 4 {
            crotch_hs = crotch_hs.max(h_hs.max(b_hs));
        }
        polar.push(TeeWeldHotspotAngle {
            angle_deg: deg,
            header_04t_mpa: h04,
            header_10t_mpa: h10,
            header_hotspot_mpa: h_hs,
            branch_04t_mpa: b04,
            branch_10t_mpa: b10,
            branch_hotspot_mpa: b_hs,
        });
    }

    let t_h = mesh_cfg.header_wall_mm * 0.001;
    let barlow_mpa = (internal_pressure_pa * tee.header_mean_radius_m / t_h) / 1e6;
    let gov_hs = max_h_hs.max(max_b_hs);
    let scf = if barlow_mpa > 1e-4 { gov_hs / barlow_mpa } else { 1.0 };

    Ok(TeePressureSubmodelResult {
        node_count: tee.node_coords.len() / 3,
        quad_count: tee.quad_conn.len() / 4,
        dof_count: solved.dof_count,
        barlow_hoop_mpa: barlow_mpa,
        max_disp_mm: solved.max_disp_m * 1000.0,
        max_von_mises_mpa: solved.max_von_mises_pa / 1e6,
        max_header_hotspot_mpa: max_h_hs,
        max_branch_hotspot_mpa: max_b_hs,
        governing_scf: scf,
        saddle_hotspot_mpa: saddle_hs,
        crotch_hotspot_mpa: crotch_hs,
        polar_hotspots: polar,
        node_coords_f32: tee.node_coords.iter().map(|&v| v as f32).collect(),
        quad_conn_u32: tee.quad_conn,
        nodal_disp_f32: solved.nodal_disp_f32,
        nodal_von_mises_f32: solved.nodal_von_mises_f32,
        elem_region: tee.elem_region,
        weld_toe_ring: tee.weld_toe_ring.into_iter().map(|i| i as u32).collect(),
    })
}

pub fn generate_pipe_cylinder_shell_mesh(
    mean_radius_m: f64,
    length_m: f64,
    n_circ: usize,
    n_axial: usize,
) -> (Vec<f64>, Vec<u32>, Vec<ShellSupport>) {
    let nc = n_circ.max(12);
    let na = n_axial.max(4);
    let mut coords = Vec::with_capacity((na + 1) * nc * 3);
    let mut supports = Vec::new();

    for ix in 0..=na {
        let x = length_m * (ix as f64) / (na as f64);
        for ic in 0..nc {
            let theta = 2.0 * PI * (ic as f64) / (nc as f64);
            let node_idx = ix * nc + ic;
            coords.push(x);
            coords.push(mean_radius_m * theta.cos());
            coords.push(mean_radius_m * theta.sin());
            if ix == 0 || ix == na {
                supports.push(ShellSupport {
                    node_index: node_idx,
                    fixed_dofs: [ix == 0, true, true, false, false, false],
                });
            }
        }
    }

    let mut conn = Vec::with_capacity(na * nc * 4);
    for ix in 0..na {
        for ic in 0..nc {
            let ic_next = (ic + 1) % nc;
            let n0 = (ix * nc + ic) as u32;
            let n1 = ((ix + 1) * nc + ic) as u32;
            let n2 = ((ix + 1) * nc + ic_next) as u32;
            let n3 = (ix * nc + ic_next) as u32;
            // Outward radial normal: (+X) x (-theta) or (+theta) x (+X) = +r!
            conn.extend_from_slice(&[n0, n3, n2, n1]);
        }
    }
    (coords, conn, supports)
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct HotspotExtrapConfig {
    pub sigma_04t_pa: f64,
    pub sigma_10t_pa: f64,
    pub sigma_09t_pa: Option<f64>,
    pub sigma_14t_pa: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HotspotExtrapResult {
    pub linear_hotspot_pa: f64,
    pub quadratic_hotspot_pa: Option<f64>,
    pub governing_hotspot_pa: f64,
}

pub fn extrapolate_weld_hotspot_stress(cfg: &HotspotExtrapConfig) -> HotspotExtrapResult {
    let linear = (1.67 * cfg.sigma_04t_pa - 0.67 * cfg.sigma_10t_pa).max(0.0);
    let quadratic = match (cfg.sigma_09t_pa, cfg.sigma_14t_pa) {
        (Some(s09), Some(s14)) => Some((2.52 * cfg.sigma_04t_pa - 2.24 * s09 + 0.72 * s14).max(0.0)),
        _ => None,
    };
    let governing = quadratic.map(|q| q.max(linear)).unwrap_or(linear);
    HotspotExtrapResult {
        linear_hotspot_pa: linear,
        quadratic_hotspot_pa: quadratic,
        governing_hotspot_pa: governing,
    }
}


/// Recovers top-surface and bottom-surface 3-component Cauchy stress tensors [s11, s22, t12]
/// at every node of a 3D MITC4 shell mesh, rotated consistently into each node's smooth
/// area-weighted tangent frame (t1, t2) so curved O-grid transitions average without distortion.
pub fn recover_shell_nodal_surface_tensors(
    node_coords: &[f64],
    quad_conn: &[u32],
    elem_thickness_m: &[f64],
    e_mod: f64,
    nu: f64,
    u_glob_6dof: &[f64],
) -> Result<(Vec<[f64; 3]>, Vec<[f64; 3]>), String> {
    let node_count = node_coords.len() / 3;
    let quad_count = quad_conn.len() / 4;
    if elem_thickness_m.len() != quad_count {
        return Err("elem_thickness_m length mismatch in tensor recovery.".into());
    }

    // 1. Compute per-quad frame, area, and local corner top/bottom 3-component tensors in parallel
    let quad_data: Vec<_> = (0..quad_count)
        .into_par_iter()
        .map(|q| {
            let b = q * 4;
            let mut p = [[0.0f64; 3]; 4];
            let mut u_glob_24 = [0.0f64; 24];
            for a in 0..4 {
                let n = quad_conn[b + a] as usize;
                p[a] = [node_coords[n * 3], node_coords[n * 3 + 1], node_coords[n * 3 + 2]];
                for d in 0..6 {
                    u_glob_24[a * 6 + d] = u_glob_6dof[n * 6 + d];
                }
            }
            let (r3, xy) = quad_local_frame(&p)?;
            let mut u_loc = [0.0f64; 24];
            for blk in 0..8 {
                let off = blk * 3;
                for r in 0..3 {
                    u_loc[off + r] = r3[r][0] * u_glob_24[off]
                        + r3[r][1] * u_glob_24[off + 1]
                        + r3[r][2] * u_glob_24[off + 2];
                }
            }

            let t = elem_thickness_m[q];
            let c_el = e_mod / (1.0 - nu * nu);
            let g_el = e_mod / (2.0 * (1.0 + nu));
            let gp_coords = [(-GP2[1], -GP2[1]), (GP2[1], -GP2[1]), (GP2[1], GP2[1]), (-GP2[1], GP2[1])];
            let mut gp_mem = [[0.0f64; 3]; 4];
            let mut gp_bnd = [[0.0f64; 3]; 4];
            let mut area = 0.0;

            for (gi, &(r, s)) in gp_coords.iter().enumerate() {
                let (_, dr, ds) = eval_q4(r, s);
                let (_, inv_j, det_j) = jac_2d(&xy, &dr, &ds);
                area += det_j.max(0.0);

                let (mut exx, mut eyy, mut gxy) = (0.0, 0.0, 0.0);
                let (mut kxx, mut kyy, mut kxy) = (0.0, 0.0, 0.0);
                for a in 0..4 {
                    let dnx = inv_j[0] * dr[a] + inv_j[1] * ds[a];
                    let dny = inv_j[2] * dr[a] + inv_j[3] * ds[a];
                    let off = a * 6;
                    exx += dnx * u_loc[off];
                    eyy += dny * u_loc[off + 1];
                    gxy += dny * u_loc[off] + dnx * u_loc[off + 1];

                    kxx += dnx * u_loc[off + 4];
                    kyy += -dny * u_loc[off + 3];
                    kxy += -dnx * u_loc[off + 3] + dny * u_loc[off + 4];
                }
                gp_mem[gi] = [c_el * (exx + nu * eyy), c_el * (eyy + nu * exx), g_el * gxy];
                let half_t = 0.5 * t;
                gp_bnd[gi] = [
                    half_t * c_el * (kxx + nu * kyy),
                    half_t * c_el * (kyy + nu * kxx),
                    half_t * g_el * kxy,
                ];
            }

            let s3 = 3.0_f64.sqrt();
            let corner_nat = [(-s3, -s3), (s3, -s3), (s3, s3), (-s3, s3)];
            let mut top_c = [[0.0f64; 3]; 4];
            let mut bot_c = [[0.0f64; 3]; 4];
            for (ci, &(xi, eta)) in corner_nat.iter().enumerate() {
                let w = [
                    0.25 * (1.0 - xi) * (1.0 - eta),
                    0.25 * (1.0 + xi) * (1.0 - eta),
                    0.25 * (1.0 + xi) * (1.0 + eta),
                    0.25 * (1.0 - xi) * (1.0 + eta),
                ];
                for g in 0..4 {
                    for c in 0..3 {
                        top_c[ci][c] += w[g] * (gp_mem[g][c] + gp_bnd[g][c]);
                        bot_c[ci][c] += w[g] * (gp_mem[g][c] - gp_bnd[g][c]);
                    }
                }
            }
            Ok::<_, String>((r3, area, top_c, bot_c))
        })
        .collect::<Result<Vec<_>, _>>()?;

    // 2. Build smooth area-weighted nodal normal & consistent tangent basis (t1, t2)
    let mut n_sum = vec![[0.0f64; 3]; node_count];
    for (q, (r3, area, _, _)) in quad_data.iter().enumerate() {
        let w = area.max(1e-24);
        let b = q * 4;
        for a in 0..4 {
            let n = quad_conn[b + a] as usize;
            n_sum[n][0] += r3[2][0] * w;
            n_sum[n][1] += r3[2][1] * w;
            n_sum[n][2] += r3[2][2] * w;
        }
    }

    let mut nodal_t1 = vec![[1.0, 0.0, 0.0]; node_count];
    let mut nodal_t2 = vec![[0.0, 1.0, 0.0]; node_count];
    for n in 0..node_count {
        let nn = normalize3(n_sum[n]).unwrap_or([0.0, 1.0, 0.0]);
        let ref_v = if nn[0].abs() < 0.85 { [1.0, 0.0, 0.0] } else { [0.0, 0.0, 1.0] };
        let p = dot3(ref_v, nn);
        let t1 = normalize3([ref_v[0] - p * nn[0], ref_v[1] - p * nn[1], ref_v[2] - p * nn[2]])
            .unwrap_or([1.0, 0.0, 0.0]);
        let t2 = cross3(nn, t1);
        nodal_t1[n] = t1;
        nodal_t2[n] = t2;
    }

    // 3. Rotate each quad's corner 2D stress tensor into the node's shared tangent frame & average
    let rotate_2d_stress = |s: [f64; 3], e1: [f64; 3], e2: [f64; 3], t1: [f64; 3], t2: [f64; 3]| -> [f64; 3] {
        let r11 = dot3(t1, e1);
        let r12 = dot3(t1, e2);
        let l1 = r11.hypot(r12).max(1e-12);
        let (c1, s1) = (r11 / l1, r12 / l1);

        let r21 = dot3(t2, e1);
        let r22 = dot3(t2, e2);
        let l2 = r21.hypot(r22).max(1e-12);
        let (c2, s2) = (r21 / l2, r22 / l2);

        [
            c1 * c1 * s[0] + s1 * s1 * s[1] + 2.0 * c1 * s1 * s[2],
            c2 * c2 * s[0] + s2 * s2 * s[1] + 2.0 * c2 * s2 * s[2],
            c1 * c2 * s[0] + s1 * s2 * s[1] + (c1 * s2 + s1 * c2) * s[2],
        ]
    };

    let mut top_sum = vec![[0.0f64; 3]; node_count];
    let mut bot_sum = vec![[0.0f64; 3]; node_count];
    let mut w_sum = vec![0.0f64; node_count];

    for (q, (r3, area, top_c, bot_c)) in quad_data.iter().enumerate() {
        let w = area.max(1e-24);
        let b = q * 4;
        for a in 0..4 {
            let n = quad_conn[b + a] as usize;
            let rt = rotate_2d_stress(top_c[a], r3[0], r3[1], nodal_t1[n], nodal_t2[n]);
            let rb = rotate_2d_stress(bot_c[a], r3[0], r3[1], nodal_t1[n], nodal_t2[n]);
            w_sum[n] += w;
            for c in 0..3 {
                top_sum[n][c] += rt[c] * w;
                bot_sum[n][c] += rb[c] * w;
            }
        }
    }

    for n in 0..node_count {
        if w_sum[n] > 0.0 {
            let inv = 1.0 / w_sum[n];
            for c in 0..3 {
                top_sum[n][c] *= inv;
                bot_sum[n][c] *= inv;
            }
        }
    }

    Ok((top_sum, bot_sum))
}
