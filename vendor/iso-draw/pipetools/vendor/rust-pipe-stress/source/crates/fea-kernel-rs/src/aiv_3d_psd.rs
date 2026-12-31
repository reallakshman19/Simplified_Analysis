use crate::fatigue::{bs7608_curve_params, Bs7608WeldClass};
use crate::frames::{cross3, normalize3};
use crate::psd::gamma_fn;
use crate::shell_mitc4::{
    recover_shell_nodal_surface_tensors, solve_shell_modal_band, ShellModalBandConfig,
    ShellModalConfig,
};
use crate::tee_shell_mesh::{generate_conformal_pipe_tee_mesh, TeeShellMesh, TeeShellMeshConfig};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::f64::consts::{PI, SQRT_2};

/// Standard IEC 61260 / IEC 60534-8-3 1/3-octave center frequencies (Hz) spanning the AIV band.
pub const ONE_THIRD_OCTAVE_HZ: [f64; 14] = [
    200.0, 250.0, 315.0, 400.0, 500.0, 630.0, 800.0, 1000.0, 1250.0, 1600.0, 2000.0, 2500.0,
    3150.0, 4000.0,
];

/// Exact zeros alpha'_{m,n} of J'_m(x) = 0 for cylindrical acoustic waveguide duct modes (m = circumferential, n = radial).
/// Plane wave is (0,0) with alpha' = 0.0; higher-order modes cut on at f_{mn} = alpha'_{mn} * c / (2*pi*R_i).
pub const DUCT_WAVEGUIDE_MODES: [(usize, usize, f64); 9] = [
    (0, 0, 0.0000), // Plane wave (uniform circumferential)
    (1, 0, 1.8412), // 1st dipole
    (2, 0, 3.0542), // 1st quadrupole (ovalling n=2 shell coupler!)
    (0, 1, 3.8317), // 1st radial axisymmetric
    (3, 0, 4.2012), // Triangular n=3 shell coupler
    (4, 0, 5.3176), // Rectangular n=4 shell coupler
    (1, 1, 5.3314),
    (5, 0, 6.4156), // Pentagonal n=5 shell coupler
    (2, 1, 6.7061),
];

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Iec60534AcousticSpec {
    /// Upstream absolute pressure P1 (Pa)
    pub p1_pa: f64,
    /// Downstream absolute pressure P2 (Pa)
    pub p2_pa: f64,
    /// Gas mass flow rate W (kg/s)
    pub mass_flow_kg_s: f64,
    /// Upstream gas temperature T1 (K)
    pub temp_k: f64,
    /// Molecular weight MW (kg/kmol, e.g. 19.5 for natural gas, 28.97 for air)
    pub molecular_weight: f64,
    /// Ratio of specific heats gamma = Cp/Cv (default 1.3)
    pub gamma: Option<f64>,
    /// Valve pressure recovery factor F_L (default 0.85 for globe/BDV, 0.65 for ball/butterfly)
    pub fl_factor: Option<f64>,
    /// Valve style modifier F_d (default 0.45 for single-stage trim, 0.15 for multi-hole cage)
    pub fd_modifier: Option<f64>,
    /// Downstream header internal diameter D_i (mm)
    pub pipe_id_mm: f64,
    /// Downstream acoustic propagation attenuation before junction (dB, >= 0)
    pub upstream_attenuation_db: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct IecBandPoint {
    pub center_freq_hz: f64,
    pub bandwidth_hz: f64,
    pub band_pwl_db: f64,
    pub wall_pressure_psd_pa2_hz: f64,
    pub cut_on_mode_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct DuctCutOnMode {
    pub circ_m: usize,
    pub radial_n: usize,
    pub bessel_zero: f64,
    pub cut_on_freq_hz: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Iec60534SpectrumResult {
    pub regime: u8,
    pub pressure_ratio_p1_p2: f64,
    pub gas_density_downstream_kg_m3: f64,
    pub speed_of_sound_m_s: f64,
    pub mechanical_stream_power_w: f64,
    pub acoustic_efficiency: f64,
    pub total_internal_pwl_db: f64,
    pub peak_frequency_hz: f64,
    pub total_wall_rms_pressure_pa: f64,
    pub cut_on_modes: Vec<DuctCutOnMode>,
    pub bands: Vec<IecBandPoint>,
}

/// Computes the IEC 60534-8-3 aerodynamic valve internal sound power level L_W (dB),
/// 5-regime acoustic efficiency eta, Strouhal peak frequency f_p, cylindrical duct cut-on
/// frequencies f_{mn}, and 1/3-octave internal wall pressure PSD S_pp(f) [Pa^2/Hz].
pub fn compute_iec60534_8_3_spectrum(spec: &Iec60534AcousticSpec) -> Result<Iec60534SpectrumResult, String> {
    if spec.p1_pa <= spec.p2_pa || spec.p2_pa <= 1e3 || spec.mass_flow_kg_s <= 1e-6 {
        return Err("IEC 60534-8-3 requires P1 > P2 > 1 kPa and positive mass flow.".into());
    }
    let gamma = spec.gamma.unwrap_or(1.3).clamp(1.05, 1.67);
    let fl = spec.fl_factor.unwrap_or(0.85).clamp(0.4, 0.98);
    let fd = spec.fd_modifier.unwrap_or(0.45).clamp(0.05, 1.0);
    let mw = spec.molecular_weight.max(2.0);
    let t1 = spec.temp_k.max(120.0);
    let r_spec = 8314.46 / mw;

    let c2 = (gamma * r_spec * t1).sqrt();
    let rho1 = spec.p1_pa / (r_spec * t1);
    let rho2 = spec.p2_pa / (r_spec * t1);

    let di_m = (spec.pipe_id_mm * 0.001).max(0.02);
    let ri_m = 0.5 * di_m;
    let area = PI * ri_m * ri_m;

    // IEC 60534-8-3 pressure ratio breakpoints
    let pr = spec.p1_pa / spec.p2_pa;
    let pr_crit = (0.5 * (gamma + 1.0)).powf(gamma / (gamma - 1.0));
    // Vena contracta critical ratio (p1 / p_vc_crit) and Regime II/III/IV/V transition ratios
    let pr_vc_crit = pr_crit / (1.0 - fl * fl * (1.0 - 1.0 / pr_crit)).max(0.05);
    let pr_break = (1.0 / 0.34_f64).max(pr_vc_crit * 1.45); // ~2.94
    let pr_mach_disk = pr_break * 2.4;
    let pr_reg5 = 22.0;

    let alpha_eff = 1.0 / fl.powi(2);
    let eta_i_base = 1e-4;
    let mj_from_pr = |p_rat: f64| -> f64 {
        (((2.0 / (gamma - 1.0)) * (p_rat.powf((gamma - 1.0) / gamma) - 1.0)).max(1.0)).sqrt()
    };
    let eta_break = eta_i_base * (pr_break / pr_vc_crit).powf(3.6 * fl * fl) * fl * fl;
    let m_break = mj_from_pr(pr_break);
    let m_mach = mj_from_pr(pr_mach_disk);
    let m_reg5 = mj_from_pr(pr_reg5);
    let eta_5 = (eta_i_base * 0.85 * fl * fl * 6.6_f64.powf(2.0)).min(0.015);
    let eta_mach = eta_5 * (m_mach / m_reg5).powi(2);

    let (regime, u_vc, eta) = if pr < pr_vc_crit {
        // Regime I: Subsonic flow through vena contracta
        let dp_vc = (spec.p1_pa - spec.p2_pa) / (fl * fl);
        let p_vc = (spec.p1_pa - dp_vc).max(spec.p2_pa * 0.5);
        let u = ((2.0 * gamma / (gamma - 1.0)) * r_spec * t1 * (1.0 - (p_vc / spec.p1_pa).powf((gamma - 1.0) / gamma)))
            .max(1.0)
            .sqrt();
        let ma_vc = (u / c2).min(0.99);
        let eta_1 = eta_i_base * fl * fl * ma_vc.powf(3.6);
        (1u8, u, eta_1)
    } else if pr < pr_break {
        // Regime II: Choked flow with weak shock-cell interaction
        let eta_2 = eta_i_base * (pr / pr_vc_crit).powf(3.6 * fl * fl) * fl * fl;
        (2u8, c2, eta_2)
    } else if pr < pr_mach_disk {
        // Regime III: Strong shock turbulence (smooth C0 transition into Mach-disk regime)
        let m_j = mj_from_pr(pr);
        let t_rel = ((m_j - m_break) / (m_mach - m_break).max(1e-6)).clamp(0.0, 1.0);
        let eta_3 = eta_break * (eta_mach / eta_break.max(1e-12)).powf(t_rel);
        (3u8, c2 * m_j.min(2.2), eta_3)
    } else if pr < pr_reg5 {
        // Regime IV: Mach disk formation (continuous quadratic M_j scaling into Regime V plateau)
        let m_j = mj_from_pr(pr);
        let eta_4 = eta_5 * (m_j / m_reg5).powi(2);
        (4u8, c2 * m_j.min(2.6), eta_4)
    } else {
        // Regime V: Constant efficiency plateau
        (5u8, c2 * 2.6, eta_5)
    };

    let eta_clamped = (eta * alpha_eff.sqrt().min(1.6)).clamp(1e-9, 0.02);
    let w_mech = 0.5 * spec.mass_flow_kg_s * u_vc * u_vc;
    let w_acoust_src = eta_clamped * w_mech;
    let atten_db = spec.upstream_attenuation_db.unwrap_or(0.0).max(0.0);
    let pwl_total_db = (10.0 * (w_acoust_src / 1e-12).max(1.0).log10() - atten_db).max(0.0);
    let w_acoust_local = 1e-12 * 10.0_f64.powf(pwl_total_db / 10.0);

    // Effective jet diameter d_j from mass flow & vena contracta state -> IEC Strouhal peak frequency f_p
    let d_jet = ((4.0 * spec.mass_flow_kg_s) / (PI * rho1.max(0.1) * u_vc.max(10.0))).sqrt().max(0.005);
    let st_peak = if regime == 1 { 0.2 } else { 0.22 };
    let f_peak = ((st_peak * u_vc) / (fd * d_jet)).clamp(250.0, 3800.0);

    // Cylindrical duct cut-on frequencies f_{mn} = alpha'_{mn} * c / (2*pi*R_i)
    let cut_on_modes: Vec<DuctCutOnMode> = DUCT_WAVEGUIDE_MODES
        .iter()
        .map(|&(m, n, az)| DuctCutOnMode {
            circ_m: m,
            radial_n: n,
            bessel_zero: az,
            cut_on_freq_hz: (az * c2) / (2.0 * PI * ri_m),
        })
        .collect();

    // IEC 60534-8-3 broadband spectral shape function (peaked at f_peak, +6 dB/oct below, -4 dB/oct above)
    // Normalized exactly so sum_i(W_band_i) == w_acoust_local!
    let mut raw_weights = Vec::with_capacity(ONE_THIRD_OCTAVE_HZ.len());
    let mut w_sum = 0.0;
    for &fc in &ONE_THIRD_OCTAVE_HZ {
        let ratio = fc / f_peak;
        let shape = 1.0 / (1.0 + (ratio * 0.5).powf(2.5) + (0.5 / ratio).powf(3.5));
        let bw = fc * (2.0_f64.powf(1.0 / 6.0) - 2.0_f64.powf(-1.0 / 6.0)); // exact 1/3-octave bandwidth ~ 0.2316*fc
        let e_w = shape * bw;
        raw_weights.push((fc, bw, e_w));
        w_sum += e_w;
    }

    let mut bands = Vec::with_capacity(ONE_THIRD_OCTAVE_HZ.len());
    let mut p_sq_total = 0.0;

    for (fc, bw, ew) in raw_weights {
        let w_band = w_acoust_local * (ew / w_sum.max(1e-30));
        let band_pwl_db = 10.0 * (w_band / 1e-12).max(1.0).log10();
        let intensity = w_band / area;
        // Internal mean-square acoustic pressure in band: <p^2>_band = rho2 * c2 * I_band (times 2 for wall reflection)
        let p_sq_band = 2.0 * rho2 * c2 * intensity;
        p_sq_total += p_sq_band;
        let spp = p_sq_band / bw.max(1e-6);
        let cut_count = cut_on_modes.iter().filter(|m| m.cut_on_freq_hz <= fc).count();

        bands.push(IecBandPoint {
            center_freq_hz: fc,
            bandwidth_hz: bw,
            band_pwl_db,
            wall_pressure_psd_pa2_hz: spp,
            cut_on_mode_count: cut_count,
        });
    }

    Ok(Iec60534SpectrumResult {
        regime,
        pressure_ratio_p1_p2: pr,
        gas_density_downstream_kg_m3: rho2,
        speed_of_sound_m_s: c2,
        mechanical_stream_power_w: w_mech,
        acoustic_efficiency: eta_clamped,
        total_internal_pwl_db: pwl_total_db,
        peak_frequency_hz: f_peak,
        total_wall_rms_pressure_pa: p_sq_total.max(0.0).sqrt(),
        cut_on_modes,
        bands,
    })
}

/// Exact Preumont / Segalman multiaxial Equivalent Von Mises PSD from a complex 2D surface
/// stress tensor [s_xx, s_yy, t_xy] (real & imag parts) for a single wave polarization:
/// S_eqv = |s_xx|^2 + |s_yy|^2 - Re(s_xx * conj(s_yy)) + 3*|t_xy|^2.
#[inline]
pub fn preumont_segalman_vm_psd_unit(s_re: [f64; 3], s_im: [f64; 3]) -> f64 {
    let sxx2 = s_re[0] * s_re[0] + s_im[0] * s_im[0];
    let syy2 = s_re[1] * s_re[1] + s_im[1] * s_im[1];
    let re_xy = s_re[0] * s_re[1] + s_im[0] * s_im[1];
    let txy2 = s_re[2] * s_re[2] + s_im[2] * s_im[2];
    (sxx2 + syy2 - re_xy + 3.0 * txy2).max(0.0)
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TeeAiv3dPsdConfig {
    pub mesh: TeeShellMeshConfig,
    pub acoustic: Iec60534AcousticSpec,
    pub youngs_modulus_pa: f64,
    pub poissons_ratio: f64,
    pub density_kg_m3: f64,
    pub damping_ratio: f64,
    pub weld_class: Bs7608WeldClass,
    pub scf: Option<f64>,
    pub exposure_hours: f64,
    pub freq_min_hz: f64,
    pub freq_max_hz: f64,
    pub modes_per_shift: Option<usize>,
    pub num_shifts: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeeAivPolarFatigueAngle {
    pub angle_deg: f64,
    pub header_rms_04t_mpa: f64,
    pub header_rms_10t_mpa: f64,
    pub header_hotspot_rms_mpa: f64,
    pub header_dirlik_life_hours: f64,
    pub branch_rms_04t_mpa: f64,
    pub branch_rms_10t_mpa: f64,
    pub branch_hotspot_rms_mpa: f64,
    pub branch_dirlik_life_hours: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeeAivPsdFreqPoint {
    pub frequency_hz: f64,
    pub wall_pressure_psd_pa2_hz: f64,
    pub governing_hotspot_psd_mpa2_hz: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeeAiv3dPsdResult {
    pub node_count: usize,
    pub quad_count: usize,
    pub dof_count: usize,
    pub extracted_mode_count: usize,
    pub mode_frequencies_hz: Vec<f64>,
    pub iec_spectrum: Iec60534SpectrumResult,
    pub max_nodal_rms_vm_mpa: f64,
    pub governing_header_hotspot_rms_mpa: f64,
    pub governing_branch_hotspot_rms_mpa: f64,
    pub governing_hotspot_angle_deg: f64,
    pub governing_dirlik_life_hours: f64,
    pub governing_rayleigh_life_hours: f64,
    pub governing_dirlik_damage: f64,
    pub passes_dirlik: bool,
    pub polar_fatigue: Vec<TeeAivPolarFatigueAngle>,
    pub governing_psd_curve: Vec<TeeAivPsdFreqPoint>,
    /// 3D mesh + per-node 1-sigma RMS Von Mises stress (Pa) for direct Three.js contour rendering
    pub node_coords_f32: Vec<f32>,
    pub quad_conn_u32: Vec<u32>,
    pub nodal_rms_vm_pa_f32: Vec<f32>,
    pub elem_region: Vec<u8>,
    pub weld_toe_ring: Vec<u32>,
}

fn interp_iec_spp(bands: &[IecBandPoint], f: f64) -> f64 {
    if bands.is_empty() { return 0.0; }
    if f <= bands[0].center_freq_hz { return bands[0].wall_pressure_psd_pa2_hz; }
    let last = &bands[bands.len() - 1];
    if f >= last.center_freq_hz { return last.wall_pressure_psd_pa2_hz; }
    for w in bands.windows(2) {
        if f >= w[0].center_freq_hz && f <= w[1].center_freq_hz {
            let frac = (f - w[0].center_freq_hz) / (w[1].center_freq_hz - w[0].center_freq_hz).max(1e-9);
            // Log-linear interpolation matches acoustic dB band interpolation cleanly
            let s0 = w[0].wall_pressure_psd_pa2_hz.max(1e-18).ln();
            let s1 = w[1].wall_pressure_psd_pa2_hz.max(1e-18).ln();
            return (s0 + frac * (s1 - s0)).exp();
        }
    }
    0.0
}

fn dirlik_and_rayleigh_from_moments(
    m0: f64,
    m1: f64,
    m2: f64,
    m4: f64,
    weld_class: Bs7608WeldClass,
    exposure_hours: f64,
) -> (f64, f64, f64, f64) {
    let rms_mpa = m0.max(0.0).sqrt();
    if rms_mpa <= 1e-9 || m2 <= 1e-30 {
        return (0.0, 1e12, 0.0, 1e12);
    }
    let e0 = (m2 / m0).sqrt();
    let ep = if m4 > 1e-30 { (m4 / m2).sqrt() } else { e0 };
    let gamma = if m4 > 1e-30 { (m2 / (m0 * m4).sqrt()).clamp(0.01, 1.0) } else { 1.0 };
    let xm = if m4 > 1e-30 { (m1 / m0) * (m2 / m4).sqrt() } else { gamma };

    let (m_slope, log10_c1, _) = bs7608_curve_params(weld_class);
    let c_sn = 10.0_f64.powf(log10_c1);
    let exposure_s = exposure_hours.max(1e-4) * 3600.0;

    let ray_rate = (e0 / c_sn) * (2.0 * SQRT_2 * rms_mpa).powf(m_slope) * gamma_fn(1.0 + 0.5 * m_slope);
    let ray_dmg = ray_rate * exposure_s;
    let ray_life = if ray_rate > 1e-24 { (1.0 / ray_rate) / 3600.0 } else { 1e12 };

    let d1 = (2.0 * (xm - gamma * gamma)) / (1.0 + gamma * gamma).max(1e-9);
    let r_dir = ((gamma - xm - d1 * d1) / (1.0 - gamma - d1 + d1 * d1).max(1e-9)).clamp(0.0, 1.0);
    let d2 = (1.0 - gamma - d1 + d1 * d1) / (1.0 - r_dir).max(1e-9);
    let d3 = (1.0 - d1 - d2).max(0.0);
    let q_dir = (1.25 * (gamma - d3 - d2 * r_dir) / d1.max(1e-9)).max(1e-6);

    let t1 = d1 * q_dir.powf(m_slope) * gamma_fn(1.0 + m_slope);
    let t2 = 2.0_f64.powf(0.5 * m_slope)
        * gamma_fn(1.0 + 0.5 * m_slope)
        * (d2 * r_dir.abs().powf(m_slope) + d3);
    let dir_rate = (ep / c_sn) * (2.0 * rms_mpa).powf(m_slope) * (t1 + t2).max(0.0);
    let dir_dmg = dir_rate * exposure_s;
    let dir_life = if dir_rate > 1e-24 { (1.0 / dir_rate) / 3600.0 } else { 1e12 };

    (dir_dmg, dir_life, ray_dmg, ray_life)
}

/// Runs the full industry-grade 3D AIV Pipe-Tee Shell Tensor-PSD Fatigue pipeline:
/// 1. IEC 60534-8-3 1/3-octave internal acoustic spectrum & cylindrical duct cut-on modes.
/// 2. Conformal 3D O-grid MITC4 pipe-tee mesh (header + optional pad + branch).
/// 3. Multi-shift indefinite `sp_lu` 3D shell modal extraction across the AIV band.
/// 4. Per-mode 3D nodal top & bottom surface Cauchy stress tensor recovery in shared tangent frames.
/// 5. Spatially correlated 3D travelling acoustic waveguide projection (complex modal forces).
/// 6. Complete cross-modal covariance & Preumont/Segalman Equivalent Von Mises PSD integration.
/// 7. 360-deg IIW 0.4t/1.0t weld-toe hot-spot Dirlik & Rayleigh fatigue life map.
pub fn run_tee_aiv_3d_psd_fatigue(cfg: &TeeAiv3dPsdConfig) -> Result<TeeAiv3dPsdResult, String> {
    if cfg.damping_ratio <= 0.0 || cfg.damping_ratio >= 0.5 {
        return Err("Modal damping ratio zeta must lie in (0, 0.5).".into());
    }
    if cfg.freq_max_hz <= cfg.freq_min_hz || cfg.freq_min_hz < 10.0 {
        return Err("Invalid AIV PSD frequency band.".into());
    }

    // 1. IEC 60534-8-3 internal acoustic spectrum
    let mut acoustic_spec = cfg.acoustic.clone();
    if acoustic_spec.pipe_id_mm <= 10.0 {
        acoustic_spec.pipe_id_mm = cfg.mesh.header_od_mm - 2.0 * cfg.mesh.header_wall_mm;
    }
    let iec = compute_iec60534_8_3_spectrum(&acoustic_spec)?;

    // 2. Conformal 3D O-grid pipe-tee shell mesh
    let tee: TeeShellMesh = generate_conformal_pipe_tee_mesh(&cfg.mesh)?;
    let node_count = tee.node_coords.len() / 3;
    let quad_count = tee.quad_conn.len() / 4;
    let dof_count = node_count * 6;

    // 3. Multi-shift indefinite sp_lu 3D shell modal extraction across AIV band
    let band_out = solve_shell_modal_band(&ShellModalBandConfig {
        base: ShellModalConfig {
            node_coords: tee.node_coords.clone(),
            quad_conn: tee.quad_conn.clone(),
            thickness_m: cfg.mesh.header_wall_mm * 0.001,
            elem_thickness_m: Some(tee.elem_thickness_m.clone()),
            youngs_modulus_pa: cfg.youngs_modulus_pa,
            poissons_ratio: cfg.poissons_ratio,
            density_kg_m3: cfg.density_kg_m3,
            supports: tee.supports.clone(),
            num_modes: cfg.modes_per_shift.unwrap_or(5),
            shift_freq_hz: Some(0.5 * (cfg.freq_min_hz + cfg.freq_max_hz)),
            max_iterations: Some(32),
            rel_tol: Some(1e-5),
        },
        freq_min_hz: cfg.freq_min_hz,
        freq_max_hz: cfg.freq_max_hz,
        modes_per_shift: cfg.modes_per_shift,
        num_shifts: cfg.num_shifts,
    })?;

    if band_out.modes.is_empty() {
        return Err("No converged 3D shell modes found inside the requested AIV frequency band.".into());
    }
    let m_count = band_out.modes.len();
    let mode_freqs: Vec<f64> = band_out.modes.iter().map(|m| m.frequency_hz).collect();

    // 4. Recover 3-component nodal surface Cauchy stress tensors (top & bottom) for every extracted 3D mode
    let mut mode_shapes_f64: Vec<Vec<f64>> = Vec::with_capacity(m_count);
    let mut mode_top_tensors: Vec<Vec<[f64; 3]>> = Vec::with_capacity(m_count);
    let mut mode_bot_tensors: Vec<Vec<[f64; 3]>> = Vec::with_capacity(m_count);

    for r in 0..m_count {
        let phi: Vec<f64> = band_out.mode_shapes_f32[r * dof_count..(r + 1) * dof_count]
            .iter()
            .map(|&v| v as f64)
            .collect();
        let (top_t, bot_t) = recover_shell_nodal_surface_tensors(
            &tee.node_coords,
            &tee.quad_conn,
            &tee.elem_thickness_m,
            cfg.youngs_modulus_pa,
            cfg.poissons_ratio,
            &phi,
        )?;
        mode_shapes_f64.push(phi);
        mode_top_tensors.push(top_t);
        mode_bot_tensors.push(bot_t);
    }

    // 5. Precompute per-quad normal pressure projection vectors onto every mode r:
    //    w_quad[q][r] = (area_q / 4) * sum_{a in quad} (phi_r(a) . normal_q)
    //    along with quad centroid (x_q, theta_q) for travelling acoustic wave phase e^{-i*kx*x} * cos/sin(m*theta)
    struct QuadWaveGeom {
        x: f64,
        theta: f64,
        is_branch: bool,
        modal_area_dot: Vec<f64>,
    }

    let quad_geoms: Vec<QuadWaveGeom> = (0..quad_count)
        .into_par_iter()
        .map(|q| {
            let b = q * 4;
            let mut p = [[0.0f64; 3]; 4];
            let mut nids = [0usize; 4];
            for a in 0..4 {
                let n = tee.quad_conn[b + a] as usize;
                nids[a] = n;
                p[a] = [tee.node_coords[n * 3], tee.node_coords[n * 3 + 1], tee.node_coords[n * 3 + 2]];
            }
            let d1 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
            let d2 = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]];
            let cr = cross3(d1, d2);
            let area = 0.5 * (cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2]).sqrt();
            let normal = normalize3(cr).unwrap_or([0.0, 1.0, 0.0]);
            let cx = 0.25 * (p[0][0] + p[1][0] + p[2][0] + p[3][0]);
            let cy = 0.25 * (p[0][1] + p[1][1] + p[2][1] + p[3][1]);
            let cz = 0.25 * (p[0][2] + p[1][2] + p[2][2] + p[3][2]);
            let is_branch = tee.elem_region[q] == 2;
            let theta = if is_branch { cz.atan2(cx) } else { cz.atan2(cy) };

            let mut modal_area_dot = Vec::with_capacity(m_count);
            for r in 0..m_count {
                let phi = &mode_shapes_f64[r];
                let mut sum_dot = 0.0;
                for &nid in &nids {
                    sum_dot += phi[nid * 6] * normal[0]
                        + phi[nid * 6 + 1] * normal[1]
                        + phi[nid * 6 + 2] * normal[2];
                }
                modal_area_dot.push(0.25 * area * sum_dot);
            }
            QuadWaveGeom { x: cx, theta, is_branch, modal_area_dot }
        })
        .collect();

    // 6. Build adaptive frequency grid clustered tightly around all extracted 3D shell eigenfrequencies
    let mut freqs: Vec<f64> = (0..=90)
        .map(|i| cfg.freq_min_hz + (cfg.freq_max_hz - cfg.freq_min_hz) * (i as f64 / 90.0))
        .collect();
    for &fn_hz in &mode_freqs {
        let bw = (2.0 * cfg.damping_ratio * fn_hz).max(1.5);
        for k in -10i32..=10 {
            let fp = fn_hz + (k as f64) * 0.3 * bw;
            if fp >= cfg.freq_min_hz && fp <= cfg.freq_max_hz {
                freqs.push(fp);
            }
        }
    }
    freqs.sort_by(|a, b| a.total_cmp(b));
    freqs.dedup_by(|a, b| (*a - *b).abs() < 1e-4);

    // Precompute frequency-dependent complex modal coordinates q_{r, alpha}(f) for every frequency & cut-on duct polarization
    let c_gas = iec.speed_of_sound_m_s;
    let r_in = (0.5 * (cfg.mesh.header_od_mm - 2.0 * cfg.mesh.header_wall_mm) * 0.001).max(0.01);
    let zeta = cfg.damping_ratio;

    // For each frequency: (f, spp_total, list of (weight_alpha, Vec<(q_re, q_im)> of len m_count))
    let freq_modal_states: Vec<(f64, f64, Vec<(f64, Vec<(f64, f64)>)>)> = freqs
        .par_iter()
        .map(|&f| {
            let w = 2.0 * PI * f;
            let w_sq = w * w;
            let k0 = w / c_gas;
            let spp_tot = interp_iec_spp(&iec.bands, f);

            // Complex modal FRF H_r(w) = 1 / (w_r^2 - w^2 + i*2*zeta*w_r*w)
            let mut hr = Vec::with_capacity(m_count);
            for m in &band_out.modes {
                let wr = m.omega_rad_s;
                let dr = wr * wr - w_sq;
                let di = 2.0 * zeta * wr * w;
                let inv = 1.0 / (dr * dr + di * di).max(1e-30);
                hr.push((dr * inv, -di * inv));
            }

            // Active cut-on waveguide modes at frequency f
            let active_duct: Vec<(usize, f64)> = DUCT_WAVEGUIDE_MODES
                .iter()
                .filter_map(|&(m_ord, _, az)| {
                    let kc = az / r_in;
                    if k0 >= kc {
                        Some((m_ord, (k0 * k0 - kc * kc).max(0.0).sqrt()))
                    } else {
                        None
                    }
                })
                .collect();

            // Equal acoustic energy split across all cut-on duct polarizations (cos & sin for m > 0)
            let total_pols: usize = active_duct.iter().map(|&(m, _)| if m == 0 { 1 } else { 2 }).sum::<usize>().max(1);
            let pol_weight = spp_tot / (total_pols as f64);

            let mut pol_qs: Vec<(f64, Vec<(f64, f64)>)> = Vec::with_capacity(total_pols);
            for (m_ord, kx) in active_duct {
                let pol_phases: &[bool] = if m_ord == 0 { &[false] } else { &[false, true] };
                for &use_sin in pol_phases {
                    let mut psi_re = vec![0.0f64; m_count];
                    let mut psi_im = vec![0.0f64; m_count];
                    for qg in &quad_geoms {
                        // Travelling wave axial phase e^{-i*kx*x}; slight attenuation inside branch dead stub
                        let amp_loc = if qg.is_branch { 0.7 } else { 1.0 };
                        let circ = if m_ord == 0 {
                            1.0
                        } else if use_sin {
                            SQRT_2 * (m_ord as f64 * qg.theta).sin()
                        } else {
                            SQRT_2 * (m_ord as f64 * qg.theta).cos()
                        };
                        let ph = -kx * qg.x;
                        let pr = amp_loc * circ * ph.cos();
                        let pi = amp_loc * circ * ph.sin();
                        for r in 0..m_count {
                            let md = qg.modal_area_dot[r];
                            psi_re[r] += pr * md;
                            psi_im[r] += pi * md;
                        }
                    }

                    // q_r = H_r * Psi_r (complex multiply)
                    let mut q_vec = Vec::with_capacity(m_count);
                    for r in 0..m_count {
                        let (h_re, h_im) = hr[r];
                        let qr = h_re * psi_re[r] - h_im * psi_im[r];
                        let qi = h_re * psi_im[r] + h_im * psi_re[r];
                        q_vec.push((qr, qi));
                    }
                    pol_qs.push((pol_weight, q_vec));
                }
            }
            (f, spp_tot, pol_qs)
        })
        .collect();

    // 7. Parallel per-node full 3D Cross-Modal Preumont/Segalman Von Mises PSD & spectral moments (m0, m1, m2, m4)
    let scf = cfg.scf.unwrap_or(1.0).max(1.0);
    let t_h_mm = cfg.mesh.header_wall_mm.max(1.0);
    let thick_factor = if t_h_mm > 16.0 { (t_h_mm / 16.0).powf(0.25) } else { 1.0 };
    let stress_mult = scf * thick_factor;

    // Returns (m0, m1, m2, m4) in MPa^2 * Hz^k for governing surface (max(top, bottom) m0) at each node
    let node_moments: Vec<[f64; 4]> = (0..node_count)
        .into_par_iter()
        .map(|n| {
            let (mut top_m, mut bot_m) = ([0.0f64; 4], [0.0f64; 4]);
            let mut prev_f = 0.0;
            let mut prev_top_s = 0.0;
            let mut prev_bot_s = 0.0;

            for (fi, (f, _, pol_qs)) in freq_modal_states.iter().enumerate() {
                let mut s_eqv_top = 0.0;
                let mut s_eqv_bot = 0.0;

                for (pol_w, q_vec) in pol_qs {
                    let (mut tr, mut ti) = ([0.0; 3], [0.0; 3]);
                    let (mut br, mut bi) = ([0.0; 3], [0.0; 3]);
                    for r in 0..m_count {
                        let (qr, qi) = q_vec[r];
                        let st = mode_top_tensors[r][n];
                        let sb = mode_bot_tensors[r][n];
                        for c in 0..3 {
                            tr[c] += qr * st[c]; ti[c] += qi * st[c];
                            br[c] += qr * sb[c]; bi[c] += qi * sb[c];
                        }
                    }
                    s_eqv_top += (*pol_w) * preumont_segalman_vm_psd_unit(tr, ti);
                    s_eqv_bot += (*pol_w) * preumont_segalman_vm_psd_unit(br, bi);
                }

                // Scale into MPa^2 / Hz including SCF & BS 7608 thickness factor
                let mult2 = (stress_mult * stress_mult) / 1e12;
                let cur_top_s = s_eqv_top * mult2;
                let cur_bot_s = s_eqv_bot * mult2;

                if fi > 0 {
                    let df = *f - prev_f;
                    let f0 = prev_f;
                    let f1 = *f;
                    top_m[0] += 0.5 * (prev_top_s + cur_top_s) * df;
                    top_m[1] += 0.5 * (f0 * prev_top_s + f1 * cur_top_s) * df;
                    top_m[2] += 0.5 * (f0 * f0 * prev_top_s + f1 * f1 * cur_top_s) * df;
                    top_m[3] += 0.5 * (f0.powi(4) * prev_top_s + f1.powi(4) * cur_top_s) * df;

                    bot_m[0] += 0.5 * (prev_bot_s + cur_bot_s) * df;
                    bot_m[1] += 0.5 * (f0 * prev_bot_s + f1 * cur_bot_s) * df;
                    bot_m[2] += 0.5 * (f0 * f0 * prev_bot_s + f1 * f1 * cur_bot_s) * df;
                    bot_m[3] += 0.5 * (f0.powi(4) * prev_bot_s + f1.powi(4) * cur_bot_s) * df;
                }
                prev_f = *f;
                prev_top_s = cur_top_s;
                prev_bot_s = cur_bot_s;
            }
            if top_m[0] >= bot_m[0] { top_m } else { bot_m }
        })
        .collect();

    let mut nodal_rms_vm_pa_f32 = Vec::with_capacity(node_count);
    let mut max_nodal_rms_mpa = 0.0f64;
    for m in &node_moments {
        let rms_mpa = m[0].max(0.0).sqrt();
        if rms_mpa > max_nodal_rms_mpa {
            max_nodal_rms_mpa = rms_mpa;
        }
        nodal_rms_vm_pa_f32.push((rms_mpa * 1e6) as f32);
    }

    // 8. 360-degree IIW 0.4t / 1.0t Hot-Spot RMS & Dirlik/Rayleigh Fatigue around Header & Branch Weld Toes
    let n_circ = tee.weld_toe_ring.len();
    let mut polar_fatigue = Vec::with_capacity(n_circ);
    let mut gov_h_rms = 0.0f64;
    let mut gov_b_rms = 0.0f64;
    let mut gov_angle_deg = 0.0f64;
    let mut gov_node_04 = tee.header_04t_ring[0];
    let mut gov_node_10 = tee.header_10t_ring[0];
    let mut gov_dir_life = f64::INFINITY;
    let mut gov_ray_life = f64::INFINITY;
    let mut gov_dir_dmg = 0.0f64;

    let extrap_moments = |m04: [f64; 4], m10: [f64; 4]| -> (f64, f64, f64, [f64; 4]) {
        let r04 = m04[0].max(0.0).sqrt();
        let r10 = m10[0].max(0.0).sqrt();
        let r_hs = (1.67 * r04 - 0.67 * r10).max(r04);
        let scale2 = if r04 > 1e-12 { (r_hs / r04).powi(2) } else { 1.0 };
        (r04, r10, r_hs, [m04[0] * scale2, m04[1] * scale2, m04[2] * scale2, m04[3] * scale2])
    };

    for ic in 0..n_circ {
        let deg = 360.0 * (ic as f64) / (n_circ as f64);
        let (h04, h10, h_hs, hm) = extrap_moments(
            node_moments[tee.header_04t_ring[ic]],
            node_moments[tee.header_10t_ring[ic]],
        );
        let (b04, b10, b_hs, bm) = extrap_moments(
            node_moments[tee.branch_04t_ring[ic]],
            node_moments[tee.branch_10t_ring[ic]],
        );

        let (h_dmg, h_life, _, h_ray_life) = dirlik_and_rayleigh_from_moments(
            hm[0], hm[1], hm[2], hm[3], cfg.weld_class, cfg.exposure_hours,
        );
        let (b_dmg, b_life, _, b_ray_life) = dirlik_and_rayleigh_from_moments(
            bm[0], bm[1], bm[2], bm[3], cfg.weld_class, cfg.exposure_hours,
        );

        gov_h_rms = gov_h_rms.max(h_hs);
        gov_b_rms = gov_b_rms.max(b_hs);

        if h_dmg >= b_dmg && h_dmg >= gov_dir_dmg {
            gov_dir_dmg = h_dmg;
            gov_dir_life = h_life;
            gov_ray_life = h_ray_life;
            gov_angle_deg = deg;
            gov_node_04 = tee.header_04t_ring[ic];
            gov_node_10 = tee.header_10t_ring[ic];
        } else if b_dmg > h_dmg && b_dmg >= gov_dir_dmg {
            gov_dir_dmg = b_dmg;
            gov_dir_life = b_life;
            gov_ray_life = b_ray_life;
            gov_angle_deg = deg;
            gov_node_04 = tee.branch_04t_ring[ic];
            gov_node_10 = tee.branch_10t_ring[ic];
        }

        polar_fatigue.push(TeeAivPolarFatigueAngle {
            angle_deg: deg,
            header_rms_04t_mpa: h04,
            header_rms_10t_mpa: h10,
            header_hotspot_rms_mpa: h_hs,
            header_dirlik_life_hours: h_life,
            branch_rms_04t_mpa: b04,
            branch_rms_10t_mpa: b10,
            branch_hotspot_rms_mpa: b_hs,
            branch_dirlik_life_hours: b_life,
        });
    }

    if !gov_dir_life.is_finite() {
        gov_dir_life = 1e12;
        gov_ray_life = 1e12;
    }

    // 9. Extract compact PSD curve at governing hot-spot location for UI plotting
    let r04_g = node_moments[gov_node_04][0].max(0.0).sqrt();
    let r10_g = node_moments[gov_node_10][0].max(0.0).sqrt();
    let hs_scale2 = if r04_g > 1e-12 {
        (((1.67 * r04_g - 0.67 * r10_g).max(r04_g)) / r04_g).powi(2)
    } else {
        1.0
    };
    let mult2 = (stress_mult * stress_mult * hs_scale2) / 1e12;
    let stride = (freq_modal_states.len() / 200).max(1);
    let mut governing_psd_curve = Vec::new();
    for (fi, (f, spp_tot, pol_qs)) in freq_modal_states.iter().enumerate() {
        if fi % stride != 0 && fi + 1 != freq_modal_states.len() {
            continue;
        }
        let mut s_top = 0.0;
        let mut s_bot = 0.0;
        for (pol_w, q_vec) in pol_qs {
            let (mut tr, mut ti) = ([0.0; 3], [0.0; 3]);
            let (mut br, mut bi) = ([0.0; 3], [0.0; 3]);
            for r in 0..m_count {
                let (qr, qi) = q_vec[r];
                let st = mode_top_tensors[r][gov_node_04];
                let sb = mode_bot_tensors[r][gov_node_04];
                for c in 0..3 {
                    tr[c] += qr * st[c]; ti[c] += qi * st[c];
                    br[c] += qr * sb[c]; bi[c] += qi * sb[c];
                }
            }
            s_top += (*pol_w) * preumont_segalman_vm_psd_unit(tr, ti);
            s_bot += (*pol_w) * preumont_segalman_vm_psd_unit(br, bi);
        }
        governing_psd_curve.push(TeeAivPsdFreqPoint {
            frequency_hz: *f,
            wall_pressure_psd_pa2_hz: *spp_tot,
            governing_hotspot_psd_mpa2_hz: s_top.max(s_bot) * mult2,
        });
    }

    Ok(TeeAiv3dPsdResult {
        node_count,
        quad_count,
        dof_count,
        extracted_mode_count: m_count,
        mode_frequencies_hz: mode_freqs,
        iec_spectrum: iec,
        max_nodal_rms_vm_mpa: max_nodal_rms_mpa,
        governing_header_hotspot_rms_mpa: gov_h_rms,
        governing_branch_hotspot_rms_mpa: gov_b_rms,
        governing_hotspot_angle_deg: gov_angle_deg,
        governing_dirlik_life_hours: gov_dir_life,
        governing_rayleigh_life_hours: gov_ray_life,
        governing_dirlik_damage: gov_dir_dmg,
        passes_dirlik: gov_dir_dmg <= 1.0,
        polar_fatigue,
        governing_psd_curve,
        node_coords_f32: tee.node_coords.iter().map(|&v| v as f32).collect(),
        quad_conn_u32: tee.quad_conn,
        nodal_rms_vm_pa_f32,
        elem_region: tee.elem_region,
        weld_toe_ring: tee.weld_toe_ring.into_iter().map(|i| i as u32).collect(),
    })
}
