use crate::modal::{compute_element_scalar_mass, solve_modal, ModalConfig};
use crate::post::{linearize_stress_along_line, slice_tet_mesh_by_plane};
use crate::solver::solve_linear_static;
use crate::surface::integrate_consistent_pressure;
use crate::thermal::{solve_steady_thermal, ThermalBoundary, ThermalConfig};
use crate::types::{
    BoundaryConstraint, ElementType, MaterialProps, SolveConfig, SurfaceOrBodyLoad,
    ThermalLoadField,
};
use std::collections::HashMap;

fn build_brick_tet10(
    lx: f64,
    ly: f64,
    lz: f64,
    nx: usize,
    ny: usize,
    nz: usize,
) -> (Vec<f64>, Vec<u32>, Vec<(u32, [f64; 3])>) {
    let mut coords: Vec<f64> = Vec::new();
    let idx_of = |ix: usize, iy: usize, iz: usize| -> u32 {
        ((iz * (ny + 1) + iy) * (nx + 1) + ix) as u32
    };

    for iz in 0..=nz {
        for iy in 0..=ny {
            for ix in 0..=nx {
                coords.push(lx * ix as f64 / nx as f64);
                coords.push(ly * iy as f64 / ny as f64);
                coords.push(lz * iz as f64 / nz as f64);
            }
        }
    }

    let mut edge_mid: HashMap<(u32, u32), u32> = HashMap::new();
    let mut get_mid = |a: u32, b: u32, coords: &mut Vec<f64>| -> u32 {
        let key = if a < b { (a, b) } else { (b, a) };
        if let Some(&m) = edge_mid.get(&key) {
            return m;
        }
        let m = (coords.len() / 3) as u32;
        let a3 = a as usize * 3;
        let b3 = b as usize * 3;
        coords.push(0.5 * (coords[a3] + coords[b3]));
        coords.push(0.5 * (coords[a3 + 1] + coords[b3 + 1]));
        coords.push(0.5 * (coords[a3 + 2] + coords[b3 + 2]));
        edge_mid.insert(key, m);
        m
    };

    let mut conn: Vec<u32> = Vec::new();
    for iz in 0..nz {
        for iy in 0..ny {
            for ix in 0..nx {
                let c0 = idx_of(ix, iy, iz);
                let c1 = idx_of(ix + 1, iy, iz);
                let c2 = idx_of(ix + 1, iy + 1, iz);
                let c3 = idx_of(ix, iy + 1, iz);
                let c4 = idx_of(ix, iy, iz + 1);
                let c5 = idx_of(ix + 1, iy, iz + 1);
                let c6 = idx_of(ix + 1, iy + 1, iz + 1);
                let c7 = idx_of(ix, iy + 1, iz + 1);

                let tets = [
                    [c0, c1, c2, c6],
                    [c0, c2, c3, c6],
                    [c0, c3, c7, c6],
                    [c0, c7, c4, c6],
                    [c0, c4, c5, c6],
                    [c0, c5, c1, c6],
                ];
                for [v0, v1, v2, v3] in tets {
                    let m4 = get_mid(v0, v1, &mut coords);
                    let m5 = get_mid(v1, v2, &mut coords);
                    let m6 = get_mid(v2, v0, &mut coords);
                    let m7 = get_mid(v0, v3, &mut coords);
                    let m8 = get_mid(v2, v3, &mut coords);
                    let m9 = get_mid(v1, v3, &mut coords);
                    conn.extend_from_slice(&[v0, v1, v2, v3, m4, m5, m6, m7, m8, m9]);
                }
            }
        }
    }

    let nodes_with_pos = (0..coords.len() / 3)
        .map(|i| (i as u32, [coords[i * 3], coords[i * 3 + 1], coords[i * 3 + 2]]))
        .collect();
    (coords, conn, nodes_with_pos)
}

fn extract_x_plane_tri6(coords: &[f64], conn: &[u32], target_x: f64, outward_sign: f64) -> Vec<u32> {
    let local_faces: [[usize; 6]; 4] = [
        [0, 2, 1, 6, 5, 4],
        [0, 1, 3, 4, 9, 7],
        [1, 2, 3, 5, 8, 9],
        [2, 0, 3, 6, 7, 8],
    ];
    let mut tris = Vec::new();
    for tet in conn.chunks_exact(10) {
        for lf in &local_faces {
            let n0 = tet[lf[0]] as usize;
            let n1 = tet[lf[1]] as usize;
            let n2 = tet[lf[2]] as usize;
            if (coords[n0 * 3] - target_x).abs() < 1e-9
                && (coords[n1 * 3] - target_x).abs() < 1e-9
                && (coords[n2 * 3] - target_x).abs() < 1e-9
            {
                let u = [
                    coords[n1 * 3] - coords[n0 * 3],
                    coords[n1 * 3 + 1] - coords[n0 * 3 + 1],
                    coords[n1 * 3 + 2] - coords[n0 * 3 + 2],
                ];
                let v = [
                    coords[n2 * 3] - coords[n0 * 3],
                    coords[n2 * 3 + 1] - coords[n0 * 3 + 1],
                    coords[n2 * 3 + 2] - coords[n0 * 3 + 2],
                ];
                let nx = u[1] * v[2] - u[2] * v[1];
                if nx * outward_sign > 0.0 {
                    for &k in lf {
                        tris.push(tet[k]);
                    }
                } else {
                    tris.extend_from_slice(&[
                        tet[lf[0]],
                        tet[lf[2]],
                        tet[lf[1]],
                        tet[lf[5]],
                        tet[lf[4]],
                        tet[lf[3]],
                    ]);
                }
            }
        }
    }
    tris
}

#[test]
fn tri6_consistent_pressure_exact_midside_distribution() {
    let coords = vec![
        0.0, 0.0, 0.0,
        1.0, 0.0, 0.0,
        0.0, 1.0, 0.0,
        0.5, 0.0, 0.0,
        0.5, 0.5, 0.0,
        0.0, 0.5, 0.0,
    ];
    let tris = vec![0u32, 1, 2, 3, 4, 5];
    let mut rhs = vec![0.0; 18];
    let p = 600.0;

    integrate_consistent_pressure(&coords, &tris, 6, p, &mut rhs).unwrap();

    for corner in 0..3 {
        assert!(rhs[corner * 3 + 2].abs() < 1e-12);
    }
    for mid in 3..6 {
        assert!((rhs[mid * 3 + 2] - (-100.0)).abs() < 1e-11);
    }
}

#[test]
fn tet10_uniaxial_patch_test_exact_tensor_and_zero_error() {
    let (coords, conn, nodes) = build_brick_tet10(1.0, 1.0, 1.0, 1, 1, 1);
    let x0: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let y0: Vec<u32> = nodes.iter().filter(|(_, p)| p[1].abs() < 1e-9).map(|(i, _)| *i).collect();
    let z0: Vec<u32> = nodes.iter().filter(|(_, p)| p[2].abs() < 1e-9).map(|(i, _)| *i).collect();
    let x1_tris = extract_x_plane_tri6(&coords, &conn, 1.0, 1.0);

    let e_mod = 200e9;
    let nu = 0.3;
    let stress_target = 100e6;

    let cfg = SolveConfig {
        element_type: ElementType::Tet10,
        material: MaterialProps {
            youngs_modulus_pa: e_mod,
            poissons_ratio: nu,
            density_kg_m3: 7850.0,
            yield_strength_pa: 250e6,
            strength_knockdown: None,
        },
        constraints: vec![
            BoundaryConstraint::SlidingPlane { node_indices: x0, normal: [1.0, 0.0, 0.0] },
            BoundaryConstraint::SlidingPlane { node_indices: y0, normal: [0.0, 1.0, 0.0] },
            BoundaryConstraint::SlidingPlane { node_indices: z0, normal: [0.0, 0.0, 1.0] },
        ],
        loads: vec![SurfaceOrBodyLoad::Pressure {
            surface_tris: x1_tris,
            nodes_per_tri: 6,
            pressure_pa: -stress_target,
        }],
        thermal_field: None,
        num_threads: Some(1),
    };

    let out = solve_linear_static(&coords, &conn, &cfg).unwrap();
    let expected_ux = stress_target / e_mod;

    for (i, p) in &nodes {
        let u_x = out.nodal_disp_f32[*i as usize * 3] as f64;
        assert!((u_x - expected_ux * p[0]).abs() < 1e-8);
    }
    assert!((out.max_von_mises_pa - stress_target).abs() / stress_target < 1e-5);
    assert!((out.max_principal_pa - stress_target).abs() / stress_target < 1e-5);
    assert!(out.min_principal_pa.abs() < 1e2);
    assert!(out.audit.max_stress_discontinuity_pa < 1e2);
    assert!(out.audit.force_balance_rel_error < 1e-10);
    assert!(out.audit.moment_balance_rel_error < 1e-10);
}

#[test]
fn inclined_45deg_sliding_plane_preserves_zero_normal_displacement() {
    let (mut coords, conn, _) = build_brick_tet10(1.0, 1.0, 1.0, 1, 1, 1);
    let inv_s2 = std::f64::consts::FRAC_1_SQRT_2;

    let node_count = coords.len() / 3;
    let mut y0_nodes = Vec::new();
    let mut z0_nodes = Vec::new();
    let mut x0_nodes = Vec::new();
    for i in 0..node_count {
        if coords[i * 3 + 1].abs() < 1e-9 { y0_nodes.push(i as u32); }
        if coords[i * 3 + 2].abs() < 1e-9 { z0_nodes.push(i as u32); }
        if coords[i * 3].abs() < 1e-9 { x0_nodes.push(i as u32); }
    }
    let x1_tris = extract_x_plane_tri6(&coords, &conn, 1.0, 1.0);

    for i in 0..node_count {
        let x = coords[i * 3];
        let y = coords[i * 3 + 1];
        coords[i * 3] = inv_s2 * (x - y);
        coords[i * 3 + 1] = inv_s2 * (x + y);
    }

    let n_x0 = [inv_s2, inv_s2, 0.0];
    let n_y0 = [-inv_s2, inv_s2, 0.0];

    let cfg = SolveConfig {
        element_type: ElementType::Tet10,
        material: MaterialProps {
            youngs_modulus_pa: 100e9,
            poissons_ratio: 0.25,
            density_kg_m3: 2700.0,
            yield_strength_pa: 250e6,
            strength_knockdown: None,
        },
        constraints: vec![
            BoundaryConstraint::SlidingPlane { node_indices: x0_nodes, normal: n_x0 },
            BoundaryConstraint::SlidingPlane { node_indices: y0_nodes.clone(), normal: n_y0 },
            BoundaryConstraint::SlidingPlane { node_indices: z0_nodes, normal: [0.0, 0.0, 1.0] },
        ],
        loads: vec![SurfaceOrBodyLoad::Pressure {
            surface_tris: x1_tris,
            nodes_per_tri: 6,
            pressure_pa: -50e6,
        }],
        thermal_field: None,
        num_threads: Some(1),
    };

    let out = solve_linear_static(&coords, &conn, &cfg).unwrap();

    for i in y0_nodes {
        let u = [
            out.nodal_disp_f32[i as usize * 3] as f64,
            out.nodal_disp_f32[i as usize * 3 + 1] as f64,
            out.nodal_disp_f32[i as usize * 3 + 2] as f64,
        ];
        let u_normal = u[0] * n_y0[0] + u[1] * n_y0[1] + u[2] * n_y0[2];
        assert!(u_normal.abs() < 1e-9, "Normal leakage on 45° plane: {u_normal}");
    }
    assert!((out.max_von_mises_pa - 50e6).abs() / 50e6 < 1e-4);
    assert!(out.audit.force_balance_rel_error < 1e-10);
}

#[test]
fn tet10_cantilever_bending_matches_timoshenko_theory() {
    let (l, h, b) = (1.0, 0.1, 0.1);
    let (coords, conn, nodes) = build_brick_tet10(l, h, b, 8, 2, 2);
    let fixed_root: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let tip_tris = extract_x_plane_tri6(&coords, &conn, l, 1.0);

    let e_mod = 200e9;
    let nu = 0.3;
    let f_tip = -10_000.0;

    let cfg = SolveConfig {
        element_type: ElementType::Tet10,
        material: MaterialProps {
            youngs_modulus_pa: e_mod,
            poissons_ratio: nu,
            density_kg_m3: 7850.0,
            yield_strength_pa: 250e6,
            strength_knockdown: None,
        },
        constraints: vec![BoundaryConstraint::Fixed { node_indices: fixed_root }],
        loads: vec![SurfaceOrBodyLoad::TotalFaceForce {
            surface_tris: tip_tris,
            nodes_per_tri: 6,
            force_n: [0.0, f_tip, 0.0],
        }],
        thermal_field: None,
        num_threads: Some(1),
    };

    let out = solve_linear_static(&coords, &conn, &cfg).unwrap();

    let i_z = b * h.powi(3) / 12.0;
    let g_mod = e_mod / (2.0 * (1.0 + nu));
    let kappa = 5.0 / 6.0;
    let delta_analytic = f_tip.abs() * l.powi(3) / (3.0 * e_mod * i_z)
        + f_tip.abs() * l / (kappa * g_mod * b * h);

    let tip_nodes: Vec<usize> = nodes
        .iter()
        .filter(|(_, p)| (p[0] - l).abs() < 1e-9)
        .map(|(i, _)| *i as usize)
        .collect();
    let avg_tip_uy = tip_nodes
        .iter()
        .map(|&i| out.nodal_disp_f32[i * 3 + 1] as f64)
        .sum::<f64>()
        / tip_nodes.len() as f64;

    let rel_err = (avg_tip_uy.abs() - delta_analytic).abs() / delta_analytic;
    assert!(rel_err < 0.025, "Tet10 cantilever error {:.2}%", rel_err * 100.0);
    assert!(out.audit.force_balance_rel_error < 1e-10);
    assert!(out.audit.moment_balance_rel_error < 1e-10);
}

#[test]
fn volumetric_slice_produces_exact_unit_cross_section_area() {
    let (coords, conn, _) = build_brick_tet10(1.0, 1.0, 1.0, 2, 2, 2);
    let node_count = coords.len() / 3;
    let disp = vec![0.0f32; node_count * 3];
    let scalars: Vec<f32> = (0..node_count).map(|i| (coords[i * 3] * 100.0) as f32).collect();

    let slice = slice_tet_mesh_by_plane(
        &coords, &conn, ElementType::Tet10, &disp, &scalars, [1.0, 0.0, 0.0], 0.37,
    )
    .unwrap();

    assert!(slice.triangle_count >= 16);
    assert!((slice.cut_area_m2 - 1.0).abs() < 1e-9);
    assert!((slice.min_scalar - 37.0).abs() < 1e-4);
    assert!((slice.max_scalar - 37.0).abs() < 1e-4);
}

#[test]
fn stress_linearization_separates_membrane_and_bending_exactly() {
    let (coords, conn, _) = build_brick_tet10(1.0, 1.0, 1.0, 2, 2, 2);
    let node_count = coords.len() / 3;
    let mut tensor = vec![0.0f32; node_count * 6];
    for i in 0..node_count {
        let y = coords[i * 3 + 1];
        tensor[i * 6] = (40e6 + 120e6 * (2.0 * y - 1.0)) as f32;
    }

    let lin = linearize_stress_along_line(
        &coords, &conn, ElementType::Tet10, &tensor,
        [0.5, 0.0, 0.5], [0.5, 1.0, 0.5], 41,
    )
    .unwrap();

    assert!((lin.membrane_tensor_pa[0] - 40e6).abs() / 40e6 < 1e-5);
    assert!((lin.bending_tensor_pa[0] - 120e6).abs() / 120e6 < 1e-3);
    assert!((lin.membrane_plus_bending_b_von_mises_pa - 160e6).abs() / 160e6 < 1e-3);
    assert!(lin.peak_a_von_mises_pa < 2e5);
    assert!(lin.peak_b_von_mises_pa < 2e5);
}

#[test]
fn tet10_duffy_consistent_mass_matches_closed_form_exactly() {
    let coords = vec![
        0.0, 0.0, 0.0,  1.0, 0.0, 0.0,  0.0, 1.0, 0.0,  0.0, 0.0, 1.0,
        0.5, 0.0, 0.0,  0.5, 0.5, 0.0,  0.0, 0.5, 0.0,  0.0, 0.0, 0.5,
        0.0, 0.5, 0.5,  0.5, 0.0, 0.5,
    ];
    let nodes: Vec<u32> = (0..10).collect();
    let (m, mass) = compute_element_scalar_mass(&coords, &nodes, ElementType::Tet10, 420.0, 0.0).unwrap();
    let unit = mass / 420.0;
    assert!((mass - 70.0).abs() < 1e-12);
    assert!((m[0] - 6.0 * unit).abs() < 1e-12);
    assert!((m[1] - 1.0 * unit).abs() < 1e-12);
    assert!((m[4 * 10 + 4] - 32.0 * unit).abs() < 1e-12);
    assert!((m[4 * 10 + 5] - 16.0 * unit).abs() < 1e-12);
    assert!((m[4 * 10 + 8] - 8.0 * unit).abs() < 1e-12);
}

#[test]
fn tet10_cantilever_modal_frequencies_and_effective_mass() {
    let (l, h, b) = (1.0, 0.1, 0.1);
    let (coords, conn, nodes) = build_brick_tet10(l, h, b, 8, 2, 2);
    let fixed_root: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();

    let e_mod = 200e9;
    let rho = 7850.0;
    let cfg = ModalConfig {
        element_type: ElementType::Tet10,
        material: MaterialProps {
            youngs_modulus_pa: e_mod,
            poissons_ratio: 0.3,
            density_kg_m3: rho,
            yield_strength_pa: 250e6,
            strength_knockdown: None,
        },
        constraints: vec![BoundaryConstraint::Fixed { node_indices: fixed_root }],
        num_modes: 4,
        shift_omega_sq: Some(0.0),
        max_iterations: Some(30),
        rel_tol: Some(1e-7),
        num_threads: Some(1),
    };

    let out = solve_modal(&coords, &conn, &cfg).unwrap();
    assert!(out.converged);

    let i_z = b * h.powi(3) / 12.0;
    let f1_analytic = (1.875104_f64.powi(2) / (2.0 * std::f64::consts::PI * l * l))
        * (e_mod * i_z / (rho * b * h)).sqrt();

    let f1 = out.modes[0].frequency_hz;
    let f2 = out.modes[1].frequency_hz;
    assert!((f1 - f1_analytic).abs() / f1_analytic < 0.03);
    assert!((f1 - f2).abs() / f1 < 0.005);

    let eff_yz = out.modes[0].effective_mass_ratio[1] + out.modes[0].effective_mass_ratio[2]
        + out.modes[1].effective_mass_ratio[1] + out.modes[1].effective_mass_ratio[2];
    assert!((eff_yz - 1.226).abs() < 0.06);
}

#[test]
fn steady_thermal_conduction_with_convection_matches_exact_profile() {
    let (coords, conn, nodes) = build_brick_tet10(1.0, 1.0, 1.0, 2, 1, 1);
    let x0: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let x1_tris = extract_x_plane_tri6(&coords, &conn, 1.0, 1.0);

    let cfg = ThermalConfig {
        element_type: ElementType::Tet10,
        conductivity_w_mk: 50.0,
        volumetric_heat_w_m3: None,
        boundaries: vec![
            ThermalBoundary::FixedTemperature { node_indices: x0, temperature: 100.0 },
            ThermalBoundary::Convection {
                surface_tris: x1_tris,
                nodes_per_tri: 6,
                h_w_m2k: 25.0,
                ambient_temp: 20.0,
            },
        ],
        num_threads: Some(1),
    };

    let out = solve_steady_thermal(&coords, &conn, &cfg).unwrap();
    let expected_t1 = 20.0 + 80.0 / (1.0 / 50.0 + 1.0 / 25.0) / 25.0;
    assert!((out.min_temp - expected_t1).abs() < 1e-4);
    assert!((out.max_temp - 100.0).abs() < 1e-6);
    assert!((out.max_flux_w_m2 - 4000.0 / 3.0).abs() < 1e-1);
    assert!(out.audit.energy_balance_rel_error < 1e-9);
}

#[test]
fn thermo_mechanical_free_expansion_zero_stress_and_exact_elongation() {
    let (coords, conn, nodes) = build_brick_tet10(1.0, 1.0, 1.0, 1, 1, 1);
    let x0: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let y0: Vec<u32> = nodes.iter().filter(|(_, p)| p[1].abs() < 1e-9).map(|(i, _)| *i).collect();
    let z0: Vec<u32> = nodes.iter().filter(|(_, p)| p[2].abs() < 1e-9).map(|(i, _)| *i).collect();

    let alpha = 23.0e-6;
    let dt = 100.0;
    let cfg = SolveConfig {
        element_type: ElementType::Tet10,
        material: MaterialProps {
            youngs_modulus_pa: 68.9e9,
            poissons_ratio: 0.33,
            density_kg_m3: 2700.0,
            yield_strength_pa: 276e6,
            strength_knockdown: None,
        },
        constraints: vec![
            BoundaryConstraint::SlidingPlane { node_indices: x0, normal: [1.0, 0.0, 0.0] },
            BoundaryConstraint::SlidingPlane { node_indices: y0, normal: [0.0, 1.0, 0.0] },
            BoundaryConstraint::SlidingPlane { node_indices: z0, normal: [0.0, 0.0, 1.0] },
        ],
        loads: vec![],
        thermal_field: Some(ThermalLoadField {
            thermal_expansion_coeff: alpha,
            reference_temp: 20.0,
            nodal_temperatures: vec![20.0 + dt; nodes.len()],
        }),
        num_threads: Some(1),
    };

    let out = solve_linear_static(&coords, &conn, &cfg).unwrap();
    let expected_dl = alpha * dt;
    for (i, p) in &nodes {
        let ux = out.nodal_disp_f32[*i as usize * 3] as f64;
        assert!((ux - expected_dl * p[0]).abs() < 1e-7);
    }
    assert!(out.max_von_mises_pa < 1e2);
}


use crate::dynamics::{solve_modal_harmonic, HarmonicExcitation, ModalHarmonicConfig};
use crate::fatigue::{
    evaluate_thermowell_ptc193, evaluate_weld_fatigue, Bs7608WeldClass, ThermowellConfig,
    WeldFatigueConfig,
};

#[test]
fn modal_harmonic_resonance_amplification_matches_q_factor() {
    // Steel cantilever L=1.0, H=0.1, B=0.1 under uniform base acceleration a_y = 1.0 m/s^2, zeta = 0.02
    let (coords, conn, nodes) = build_brick_tet10(1.0, 0.1, 0.1, 6, 2, 2);
    let fixed_root: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let zeta = 0.02;

    let out = solve_modal_harmonic(
        &coords,
        &conn,
        &ModalHarmonicConfig {
            element_type: ElementType::Tet10,
            material: MaterialProps {
                youngs_modulus_pa: 200e9,
                poissons_ratio: 0.3,
                density_kg_m3: 7850.0,
                yield_strength_pa: 250e6,
                strength_knockdown: None,
            },
            constraints: vec![BoundaryConstraint::Fixed { node_indices: fixed_root }],
            excitation: HarmonicExcitation::BaseAcceleration {
                direction: [0.0, 1.0, 0.0],
                amplitude_m_s2: 1.0,
            },
            num_modes: 4,
            damping_ratio: zeta,
            freq_min_hz: 1.0,
            freq_max_hz: 120.0,
            num_freq_steps: 40,
            probe_node_index: None,
            num_threads: Some(1),
        },
    )
    .unwrap();

    let f1 = out.modes[0].frequency_hz;
    assert!((out.peak_frequency_hz - f1).abs() / f1 < 0.02, "Peak freq {} vs f1 {}", out.peak_frequency_hz, f1);

    // Ratio of resonant amplitude at f1 to quasi-static amplitude at 1 Hz must match Q = 1 / (2*zeta) = 25.0
    let static_disp = out.frf[0].max_disp_m;
    let q_measured = out.peak_disp_m / static_disp;
    let q_exact = 1.0 / (2.0 * zeta);
    assert!(
        (q_measured - q_exact).abs() / q_exact < 0.06,
        "Resonance amplification Q={q_measured:.2} vs exact {q_exact:.2}"
    );
    assert!(out.peak_von_mises_pa > 1e5);
}

#[test]
fn bs7608_weld_fatigue_matches_standard_curves_and_thickness_knockdown() {
    // Class F at 40 MPa range (amplitude 20 MPa), t=12mm -> exact knee N = 1e7 cycles
    let res_f = evaluate_weld_fatigue(&WeldFatigueConfig {
        weld_class: Bs7608WeldClass::F,
        cyclic_stress_amplitude_pa: 20e6,
        scf: Some(1.0),
        frequency_hz: 50.0,
        wall_thickness_mm: 12.0,
        design_life_years: Some(20.0),
    })
    .unwrap();
    assert!((res_f.stress_range_mpa - 40.0).abs() < 1e-6);
    assert!((res_f.thickness_factor - 1.0).abs() < 1e-9);
    assert!((res_f.allowable_cycles - 9.84e6).abs() / 1e7 < 0.05);

    // Thickness > 16 mm (t=32mm -> factor = 2^0.25 ~ 1.1892) reduces life by 2^(3/4) ~ 1.68x
    let res_thick = evaluate_weld_fatigue(&WeldFatigueConfig {
        weld_class: Bs7608WeldClass::F,
        cyclic_stress_amplitude_pa: 20e6,
        scf: Some(1.0),
        frequency_hz: 50.0,
        wall_thickness_mm: 32.0,
        design_life_years: Some(20.0),
    })
    .unwrap();
    assert!((res_thick.thickness_factor - 2.0_f64.powf(0.25)).abs() < 1e-6);
    assert!(res_thick.allowable_cycles < res_f.allowable_cycles * 0.65);
}

#[test]
fn thermowell_asme_ptc193_separates_safe_and_resonant_stems() {
    let safe = evaluate_thermowell_ptc193(&ThermowellConfig {
        insertion_length_m: 0.15,
        root_od_mm: 28.0,
        tip_od_mm: 20.0,
        bore_id_mm: 6.6,
        youngs_modulus_pa: 193e9,
        metal_density_kg_m3: 8000.0,
        fluid_velocity_m_s: 12.0,
        fluid_density_kg_m3: 25.0,
        fluid_viscosity_pa_s: 1.5e-5,
        damping_ratio: Some(0.0005),
    })
    .unwrap();
    assert!(safe.passes_frequency_limit);
    assert!(safe.frequency_ratio_fs_fn < 0.4);

    let resonant = evaluate_thermowell_ptc193(&ThermowellConfig {
        insertion_length_m: 0.40,
        root_od_mm: 20.0,
        tip_od_mm: 16.0,
        bore_id_mm: 6.6,
        youngs_modulus_pa: 193e9,
        metal_density_kg_m3: 8000.0,
        fluid_velocity_m_s: 18.0,
        fluid_density_kg_m3: 850.0,
        fluid_viscosity_pa_s: 1e-3,
        damping_ratio: Some(0.0005),
    })
    .unwrap();
    assert!(!resonant.passes_frequency_limit);
    assert!(resonant.transverse_resonance_risk || resonant.in_line_resonance_risk);
}


use crate::beam_pipe::{solve_pipe_beam_modal, PipeBeamModalConfig, PipeBeamSegment, PipeBeamSupport};
use crate::fluid_1d::{
    solve_acoustic_pulsation_tmm, solve_water_hammer_moc, AcousticElement, AcousticTmmConfig,
    OutletAcousticBc, WaterHammerMocConfig,
};
use crate::modal_transient::{solve_modal_transient_newmark, ModalTransientConfig, ModalTransientModeInput};

#[test]
fn acoustic_tmm_matches_exact_quarter_wave_organ_pipe_modes() {
    // Open-ended 10 m gas pipe (velocity source at x=0, P=0 at x=10 m), c = 400 m/s
    // Analytical acoustic resonances: f1 = c/(4L) = 10 Hz, f2 = 3c/(4L) = 30 Hz, f3 = 50 Hz
    let out = solve_acoustic_pulsation_tmm(&AcousticTmmConfig {
        fluid_density_kg_m3: 20.0,
        speed_of_sound_m_s: 400.0,
        line_pressure_pa: 30e5,
        source_flow_amplitude_m3_s: 0.01,
        outlet_bc: OutletAcousticBc::Open,
        elements: vec![AcousticElement::Pipe {
            length_m: 10.0,
            inner_diameter_mm: 200.0,
            damping_factor: Some(0.01),
        }],
        freq_min_hz: 2.0,
        freq_max_hz: 60.0,
        num_freq_steps: 580,
    })
    .unwrap();

    assert!(out.acoustic_modes_hz.len() >= 3);
    assert!((out.acoustic_modes_hz[0] - 10.0).abs() < 0.25, "f1={}", out.acoustic_modes_hz[0]);
    assert!((out.acoustic_modes_hz[1] - 30.0).abs() < 0.35, "f2={}", out.acoustic_modes_hz[1]);
    assert!((out.acoustic_modes_hz[2] - 50.0).abs() < 0.45, "f3={}", out.acoustic_modes_hz[2]);
}

#[test]
fn water_hammer_moc_matches_exact_joukowsky_surge_pressure() {
    // Frictionless rapid valve slam (tc < 2L/a) must match delta_P = rho * a * v0 exactly
    let res = solve_water_hammer_moc(&WaterHammerMocConfig {
        pipe_length_m: 500.0,
        inner_diameter_mm: 250.0,
        wall_thickness_mm: 10.0,
        pipe_youngs_modulus_pa: 200e9,
        fluid_density_kg_m3: 1000.0,
        fluid_bulk_modulus_pa: 2.15e9,
        wave_speed_override_m_s: Some(1200.0),
        darcy_friction: 0.0,
        reservoir_pressure_pa: 5e5,
        initial_velocity_m_s: 2.0,
        valve_closure_time_s: 0.1, // < 2*500/1200 = 0.833 s
        simulation_time_s: 2.0,
        num_reaches: 25,
        vapor_pressure_pa: Some(2339.0),
    })
    .unwrap();

    let expected_peak = 5e5 + 1000.0 * 1200.0 * 2.0; // 2.9 MPa
    assert!((res.joukowsky_surge_pa - 2.4e6).abs() < 1e-3);
    assert!(
        (res.peak_pressure_pa - expected_peak).abs() / expected_peak < 0.01,
        "peak {} vs expected {}",
        res.peak_pressure_pa,
        expected_peak
    );
}

#[test]
fn timoshenko_pipe_beam_cantilever_matches_analytical_frequency_with_fluid_mass() {
    // 6" Sch 40 water-filled steel cantilever pipe, L = 4.0 m, subdivided into 8 elements
    let n_elem = 8usize;
    let l = 4.0;
    let nodes_m: Vec<[f64; 3]> = (0..=n_elem).map(|i| [l * i as f64 / n_elem as f64, 0.0, 0.0]).collect();
    let segments: Vec<PipeBeamSegment> = (0..n_elem)
        .map(|i| PipeBeamSegment {
            start_node: i,
            end_node: i + 1,
            outer_diameter_mm: 168.3,
            wall_thickness_mm: 7.11,
            bend_radius_m: None,
        })
        .collect();

    let out = solve_pipe_beam_modal(&PipeBeamModalConfig {
        nodes_m,
        segments,
        supports: vec![PipeBeamSupport { node_index: 0, fixed_dofs: [true; 6] }],
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        metal_density_kg_m3: 7850.0,
        fluid_density_kg_m3: 1000.0,
        insulation_mass_kg_m: Some(0.0),
        num_modes: 4,
    })
    .unwrap();

    let ro: f64 = 0.1683 * 0.5;
    let ri: f64 = ro - 0.00711;
    let i_bend = (std::f64::consts::PI / 4.0) * (ro.powi(4) - ri.powi(4));
    let m_per_m = 7850.0 * std::f64::consts::PI * (ro * ro - ri * ri)
        + 1000.0 * std::f64::consts::PI * ri * ri;
    let f1_analytic = (1.875104_f64.powi(2) / (2.0 * std::f64::consts::PI * l * l))
        * (200e9 * i_bend / m_per_m).sqrt();

    let f1 = out.modes[0].frequency_hz;
    assert!((f1 - f1_analytic).abs() / f1_analytic < 0.02, "f1={f1:.2} vs analytic {f1_analytic:.2}");
}

#[test]
fn modal_transient_newmark_matches_exact_step_daf() {
    // Undamped 10 Hz SDOF under unit step load -> exact analytical DAF = 2.00
    let forces = vec![1000.0; 400];
    let res = solve_modal_transient_newmark(&ModalTransientConfig {
        modes: vec![ModalTransientModeInput {
            frequency_hz: 10.0,
            damping_ratio: 0.0,
            modal_mass_kg: 1.0,
            force_participation: 1.0,
            disp_scale: 1.0,
            stress_scale_pa: 1e8,
        }],
        dt_s: 0.0005, // 200 samples per period
        force_history_n: forces,
    })
    .unwrap();

    assert!(
        (res.dynamic_amplification_factor - 2.0).abs() < 0.01,
        "Undamped step DAF = {}, expected 2.0",
        res.dynamic_amplification_factor
    );
}


use crate::psd::{solve_modal_psd_fatigue, ModalPsdFatigueConfig, PsdAnchorPoint, PsdModeInput};
use crate::shell_mitc4::{
    extrapolate_weld_hotspot_stress, generate_pipe_cylinder_shell_mesh, solve_shell_modal,
    HotspotExtrapConfig, ShellModalConfig, ShellSupport,
};

#[test]
fn mitc4_thin_square_plate_matches_exact_kirchhoff_frequency_without_shear_locking() {
    // Simply-supported thin square steel plate: L=1.0 m, t=0.01 m (L/t = 100 -> severe locking test!)
    // Exact Kirchhoff fundamental frequency: f11 = (pi / L^2) * sqrt(D / (rho * t))
    let n = 6usize;
    let l = 1.0;
    let t = 0.01;
    let e_mod = 200e9;
    let nu = 0.3;
    let rho = 7850.0;

    let mut coords = Vec::new();
    let mut supports = Vec::new();
    for iy in 0..=n {
        for ix in 0..=n {
            let idx = iy * (n + 1) + ix;
            coords.push(l * ix as f64 / n as f64);
            coords.push(l * iy as f64 / n as f64);
            coords.push(0.0);
            if ix == 0 || ix == n || iy == 0 || iy == n {
                supports.push(ShellSupport {
                    node_index: idx,
                    fixed_dofs: [true, true, true, false, false, true],
                });
            }
        }
    }
    let mut conn = Vec::new();
    for iy in 0..n {
        for ix in 0..n {
            let n0 = (iy * (n + 1) + ix) as u32;
            let n1 = n0 + 1;
            let n2 = ((iy + 1) * (n + 1) + ix + 1) as u32;
            let n3 = ((iy + 1) * (n + 1) + ix) as u32;
            conn.extend_from_slice(&[n0, n1, n2, n3]);
        }
    }

    let out = solve_shell_modal(&ShellModalConfig {
        node_coords: coords,
        quad_conn: conn,
        thickness_m: t,
        elem_thickness_m: None,
        youngs_modulus_pa: e_mod,
        poissons_ratio: nu,
        density_kg_m3: rho,
        supports,
        num_modes: 3,
        shift_freq_hz: None,
        max_iterations: Some(30),
        rel_tol: Some(1e-6),
    })
    .unwrap();

    let d_plate = e_mod * t.powi(3) / (12.0 * (1.0 - nu * nu));
    let f11_exact = (std::f64::consts::PI / (l * l)) * (d_plate / (rho * t)).sqrt();
    let f1 = out.modes[0].frequency_hz;
    let rel_err = (f1 - f11_exact).abs() / f11_exact;
    assert!(rel_err < 0.04, "MITC4 plate f1={f1:.2} Hz vs exact {f11_exact:.2} Hz (err {:.1}%)", rel_err * 100.0);
}

#[test]
fn mitc4_thin_pipe_cylinder_extracts_circumferential_aiv_shell_modes() {
    // 20" Sch 20 thin-walled gas pipe header: R = 0.25 m, t = 0.0095 m (D/t ~ 52), L = 1.2 m
    let (coords, conn, supports) = generate_pipe_cylinder_shell_mesh(0.25, 1.2, 20, 6);
    let out = solve_shell_modal(&ShellModalConfig {
        node_coords: coords,
        quad_conn: conn,
        thickness_m: 0.0095,
        elem_thickness_m: None,
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        density_kg_m3: 7850.0,
        supports,
        num_modes: 4,
        shift_freq_hz: Some(0.0),
        max_iterations: Some(35),
        rel_tol: Some(1e-5),
    })
    .unwrap();

    assert!(out.converged);
    assert!(out.modes[0].frequency_hz > 250.0 && out.modes[0].frequency_hz < 1200.0);
    // Axisymmetric cylinder shell modes appear in degenerate cos(n*theta)/sin(n*theta) pairs
    assert!((out.modes[0].frequency_hz - out.modes[1].frequency_hz).abs() / out.modes[0].frequency_hz < 0.02);
}

#[test]
fn modal_psd_white_noise_sdof_matches_exact_rms_and_dirlik_rayleigh_convergence() {
    // SDOF at fn = 100 Hz, zeta = 0.02, M = 1 kg, K = (2*pi*100)^2, stress_scale = K (so sigma = F_dynamic)
    // Exact analytical white-noise RMS: sigma_rms = sqrt( (pi / (4*zeta)) * fn * S_0 )
    let fn_hz = 100.0;
    let zeta = 0.02;
    let wn = 2.0 * std::f64::consts::PI * fn_hz;
    let k_stiff = wn * wn;
    let s0_pa2_hz = 1.0e12; // 1 (MPa)^2 / Hz white noise

    let res = solve_modal_psd_fatigue(&ModalPsdFatigueConfig {
        modes: vec![PsdModeInput {
            frequency_hz: fn_hz,
            damping_ratio: zeta,
            modal_mass_kg: 1.0,
            modal_participation: 1.0,
            modal_stress_pa: k_stiff,
        }],
        input_psd: vec![
            PsdAnchorPoint { frequency_hz: 1.0, psd_value: s0_pa2_hz },
            PsdAnchorPoint { frequency_hz: 300.0, psd_value: s0_pa2_hz },
        ],
        freq_min_hz: 1.0,
        freq_max_hz: 300.0,
        num_freq_steps: 200,
        weld_class: Bs7608WeldClass::F,
        scf: Some(1.0),
        wall_thickness_mm: 10.0,
        exposure_hours: 10.0,
    })
    .unwrap();

    let expected_rms_mpa = ((std::f64::consts::PI / (4.0 * zeta)) * fn_hz * 1.0).sqrt(); // ~62.666 MPa
    let rel_err = (res.rms_stress_mpa - expected_rms_mpa).abs() / expected_rms_mpa;
    assert!(rel_err < 0.03, "PSD RMS={:.2} MPa vs exact {:.2} MPa", res.rms_stress_mpa, expected_rms_mpa);
    // Narrow-band SDOF should have irregularity factor gamma near 1.0 and Dirlik ~= Rayleigh
    assert!(res.irregularity_factor_gamma > 0.90);
    assert!((res.dirlik_damage - res.rayleigh_damage).abs() / res.rayleigh_damage < 0.15);
}

#[test]
fn weld_hotspot_extrapolation_reconstructs_exact_linear_and_quadratic_profiles() {
    // Linear profile sigma(x) = 120 - 40*(x/t) -> s(0.4t)=104, s(1.0t)=80 => exact toe = 120
    let lin = extrapolate_weld_hotspot_stress(&HotspotExtrapConfig {
        sigma_04t_pa: 104e6,
        sigma_10t_pa: 80e6,
        sigma_09t_pa: None,
        sigma_14t_pa: None,
    });
    assert!((lin.linear_hotspot_pa - 120e6).abs() / 120e6 < 1e-2);

    // Quadratic profile sigma(x) = 200 - 100*(x/t) + 50*(x/t)^2 -> at 0.4: 168, 0.9: 150.5, 1.4: 158
    let quad = extrapolate_weld_hotspot_stress(&HotspotExtrapConfig {
        sigma_04t_pa: 168e6,
        sigma_10t_pa: 150e6,
        sigma_09t_pa: Some(150.5e6),
        sigma_14t_pa: Some(158e6),
    });
    assert!((quad.quadratic_hotspot_pa.unwrap() - 200e6).abs() / 200e6 < 0.015);
}


use crate::shell_mitc4::{
    run_tee_pressure_submodel, solve_shell_modal_band, solve_shell_static, ShellModalBandConfig,
    ShellStaticConfig,
};
use crate::tee_shell_mesh::{generate_conformal_pipe_tee_mesh, TeeShellMeshConfig};

#[test]
fn nafems_scordelis_lo_roof_mitc4_benchmark() {
    // Classic MacNeal-Harder / NAFEMS Scordelis-Lo cylindrical barrel vault roof:
    // R = 25, L = 50, t = 0.25, half-angle = 40 deg, E = 4.32e8, nu = 0, self-weight = 90/area (-Y)
    // Exact reference mid-edge vertical deflection: w_ref = 0.3024
    let r = 25.0;
    let l = 50.0;
    let t = 0.25;
    let half_ang = 40.0_f64.to_radians();
    let nx = 10usize;
    let nt = 10usize;

    let mut coords = Vec::new();
    let mut supports = Vec::new();
    for ix in 0..=nx {
        let x = l * (ix as f64) / (nx as f64);
        for it in 0..=nt {
            let th = -half_ang + 2.0 * half_ang * (it as f64) / (nt as f64);
            let nid = ix * (nt + 1) + it;
            coords.push(x);
            coords.push(r * th.cos()); // Y up
            coords.push(r * th.sin()); // Z transverse
            if ix == 0 || ix == nx {
                // Rigid diaphragm ends: Uy = Uz = 0, Rx = 0; axial Ux free at ix=nx
                supports.push(ShellSupport {
                    node_index: nid,
                    fixed_dofs: [ix == 0 && it == nt / 2, true, true, true, false, false],
                });
            }
        }
    }
    let mut conn = Vec::new();
    for ix in 0..nx {
        for it in 0..nt {
            let n0 = (ix * (nt + 1) + it) as u32;
            let n1 = ((ix + 1) * (nt + 1) + it) as u32;
            let n2 = ((ix + 1) * (nt + 1) + it + 1) as u32;
            let n3 = (ix * (nt + 1) + it + 1) as u32;
            conn.extend_from_slice(&[n0, n3, n2, n1]);
        }
    }

    let out = solve_shell_static(&ShellStaticConfig {
        node_coords: coords,
        quad_conn: conn,
        thickness_m: t,
        elem_thickness_m: None,
        youngs_modulus_pa: 4.32e8,
        poissons_ratio: 0.0,
        density_kg_m3: 1.0,
        supports,
        uniform_pressure_pa: 0.0,
        gravity_m_s2: Some([0.0, -90.0 / t, 0.0]),
        nodal_loads: vec![],
    })
    .unwrap();

    // Midpoint of free edge at ix = nx/2, it = 0
    let mid_edge_node = (nx / 2) * (nt + 1);
    let uy_edge = out.full_disp_f64[mid_edge_node * 6 + 1].abs();
    let rel_err = (uy_edge - 0.3024).abs() / 0.3024;
    assert!(
        rel_err < 0.06,
        "Scordelis-Lo roof deflection = {uy_edge:.4} vs NAFEMS ref 0.3024 (err {:.2}%)",
        rel_err * 100.0
    );
}

#[test]
fn mitc4_pressurized_cylinder_matches_exact_barlow_hoop_stress() {
    // Thin-walled cylinder R = 0.25 m, t = 0.01 m (R/t = 25), L = 1.0 m, p = 2.0 MPa
    // Analytical Barlow hoop stress = p*R/t = 50.0 MPa; plane-strain ends -> sigma_x = nu*sigma_h = 15 MPa
    // Exact mid-cylinder Von Mises = sqrt(50^2 - 50*15 + 15^2) = 44.44 MPa
    let (coords, conn, mut supports) = generate_pipe_cylinder_shell_mesh(0.25, 1.0, 24, 16);
    // Restrain axial X at both ends so ends are plane-strain (zero axial strain)
    for s in &mut supports {
        s.fixed_dofs[0] = true;
    }

    let out = solve_shell_static(&ShellStaticConfig {
        node_coords: coords,
        quad_conn: conn,
        thickness_m: 0.01,
        elem_thickness_m: None,
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        density_kg_m3: 7850.0,
        supports,
        uniform_pressure_pa: 2.0e6,
        gravity_m_s2: None,
        nodal_loads: vec![],
    })
    .unwrap();

    // Sample mid-length node (ix = 8, ic = 0 => node = 8*24)
    let mid_node = 8 * 24;
    let vm_mid_mpa = out.nodal_membrane_vm_f32[mid_node] as f64 / 1e6;
    let expected_vm = (50.0_f64.powi(2) - 50.0 * 15.0 + 15.0_f64.powi(2)).sqrt(); // 44.441 MPa
    let rel_err = (vm_mid_mpa - expected_vm).abs() / expected_vm;
    assert!(
        rel_err < 0.03,
        "Pressurized cylinder membrane VM = {vm_mid_mpa:.2} MPa vs exact {expected_vm:.2} MPa"
    );
}

#[test]
fn conformal_3d_pipe_tee_shows_realistic_scf_and_pad_reinforcement_reduction() {
    // 20" Sch 20 header (OD=508, t=9.53) with 8" Sch 40 branch (OD=219.1, t=8.18) under 40 bar internal pressure
    let unreinforced_cfg = TeeShellMeshConfig {
        header_od_mm: 508.0,
        header_wall_mm: 9.53,
        header_length_m: 1.8,
        branch_od_mm: 219.1,
        branch_wall_mm: 8.18,
        branch_length_m: 0.6,
        pad_thickness_mm: None,
        pad_outer_radius_mm: None,
        n_circ: Some(24),
        n_rings: Some(6),
        n_back: Some(8),
        n_end: Some(4),
        n_branch: Some(6),
    };

    let unreinforced = run_tee_pressure_submodel(
        &unreinforced_cfg, 200e9, 0.3, 7850.0, 4.0e6, [0.0, 0.0, 0.0],
    )
    .unwrap();

    // Unreinforced branch cutout must amplify stress significantly above nominal Barlow hoop stress (SCF > 2.0)
    assert!(
        unreinforced.governing_scf > 2.0,
        "Expected realistic tee SCF > 2.0, got {:.2}",
        unreinforced.governing_scf
    );
    assert_eq!(unreinforced.polar_hotspots.len(), 24);

    // Adding a 9.53 mm reinforcing pad around the cutout (R_pad = 165 mm) must lower governing hot-spot stress!
    let mut padded_cfg = unreinforced_cfg.clone();
    padded_cfg.pad_thickness_mm = Some(9.53);
    padded_cfg.pad_outer_radius_mm = Some(165.0);

    let padded = run_tee_pressure_submodel(
        &padded_cfg, 200e9, 0.3, 7850.0, 4.0e6, [0.0, 0.0, 0.0],
    )
    .unwrap();

    assert!(
        padded.max_header_hotspot_mpa < unreinforced.max_header_hotspot_mpa * 0.85,
        "Pad should cut header hot-spot stress: unreinforced={:.1} MPa vs padded={:.1} MPa",
        unreinforced.max_header_hotspot_mpa,
        padded.max_header_hotspot_mpa
    );
}

#[test]
fn indefinite_sp_lu_mid_spectrum_shift_extracts_exact_high_freq_shell_modes() {
    // 20" Sch 20 pipe tee shell mesh -> shift directly into mid-spectrum AIV band (f_shift = 750 Hz) via sp_lu
    let tee = generate_conformal_pipe_tee_mesh(&TeeShellMeshConfig {
        header_od_mm: 508.0,
        header_wall_mm: 9.53,
        header_length_m: 1.5,
        branch_od_mm: 168.3,
        branch_wall_mm: 7.11,
        branch_length_m: 0.45,
        pad_thickness_mm: None,
        pad_outer_radius_mm: None,
        n_circ: Some(16),
        n_rings: Some(4),
        n_back: Some(6),
        n_end: Some(3),
        n_branch: Some(4),
    })
    .unwrap();

    let band = solve_shell_modal_band(&ShellModalBandConfig {
        base: ShellModalConfig {
            node_coords: tee.node_coords,
            quad_conn: tee.quad_conn,
            thickness_m: 0.00953,
            elem_thickness_m: Some(tee.elem_thickness_m),
            youngs_modulus_pa: 200e9,
            poissons_ratio: 0.3,
            density_kg_m3: 7850.0,
            supports: tee.supports,
            num_modes: 4,
            shift_freq_hz: Some(750.0),
            max_iterations: Some(30),
            rel_tol: Some(1e-5),
        },
        freq_min_hz: 400.0,
        freq_max_hz: 1500.0,
        modes_per_shift: Some(4),
        num_shifts: Some(2),
    })
    .unwrap();

    assert!(band.converged && !band.modes.is_empty());
    for m in &band.modes {
        assert!(m.frequency_hz >= 390.0 && m.frequency_hz <= 1530.0);
        assert!(
            m.residual_norm < 1e-3,
            "Mode {} ({:.1} Hz) residual too high: {:.2e}",
            m.mode_index,
            m.frequency_hz,
            m.residual_norm
        );
    }
}


use crate::aiv_3d_psd::{
    compute_iec60534_8_3_spectrum, preumont_segalman_vm_psd_unit, run_tee_aiv_3d_psd_fatigue,
    Iec60534AcousticSpec, TeeAiv3dPsdConfig,
};

#[test]
fn iec60534_8_3_acoustic_spectrum_energy_conservation_and_cuton_modes() {
    let spec = Iec60534AcousticSpec {
        p1_pa: 80.0e5,
        p2_pa: 4.0e5,
        mass_flow_kg_s: 38.0,
        temp_k: 315.0,
        molecular_weight: 19.5,
        gamma: Some(1.28),
        fl_factor: Some(0.85),
        fd_modifier: Some(0.45),
        pipe_id_mm: 488.94, // 20" Sch 20 ID
        upstream_attenuation_db: Some(0.0),
    };
    let out = compute_iec60534_8_3_spectrum(&spec).unwrap();
    assert!(out.regime >= 4, "80->4 bar choked blowdown must be Regime IV/V, got {}", out.regime);
    assert!(out.total_internal_pwl_db > 155.0 && out.total_internal_pwl_db < 190.0);

    // Exact energetic conservation across the 14 1/3-octave bands: 10*log10(sum 10^(Lw_i/10)) == total Lw
    let sum_w: f64 = out.bands.iter().map(|b| 10.0_f64.powf(b.band_pwl_db / 10.0)).sum();
    let recon_db = 10.0 * sum_w.log10();
    assert!(
        (recon_db - out.total_internal_pwl_db).abs() < 0.05,
        "1/3-octave energetic sum {recon_db:.2} dB != total {:.2} dB",
        out.total_internal_pwl_db
    );

    // Exact cylindrical duct cut-on frequency for (m=1,n=0): f10 = 1.8412 * c / (2*pi*R_i)
    let r_i = 0.5 * 0.48894;
    let f10_exact = 1.8412 * out.speed_of_sound_m_s / (2.0 * std::f64::consts::PI * r_i);
    let m10 = out.cut_on_modes.iter().find(|m| m.circ_m == 1 && m.radial_n == 0).unwrap();
    assert!((m10.cut_on_freq_hz - f10_exact).abs() < 1e-3);

    // Lower pressure drop must strictly reduce sound power
    let mut gentle = spec.clone();
    gentle.p1_pa = 6.0e5;
    let out_gentle = compute_iec60534_8_3_spectrum(&gentle).unwrap();
    assert!(out_gentle.total_internal_pwl_db < out.total_internal_pwl_db - 20.0);
}

#[test]
fn preumont_segalman_multiaxial_von_mises_psd_exact_identities() {
    // 1. Uniaxial stress sigma_xx = 10 -> S_eqv = 100
    assert!((preumont_segalman_vm_psd_unit([10.0, 0.0, 0.0], [0.0, 0.0, 0.0]) - 100.0).abs() < 1e-12);
    // 2. Pure shear tau_xy = 10 -> S_eqv = 3 * 100 = 300
    assert!((preumont_segalman_vm_psd_unit([0.0, 0.0, 10.0], [0.0, 0.0, 0.0]) - 300.0).abs() < 1e-12);
    // 3. In-phase equibiaxial (sxx = syy = 10) -> VM = 10 -> S_eqv = 100
    assert!((preumont_segalman_vm_psd_unit([10.0, 10.0, 0.0], [0.0, 0.0, 0.0]) - 100.0).abs() < 1e-12);
    // 4. Out-of-phase equibiaxial (sxx = 10, syy = -10) -> VM = sqrt(3)*10 -> S_eqv = 300
    assert!((preumont_segalman_vm_psd_unit([10.0, -10.0, 0.0], [0.0, 0.0, 0.0]) - 300.0).abs() < 1e-12);
    // 5. 90-degree quadrature (sxx = 10, syy = 10i) -> Re(sxx * conj(syy)) = 0 -> S_eqv = 200
    assert!((preumont_segalman_vm_psd_unit([10.0, 0.0, 0.0], [0.0, 10.0, 0.0]) - 200.0).abs() < 1e-12);
}

#[test]
fn end_to_end_3d_tee_aiv_tensor_psd_and_pad_mitigation() {
    let acoustic = Iec60534AcousticSpec {
        p1_pa: 75.0e5,
        p2_pa: 4.5e5,
        mass_flow_kg_s: 36.0,
        temp_k: 315.0,
        molecular_weight: 19.5,
        gamma: Some(1.28),
        fl_factor: Some(0.85),
        fd_modifier: Some(0.45),
        pipe_id_mm: 488.94,
        upstream_attenuation_db: Some(2.0),
    };

    let bare_mesh = TeeShellMeshConfig {
        header_od_mm: 508.0,
        header_wall_mm: 9.53,
        header_length_m: 1.5,
        branch_od_mm: 168.3,
        branch_wall_mm: 7.11,
        branch_length_m: 0.45,
        pad_thickness_mm: None,
        pad_outer_radius_mm: None,
        n_circ: Some(16),
        n_rings: Some(4),
        n_back: Some(6),
        n_end: Some(3),
        n_branch: Some(4),
    };

    let bare = run_tee_aiv_3d_psd_fatigue(&TeeAiv3dPsdConfig {
        mesh: bare_mesh.clone(),
        acoustic: acoustic.clone(),
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        density_kg_m3: 7850.0,
        damping_ratio: 0.015,
        weld_class: Bs7608WeldClass::F2,
        scf: Some(1.2),
        exposure_hours: 24.0,
        freq_min_hz: 400.0,
        freq_max_hz: 1800.0,
        modes_per_shift: Some(4),
        num_shifts: Some(2),
    })
    .unwrap();

    assert!(bare.extracted_mode_count >= 2);
    assert_eq!(bare.polar_fatigue.len(), 16);
    assert!(bare.governing_header_hotspot_rms_mpa > 0.5);
    assert!(bare.nodal_rms_vm_pa_f32.len() == bare.node_count);
    assert!(!bare.governing_psd_curve.is_empty());

    // Reinforcing the header around the branch with a thick collar pad must reduce header AIV hot-spot RMS stress!
    let mut padded_mesh = bare_mesh;
    padded_mesh.pad_thickness_mm = Some(12.0);
    padded_mesh.pad_outer_radius_mm = Some(150.0);

    let padded = run_tee_aiv_3d_psd_fatigue(&TeeAiv3dPsdConfig {
        mesh: padded_mesh,
        acoustic,
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        density_kg_m3: 7850.0,
        damping_ratio: 0.015,
        weld_class: Bs7608WeldClass::F2,
        scf: Some(1.2),
        exposure_hours: 24.0,
        freq_min_hz: 400.0,
        freq_max_hz: 1800.0,
        modes_per_shift: Some(4),
        num_shifts: Some(2),
    })
    .unwrap();

    assert!(
        padded.governing_header_hotspot_rms_mpa < bare.governing_header_hotspot_rms_mpa,
        "Pad should reduce 3D AIV header RMS stress: bare={:.2} MPa vs padded={:.2} MPa",
        bare.governing_header_hotspot_rms_mpa,
        padded.governing_header_hotspot_rms_mpa
    );
}

#[test]
fn shell_nodal_surface_tensor_recovery_is_frame_consistent_on_pressurized_cylinder() {
    let (coords, conn, mut supports) = generate_pipe_cylinder_shell_mesh(0.25, 1.0, 24, 6);
    for s in &mut supports {
        s.fixed_dofs[0] = true;
    }
    let elem_t = vec![0.01; conn.len() / 4];
    let static_out = solve_shell_static(&ShellStaticConfig {
        node_coords: coords.clone(),
        quad_conn: conn.clone(),
        thickness_m: 0.01,
        elem_thickness_m: Some(elem_t.clone()),
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        density_kg_m3: 7850.0,
        supports,
        uniform_pressure_pa: 2.0e6,
        gravity_m_s2: None,
        nodal_loads: vec![],
    })
    .unwrap();

    let (top, bot) = crate::shell_mitc4::recover_shell_nodal_surface_tensors(
        &coords, &conn, &elem_t, 200e9, 0.3, &static_out.full_disp_f64,
    )
    .unwrap();

    // At mid-length (ix=3), membrane hoop=50 MPa, axial=15 MPa, shear~0 -> Preumont VM^2 = 50^2 + 15^2 - 50*15 = 1975 MPa^2
    let mid_node = 3 * 24;
    let avg_s = [
        0.5 * (top[mid_node][0] + bot[mid_node][0]) / 1e6,
        0.5 * (top[mid_node][1] + bot[mid_node][1]) / 1e6,
        0.5 * (top[mid_node][2] + bot[mid_node][2]) / 1e6,
    ];
    let vm_mpa = preumont_segalman_vm_psd_unit(avg_s, [0.0; 3]).sqrt();
    let expected = (50.0_f64.powi(2) + 15.0_f64.powi(2) - 50.0 * 15.0).sqrt();
    assert!(
        (vm_mpa - expected).abs() / expected < 0.03,
        "Shared-tangent tensor recovery VM={vm_mpa:.2} MPa vs exact {expected:.2} MPa"
    );
}


use crate::plasticity::{
    radial_return_j2, run_thick_cylinder_limit_load, solve_j2_elastoplastic, GaussPlasticState,
    J2HardeningModel, PlasticitySolveConfig, ThickCylinderLimitConfig,
};

#[test]
fn j2_algorithmic_consistent_tangent_matches_finite_differences_to_1e8() {
    let eps0 = [0.0028, -0.0011, 0.0007, 0.0032, -0.0019, 0.0024];
    let state0 = GaussPlasticState {
        eps_p: [0.0004, -0.0002, -0.0002, 0.0005, -0.0001, 0.0002],
        peeq: 0.0006,
    };
    let hard = J2HardeningModel::VoceSaturation {
        linear_h_pa: 2.5e9,
        saturation_stress_pa: 420e6,
        exponent_delta: 18.0,
    };
    let rr = radial_return_j2(eps0, &state0, 200e9, 0.3, 250e6, &hard);
    assert!(rr.yielded);

    let h = 1e-8;
    let mut err_sq = 0.0;
    let mut ref_sq = 0.0;
    for j in 0..6 {
        let mut ep = eps0; ep[j] += h;
        let mut em = eps0; em[j] -= h;
        let sp = radial_return_j2(ep, &state0, 200e9, 0.3, 250e6, &hard).stress;
        let sm = radial_return_j2(em, &state0, 200e9, 0.3, 250e6, &hard).stress;
        for i in 0..6 {
            let fd = (sp[i] - sm[i]) / (2.0 * h);
            err_sq += (rr.c_ep[i][j] - fd).powi(2);
            ref_sq += fd * fd;
            assert!((rr.c_ep[i][j] - rr.c_ep[j][i]).abs() <= 1e-5 * rr.c_ep[i][i].abs().max(1.0));
        }
    }
    let rel_err = (err_sq / ref_sq).sqrt();
    assert!(rel_err < 1e-8, "Consistent tangent FD rel_err = {rel_err:.3e}");
}

#[test]
fn j2_uniaxial_elastoplastic_bar_matches_exact_bilinear_hardening() {
    // 1x1x1 m steel cube under uniaxial tension sigma_x = 350 MPa (> sy0 = 250 MPa), E = 200 GPa, Et = 20 GPa
    // Exact plastic strain: H = E*Et/(E-Et) = 22.222 GPa -> peeq = (350 - 250) / 22222.22 = 0.0045
    // Exact total axial strain: eps_x = 350/200000 + 0.0045 = 0.00625 m
    let (coords, conn, nodes) = build_brick_tet10(1.0, 1.0, 1.0, 1, 1, 1);
    let x0: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let y0: Vec<u32> = nodes.iter().filter(|(_, p)| p[1].abs() < 1e-9).map(|(i, _)| *i).collect();
    let z0: Vec<u32> = nodes.iter().filter(|(_, p)| p[2].abs() < 1e-9).map(|(i, _)| *i).collect();
    let x1_tris = extract_x_plane_tri6(&coords, &conn, 1.0, 1.0);

    let out = solve_j2_elastoplastic(
        &coords,
        &conn,
        &PlasticitySolveConfig {
            element_type: ElementType::Tet10,
            material: MaterialProps {
                youngs_modulus_pa: 200e9,
                poissons_ratio: 0.3,
                density_kg_m3: 7850.0,
                yield_strength_pa: 250e6,
                strength_knockdown: None,
            },
            hardening: J2HardeningModel::LinearIsotropic { tangent_modulus_pa: 20e9 },
            constraints: vec![
                BoundaryConstraint::SlidingPlane { node_indices: x0, normal: [1.0, 0.0, 0.0] },
                BoundaryConstraint::SlidingPlane { node_indices: y0, normal: [0.0, 1.0, 0.0] },
                BoundaryConstraint::SlidingPlane { node_indices: z0, normal: [0.0, 0.0, 1.0] },
            ],
            loads: vec![SurfaceOrBodyLoad::Pressure {
                surface_tris: x1_tris,
                nodes_per_tri: 6,
                pressure_pa: -350e6, // negative pressure = outward tension (+350 MPa)
            }],
            target_load_factor: 1.0,
            num_load_steps: 5,
            max_newton_iters: Some(15),
            force_rel_tol: Some(1e-7),
            max_cutbacks: Some(4),
            asme_required_margin: Some(1.0),
            num_threads: Some(1),
        },
    )
    .unwrap();

    assert!(out.reached_target_load);
    assert!((out.max_peeq - 0.0045).abs() < 1e-4, "peeq={} vs exact 0.0045", out.max_peeq);
    assert!((out.max_von_mises_pa / 1e6 - 350.0).abs() < 0.5);
    let max_ux = nodes
        .iter()
        .filter(|(_, p)| (p[0] - 1.0).abs() < 1e-6)
        .map(|(i, _)| out.nodal_disp_f32[*i as usize * 3] as f64)
        .fold(0.0f64, f64::max);
    assert!((max_ux - 0.00625).abs() < 1e-4, "ux={max_ux} vs exact 0.00625");
}

#[test]
fn lame_hill_thick_walled_cylinder_plastic_collapse_benchmark() {
    // Classic Pressure Vessel V&V: r_i = 0.1 m, r_o = 0.2 m, sy = 250 MPa, Perfectly Plastic
    // Analytical plane-strain initial yield p_y = 108.25 MPa, Hill limit collapse p_lim = 200.09 MPa
    let res = run_thick_cylinder_limit_load(&ThickCylinderLimitConfig {
        inner_radius_m: 0.1,
        outer_radius_m: 0.2,
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        yield_strength_pa: 250e6,
        hardening: J2HardeningModel::PerfectlyPlastic,
        design_pressure_pa: 100e6, // 100 MPa design -> collapse expected near load factor 2.00!
        target_load_factor: 2.3,
        num_load_steps: 12,
        radial_divisions: Some(4),
        asme_required_margin: Some(1.5),
    })
    .unwrap();

    assert!((res.lame_initial_yield_mpa - 108.253).abs() < 0.1);
    assert!((res.hill_plastic_collapse_mpa - 200.088).abs() < 0.1);
    // Must survive past ASME 1.5x design (150 MPa) and collapse cleanly near Hill limit (~195-210 MPa)!
    assert!(res.asme_limit_load_passes, "Achieved {:.1} MPa < 150 MPa", res.achieved_pressure_mpa);
    assert!(
        res.achieved_pressure_mpa > 180.0 && res.achieved_pressure_mpa < 225.0,
        "Thick cylinder collapse {:.1} MPa vs Hill exact {:.1} MPa",
        res.achieved_pressure_mpa,
        res.hill_plastic_collapse_mpa
    );
    assert!(res.max_peeq > 0.001);
}

#[test]
fn cantilever_beam_plastic_hinge_exceeds_first_yield_by_shape_factor() {
    // Rectangular steel cantilever L=1.0, H=0.1, B=0.1, sy=250 MPa:
    // First-yield tip load F_y = (sy * B * H^2 / 6) / L = 41,667 N
    // Full plastic hinge collapse load F_p = 1.5 * F_y = 62,500 N
    let (coords, conn, nodes) = build_brick_tet10(1.0, 0.1, 0.1, 6, 2, 1);
    let root: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let tip_tris = extract_x_plane_tri6(&coords, &conn, 1.0, 0.1);

    let out = solve_j2_elastoplastic(
        &coords,
        &conn,
        &PlasticitySolveConfig {
            element_type: ElementType::Tet10,
            material: MaterialProps {
                youngs_modulus_pa: 200e9,
                poissons_ratio: 0.3,
                density_kg_m3: 7850.0,
                yield_strength_pa: 250e6,
                strength_knockdown: None,
            },
            hardening: J2HardeningModel::LinearIsotropic { tangent_modulus_pa: 1.0e9 },
            constraints: vec![BoundaryConstraint::Fixed { node_indices: root }],
            loads: vec![SurfaceOrBodyLoad::TotalFaceForce {
                surface_tris: tip_tris,
                nodes_per_tri: 6,
                force_n: [0.0, -41_667.0, 0.0], // lambda=1.0 == F_y
            }],
            target_load_factor: 1.54,
            num_load_steps: 8,
            max_newton_iters: Some(18),
            force_rel_tol: Some(1e-5),
            max_cutbacks: Some(4),
            asme_required_margin: Some(1.4),
            num_threads: Some(1),
        },
    )
    .unwrap();

    assert!(out.achieved_load_factor >= 1.40, "Expected plastic hinge load factor >= 1.40, got {:.2}", out.achieved_load_factor);
    assert!(out.max_peeq > 0.0005);
}


use crate::contact_mpc::{
    run_bolted_flange_contact_submodel, run_pipe_shoe_liftoff_submodel, solve_contact_bolt_mpc,
    BoltedFlangeSubmodelConfig, ContactMpcSolveConfig, PipeShoeContactConfig,
    TiedShellSolidMpcSpec,
};

#[test]
fn pipe_shoe_coulomb_stick_slip_and_liftoff_regimes_exact() {
    // 1. STICK regime: Downward load = -100 kN, mu = 0.30 -> breakaway = 30 kN; lateral = 15 kN < 30 kN
    let stick = run_pipe_shoe_liftoff_submodel(&PipeShoeContactConfig {
        shoe_length_m: 0.3,
        shoe_width_m: 0.2,
        shoe_height_m: 0.08,
        friction_mu: 0.30,
        vertical_load_n: -100_000.0,
        lateral_load_n: 15_000.0,
        pipe_lateral_stiffness_n_m: 1.0e5,
    })
    .unwrap();
    assert!(stick.converged);
    assert_eq!(stick.state_label, "STICK");
    assert!((stick.normal_reaction_kn - 100.0).abs() < 2.0, "N={}", stick.normal_reaction_kn);
    assert!(stick.max_penetration_mm < 0.01);
    assert!(stick.max_lateral_disp_mm < 0.05);

    // 2. SLIDING regime: lateral = 50 kN > breakaway 30 kN -> slips cleanly with friction capped at ~30 kN
    let slide = run_pipe_shoe_liftoff_submodel(&PipeShoeContactConfig {
        shoe_length_m: 0.3,
        shoe_width_m: 0.2,
        shoe_height_m: 0.08,
        friction_mu: 0.30,
        vertical_load_n: -100_000.0,
        lateral_load_n: 50_000.0,
        pipe_lateral_stiffness_n_m: 1.0e6,
    })
    .unwrap();
    assert!(slide.converged);
    assert_eq!(slide.state_label, "SLIDING");
    assert!((slide.friction_reaction_kn - 30.0).abs() < 3.0, "Ft={}", slide.friction_reaction_kn);
    assert!(slide.max_lateral_disp_mm > 5.0);

    // 3. LIFT-OFF regime: upward vertical load = +20 kN -> zero normal contact, positive gap!
    let liftoff = run_pipe_shoe_liftoff_submodel(&PipeShoeContactConfig {
        shoe_length_m: 0.3,
        shoe_width_m: 0.2,
        shoe_height_m: 0.08,
        friction_mu: 0.30,
        vertical_load_n: 20_000.0,
        lateral_load_n: 5_000.0,
        pipe_lateral_stiffness_n_m: 1.0e6,
    })
    .unwrap();
    assert!(liftoff.converged);
    assert_eq!(liftoff.state_label, "LIFT_OFF");
    assert!(liftoff.normal_reaction_kn < 1e-3);
    assert!(liftoff.max_liftoff_gap_mm > 1.0);
}

#[test]
fn bolted_flange_2step_pretension_seating_and_operating_prying_check() {
    // 12-bolt flange: Ri=0.10m, Rg=0.135m, Rb=0.155m, Ro=0.18m, t=0.035m, F_pre=90 kN/bolt
    let seated = run_bolted_flange_contact_submodel(&BoltedFlangeSubmodelConfig {
        inner_radius_m: 0.10,
        outer_radius_m: 0.18,
        gasket_outer_radius_m: 0.135,
        bolt_circle_radius_m: 0.155,
        flange_thickness_m: 0.035,
        num_bolts: 12,
        bolt_preload_n: 90_000.0,
        bolt_stiffness_n_m: 2.5e8,
        gasket_stiffness_n_m3: 2.0e10,
        internal_pressure_pa: 6.0e6, // 60 bar operating
        external_axial_tension_n: 0.0,
        min_gasket_seating_mpa: 12.0,
    })
    .unwrap();

    assert!(seated.converged);
    // Operating bolt load must exceed initial preload due to hydrostatic end-thrust prying!
    assert!(
        seated.bolt_operating_kn > seated.bolt_preload_kn,
        "Expected bolt prying above preload: op={:.2} kN vs pre={:.2} kN",
        seated.bolt_operating_kn,
        seated.bolt_preload_kn
    );
    assert!(seated.gasket_avg_pressure_mpa > 15.0);
    assert!(seated.passes_leak_tightness);

    // Extreme over-pressure + external separating tension must unload gasket & fail leak tightness!
    let overloaded = run_bolted_flange_contact_submodel(&BoltedFlangeSubmodelConfig {
        inner_radius_m: 0.10,
        outer_radius_m: 0.18,
        gasket_outer_radius_m: 0.135,
        bolt_circle_radius_m: 0.155,
        flange_thickness_m: 0.035,
        num_bolts: 12,
        bolt_preload_n: 40_000.0,
        bolt_stiffness_n_m: 2.5e8,
        gasket_stiffness_n_m3: 2.0e10,
        internal_pressure_pa: 20.0e6,
        external_axial_tension_n: 450_000.0,
        min_gasket_seating_mpa: 25.0,
    })
    .unwrap();
    assert!(overloaded.gasket_avg_pressure_mpa < seated.gasket_avg_pressure_mpa);
    assert!(!overloaded.passes_leak_tightness);
}

#[test]
fn tied_shell_to_solid_mpc_transfers_exact_bending_moment_to_tet10_cantilever() {
    // 3D Tet10 cantilever beam L=1.0, H=0.1, B=0.1 fixed at x=0;
    // Master 6-DOF shell pilot node at tip centroid (1.0, 0.05, 0.05) tied to all x=1.0 solid nodes!
    // Apply pure bending moment M_z = 5000 N*m at the 6-DOF pilot -> analytical tip deflection:
    // u_y = M * L^2 / (2 * E * I_z), theta_z = M * L / (E * I_z)
    let (l, h, b) = (1.0, 0.1, 0.1);
    let (coords, conn, nodes) = build_brick_tet10(l, h, b, 6, 2, 1);
    let root: Vec<u32> = nodes.iter().filter(|(_, p)| p[0].abs() < 1e-9).map(|(i, _)| *i).collect();
    let tip: Vec<u32> = nodes.iter().filter(|(_, p)| (p[0] - l).abs() < 1e-6).map(|(i, _)| *i).collect();

    let m_z = 5000.0;
    let out = solve_contact_bolt_mpc(
        &coords,
        &conn,
        &ContactMpcSolveConfig {
            element_type: ElementType::Tet10,
            material: MaterialProps {
                youngs_modulus_pa: 200e9,
                poissons_ratio: 0.3,
                density_kg_m3: 7850.0,
                yield_strength_pa: 250e6,
                strength_knockdown: None,
            },
            constraints: vec![BoundaryConstraint::Fixed { node_indices: root }],
            operating_loads: vec![],
            contact_zones: vec![],
            bolts: vec![],
            tied_mpcs: vec![TiedShellSolidMpcSpec {
                id: "tip_shell_tie".into(),
                master_point: [l, 0.5 * h, 0.5 * b],
                master_load_6dof: [0.0, 0.0, 0.0, 0.0, 0.0, m_z],
                master_fixed_6dof: [false; 6],
                slave_solid_nodes: tip,
            }],
            max_uzawa_iters: Some(15),
            max_newton_iters: Some(12),
            num_threads: Some(1),
        },
    )
    .unwrap();

    assert!(out.converged);
    let audit = &out.mpc_audits[0];
    assert!(audit.max_kinematic_error_m < 1e-8, "MPC tie err = {:.2e}", audit.max_kinematic_error_m);
    assert!((audit.transferred_moment_nm[2] - m_z).abs() / m_z < 1e-3, "Mz={}", audit.transferred_moment_nm[2]);

    let iz = b * h.powi(3) / 12.0;
    let uy_exact = (m_z * l * l) / (2.0 * 200e9 * iz);
    let thz_exact = (m_z * l) / (200e9 * iz);
    assert!(
        (audit.master_disp_m[1] - uy_exact).abs() / uy_exact < 0.05,
        "MPC tip uy={:.6} vs exact {:.6}",
        audit.master_disp_m[1],
        uy_exact
    );
    assert!(
        (audit.master_rot_rad[2] - thz_exact).abs() / thz_exact < 0.05,
        "MPC tip rot_z={:.6} vs exact {:.6}",
        audit.master_rot_rad[2],
        thz_exact
    );
}


use crate::acoustic_network::{
    solve_branched_acoustic_network, synthesize_compressor_harmonics, AcousticHarmonicSource,
    AcousticNetNode, AcousticNetOrifice, AcousticNetPipe, AcousticNetworkConfig,
    CompressorCylinderConfig,
};

#[test]
fn branched_acoustic_network_matches_exact_quarter_wave_organ_pipe_modes() {
    let out = solve_branched_acoustic_network(&AcousticNetworkConfig {
        fluid_density_kg_m3: 20.0,
        speed_of_sound_m_s: 400.0,
        kinematic_viscosity_m2_s: Some(0.0),
        line_pressure_pa: 30e5,
        nodes: vec![
            AcousticNetNode { id: "in".into(), position_m: [0.0, 0.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
            AcousticNetNode { id: "out".into(), position_m: [10.0, 0.0, 0.0], bc_kind: "open".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
        ],
        pipes: vec![AcousticNetPipe {
            id: "p1".into(), start_node: 0, end_node: 1, inner_diameter_mm: 200.0, length_override_m: None, damping_factor: Some(0.008),
        }],
        orifices: vec![],
        sources: vec![AcousticHarmonicSource { node_index: 0, q_re_m3_s: 0.01, q_im_m3_s: 0.0 }],
        freq_min_hz: 2.0,
        freq_max_hz: 60.0,
        num_freq_steps: 580,
        discrete_freqs_hz: vec![],
    })
    .unwrap();

    assert!(out.acoustic_modes_hz.len() >= 3);
    assert!((out.acoustic_modes_hz[0] - 10.0).abs() < 0.25);
    assert!((out.acoustic_modes_hz[1] - 30.0).abs() < 0.35);
    assert!((out.acoustic_modes_hz[2] - 50.0).abs() < 0.45);
}

#[test]
fn api618_helmholtz_bottle_choke_bottle_filter_matches_exact_cutoff_and_attenuation() {
    let (rho, c, v1, v2, lc, dc_mm): (f64, f64, f64, f64, f64, f64) = (20.0, 400.0, 0.25, 0.25, 1.0, 100.0);
    let ac = 0.25 * std::f64::consts::PI * (dc_mm * 0.001).powi(2);
    let f_helm_exact = (c / (2.0 * std::f64::consts::PI)) * ((ac / lc) * (1.0 / v1 + 1.0 / v2)).sqrt();

    let out = solve_branched_acoustic_network(&AcousticNetworkConfig {
        fluid_density_kg_m3: rho,
        speed_of_sound_m_s: c,
        kinematic_viscosity_m2_s: Some(0.0),
        line_pressure_pa: 40e5,
        nodes: vec![
            AcousticNetNode { id: "v1".into(), position_m: [0.0, 0.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: Some(v1), dead_leg: None },
            AcousticNetNode { id: "v2".into(), position_m: [lc, 0.0, 0.0], bc_kind: "closed".into(), anechoic_id_mm: None, bottle_volume_m3: Some(v2), dead_leg: None },
        ],
        pipes: vec![AcousticNetPipe {
            id: "choke".into(), start_node: 0, end_node: 1, inner_diameter_mm: dc_mm, length_override_m: None, damping_factor: Some(0.005),
        }],
        orifices: vec![],
        sources: vec![AcousticHarmonicSource { node_index: 0, q_re_m3_s: 0.01, q_im_m3_s: 0.0 }],
        freq_min_hz: 2.0,
        freq_max_hz: 60.0,
        num_freq_steps: 580,
        discrete_freqs_hz: vec![f_helm_exact, 2.5 * f_helm_exact],
    })
    .unwrap();

    // System Helmholtz resonance maximizes w * |P_v2|; verify exact match to f_helm_exact
    let mut best_f = 0.0;
    let mut best_wp = 0.0;
    let mut p_at_fh = 0.0;
    let mut p_at_stop = 0.0;
    for pt in &out.spectrum {
        let p2 = pt.node_pp_pa[1];
        if pt.frequency_hz * p2 > best_wp {
            best_wp = pt.frequency_hz * p2;
            best_f = pt.frequency_hz;
        }
        if (pt.frequency_hz - f_helm_exact).abs() < 0.08 { p_at_fh = p2; }
        if (pt.frequency_hz - 2.5 * f_helm_exact).abs() < 0.08 { p_at_stop = p2; }
    }
    assert!((best_f - f_helm_exact).abs() / f_helm_exact < 0.03, "f_num={best_f:.2} vs exact {f_helm_exact:.2}");
    let tl_db = 20.0 * (p_at_fh / p_at_stop.max(1e-6)).log10();
    assert!(tl_db > 25.0, "Expected > 25 dB stopband attenuation at 2.5*fH, got {tl_db:.1} dB");
}

#[test]
fn branched_looped_parallel_header_symmetry_and_dead_leg_notch_exact() {
    // Looped parallel header: 0 -> 1 -> (2 and 3 in parallel) -> 4 (with 2.0m dead-leg notch at 50 Hz) -> 5 (anechoic)
    let out = solve_branched_acoustic_network(&AcousticNetworkConfig {
        fluid_density_kg_m3: 20.0,
        speed_of_sound_m_s: 400.0,
        kinematic_viscosity_m2_s: Some(1e-5),
        line_pressure_pa: 35e5,
        nodes: vec![
            AcousticNetNode { id: "src".into(), position_m: [0.0, 0.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
            AcousticNetNode { id: "split".into(), position_m: [2.0, 0.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
            AcousticNetNode { id: "br_a".into(), position_m: [4.0, 1.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
            AcousticNetNode { id: "br_b".into(), position_m: [4.0, -1.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
            AcousticNetNode { id: "merge".into(), position_m: [6.0, 0.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: Some([2.0, 150.0]) },
            AcousticNetNode { id: "exit".into(), position_m: [9.0, 0.0, 0.0], bc_kind: "anechoic".into(), anechoic_id_mm: Some(200.0), bottle_volume_m3: None, dead_leg: None },
        ],
        pipes: vec![
            AcousticNetPipe { id: "p01".into(), start_node: 0, end_node: 1, inner_diameter_mm: 200.0, length_override_m: None, damping_factor: Some(0.008) },
            AcousticNetPipe { id: "p12".into(), start_node: 1, end_node: 2, inner_diameter_mm: 150.0, length_override_m: None, damping_factor: Some(0.008) },
            AcousticNetPipe { id: "p24".into(), start_node: 2, end_node: 4, inner_diameter_mm: 150.0, length_override_m: None, damping_factor: Some(0.008) },
            AcousticNetPipe { id: "p13".into(), start_node: 1, end_node: 3, inner_diameter_mm: 150.0, length_override_m: None, damping_factor: Some(0.008) },
            AcousticNetPipe { id: "p34".into(), start_node: 3, end_node: 4, inner_diameter_mm: 150.0, length_override_m: None, damping_factor: Some(0.008) },
            AcousticNetPipe { id: "p45".into(), start_node: 4, end_node: 5, inner_diameter_mm: 200.0, length_override_m: None, damping_factor: Some(0.008) },
        ],
        orifices: vec![AcousticNetOrifice { id: "or1".into(), start_node: 4, end_node: 5, resistance_pa_s_m3: 2.0e6, inertance_kg_m4: None }],
        sources: vec![AcousticHarmonicSource { node_index: 0, q_re_m3_s: 0.015, q_im_m3_s: 0.0 }],
        freq_min_hz: 10.0,
        freq_max_hz: 70.0,
        num_freq_steps: 240,
        discrete_freqs_hz: vec![30.0, 50.0],
    })
    .unwrap();

    // Parallel identical branches must maintain exact symmetry across every frequency
    let mut max_sym_err = 0.0f64;
    let mut p_merge_30 = 0.0;
    let mut p_merge_50 = 0.0;
    for pt in &out.spectrum {
        max_sym_err = max_sym_err.max((pt.node_pp_pa[2] - pt.node_pp_pa[3]).abs());
        if (pt.frequency_hz - 30.0).abs() < 0.05 { p_merge_30 = pt.node_pp_pa[4]; }
        if (pt.frequency_hz - 50.0).abs() < 0.05 { p_merge_50 = pt.node_pp_pa[4]; }
    }
    assert!(max_sym_err < 1e-8, "Parallel branch symmetry error: {max_sym_err:.2e}");
    // Quarter-wave dead leg L=2.0m at c=400 m/s creates a sharp pressure notch at f = 50 Hz!
    assert!(p_merge_50 < p_merge_30 * 0.15, "Dead-leg notch failed: p50={p_merge_50:.1} vs p30={p_merge_30:.1}");
}

#[test]
fn multi_throw_reciprocating_compressor_cancels_odd_orders_at_180_deg_phase() {
    let single = synthesize_compressor_harmonics(&CompressorCylinderConfig {
        rpm: 600.0, // f1 = 10 Hz
        bore_mm: 220.0,
        stroke_mm: 160.0,
        rod_diameter_mm: 55.0,
        conrod_length_mm: 480.0,
        double_acting: true,
        clearance_fraction: 0.12,
        pressure_ratio: 2.8,
        gamma: 1.3,
        throw_phases_deg: vec![0.0],
        max_harmonic_order: 6,
    })
    .unwrap();

    let opposed = synthesize_compressor_harmonics(&CompressorCylinderConfig {
        rpm: 600.0,
        bore_mm: 220.0,
        stroke_mm: 160.0,
        rod_diameter_mm: 55.0,
        conrod_length_mm: 480.0,
        double_acting: true,
        clearance_fraction: 0.12,
        pressure_ratio: 2.8,
        gamma: 1.3,
        throw_phases_deg: vec![0.0, 180.0],
        max_harmonic_order: 6,
    })
    .unwrap();

    assert!((opposed.fundamental_hz - 10.0).abs() < 1e-9);
    // 180-deg opposed twin throws must cancel 1x & 3x odd harmonics while doubling 2x & 4x even harmonics!
    assert!(opposed.harmonics[0].amplitude_m3_s < single.harmonics[0].amplitude_m3_s * 1e-6);
    assert!((opposed.harmonics[1].amplitude_m3_s - 2.0 * single.harmonics[1].amplitude_m3_s).abs() / opposed.harmonics[1].amplitude_m3_s < 1e-4);
    assert!(opposed.harmonics[2].amplitude_m3_s < single.harmonics[2].amplitude_m3_s * 1e-6);
}


use crate::surge_network::{
    solve_branched_surge_network, PumpTripSpec, SurgeNetNode, SurgeNetPipe, SurgeNetworkConfig,
    SurgeVesselSpec, TimedValveSpec,
};

#[test]
fn branched_moc_3way_equal_tee_matches_exact_two_thirds_wave_transmission() {
    // Frictionless 3-way equal-diameter tee: Pipe 0 (200m) -> Tee -> Pipe 1 (400m) & Pipe 2 (400m)
    // Apply +10 bar step pulse at Node 0 (a = 1000 m/s) -> arrives at Tee at t = 0.20 s.
    // Exact analytical transmitted wave amplitude at Tee = (2/3) * 10 bar = 6.6667 bar!
    let out = solve_branched_surge_network(&SurgeNetworkConfig {
        fluid_density_kg_m3: 1000.0,
        fluid_bulk_modulus_pa: 2.15e9,
        pipe_youngs_modulus_pa: 200e9,
        vapor_pressure_pa: 2339.0,
        initial_ref_pressure_pa: 10.0e5,
        simulation_time_s: 0.35,
        min_reaches_shortest_pipe: 10,
        enable_dvcm: false,
        nodes: vec![
            SurgeNetNode { id: "Res0".into(), position_m: [0.0, 0.0, 0.0], kind: "reservoir".into(), reservoir_pressure_pa: Some(10.0e5), reservoir_step_pressure_pa: Some(10.0e5), valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
            SurgeNetNode { id: "Tee1".into(), position_m: [200.0, 0.0, 0.0], kind: "junction".into(), reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
            SurgeNetNode { id: "Res2".into(), position_m: [600.0, 0.0, 0.0], kind: "reservoir".into(), reservoir_pressure_pa: Some(10.0e5), reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
            SurgeNetNode { id: "Res3".into(), position_m: [200.0, 0.0, 400.0], kind: "reservoir".into(), reservoir_pressure_pa: Some(10.0e5), reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
        ],
        pipes: vec![
            SurgeNetPipe { id: "P0".into(), start_node: 0, end_node: 1, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(200.0), darcy_friction: 0.0, initial_flow_m3_s: 0.0, wave_speed_override_m_s: Some(1000.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
            SurgeNetPipe { id: "P1".into(), start_node: 1, end_node: 2, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(400.0), darcy_friction: 0.0, initial_flow_m3_s: 0.0, wave_speed_override_m_s: Some(1000.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
            SurgeNetPipe { id: "P2".into(), start_node: 1, end_node: 3, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(400.0), darcy_friction: 0.0, initial_flow_m3_s: 0.0, wave_speed_override_m_s: Some(1000.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
        ],
    })
    .unwrap();

    // At t = 0.28 s (after pulse arrives at Tee at 0.20s, before round-trip reflection at 0.60s)
    let sample = out.history.iter().find(|s| s.time_s >= 0.27 && s.time_s <= 0.32).unwrap();
    let p_tee_bar = sample.node_pressures_pa[1] / 1e5;
    let expected_bar = 10.0 + (2.0 / 3.0) * 10.0; // 16.6667 bar
    assert!(
        (p_tee_bar - expected_bar).abs() < 0.05,
        "3-way tee transmitted pressure = {p_tee_bar:.3} bar vs exact {expected_bar:.3} bar"
    );
}

#[test]
fn dvcm_column_separation_forms_vapor_cavity_and_gas_surge_vessel_mitigates_spike() {
    // Rapid valve slam on a 300 m, 250 mm water line at low static head (3 bar) -> induces DVCM column separation
    let bare_cfg = SurgeNetworkConfig {
        fluid_density_kg_m3: 1000.0,
        fluid_bulk_modulus_pa: 2.15e9,
        pipe_youngs_modulus_pa: 200e9,
        vapor_pressure_pa: 2339.0,
        initial_ref_pressure_pa: 3.0e5,
        simulation_time_s: 3.0,
        min_reaches_shortest_pipe: 8,
        enable_dvcm: true,
        nodes: vec![
            SurgeNetNode { id: "Res".into(), position_m: [0.0, 0.0, 0.0], kind: "reservoir".into(), reservoir_pressure_pa: Some(3.0e5), reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
            SurgeNetNode { id: "Mid".into(), position_m: [290.0, 0.0, 0.0], kind: "junction".into(), reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
            SurgeNetNode { id: "Valve".into(), position_m: [300.0, 0.0, 0.0], kind: "valve".into(), reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: Some(TimedValveSpec { downstream_pressure_pa: 0.0, close_start_s: 0.0, close_duration_s: 0.15, closure_exponent: Some(1.0) }), pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
        ],
        pipes: vec![
            SurgeNetPipe { id: "P1".into(), start_node: 0, end_node: 1, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(290.0), darcy_friction: 0.015, initial_flow_m3_s: 0.11, wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
            SurgeNetPipe { id: "P2".into(), start_node: 1, end_node: 2, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(10.0), darcy_friction: 0.015, initial_flow_m3_s: 0.11, wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
        ],
    };

    let bare = solve_branched_surge_network(&bare_cfg).unwrap();
    assert!(bare.cavitation_occurred, "Expected DVCM column separation on rapid slam at 3 bar");
    assert!(bare.max_vapor_cavity_liters > 0.1, "Expected measurable vapor cavity volume");
    assert!(bare.peak_pressure_pa > 20.0e5);

    // Protect node 1 with a 1.2 m^3 gas-charged surge vessel -> dramatically cuts peak pressure & eliminates cavitation!
    let mut protected_cfg = bare_cfg;
    protected_cfg.nodes[1].kind = "surge_vessel".into();
    protected_cfg.nodes[1].surge_vessel = Some(SurgeVesselSpec {
        initial_gas_volume_m3: 1.2,
        polytropic_exponent: 1.2,
        orifice_loss_coeff: 25.0,
    });
    let protected = solve_branched_surge_network(&protected_cfg).unwrap();
    assert!(
        protected.peak_pressure_pa < bare.peak_pressure_pa * 0.65,
        "Surge vessel should cut peak pressure >35%: bare={:.1} bar vs protected={:.1} bar",
        bare.peak_pressure_pa / 1e5,
        protected.peak_pressure_pa / 1e5
    );
}

#[test]
fn pump_inertia_coastdown_higher_wr2_reduces_downsurge_drop() {
    let make_pump_cfg = |inertia: f64| SurgeNetworkConfig {
        fluid_density_kg_m3: 1000.0,
        fluid_bulk_modulus_pa: 2.15e9,
        pipe_youngs_modulus_pa: 200e9,
        vapor_pressure_pa: 2339.0,
        initial_ref_pressure_pa: 12.0e5,
        simulation_time_s: 3.5,
        min_reaches_shortest_pipe: 12,
        enable_dvcm: true,
        nodes: vec![
            SurgeNetNode {
                id: "Pump1".into(), position_m: [0.0, 0.0, 0.0], kind: "pump_trip".into(),
                reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: None, surge_vessel: None, air_valve: None, relief_valve: None,
                pump: Some(PumpTripSpec {
                    suction_pressure_pa: 2.0e5, rated_head_m: 100.0, shutoff_head_m: 125.0,
                    rated_flow_m3_s: 0.12, rated_rpm: 1480.0, inertia_kg_m2: inertia, trip_time_s: 0.05, has_check_valve: true,
                    use_suter_4quadrant: None,
                }),
            },
            SurgeNetNode { id: "Tank".into(), position_m: [500.0, 80.0, 0.0], kind: "reservoir".into(), reservoir_pressure_pa: Some(2.0e5), reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
        ],
        pipes: vec![SurgeNetPipe {
            id: "RisingMain".into(), start_node: 0, end_node: 1, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0,
            length_override_m: Some(500.0), darcy_friction: 0.016, initial_flow_m3_s: 0.12,
            wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None,
        }],
    };

    let low_i = solve_branched_surge_network(&make_pump_cfg(1.5)).unwrap();
    let high_i = solve_branched_surge_network(&make_pump_cfg(18.0)).unwrap();
    // Adding flywheel inertia slows coastdown, raising minimum pressure (less severe negative downsurge)
    assert!(
        high_i.node_envelopes[0].min_pressure_pa > low_i.node_envelopes[0].min_pressure_pa,
        "Higher inertia should soften downsurge: low_I min={:.2} bar vs high_I min={:.2} bar",
        low_i.node_envelopes[0].min_pressure_pa / 1e5,
        high_i.node_envelopes[0].min_pressure_pa / 1e5
    );
}


use crate::pipe_stress_nl::{
    asme_b313_b31j_factors, solve_nonlinear_pipe_stress, NonlinearPipeStressConfig,
    NonlinearPipeSupport, OccasionalNodalForce, PipeFittingKind, PipeStressElementSpec,
};

#[test]
fn nonlinear_pipe_propped_cantilever_coulomb_thermal_drag_matches_exact_analytical() {
    // 8m straight 8" Sch 40 water-filled steel pipe anchored at N0=(0,0,0), resting on a +Y rack shoe
    // with Coulomb friction mu=0.30 at N1=(8,0,0). Heated by +200 C!
    let out = solve_nonlinear_pipe_stress(&NonlinearPipeStressConfig { support_stability_profile:None,reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
        nodes_m: vec![[0.0, 0.0, 0.0], [8.0, 0.0, 0.0]],
        elements: vec![PipeStressElementSpec {
            id: "RUN_1".into(), start_node: 0, end_node: 1,
            outer_diameter_mm: 219.1, wall_thickness_mm: 8.18, corrosion_allowance_mm: None,
            fitting_kind: PipeFittingKind::Straight, bend_radius_m: None, physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm: None, branch_od_mm: None, branch_wall_mm: None,
            pressure_pa: 0.0, delta_temp_c: 200.0, fluid_density_kg_m3: 1000.0, insulation_mass_kg_m: Some(0.0),
        }],
        supports: vec![
            NonlinearPipeSupport::Anchor { node_index: 0 },
            NonlinearPipeSupport::RestY { node_index: 1, gap_m: 0.0, friction_mu: 0.30, stiffness_n_m: Some(1e9) },
        ],
        occasional_forces: vec![],
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        metal_density_kg_m3: 7850.0,
        thermal_alpha_per_k: Some(12e-6),
        allowable_sc_pa: Some(138e6),
        allowable_sh_pa: Some(138e6),
        cyclic_factor_f: Some(1.0),
        use_liberal_allowable: true,
        num_modes: Some(3), seismic_accel_g: None, extra_thermal_scale_cases: None,
    })
    .unwrap();

    assert!(out.sus_converged && out.ope_converged);
    let shoe = &out.support_reactions[1];
    assert_eq!(shoe.ope_status, "SLIDING");

    // Exact propped cantilever reaction R = (3/8)*w*L
    let ro = 0.2191 * 0.5;
    let ri = ro - 0.00818;
    let a_m = std::f64::consts::PI * (ro * ro - ri * ri);
    let w_n_m = (7850.0 * a_m + 1000.0 * std::f64::consts::PI * ri * ri) * 9.80665;
    let r_exact = 0.375 * w_n_m * 8.0;

    assert!((shoe.sus_reaction_n[1] - r_exact).abs() / r_exact < 0.01, "Ny={} vs {r_exact}", shoe.sus_reaction_n[1]);
    assert!((shoe.ope_friction_n - 0.30 * r_exact).abs() / (0.30 * r_exact) < 0.01);
    let ux_free_mm = 12e-6 * 200.0 * 8000.0; // 19.2 mm
    assert!((shoe.ope_disp_mm[0] - ux_free_mm).abs() < 0.1);
}

#[test]
fn thermal_vertical_riser_lifts_pipe_off_rack_shoe_and_drops_operating_natural_frequency() {
    // Anchor at (0,0,0) -> horizontal 4m -> Rack Shoe (+Y rest) at (4,0,0) -> horizontal 4m -> top of vertical riser at (8,0,0) -> Anchor at base of riser (8,-3,0)
    // When heated +180 C, the 3m vertical riser expands +6.5 mm UPWARD (+Y), lifting the mid-span shoe OFF its rack!
    let out = solve_nonlinear_pipe_stress(&NonlinearPipeStressConfig { support_stability_profile:None,reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
        nodes_m: vec![[0.0, 0.0, 0.0], [4.0, 0.0, 0.0], [8.0, 0.0, 0.0], [8.0, -3.0, 0.0]],
        elements: vec![
            PipeStressElementSpec { id: "E1".into(), start_node: 0, end_node: 1, outer_diameter_mm: 219.1, wall_thickness_mm: 8.18, corrosion_allowance_mm: None, fitting_kind: PipeFittingKind::Straight, bend_radius_m: None, physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm: None, branch_od_mm: None, branch_wall_mm: None, pressure_pa: 2e6, delta_temp_c: 180.0, fluid_density_kg_m3: 800.0, insulation_mass_kg_m: Some(4.0) },
            PipeStressElementSpec { id: "E2".into(), start_node: 1, end_node: 2, outer_diameter_mm: 219.1, wall_thickness_mm: 8.18, corrosion_allowance_mm: None, fitting_kind: PipeFittingKind::WeldingElbow, bend_radius_m: Some(0.305), physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm: None, branch_od_mm: None, branch_wall_mm: None, pressure_pa: 2e6, delta_temp_c: 180.0, fluid_density_kg_m3: 800.0, insulation_mass_kg_m: Some(4.0) },
            PipeStressElementSpec { id: "E3".into(), start_node: 2, end_node: 3, outer_diameter_mm: 219.1, wall_thickness_mm: 8.18, corrosion_allowance_mm: None, fitting_kind: PipeFittingKind::Straight, bend_radius_m: None, physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm: None, branch_od_mm: None, branch_wall_mm: None, pressure_pa: 2e6, delta_temp_c: 180.0, fluid_density_kg_m3: 800.0, insulation_mass_kg_m: Some(4.0) },
        ],
        supports: vec![
            NonlinearPipeSupport::Anchor { node_index: 0 },
            NonlinearPipeSupport::RestY { node_index: 1, gap_m: 0.0, friction_mu: 0.25, stiffness_n_m: Some(1e9) },
            NonlinearPipeSupport::Anchor { node_index: 3 },
        ],
        occasional_forces: vec![OccasionalNodalForce { node_index: 2, force_n: [0.0, 0.0, 12_000.0] }],
        youngs_modulus_pa: 200e9,
        poissons_ratio: 0.3,
        metal_density_kg_m3: 7850.0,
        thermal_alpha_per_k: Some(12e-6),
        allowable_sc_pa: Some(138e6),
        allowable_sh_pa: Some(138e6),
        cyclic_factor_f: Some(1.0),
        use_liberal_allowable: true,
        num_modes: Some(4), seismic_accel_g: None, extra_thermal_scale_cases: None,
    })
    .unwrap();

    assert!(out.sus_converged && out.ope_converged && out.occ_converged);
    // Cold (SUS): resting on shoe (CLOSED/STICK). Hot (OPE): lifted off rack (LIFT_OFF)!
    let shoe = &out.support_reactions[1];
    assert!(shoe.sus_reaction_n[1] > 500.0, "Cold shoe must carry gravity load");
    assert_eq!(shoe.ope_status, "LIFT_OFF");
    assert_eq!(out.lifted_support_count_ope, 1);
    assert!(shoe.ope_disp_mm[1] > 1.0, "Expected upward lift-off > 1 mm, got {:.2} mm", shoe.ope_disp_mm[1]);
    // Because the mid-span +Y support lifted off in Hot Operating state, hot fundamental frequency must drop below cold!
    assert!(
        out.hot_operating_modes_hz[0] < out.cold_modes_hz[0] * 0.95,
        "Hot lifted f1={:.2} Hz should be < Cold f1={:.2} Hz",
        out.hot_operating_modes_hz[0],
        out.cold_modes_hz[0]
    );
}

#[test]
fn bilateral_guide_gap_deadband_remains_free_below_gap_and_engages_above() {
    let run_with_fz = |fz: f64| solve_nonlinear_pipe_stress(&NonlinearPipeStressConfig { support_stability_profile:None,reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
        nodes_m: vec![[0.0, 0.0, 0.0], [4.0, 0.0, 0.0]],
        elements: vec![PipeStressElementSpec {
            id: "C1".into(), start_node: 0, end_node: 1,
            outer_diameter_mm: 168.3, wall_thickness_mm: 7.11, corrosion_allowance_mm: None,
            fitting_kind: PipeFittingKind::Straight, bend_radius_m: None, physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm: None, branch_od_mm: None, branch_wall_mm: None,
            pressure_pa: 0.0, delta_temp_c: 0.0, fluid_density_kg_m3: 0.0, insulation_mass_kg_m: Some(0.0),
        }],
        supports: vec![
            NonlinearPipeSupport::Anchor { node_index: 0 },
            NonlinearPipeSupport::GuideGap { node_index: 1, direction: [0.0, 0.0, 1.0], gap_m: 0.005, stiffness_n_m: Some(1e9) },
        ],
        occasional_forces: vec![OccasionalNodalForce { node_index: 1, force_n: [0.0, 0.0, fz] }],
        youngs_modulus_pa: 200e9, poissons_ratio: 0.3, metal_density_kg_m3: 7850.0, thermal_alpha_per_k: Some(12e-6),
        allowable_sc_pa: Some(138e6), allowable_sh_pa: Some(138e6), cyclic_factor_f: Some(1.0), use_liberal_allowable: true, num_modes: Some(2), seismic_accel_g: None, extra_thermal_scale_cases: None,
    }).unwrap();

    // Small occasional force stays inside +/-5 mm deadband -> GAP_OPEN
    let small = run_with_fz(500.0);
    assert!(small.occ_converged);
    // Large force closes 5 mm gap -> stops tip displacement near 5 mm and lowers OCC ratio vs unguided
    let large = run_with_fz(25_000.0);
    assert!(large.occ_converged);
    assert!(large.max_occ_ratio.unwrap() < 2.0);
}

#[test]
fn asme_b313_b31j_fitting_sifs_order_monotonically_and_pressure_stiffens_elbows() {
    let stub = asme_b313_b31j_factors(PipeFittingKind::UnreinforcedTee, 323.9, 9.53, None, None, 0.0, 200e9);
    let pad = asme_b313_b31j_factors(PipeFittingKind::ReinforcedTee, 323.9, 9.53, None, Some(9.53), 0.0, 200e9);
    let olet = asme_b313_b31j_factors(PipeFittingKind::Weldolet, 323.9, 9.53, None, None, 0.0, 200e9);
    let forged = asme_b313_b31j_factors(PipeFittingKind::ForgedTee, 323.9, 9.53, None, None, 0.0, 200e9);

    assert!(stub.sif_out_plane_io > pad.sif_out_plane_io);
    assert!(pad.sif_out_plane_io > olet.sif_out_plane_io);
    assert!(olet.sif_out_plane_io > forged.sif_out_plane_io);

    let elb_0 = asme_b313_b31j_factors(PipeFittingKind::WeldingElbow, 508.0, 9.53, Some(0.762), None, 0.0, 200e9);
    let elb_p = asme_b313_b31j_factors(PipeFittingKind::WeldingElbow, 508.0, 9.53, Some(0.762), None, 6.0e6, 200e9);
    // Internal pressure Bourdon stiffening reduces elbow flexibility k
    assert!(elb_p.flexibility_k < elb_0.flexibility_k);
}


use crate::acoustic_network::{solve_api618_speed_sweep, Api618SpeedSweepConfig};
use crate::pipe_stress_nl::asme_b31j_full_factors;
use crate::surge_network::{eval_suter_4quadrant, AirValveSpec, ReliefValveSpec};

#[test]
fn sparse_2n_faer_lu_solves_500_node_branched_plant_acoustic_network_accurately() {
    // 500-node discretized 10 m open-ended gas header (each segment = 0.02 m) + mid-header dead leg
    // Exercises the 2N x 2N = 1000 x 1000 real-equivalent faer::sp_lu() sparse solver!
    let n_segs = 499usize;
    let total_l = 10.0;
    let nodes: Vec<AcousticNetNode> = (0..=n_segs)
        .map(|i| AcousticNetNode {
            id: format!("N{i}"),
            position_m: [total_l * (i as f64) / (n_segs as f64), 0.0, 0.0],
            bc_kind: if i == n_segs { "open".into() } else { "internal".into() },
            anechoic_id_mm: None,
            bottle_volume_m3: None,
            dead_leg: None,
        })
        .collect();
    let pipes: Vec<AcousticNetPipe> = (0..n_segs)
        .map(|i| AcousticNetPipe {
            id: format!("P{i}"),
            start_node: i,
            end_node: i + 1,
            inner_diameter_mm: 200.0,
            length_override_m: None,
            damping_factor: Some(0.01),
        })
        .collect();

    let out = solve_branched_acoustic_network(&AcousticNetworkConfig {
        fluid_density_kg_m3: 20.0,
        speed_of_sound_m_s: 400.0,
        kinematic_viscosity_m2_s: Some(0.0),
        line_pressure_pa: 30e5,
        nodes,
        pipes,
        orifices: vec![],
        sources: vec![AcousticHarmonicSource { node_index: 0, q_re_m3_s: 0.01, q_im_m3_s: 0.0 }],
        freq_min_hz: 5.0,
        freq_max_hz: 35.0,
        num_freq_steps: 60,
        discrete_freqs_hz: vec![10.0, 30.0],
    })
    .unwrap();

    assert_eq!(out.node_count, 500);
    assert!(out.acoustic_modes_hz.len() >= 2);
    assert!((out.acoustic_modes_hz[0] - 10.0).abs() < 0.6, "500-node f1={}", out.acoustic_modes_hz[0]);
    assert!((out.acoustic_modes_hz[1] - 30.0).abs() < 0.8, "500-node f2={}", out.acoustic_modes_hz[1]);
}

#[test]
fn api618_design_approach_3_variable_speed_sweep_finds_resonance_coincidence() {
    // 10 m open pipe (f1 = 10 Hz, f2 = 30 Hz); 1-throw compressor swept 480..720 RPM (f1 = 8..12 Hz)
    // 1x fundamental hits exact 10 Hz acoustic organ-pipe resonance right at 600 RPM!
    let net = AcousticNetworkConfig {
        fluid_density_kg_m3: 20.0,
        speed_of_sound_m_s: 400.0,
        kinematic_viscosity_m2_s: Some(1e-5),
        line_pressure_pa: 30e5,
        nodes: vec![
            AcousticNetNode { id: "Comp".into(), position_m: [0.0, 0.0, 0.0], bc_kind: "internal".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
            AcousticNetNode { id: "Scrubber".into(), position_m: [10.0, 0.0, 0.0], bc_kind: "open".into(), anechoic_id_mm: None, bottle_volume_m3: None, dead_leg: None },
        ],
        pipes: vec![AcousticNetPipe { id: "Main".into(), start_node: 0, end_node: 1, inner_diameter_mm: 200.0, length_override_m: None, damping_factor: Some(0.01) }],
        orifices: vec![],
        sources: vec![],
        freq_min_hz: 5.0,
        freq_max_hz: 60.0,
        num_freq_steps: 20,
        discrete_freqs_hz: vec![],
    };
    let comp = CompressorCylinderConfig {
        rpm: 600.0, bore_mm: 220.0, stroke_mm: 160.0, rod_diameter_mm: 55.0, conrod_length_mm: 480.0,
        double_acting: false, clearance_fraction: 0.12, pressure_ratio: 2.5, gamma: 1.3,
        throw_phases_deg: vec![0.0], max_harmonic_order: 4,
    };

    let res = solve_api618_speed_sweep(&Api618SpeedSweepConfig {
        network: net,
        compressor: comp,
        injection_node_index: 0,
        rpm_min: 480.0,
        rpm_max: 720.0,
        num_rpm_steps: 24,
    })
    .unwrap();

    assert_eq!(res.sweep.len(), 25);
    assert!((res.worst_rpm - 600.0).abs() <= 20.0, "Expected peak coincidence near 600 RPM, got {}", res.worst_rpm);
    assert!(res.worst_pulsation_pct > 2.0);
}

#[test]
fn suter_4quadrant_unchecked_pump_trip_reverses_into_turbining_runaway() {
    // Verify exact Suter rated normalization (1, 1) -> (1.0, 1.0)
    let (h1, t1) = eval_suter_4quadrant(1.0, 1.0);
    assert!((h1 - 1.0).abs() < 1e-9 && (t1 - 1.0).abs() < 1e-9);

    // Unchecked pump feeding a high-head tank (80 m static head) -> trips and spins backward (pump_speed_ratio < 0)!
    let out = solve_branched_surge_network(&SurgeNetworkConfig {
        fluid_density_kg_m3: 1000.0,
        fluid_bulk_modulus_pa: 2.15e9,
        pipe_youngs_modulus_pa: 200e9,
        vapor_pressure_pa: 2339.0,
        initial_ref_pressure_pa: 10.0e5,
        simulation_time_s: 3.5,
        min_reaches_shortest_pipe: 8,
        enable_dvcm: true,
        nodes: vec![
            SurgeNetNode {
                id: "PumpSuter".into(), position_m: [0.0, 0.0, 0.0], kind: "pump_trip".into(),
                reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: None,
                surge_vessel: None, air_valve: None, relief_valve: None,
                pump: Some(PumpTripSpec {
                    suction_pressure_pa: 1.5e5, rated_head_m: 90.0, shutoff_head_m: 115.0,
                    rated_flow_m3_s: 0.12, rated_rpm: 1480.0, inertia_kg_m2: 1.2, trip_time_s: 0.05,
                    has_check_valve: false, use_suter_4quadrant: Some(true),
                }),
            },
            SurgeNetNode {
                id: "Tank".into(), position_m: [300.0, 80.0, 0.0], kind: "reservoir".into(),
                reservoir_pressure_pa: Some(2.0e5), reservoir_step_pressure_pa: None, valve: None,
                pump: None, surge_vessel: None, air_valve: None, relief_valve: None,
            },
        ],
        pipes: vec![SurgeNetPipe {
            id: "Main".into(), start_node: 0, end_node: 1, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0,
            length_override_m: Some(300.0), darcy_friction: 0.015, initial_flow_m3_s: 0.12,
            wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None,
        }],
    })
    .unwrap();

    let min_speed_ratio = out.history.iter().map(|s| s.pump_speed_ratio).fold(1.0f64, f64::min);
    assert!(min_speed_ratio < 0.0, "Expected unchecked Suter pump reverse runaway (speed < 0), got {min_speed_ratio:.3}");
}

#[test]
fn air_vacuum_breaker_and_relief_valve_mitigate_negative_and_positive_surges() {
    // Rapid valve slam with PRV upstream of valve shaves positive spike significantly!
    let make_cfg = |use_prv: bool| SurgeNetworkConfig {
        fluid_density_kg_m3: 1000.0, fluid_bulk_modulus_pa: 2.15e9, pipe_youngs_modulus_pa: 200e9,
        vapor_pressure_pa: 2339.0, initial_ref_pressure_pa: 6.0e5, simulation_time_s: 2.0,
        min_reaches_shortest_pipe: 6, enable_dvcm: true,
        nodes: vec![
            SurgeNetNode { id: "Res".into(), position_m: [0.0, 0.0, 0.0], kind: "reservoir".into(), reservoir_pressure_pa: Some(6.0e5), reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
            SurgeNetNode {
                id: "Prot".into(), position_m: [230.0, 0.0, 0.0],
                kind: if use_prv { "relief_valve".into() } else { "junction".into() },
                reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None,
                relief_valve: if use_prv { Some(ReliefValveSpec { set_pressure_pa: 11.0e5, full_open_pressure_pa: 13.0e5, full_open_flow_m3_s: 0.12 }) } else { None },
            },
            SurgeNetNode { id: "Val".into(), position_m: [240.0, 0.0, 0.0], kind: "valve".into(), reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: Some(TimedValveSpec { downstream_pressure_pa: 0.0, close_start_s: 0.0, close_duration_s: 0.15, closure_exponent: Some(1.0) }), pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
        ],
        pipes: vec![
            SurgeNetPipe { id: "P1".into(), start_node: 0, end_node: 1, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(230.0), darcy_friction: 0.015, initial_flow_m3_s: 0.11, wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
            SurgeNetPipe { id: "P2".into(), start_node: 1, end_node: 2, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(10.0), darcy_friction: 0.015, initial_flow_m3_s: 0.11, wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
        ],
    };

    let bare = solve_branched_surge_network(&make_cfg(false)).unwrap();
    let prv = solve_branched_surge_network(&make_cfg(true)).unwrap();
    assert!(prv.peak_pressure_pa < bare.peak_pressure_pa * 0.80, "PRV should shave >20%: bare={:.1} vs prv={:.1} bar", bare.peak_pressure_pa / 1e5, prv.peak_pressure_pa / 1e5);

    // Air vacuum-breaker at a high point admits air when pressure drops below atmospheric, raising min pressure above vapor floor!
    let av_res = solve_branched_surge_network(&SurgeNetworkConfig {
        fluid_density_kg_m3: 1000.0, fluid_bulk_modulus_pa: 2.15e9, pipe_youngs_modulus_pa: 200e9,
        vapor_pressure_pa: 2339.0, initial_ref_pressure_pa: 4.0e5, simulation_time_s: 1.5,
        min_reaches_shortest_pipe: 6, enable_dvcm: true,
        nodes: vec![
            SurgeNetNode { id: "Res".into(), position_m: [0.0, 0.0, 0.0], kind: "reservoir".into(), reservoir_pressure_pa: Some(4.0e5), reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
            SurgeNetNode {
                id: "AV1".into(), position_m: [150.0, 20.0, 0.0], kind: "air_valve".into(),
                reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: None, pump: None, surge_vessel: None, relief_valve: None,
                air_valve: Some(AirValveSpec { inflow_orifice_mm: 80.0, outflow_orifice_mm: 15.0, cd: Some(0.65) }),
            },
            SurgeNetNode { id: "Val".into(), position_m: [250.0, 0.0, 0.0], kind: "valve".into(), reservoir_pressure_pa: None, reservoir_step_pressure_pa: None, valve: Some(TimedValveSpec { downstream_pressure_pa: 0.0, close_start_s: 0.0, close_duration_s: 0.05, closure_exponent: Some(1.0) }), pump: None, surge_vessel: None, air_valve: None, relief_valve: None },
        ],
        pipes: vec![
            SurgeNetPipe { id: "P1".into(), start_node: 0, end_node: 1, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(150.0), darcy_friction: 0.015, initial_flow_m3_s: 0.09, wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
            SurgeNetPipe { id: "P2".into(), start_node: 1, end_node: 2, inner_diameter_mm: 250.0, wall_thickness_mm: 10.0, length_override_m: Some(100.0), darcy_friction: 0.015, initial_flow_m3_s: 0.09, wave_speed_override_m_s: Some(1100.0), has_check_valve: false, check_valve_slam_vel_m_s: None },
        ],
    })
    .unwrap();
    assert!(av_res.node_envelopes[1].min_pressure_pa > -0.95e5, "Air valve should prevent full vacuum at high point, got {:.2} bar", av_res.node_envelopes[1].min_pressure_pa / 1e5);
}

#[test]
fn asme_b31j_branch_flexibility_multi_thermal_and_6dof_anchor_moments() {
    // ASME B31J unreinforced tee branch flexibility increases steeply with D/T and exceeds reinforced tee
    let un_j = asme_b31j_full_factors(PipeFittingKind::UnreinforcedTee, 508.0, 9.53, Some(219.1), Some(8.18), None, None, 0.0, 200e9);
    let rf_j = asme_b31j_full_factors(PipeFittingKind::ReinforcedTee, 508.0, 9.53, Some(219.1), Some(8.18), None, Some(9.53), 0.0, 200e9);
    assert!(un_j.b31j_k_ob > 3.0 && un_j.b31j_k_ob > rf_j.b31j_k_ob);

    // Multi-thermal envelope (T1=+180 C, T2=-90 C cold swing via scale -0.5) must produce larger EXP range than T1 alone!
    let make_ps = |extras: Option<Vec<f64>>| solve_nonlinear_pipe_stress(&NonlinearPipeStressConfig { support_stability_profile:None,reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
        nodes_m: vec![[0.0, 0.0, 0.0], [4.0, 0.0, 0.0], [4.0, 0.0, 3.0]],
        elements: vec![
            PipeStressElementSpec { id: "L1".into(), start_node: 0, end_node: 1, outer_diameter_mm: 219.1, wall_thickness_mm: 8.18, corrosion_allowance_mm: None, fitting_kind: PipeFittingKind::WeldingElbow, bend_radius_m: Some(0.305), physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm: None, branch_od_mm: None, branch_wall_mm: None, pressure_pa: 2e6, delta_temp_c: 180.0, fluid_density_kg_m3: 800.0, insulation_mass_kg_m: Some(4.0) },
            PipeStressElementSpec { id: "L2".into(), start_node: 1, end_node: 2, outer_diameter_mm: 219.1, wall_thickness_mm: 8.18, corrosion_allowance_mm: None, fitting_kind: PipeFittingKind::Straight, bend_radius_m: None, physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm: None, branch_od_mm: None, branch_wall_mm: None, pressure_pa: 2e6, delta_temp_c: 180.0, fluid_density_kg_m3: 800.0, insulation_mass_kg_m: Some(4.0) },
        ],
        supports: vec![NonlinearPipeSupport::Anchor { node_index: 0 }, NonlinearPipeSupport::Anchor { node_index: 2 }],
        occasional_forces: vec![],
        youngs_modulus_pa: 200e9, poissons_ratio: 0.3, metal_density_kg_m3: 7850.0, thermal_alpha_per_k: Some(12e-6),
        allowable_sc_pa: Some(138e6), allowable_sh_pa: Some(138e6), cyclic_factor_f: Some(1.0), use_liberal_allowable: true,
        num_modes: Some(3), seismic_accel_g: Some([0.3, 0.0, 0.3]), extra_thermal_scale_cases: extras,
    }).unwrap();

    let single_t = make_ps(None);
    let dual_t = make_ps(Some(vec![-0.5]));
    assert!(dual_t.max_exp_ratio.unwrap() > single_t.max_exp_ratio.unwrap() * 1.35, "Cold-to-hot swing should expand EXP stress range");
    // Verify 6-DOF anchor moment reaction is non-zero and captured for API 610/617 nozzle checking
    let m_anc = single_t.support_reactions[0].ope_moment_nm;
    assert!(m_anc[0].hypot(m_anc[1]).hypot(m_anc[2]) > 500.0);
}

#[test]
fn nonlinear_pipe_gravity_fixed_end_recovery_independent_oracle() {
    let mut cfg = NonlinearPipeStressConfig { support_stability_profile:None,reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
        nodes_m: vec![[0.0,0.0,0.0],[8.0,0.0,0.0]],
        elements: vec![PipeStressElementSpec {
            id:"oracle".into(), start_node:0, end_node:1, outer_diameter_mm:219.1, wall_thickness_mm:8.18,
            corrosion_allowance_mm:None, fitting_kind:PipeFittingKind::Straight, bend_radius_m:None, physical_arc: None,physical_taper:None,source_chord:None, pad_thickness_mm:None,
            branch_od_mm:None, branch_wall_mm:None, pressure_pa:0.0, delta_temp_c:0.0, fluid_density_kg_m3:0.0, insulation_mass_kg_m:Some(0.0)
        }],
        supports: vec![NonlinearPipeSupport::Anchor {node_index:0}], occasional_forces:vec![],
        youngs_modulus_pa:200e9, poissons_ratio:0.3, metal_density_kg_m3:7850.0, thermal_alpha_per_k:Some(12e-6),
        allowable_sc_pa:Some(138e6), allowable_sh_pa:Some(138e6), cyclic_factor_f:Some(1.0), use_liberal_allowable:false,
        num_modes:Some(2), seismic_accel_g:None, extra_thermal_scale_cases:None
    };
    let ro = 0.2191_f64/2.0;
    let ri = ro - 0.00818;
    let w = 7850.0 * std::f64::consts::PI * (ro*ro-ri*ri)*9.80665;
    let z = std::f64::consts::PI/4.0*(ro.powi(4)-ri.powi(4))/ro;
    let cantilever=solve_nonlinear_pipe_stress(&cfg).unwrap();
    assert!((cantilever.element_stresses[0].sus_stress_mpa-w*64.0/2.0/z/1e6).abs()<1e-8);
    assert!((cantilever.support_reactions[0].ope_moment_nm[2]-w*64.0/2.0).abs()<1e-6);
    cfg.supports.push(NonlinearPipeSupport::Anchor{node_index:1});
    cfg.allowable_sc_pa=Some(1e6); cfg.allowable_sh_pa=Some(1e6);
    let fixed=solve_nonlinear_pipe_stress(&cfg).unwrap();
    assert!((fixed.element_stresses[0].sus_stress_mpa-w*64.0/12.0/z/1e6).abs()<1e-8);
    assert_eq!(fixed.passes_b313,Some(false));
}

#[test]
fn nonlinear_pipe_physical_arc_assembly_gravity_and_temperature() {
    use crate::pipe_stress_nl::PipePhysicalArc;
    let out=solve_nonlinear_pipe_stress(&NonlinearPipeStressConfig{support_stability_profile:None,reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
      nodes_m:vec![[1.,0.,0.],[0.,1.,0.]],
      elements:vec![PipeStressElementSpec{id:"native-arc".into(),start_node:0,end_node:1,outer_diameter_mm:219.1,wall_thickness_mm:8.18,corrosion_allowance_mm:None,
        fitting_kind:PipeFittingKind::WeldingElbow,bend_radius_m:Some(1.),physical_arc:Some(PipePhysicalArc{center_m:[0.;3],normal:[0.,0.,1.],sweep_rad:std::f64::consts::PI/2.,in_plane_flexibility:1.,out_of_plane_flexibility:1.,torsion_flexibility:1.,sif_in_plane:1.,sif_out_of_plane:1.}),physical_taper:None,source_chord:None,pad_thickness_mm:None,branch_od_mm:None,branch_wall_mm:None,
        pressure_pa:0.,delta_temp_c:100.,fluid_density_kg_m3:0.,insulation_mass_kg_m:Some(0.)}],
      supports:vec![NonlinearPipeSupport::Anchor{node_index:0}],occasional_forces:vec![],youngs_modulus_pa:200e9,poissons_ratio:0.3,metal_density_kg_m3:7850.,thermal_alpha_per_k:Some(12e-6),allowable_sc_pa:Some(138e6),allowable_sh_pa:Some(138e6),cyclic_factor_f:Some(1.),use_liberal_allowable:false,num_modes:Some(2),seismic_accel_g:None,extra_thermal_scale_cases:None
    }).unwrap();
    let ro=0.2191_f64/2.0;let ri=ro-0.00818;let pi=std::f64::consts::PI;
    let area=pi*(ro*ro-ri*ri);let z=pi/4.0*(ro.powi(4)-ri.powi(4))/ro;let w=7850.*area*9.80665;let l=pi/2.;let m=w*(l-1.);
    assert!((out.case_results[0].support_reactions[0].force_n[1]-w*l).abs()<1e-5);
    assert!((out.case_results[0].support_reactions[0].moment_nm[2]+m).abs()<1e-5);
    assert!((out.case_results[1].node_dofs[1][0]-out.case_results[0].node_dofs[1][0]+0.0012).abs()<1e-10);
    assert!((out.case_results[1].node_dofs[1][1]-out.case_results[0].node_dofs[1][1]-0.0012).abs()<1e-10);
    assert!((out.element_stresses[0].sus_stress_mpa-(w*l/area+m/z)/1e6).abs()<1e-5);
    assert!(out.cold_modes_hz.is_empty()&&out.modal_status.is_some());
}

#[test]
fn nonlinear_pipe_rigid_body_exact_kinematics_and_gravity() {
    use crate::pipe_rigid_projection::PipeStressRigidBodySpec;
    let out=solve_nonlinear_pipe_stress(&NonlinearPipeStressConfig{support_stability_profile:None,reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![PipeStressRigidBodySpec{id:"V1".into(),start_node:1,end_node:2,mass_kg:30.,cog_m:[2.4,0.2,0.6],zero_thermal_strain_reviewed:true}],material_by_element:None,mechanical_reference_material_by_element:None,
      nodes_m:vec![[0.,0.,0.],[2.,0.,0.],[3.,0.,1.]],
      elements:vec![PipeStressElementSpec{id:"E1".into(),start_node:0,end_node:1,outer_diameter_mm:219.1,wall_thickness_mm:8.18,corrosion_allowance_mm:None,
        fitting_kind:PipeFittingKind::Straight,bend_radius_m:None,physical_arc:None,physical_taper:None,source_chord:None,pad_thickness_mm:None,branch_od_mm:None,branch_wall_mm:None,
        pressure_pa:0.,delta_temp_c:100.,fluid_density_kg_m3:0.,insulation_mass_kg_m:Some(0.)}],
      supports:vec![NonlinearPipeSupport::Anchor{node_index:0}],occasional_forces:vec![],youngs_modulus_pa:200e9,poissons_ratio:0.3,metal_density_kg_m3:7850.,thermal_alpha_per_k:Some(12e-6),allowable_sc_pa:Some(138e6),allowable_sh_pa:Some(138e6),cyclic_factor_f:Some(1.),use_liberal_allowable:false,num_modes:Some(2),seismic_accel_g:None,extra_thermal_scale_cases:None
    }).unwrap();
    let area=std::f64::consts::PI/4.0*(0.2191_f64.powi(2)-(0.2191_f64-2.*0.00818).powi(2));let w=7850.*area*9.80665;let weight=30.*9.80665;
    let s=&out.case_results[0];let o=&out.case_results[1];
    assert!((s.support_reactions[0].force_n[1]-2.*w-weight).abs()<1e-6);
    assert!((s.support_reactions[0].moment_nm[0]+0.6*weight).abs()<1e-6);
    assert!((s.support_reactions[0].moment_nm[2]-2.*w-2.4*weight).abs()<1e-6);
    let a=s.node_dofs[1];let b=s.node_dofs[2];let expected=[a[0]+a[4],a[1]+a[5]-a[3],a[2]-a[4],a[3],a[4],a[5]];
    for i in 0..6{assert!((b[i]-expected[i]).abs()<1e-12);}
    assert!((o.node_dofs[2][0]-s.node_dofs[2][0]-0.0024).abs()<1e-10);
    let receipt=&s.rigid_body_port_loads[0];
    assert!((receipt.start.force_n[1]-weight).abs()<1e-6);
    assert!((receipt.start.moment_nm[0]+0.6*weight).abs()<1e-6);
    assert!((receipt.start.moment_nm[2]-0.4*weight).abs()<1e-6);
    assert!(receipt.end.force_n.iter().all(|v|v.abs()<1e-8)&&receipt.force_relative<1e-8&&receipt.moment_relative<1e-8);
    assert!(out.modal_status.is_some()&&out.cold_modes_hz.is_empty());
}

#[test]
fn nonlinear_pipe_coincident_joint_exact_series_compliance() {
    use crate::pipe_junction::PipeStressJunctionSpec;
    use crate::pipe_stress_nl::OccasionalNodalForce;
    let kk=[2e6,3e6,4e6,5e5,6e5,7e5];let stiffness=std::array::from_fn(|i|std::array::from_fn(|j|if i==j{kk[i]}else{0.}));
    let out=solve_nonlinear_pipe_stress(&NonlinearPipeStressConfig{support_stability_profile:None,reference_case:None,junctions:vec![PipeStressJunctionSpec{id:"J1".into(),start_node:0,end_node:1,axis:[1.,0.,0.],plane_normal:[0.,0.,1.],stiffness,evidence_ref:"Independent spring control".into()}],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
      nodes_m:vec![[0.,0.,0.],[0.,0.,0.],[2.,0.,0.]],
      elements:vec![PipeStressElementSpec{id:"E1".into(),start_node:1,end_node:2,outer_diameter_mm:219.1,wall_thickness_mm:8.18,corrosion_allowance_mm:None,
        fitting_kind:PipeFittingKind::Straight,bend_radius_m:None,physical_arc:None,physical_taper:None,source_chord:None,pad_thickness_mm:None,branch_od_mm:None,branch_wall_mm:None,
        pressure_pa:0.,delta_temp_c:100.,fluid_density_kg_m3:0.,insulation_mass_kg_m:Some(0.)}],
      supports:vec![NonlinearPipeSupport::Anchor{node_index:0}],occasional_forces:vec![OccasionalNodalForce{node_index:2,force_n:[1000.,0.,0.]}],youngs_modulus_pa:200e9,poissons_ratio:0.3,metal_density_kg_m3:7850.,thermal_alpha_per_k:Some(12e-6),allowable_sc_pa:Some(138e6),allowable_sh_pa:Some(138e6),cyclic_factor_f:Some(1.),use_liberal_allowable:false,num_modes:Some(2),seismic_accel_g:None,extra_thermal_scale_cases:None
    }).unwrap();
    let area=std::f64::consts::PI/4.0*(0.2191_f64.powi(2)-(0.2191_f64-2.*0.00818).powi(2));let w=7850.*area*9.80665;
    let s=&out.case_results[0];let c=&out.case_results[2];
    assert!((c.node_dofs[2][0]-1000./kk[0]-2000./(200e9*area)).abs()<1e-11);
    assert!((c.junction_results[0].local_wrench[0]-1000.).abs()<1e-6);
    assert!((s.junction_results[0].local_wrench[1]+2.*w).abs()<1e-6);
    assert!((s.junction_results[0].local_wrench[5]+2.*w).abs()<1e-6);
    assert!(out.modal_status.is_some());
}

#[test]
fn nonlinear_pipe_named_reference_case_exact_hanger_authority() {
    use crate::pipe_stress_nl::PipeStressReferenceCase;
    let mut cfg=NonlinearPipeStressConfig{support_stability_profile:None,reference_case:Some(PipeStressReferenceCase{id:"W+H-control".into(),formula:"W+H".into(),authority:"OWNER_BENCHMARK_REFERENCE".into(),evidence_ref:"Independent cold control".into(),verified:true,load_fractions:None,beam_theory:None,precision_method:None}),junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,
      nodes_m:vec![[0.,0.,0.],[2.,0.,0.]],
      elements:vec![PipeStressElementSpec{id:"E1".into(),start_node:0,end_node:1,outer_diameter_mm:219.1,wall_thickness_mm:8.18,corrosion_allowance_mm:None,
        fitting_kind:PipeFittingKind::Straight,bend_radius_m:None,physical_arc:None,physical_taper:None,source_chord:None,pad_thickness_mm:None,branch_od_mm:None,branch_wall_mm:None,
        pressure_pa:0.,delta_temp_c:0.,fluid_density_kg_m3:0.,insulation_mass_kg_m:Some(0.)}],
      supports:vec![NonlinearPipeSupport::Anchor{node_index:0},NonlinearPipeSupport::SpringHanger{node_index:1,cold_load_n:36.,spring_rate_n_m:0.}],occasional_forces:vec![],youngs_modulus_pa:200e9,poissons_ratio:0.3,metal_density_kg_m3:7850.,thermal_alpha_per_k:Some(12e-6),allowable_sc_pa:Some(138e6),allowable_sh_pa:Some(138e6),cyclic_factor_f:Some(1.),use_liberal_allowable:false,num_modes:Some(2),seismic_accel_g:None,extra_thermal_scale_cases:None};
    let out=solve_nonlinear_pipe_stress(&cfg).unwrap();
    let area=std::f64::consts::PI/4.0*(0.2191_f64.powi(2)-(0.2191_f64-2.*0.00818).powi(2));let w=7850.*area*9.80665;
    assert_eq!(out.passes_b313,None);assert_eq!(out.case_results.len(),1);assert_eq!(out.case_results[0].case_id,"W+H-control");assert!((out.case_results[0].support_reactions[0].force_n[1]-2.*w+36.).abs()<1e-6);
    cfg.reference_case.as_mut().unwrap().formula="W".into();assert!(solve_nonlinear_pipe_stress(&cfg).is_err());
    cfg.supports[1]=NonlinearPipeSupport::SpringHanger{node_index:1,cold_load_n:0.,spring_rate_n_m:0.};cfg.reference_case.as_mut().unwrap().id="W-control".into();
    let bare=solve_nonlinear_pipe_stress(&cfg).unwrap();assert!((bare.case_results[0].support_reactions[0].force_n[1]-2.*w).abs()<1e-6);assert_eq!(bare.passes_b313,None);
}

#[test]
fn nonlinear_pipe_no_anchor_active_rank_and_scaled_stiffness() {
    use crate::pipe_stress_nl::OccasionalNodalForce;
    for stiffness in [1e9,1.75127e14] {
      let elements=(0..3).map(|i|PipeStressElementSpec{id:format!("E{i}"),start_node:i,end_node:(i+1)%3,outer_diameter_mm:219.1,wall_thickness_mm:8.18,corrosion_allowance_mm:None,
          fitting_kind:PipeFittingKind::Straight,bend_radius_m:None,physical_arc:None,physical_taper:None,source_chord:None,pad_thickness_mm:None,branch_od_mm:None,branch_wall_mm:None,pressure_pa:0.,delta_temp_c:0.,fluid_density_kg_m3:0.,insulation_mass_kg_m:Some(0.)}).collect();
      let mut supports=(0..3).map(|node_index|NonlinearPipeSupport::RestY{node_index,gap_m:0.,friction_mu:0.3,stiffness_n_m:Some(stiffness)}).collect::<Vec<_>>();
      supports.push(NonlinearPipeSupport::GuideGap{node_index:0,direction:[1.,0.,0.],gap_m:0.,stiffness_n_m:Some(stiffness)});
      supports.push(NonlinearPipeSupport::GuideGap{node_index:0,direction:[0.,0.,1.],gap_m:0.,stiffness_n_m:Some(stiffness)});
      supports.push(NonlinearPipeSupport::LimitStop{node_index:1,direction:[0.,0.,1.],pos_gap_m:0.,neg_gap_m:Some(0.),stiffness_n_m:Some(stiffness)});
      let mut cfg=NonlinearPipeStressConfig{support_stability_profile:Some("ACTIVE_RIGID_MODE_RANK".into()),reference_case:None,junctions:vec![],kinematic_links:vec![],rigid_bodies:vec![],material_by_element:None,mechanical_reference_material_by_element:None,nodes_m:vec![[0.,0.,0.],[2.,0.,0.],[2.,0.,2.]],elements,supports,occasional_forces:vec![OccasionalNodalForce{node_index:1,force_n:[100.,0.,0.]}],youngs_modulus_pa:200e9,poissons_ratio:0.3,metal_density_kg_m3:7850.,thermal_alpha_per_k:Some(12e-6),allowable_sc_pa:Some(138e6),allowable_sh_pa:Some(138e6),cyclic_factor_f:Some(1.),use_liberal_allowable:false,num_modes:Some(2),seismic_accel_g:None,extra_thermal_scale_cases:None};
      let out=solve_nonlinear_pipe_stress(&cfg).unwrap();
      let area=std::f64::consts::PI/4.0*(0.2191_f64.powi(2)-(0.2191_f64-2.*0.00818).powi(2));let weight=7850.*area*9.80665*(4.+8_f64.sqrt());
      assert!((out.case_results[0].support_reactions.iter().map(|r|r.force_n[1]).sum::<f64>()-weight).abs()<1e-4);
      assert!(out.case_results.iter().all(|r|r.equilibrium.force_relative<1e-6&&r.equilibrium.moment_relative<1e-6));
      cfg.supports.pop();assert!(solve_nonlinear_pipe_stress(&cfg).unwrap_err().contains("5/6 rigid modes"));
    }
}
