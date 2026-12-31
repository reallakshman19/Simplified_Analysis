use crate::elements::{
    compute_element_stiffness, recover_element_stresses_and_forces, ElasticConstants,
};
use crate::frames::{norm3, normalize3};
use crate::modal::{solve_modal, ModalConfig, ModeSummary};
use crate::stress::von_mises_from_tensor;
use crate::types::{BoundaryConstraint, ElementType, MaterialProps};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum HarmonicExcitation {
    /// Uniform harmonic base acceleration (m/s^2 amplitude) along `direction`
    BaseAcceleration {
        direction: [f64; 3],
        amplitude_m_s2: f64,
    },
    /// Uniform harmonic mainline pipe vibration velocity (m/s zero-to-peak amplitude) along `direction`
    /// Converts internally to frequency-dependent base acceleration a(w) = w * v_base.
    BaseVelocity {
        direction: [f64; 3],
        amplitude_m_s: f64,
    },
    /// Direct nodal harmonic force vector applied at a list of nodes (split evenly across nodes)
    NodalForce {
        node_indices: Vec<u32>,
        force_amplitude_n: [f64; 3],
    },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ModalHarmonicConfig {
    pub element_type: ElementType,
    pub material: MaterialProps,
    pub constraints: Vec<BoundaryConstraint>,
    pub excitation: HarmonicExcitation,
    /// Number of lowest modes to include in modal superposition (e.g. 6..20)
    pub num_modes: usize,
    /// Uniform modal damping ratio zeta (e.g. 0.02 = 2% for steel piping)
    pub damping_ratio: f64,
    pub freq_min_hz: f64,
    pub freq_max_hz: f64,
    pub num_freq_steps: usize,
    /// Optional explicit probe node index for FRF displacement readout (defaults to max-response node)
    pub probe_node_index: Option<usize>,
    pub num_threads: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HarmonicFrequencyPoint {
    pub frequency_hz: f64,
    pub max_disp_m: f64,
    pub probe_disp_m: f64,
    pub probe_phase_deg: f64,
    pub max_von_mises_pa: f64,
}

#[derive(Debug, Clone)]
pub struct ModalHarmonicOutput {
    pub dof_count: usize,
    pub modes: Vec<ModeSummary>,
    pub frf: Vec<HarmonicFrequencyPoint>,
    pub peak_frequency_hz: f64,
    pub peak_disp_m: f64,
    pub peak_von_mises_pa: f64,
    pub peak_node_index: usize,
    /// Zero-to-peak displacement amplitude envelope [|ux|, |uy|, |uz|, ...] at peak_frequency_hz
    pub peak_disp_f32: Vec<f32>,
    /// Zero-to-peak cyclic Von Mises stress amplitude per node (Pa) at peak_frequency_hz
    pub peak_von_mises_f32: Vec<f32>,
}

/// Evaluates the exact maximum Von Mises stress over a harmonic phase cycle theta in [0, pi)
/// for a complex stress tensor S(theta) = Re * cos(theta) - Im * sin(theta).
#[inline]
fn cyclic_peak_von_mises(re: [f64; 6], im: [f64; 6]) -> f64 {
    // Von Mises^2(theta) = A + B*cos(2*theta) + C*sin(2*theta) -> exact analytical max = sqrt(A + hypot(B, C))
    let vm_re_sq = {
        let v = von_mises_from_tensor(re);
        v * v
    };
    let vm_im_sq = {
        let v = von_mises_from_tensor(im);
        v * v
    };
    // Cross-invariant I_cross = 0.5*((r0-r1)(i0-i1) + (r1-r2)(i1-i2) + (r2-r0)(i2-i0)) + 3*(r3*i3+r4*i4+r5*i5)
    let cross = 0.5
        * ((re[0] - re[1]) * (im[0] - im[1])
            + (re[1] - re[2]) * (im[1] - im[2])
            + (re[2] - re[0]) * (im[2] - im[0]))
        + 3.0 * (re[3] * im[3] + re[4] * im[4] + re[5] * im[5]);

    let a = 0.5 * (vm_re_sq + vm_im_sq);
    let b = 0.5 * (vm_re_sq - vm_im_sq);
    let c = -cross;
    (a + b.hypot(c)).max(0.0).sqrt()
}

/// Computes volume-weighted nodal 6-component modal stress tensors for a single mode shape.
fn compute_modal_nodal_stresses(
    node_coords: &[f64],
    elem_conn: &[u32],
    elem_type: ElementType,
    ec: &ElasticConstants,
    elem_kes: &[Vec<f64>],
    phi_mode: &[f64],
) -> Vec<[f64; 6]> {
    let node_count = node_coords.len() / 3;
    let stride = match elem_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    let elem_count = elem_conn.len() / stride;

    let recoveries: Vec<_> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            recover_element_stresses_and_forces(
                node_coords,
                nodes,
                elem_type,
                ec,
                phi_mode,
                &elem_kes[e],
            )
        })
        .collect();

    let mut stress_sum = vec![[0.0f64; 6]; node_count];
    let mut vol_weight = vec![0.0f64; node_count];
    for (e, rec) in recoveries.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        let w = rec.volume_m3.max(1e-24);
        for a in 0..stride {
            let n = nodes[a] as usize;
            vol_weight[n] += w;
            for c in 0..6 {
                stress_sum[n][c] += rec.nodal_stresses[a][c] * w;
            }
        }
    }
    for n in 0..node_count {
        if vol_weight[n] > 0.0 {
            let inv = 1.0 / vol_weight[n];
            for c in 0..6 {
                stress_sum[n][c] *= inv;
            }
        }
    }
    stress_sum
}

pub fn solve_modal_harmonic(
    node_coords: &[f64],
    elem_conn: &[u32],
    config: &ModalHarmonicConfig,
) -> Result<ModalHarmonicOutput, String> {
    if !config.damping_ratio.is_finite() || config.damping_ratio <= 0.0 || config.damping_ratio >= 1.0 {
        return Err("Modal damping ratio zeta must lie in (0, 1).".into());
    }
    if config.freq_max_hz <= config.freq_min_hz || config.freq_min_hz < 0.0 {
        return Err("Harmonic sweep requires 0 <= freq_min_hz < freq_max_hz.".into());
    }

    let node_count = node_coords.len() / 3;
    let dof_count = node_count * 3;
    let stride = match config.element_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    let elem_count = elem_conn.len() / stride;

    // 1. Extract real normal modes via existing faer shift-invert subspace solver
    let modal_out = solve_modal(
        node_coords,
        elem_conn,
        &ModalConfig {
            element_type: config.element_type,
            material: config.material,
            constraints: config.constraints.clone(),
            num_modes: config.num_modes,
            shift_omega_sq: Some(0.0),
            max_iterations: Some(40),
            rel_tol: Some(1e-7),
            num_threads: config.num_threads,
        },
    )?;

    let m_count = modal_out.modes.len();
    let ec = ElasticConstants::from_material(&config.material)?;

    // 2. Precompute element stiffness matrices & per-mode nodal stress tensors once
    let elem_kes: Vec<Vec<f64>> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            Ok::<_, String>(
                compute_element_stiffness(
                    node_coords,
                    nodes,
                    config.element_type,
                    &ec,
                    None,
                    config.material.density_kg_m3,
                )?
                .ke,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut mode_shapes_f64: Vec<Vec<f64>> = Vec::with_capacity(m_count);
    let mut mode_stresses: Vec<Vec<[f64; 6]>> = Vec::with_capacity(m_count);

    for r in 0..m_count {
        let slice = &modal_out.mode_shapes_f32[r * dof_count..(r + 1) * dof_count];
        let phi: Vec<f64> = slice.iter().map(|&v| v as f64).collect();
        let stresses = compute_modal_nodal_stresses(
            node_coords,
            elem_conn,
            config.element_type,
            &ec,
            &elem_kes,
            &phi,
        );
        mode_shapes_f64.push(phi);
        mode_stresses.push(stresses);
    }

    // 3. Compute modal forcing coefficients F_modal[r] (for BaseVelocity, scaled by omega during sweep)
    let mut base_modal_coeff = vec![0.0f64; m_count];
    let mut multiply_by_omega = false;
    match &config.excitation {
        HarmonicExcitation::BaseAcceleration {
            direction,
            amplitude_m_s2,
        } => {
            let d = normalize3(*direction)?;
            for (r, m) in modal_out.modes.iter().enumerate() {
                let gamma = m.participation_factors[0] * d[0]
                    + m.participation_factors[1] * d[1]
                    + m.participation_factors[2] * d[2];
                base_modal_coeff[r] = -gamma * *amplitude_m_s2;
            }
        }
        HarmonicExcitation::BaseVelocity {
            direction,
            amplitude_m_s,
        } => {
            let d = normalize3(*direction)?;
            multiply_by_omega = true;
            for (r, m) in modal_out.modes.iter().enumerate() {
                let gamma = m.participation_factors[0] * d[0]
                    + m.participation_factors[1] * d[1]
                    + m.participation_factors[2] * d[2];
                base_modal_coeff[r] = -gamma * *amplitude_m_s;
            }
        }
        HarmonicExcitation::NodalForce {
            node_indices,
            force_amplitude_n,
        } => {
            if node_indices.is_empty() {
                return Err("NodalForce harmonic excitation requires at least one node.".into());
            }
            let scale = 1.0 / node_indices.len() as f64;
            let f_per = [
                force_amplitude_n[0] * scale,
                force_amplitude_n[1] * scale,
                force_amplitude_n[2] * scale,
            ];
            for r in 0..m_count {
                let mut proj = 0.0;
                for &idx in node_indices {
                    let i = idx as usize;
                    if i >= node_count {
                        return Err(format!("Harmonic force node index {i} out of bounds."));
                    }
                    proj += mode_shapes_f64[r][i * 3] * f_per[0]
                        + mode_shapes_f64[r][i * 3 + 1] * f_per[1]
                        + mode_shapes_f64[r][i * 3 + 2] * f_per[2];
                }
                base_modal_coeff[r] = proj;
            }
        }
    }

    // 4. Build frequency sweep grid (uniform steps + exact modal eigenfrequencies inside range so peaks are never missed!)
    let n_steps = config.num_freq_steps.clamp(10, 1000);
    let mut freqs: Vec<f64> = (0..=n_steps)
        .map(|i| {
            config.freq_min_hz
                + (config.freq_max_hz - config.freq_min_hz) * (i as f64 / n_steps as f64)
        })
        .collect();
    for m in &modal_out.modes {
        if m.frequency_hz >= config.freq_min_hz && m.frequency_hz <= config.freq_max_hz {
            freqs.push(m.frequency_hz);
        }
    }
    freqs.sort_by(|a, b| a.total_cmp(b));
    freqs.dedup_by(|a, b| (*a - *b).abs() < 1e-6);

    // Choose default probe node as node with largest Mode-1 amplitude
    let probe_node = config.probe_node_index.filter(|&i| i < node_count).unwrap_or_else(|| {
        let mut best_n = 0usize;
        let mut best_amp = 0.0f64;
        for n in 0..node_count {
            let a = norm3([
                mode_shapes_f64[0][n * 3],
                mode_shapes_f64[0][n * 3 + 1],
                mode_shapes_f64[0][n * 3 + 2],
            ]);
            if a > best_amp {
                best_amp = a;
                best_n = n;
            }
        }
        best_n
    });

    // 5. Evaluate complex FRF across sweep in parallel
    let zeta = config.damping_ratio;
    let frf_eval = |freq_hz: f64| -> (HarmonicFrequencyPoint, Vec<(f64, f64)>) {
        let w = 2.0 * PI * freq_hz;
        let w_sq = w * w;
        let mut q_complex = Vec::with_capacity(m_count);
        for (r, m) in modal_out.modes.iter().enumerate() {
            let wr = m.omega_rad_s;
            let num = if multiply_by_omega {
                base_modal_coeff[r] * w
            } else {
                base_modal_coeff[r]
            };
            let den_re = wr * wr - w_sq;
            let den_im = 2.0 * zeta * wr * w;
            let denom = (den_re * den_re + den_im * den_im).max(1e-30);
            q_complex.push((num * den_re / denom, -num * den_im / denom));
        }

        let mut max_disp = 0.0f64;
        let mut max_vm = 0.0f64;
        let mut probe_disp = 0.0f64;
        let mut probe_phase_deg = 0.0f64;

        for n in 0..node_count {
            let (mut urx, mut ury, mut urz) = (0.0, 0.0, 0.0);
            let (mut uix, mut uiy, mut uiz) = (0.0, 0.0, 0.0);
            let mut s_re = [0.0; 6];
            let mut s_im = [0.0; 6];
            for r in 0..m_count {
                let (qr, qi) = q_complex[r];
                let px = mode_shapes_f64[r][n * 3];
                let py = mode_shapes_f64[r][n * 3 + 1];
                let pz = mode_shapes_f64[r][n * 3 + 2];
                urx += qr * px; uix += qi * px;
                ury += qr * py; uiy += qi * py;
                urz += qr * pz; uiz += qi * pz;

                let st = mode_stresses[r][n];
                for c in 0..6 {
                    s_re[c] += qr * st[c];
                    s_im[c] += qi * st[c];
                }
            }
            let d_mag = (urx * urx + uix * uix + ury * ury + uiy * uiy + urz * urz + uiz * uiz).sqrt();
            if d_mag > max_disp {
                max_disp = d_mag;
            }
            if n == probe_node {
                probe_disp = d_mag;
                let dom_re = if urx.abs() >= ury.abs() && urx.abs() >= urz.abs() {
                    urx
                } else if ury.abs() >= urz.abs() {
                    ury
                } else {
                    urz
                };
                let dom_im = if urx.abs() >= ury.abs() && urx.abs() >= urz.abs() {
                    uix
                } else if ury.abs() >= urz.abs() {
                    uiy
                } else {
                    uiz
                };
                probe_phase_deg = dom_im.atan2(dom_re).to_degrees();
            }
            let vm = cyclic_peak_von_mises(s_re, s_im);
            if vm > max_vm {
                max_vm = vm;
            }
        }

        (
            HarmonicFrequencyPoint {
                frequency_hz: freq_hz,
                max_disp_m: max_disp,
                probe_disp_m: probe_disp,
                probe_phase_deg,
                max_von_mises_pa: max_vm,
            },
            q_complex,
        )
    };

    let evaluated: Vec<_> = freqs.par_iter().map(|&f| frf_eval(f)).collect();

    let mut peak_idx = 0usize;
    let mut peak_vm = -1.0f64;
    for (i, (pt, _)) in evaluated.iter().enumerate() {
        if pt.max_von_mises_pa > peak_vm {
            peak_vm = pt.max_von_mises_pa;
            peak_idx = i;
        }
    }

    let peak_frequency_hz = evaluated[peak_idx].0.frequency_hz;
    let peak_disp_m = evaluated[peak_idx].0.max_disp_m;
    let peak_von_mises_pa = evaluated[peak_idx].0.max_von_mises_pa;
    let peak_q = &evaluated[peak_idx].1;
    let mut peak_disp_f32 = Vec::with_capacity(dof_count);
    let mut peak_von_mises_f32 = Vec::with_capacity(node_count);

    for n in 0..node_count {
        let (mut urx, mut ury, mut urz) = (0.0, 0.0, 0.0);
        let (mut uix, mut uiy, mut uiz) = (0.0, 0.0, 0.0);
        let mut s_re = [0.0; 6];
        let mut s_im = [0.0; 6];
        for r in 0..m_count {
            let (qr, qi) = peak_q[r];
            let px = mode_shapes_f64[r][n * 3];
            let py = mode_shapes_f64[r][n * 3 + 1];
            let pz = mode_shapes_f64[r][n * 3 + 2];
            urx += qr * px; uix += qi * px;
            ury += qr * py; uiy += qi * py;
            urz += qr * pz; uiz += qi * pz;
            let st = mode_stresses[r][n];
            for c in 0..6 {
                s_re[c] += qr * st[c];
                s_im[c] += qi * st[c];
            }
        }
        // Signed real-dominant harmonic envelope for intuitive viewport deformation display
        let sx = urx.hypot(uix) * if urx >= 0.0 { 1.0 } else { -1.0 };
        let sy = ury.hypot(uiy) * if ury >= 0.0 { 1.0 } else { -1.0 };
        let sz = urz.hypot(uiz) * if urz >= 0.0 { 1.0 } else { -1.0 };
        peak_disp_f32.push(sx as f32);
        peak_disp_f32.push(sy as f32);
        peak_disp_f32.push(sz as f32);
        peak_von_mises_f32.push(cyclic_peak_von_mises(s_re, s_im) as f32);
    }

    let frf: Vec<HarmonicFrequencyPoint> = evaluated.into_iter().map(|(pt, _)| pt).collect();

    Ok(ModalHarmonicOutput {
        dof_count,
        modes: modal_out.modes,
        frf,
        peak_frequency_hz,
        peak_disp_m,
        peak_von_mises_pa,
        peak_node_index: probe_node,
        peak_disp_f32,
        peak_von_mises_f32,
    })
}
