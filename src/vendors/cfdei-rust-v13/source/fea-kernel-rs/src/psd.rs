use crate::fatigue::{bs7608_curve_params, Bs7608WeldClass};
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PsdModeInput {
    pub frequency_hz: f64,
    pub damping_ratio: f64,
    /// Modal generalized mass M_r (kg; 1.0 for mass-normalized modes)
    pub modal_mass_kg: f64,
    /// Modal participation to applied broadband pressure/force PSD: F_r(w) = participation * P(w)
    pub modal_participation: f64,
    /// Stress per unit modal coordinate q_r (Pa / m)
    pub modal_stress_pa: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PsdAnchorPoint {
    pub frequency_hz: f64,
    /// Input excitation PSD value (Pa^2/Hz for acoustic pressure, or N^2/Hz for force)
    pub psd_value: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ModalPsdFatigueConfig {
    pub modes: Vec<PsdModeInput>,
    /// Piecewise-linear input excitation PSD table (sorted by frequency_hz)
    pub input_psd: Vec<PsdAnchorPoint>,
    pub freq_min_hz: f64,
    pub freq_max_hz: f64,
    pub num_freq_steps: usize,
    pub weld_class: Bs7608WeldClass,
    pub scf: Option<f64>,
    pub wall_thickness_mm: f64,
    /// Exposure duration (hours) for cumulative Miner's fatigue damage (e.g. 24 hrs blowdown or 175200 hrs = 20 yr)
    pub exposure_hours: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PsdResponsePoint {
    pub frequency_hz: f64,
    pub input_psd: f64,
    pub stress_psd_mpa2_hz: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModalPsdFatigueResult {
    pub rms_stress_mpa: f64,
    pub peak_3sigma_stress_mpa: f64,
    pub m0_mpa2: f64,
    pub m1_mpa2_hz: f64,
    pub m2_mpa2_hz2: f64,
    pub m4_mpa2_hz4: f64,
    pub zero_crossing_freq_hz: f64,
    pub peak_rate_hz: f64,
    pub irregularity_factor_gamma: f64,
    pub bandwidth_epsilon: f64,
    pub rayleigh_damage: f64,
    pub rayleigh_life_hours: f64,
    pub dirlik_damage: f64,
    pub dirlik_life_hours: f64,
    pub passes_dirlik: bool,
    pub spectrum: Vec<PsdResponsePoint>,
}

/// Lanczos approximation of the Gamma function Gamma(z) for z > 0 (accuracy < 1e-13).
pub fn gamma_fn(z: f64) -> f64 {
    const P: [f64; 9] = [
        0.99999999999980993,
        676.5203681218851,
        -1259.1392167224028,
        771.32342877765313,
        -176.61502916214059,
        12.507343278686905,
        -0.13857109526572012,
        9.9843695780195716e-6,
        1.5056327351493116e-7,
    ];
    let z = z - 1.0;
    let mut x = P[0];
    for (i, &coeff) in P.iter().enumerate().skip(1) {
        x += coeff / (z + i as f64);
    }
    let t = z + 7.5;
    (2.0 * PI).sqrt() * t.powf(z + 0.5) * (-t).exp() * x
}

fn interp_input_psd(table: &[PsdAnchorPoint], f: f64) -> f64 {
    if table.is_empty() {
        return 0.0;
    }
    if f <= table[0].frequency_hz {
        return table[0].psd_value.max(0.0);
    }
    let last = &table[table.len() - 1];
    if f >= last.frequency_hz {
        return last.psd_value.max(0.0);
    }
    for w in table.windows(2) {
        if f >= w[0].frequency_hz && f <= w[1].frequency_hz {
            let span = (w[1].frequency_hz - w[0].frequency_hz).max(1e-12);
            let frac = (f - w[0].frequency_hz) / span;
            return (w[0].psd_value + frac * (w[1].psd_value - w[0].psd_value)).max(0.0);
        }
    }
    0.0
}

/// Evaluates broadband Modal PSD random vibration response (spectral moments m0, m1, m2, m4),
/// Narrow-Band Rayleigh damage, and Dirlik (1985) closed-form rainflow fatigue life against BS 7608.
pub fn solve_modal_psd_fatigue(cfg: &ModalPsdFatigueConfig) -> Result<ModalPsdFatigueResult, String> {
    if cfg.modes.is_empty() || cfg.input_psd.is_empty() {
        return Err("Modal PSD requires >= 1 mode and >= 1 input PSD anchor point.".into());
    }
    if cfg.freq_max_hz <= cfg.freq_min_hz || cfg.freq_min_hz < 0.0 {
        return Err("Invalid PSD integration frequency bounds.".into());
    }

    let scf = cfg.scf.unwrap_or(1.0).max(1.0);
    let t_mm = cfg.wall_thickness_mm.max(1.0);
    let thickness_factor = if t_mm > 16.0 { (t_mm / 16.0).powf(0.25) } else { 1.0 };
    let stress_mult = scf * thickness_factor;

    // Build adaptive frequency grid: uniform + dense cluster around every modal resonance peak
    // (critical for resolving narrow lightly-damped peaks at zeta = 0.01..0.02!)
    let n_base = cfg.num_freq_steps.clamp(40, 2000);
    let mut freqs: Vec<f64> = (0..=n_base)
        .map(|i| cfg.freq_min_hz + (cfg.freq_max_hz - cfg.freq_min_hz) * (i as f64 / n_base as f64))
        .collect();

    for m in &cfg.modes {
        let fn_hz = m.frequency_hz;
        let bw = (2.0 * m.damping_ratio.max(0.002) * fn_hz).max(0.25);
        for k in -14i32..=14 {
            let f_pt = fn_hz + (k as f64) * 0.25 * bw;
            if f_pt >= cfg.freq_min_hz && f_pt <= cfg.freq_max_hz {
                freqs.push(f_pt);
            }
        }
    }
    freqs.sort_by(|a, b| a.total_cmp(b));
    freqs.dedup_by(|a, b| (*a - *b).abs() < 1e-6);

    let mut sorted_input = cfg.input_psd.clone();
    sorted_input.sort_by(|a, b| a.frequency_hz.total_cmp(&b.frequency_hz));

    let mut spectrum = Vec::with_capacity(freqs.len());
    for &f in &freqs {
        let w = 2.0 * PI * f;
        let w_sq = w * w;
        let s_in = interp_input_psd(&sorted_input, f);

        // Coherent modal stress transfer function H_sigma(w) = sum_r (stress_r * part_r) / (M_r * (wr^2 - w^2 + i*2*zeta*wr*w))
        let mut h_re = 0.0;
        let mut h_im = 0.0;
        for m in &cfg.modes {
            let wr = 2.0 * PI * m.frequency_hz.max(1e-4);
            let mr = m.modal_mass_kg.max(1e-12);
            let num = (m.modal_stress_pa * stress_mult) * m.modal_participation / mr;
            let den_re = wr * wr - w_sq;
            let den_im = 2.0 * m.damping_ratio.clamp(1e-4, 0.99) * wr * w;
            let den = (den_re * den_re + den_im * den_im).max(1e-30);
            h_re += num * den_re / den;
            h_im -= num * den_im / den;
        }
        let h_mag_sq = h_re * h_re + h_im * h_im; // (Pa / input_unit)^2
        let s_sig_mpa2_hz = (h_mag_sq * s_in) / 1e12; // MPa^2 / Hz

        spectrum.push(PsdResponsePoint {
            frequency_hz: f,
            input_psd: s_in,
            stress_psd_mpa2_hz: s_sig_mpa2_hz,
        });
    }

    // Integrate spectral moments m_k = integral( f^k * S_sigma(f) df ) in MPa^2 * Hz^k
    let (mut m0, mut m1, mut m2, mut m4) = (0.0, 0.0, 0.0, 0.0);
    for w in spectrum.windows(2) {
        let df = w[1].frequency_hz - w[0].frequency_hz;
        let (f0, s0) = (w[0].frequency_hz, w[0].stress_psd_mpa2_hz);
        let (f1, s1) = (w[1].frequency_hz, w[1].stress_psd_mpa2_hz);
        m0 += 0.5 * (s0 + s1) * df;
        m1 += 0.5 * (f0 * s0 + f1 * s1) * df;
        m2 += 0.5 * (f0 * f0 * s0 + f1 * f1 * s1) * df;
        m4 += 0.5 * (f0.powi(4) * s0 + f1.powi(4) * s1) * df;
    }

    let rms_mpa = m0.max(0.0).sqrt();
    let e0_hz = if m0 > 1e-30 { (m2 / m0).sqrt() } else { 0.0 };
    let ep_hz = if m2 > 1e-30 { (m4 / m2).sqrt() } else { e0_hz };
    let gamma = if m0 > 1e-30 && m4 > 1e-30 {
        (m2 / (m0 * m4).sqrt()).clamp(0.01, 1.0)
    } else {
        1.0
    };
    let epsilon = (1.0 - gamma * gamma).max(0.0).sqrt();

    let (m_slope, log10_c1, _) = bs7608_curve_params(cfg.weld_class);
    let c_sn = 10.0_f64.powf(log10_c1);
    let exposure_s = cfg.exposure_hours.max(1e-4) * 3600.0;

    // 1. Narrow-Band Rayleigh (Bendat 1964): D_NB = (E[0]*T / C) * (2*sqrt(2)*sigma_rms)^m * Gamma(1 + m/2)
    let rayleigh_rate = if rms_mpa > 1e-9 {
        (e0_hz / c_sn) * (2.0 * std::f64::consts::SQRT_2 * rms_mpa).powf(m_slope) * gamma_fn(1.0 + 0.5 * m_slope)
    } else {
        0.0
    };
    let rayleigh_damage = rayleigh_rate * exposure_s;
    let rayleigh_life_hours = if rayleigh_rate > 1e-24 {
        (1.0 / rayleigh_rate) / 3600.0
    } else {
        1e12
    };

    // 2. Dirlik (1985) Broadband Closed-Form Rainflow Damage Formula
    let xm = if m0 > 1e-30 && m4 > 1e-30 {
        (m1 / m0) * (m2 / m4).sqrt()
    } else {
        gamma
    };
    let d1 = (2.0 * (xm - gamma * gamma)) / (1.0 + gamma * gamma).max(1e-9);
    let r_dir = ((gamma - xm - d1 * d1) / (1.0 - gamma - d1 + d1 * d1).max(1e-9)).clamp(0.0, 1.0);
    let d2 = (1.0 - gamma - d1 + d1 * d1) / (1.0 - r_dir).max(1e-9);
    let d3 = (1.0 - d1 - d2).max(0.0);
    let q_dir = (1.25 * (gamma - d3 - d2 * r_dir) / d1.max(1e-9)).max(1e-6);

    let dirlik_rate = if rms_mpa > 1e-9 {
        let term1 = d1 * q_dir.powf(m_slope) * gamma_fn(1.0 + m_slope);
        let term2 = 2.0_f64.powf(0.5 * m_slope)
            * gamma_fn(1.0 + 0.5 * m_slope)
            * (d2 * r_dir.abs().powf(m_slope) + d3);
        (ep_hz / c_sn) * (2.0 * rms_mpa).powf(m_slope) * (term1 + term2).max(0.0)
    } else {
        0.0
    };
    let dirlik_damage = dirlik_rate * exposure_s;
    let dirlik_life_hours = if dirlik_rate > 1e-24 {
        (1.0 / dirlik_rate) / 3600.0
    } else {
        1e12
    };

    // Downsample spectrum if very large for JSON/UI transport while preserving all peak points
    let stride_out = (spectrum.len() / 220).max(1);
    let compact_spec: Vec<PsdResponsePoint> = spectrum
        .iter()
        .enumerate()
        .filter(|(i, _)| *i % stride_out == 0 || *i + 1 == spectrum.len())
        .map(|(_, p)| p.clone())
        .collect();

    Ok(ModalPsdFatigueResult {
        rms_stress_mpa: rms_mpa,
        peak_3sigma_stress_mpa: 3.0 * rms_mpa,
        m0_mpa2: m0,
        m1_mpa2_hz: m1,
        m2_mpa2_hz2: m2,
        m4_mpa2_hz4: m4,
        zero_crossing_freq_hz: e0_hz,
        peak_rate_hz: ep_hz,
        irregularity_factor_gamma: gamma,
        bandwidth_epsilon: epsilon,
        rayleigh_damage,
        rayleigh_life_hours,
        dirlik_damage,
        dirlik_life_hours,
        passes_dirlik: dirlik_damage <= 1.0,
        spectrum: compact_spec,
    })
}
