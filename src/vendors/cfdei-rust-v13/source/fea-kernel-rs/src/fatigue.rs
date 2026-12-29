use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

/// Standard BS 7608:2014 welded joint fatigue classes (mean - 2 SD, 97.7% survival probability).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Bs7608WeldClass {
    B,
    C,
    D,
    E,
    F,
    F2,
    G,
    W,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct WeldFatigueConfig {
    pub weld_class: Bs7608WeldClass,
    /// Zero-to-peak cyclic Von Mises / principal stress amplitude (Pa); stress range Delta_S = 2 * amplitude * scf
    pub cyclic_stress_amplitude_pa: f64,
    /// Optional local Stress Concentration Factor (SCF) if nominal stress is provided (default 1.0)
    pub scf: Option<f64>,
    /// Governing vibration frequency (Hz) for converting cycles to operating hours/years
    pub frequency_hz: f64,
    /// Plate / pipe wall thickness (mm) for BS 7608 thickness correction when t > 16 mm
    pub wall_thickness_mm: f64,
    /// Target design life (years) for PASS/FAIL check (default 20 years)
    pub design_life_years: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct WeldFatigueResult {
    pub weld_class: Bs7608WeldClass,
    pub stress_range_mpa: f64,
    pub thickness_factor: f64,
    pub effective_stress_range_mpa: f64,
    pub endurance_limit_mpa: f64,
    pub infinite_life: bool,
    pub allowable_cycles: f64,
    pub fatigue_life_hours: f64,
    pub fatigue_life_years: f64,
    pub damage_ratio_at_design_life: f64,
    pub passes: bool,
}

/// Returns BS 7608:2014 (mean - 2SD) S-N parameters: (m1, log10_C1, S_0 at 1e7 cycles in MPa)
/// where N = 10^(log10_C1) / (Delta_S_MPa)^m1 for N <= 1e7, and slope m2 = m1 + 2 for N > 1e7.
pub fn bs7608_curve_params(class: Bs7608WeldClass) -> (f64, f64, f64) {
    match class {
        Bs7608WeldClass::B  => (4.0, 15.0056, 100.0),
        Bs7608WeldClass::C  => (3.5, 13.6263, 78.0),
        Bs7608WeldClass::D  => (3.0, 12.1818, 53.0),
        Bs7608WeldClass::E  => (3.0, 12.0170, 47.0),
        Bs7608WeldClass::F  => (3.0, 11.7993, 40.0),
        Bs7608WeldClass::F2 => (3.0, 11.6335, 35.0),
        Bs7608WeldClass::G  => (3.0, 11.3979, 29.0),
        Bs7608WeldClass::W  => (3.0, 11.1987, 25.0),
    }
}

pub fn evaluate_weld_fatigue(cfg: &WeldFatigueConfig) -> Result<WeldFatigueResult, String> {
    if !cfg.cyclic_stress_amplitude_pa.is_finite() || cfg.cyclic_stress_amplitude_pa < 0.0 {
        return Err("cyclic_stress_amplitude_pa must be non-negative.".into());
    }
    if !cfg.frequency_hz.is_finite() || cfg.frequency_hz <= 0.0 {
        return Err("frequency_hz must be positive.".into());
    }
    let scf = cfg.scf.unwrap_or(1.0).max(1.0);
    let stress_range_mpa = (2.0 * cfg.cyclic_stress_amplitude_pa * scf) / 1e6;

    // BS 7608 thickness correction: S_eff = S * (t / 16)^0.25 for t > 16 mm
    let t_mm = cfg.wall_thickness_mm.max(1.0);
    let thickness_factor = if t_mm > 16.0 {
        (t_mm / 16.0).powf(0.25)
    } else {
        1.0
    };
    let eff_range_mpa = stress_range_mpa * thickness_factor;

    let (m1, log10_c1, s0_mpa) = bs7608_curve_params(cfg.weld_class);
    // Constant-amplitude non-propagating endurance limit ~ S_0 (at 1e7 cycles)
    let design_years = cfg.design_life_years.unwrap_or(20.0).max(0.01);
    let design_cycles = cfg.frequency_hz * 3600.0 * 24.0 * 365.25 * design_years;

    let (infinite_life, allowable_cycles) = if eff_range_mpa <= 1e-6 || eff_range_mpa <= s0_mpa * 0.55 {
        (true, 1.0e15)
    } else if eff_range_mpa >= s0_mpa {
        let c1 = 10.0_f64.powf(log10_c1);
        (false, c1 / eff_range_mpa.powf(m1))
    } else {
        // Variable-amplitude Haibach extension below 1e7 cycles with slope m2 = m1 + 2
        let m2 = m1 + 2.0;
        let n_at_knee = 1.0e7_f64;
        let n_ext = n_at_knee * (s0_mpa / eff_range_mpa).powf(m2);
        (n_ext > 1.0e13, n_ext.min(1.0e15))
    };

    let fatigue_life_hours = allowable_cycles / (cfg.frequency_hz * 3600.0);
    let fatigue_life_years = fatigue_life_hours / (24.0 * 365.25);
    let damage_ratio = design_cycles / allowable_cycles.max(1.0);

    Ok(WeldFatigueResult {
        weld_class: cfg.weld_class,
        stress_range_mpa,
        thickness_factor,
        effective_stress_range_mpa: eff_range_mpa,
        endurance_limit_mpa: s0_mpa,
        infinite_life,
        allowable_cycles,
        fatigue_life_hours,
        fatigue_life_years,
        damage_ratio_at_design_life: damage_ratio,
        passes: infinite_life || damage_ratio <= 1.0,
    })
}

/// ASME PTC 19.3 TW Thermowell Vortex-Shedding & Frequency-Limit Screening
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ThermowellConfig {
    /// Unsupported insertion length L (m)
    pub insertion_length_m: f64,
    /// Root outer diameter A (mm)
    pub root_od_mm: f64,
    /// Tip outer diameter B (mm) (equal to A for straight cylindrical stem)
    pub tip_od_mm: f64,
    /// Internal bore diameter d (mm)
    pub bore_id_mm: f64,
    /// Thermowell material Young's modulus (Pa, e.g. 193e9 for 316SS)
    pub youngs_modulus_pa: f64,
    /// Thermowell metal density (kg/m^3, e.g. 8000 for 316SS)
    pub metal_density_kg_m3: f64,
    /// Process fluid velocity (m/s)
    pub fluid_velocity_m_s: f64,
    /// Process fluid density (kg/m^3)
    pub fluid_density_kg_m3: f64,
    /// Process fluid dynamic viscosity (Pa*s, e.g. 1e-3 water, 1.5e-5 gas)
    pub fluid_viscosity_pa_s: f64,
    /// Modal damping ratio (ASME PTC 19.3 TW default = 0.0005 for conservative bare stem)
    pub damping_ratio: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThermowellResult {
    pub reynolds_number: f64,
    pub strouhal_number: f64,
    pub wake_frequency_hz: f64,
    pub natural_freq_in_air_hz: f64,
    pub natural_freq_in_fluid_hz: f64,
    pub frequency_ratio_fs_fn: f64,
    pub scranton_number: f64,
    pub in_line_resonance_risk: bool,
    pub transverse_resonance_risk: bool,
    pub steady_drag_stress_mpa: f64,
    pub passes_frequency_limit: bool,
    pub summary: String,
}

pub fn evaluate_thermowell_ptc193(cfg: &ThermowellConfig) -> Result<ThermowellResult, String> {
    if cfg.insertion_length_m <= 0.01 || cfg.tip_od_mm <= cfg.bore_id_mm || cfg.root_od_mm < cfg.tip_od_mm {
        return Err("Invalid thermowell geometry: require L > 10mm and root_od >= tip_od > bore_id.".into());
    }
    let l = cfg.insertion_length_m;
    let a_m = cfg.root_od_mm * 0.001;
    let b_m = cfg.tip_od_mm * 0.001;
    let d_m = cfg.bore_id_mm * 0.001;
    let b_avg = 0.5 * (a_m + b_m);

    let mu = cfg.fluid_viscosity_pa_s.max(1e-7);
    let re = (cfg.fluid_density_kg_m3 * cfg.fluid_velocity_m_s.abs() * b_m) / mu;

    // ASME PTC 19.3 TW Strouhal number correlation vs Reynolds number
    let st = if re < 1300.0 {
        0.22 * (1.0 - 22.0 / re.max(40.0))
    } else if re <= 5.0e5 {
        0.22
    } else {
        0.25
    };

    let wake_hz = (st * cfg.fluid_velocity_m_s.abs()) / b_m;

    // Tapered hollow cantilever first bending mode (Blevins / ASME PTC 19.3 TW)
    let i_avg = (PI / 64.0) * (b_avg.powi(4) - d_m.powi(4));
    let area_metal = (PI / 4.0) * (b_avg * b_avg - d_m * d_m);
    let taper_factor = 1.0 + 0.38 * ((a_m - b_m) / b_avg);
    let fn_air = taper_factor * (1.875104_f64.powi(2) / (2.0 * PI * l * l))
        * (cfg.youngs_modulus_pa * i_avg / (cfg.metal_density_kg_m3 * area_metal)).sqrt();

    // Fluid added mass correction: m_added = rho_f * pi/4 * b_avg^2
    let m_metal_per_m = cfg.metal_density_kg_m3 * area_metal;
    let m_fluid_per_m = cfg.fluid_density_kg_m3 * (PI / 4.0) * b_avg * b_avg;
    let fn_fluid = fn_air * (m_metal_per_m / (m_metal_per_m + m_fluid_per_m)).sqrt();

    let ratio = wake_hz / fn_fluid.max(1e-6);
    let zeta = cfg.damping_ratio.unwrap_or(0.0005).max(1e-4);
    let ns = (PI * PI * zeta * m_metal_per_m) / (cfg.fluid_density_kg_m3 * b_m * b_m).max(1e-9);

    // ASME PTC 19.3 TW limits:
    // High-density / low Scranton (Ns < 2.5): avoid in-line resonance (fs / fn < 0.4)
    // Low-density / high Scranton (Ns >= 2.5): transverse limit fs / fn < 0.8
    let in_line_risk = ns < 2.5 && ratio >= 0.4;
    let transverse_risk = ratio >= 0.8;
    let passes = !in_line_risk && !transverse_risk;

    // Steady drag root bending stress (Cd ~ 1.4): M_root = 0.5 * Cd * rho * v^2 * b_avg * L^2 / 2
    let q_dyn = 0.5 * cfg.fluid_density_kg_m3 * cfg.fluid_velocity_m_s * cfg.fluid_velocity_m_s;
    let m_root = 0.5 * 1.4 * q_dyn * b_avg * l * l;
    let i_root = (PI / 64.0) * (a_m.powi(4) - d_m.powi(4));
    let steady_drag_mpa = ((m_root * (0.5 * a_m)) / i_root.max(1e-18)) / 1e6;

    let summary = if passes {
        format!(
            "PASS ASME PTC 19.3 TW: fs/fn = {:.2} (fs={:.1} Hz, fn={:.1} Hz, Ns={:.2}).",
            ratio, wake_hz, fn_fluid, ns
        )
    } else if transverse_risk {
        format!(
            "FAIL (Transverse Lock-In): fs/fn = {:.2} >= 0.80 — shorten insertion length L or step up root OD.",
            ratio
        )
    } else {
        format!(
            "FAIL (In-Line Resonance): fs/fn = {:.2} >= 0.40 at low Scranton Ns={:.2} — shorten L or add helical strakes.",
            ratio, ns
        )
    };

    Ok(ThermowellResult {
        reynolds_number: re,
        strouhal_number: st,
        wake_frequency_hz: wake_hz,
        natural_freq_in_air_hz: fn_air,
        natural_freq_in_fluid_hz: fn_fluid,
        frequency_ratio_fs_fn: ratio,
        scranton_number: ns,
        in_line_resonance_risk: in_line_risk,
        transverse_resonance_risk: transverse_risk,
        steady_drag_stress_mpa: steady_drag_mpa,
        passes_frequency_limit: passes,
        summary,
    })
}
