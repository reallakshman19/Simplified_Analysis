pub mod acoustic_network;
pub mod aiv_3d_psd;
pub mod beam_pipe;
pub mod contact_mpc;
pub mod dynamics;
pub mod elements;
pub mod fatigue;
pub mod frames;
pub mod fluid_1d;
pub mod modal;
pub mod modal_transient;
pub mod pipe_stress_nl;
mod pipe_nominal_reference;
mod pipe_dd_reference;
pub mod pipe_physical_member;
pub mod pipe_rigid_projection;
pub mod pipe_exact_constraints;
pub mod pipe_ideal_normal;
pub mod pipe_coupled_disk;
pub mod pipe_junction;
pub mod pipe_stress_support_rank;
pub mod plasticity;
pub mod post;
pub mod psd;
pub mod shell_mitc4;
pub mod tee_shell_mesh;
pub mod solver;
pub mod stress;
pub mod surface;
pub mod surge_network;
pub mod thermal;
pub mod types;

#[cfg(test)]
mod tests;

#[cfg(feature = "wasm-threads")]
pub use wasm_bindgen_rayon::init_thread_pool;

#[cfg(feature = "wasm")]
mod wasm_api {
    use crate::acoustic_network::{solve_api618_speed_sweep, solve_branched_acoustic_network, synthesize_compressor_harmonics, AcousticNetworkConfig, Api618SpeedSweepConfig, CompressorCylinderConfig};
    use crate::aiv_3d_psd::{compute_iec60534_8_3_spectrum, run_tee_aiv_3d_psd_fatigue, Iec60534AcousticSpec, TeeAiv3dPsdConfig};
    use crate::beam_pipe::{solve_pipe_beam_modal, PipeBeamModalConfig};
    use crate::contact_mpc::{run_bolted_flange_contact_submodel, run_pipe_shoe_liftoff_submodel, solve_contact_bolt_mpc, BoltedFlangeSubmodelConfig, ContactMpcSolveConfig, PipeShoeContactConfig};
    use crate::dynamics::{solve_modal_harmonic, HarmonicFrequencyPoint, ModalHarmonicConfig, ModalHarmonicOutput};
    use crate::fluid_1d::{solve_acoustic_pulsation_tmm, solve_water_hammer_moc, AcousticTmmConfig, WaterHammerMocConfig};
    use crate::modal_transient::{solve_modal_transient_newmark, ModalTransientConfig};
    use crate::psd::{solve_modal_psd_fatigue, ModalPsdFatigueConfig};
    use crate::shell_mitc4::{extrapolate_weld_hotspot_stress, run_tee_pressure_submodel, solve_shell_modal, solve_shell_modal_band, solve_shell_static, HotspotExtrapConfig, ShellModalBandConfig, ShellModalConfig, ShellModalOutput, ShellStaticConfig};
    use crate::tee_shell_mesh::{generate_conformal_pipe_tee_mesh, TeeShellMeshConfig};
    use crate::fatigue::{evaluate_thermowell_ptc193, evaluate_weld_fatigue, ThermowellConfig, WeldFatigueConfig};
    use crate::modal::{solve_modal, ModalConfig, ModalOutput};
    use crate::pipe_stress_nl::{solve_nonlinear_pipe_stress, NonlinearPipeStressConfig};
    use crate::plasticity::{run_thick_cylinder_limit_load, solve_j2_elastoplastic, LoadStepPoint, PlasticitySolveConfig, PlasticitySolveOutput, ThickCylinderLimitConfig};
    use crate::post::{linearize_stress_along_line, slice_tet_mesh_by_plane, VolumetricSliceOutput};
    use crate::solver::solve_linear_static;
    use crate::surge_network::{solve_branched_surge_network, SurgeNetworkConfig};
    use crate::thermal::{solve_steady_thermal, ThermalConfig, ThermalOutput};
    use crate::types::{ElementType, EquilibriumAudit, SolveConfig, SolveOutput};
    use js_sys::{Float32Array, Float64Array, Uint32Array};
    use serde::{Deserialize, Serialize};
    use wasm_bindgen::prelude::*;

    #[derive(Serialize)]
    struct WasmSolveSummary {
        dof_count: usize,
        nnz_lower: usize,
        max_displacement_m: f64,
        max_von_mises_pa: f64,
        max_principal_pa: f64,
        min_principal_pa: f64,
        min_safety_factor: f64,
        audit: EquilibriumAudit,
    }

    #[wasm_bindgen]
    pub struct WasmSolveHandle {
        inner: SolveOutput,
    }

    #[wasm_bindgen]
    impl WasmSolveHandle {
        pub fn summary(&self) -> Result<JsValue, JsValue> {
            let s = WasmSolveSummary {
                dof_count: self.inner.dof_count,
                nnz_lower: self.inner.nnz_lower,
                max_displacement_m: self.inner.max_displacement_m,
                max_von_mises_pa: self.inner.max_von_mises_pa,
                max_principal_pa: self.inner.max_principal_pa,
                min_principal_pa: self.inner.min_principal_pa,
                min_safety_factor: self.inner.min_safety_factor,
                audit: self.inner.audit.clone(),
            };
            serde_wasm_bindgen::to_value(&s).map_err(|e| JsValue::from_str(&e.to_string()))
        }
        pub fn take_displacements(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_disp_f32.as_slice())
        }
        pub fn take_stress_tensor(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_stress_tensor_f32.as_slice())
        }
        pub fn take_principals(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_principals_f32.as_slice())
        }
        pub fn take_von_mises(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_von_mises_f32.as_slice())
        }
        pub fn take_tresca(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_tresca_f32.as_slice())
        }
        pub fn take_safety_factor(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_safety_factor_f32.as_slice())
        }
        pub fn take_stress_error(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_stress_error_f32.as_slice())
        }
    }

    #[wasm_bindgen]
    pub fn run_linear_static_wasm(
        node_coords_f64: &[f64],
        elem_conn_u32: &[u32],
        config_js: JsValue,
    ) -> Result<WasmSolveHandle, JsValue> {
        let config: SolveConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid SolveConfig: {e}")))?;
        let inner = solve_linear_static(node_coords_f64, elem_conn_u32, &config)
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmSolveHandle { inner })
    }

    #[wasm_bindgen]
    pub struct WasmSliceHandle {
        inner: VolumetricSliceOutput,
    }

    #[wasm_bindgen]
    impl WasmSliceHandle {
        pub fn triangle_count(&self) -> usize { self.inner.triangle_count }
        pub fn cut_area_m2(&self) -> f64 { self.inner.cut_area_m2 }
        pub fn min_scalar(&self) -> f64 { self.inner.min_scalar }
        pub fn max_scalar(&self) -> f64 { self.inner.max_scalar }
        pub fn take_base_positions(&self) -> Float32Array {
            Float32Array::from(self.inner.base_positions_f32.as_slice())
        }
        pub fn take_displacements(&self) -> Float32Array {
            Float32Array::from(self.inner.displacements_f32.as_slice())
        }
        pub fn take_scalars(&self) -> Float32Array {
            Float32Array::from(self.inner.scalars_f32.as_slice())
        }
        pub fn take_tri_element_ids(&self) -> Uint32Array {
            Uint32Array::from(self.inner.tri_element_ids.as_slice())
        }
    }

    #[wasm_bindgen]
    pub fn slice_mesh_wasm(
        coords_f64: &[f64],
        elem_conn_u32: &[u32],
        is_tet10: bool,
        disp_f32: &[f32],
        scalars_f32: &[f32],
        nx: f64, ny: f64, nz: f64, offset: f64,
    ) -> Result<WasmSliceHandle, JsValue> {
        let et = if is_tet10 { ElementType::Tet10 } else { ElementType::Tet4 };
        let inner = slice_tet_mesh_by_plane(
            coords_f64, elem_conn_u32, et, disp_f32, scalars_f32, [nx, ny, nz], offset,
        )
        .map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmSliceHandle { inner })
    }

    #[wasm_bindgen]
    pub fn linearize_stress_wasm(
        coords_f64: &[f64],
        elem_conn_u32: &[u32],
        is_tet10: bool,
        stress_tensor_f32: &[f32],
        ax: f64, ay: f64, az: f64,
        bx: f64, by: f64, bz: f64,
        num_samples: usize,
    ) -> Result<JsValue, JsValue> {
        let et = if is_tet10 { ElementType::Tet10 } else { ElementType::Tet4 };
        let res = linearize_stress_along_line(
            coords_f64, elem_conn_u32, et, stress_tensor_f32, [ax, ay, az], [bx, by, bz], num_samples,
        )
        .map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub struct WasmModalHandle {
        inner: ModalOutput,
    }

    #[wasm_bindgen]
    impl WasmModalHandle {
        pub fn summary(&self) -> Result<JsValue, JsValue> {
            #[derive(Serialize)]
            struct S<'a> {
                dof_count: usize,
                total_mass_kg: f64,
                iterations: usize,
                converged: bool,
                modes: &'a [crate::modal::ModeSummary],
            }
            serde_wasm_bindgen::to_value(&S {
                dof_count: self.inner.dof_count,
                total_mass_kg: self.inner.total_mass_kg,
                iterations: self.inner.iterations,
                converged: self.inner.converged,
                modes: &self.inner.modes,
            })
            .map_err(|e| JsValue::from_str(&e.to_string()))
        }
        pub fn take_mode_shapes(&self) -> Float32Array {
            Float32Array::from(self.inner.mode_shapes_f32.as_slice())
        }
    }

    #[wasm_bindgen]
    pub fn run_modal_wasm(
        node_coords_f64: &[f64],
        elem_conn_u32: &[u32],
        config_js: JsValue,
    ) -> Result<WasmModalHandle, JsValue> {
        let cfg: ModalConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ModalConfig: {e}")))?;
        let inner = solve_modal(node_coords_f64, elem_conn_u32, &cfg)
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmModalHandle { inner })
    }

    #[wasm_bindgen]
    pub struct WasmThermalHandle {
        inner: ThermalOutput,
    }

    #[wasm_bindgen]
    impl WasmThermalHandle {
        pub fn summary(&self) -> Result<JsValue, JsValue> {
            #[derive(Serialize)]
            struct S {
                node_count: usize,
                min_temp: f64,
                max_temp: f64,
                max_flux_w_m2: f64,
                audit: crate::thermal::ThermalAudit,
            }
            serde_wasm_bindgen::to_value(&S {
                node_count: self.inner.node_count,
                min_temp: self.inner.min_temp,
                max_temp: self.inner.max_temp,
                max_flux_w_m2: self.inner.max_flux_w_m2,
                audit: self.inner.audit.clone(),
            })
            .map_err(|e| JsValue::from_str(&e.to_string()))
        }
        pub fn take_temperatures_f32(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_temp_f32.as_slice())
        }
        pub fn take_temperatures_f64(&self) -> Float64Array {
            Float64Array::from(self.inner.nodal_temp_f64.as_slice())
        }
        pub fn take_flux_vectors(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_flux_vec_f32.as_slice())
        }
        pub fn take_flux_magnitudes(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_flux_mag_f32.as_slice())
        }
    }

    #[wasm_bindgen]
    pub fn run_thermal_wasm(
        node_coords_f64: &[f64],
        elem_conn_u32: &[u32],
        config_js: JsValue,
    ) -> Result<WasmThermalHandle, JsValue> {
        let cfg: ThermalConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ThermalConfig: {e}")))?;
        let inner = solve_steady_thermal(node_coords_f64, elem_conn_u32, &cfg)
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmThermalHandle { inner })
    }

    #[wasm_bindgen]
    pub struct WasmHarmonicHandle {
        inner: ModalHarmonicOutput,
    }

    #[wasm_bindgen]
    impl WasmHarmonicHandle {
        pub fn summary(&self) -> Result<JsValue, JsValue> {
            #[derive(Serialize)]
            struct S<'a> {
                dof_count: usize,
                peak_frequency_hz: f64,
                peak_disp_m: f64,
                peak_von_mises_pa: f64,
                peak_node_index: usize,
                modes: &'a [crate::modal::ModeSummary],
                frf: &'a [HarmonicFrequencyPoint],
            }
            serde_wasm_bindgen::to_value(&S {
                dof_count: self.inner.dof_count,
                peak_frequency_hz: self.inner.peak_frequency_hz,
                peak_disp_m: self.inner.peak_disp_m,
                peak_von_mises_pa: self.inner.peak_von_mises_pa,
                peak_node_index: self.inner.peak_node_index,
                modes: &self.inner.modes,
                frf: &self.inner.frf,
            })
            .map_err(|e| JsValue::from_str(&e.to_string()))
        }
        pub fn take_peak_displacements(&self) -> Float32Array {
            Float32Array::from(self.inner.peak_disp_f32.as_slice())
        }
        pub fn take_peak_von_mises(&self) -> Float32Array {
            Float32Array::from(self.inner.peak_von_mises_f32.as_slice())
        }
    }

    #[wasm_bindgen]
    pub fn run_modal_harmonic_wasm(
        node_coords_f64: &[f64],
        elem_conn_u32: &[u32],
        config_js: JsValue,
    ) -> Result<WasmHarmonicHandle, JsValue> {
        let cfg: ModalHarmonicConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ModalHarmonicConfig: {e}")))?;
        let inner = solve_modal_harmonic(node_coords_f64, elem_conn_u32, &cfg)
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmHarmonicHandle { inner })
    }

    #[wasm_bindgen]
    pub fn evaluate_weld_fatigue_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: WeldFatigueConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid WeldFatigueConfig: {e}")))?;
        let res = evaluate_weld_fatigue(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn evaluate_thermowell_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: ThermowellConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ThermowellConfig: {e}")))?;
        let res = evaluate_thermowell_ptc193(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_acoustic_tmm_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: AcousticTmmConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid AcousticTmmConfig: {e}")))?;
        let res = solve_acoustic_pulsation_tmm(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_water_hammer_moc_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: WaterHammerMocConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid WaterHammerMocConfig: {e}")))?;
        let res = solve_water_hammer_moc(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_pipe_beam_modal_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: PipeBeamModalConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid PipeBeamModalConfig: {e}")))?;
        let res = solve_pipe_beam_modal(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_modal_transient_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: ModalTransientConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ModalTransientConfig: {e}")))?;
        let res = solve_modal_transient_newmark(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub struct WasmShellModalHandle {
        inner: ShellModalOutput,
    }

    #[wasm_bindgen]
    impl WasmShellModalHandle {
        pub fn summary(&self) -> Result<JsValue, JsValue> {
            #[derive(Serialize)]
            struct S<'a> {
                dof_count: usize,
                total_mass_kg: f64,
                converged: bool,
                modes: &'a [crate::shell_mitc4::ShellModeSummary],
            }
            serde_wasm_bindgen::to_value(&S {
                dof_count: self.inner.dof_count,
                total_mass_kg: self.inner.total_mass_kg,
                converged: self.inner.converged,
                modes: &self.inner.modes,
            })
            .map_err(|e| JsValue::from_str(&e.to_string()))
        }
        pub fn take_mode_shapes(&self) -> Float32Array {
            Float32Array::from(self.inner.mode_shapes_f32.as_slice())
        }
    }

    #[wasm_bindgen]
    pub fn run_shell_modal_wasm(config_js: JsValue) -> Result<WasmShellModalHandle, JsValue> {
        let cfg: ShellModalConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ShellModalConfig: {e}")))?;
        let inner = solve_shell_modal(&cfg).map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmShellModalHandle { inner })
    }

    #[wasm_bindgen]
    pub fn run_psd_fatigue_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: ModalPsdFatigueConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ModalPsdFatigueConfig: {e}")))?;
        let res = solve_modal_psd_fatigue(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn extrapolate_hotspot_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: HotspotExtrapConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid HotspotExtrapConfig: {e}")))?;
        let res = extrapolate_weld_hotspot_stress(&cfg);
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn generate_tee_shell_mesh_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: TeeShellMeshConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid TeeShellMeshConfig: {e}")))?;
        let mesh = generate_conformal_pipe_tee_mesh(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&mesh).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_shell_static_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: ShellStaticConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ShellStaticConfig: {e}")))?;
        let out = solve_shell_static(&cfg).map_err(|e| JsValue::from_str(&e))?;
        #[derive(Serialize)]
        struct S {
            dof_count: usize,
            max_disp_m: f64,
            max_von_mises_pa: f64,
            max_membrane_vm_pa: f64,
            max_bending_vm_pa: f64,
            nodal_disp_f32: Vec<f32>,
            nodal_von_mises_f32: Vec<f32>,
            nodal_membrane_vm_f32: Vec<f32>,
            nodal_bending_vm_f32: Vec<f32>,
        }
        serde_wasm_bindgen::to_value(&S {
            dof_count: out.dof_count,
            max_disp_m: out.max_disp_m,
            max_von_mises_pa: out.max_von_mises_pa,
            max_membrane_vm_pa: out.max_membrane_vm_pa,
            max_bending_vm_pa: out.max_bending_vm_pa,
            nodal_disp_f32: out.nodal_disp_f32,
            nodal_von_mises_f32: out.nodal_von_mises_f32,
            nodal_membrane_vm_f32: out.nodal_membrane_vm_f32,
            nodal_bending_vm_f32: out.nodal_bending_vm_f32,
        })
        .map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_shell_modal_band_wasm(config_js: JsValue) -> Result<WasmShellModalHandle, JsValue> {
        let cfg: ShellModalBandConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ShellModalBandConfig: {e}")))?;
        let inner = solve_shell_modal_band(&cfg).map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmShellModalHandle { inner })
    }

    #[derive(Deserialize)]
    struct TeePressureReq {
        mesh: TeeShellMeshConfig,
        youngs_modulus_pa: f64,
        poissons_ratio: f64,
        density_kg_m3: f64,
        internal_pressure_pa: f64,
        branch_moment_nm: [f64; 3],
    }

    #[wasm_bindgen]
    pub fn run_tee_pressure_submodel_wasm(req_js: JsValue) -> Result<JsValue, JsValue> {
        let req: TeePressureReq = serde_wasm_bindgen::from_value(req_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid TeePressureReq: {e}")))?;
        let out = run_tee_pressure_submodel(
            &req.mesh,
            req.youngs_modulus_pa,
            req.poissons_ratio,
            req.density_kg_m3,
            req.internal_pressure_pa,
            req.branch_moment_nm,
        )
        .map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_iec60534_spectrum_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: Iec60534AcousticSpec = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid Iec60534AcousticSpec: {e}")))?;
        let out = compute_iec60534_8_3_spectrum(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_tee_aiv_3d_psd_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: TeeAiv3dPsdConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid TeeAiv3dPsdConfig: {e}")))?;
        let out = run_tee_aiv_3d_psd_fatigue(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub struct WasmPlasticityHandle {
        inner: PlasticitySolveOutput,
    }

    #[wasm_bindgen]
    impl WasmPlasticityHandle {
        pub fn summary(&self) -> Result<JsValue, JsValue> {
            #[derive(Serialize)]
            struct S<'a> {
                dof_count: usize,
                reached_target_load: bool,
                collapse_detected: bool,
                achieved_load_factor: f64,
                first_yield_load_factor: Option<f64>,
                max_displacement_m: f64,
                max_von_mises_pa: f64,
                max_peeq: f64,
                max_triaxiality: f64,
                asme_limit_load_passes: bool,
                total_newton_iters: usize,
                load_curve: &'a [LoadStepPoint],
            }
            serde_wasm_bindgen::to_value(&S {
                dof_count: self.inner.dof_count,
                reached_target_load: self.inner.reached_target_load,
                collapse_detected: self.inner.collapse_detected,
                achieved_load_factor: self.inner.achieved_load_factor,
                first_yield_load_factor: self.inner.first_yield_load_factor,
                max_displacement_m: self.inner.max_displacement_m,
                max_von_mises_pa: self.inner.max_von_mises_pa,
                max_peeq: self.inner.max_peeq,
                max_triaxiality: self.inner.max_triaxiality,
                asme_limit_load_passes: self.inner.asme_limit_load_passes,
                total_newton_iters: self.inner.total_newton_iters,
                load_curve: &self.inner.load_curve,
            })
            .map_err(|e| JsValue::from_str(&e.to_string()))
        }
        pub fn take_displacements(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_disp_f32.as_slice())
        }
        pub fn take_von_mises(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_von_mises_f32.as_slice())
        }
        pub fn take_peeq(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_peeq_f32.as_slice())
        }
        pub fn take_triaxiality(&self) -> Float32Array {
            Float32Array::from(self.inner.nodal_triaxiality_f32.as_slice())
        }
    }

    #[wasm_bindgen]
    pub fn run_j2_plasticity_wasm(
        node_coords_f64: &[f64],
        elem_conn_u32: &[u32],
        config_js: JsValue,
    ) -> Result<WasmPlasticityHandle, JsValue> {
        let cfg: PlasticitySolveConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid PlasticitySolveConfig: {e}")))?;
        let inner = solve_j2_elastoplastic(node_coords_f64, elem_conn_u32, &cfg)
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(WasmPlasticityHandle { inner })
    }

    #[wasm_bindgen]
    pub fn run_thick_cylinder_limit_load_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: ThickCylinderLimitConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ThickCylinderLimitConfig: {e}")))?;
        let out = run_thick_cylinder_limit_load(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_contact_bolt_mpc_wasm(
        node_coords_f64: &[f64],
        elem_conn_u32: &[u32],
        config_js: JsValue,
    ) -> Result<JsValue, JsValue> {
        let cfg: ContactMpcSolveConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid ContactMpcSolveConfig: {e}")))?;
        let out = solve_contact_bolt_mpc(node_coords_f64, elem_conn_u32, &cfg)
            .map_err(|e| JsValue::from_str(&e))?;
        #[derive(Serialize)]
        struct S {
            dof_count: usize,
            converged: bool,
            uzawa_iters: usize,
            max_displacement_m: f64,
            max_von_mises_pa: f64,
            contact_summaries: Vec<crate::contact_mpc::ContactZoneSummary>,
            bolt_results: Vec<crate::contact_mpc::BoltStepResult>,
            mpc_audits: Vec<crate::contact_mpc::TiedMpcAudit>,
            nodal_disp_f32: Vec<f32>,
            nodal_von_mises_f32: Vec<f32>,
            nodal_contact_pressure_mpa: Vec<f32>,
        }
        serde_wasm_bindgen::to_value(&S {
            dof_count: out.dof_count,
            converged: out.converged,
            uzawa_iters: out.uzawa_iters,
            max_displacement_m: out.max_displacement_m,
            max_von_mises_pa: out.max_von_mises_pa,
            contact_summaries: out.contact_summaries,
            bolt_results: out.bolt_results,
            mpc_audits: out.mpc_audits,
            nodal_disp_f32: out.nodal_disp_f32,
            nodal_von_mises_f32: out.nodal_von_mises_f32,
            nodal_contact_pressure_mpa: out.nodal_contact_pressure_mpa,
        })
        .map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_bolted_flange_contact_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: BoltedFlangeSubmodelConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid BoltedFlangeSubmodelConfig: {e}")))?;
        let out = run_bolted_flange_contact_submodel(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_pipe_shoe_liftoff_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: PipeShoeContactConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid PipeShoeContactConfig: {e}")))?;
        let out = run_pipe_shoe_liftoff_submodel(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_branched_acoustic_network_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: AcousticNetworkConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid AcousticNetworkConfig: {e}")))?;
        let out = solve_branched_acoustic_network(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn synthesize_compressor_harmonics_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: CompressorCylinderConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid CompressorCylinderConfig: {e}")))?;
        let out = synthesize_compressor_harmonics(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_branched_surge_network_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: SurgeNetworkConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid SurgeNetworkConfig: {e}")))?;
        let out = solve_branched_surge_network(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_physical_pipe_member_candidate_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: crate::pipe_physical_member::PhysicalMemberConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid physical member candidate: {e}")))?;
        let out = crate::pipe_physical_member::physical_member_candidate(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_pipe_exact_constraint_candidate_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        #[derive(serde::Deserialize)]
        struct Config {dimension:usize,lower:Vec<(usize,usize,f64)>,force:Vec<f64>,rows:Vec<crate::pipe_exact_constraints::ExactConstraintRow>}
        let cfg:Config=serde_wasm_bindgen::from_value(config_js).map_err(|e|JsValue::from_str(&format!("Invalid exact constraint control: {e}")))?;
        let lower=cfg.lower.into_iter().map(|(i,j,v)|faer::sparse::Triplet::new(i,j,v)).collect::<Vec<_>>();
        let out=crate::pipe_exact_constraints::solve_exact_linear_constraints(cfg.dimension,&lower,&cfg.force,&cfg.rows).map_err(|e|JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e|JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_nonlinear_pipe_stress_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: NonlinearPipeStressConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid NonlinearPipeStressConfig: {e}")))?;
        let out = solve_nonlinear_pipe_stress(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen]
    pub fn run_api618_speed_sweep_wasm(config_js: JsValue) -> Result<JsValue, JsValue> {
        let cfg: Api618SpeedSweepConfig = serde_wasm_bindgen::from_value(config_js)
            .map_err(|e| JsValue::from_str(&format!("Invalid Api618SpeedSweepConfig: {e}")))?;
        let out = solve_api618_speed_sweep(&cfg).map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&out).map_err(|e| JsValue::from_str(&e.to_string()))
    }
}
