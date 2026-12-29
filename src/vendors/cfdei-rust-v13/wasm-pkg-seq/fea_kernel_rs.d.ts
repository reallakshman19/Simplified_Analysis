/* tslint:disable */
/* eslint-disable */

export class WasmHarmonicHandle {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    summary(): any;
    take_peak_displacements(): Float32Array;
    take_peak_von_mises(): Float32Array;
}

export class WasmModalHandle {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    summary(): any;
    take_mode_shapes(): Float32Array;
}

export class WasmPlasticityHandle {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    summary(): any;
    take_displacements(): Float32Array;
    take_peeq(): Float32Array;
    take_triaxiality(): Float32Array;
    take_von_mises(): Float32Array;
}

export class WasmShellModalHandle {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    summary(): any;
    take_mode_shapes(): Float32Array;
}

export class WasmSliceHandle {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    cut_area_m2(): number;
    max_scalar(): number;
    min_scalar(): number;
    take_base_positions(): Float32Array;
    take_displacements(): Float32Array;
    take_scalars(): Float32Array;
    take_tri_element_ids(): Uint32Array;
    triangle_count(): number;
}

export class WasmSolveHandle {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    summary(): any;
    take_displacements(): Float32Array;
    take_principals(): Float32Array;
    take_safety_factor(): Float32Array;
    take_stress_error(): Float32Array;
    take_stress_tensor(): Float32Array;
    take_tresca(): Float32Array;
    take_von_mises(): Float32Array;
}

export class WasmThermalHandle {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    summary(): any;
    take_flux_magnitudes(): Float32Array;
    take_flux_vectors(): Float32Array;
    take_temperatures_f32(): Float32Array;
    take_temperatures_f64(): Float64Array;
}

export function evaluate_thermowell_wasm(config_js: any): any;

export function evaluate_weld_fatigue_wasm(config_js: any): any;

export function extrapolate_hotspot_wasm(config_js: any): any;

export function generate_tee_shell_mesh_wasm(config_js: any): any;

export function linearize_stress_wasm(coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], is_tet10: boolean, stress_tensor_f32: Float32Array | number[], ax: number, ay: number, az: number, bx: number, by: number, bz: number, num_samples: number): any;

export function run_acoustic_tmm_wasm(config_js: any): any;

export function run_api618_speed_sweep_wasm(config_js: any): any;

export function run_bolted_flange_contact_wasm(config_js: any): any;

export function run_branched_acoustic_network_wasm(config_js: any): any;

export function run_branched_surge_network_wasm(config_js: any): any;

export function run_contact_bolt_mpc_wasm(node_coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], config_js: any): any;

export function run_iec60534_spectrum_wasm(config_js: any): any;

export function run_j2_plasticity_wasm(node_coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], config_js: any): WasmPlasticityHandle;

export function run_linear_static_wasm(node_coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], config_js: any): WasmSolveHandle;

export function run_modal_harmonic_wasm(node_coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], config_js: any): WasmHarmonicHandle;

export function run_modal_transient_wasm(config_js: any): any;

export function run_modal_wasm(node_coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], config_js: any): WasmModalHandle;

export function run_nonlinear_pipe_stress_wasm(config_js: any): any;

export function run_physical_pipe_member_candidate_wasm(config_js: any): any;

export function run_pipe_beam_modal_wasm(config_js: any): any;

export function run_pipe_exact_constraint_candidate_wasm(config_js: any): any;

export function run_pipe_shoe_liftoff_wasm(config_js: any): any;

export function run_psd_fatigue_wasm(config_js: any): any;

export function run_shell_modal_band_wasm(config_js: any): WasmShellModalHandle;

export function run_shell_modal_wasm(config_js: any): WasmShellModalHandle;

export function run_shell_static_wasm(config_js: any): any;

export function run_tee_aiv_3d_psd_wasm(config_js: any): any;

export function run_tee_pressure_submodel_wasm(req_js: any): any;

export function run_thermal_wasm(node_coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], config_js: any): WasmThermalHandle;

export function run_thick_cylinder_limit_load_wasm(config_js: any): any;

export function run_water_hammer_moc_wasm(config_js: any): any;

export function slice_mesh_wasm(coords_f64: Float64Array | number[], elem_conn_u32: Uint32Array | number[], is_tet10: boolean, disp_f32: Float32Array | number[], scalars_f32: Float32Array | number[], nx: number, ny: number, nz: number, offset: number): WasmSliceHandle;

export function synthesize_compressor_harmonics_wasm(config_js: any): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wasmharmonichandle_free: (a: number, b: number) => void;
    readonly __wbg_wasmmodalhandle_free: (a: number, b: number) => void;
    readonly __wbg_wasmplasticityhandle_free: (a: number, b: number) => void;
    readonly __wbg_wasmshellmodalhandle_free: (a: number, b: number) => void;
    readonly __wbg_wasmslicehandle_free: (a: number, b: number) => void;
    readonly __wbg_wasmsolvehandle_free: (a: number, b: number) => void;
    readonly __wbg_wasmthermalhandle_free: (a: number, b: number) => void;
    readonly evaluate_thermowell_wasm: (a: any) => [number, number, number];
    readonly evaluate_weld_fatigue_wasm: (a: any) => [number, number, number];
    readonly extrapolate_hotspot_wasm: (a: any) => [number, number, number];
    readonly generate_tee_shell_mesh_wasm: (a: any) => [number, number, number];
    readonly linearize_stress_wasm: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => [number, number, number];
    readonly run_acoustic_tmm_wasm: (a: any) => [number, number, number];
    readonly run_api618_speed_sweep_wasm: (a: any) => [number, number, number];
    readonly run_bolted_flange_contact_wasm: (a: any) => [number, number, number];
    readonly run_branched_acoustic_network_wasm: (a: any) => [number, number, number];
    readonly run_branched_surge_network_wasm: (a: any) => [number, number, number];
    readonly run_contact_bolt_mpc_wasm: (a: number, b: number, c: number, d: number, e: any) => [number, number, number];
    readonly run_iec60534_spectrum_wasm: (a: any) => [number, number, number];
    readonly run_j2_plasticity_wasm: (a: number, b: number, c: number, d: number, e: any) => [number, number, number];
    readonly run_linear_static_wasm: (a: number, b: number, c: number, d: number, e: any) => [number, number, number];
    readonly run_modal_harmonic_wasm: (a: number, b: number, c: number, d: number, e: any) => [number, number, number];
    readonly run_modal_transient_wasm: (a: any) => [number, number, number];
    readonly run_modal_wasm: (a: number, b: number, c: number, d: number, e: any) => [number, number, number];
    readonly run_nonlinear_pipe_stress_wasm: (a: any) => [number, number, number];
    readonly run_physical_pipe_member_candidate_wasm: (a: any) => [number, number, number];
    readonly run_pipe_beam_modal_wasm: (a: any) => [number, number, number];
    readonly run_pipe_exact_constraint_candidate_wasm: (a: any) => [number, number, number];
    readonly run_pipe_shoe_liftoff_wasm: (a: any) => [number, number, number];
    readonly run_psd_fatigue_wasm: (a: any) => [number, number, number];
    readonly run_shell_modal_band_wasm: (a: any) => [number, number, number];
    readonly run_shell_modal_wasm: (a: any) => [number, number, number];
    readonly run_shell_static_wasm: (a: any) => [number, number, number];
    readonly run_tee_aiv_3d_psd_wasm: (a: any) => [number, number, number];
    readonly run_tee_pressure_submodel_wasm: (a: any) => [number, number, number];
    readonly run_thermal_wasm: (a: number, b: number, c: number, d: number, e: any) => [number, number, number];
    readonly run_thick_cylinder_limit_load_wasm: (a: any) => [number, number, number];
    readonly run_water_hammer_moc_wasm: (a: any) => [number, number, number];
    readonly slice_mesh_wasm: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => [number, number, number];
    readonly synthesize_compressor_harmonics_wasm: (a: any) => [number, number, number];
    readonly wasmharmonichandle_summary: (a: number) => [number, number, number];
    readonly wasmharmonichandle_take_peak_displacements: (a: number) => any;
    readonly wasmharmonichandle_take_peak_von_mises: (a: number) => any;
    readonly wasmmodalhandle_summary: (a: number) => [number, number, number];
    readonly wasmmodalhandle_take_mode_shapes: (a: number) => any;
    readonly wasmplasticityhandle_summary: (a: number) => [number, number, number];
    readonly wasmplasticityhandle_take_displacements: (a: number) => any;
    readonly wasmplasticityhandle_take_peeq: (a: number) => any;
    readonly wasmplasticityhandle_take_triaxiality: (a: number) => any;
    readonly wasmplasticityhandle_take_von_mises: (a: number) => any;
    readonly wasmshellmodalhandle_summary: (a: number) => [number, number, number];
    readonly wasmshellmodalhandle_take_mode_shapes: (a: number) => any;
    readonly wasmslicehandle_cut_area_m2: (a: number) => number;
    readonly wasmslicehandle_max_scalar: (a: number) => number;
    readonly wasmslicehandle_min_scalar: (a: number) => number;
    readonly wasmslicehandle_take_base_positions: (a: number) => any;
    readonly wasmslicehandle_take_displacements: (a: number) => any;
    readonly wasmslicehandle_take_scalars: (a: number) => any;
    readonly wasmslicehandle_take_tri_element_ids: (a: number) => any;
    readonly wasmslicehandle_triangle_count: (a: number) => number;
    readonly wasmsolvehandle_summary: (a: number) => [number, number, number];
    readonly wasmsolvehandle_take_displacements: (a: number) => any;
    readonly wasmsolvehandle_take_principals: (a: number) => any;
    readonly wasmsolvehandle_take_safety_factor: (a: number) => any;
    readonly wasmsolvehandle_take_stress_error: (a: number) => any;
    readonly wasmsolvehandle_take_stress_tensor: (a: number) => any;
    readonly wasmsolvehandle_take_tresca: (a: number) => any;
    readonly wasmsolvehandle_take_von_mises: (a: number) => any;
    readonly wasmthermalhandle_summary: (a: number) => [number, number, number];
    readonly wasmthermalhandle_take_flux_magnitudes: (a: number) => any;
    readonly wasmthermalhandle_take_flux_vectors: (a: number) => any;
    readonly wasmthermalhandle_take_temperatures_f32: (a: number) => any;
    readonly wasmthermalhandle_take_temperatures_f64: (a: number) => any;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
