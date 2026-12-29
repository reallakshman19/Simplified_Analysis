use crate::frames::norm3;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

const G_ACCEL: f64 = 9.80665;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PumpTripSpec {
    /// Upstream suction reservoir static pressure (Pa)
    pub suction_pressure_pa: f64,
    /// Rated head H_r (m) at rated flow Q_r
    pub rated_head_m: f64,
    /// Shutoff (zero-flow) head H_0 (m, typically 1.25 * H_r)
    pub shutoff_head_m: f64,
    /// Rated volumetric flow Q_r (m^3/s)
    pub rated_flow_m3_s: f64,
    /// Rated speed N_r (RPM)
    pub rated_rpm: f64,
    /// Combined pump + motor polar moment of inertia I (kg*m^2)
    pub inertia_kg_m2: f64,
    /// Time at which power fails and pump begins coastdown (s)
    pub trip_time_s: f64,
    /// True if a discharge check valve snaps shut on reverse flow (Q < 0)
    pub has_check_valve: bool,
    /// Use full 4-quadrant Suter pump characteristics (Wylie & Streeter Ns=1800) supporting reverse flow & turbine runaway
    #[serde(default)]
    pub use_suter_4quadrant: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct AirValveSpec {
    /// Air inflow orifice diameter (mm, admits air when gauge pressure drops below 0 Pa)
    pub inflow_orifice_mm: f64,
    /// Air outflow/release orifice diameter (mm, slower bleed prevents air-slam)
    pub outflow_orifice_mm: f64,
    /// Discharge coefficient Cd (default 0.65)
    #[serde(default)]
    pub cd: Option<f64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ReliefValveSpec {
    /// Cracking / set gauge pressure P_set (Pa)
    pub set_pressure_pa: f64,
    /// Full-lift gauge pressure P_full (Pa, typically 1.10 * P_set)
    pub full_open_pressure_pa: f64,
    /// Rated full-open discharge flow Q_max (m^3/s) at P_full
    pub full_open_flow_m3_s: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SurgeVesselSpec {
    /// Initial gas volume V_g0 (m^3) at steady-state line pressure
    pub initial_gas_volume_m3: f64,
    /// Polytropic gas exponent n (1.2 typical for air/N2 surge vessel; 1.4 adiabatic)
    pub polytropic_exponent: f64,
    /// Inflow / outflow orifice head-loss coefficient K_orif (s^2 / m^5: dH = K * Q * |Q|)
    pub orifice_loss_coeff: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TimedValveSpec {
    /// Downstream discharge static pressure (Pa, e.g. atmospheric 101325 Pa or tank pressure)
    pub downstream_pressure_pa: f64,
    /// Closure start time (s)
    pub close_start_s: f64,
    /// Total closure duration (s)
    pub close_duration_s: f64,
    /// Valve closing exponent m (1.0 = linear, 2.0 = fast-start parabolic)
    #[serde(default)]
    pub closure_exponent: Option<f64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SurgeNetNode {
    pub id: String,
    /// 3D coordinates [x, y, z] (m), where y is vertical elevation z_elev
    pub position_m: [f64; 3],
    /// Kind: "junction" | "reservoir" | "valve" | "dead_end" | "pump_trip" | "surge_vessel"
    pub kind: String,
    /// Reservoir fixed static pressure (Pa) when kind == "reservoir"
    #[serde(default)]
    pub reservoir_pressure_pa: Option<f64>,
    /// Optional step pressure change (Pa) applied at t > 0 on a reservoir (for pulse/transmission tests)
    #[serde(default)]
    pub reservoir_step_pressure_pa: Option<f64>,
    #[serde(default)]
    pub valve: Option<TimedValveSpec>,
    #[serde(default)]
    pub pump: Option<PumpTripSpec>,
    #[serde(default)]
    pub surge_vessel: Option<SurgeVesselSpec>,
    #[serde(default)]
    pub air_valve: Option<AirValveSpec>,
    #[serde(default)]
    pub relief_valve: Option<ReliefValveSpec>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SurgeNetPipe {
    pub id: String,
    pub start_node: usize,
    pub end_node: usize,
    pub inner_diameter_mm: f64,
    pub wall_thickness_mm: f64,
    /// Optional explicit pipe length (m); defaults to Euclidean 3D distance
    #[serde(default)]
    pub length_override_m: Option<f64>,
    /// Darcy-Weisbach friction factor f (e.g. 0.018)
    pub darcy_friction: f64,
    /// Initial steady-state volumetric flow Q_0 (m^3/s, positive from start_node -> end_node)
    pub initial_flow_m3_s: f64,
    /// Optional explicit wave speed override (m/s); else computed via Korteweg equation
    #[serde(default)]
    pub wave_speed_override_m_s: Option<f64>,
    /// True if an inline check valve at start_node slams shut upon reverse flow (Q < -reverse_slam_vel * A)
    #[serde(default)]
    pub has_check_valve: bool,
    /// Reverse velocity threshold (m/s, >= 0) before check valve slams shut (0 = ideal instantaneous)
    #[serde(default)]
    pub check_valve_slam_vel_m_s: Option<f64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SurgeNetworkConfig {
    pub fluid_density_kg_m3: f64,
    pub fluid_bulk_modulus_pa: f64,
    pub pipe_youngs_modulus_pa: f64,
    /// Fluid vapor pressure P_v (Pa, e.g. 2339 Pa for water @ 20 C; absolute gauge baseline = 0 Pa atm)
    pub vapor_pressure_pa: f64,
    /// Reference initial hydraulic grade line (m) used to initialize steady HGL from first reservoir/pump
    pub initial_ref_pressure_pa: f64,
    pub simulation_time_s: f64,
    /// Target minimum number of reaches on shortest pipe (controls Courant-1 dt, e.g. 6..20)
    pub min_reaches_shortest_pipe: usize,
    /// Enable Discrete Vapor Cavity Model (DVCM) column separation tracking
    #[serde(default = "default_true")]
    pub enable_dvcm: bool,
    pub nodes: Vec<SurgeNetNode>,
    pub pipes: Vec<SurgeNetPipe>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
pub struct SurgeTimeSample {
    pub time_s: f64,
    pub max_network_pressure_pa: f64,
    pub min_network_pressure_pa: f64,
    pub total_vapor_cavity_liters: f64,
    pub max_bend_thrust_n: f64,
    pub pump_speed_ratio: f64,
    pub surge_vessel_gas_vol_m3: f64,
    /// Gauge pressure (Pa) at every network node at this timestamp
    pub node_pressures_pa: Vec<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SurgeNodeEnvelope {
    pub node_id: String,
    pub max_pressure_pa: f64,
    pub min_pressure_pa: f64,
    pub max_vapor_cavity_liters: f64,
    pub peak_unbalanced_force_n: f64,
    pub peak_force_vec_n: [f64; 3],
    pub cavitated: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SurgeReachEnvelope {
    pub pipe_id: String,
    pub wave_speed_m_s: f64,
    pub num_reaches: usize,
    pub max_pressure_pa: f64,
    pub min_pressure_pa: f64,
    pub peak_axial_thrust_n: f64,
    pub check_valve_slammed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SurgeNetworkResult {
    pub node_count: usize,
    pub pipe_count: usize,
    pub dt_s: f64,
    pub total_steps: usize,
    pub peak_pressure_pa: f64,
    pub min_pressure_pa: f64,
    pub max_vapor_cavity_liters: f64,
    pub peak_bend_thrust_n: f64,
    pub cavitation_occurred: bool,
    pub node_envelopes: Vec<SurgeNodeEnvelope>,
    pub reach_envelopes: Vec<SurgeReachEnvelope>,
    pub history: Vec<SurgeTimeSample>,
}


/// Wylie & Streeter 4-quadrant Suter dimensionless head WH(theta) & torque WB(theta) tables
/// for specific speed Ns ~ 35 SI (1800 US), indexed by theta = atan2(v, alpha) in [0, 2*pi).
/// At rated point (alpha=1, v=1, theta=45 deg): WH = 0.50 -> H/Hr = 1.00, WB = 0.50 -> T/Tr = 1.00.
const SUTER_WH: [f64; 17] = [
    1.28, 0.92, 0.50, -0.05, -0.58, -0.62, -0.30, 0.20, 0.65, 0.75, 0.72, 0.78, 0.85, 1.02, 1.18, 1.26, 1.28,
];
const SUTER_WB: [f64; 17] = [
    0.44, 0.48, 0.50, 0.22, -0.22, -0.68, -0.95, -0.82, -0.45, -0.20, 0.02, 0.35, 0.72, 0.92, 1.05, 0.78, 0.44,
];

/// Evaluates 4-quadrant Suter (H/Hr, T/Tr) for arbitrary normalized speed alpha = w/w_r and flow v = Q/Q_r.
#[inline]
pub fn eval_suter_4quadrant(alpha: f64, v: f64) -> (f64, f64) {
    let mut th = v.atan2(alpha);
    if th < 0.0 {
        th += 2.0 * PI;
    }
    let idx_f = (th / (2.0 * PI)) * 16.0;
    let i0 = (idx_f.floor() as usize) % 16;
    let i1 = (i0 + 1) % 16;
    let frac = idx_f - idx_f.floor();
    let wh = SUTER_WH[i0] + frac * (SUTER_WH[i1] - SUTER_WH[i0]);
    let wb = SUTER_WB[i0] + frac * (SUTER_WB[i1] - SUTER_WB[i0]);
    let r2 = alpha * alpha + v * v;
    (r2 * wh, r2 * wb)
}

/// Solves an arbitrary branched/looped 3D liquid surge / water hammer piping network using
/// Courant-1 synchronized Method of Characteristics (MOC), Discrete Vapor Cavity Model (DVCM),
/// centrifugal pump inertia coastdown, check-valve slam, and polytropic gas-charged surge vessels.
pub fn solve_branched_surge_network(cfg: &SurgeNetworkConfig) -> Result<SurgeNetworkResult, String> {
    let n_nodes = cfg.nodes.len();
    let n_pipes = cfg.pipes.len();
    if n_nodes < 2 || n_pipes == 0 {
        return Err("Surge network requires >= 2 nodes and >= 1 pipe.".into());
    }
    if cfg.fluid_density_kg_m3 <= 0.0 || cfg.fluid_bulk_modulus_pa <= 0.0 || cfg.pipe_youngs_modulus_pa <= 0.0 {
        return Err("Fluid density, bulk modulus, and pipe Young's modulus must be positive.".into());
    }

    let rho = cfg.fluid_density_kg_m3;
    let rho_g = rho * G_ACCEL;
    let h_vap_gauge = (cfg.vapor_pressure_pa - 101_325.0) / rho_g; // gauge pressure head at vapor pressure (~ -10 m for water)

    // 1. Compute pipe lengths, Korteweg wave speeds, and synchronized global Courant-1 dt
    struct PipeMeta {
        start: usize,
        end: usize,
        len: f64,
        dir: [f64; 3],
        d_m: f64,
        area: f64,
        a_wave: f64,
        n_reach: usize,
        b_imp: f64,
        r_fric: f64,
        has_cv: bool,
        cv_slam_q: f64,
    }

    let mut raw_pipes = Vec::with_capacity(n_pipes);
    let mut min_travel_t = f64::INFINITY;
    for p in &cfg.pipes {
        if p.start_node >= n_nodes || p.end_node >= n_nodes {
            return Err(format!("Pipe {} references invalid node.", p.id));
        }
        let pa = cfg.nodes[p.start_node].position_m;
        let pb = cfg.nodes[p.end_node].position_m;
        let dv = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
        let g_len = norm3(dv);
        let len = p.length_override_m.unwrap_or(g_len).max(1.0);
        let dir = if g_len > 1e-6 { [dv[0] / g_len, dv[1] / g_len, dv[2] / g_len] } else { [1.0, 0.0, 0.0] };
        let d_m = (p.inner_diameter_mm * 0.001).max(0.01);
        let t_m = (p.wall_thickness_mm * 0.001).max(0.001);
        let area = 0.25 * PI * d_m * d_m;
        let a_nom = p.wave_speed_override_m_s.unwrap_or_else(|| {
            let denom = 1.0 + (cfg.fluid_bulk_modulus_pa / cfg.pipe_youngs_modulus_pa) * (d_m / t_m) * 0.91;
            (cfg.fluid_bulk_modulus_pa / (rho * denom)).sqrt()
        });
        min_travel_t = min_travel_t.min(len / a_nom);
        raw_pipes.push((p, len, dir, d_m, area, a_nom));
    }

    let min_reaches = cfg.min_reaches_shortest_pipe.clamp(2, 40);
    let dt = (min_travel_t / (min_reaches as f64)).max(1e-4);
    let n_steps = ((cfg.simulation_time_s.max(dt * 4.0) / dt).ceil() as usize).clamp(10, 4000);

    let mut pipes: Vec<PipeMeta> = Vec::with_capacity(n_pipes);
    for (p, len, dir, d_m, area, a_nom) in raw_pipes {
        let n_reach = ((len / (a_nom * dt)).round() as usize).clamp(2, 200);
        let dx = len / (n_reach as f64);
        let a_adj = dx / dt; // Exact Courant = 1.0 synchronization
        let b_imp = a_adj / (G_ACCEL * area);
        let r_fric = (p.darcy_friction.max(0.0) * dx) / (2.0 * G_ACCEL * d_m * area * area);
        let slam_v = p.check_valve_slam_vel_m_s.unwrap_or(0.0).max(0.0);
        pipes.push(PipeMeta {
            start: p.start_node,
            end: p.end_node,
            len,
            dir,
            d_m,
            area,
            a_wave: a_adj,
            n_reach,
            b_imp,
            r_fric,
            has_cv: p.has_check_valve,
            cv_slam_q: -slam_v * area,
        });
    }

    // Build incident pipe lists per node: (pipe_idx, is_pipe_end) where is_pipe_end==true means C+ arrives at node
    let mut node_inc: Vec<Vec<(usize, bool)>> = vec![Vec::new(); n_nodes];
    for (pi, pm) in pipes.iter().enumerate() {
        node_inc[pm.start].push((pi, false));
        node_inc[pm.end].push((pi, true));
    }

    // 2. Initialize steady-state HGL via BFS from first reservoir/pump node
    let mut node_h0 = vec![f64::NAN; n_nodes];
    let mut queue = std::collections::VecDeque::new();
    for (ni, node) in cfg.nodes.iter().enumerate() {
        let z = node.position_m[1];
        if node.kind == "reservoir" {
            let p_res = node.reservoir_pressure_pa.unwrap_or(cfg.initial_ref_pressure_pa);
            node_h0[ni] = z + p_res / rho_g;
            queue.push_back(ni);
        } else if node.kind == "pump_trip" {
            if let Some(pump) = &node.pump {
                let h_suct = z + pump.suction_pressure_pa / rho_g;
                let q_init = node_inc[ni]
                    .iter()
                    .map(|&(pi, is_end)| if is_end { -cfg.pipes[pi].initial_flow_m3_s } else { cfg.pipes[pi].initial_flow_m3_s })
                    .sum::<f64>();
                let c_p = (pump.shutoff_head_m - pump.rated_head_m).max(0.0) / pump.rated_flow_m3_s.max(1e-6).powi(2);
                let h_p = (pump.shutoff_head_m - c_p * q_init * q_init.abs()).max(0.0);
                node_h0[ni] = h_suct + h_p;
                queue.push_back(ni);
            }
        }
    }
    if queue.is_empty() {
        node_h0[0] = cfg.nodes[0].position_m[1] + cfg.initial_ref_pressure_pa / rho_g;
        queue.push_back(0);
    }
    while let Some(u) = queue.pop_front() {
        let hu = node_h0[u];
        for &(pi, is_end) in &node_inc[u] {
            let pm = &pipes[pi];
            let v = if is_end { pm.start } else { pm.end };
            if !node_h0[v].is_nan() { continue; }
            let q0 = cfg.pipes[pi].initial_flow_m3_s;
            let dh_fric = (pm.n_reach as f64) * pm.r_fric * q0 * q0.abs();
            // Head drops in direction of positive flow (start -> end)
            node_h0[v] = if is_end { hu + dh_fric } else { hu - dh_fric };
            queue.push_back(v);
        }
    }
    for ni in 0..n_nodes {
        if node_h0[ni].is_nan() {
            node_h0[ni] = cfg.nodes[ni].position_m[1] + cfg.initial_ref_pressure_pa / rho_g;
        }
    }

    // Per-pipe state arrays: H, Q_u (upstream side of DVCM node), Q_d (downstream side), V_cav (m^3)
    let mut h_pipe: Vec<Vec<f64>> = Vec::with_capacity(n_pipes);
    let mut qu_pipe: Vec<Vec<f64>> = Vec::with_capacity(n_pipes);
    let mut qd_pipe: Vec<Vec<f64>> = Vec::with_capacity(n_pipes);
    let mut vcav_pipe: Vec<Vec<f64>> = Vec::with_capacity(n_pipes);
    let mut cv_closed = vec![false; n_pipes];

    for (pi, pm) in pipes.iter().enumerate() {
        let n = pm.n_reach;
        let q0 = cfg.pipes[pi].initial_flow_m3_s;
        let hs = node_h0[pm.start];
        let he = node_h0[pm.end];
        let mut hv = vec![0.0; n + 1];
        for i in 0..=n {
            hv[i] = hs + (he - hs) * (i as f64 / n as f64);
        }
        h_pipe.push(hv);
        qu_pipe.push(vec![q0; n + 1]);
        qd_pipe.push(vec![q0; n + 1]);
        vcav_pipe.push(vec![0.0; n + 1]);
    }

    // Per-node DVCM cavity volume, valve Cv0, pump rotational speed, and surge vessel gas volume
    let mut node_vcav = vec![0.0f64; n_nodes];
    let mut node_q_net_prev = vec![0.0f64; n_nodes];
    let mut node_h_curr = node_h0.clone();

    let mut valve_cv0 = vec![0.0f64; n_nodes];
    let mut pump_omega = vec![0.0f64; n_nodes];
    let mut pump_cv_closed = vec![false; n_nodes];
    let mut sv_vgas = vec![0.0f64; n_nodes];
    let mut sv_p0_v0n = vec![0.0f64; n_nodes];
    let mut sv_q_prev = vec![0.0f64; n_nodes];
    let mut air_mass_kg = vec![0.0f64; n_nodes];
    let mut air_vol_m3 = vec![0.0f64; n_nodes];

    for (ni, node) in cfg.nodes.iter().enumerate() {
        let z = node.position_m[1];
        if let Some(val) = &node.valve {
            let h_down = z + val.downstream_pressure_pa / rho_g;
            let q_out0: f64 = node_inc[ni]
                .iter()
                .map(|&(pi, is_end)| if is_end { cfg.pipes[pi].initial_flow_m3_s } else { -cfg.pipes[pi].initial_flow_m3_s })
                .sum();
            let dh0 = (node_h0[ni] - h_down).max(0.05);
            valve_cv0[ni] = (q_out0 * q_out0) / dh0;
        }
        if let Some(pump) = &node.pump {
            pump_omega[ni] = (2.0 * PI * pump.rated_rpm) / 60.0;
        }
        if let Some(sv) = &node.surge_vessel {
            let p_abs0 = ((node_h0[ni] - z) * rho_g + 101_325.0).max(20_000.0);
            sv_vgas[ni] = sv.initial_gas_volume_m3.max(1e-3);
            sv_p0_v0n[ni] = p_abs0 * sv_vgas[ni].powf(sv.polytropic_exponent.clamp(1.0, 1.6));
        }
    }

    // Tracking envelopes
    let mut node_env: Vec<SurgeNodeEnvelope> = cfg
        .nodes
        .iter()
        .map(|n| SurgeNodeEnvelope {
            node_id: n.id.clone(),
            max_pressure_pa: f64::NEG_INFINITY,
            min_pressure_pa: f64::INFINITY,
            max_vapor_cavity_liters: 0.0,
            peak_unbalanced_force_n: 0.0,
            peak_force_vec_n: [0.0; 3],
            cavitated: false,
        })
        .collect();
    let mut reach_env: Vec<SurgeReachEnvelope> = cfg
        .pipes
        .iter()
        .enumerate()
        .map(|(pi, p)| SurgeReachEnvelope {
            pipe_id: p.id.clone(),
            wave_speed_m_s: pipes[pi].a_wave,
            num_reaches: pipes[pi].n_reach,
            max_pressure_pa: f64::NEG_INFINITY,
            min_pressure_pa: f64::INFINITY,
            peak_axial_thrust_n: 0.0,
            check_valve_slammed: false,
        })
        .collect();

    let mut history = Vec::with_capacity(260);
    let stride_out = (n_steps / 250).max(1);
    let (mut glob_max_p, mut glob_min_p, mut glob_max_cav_l, mut glob_peak_thrust) =
        (f64::NEG_INFINITY, f64::INFINITY, 0.0f64, 0.0f64);
    let mut any_cav = false;

    // 3. Time-marching Courant-1 MOC + DVCM loop
    for step in 0..=n_steps {
        let t_now = (step as f64) * dt;

        // Audit current step pressures, cavities, and 3D unbalanced junction thrust forces
        let mut step_max_p = f64::NEG_INFINITY;
        let mut step_min_p = f64::INFINITY;
        let mut step_cav_m3 = 0.0;
        let mut node_p_now = vec![0.0f64; n_nodes];
        let mut node_f_vec = vec![[0.0f64; 3]; n_nodes];

        for ni in 0..n_nodes {
            let p_pa = (node_h_curr[ni] - cfg.nodes[ni].position_m[1]) * rho_g;
            node_p_now[ni] = p_pa;
            step_max_p = step_max_p.max(p_pa);
            step_min_p = step_min_p.min(p_pa);
            node_env[ni].max_pressure_pa = node_env[ni].max_pressure_pa.max(p_pa);
            node_env[ni].min_pressure_pa = node_env[ni].min_pressure_pa.min(p_pa);
            step_cav_m3 += node_vcav[ni];
            let cav_l = node_vcav[ni] * 1000.0;
            if cav_l > 1e-5 {
                node_env[ni].cavitated = true;
                node_env[ni].max_vapor_cavity_liters = node_env[ni].max_vapor_cavity_liters.max(cav_l);
                any_cav = true;
            }
        }

        for (pi, pm) in pipes.iter().enumerate() {
            let za = cfg.nodes[pm.start].position_m[1];
            let zb = cfg.nodes[pm.end].position_m[1];
            for i in 0..=pm.n_reach {
                let z_i = za + (zb - za) * (i as f64 / pm.n_reach as f64);
                let p_i = (h_pipe[pi][i] - z_i) * rho_g;
                reach_env[pi].max_pressure_pa = reach_env[pi].max_pressure_pa.max(p_i);
                reach_env[pi].min_pressure_pa = reach_env[pi].min_pressure_pa.min(p_i);
                step_max_p = step_max_p.max(p_i);
                step_min_p = step_min_p.min(p_i);
                if i > 0 && i < pm.n_reach {
                    step_cav_m3 += vcav_pipe[pi][i];
                    if vcav_pipe[pi][i] > 1e-8 { any_cav = true; }
                }
            }
            // Exact axial unbalanced thrust on reach: F_ax = (P_end - P_start) * A along +dir
            let f_ax = (node_p_now[pm.end] - node_p_now[pm.start]) * pm.area;
            reach_env[pi].peak_axial_thrust_n = reach_env[pi].peak_axial_thrust_n.max(f_ax.abs());
            reach_env[pi].check_valve_slammed = cv_closed[pi];
            // Pipe internal pressure pushes outward at its end fittings: -P_start*A*dir at start, +P_end*A*dir at end
            for c in 0..3 {
                node_f_vec[pm.start][c] -= node_p_now[pm.start] * pm.area * pm.dir[c];
                node_f_vec[pm.end][c] += node_p_now[pm.end] * pm.area * pm.dir[c];
            }
        }

        let mut step_max_thrust = 0.0f64;
        for ni in 0..n_nodes {
            let f_mag = norm3(node_f_vec[ni]);
            if cfg.nodes[ni].kind == "junction" || cfg.nodes[ni].kind == "valve" || cfg.nodes[ni].kind == "dead_end" {
                step_max_thrust = step_max_thrust.max(f_mag);
            }
            if f_mag > node_env[ni].peak_unbalanced_force_n {
                node_env[ni].peak_unbalanced_force_n = f_mag;
                node_env[ni].peak_force_vec_n = node_f_vec[ni];
            }
        }

        let step_cav_l = step_cav_m3 * 1000.0;
        glob_max_p = glob_max_p.max(step_max_p);
        glob_min_p = glob_min_p.min(step_min_p);
        glob_max_cav_l = glob_max_cav_l.max(step_cav_l);
        glob_peak_thrust = glob_peak_thrust.max(step_max_thrust);

        if step % stride_out == 0 || step == n_steps {
            let pump_ratio = cfg
                .nodes
                .iter()
                .enumerate()
                .find_map(|(ni, n)| n.pump.as_ref().map(|p| pump_omega[ni] / ((2.0 * PI * p.rated_rpm) / 60.0)))
                .unwrap_or(1.0);
            let sv_vol = cfg
                .nodes
                .iter()
                .enumerate()
                .find_map(|(ni, n)| n.surge_vessel.as_ref().map(|_| sv_vgas[ni]))
                .unwrap_or(0.0);

            history.push(SurgeTimeSample {
                time_s: t_now,
                max_network_pressure_pa: step_max_p,
                min_network_pressure_pa: step_min_p,
                total_vapor_cavity_liters: step_cav_l,
                max_bend_thrust_n: step_max_thrust,
                pump_speed_ratio: pump_ratio,
                surge_vessel_gas_vol_m3: sv_vol,
                node_pressures_pa: node_p_now,
            });
        }

        if step == n_steps {
            break;
        }

        let t_next = ((step + 1) as f64) * dt;
        let mut h_next: Vec<Vec<f64>> = h_pipe.iter().map(|v| vec![0.0; v.len()]).collect();
        let mut qu_next: Vec<Vec<f64>> = qu_pipe.iter().map(|v| vec![0.0; v.len()]).collect();
        let mut qd_next: Vec<Vec<f64>> = qd_pipe.iter().map(|v| vec![0.0; v.len()]).collect();
        let mut vcav_next: Vec<Vec<f64>> = vcav_pipe.iter().map(|v| vec![0.0; v.len()]).collect();

        // (A) Update interior reach points of every pipe with DVCM column separation
        for (pi, pm) in pipes.iter().enumerate() {
            let za = cfg.nodes[pm.start].position_m[1];
            let zb = cfg.nodes[pm.end].position_m[1];
            for i in 1..pm.n_reach {
                let z_i = za + (zb - za) * (i as f64 / pm.n_reach as f64);
                let h_vap_i = z_i + h_vap_gauge;

                let q_left = qd_pipe[pi][i - 1];
                let q_right = qu_pipe[pi][i + 1];
                let cp = h_pipe[pi][i - 1] + pm.b_imp * q_left - pm.r_fric * q_left * q_left.abs();
                let cm = h_pipe[pi][i + 1] - pm.b_imp * q_right + pm.r_fric * q_right * q_right.abs();

                let h_try = 0.5 * (cp + cm);
                if cfg.enable_dvcm && (vcav_pipe[pi][i] > 0.0 || h_try < h_vap_i) {
                    let qu_i = (cp - h_vap_i) / pm.b_imp;
                    let qd_i = (h_vap_i - cm) / pm.b_imp;
                    let dv_cav = 0.5 * dt * ((qd_i - qu_i) + (qd_pipe[pi][i] - qu_pipe[pi][i]));
                    let v_new = vcav_pipe[pi][i] + dv_cav;
                    if v_new > 0.0 {
                        h_next[pi][i] = h_vap_i;
                        qu_next[pi][i] = qu_i;
                        qd_next[pi][i] = qd_i;
                        vcav_next[pi][i] = v_new;
                    } else {
                        // Vapor cavity just collapsed -> liquid columns rejoin with exact MOC shock spike!
                        vcav_next[pi][i] = 0.0;
                        h_next[pi][i] = h_try.max(h_vap_i);
                        let q_m = (cp - cm) / (2.0 * pm.b_imp);
                        qu_next[pi][i] = q_m;
                        qd_next[pi][i] = q_m;
                    }
                } else {
                    h_next[pi][i] = h_try;
                    let q_m = (cp - cm) / (2.0 * pm.b_imp);
                    qu_next[pi][i] = q_m;
                    qd_next[pi][i] = q_m;
                    vcav_next[pi][i] = 0.0;
                }
            }
        }

        // (B) Update every network node (Reservoir, Junction/Tee, Valve, Dead-End, PumpTrip, SurgeVessel)
        for (ni, node) in cfg.nodes.iter().enumerate() {
            let z = node.position_m[1];
            let h_vap_n = z + h_vap_gauge;

            // Gather characteristic constants arriving at node ni from every connected pipe:
            // If pipe ends at ni (C+):   Q_into_node = (Cp - H_n) / B  => sum_c_over_b += Cp/B, sum_inv_b += 1/B
            // If pipe starts at ni (C-): Q_into_node = (Cm - H_n) / B  => sum_c_over_b += Cm/B, sum_inv_b += 1/B
            // So total inflow into node is: Q_in_total(H_n) = sum_c_over_b - sum_inv_b * H_n!
            let mut inc_chars: Vec<(usize, bool, f64, f64, bool)> = Vec::with_capacity(node_inc[ni].len());
            let mut sum_c_over_b = 0.0;
            let mut sum_inv_b = 0.0;

            for &(pi, is_end) in &node_inc[ni] {
                let pm = &pipes[pi];
                let (c_val, blocked) = if is_end {
                    let q_prev = qd_pipe[pi][pm.n_reach - 1];
                    let cp = h_pipe[pi][pm.n_reach - 1] + pm.b_imp * q_prev - pm.r_fric * q_prev * q_prev.abs();
                    (cp, false)
                } else {
                    let q_prev = qu_pipe[pi][1];
                    let cm = h_pipe[pi][1] - pm.b_imp * q_prev + pm.r_fric * q_prev * q_prev.abs();
                    if pm.has_cv && (cv_closed[pi] || q_prev < pm.cv_slam_q) {
                        cv_closed[pi] = true;
                        (cm, true)
                    } else {
                        (cm, false)
                    }
                };
                if !blocked {
                    sum_c_over_b += c_val / pm.b_imp;
                    sum_inv_b += 1.0 / pm.b_imp;
                }
                inc_chars.push((pi, is_end, c_val, pm.b_imp, blocked));
            }

            let h_node: f64;
            let mut q_ext_out = 0.0; // Positive = flow leaving piping network (e.g. out of valve or into surge vessel)

            if node.kind == "reservoir" {
                let p_base = node.reservoir_pressure_pa.unwrap_or(cfg.initial_ref_pressure_pa);
                let p_step = if t_next > 0.0 { node.reservoir_step_pressure_pa.unwrap_or(0.0) } else { 0.0 };
                h_node = z + (p_base + p_step) / rho_g;
            } else if node.kind == "valve" {
                let val = node.valve.as_ref().ok_or("Valve node missing valve spec.")?;
                let h_down = z + val.downstream_pressure_pa / rho_g;
                let tau = if t_next <= val.close_start_s {
                    1.0
                } else if val.close_duration_s <= 1e-9 || t_next >= val.close_start_s + val.close_duration_s {
                    0.0
                } else {
                    let frac = (t_next - val.close_start_s) / val.close_duration_s;
                    (1.0 - frac).powf(val.closure_exponent.unwrap_or(1.0).max(0.25))
                };
                if tau <= 1e-9 || valve_cv0[ni] <= 1e-18 || sum_inv_b <= 1e-18 {
                    let h_try = if sum_inv_b > 1e-18 { sum_c_over_b / sum_inv_b } else { node_h_curr[ni] };
                    h_node = h_try;
                } else {
                    // Q_out = sum_c_over_b - sum_inv_b * H = sqrt(tau^2 * Cv0 * (H - H_down))
                    // Let y = H - H_down >= 0 => (A0 - S*y)^2 = C*y => S^2 y^2 - (2*A0*S + C) y + A0^2 = 0
                    let cv = tau * tau * valve_cv0[ni];
                    let a0 = sum_c_over_b - sum_inv_b * h_down;
                    if a0 <= 0.0 {
                        h_node = (sum_c_over_b / sum_inv_b).max(h_vap_n);
                    } else {
                        // Solve Q^2 / cv + Q / sum_inv_b = a0 / sum_inv_b => Q^2 + (cv / sum_inv_b) Q - (cv * a0 / sum_inv_b) = 0
                        let b_q = cv / sum_inv_b;
                        let qv = 0.5 * (-b_q + (b_q * b_q + 4.0 * b_q * a0).sqrt());
                        q_ext_out = qv;
                        h_node = (sum_c_over_b - qv) / sum_inv_b;
                    }
                }
            } else if node.kind == "pump_trip" {
                let pump = node.pump.as_ref().ok_or("Pump node missing pump spec.")?;
                let w_rated = (2.0 * PI * pump.rated_rpm) / 60.0;
                let h_suct = z + pump.suction_pressure_pa / rho_g;
                let q_r = pump.rated_flow_m3_s.max(1e-6);
                let t_rated = (rho_g * q_r * pump.rated_head_m) / (0.80 * w_rated).max(1.0);
                let use_suter = pump.use_suter_4quadrant.unwrap_or(false);

                if use_suter {
                    let q_prev_p = -node_q_net_prev[ni];
                    if t_next > pump.trip_time_s {
                        let al_prev = pump_omega[ni] / w_rated;
                        let v_prev = q_prev_p / q_r;
                        let (_, tb_ratio) = eval_suter_4quadrant(al_prev, v_prev);
                        let t_hyd = t_rated * tb_ratio;
                        // Unchecked pump can decelerate through zero into reverse turbine runaway (omega < 0)!
                        let next_w = pump_omega[ni] - (t_hyd / pump.inertia_kg_m2.max(0.05)) * dt;
                        pump_omega[ni] = if pump.has_check_valve { next_w.max(0.0) } else { next_w.clamp(-1.8 * w_rated, 1.5 * w_rated) };
                    }
                    let alpha = pump_omega[ni] / w_rated;
                    let h_no_flow = if sum_inv_b > 1e-18 { sum_c_over_b / sum_inv_b } else { h_suct };
                    // Solve f(v) = H_suct + H_r * h_suter(alpha, v) - (sum_c_over_b + v*q_r)/sum_inv_b = 0 via safeguarded secant/Newton
                    let mut v_cur = (q_prev_p / q_r).clamp(-2.5, 2.5);
                    for _ in 0..14 {
                        let (h_rat, _) = eval_suter_4quadrant(alpha, v_cur);
                        let f = h_suct + pump.rated_head_m * h_rat - (sum_c_over_b + v_cur * q_r) / sum_inv_b.max(1e-12);
                        if f.abs() < 1e-5 { break; }
                        let dv = 1e-3;
                        let (h_p, _) = eval_suter_4quadrant(alpha, v_cur + dv);
                        let fp = h_suct + pump.rated_head_m * h_p - (sum_c_over_b + (v_cur + dv) * q_r) / sum_inv_b.max(1e-12);
                        let df = (fp - f) / dv;
                        if df.abs() < 1e-9 { break; }
                        v_cur = (v_cur - (f / df).clamp(-0.35, 0.35)).clamp(-2.5, 2.5);
                    }
                    if pump.has_check_valve && v_cur <= 0.0 {
                        pump_cv_closed[ni] = true;
                        h_node = h_no_flow;
                        q_ext_out = 0.0;
                    } else {
                        pump_cv_closed[ni] = false;
                        let qp = v_cur * q_r;
                        q_ext_out = -qp;
                        h_node = (sum_c_over_b + qp) / sum_inv_b.max(1e-12);
                    }
                } else {
                    let c_p = (pump.shutoff_head_m - pump.rated_head_m).max(0.0) / q_r.powi(2);
                    if t_next > pump.trip_time_s && pump_omega[ni] > 0.0 {
                        let alpha_r = pump_omega[ni] / w_rated;
                        let q_prev_p = (-node_q_net_prev[ni]).max(0.0);
                        let t_hyd = t_rated * (0.35 * alpha_r * alpha_r + 0.65 * alpha_r * (q_prev_p / q_r));
                        pump_omega[ni] = (pump_omega[ni] - (t_hyd / pump.inertia_kg_m2.max(0.05)) * dt).max(0.0);
                    }
                    let alpha = pump_omega[ni] / w_rated;
                    let h_shut = pump.shutoff_head_m * alpha * alpha;
                    let h_no_flow = if sum_inv_b > 1e-18 { sum_c_over_b / sum_inv_b } else { h_suct };
                    let dh_drive = (h_suct + h_shut) - h_no_flow;
                    if dh_drive <= 0.0 && pump.has_check_valve {
                        pump_cv_closed[ni] = true;
                        h_node = h_no_flow;
                        q_ext_out = 0.0;
                    } else if pump_cv_closed[ni] && dh_drive <= 0.0 {
                        h_node = h_no_flow;
                        q_ext_out = 0.0;
                    } else {
                        pump_cv_closed[ni] = false;
                        let inv_s = 1.0 / sum_inv_b.max(1e-12);
                        let qp = if c_p > 1e-9 && dh_drive >= 0.0 {
                            0.5 * (-inv_s + (inv_s * inv_s + 4.0 * c_p * dh_drive).sqrt()) / c_p
                        } else {
                            dh_drive * sum_inv_b
                        };
                        q_ext_out = -qp;
                        h_node = (sum_c_over_b + qp) / sum_inv_b.max(1e-12);
                    }
                }
            } else if node.kind == "surge_vessel" {
                let sv = node.surge_vessel.as_ref().ok_or("Surge vessel node missing spec.")?;
                let n_poly = sv.polytropic_exponent.clamp(1.0, 1.6);
                let c_gas = sv_p0_v0n[ni];
                let v_prev = sv_vgas[ni];
                let q_prev = sv_q_prev[ni]; // positive = flow INTO vessel (compressing gas)

                // Solve scalar nonlinear equation for vessel inflow Q_v (m^3/s):
                // H_pipe(Q_v) = (sum_c_over_b - Q_v) / sum_inv_b
                // V_gas(Q_v) = V_prev - 0.5*dt*(Q_v + q_prev)
                // H_vessel(Q_v) = z + (C_gas / V_gas^n - 101325) / (rho*g) + K_orif * Q_v * |Q_v|
                // Find root f(Q_v) = H_pipe(Q_v) - H_vessel(Q_v) = 0 via safeguarded Newton
                let mut qv = q_prev;
                let v_min = sv.initial_gas_volume_m3 * 0.08;
                let v_max = sv.initial_gas_volume_m3 * 4.5;
                for _ in 0..16 {
                    let v_g = (v_prev - 0.5 * dt * (qv + q_prev)).clamp(v_min, v_max);
                    let p_gas = c_gas / v_g.powf(n_poly);
                    let h_ves = z + (p_gas - 101_325.0) / rho_g + sv.orifice_loss_coeff * qv * qv.abs();
                    let h_pip = (sum_c_over_b - qv) / sum_inv_b.max(1e-12);
                    let f = h_pip - h_ves;
                    if f.abs() < 1e-7 { break; }
                    // df/dQv = -1/sum_inv_b - (n*p_gas / (rho_g * v_g)) * (0.5*dt) - 2*K*|Qv|
                    let df = -(1.0 / sum_inv_b.max(1e-12))
                        - (n_poly * p_gas * 0.5 * dt) / (rho_g * v_g)
                        - 2.0 * sv.orifice_loss_coeff * qv.abs();
                    qv -= f / df.min(-1e-12);
                }
                sv_vgas[ni] = (v_prev - 0.5 * dt * (qv + q_prev)).clamp(v_min, v_max);
                sv_q_prev[ni] = qv;
                q_ext_out = qv;
                h_node = (sum_c_over_b - qv) / sum_inv_b.max(1e-12);
            } else if node.kind == "air_valve" {
                let av = node.air_valve.as_ref().ok_or("Air valve node missing air_valve spec.")?;
                let cd = av.cd.unwrap_or(0.65).clamp(0.2, 0.95);
                let a_in = 0.25 * PI * (av.inflow_orifice_mm.max(2.0) * 0.001).powi(2);
                let a_out = 0.25 * PI * (av.outflow_orifice_mm.max(1.0) * 0.001).powi(2);
                let p_atm = 101_325.0;
                let r_air_t = 287.05 * 293.15; // isothermal air pocket R*T (J/kg)
                let rho_atm = p_atm / r_air_t;

                let h_try = if sum_inv_b > 1e-18 { sum_c_over_b / sum_inv_b } else { node_h_curr[ni] };
                if air_mass_kg[ni] <= 1e-9 && h_try >= z {
                    // Sealed air valve above atmospheric pressure
                    h_node = h_try;
                } else {
                    // Active air pocket: compute local absolute pressure & subsonic/choked orifice air mass flow
                    let p_prev_abs = ((node_h_curr[ni] - z) * rho_g + p_atm).clamp(15_000.0, 20.0e6);
                    let m_dot_air = if p_prev_abs < p_atm {
                        // Vacuum admission (inflow into pipe)
                        let dp = (p_atm - p_prev_abs).min(0.47 * p_atm);
                        cd * a_in * (2.0 * rho_atm * dp).sqrt()
                    } else {
                        // Controlled air release (outflow to atmosphere)
                        let rho_loc = p_prev_abs / r_air_t;
                        let dp = (p_prev_abs - p_atm).min(0.47 * p_prev_abs);
                        -cd * a_out * (2.0 * rho_loc * dp).sqrt()
                    };
                    let m_new = (air_mass_kg[ni] + m_dot_air * dt).max(0.0);
                    if m_new <= 1e-9 {
                        air_mass_kg[ni] = 0.0;
                        air_vol_m3[ni] = 0.0;
                        h_node = h_try.max(z);
                    } else {
                        // Couple air pocket gas law P_abs * V_air = m_new * R * T with liquid continuity V_air = V_prev - dt * Q_in(H)
                        let mut h_sol = node_h_curr[ni].max(h_vap_n + 0.5);
                        let v_prev = air_vol_m3[ni].max(1e-6);
                        for _ in 0..14 {
                            let q_in = sum_c_over_b - sum_inv_b * h_sol;
                            let v_g = (v_prev - dt * q_in).max(1e-6);
                            let p_gas = (m_new * r_air_t) / v_g;
                            let h_gas = z + (p_gas - p_atm) / rho_g;
                            let f = h_sol - h_gas;
                            if f.abs() < 1e-5 { break; }
                            // d(h_gas)/d(h_sol) = -(m*RT / (rho_g * v_g^2)) * (dt * sum_inv_b)
                            let df = 1.0 + ((m_new * r_air_t * dt * sum_inv_b) / (rho_g * v_g * v_g));
                            h_sol -= f / df.max(1.0);
                        }
                        let q_in_fin = sum_c_over_b - sum_inv_b * h_sol;
                        air_mass_kg[ni] = m_new;
                        air_vol_m3[ni] = (v_prev - dt * q_in_fin).max(1e-6);
                        h_node = h_sol;
                        q_ext_out = q_in_fin;
                    }
                }
            } else if node.kind == "relief_valve" {
                let rv = node.relief_valve.as_ref().ok_or("Relief valve node missing relief_valve spec.")?;
                let h_set = z + rv.set_pressure_pa / rho_g;
                let h_full = z + rv.full_open_pressure_pa.max(rv.set_pressure_pa + 1e4) / rho_g;
                let h_try = if sum_inv_b > 1e-18 { sum_c_over_b / sum_inv_b } else { node_h_curr[ni] };
                if h_try <= h_set || sum_inv_b <= 1e-18 {
                    h_node = h_try;
                } else {
                    // Proportional opening discharge Q_rv(H) = Q_max * min(1, (H - H_set)/(H_full - H_set)) * sqrt((H - z)/(H_full - z))
                    let mut h_sol = h_try.min(h_full);
                    for _ in 0..14 {
                        let lift = ((h_sol - h_set) / (h_full - h_set).max(1e-3)).clamp(0.0, 1.0);
                        let q_rv = rv.full_open_flow_m3_s * lift * ((h_sol - z).max(0.01) / (h_full - z).max(0.1)).sqrt();
                        let h_pip = (sum_c_over_b - q_rv) / sum_inv_b;
                        let f = h_sol - h_pip;
                        if f.abs() < 1e-5 { break; }
                        let dq_dh = rv.full_open_flow_m3_s / (h_full - h_set).max(1e-3);
                        h_sol -= f / (1.0 + dq_dh / sum_inv_b);
                    }
                    let lift = ((h_sol - h_set) / (h_full - h_set).max(1e-3)).clamp(0.0, 1.0);
                    q_ext_out = rv.full_open_flow_m3_s * lift * ((h_sol - z).max(0.01) / (h_full - z).max(0.1)).sqrt();
                    h_node = (sum_c_over_b - q_ext_out) / sum_inv_b;
                }
            } else {
                // "junction" or "dead_end"
                h_node = if sum_inv_b > 1e-18 { sum_c_over_b / sum_inv_b } else { node_h_curr[ni] };
            }

            // Apply DVCM at non-reservoir nodes when H_node drops below vapor head
            let mut h_final = h_node;
            if cfg.enable_dvcm && node.kind != "reservoir" && (node_vcav[ni] > 0.0 || h_node < h_vap_n) {
                let q_in_at_vap = sum_c_over_b - sum_inv_b * h_vap_n - q_ext_out;
                // Net outflow from cavity = -q_in_at_vap
                let dv = 0.5 * dt * ((-q_in_at_vap) + (-node_q_net_prev[ni]));
                let v_new = node_vcav[ni] + dv;
                if v_new > 0.0 {
                    node_vcav[ni] = v_new;
                    node_q_net_prev[ni] = q_in_at_vap;
                    h_final = h_vap_n;
                } else {
                    node_vcav[ni] = 0.0;
                    node_q_net_prev[ni] = 0.0;
                    h_final = h_node.max(h_vap_n);
                }
            } else {
                node_vcav[ni] = 0.0;
                node_q_net_prev[ni] = -q_ext_out;
            }

            node_h_curr[ni] = h_final;

            // Scatter solved H_final and exact branch Q back to each connected pipe boundary
            for (pi, is_end, c_val, b_imp, blocked) in inc_chars {
                let pm = &pipes[pi];
                if is_end {
                    let q_end = (c_val - h_final) / b_imp;
                    h_next[pi][pm.n_reach] = h_final;
                    qu_next[pi][pm.n_reach] = q_end;
                    qd_next[pi][pm.n_reach] = q_end;
                } else if blocked {
                    // Check valve slammed shut at pipe start: Q = 0, local downstream pipe head = Cm
                    h_next[pi][0] = c_val.max(h_vap_n);
                    qu_next[pi][0] = 0.0;
                    qd_next[pi][0] = 0.0;
                } else {
                    let q_start = (h_final - c_val) / b_imp;
                    h_next[pi][0] = h_final;
                    qu_next[pi][0] = q_start;
                    qd_next[pi][0] = q_start;
                }
            }
        }

        h_pipe = h_next;
        qu_pipe = qu_next;
        qd_pipe = qd_next;
        vcav_pipe = vcav_next;
    }

    Ok(SurgeNetworkResult {
        node_count: n_nodes,
        pipe_count: n_pipes,
        dt_s: dt,
        total_steps: n_steps,
        peak_pressure_pa: glob_max_p,
        min_pressure_pa: glob_min_p,
        max_vapor_cavity_liters: glob_max_cav_l,
        peak_bend_thrust_n: glob_peak_thrust,
        cavitation_occurred: any_cav,
        node_envelopes: node_env,
        reach_envelopes: reach_env,
        history,
    })
}
