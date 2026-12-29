use crate::elements::{
    compute_element_stiffness, compute_element_thermal_force, recover_element_stresses_and_forces,
    ElasticConstants, ElementAssemblyData,
};
use crate::frames::{build_node_frames, cross3, norm3, rotate_block_3x3};
use crate::stress::{principal_stresses, tensor_diff_norm, von_mises_from_tensor};
use crate::surface::{
    integrate_consistent_pressure, integrate_consistent_total_force,
    integrate_elastic_foundation_blocks,
};
use crate::types::{
    BoundaryConstraint, ElementType, EquilibriumAudit, SolveConfig, SolveOutput, SurfaceOrBodyLoad,
};
use faer::linalg::solvers::Solve;
use faer::sparse::{SparseColMat, Triplet};
use faer::{Col, Par, Side};
use rayon::prelude::*;

pub fn solve_linear_static(
    node_coords: &[f64],
    elem_conn: &[u32],
    config: &SolveConfig,
) -> Result<SolveOutput, String> {
    if node_coords.len() % 3 != 0 || node_coords.is_empty() {
        return Err("node_coords must be a non-empty flat [x,y,z,...] f64 slice.".into());
    }
    let node_count = node_coords.len() / 3;
    let dof_count = node_count * 3;
    let stride = match config.element_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    if elem_conn.is_empty() || elem_conn.len() % stride != 0 {
        return Err("elem_conn length is invalid for the selected element type.".into());
    }
    let elem_count = elem_conn.len() / stride;

    if let Some(tf) = &config.thermal_field {
        if tf.nodal_temperatures.len() != node_count {
            return Err(format!(
                "thermal_field.nodal_temperatures length ({}) != node_count ({node_count}).",
                tf.nodal_temperatures.len()
            ));
        }
    }

    if let Some(threads) = config.num_threads {
        if threads == 1 {
            faer::set_global_parallelism(Par::Seq);
        } else {
            faer::set_global_parallelism(Par::rayon(threads));
        }
    }

    let ec = ElasticConstants::from_material(&config.material)?;
    let frames = build_node_frames(node_coords, &config.constraints)?;

    let mut total_fixed_dofs = 0usize;
    let mut fixed_mask = vec![false; dof_count];
    let mut prescribed_local = vec![0.0f64; dof_count];
    for (n, f) in frames.iter().enumerate() {
        for c in 0..3 {
            if f.fixed_local[c] {
                fixed_mask[n * 3 + c] = true;
                prescribed_local[n * 3 + c] = f.prescribed_local[c];
                total_fixed_dofs += 1;
            }
        }
    }
    let has_elastic = config
        .constraints
        .iter()
        .any(|c| matches!(c, BoundaryConstraint::ElasticFoundation { .. }));
    if total_fixed_dofs < 6 && !has_elastic {
        return Err(format!(
            "Under-constrained model ({total_fixed_dofs} fixed DOFs < 6 required for 3D rigid-body stability)."
        ));
    }

    let mut gravity_sum = [0.0f64; 3];
    let mut has_gravity = false;
    for load in &config.loads {
        if let SurfaceOrBodyLoad::Gravity { acceleration_m_s2 } = load {
            gravity_sum[0] += acceleration_m_s2[0];
            gravity_sum[1] += acceleration_m_s2[1];
            gravity_sum[2] += acceleration_m_s2[2];
            has_gravity = true;
        }
    }
    let gravity_opt = has_gravity.then_some(gravity_sum);

    // 1. Parallel element stiffness & gravity integration via Rayon
    let elem_data: Vec<ElementAssemblyData> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            compute_element_stiffness(
                node_coords,
                nodes,
                config.element_type,
                &ec,
                gravity_opt,
                config.material.density_kg_m3,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;

    // 2. Assemble consistent global external mechanical load vector (body + Tri3/Tri6 surface loads)
    let mut rhs_ext_mech = vec![0.0f64; dof_count];
    for (e, ed) in elem_data.iter().enumerate() {
        if !has_gravity {
            continue;
        }
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            let g3 = nodes[a] as usize * 3;
            rhs_ext_mech[g3] += ed.fe_gravity[a * 3];
            rhs_ext_mech[g3 + 1] += ed.fe_gravity[a * 3 + 1];
            rhs_ext_mech[g3 + 2] += ed.fe_gravity[a * 3 + 2];
        }
    }

    for load in &config.loads {
        match load {
            SurfaceOrBodyLoad::Pressure {
                surface_tris,
                nodes_per_tri,
                pressure_pa,
            } => {
                integrate_consistent_pressure(
                    node_coords,
                    surface_tris,
                    *nodes_per_tri,
                    *pressure_pa,
                    &mut rhs_ext_mech,
                )?;
            }
            SurfaceOrBodyLoad::TotalFaceForce {
                surface_tris,
                nodes_per_tri,
                force_n,
            } => {
                integrate_consistent_total_force(
                    node_coords,
                    surface_tris,
                    *nodes_per_tri,
                    *force_n,
                    &mut rhs_ext_mech,
                )?;
            }
            SurfaceOrBodyLoad::Gravity { .. } => {}
        }
    }

    // Separate consistent thermal load vector f_th (so mechanical reaction equilibrium stays exact)
    let mut rhs_thermal = vec![0.0f64; dof_count];
    if let Some(tf) = &config.thermal_field {
        let thermal_elems: Vec<Vec<f64>> = (0..elem_count)
            .into_par_iter()
            .map(|e| {
                let nodes = &elem_conn[e * stride..(e + 1) * stride];
                compute_element_thermal_force(
                    node_coords,
                    nodes,
                    config.element_type,
                    &ec,
                    tf.thermal_expansion_coeff,
                    tf.reference_temp,
                    &tf.nodal_temperatures,
                )
            })
            .collect();
        for (e, fe_th) in thermal_elems.iter().enumerate() {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            for a in 0..stride {
                let g3 = nodes[a] as usize * 3;
                rhs_thermal[g3] += fe_th[a * 3];
                rhs_thermal[g3 + 1] += fe_th[a * 3 + 1];
                rhs_thermal[g3 + 2] += fe_th[a * 3 + 2];
            }
        }
    }

    // Rotate total RHS (f_ext + f_th) into nodal local CSYS: f_loc = Q^T * f_glob
    let mut rhs_local = vec![0.0f64; dof_count];
    for n in 0..node_count {
        let g = [
            rhs_ext_mech[n * 3] + rhs_thermal[n * 3],
            rhs_ext_mech[n * 3 + 1] + rhs_thermal[n * 3 + 1],
            rhs_ext_mech[n * 3 + 2] + rhs_thermal[n * 3 + 2],
        ];
        let l = frames[n].to_local(g);
        rhs_local[n * 3] = l[0];
        rhs_local[n * 3 + 1] = l[1];
        rhs_local[n * 3 + 2] = l[2];
    }

    // 3. Assemble rotated lower-triangle triplets with exact symmetric Dirichlet elimination
    let mut triplets: Vec<Triplet<usize, usize, f64>> =
        Vec::with_capacity(elem_count * (stride * (stride + 1) / 2) * 6 + total_fixed_dofs);
    let dim = stride * 3;

    for (e, ed) in elem_data.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            let na = nodes[a] as usize;
            let fa = &frames[na];
            for b in a..stride {
                let nb = nodes[b] as usize;
                let fb = &frames[nb];

                let mut k_ab = [[0.0; 3]; 3];
                for r in 0..3 {
                    let row_off = (a * 3 + r) * dim + b * 3;
                    k_ab[r][0] = ed.ke[row_off];
                    k_ab[r][1] = ed.ke[row_off + 1];
                    k_ab[r][2] = ed.ke[row_off + 2];
                }
                let k_rot = rotate_block_3x3(&k_ab, fa, fb);

                for r in 0..3 {
                    let gr = na * 3 + r;
                    for c in 0..3 {
                        let gc = nb * 3 + c;
                        let val = k_rot[r][c];
                        if val.abs() < 1e-24 {
                            continue;
                        }
                        let pairs: &[(usize, usize)] = if a == b {
                            if gr >= gc { &[(gr, gc)] } else { &[] }
                        } else {
                            &[(gr, gc), (gc, gr)]
                        };

                        for &(row, col) in pairs {
                            let r_fixed = fixed_mask[row];
                            let c_fixed = fixed_mask[col];
                            if !r_fixed && !c_fixed {
                                if row >= col {
                                    triplets.push(Triplet::new(row, col, val));
                                }
                            } else if !r_fixed && c_fixed {
                                let u_c = prescribed_local[col];
                                if u_c != 0.0 {
                                    rhs_local[row] -= val * u_c;
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Elastic foundation stiffness blocks
    let mut foundation_entries: Vec<(usize, usize, f64)> = Vec::new();
    for c in &config.constraints {
        if let BoundaryConstraint::ElasticFoundation {
            surface_tris,
            nodes_per_tri,
            stiffness_n_m3,
        } = c
        {
            let blocks = integrate_elastic_foundation_blocks(
                node_coords,
                surface_tris,
                *nodes_per_tri,
                *stiffness_n_m3,
            )?;
            for (na, nb, val) in blocks {
                foundation_entries.push((na, nb, val));
                let fa = &frames[na];
                let fb = &frames[nb];
                let block = [[val, 0.0, 0.0], [0.0, val, 0.0], [0.0, 0.0, val]];
                let k_rot = rotate_block_3x3(&block, fa, fb);
                for r in 0..3 {
                    let row = na * 3 + r;
                    for col_i in 0..3 {
                        let col = nb * 3 + col_i;
                        let v = k_rot[r][col_i];
                        if v.abs() < 1e-24 {
                            continue;
                        }
                        if !fixed_mask[row] && !fixed_mask[col] && row >= col {
                            triplets.push(Triplet::new(row, col, v));
                        } else if !fixed_mask[row] && fixed_mask[col] {
                            let u_c = prescribed_local[col];
                            if u_c != 0.0 {
                                rhs_local[row] -= v * u_c;
                            }
                        }
                    }
                }
            }
        }
    }

    for d in 0..dof_count {
        if fixed_mask[d] {
            triplets.push(Triplet::new(d, d, 1.0));
            rhs_local[d] = prescribed_local[d];
        }
    }

    // 4. Build CSC matrix and solve via faer supernodal/simplicial Cholesky (AMD ordering)
    let k_mat = SparseColMat::<usize, f64>::try_new_from_triplets(dof_count, dof_count, &triplets)
        .map_err(|e| format!("Failed to construct sparse stiffness matrix: {e:?}"))?;
    let nnz_lower = k_mat.compute_nnz();

    let llt = k_mat
        .sp_cholesky(Side::Lower)
        .map_err(|e| format!("Sparse Cholesky factorization failed (singular/unconstrained stiffness matrix): {e:?}"))?;

    let b_col = Col::<f64>::from_fn(dof_count, |i| rhs_local[i]);
    let u_local_col = llt.solve(&b_col);

    let mut u_global = vec![0.0f64; dof_count];
    for n in 0..node_count {
        let u_loc = [
            u_local_col[n * 3],
            u_local_col[n * 3 + 1],
            u_local_col[n * 3 + 2],
        ];
        let u_g = frames[n].to_global(u_loc);
        u_global[n * 3] = u_g[0];
        u_global[n * 3 + 1] = u_g[1];
        u_global[n * 3 + 2] = u_g[2];
    }

    // 5. Parallel 4-point Gauss stress extrapolation + thermal stress subtraction + internal forces
    let thermal_beta = config
        .thermal_field
        .as_ref()
        .map(|tf| ((ec.c11 + 2.0 * ec.c12) * tf.thermal_expansion_coeff, tf.reference_temp));

    let mut recoveries: Vec<_> = (0..elem_count)
        .into_par_iter()
        .map(|e| {
            let nodes = &elem_conn[e * stride..(e + 1) * stride];
            let mut rec = recover_element_stresses_and_forces(
                node_coords,
                nodes,
                config.element_type,
                &ec,
                &u_global,
                &elem_data[e].ke,
            );
            if let (Some(tf), Some((beta_th, t_ref))) = (&config.thermal_field, thermal_beta) {
                for a in 0..stride {
                    let dt = tf.nodal_temperatures[nodes[a] as usize] - t_ref;
                    let sig_th = beta_th * dt;
                    rec.nodal_stresses[a][0] -= sig_th;
                    rec.nodal_stresses[a][1] -= sig_th;
                    rec.nodal_stresses[a][2] -= sig_th;
                }
            }
            rec
        })
        .collect();

    let mut stress_sum = vec![[0.0f64; 6]; node_count];
    let mut vol_weight = vec![0.0f64; node_count];
    let mut internal_global = vec![0.0f64; dof_count];

    for (e, rec) in recoveries.iter_mut().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        let w = rec.volume_m3.max(1e-24);
        for a in 0..stride {
            let n = nodes[a] as usize;
            vol_weight[n] += w;
            for c in 0..6 {
                stress_sum[n][c] += rec.nodal_stresses[a][c] * w;
            }
            internal_global[n * 3] += rec.internal_forces[a * 3];
            internal_global[n * 3 + 1] += rec.internal_forces[a * 3 + 1];
            internal_global[n * 3 + 2] += rec.internal_forces[a * 3 + 2];
        }
    }

    // Subtract thermal force vector so internal_global = integral(B^T * sigma_net dV)
    for d in 0..dof_count {
        internal_global[d] -= rhs_thermal[d];
    }

    for &(na, nb, val) in &foundation_entries {
        for axis in 0..3 {
            internal_global[na * 3 + axis] += val * u_global[nb * 3 + axis];
        }
    }

    let mut stress_avg = vec![[0.0f64; 6]; node_count];
    for n in 0..node_count {
        if vol_weight[n] > 0.0 {
            let inv = 1.0 / vol_weight[n];
            for c in 0..6 {
                stress_avg[n][c] = stress_sum[n][c] * inv;
            }
        }
    }

    let mut err_sq_sum = vec![0.0f64; node_count];
    let mut err_count = vec![0u32; node_count];
    for (e, rec) in recoveries.iter().enumerate() {
        let nodes = &elem_conn[e * stride..(e + 1) * stride];
        for a in 0..stride {
            let n = nodes[a] as usize;
            let diff = tensor_diff_norm(rec.nodal_stresses[a], stress_avg[n]);
            err_sq_sum[n] += diff * diff;
            err_count[n] += 1;
        }
    }

    // 6. Pack GPU-ready f32 fields & evaluate global force + moment equilibrium
    let effective_yield =
        config.material.yield_strength_pa * config.material.strength_knockdown.unwrap_or(1.0);

    let mut nodal_disp_f32 = Vec::with_capacity(dof_count);
    let mut nodal_stress_tensor_f32 = Vec::with_capacity(node_count * 6);
    let mut nodal_principals_f32 = Vec::with_capacity(node_count * 3);
    let mut nodal_von_mises_f32 = Vec::with_capacity(node_count);
    let mut nodal_tresca_f32 = Vec::with_capacity(node_count);
    let mut nodal_safety_factor_f32 = Vec::with_capacity(node_count);
    let mut nodal_stress_error_f32 = Vec::with_capacity(node_count);

    let mut max_disp = 0.0f64;
    let mut max_vm = 0.0f64;
    let mut max_s1 = f64::NEG_INFINITY;
    let mut min_s3 = f64::INFINITY;
    let mut min_sf = f64::INFINITY;
    let mut max_err = 0.0f64;
    let mut sum_err = 0.0f64;
    let mut sum_vm = 0.0f64;

    let mut total_applied_f = [0.0f64; 3];
    let mut total_reaction_f = [0.0f64; 3];
    let mut total_applied_m = [0.0f64; 3];
    let mut total_reaction_m = [0.0f64; 3];

    for n in 0..node_count {
        let pos = [node_coords[n * 3], node_coords[n * 3 + 1], node_coords[n * 3 + 2]];
        let u = [u_global[n * 3], u_global[n * 3 + 1], u_global[n * 3 + 2]];
        nodal_disp_f32.push(u[0] as f32);
        nodal_disp_f32.push(u[1] as f32);
        nodal_disp_f32.push(u[2] as f32);

        let umag = norm3(u);
        if umag > max_disp {
            max_disp = umag;
        }

        let s = stress_avg[n];
        for &comp in &s {
            nodal_stress_tensor_f32.push(comp as f32);
        }
        let p = principal_stresses(s);
        nodal_principals_f32.push(p[0] as f32);
        nodal_principals_f32.push(p[1] as f32);
        nodal_principals_f32.push(p[2] as f32);
        if p[0] > max_s1 {
            max_s1 = p[0];
        }
        if p[2] < min_s3 {
            min_s3 = p[2];
        }

        let vm = von_mises_from_tensor(s);
        let tresca = p[0] - p[2];
        let sf = if vm > 1e-3 {
            (effective_yield / vm).min(99.9)
        } else {
            99.9
        };
        if vm > max_vm {
            max_vm = vm;
        }
        if sf < min_sf {
            min_sf = sf;
        }
        sum_vm += vm;

        nodal_von_mises_f32.push(vm as f32);
        nodal_tresca_f32.push(tresca as f32);
        nodal_safety_factor_f32.push(sf as f32);

        let err = if err_count[n] > 0 {
            (err_sq_sum[n] / err_count[n] as f64).sqrt()
        } else {
            0.0
        };
        if err > max_err {
            max_err = err;
        }
        sum_err += err;
        nodal_stress_error_f32.push(err as f32);

        let f_ext = [
            rhs_ext_mech[n * 3],
            rhs_ext_mech[n * 3 + 1],
            rhs_ext_mech[n * 3 + 2],
        ];
        let m_ext = cross3(pos, f_ext);
        for k in 0..3 {
            total_applied_f[k] += f_ext[k];
            total_applied_m[k] += m_ext[k];
        }

        let resid_glob = [
            internal_global[n * 3] - f_ext[0],
            internal_global[n * 3 + 1] - f_ext[1],
            internal_global[n * 3 + 2] - f_ext[2],
        ];
        let mut r_loc = frames[n].to_local(resid_glob);
        for k in 0..3 {
            if !frames[n].fixed_local[k] {
                r_loc[k] = 0.0;
            }
        }
        let r_glob = frames[n].to_global(r_loc);
        let m_react = cross3(pos, r_glob);
        for k in 0..3 {
            total_reaction_f[k] += r_glob[k];
            total_reaction_m[k] += m_react[k];
        }
    }

    let f_scale = norm3(total_applied_f);
    let f_unbal = norm3([
        total_applied_f[0] + total_reaction_f[0],
        total_applied_f[1] + total_reaction_f[1],
        total_applied_f[2] + total_reaction_f[2],
    ]);
    let m_scale = norm3(total_applied_m);
    let m_unbal = norm3([
        total_applied_m[0] + total_reaction_m[0],
        total_applied_m[1] + total_reaction_m[1],
        total_applied_m[2] + total_reaction_m[2],
    ]);

    Ok(SolveOutput {
        dof_count,
        nnz_lower,
        solve_time_ms: 0.0,
        nodal_disp_f32,
        nodal_stress_tensor_f32,
        nodal_principals_f32,
        nodal_von_mises_f32,
        nodal_tresca_f32,
        nodal_safety_factor_f32,
        nodal_stress_error_f32,
        max_displacement_m: max_disp,
        max_von_mises_pa: max_vm,
        max_principal_pa: if max_s1.is_finite() { max_s1 } else { 0.0 },
        min_principal_pa: if min_s3.is_finite() { min_s3 } else { 0.0 },
        min_safety_factor: if min_sf.is_finite() { min_sf } else { 99.9 },
        audit: EquilibriumAudit {
            total_applied_force_n: total_applied_f,
            total_reaction_force_n: total_reaction_f,
            force_balance_rel_error: if f_scale > 1e-12 { f_unbal / f_scale } else { 0.0 },
            total_applied_moment_nm: total_applied_m,
            total_reaction_moment_nm: total_reaction_m,
            moment_balance_rel_error: if m_scale > 1e-12 { m_unbal / m_scale } else { 0.0 },
            max_stress_discontinuity_pa: max_err,
            mean_stress_discontinuity_ratio: if sum_vm > 1e-6 { sum_err / sum_vm } else { 0.0 },
        },
    })
}
