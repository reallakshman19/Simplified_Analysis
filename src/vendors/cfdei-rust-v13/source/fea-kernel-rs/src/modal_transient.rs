use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ModalTransientModeInput {
    pub frequency_hz: f64,
    pub damping_ratio: f64,
    /// Generalized modal mass M_r (kg; 1.0 for mass-normalized modes)
    pub modal_mass_kg: f64,
    /// Modal force participation scale: F_r(t) = force_participation * F_applied(t)
    pub force_participation: f64,
    /// Modal displacement scale at probe point: u_probe(t) = sum(disp_scale * q_r(t))
    pub disp_scale: f64,
    /// Modal stress scale (Pa per unit q_r): sigma(t) = sum(stress_scale * q_r(t))
    pub stress_scale_pa: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ModalTransientConfig {
    pub modes: Vec<ModalTransientModeInput>,
    /// Uniform time step dt (s)
    pub dt_s: f64,
    /// Applied force time-history F_applied(t_k) in Newtons (e.g., from Water Hammer MOC or slug impulse)
    pub force_history_n: Vec<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModalTransientPoint {
    pub time_s: f64,
    pub force_n: f64,
    pub displacement_m: f64,
    pub velocity_m_s: f64,
    pub stress_pa: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModalTransientResult {
    pub peak_displacement_m: f64,
    pub peak_velocity_m_s: f64,
    pub peak_stress_pa: f64,
    pub static_equiv_displacement_m: f64,
    /// Dynamic Amplification Factor: peak_dynamic / static_equiv_at_peak_force
    pub dynamic_amplification_factor: f64,
    pub history: Vec<ModalTransientPoint>,
}

/// Integrates uncoupled modal ODEs M_r q'' + C_r q' + K_r q = F_r(t) via unconditionally stable
/// average-acceleration Newmark-beta (gamma = 0.5, beta = 0.25).
pub fn solve_modal_transient_newmark(cfg: &ModalTransientConfig) -> Result<ModalTransientResult, String> {
    if cfg.modes.is_empty() || cfg.force_history_n.len() < 2 {
        return Err("Modal transient requires >= 1 mode and >= 2 force time-history samples.".into());
    }
    if !cfg.dt_s.is_finite() || cfg.dt_s <= 0.0 {
        return Err("Time step dt_s must be positive.".into());
    }

    let dt = cfg.dt_s;
    let n_modes = cfg.modes.len();
    let n_steps = cfg.force_history_n.len();

    // Average-acceleration Newmark constants (beta = 0.25, gamma = 0.5)
    let a0 = 4.0 / (dt * dt);
    let a1 = 2.0 / dt;
    let a2 = 4.0 / dt;

    let mut q = vec![0.0f64; n_modes];
    let mut qd = vec![0.0f64; n_modes];
    let mut qdd = vec![0.0f64; n_modes];

    let mut m_arr = Vec::with_capacity(n_modes);
    let mut c_arr = Vec::with_capacity(n_modes);
    let mut k_arr = Vec::with_capacity(n_modes);
    let mut k_eff_inv = Vec::with_capacity(n_modes);

    for m in &cfg.modes {
        let mr = m.modal_mass_kg.max(1e-12);
        let wr = 2.0 * PI * m.frequency_hz.max(1e-4);
        let kr = mr * wr * wr;
        let cr = 2.0 * m.damping_ratio.clamp(0.0, 0.99) * mr * wr;
        let keff = kr + a0 * mr + a1 * cr;
        m_arr.push(mr);
        c_arr.push(cr);
        k_arr.push(kr);
        k_eff_inv.push(1.0 / keff);
    }

    // Initial acceleration at t=0: q''(0) = F(0) / M
    let f0 = cfg.force_history_n[0];
    for r in 0..n_modes {
        qdd[r] = (cfg.modes[r].force_participation * f0) / m_arr[r];
    }

    let mut history = Vec::with_capacity(n_steps);
    let mut peak_disp = 0.0f64;
    let mut peak_vel = 0.0f64;
    let mut peak_stress = 0.0f64;
    let mut peak_force = 0.0f64;

    for step in 0..n_steps {
        let f_app = cfg.force_history_n[step];
        if f_app.abs() > peak_force {
            peak_force = f_app.abs();
        }

        if step > 0 {
            for r in 0..n_modes {
                let fr = cfg.modes[r].force_participation * f_app;
                let rhs = fr
                    + m_arr[r] * (a0 * q[r] + a2 * qd[r] + qdd[r])
                    + c_arr[r] * (a1 * q[r] + qd[r]);
                let q_new = rhs * k_eff_inv[r];
                let qdd_new = a0 * (q_new - q[r]) - a2 * qd[r] - qdd[r];
                let qd_new = qd[r] + 0.5 * dt * (qdd[r] + qdd_new);
                q[r] = q_new;
                qd[r] = qd_new;
                qdd[r] = qdd_new;
            }
        }

        let mut u_t = 0.0;
        let mut v_t = 0.0;
        let mut s_t = 0.0;
        for r in 0..n_modes {
            u_t += cfg.modes[r].disp_scale * q[r];
            v_t += cfg.modes[r].disp_scale * qd[r];
            s_t += cfg.modes[r].stress_scale_pa * q[r];
        }

        if u_t.abs() > peak_disp { peak_disp = u_t.abs(); }
        if v_t.abs() > peak_vel { peak_vel = v_t.abs(); }
        if s_t.abs() > peak_stress { peak_stress = s_t.abs(); }

        history.push(ModalTransientPoint {
            time_s: step as f64 * dt,
            force_n: f_app,
            displacement_m: u_t,
            velocity_m_s: v_t,
            stress_pa: s_t,
        });
    }

    // Equivalent static displacement at peak applied force: u_stat = sum(disp_scale * (fp * F_peak / K_r))
    let mut static_equiv = 0.0;
    for r in 0..n_modes {
        static_equiv += cfg.modes[r].disp_scale * (cfg.modes[r].force_participation * peak_force) / k_arr[r];
    }
    let static_abs = static_equiv.abs();
    let daf = if static_abs > 1e-18 { peak_disp / static_abs } else { 1.0 };

    Ok(ModalTransientResult {
        peak_displacement_m: peak_disp,
        peak_velocity_m_s: peak_vel,
        peak_stress_pa: peak_stress,
        static_equiv_displacement_m: static_abs,
        dynamic_amplification_factor: daf,
        history,
    })
}
