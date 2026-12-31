use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

/// Lightweight complex number for zero-dependency acoustic transfer matrices.
#[derive(Debug, Clone, Copy, Default)]
pub struct C64 {
    pub re: f64,
    pub im: f64,
}

impl C64 {
    #[inline]
    pub const fn new(re: f64, im: f64) -> Self {
        Self { re, im }
    }
    #[inline]
    pub fn abs(self) -> f64 {
        self.re.hypot(self.im)
    }
    #[inline]
    pub fn add(self, o: Self) -> Self {
        Self::new(self.re + o.re, self.im + o.im)
    }
    #[inline]
    pub fn sub(self, o: Self) -> Self {
        Self::new(self.re - o.re, self.im - o.im)
    }
    #[inline]
    pub fn mul(self, o: Self) -> Self {
        Self::new(self.re * o.re - self.im * o.im, self.re * o.im + self.im * o.re)
    }
    #[inline]
    pub fn div(self, o: Self) -> Self {
        let d = (o.re * o.re + o.im * o.im).max(1e-30);
        Self::new((self.re * o.re + self.im * o.im) / d, (self.im * o.re - self.re * o.im) / d)
    }
    #[inline]
    pub fn cosh(self) -> Self {
        Self::new(self.re.cosh() * self.im.cos(), self.re.sinh() * self.im.sin())
    }
    #[inline]
    pub fn sinh(self) -> Self {
        Self::new(self.re.sinh() * self.im.cos(), self.re.cosh() * self.im.sin())
    }
    #[inline]
    pub fn tanh(self) -> Self {
        self.sinh().div(self.cosh())
    }
}

/// 2x2 complex acoustic transfer matrix mapping [P_in, Q_in]^T -> [P_out, Q_out]^T.
#[derive(Debug, Clone, Copy)]
struct Tm2 {
    a: C64,
    b: C64,
    c: C64,
    d: C64,
}

impl Tm2 {
    fn identity() -> Self {
        Self {
            a: C64::new(1.0, 0.0),
            b: C64::new(0.0, 0.0),
            c: C64::new(0.0, 0.0),
            d: C64::new(1.0, 0.0),
        }
    }
    fn mul(self, o: Self) -> Self {
        Self {
            a: self.a.mul(o.a).add(self.b.mul(o.c)),
            b: self.a.mul(o.b).add(self.b.mul(o.d)),
            c: self.c.mul(o.a).add(self.d.mul(o.c)),
            d: self.c.mul(o.b).add(self.d.mul(o.d)),
        }
    }
    fn apply(self, p: C64, q: C64) -> (C64, C64) {
        (self.a.mul(p).add(self.b.mul(q)), self.c.mul(p).add(self.d.mul(q)))
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AcousticElement {
    /// Straight pipe reach of length L (m) and internal diameter (mm)
    Pipe {
        length_m: f64,
        inner_diameter_mm: f64,
        /// Optional acoustic damping ratio per wavelength (default 0.015)
        damping_factor: Option<f64>,
    },
    /// Resistive orifice plate (pressure drop Delta_P_bar / linear acoustic resistance Pa*s/m^3)
    Orifice {
        resistance_pa_s_m3: f64,
    },
    /// Closed side-branch dead leg acting as shunt acoustic admittance Y = (1/Zc_b) * tanh(gamma * L_b)
    ClosedSideBranch {
        length_m: f64,
        inner_diameter_mm: f64,
    },
    /// Pulsation dampener / snubber volume V (m^3) acting as lumped acoustic compliance Y = i*w*V/(rho*c^2)
    VolumeBottle {
        volume_m3: f64,
    },
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum OutletAcousticBc {
    /// Open vessel / infinite plenum (P_out = 0)
    Open,
    /// Closed dead-end valve (Q_out = 0)
    Closed,
    /// Non-reflecting anechoic termination (P_out = Z_c * Q_out)
    Anechoic,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct AcousticTmmConfig {
    pub fluid_density_kg_m3: f64,
    pub speed_of_sound_m_s: f64,
    pub line_pressure_pa: f64,
    /// Inlet reciprocating/centrifugal harmonic volume-velocity amplitude Q_0 (m^3/s, 0-peak)
    pub source_flow_amplitude_m3_s: f64,
    pub outlet_bc: OutletAcousticBc,
    pub elements: Vec<AcousticElement>,
    pub freq_min_hz: f64,
    pub freq_max_hz: f64,
    pub num_freq_steps: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct AcousticFreqPoint {
    pub frequency_hz: f64,
    /// Peak-to-peak acoustic pressure pulsation (Pa) at inlet / max along system
    pub max_pulsation_pp_pa: f64,
    pub max_pulsation_pct_line: f64,
    /// API 618 Guideline 1 / 2 allowable peak-to-peak limit (% of line pressure)
    pub api618_limit_pct: f64,
    /// Maximum unbalanced acoustic shaking force across any pipe reach (N, 0-peak)
    pub max_shaking_force_n: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AcousticTmmResult {
    pub spectrum: Vec<AcousticFreqPoint>,
    pub acoustic_modes_hz: Vec<f64>,
    pub peak_frequency_hz: f64,
    pub peak_pulsation_pp_pa: f64,
    pub peak_pulsation_pct: f64,
    pub peak_shaking_force_n: f64,
    pub passes_api618: bool,
}

fn element_matrix(
    el: &AcousticElement,
    rho: f64,
    c: f64,
    omega: f64,
) -> (Tm2, f64) {
    match el {
        AcousticElement::Pipe {
            length_m,
            inner_diameter_mm,
            damping_factor,
        } => {
            let d = (inner_diameter_mm * 0.001).max(0.005);
            let area = 0.25 * PI * d * d;
            let zc = (rho * c) / area;
            let k = omega / c;
            let alpha = damping_factor.unwrap_or(0.015).max(1e-4) * k;
            let gl = C64::new(alpha * *length_m, k * *length_m);
            let ch = gl.cosh();
            let sh = gl.sinh();
            let tm = Tm2 {
                a: ch,
                b: C64::new(-zc, 0.0).mul(sh),
                c: C64::new(-1.0 / zc, 0.0).mul(sh),
                d: ch,
            };
            (tm, area)
        }
        AcousticElement::Orifice { resistance_pa_s_m3 } => (
            Tm2 {
                a: C64::new(1.0, 0.0),
                b: C64::new(-resistance_pa_s_m3.max(0.0), 0.0),
                c: C64::new(0.0, 0.0),
                d: C64::new(1.0, 0.0),
            },
            0.0,
        ),
        AcousticElement::ClosedSideBranch {
            length_m,
            inner_diameter_mm,
        } => {
            let d = (inner_diameter_mm * 0.001).max(0.005);
            let area = 0.25 * PI * d * d;
            let zc = (rho * c) / area;
            let k = omega / c;
            let gl = C64::new(0.012 * k * *length_m, k * *length_m);
            // Shunt admittance into closed stub: Q_out = Q_in - Y * P_in
            let y = gl.tanh().div(C64::new(zc, 0.0));
            (
                Tm2 {
                    a: C64::new(1.0, 0.0),
                    b: C64::new(0.0, 0.0),
                    c: C64::new(-y.re, -y.im),
                    d: C64::new(1.0, 0.0),
                },
                0.0,
            )
        }
        AcousticElement::VolumeBottle { volume_m3 } => {
            let y_im = (omega * volume_m3.max(1e-6)) / (rho * c * c);
            (
                Tm2 {
                    a: C64::new(1.0, 0.0),
                    b: C64::new(0.0, 0.0),
                    c: C64::new(0.0, -y_im),
                    d: C64::new(1.0, 0.0),
                },
                0.0,
            )
        }
    }
}

/// Solves 1D frequency-domain acoustic pulsation via Transfer Matrix Method (API 618 / BPF / HFAE).
pub fn solve_acoustic_pulsation_tmm(cfg: &AcousticTmmConfig) -> Result<AcousticTmmResult, String> {
    if cfg.elements.is_empty() {
        return Err("Acoustic TMM requires at least one piping element.".into());
    }
    if cfg.fluid_density_kg_m3 <= 0.0 || cfg.speed_of_sound_m_s <= 10.0 || cfg.line_pressure_pa <= 0.0 {
        return Err("Invalid acoustic fluid density, speed of sound, or line pressure.".into());
    }
    if cfg.freq_max_hz <= cfg.freq_min_hz || cfg.freq_min_hz < 0.0 {
        return Err("Invalid frequency sweep bounds for acoustic TMM.".into());
    }

    let rho = cfg.fluid_density_kg_m3;
    let c = cfg.speed_of_sound_m_s;
    let q0 = C64::new(cfg.source_flow_amplitude_m3_s, 0.0);

    // Reference diameter (mm) from first pipe element for API 618 Guideline 2 limit curve
    let ref_id_mm = cfg
        .elements
        .iter()
        .find_map(|e| match e {
            AcousticElement::Pipe { inner_diameter_mm, .. } => Some(*inner_diameter_mm),
            _ => None,
        })
        .unwrap_or(150.0);
    let last_area = cfg
        .elements
        .iter()
        .rev()
        .find_map(|e| match e {
            AcousticElement::Pipe { inner_diameter_mm, .. } => {
                let d = inner_diameter_mm * 0.001;
                Some(0.25 * PI * d * d)
            }
            _ => None,
        })
        .unwrap_or(0.02);
    let z_anechoic = (rho * c) / last_area.max(1e-6);
    let p_bar = (cfg.line_pressure_pa / 1e5).max(1.0);

    let steps = cfg.num_freq_steps.clamp(20, 2000);
    let mut spectrum = Vec::with_capacity(steps + 1);
    let mut peak_pp = 0.0f64;
    let mut peak_pct = 0.0f64;
    let mut peak_freq = cfg.freq_min_hz;
    let mut peak_force = 0.0f64;
    let mut all_pass = true;

    for i in 0..=steps {
        let f = cfg.freq_min_hz + (cfg.freq_max_hz - cfg.freq_min_hz) * (i as f64 / steps as f64);
        let omega = 2.0 * PI * f.max(0.05);

        let mut mats = Vec::with_capacity(cfg.elements.len());
        let mut total = Tm2::identity();
        for el in &cfg.elements {
            let (tm, area) = element_matrix(el, rho, c, omega);
            mats.push((tm, area));
            total = tm.mul(total);
        }

        // Solve for inlet complex pressure P_0 from outlet BC:
        // P_out = A*P_0 + B*Q_0, Q_out = C*P_0 + D*Q_0
        let p0 = match cfg.outlet_bc {
            OutletAcousticBc::Open => {
                // P_out = 0 => P_0 = -(B / A) * Q_0
                C64::new(0.0, 0.0).sub(total.b.mul(q0)).div(total.a)
            }
            OutletAcousticBc::Closed => {
                // Q_out = 0 => P_0 = -(D / C) * Q_0
                C64::new(0.0, 0.0).sub(total.d.mul(q0)).div(total.c)
            }
            OutletAcousticBc::Anechoic => {
                // P_out = Z_c * Q_out => (A - Z_c*C)*P_0 = (Z_c*D - B)*Q_0
                let z = C64::new(z_anechoic, 0.0);
                let num = z.mul(total.d).sub(total.b).mul(q0);
                let den = total.a.sub(z.mul(total.c));
                num.div(den)
            }
        };

        // March along network to find max pulsation amplitude and max unbalanced shaking force
        let mut cur_p = p0;
        let mut cur_q = q0;
        let mut max_p_amp = cur_p.abs();
        let mut max_f_shake = 0.0f64;

        for (tm, area) in &mats {
            let (next_p, next_q) = tm.apply(cur_p, cur_q);
            max_p_amp = max_p_amp.max(next_p.abs());
            if *area > 0.0 {
                let f_unbal = cur_p.sub(next_p).abs() * *area;
                max_f_shake = max_f_shake.max(f_unbal);
            }
            cur_p = next_p;
            cur_q = next_q;
        }

        let pp_pa = 2.0 * max_p_amp;
        let pp_pct = (pp_pa / cfg.line_pressure_pa) * 100.0;
        // API 618 simplified Guideline 2 allowable p-p limit (%) capped at 7% (Guideline 1 ceiling)
        let api_limit = (400.0 / (p_bar * ref_id_mm * f.max(1.0)).sqrt()).clamp(0.5, 7.0);
        if pp_pct > api_limit {
            all_pass = false;
        }
        if pp_pa > peak_pp {
            peak_pp = pp_pa;
            peak_pct = pp_pct;
            peak_freq = f;
        }
        if max_f_shake > peak_force {
            peak_force = max_f_shake;
        }

        spectrum.push(AcousticFreqPoint {
            frequency_hz: f,
            max_pulsation_pp_pa: pp_pa,
            max_pulsation_pct_line: pp_pct,
            api618_limit_pct: api_limit,
            max_shaking_force_n: max_f_shake,
        });
    }

    // Detect local resonance peaks in spectrum
    let mut acoustic_modes_hz = Vec::new();
    for i in 1..spectrum.len().saturating_sub(1) {
        let prev = spectrum[i - 1].max_pulsation_pp_pa;
        let curr = spectrum[i].max_pulsation_pp_pa;
        let next = spectrum[i + 1].max_pulsation_pp_pa;
        if curr > prev && curr > next && curr > peak_pp * 0.15 {
            acoustic_modes_hz.push(spectrum[i].frequency_hz);
        }
    }

    Ok(AcousticTmmResult {
        spectrum,
        acoustic_modes_hz,
        peak_frequency_hz: peak_freq,
        peak_pulsation_pp_pa: peak_pp,
        peak_pulsation_pct: peak_pct,
        peak_shaking_force_n: peak_force,
        passes_api618: all_pass,
    })
}

// ==============================================================================
// 1D LIQUID WATER HAMMER — METHOD OF CHARACTERISTICS (MOC)
// ==============================================================================

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct WaterHammerMocConfig {
    pub pipe_length_m: f64,
    pub inner_diameter_mm: f64,
    pub wall_thickness_mm: f64,
    pub pipe_youngs_modulus_pa: f64,
    pub fluid_density_kg_m3: f64,
    /// Liquid bulk modulus K (Pa, e.g. 2.15e9 for water, 1.3e9 for crude oil)
    pub fluid_bulk_modulus_pa: f64,
    /// Optional explicit wave speed override (m/s); otherwise computed via Korteweg equation
    pub wave_speed_override_m_s: Option<f64>,
    /// Darcy-Weisbach friction factor f (e.g. 0.018)
    pub darcy_friction: f64,
    /// Upstream reservoir static pressure (Pa)
    pub reservoir_pressure_pa: f64,
    /// Initial steady flow velocity v_0 (m/s)
    pub initial_velocity_m_s: f64,
    /// Downstream valve closure duration t_c (s); rapid slam when t_c < 2*L/a
    pub valve_closure_time_s: f64,
    /// Total simulation duration (s)
    pub simulation_time_s: f64,
    /// Number of spatial MOC reaches (e.g. 20..80)
    pub num_reaches: usize,
    /// Fluid vapor pressure P_v (Pa) for cavitation/column-separation detection
    pub vapor_pressure_pa: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct WaterHammerTimePoint {
    pub time_s: f64,
    pub valve_pressure_pa: f64,
    pub midpoint_pressure_pa: f64,
    pub valve_velocity_m_s: f64,
    /// Net axial unbalanced thrust force along the pipeline reach (N)
    pub unbalanced_thrust_n: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct WaterHammerMocResult {
    pub wave_speed_m_s: f64,
    pub critical_time_2l_a_s: f64,
    pub joukowsky_surge_pa: f64,
    pub peak_pressure_pa: f64,
    pub min_pressure_pa: f64,
    pub peak_thrust_n: f64,
    pub cavitation_occurred: bool,
    pub dt_s: f64,
    pub history: Vec<WaterHammerTimePoint>,
}

/// Solves 1D liquid surge / water hammer via exact Courant-1 Method of Characteristics (MOC).
pub fn solve_water_hammer_moc(cfg: &WaterHammerMocConfig) -> Result<WaterHammerMocResult, String> {
    if cfg.pipe_length_m <= 0.1 || cfg.inner_diameter_mm <= 5.0 || cfg.wall_thickness_mm <= 0.5 {
        return Err("Invalid pipe dimensions for Water Hammer MOC.".into());
    }
    if cfg.fluid_density_kg_m3 <= 0.0 || cfg.fluid_bulk_modulus_pa <= 0.0 {
        return Err("Fluid density and bulk modulus must be positive.".into());
    }

    let d = cfg.inner_diameter_mm * 0.001;
    let t = cfg.wall_thickness_mm * 0.001;
    let area = 0.25 * PI * d * d;
    let rho = cfg.fluid_density_kg_m3;
    let g = 9.80665;

    // Korteweg wave speed accounting for elastic pipe wall distensibility (psi ~ 0.91 for anchored steel)
    let wave_speed = cfg.wave_speed_override_m_s.unwrap_or_else(|| {
        let denom = 1.0 + (cfg.fluid_bulk_modulus_pa / cfg.pipe_youngs_modulus_pa.max(1e6)) * (d / t) * 0.91;
        (cfg.fluid_bulk_modulus_pa / (rho * denom)).sqrt()
    });

    let n_reaches = cfg.num_reaches.clamp(8, 200);
    let dx = cfg.pipe_length_m / n_reaches as f64;
    let dt = dx / wave_speed;
    let n_steps = ((cfg.simulation_time_s.max(dt * 4.0) / dt).ceil() as usize).clamp(10, 4000);

    let b_imp = wave_speed / (g * area);
    let r_fric = (cfg.darcy_friction.max(0.0) * dx) / (2.0 * g * d * area * area);

    let h_res = cfg.reservoir_pressure_pa / (rho * g);
    let h_vap = cfg.vapor_pressure_pa.unwrap_or(2339.0) / (rho * g);
    let q0 = cfg.initial_velocity_m_s * area;

    // Initialize steady-state hydraulic grade line H_i = H_res - i * R * Q0 * |Q0|
    let mut h = vec![0.0f64; n_reaches + 1];
    let mut q = vec![q0; n_reaches + 1];
    for i in 0..=n_reaches {
        h[i] = (h_res - (i as f64) * r_fric * q0 * q0.abs()).max(h_vap);
    }

    let h_valve_0 = h[n_reaches].max(h_vap + 0.1);
    let h_down_atm = 0.0f64;
    let cv_0 = if q0.abs() > 1e-12 && h_valve_0 > h_down_atm {
        (q0 * q0) / (h_valve_0 - h_down_atm)
    } else {
        0.0
    };

    let mut h_next = vec![0.0f64; n_reaches + 1];
    let mut q_next = vec![0.0f64; n_reaches + 1];
    let mid_idx = n_reaches / 2;

    let mut history = Vec::with_capacity(n_steps + 1);
    let mut peak_p = cfg.reservoir_pressure_pa;
    let mut min_p = cfg.reservoir_pressure_pa;
    let mut peak_thrust = 0.0f64;
    let mut cavitation = false;

    let stride_out = (n_steps / 300).max(1);

    for step in 0..=n_steps {
        let time_s = step as f64 * dt;
        let p_valve = h[n_reaches] * rho * g;
        let p_mid = h[mid_idx] * rho * g;
        let p_inlet = h[0] * rho * g;
        let thrust = (p_valve - p_inlet) * area;

        if p_valve > peak_p { peak_p = p_valve; }
        if p_mid > peak_p { peak_p = p_mid; }
        if p_valve < min_p { min_p = p_valve; }
        if p_mid < min_p { min_p = p_mid; }
        if thrust.abs() > peak_thrust { peak_thrust = thrust.abs(); }

        if step % stride_out == 0 || step == n_steps {
            history.push(WaterHammerTimePoint {
                time_s,
                valve_pressure_pa: p_valve,
                midpoint_pressure_pa: p_mid,
                valve_velocity_m_s: q[n_reaches] / area,
                unbalanced_thrust_n: thrust,
            });
        }

        if step == n_steps {
            break;
        }

        // Upstream reservoir BC (i = 0): H_0 = H_res, C- from node 1
        let cm_0 = h[1] - b_imp * q[1] + r_fric * q[1] * q[1].abs();
        h_next[0] = h_res;
        q_next[0] = (h_res - cm_0) / b_imp;

        // Interior nodes (1 .. n_reaches - 1)
        for i in 1..n_reaches {
            let cp = h[i - 1] + b_imp * q[i - 1] - r_fric * q[i - 1] * q[i - 1].abs();
            let cm = h[i + 1] - b_imp * q[i + 1] + r_fric * q[i + 1] * q[i + 1].abs();
            let mut hi = 0.5 * (cp + cm);
            if hi <= h_vap {
                hi = h_vap;
                cavitation = true;
            }
            h_next[i] = hi;
            q_next[i] = (cp - cm) / (2.0 * b_imp);
        }

        // Downstream valve BC (i = n_reaches): C+ from node n-1 + valve opening tau(t+dt)
        let t_next = (step + 1) as f64 * dt;
        let tau = if cfg.valve_closure_time_s <= 1e-9 {
            0.0
        } else {
            (1.0 - t_next / cfg.valve_closure_time_s).clamp(0.0, 1.0)
        };
        let cp_v = h[n_reaches - 1] + b_imp * q[n_reaches - 1]
            - r_fric * q[n_reaches - 1] * q[n_reaches - 1].abs();

        if tau <= 1e-9 || cv_0 <= 1e-18 {
            q_next[n_reaches] = 0.0;
            let mut hv = cp_v;
            if hv <= h_vap {
                hv = h_vap;
                cavitation = true;
            }
            h_next[n_reaches] = hv;
        } else {
            // Solve Q^2 + (tau^2 * cv_0 * B)*Q - tau^2 * cv_0 * (Cp - H_down) = 0
            let cv = tau * tau * cv_0;
            let coeff_b = cv * b_imp;
            let rhs_h = (cp_v - h_down_atm).max(0.0);
            let qv = 0.5 * (-coeff_b + (coeff_b * coeff_b + 4.0 * cv * rhs_h).sqrt());
            let mut hv = cp_v - b_imp * qv;
            if hv <= h_vap {
                hv = h_vap;
                cavitation = true;
            }
            q_next[n_reaches] = qv;
            h_next[n_reaches] = hv;
        }

        std::mem::swap(&mut h, &mut h_next);
        std::mem::swap(&mut q, &mut q_next);
    }

    Ok(WaterHammerMocResult {
        wave_speed_m_s: wave_speed,
        critical_time_2l_a_s: 2.0 * cfg.pipe_length_m / wave_speed,
        joukowsky_surge_pa: rho * wave_speed * cfg.initial_velocity_m_s.abs(),
        peak_pressure_pa: peak_p,
        min_pressure_pa: min_p,
        peak_thrust_n: peak_thrust,
        cavitation_occurred: cavitation,
        dt_s: dt,
        history,
    })
}
