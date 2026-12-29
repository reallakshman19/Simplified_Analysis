/* @ts-self-types="./fea_kernel_rs.d.ts" */

export class WasmHarmonicHandle {
    static __wrap(ptr) {
        const obj = Object.create(WasmHarmonicHandle.prototype);
        obj.__wbg_ptr = ptr;
        WasmHarmonicHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmHarmonicHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmharmonichandle_free(ptr, 0);
    }
    /**
     * @returns {any}
     */
    summary() {
        const ret = wasm.wasmharmonichandle_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {Float32Array}
     */
    take_peak_displacements() {
        const ret = wasm.wasmharmonichandle_take_peak_displacements(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_peak_von_mises() {
        const ret = wasm.wasmharmonichandle_take_peak_von_mises(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmHarmonicHandle.prototype[Symbol.dispose] = WasmHarmonicHandle.prototype.free;

export class WasmModalHandle {
    static __wrap(ptr) {
        const obj = Object.create(WasmModalHandle.prototype);
        obj.__wbg_ptr = ptr;
        WasmModalHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmModalHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmodalhandle_free(ptr, 0);
    }
    /**
     * @returns {any}
     */
    summary() {
        const ret = wasm.wasmmodalhandle_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {Float32Array}
     */
    take_mode_shapes() {
        const ret = wasm.wasmmodalhandle_take_mode_shapes(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmModalHandle.prototype[Symbol.dispose] = WasmModalHandle.prototype.free;

export class WasmPlasticityHandle {
    static __wrap(ptr) {
        const obj = Object.create(WasmPlasticityHandle.prototype);
        obj.__wbg_ptr = ptr;
        WasmPlasticityHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmPlasticityHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmplasticityhandle_free(ptr, 0);
    }
    /**
     * @returns {any}
     */
    summary() {
        const ret = wasm.wasmplasticityhandle_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {Float32Array}
     */
    take_displacements() {
        const ret = wasm.wasmplasticityhandle_take_displacements(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_peeq() {
        const ret = wasm.wasmplasticityhandle_take_peeq(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_triaxiality() {
        const ret = wasm.wasmplasticityhandle_take_triaxiality(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_von_mises() {
        const ret = wasm.wasmplasticityhandle_take_von_mises(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmPlasticityHandle.prototype[Symbol.dispose] = WasmPlasticityHandle.prototype.free;

export class WasmShellModalHandle {
    static __wrap(ptr) {
        const obj = Object.create(WasmShellModalHandle.prototype);
        obj.__wbg_ptr = ptr;
        WasmShellModalHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmShellModalHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmshellmodalhandle_free(ptr, 0);
    }
    /**
     * @returns {any}
     */
    summary() {
        const ret = wasm.wasmshellmodalhandle_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {Float32Array}
     */
    take_mode_shapes() {
        const ret = wasm.wasmshellmodalhandle_take_mode_shapes(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmShellModalHandle.prototype[Symbol.dispose] = WasmShellModalHandle.prototype.free;

export class WasmSliceHandle {
    static __wrap(ptr) {
        const obj = Object.create(WasmSliceHandle.prototype);
        obj.__wbg_ptr = ptr;
        WasmSliceHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSliceHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmslicehandle_free(ptr, 0);
    }
    /**
     * @returns {number}
     */
    cut_area_m2() {
        const ret = wasm.wasmslicehandle_cut_area_m2(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    max_scalar() {
        const ret = wasm.wasmslicehandle_max_scalar(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    min_scalar() {
        const ret = wasm.wasmslicehandle_min_scalar(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_base_positions() {
        const ret = wasm.wasmslicehandle_take_base_positions(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_displacements() {
        const ret = wasm.wasmslicehandle_take_displacements(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_scalars() {
        const ret = wasm.wasmslicehandle_take_scalars(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    take_tri_element_ids() {
        const ret = wasm.wasmslicehandle_take_tri_element_ids(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    triangle_count() {
        const ret = wasm.wasmslicehandle_triangle_count(this.__wbg_ptr);
        return ret >>> 0;
    }
}
if (Symbol.dispose) WasmSliceHandle.prototype[Symbol.dispose] = WasmSliceHandle.prototype.free;

export class WasmSolveHandle {
    static __wrap(ptr) {
        const obj = Object.create(WasmSolveHandle.prototype);
        obj.__wbg_ptr = ptr;
        WasmSolveHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSolveHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsolvehandle_free(ptr, 0);
    }
    /**
     * @returns {any}
     */
    summary() {
        const ret = wasm.wasmsolvehandle_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {Float32Array}
     */
    take_displacements() {
        const ret = wasm.wasmsolvehandle_take_displacements(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_principals() {
        const ret = wasm.wasmsolvehandle_take_principals(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_safety_factor() {
        const ret = wasm.wasmsolvehandle_take_safety_factor(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_stress_error() {
        const ret = wasm.wasmsolvehandle_take_stress_error(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_stress_tensor() {
        const ret = wasm.wasmsolvehandle_take_stress_tensor(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_tresca() {
        const ret = wasm.wasmsolvehandle_take_tresca(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_von_mises() {
        const ret = wasm.wasmsolvehandle_take_von_mises(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmSolveHandle.prototype[Symbol.dispose] = WasmSolveHandle.prototype.free;

export class WasmThermalHandle {
    static __wrap(ptr) {
        const obj = Object.create(WasmThermalHandle.prototype);
        obj.__wbg_ptr = ptr;
        WasmThermalHandleFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmThermalHandleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmthermalhandle_free(ptr, 0);
    }
    /**
     * @returns {any}
     */
    summary() {
        const ret = wasm.wasmthermalhandle_summary(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * @returns {Float32Array}
     */
    take_flux_magnitudes() {
        const ret = wasm.wasmthermalhandle_take_flux_magnitudes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_flux_vectors() {
        const ret = wasm.wasmthermalhandle_take_flux_vectors(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    take_temperatures_f32() {
        const ret = wasm.wasmthermalhandle_take_temperatures_f32(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    take_temperatures_f64() {
        const ret = wasm.wasmthermalhandle_take_temperatures_f64(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmThermalHandle.prototype[Symbol.dispose] = WasmThermalHandle.prototype.free;

/**
 * @param {any} config_js
 * @returns {any}
 */
export function evaluate_thermowell_wasm(config_js) {
    const ret = wasm.evaluate_thermowell_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function evaluate_weld_fatigue_wasm(config_js) {
    const ret = wasm.evaluate_weld_fatigue_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function extrapolate_hotspot_wasm(config_js) {
    const ret = wasm.extrapolate_hotspot_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function generate_tee_shell_mesh_wasm(config_js) {
    const ret = wasm.generate_tee_shell_mesh_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {Float64Array | number[]} coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {boolean} is_tet10
 * @param {Float32Array | number[]} stress_tensor_f32
 * @param {number} ax
 * @param {number} ay
 * @param {number} az
 * @param {number} bx
 * @param {number} by
 * @param {number} bz
 * @param {number} num_samples
 * @returns {any}
 */
export function linearize_stress_wasm(coords_f64, elem_conn_u32, is_tet10, stress_tensor_f32, ax, ay, az, bx, by, bz, num_samples) {
    const val4 = +is_tet10;
    const val5 = +ax;
    const val6 = +ay;
    const val7 = +az;
    const val8 = +bx;
    const val9 = +by;
    const val10 = +bz;
    const val11 = +num_samples;
    let ptr0, len0, ptr1, len1, ptr2, len2;
    try {
        ptr0 = passArrayF64ToWasm0(coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
        ptr2 = passArrayF32ToWasm0(stress_tensor_f32, wasm.__wbindgen_malloc);
        len2 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.linearize_stress_wasm(ptr0, len0, ptr1, len1, val4, ptr2, len2, val5, val6, val7, val8, val9, val10, val11);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_acoustic_tmm_wasm(config_js) {
    const ret = wasm.run_acoustic_tmm_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_api618_speed_sweep_wasm(config_js) {
    const ret = wasm.run_api618_speed_sweep_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_bolted_flange_contact_wasm(config_js) {
    const ret = wasm.run_bolted_flange_contact_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_branched_acoustic_network_wasm(config_js) {
    const ret = wasm.run_branched_acoustic_network_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_branched_surge_network_wasm(config_js) {
    const ret = wasm.run_branched_surge_network_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {Float64Array | number[]} node_coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {any} config_js
 * @returns {any}
 */
export function run_contact_bolt_mpc_wasm(node_coords_f64, elem_conn_u32, config_js) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF64ToWasm0(node_coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.run_contact_bolt_mpc_wasm(ptr0, len0, ptr1, len1, config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_iec60534_spectrum_wasm(config_js) {
    const ret = wasm.run_iec60534_spectrum_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {Float64Array | number[]} node_coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {any} config_js
 * @returns {WasmPlasticityHandle}
 */
export function run_j2_plasticity_wasm(node_coords_f64, elem_conn_u32, config_js) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF64ToWasm0(node_coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.run_j2_plasticity_wasm(ptr0, len0, ptr1, len1, config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmPlasticityHandle.__wrap(ret[0]);
}

/**
 * @param {Float64Array | number[]} node_coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {any} config_js
 * @returns {WasmSolveHandle}
 */
export function run_linear_static_wasm(node_coords_f64, elem_conn_u32, config_js) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF64ToWasm0(node_coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.run_linear_static_wasm(ptr0, len0, ptr1, len1, config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmSolveHandle.__wrap(ret[0]);
}

/**
 * @param {Float64Array | number[]} node_coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {any} config_js
 * @returns {WasmHarmonicHandle}
 */
export function run_modal_harmonic_wasm(node_coords_f64, elem_conn_u32, config_js) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF64ToWasm0(node_coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.run_modal_harmonic_wasm(ptr0, len0, ptr1, len1, config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmHarmonicHandle.__wrap(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_modal_transient_wasm(config_js) {
    const ret = wasm.run_modal_transient_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {Float64Array | number[]} node_coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {any} config_js
 * @returns {WasmModalHandle}
 */
export function run_modal_wasm(node_coords_f64, elem_conn_u32, config_js) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF64ToWasm0(node_coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.run_modal_wasm(ptr0, len0, ptr1, len1, config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmModalHandle.__wrap(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_nonlinear_pipe_stress_wasm(config_js) {
    const ret = wasm.run_nonlinear_pipe_stress_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_physical_pipe_member_candidate_wasm(config_js) {
    const ret = wasm.run_physical_pipe_member_candidate_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_pipe_beam_modal_wasm(config_js) {
    const ret = wasm.run_pipe_beam_modal_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_pipe_exact_constraint_candidate_wasm(config_js) {
    const ret = wasm.run_pipe_exact_constraint_candidate_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_pipe_shoe_liftoff_wasm(config_js) {
    const ret = wasm.run_pipe_shoe_liftoff_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_psd_fatigue_wasm(config_js) {
    const ret = wasm.run_psd_fatigue_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {WasmShellModalHandle}
 */
export function run_shell_modal_band_wasm(config_js) {
    const ret = wasm.run_shell_modal_band_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmShellModalHandle.__wrap(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {WasmShellModalHandle}
 */
export function run_shell_modal_wasm(config_js) {
    const ret = wasm.run_shell_modal_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmShellModalHandle.__wrap(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_shell_static_wasm(config_js) {
    const ret = wasm.run_shell_static_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_tee_aiv_3d_psd_wasm(config_js) {
    const ret = wasm.run_tee_aiv_3d_psd_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} req_js
 * @returns {any}
 */
export function run_tee_pressure_submodel_wasm(req_js) {
    const ret = wasm.run_tee_pressure_submodel_wasm(req_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {Float64Array | number[]} node_coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {any} config_js
 * @returns {WasmThermalHandle}
 */
export function run_thermal_wasm(node_coords_f64, elem_conn_u32, config_js) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF64ToWasm0(node_coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.run_thermal_wasm(ptr0, len0, ptr1, len1, config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmThermalHandle.__wrap(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_thick_cylinder_limit_load_wasm(config_js) {
    const ret = wasm.run_thick_cylinder_limit_load_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function run_water_hammer_moc_wasm(config_js) {
    const ret = wasm.run_water_hammer_moc_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {Float64Array | number[]} coords_f64
 * @param {Uint32Array | number[]} elem_conn_u32
 * @param {boolean} is_tet10
 * @param {Float32Array | number[]} disp_f32
 * @param {Float32Array | number[]} scalars_f32
 * @param {number} nx
 * @param {number} ny
 * @param {number} nz
 * @param {number} offset
 * @returns {WasmSliceHandle}
 */
export function slice_mesh_wasm(coords_f64, elem_conn_u32, is_tet10, disp_f32, scalars_f32, nx, ny, nz, offset) {
    const val5 = +is_tet10;
    const val6 = +nx;
    const val7 = +ny;
    const val8 = +nz;
    const val9 = +offset;
    let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
    try {
        ptr0 = passArrayF64ToWasm0(coords_f64, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArray32ToWasm0(elem_conn_u32, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
        ptr2 = passArrayF32ToWasm0(disp_f32, wasm.__wbindgen_malloc);
        len2 = WASM_VECTOR_LEN;
        ptr3 = passArrayF32ToWasm0(scalars_f32, wasm.__wbindgen_malloc);
        len3 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
        if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.slice_mesh_wasm(ptr0, len0, ptr1, len1, val5, ptr2, len2, ptr3, len3, val6, val7, val8, val9);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return WasmSliceHandle.__wrap(ret[0]);
}

/**
 * @param {any} config_js
 * @returns {any}
 */
export function synthesize_compressor_harmonics_wasm(config_js) {
    const ret = wasm.synthesize_compressor_harmonics_wasm(config_js);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_562e9416b3d784fb: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_Number_de2ab425d9b8b3e8: function(arg0) {
            const ret = Number(arg0);
            return ret;
        },
        __wbg_String_8564e559799eccda: function(arg0, arg1) {
            const ret = String(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_bigint_get_as_i64_72b11ef758a09f43: function(arg0, arg1) {
            const v = arg1;
            const ret = typeof(v) === 'bigint' ? v : undefined;
            getDataViewMemory0().setBigInt64((arg0 >>> 0) + 8 * 1, isLikeNone(ret) ? BigInt(0) : ret, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, !isLikeNone(ret), true);
        },
        __wbg___wbindgen_boolean_get_7ad5fa40acd34b97: function(arg0) {
            const v = arg0;
            const ret = typeof(v) === 'boolean' ? v : undefined;
            return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
        },
        __wbg___wbindgen_debug_string_dc1dadd35b3e7e2d: function(arg0, arg1) {
            const ret = debugString(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_in_7762ce0ce674c936: function(arg0, arg1) {
            const ret = arg0 in arg1;
            return ret;
        },
        __wbg___wbindgen_is_bigint_aa73974e4ecf1816: function(arg0) {
            const ret = typeof(arg0) === 'bigint';
            return ret;
        },
        __wbg___wbindgen_is_function_4c000aa02c8b9599: function(arg0) {
            const ret = typeof(arg0) === 'function';
            return ret;
        },
        __wbg___wbindgen_is_object_4d0b3e7add4a4675: function(arg0) {
            const val = arg0;
            const ret = typeof(val) === 'object' && val !== null;
            return ret;
        },
        __wbg___wbindgen_is_string_025f5a7e962c86ed: function(arg0) {
            const ret = typeof(arg0) === 'string';
            return ret;
        },
        __wbg___wbindgen_is_undefined_d7900680c4b516fa: function(arg0) {
            const ret = arg0 === undefined;
            return ret;
        },
        __wbg___wbindgen_jsval_eq_a6eb8430514a3851: function(arg0, arg1) {
            const ret = arg0 === arg1;
            return ret;
        },
        __wbg___wbindgen_jsval_loose_eq_922a1281bffd8150: function(arg0, arg1) {
            const ret = arg0 == arg1;
            return ret;
        },
        __wbg___wbindgen_number_get_b43464d9a51bf96f: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'number' ? obj : undefined;
            getDataViewMemory0().setFloat64((arg0 >>> 0) + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, !isLikeNone(ret), true);
        },
        __wbg___wbindgen_string_get_79aced79d7fa0b56: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'string' ? obj : undefined;
            var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            var len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_throw_a69a1cfc42edeaa0: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_call_b2e2ed489b729391: function() { return handleError(function (arg0, arg1) {
            const ret = arg0.call(arg1);
            return ret;
        }, arguments); },
        __wbg_done_41e55af55bb94b06: function(arg0) {
            const ret = arg0.done;
            return ret;
        },
        __wbg_entries_a31dffc9f67b64e3: function(arg0) {
            const ret = Object.entries(arg0);
            return ret;
        },
        __wbg_get_36ef201c5738bd16: function() { return handleError(function (arg0, arg1) {
            const ret = Reflect.get(arg0, arg1);
            return ret;
        }, arguments); },
        __wbg_get_7fc740d84c515190: function(arg0, arg1) {
            const ret = arg0[arg1 >>> 0];
            return ret;
        },
        __wbg_get_unchecked_d336d9096ad9175f: function(arg0, arg1) {
            const ret = arg0[arg1 >>> 0];
            return ret;
        },
        __wbg_get_with_ref_key_fc601247060b7204: function(arg0, arg1) {
            const ret = arg0[arg1];
            return ret;
        },
        __wbg_instanceof_ArrayBuffer_b34c238bb3272da7: function(arg0) {
            let result;
            try {
                result = arg0 instanceof ArrayBuffer;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_instanceof_Map_20b28558888621cc: function(arg0) {
            let result;
            try {
                result = arg0 instanceof Map;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_instanceof_Uint8Array_0ac50cdf1cf32205: function(arg0) {
            let result;
            try {
                result = arg0 instanceof Uint8Array;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_isArray_8492a18557f65e14: function(arg0) {
            const ret = Array.isArray(arg0);
            return ret;
        },
        __wbg_isSafeInteger_0c415db762494101: function(arg0) {
            const ret = Number.isSafeInteger(arg0);
            return ret;
        },
        __wbg_iterator_6affe24e895f4d1e: function() {
            const ret = Symbol.iterator;
            return ret;
        },
        __wbg_length_b759258cbcb7eee4: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_length_f910e4387e9c59ad: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_new_47440762304a86e7: function(arg0) {
            const ret = new Uint8Array(arg0);
            return ret;
        },
        __wbg_new_6c8302ee24a11b7b: function() {
            const ret = new Object();
            return ret;
        },
        __wbg_new_faf1c9a2329cf89c: function() {
            const ret = new Array();
            return ret;
        },
        __wbg_new_from_slice_49c14fa4138cb2dc: function(arg0, arg1) {
            const ret = new Uint32Array(getArrayU32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_4bd4024164ba6f8a: function(arg0, arg1) {
            const ret = new Float64Array(getArrayF64FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_583ed92f9846c7db: function(arg0, arg1) {
            const ret = new Float32Array(getArrayF32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_next_1cc2e4027cf9472d: function() { return handleError(function (arg0) {
            const ret = arg0.next();
            return ret;
        }, arguments); },
        __wbg_next_a8b66715790d7b74: function(arg0) {
            const ret = arg0.next;
            return ret;
        },
        __wbg_prototypesetcall_bbd428f999d16198: function(arg0, arg1, arg2) {
            Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), arg2);
        },
        __wbg_set_7bc5962bc5c5e39a: function(arg0, arg1, arg2) {
            arg0[arg1 >>> 0] = arg2;
        },
        __wbg_set_e4b9a833d288759a: function(arg0, arg1, arg2) {
            arg0[arg1] = arg2;
        },
        __wbg_value_0cfd08ada53ba480: function(arg0) {
            const ret = arg0.value;
            return ret;
        },
        __wbindgen_generic_0000000000000001: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_generic_0000000000000002: function(arg0) {
            // Cast intrinsic for `I64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_generic_0000000000000003: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_generic_0000000000000004: function(arg0) {
            // Cast intrinsic for `U64 -> Externref`.
            const ret = BigInt.asUintN(64, arg0);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./fea_kernel_rs_bg.js": import0,
    };
}

const WasmHarmonicHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmharmonichandle_free(ptr, 1));
const WasmModalHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmodalhandle_free(ptr, 1));
const WasmPlasticityHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmplasticityhandle_free(ptr, 1));
const WasmShellModalHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmshellmodalhandle_free(ptr, 1));
const WasmSliceHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmslicehandle_free(ptr, 1));
const WasmSolveHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsolvehandle_free(ptr, 1));
const WasmThermalHandleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmthermalhandle_free(ptr, 1));

function addToExternrefTable0(obj) {
    const idx = wasm.__externref_table_alloc();
    wasm.__wbindgen_externrefs.set(idx, obj);
    return idx;
}

function debugString(val) {
    switch (typeof val) {
        // primitive types
        case 'number':
        case 'boolean':
        case 'undefined':
        return `${val}`;
        case 'string':
        return JSON.stringify(val);
        case 'bigint':
        return `${val}n`;
        case 'symbol':
        return val.description !== undefined
            ? `Symbol(${val.description})`
            : 'Symbol';
        case 'function':
        return typeof val.name === 'string' && val.name !== ''
            ? `Function(${val.name})`
            : 'Function';
        case 'object': {
            if (val === null) {
                return 'null';
            }
            // objects
            if (Array.isArray(val)) {
                return '[' + Array.from(val, debugString).join(', ') + ']';
            }
            // errors
            if (val instanceof Error) {
                return `${val.name}: ${val.message}\n${val.stack}`;
            }

            const toStringOutput = toString.call(val);
            // Test for built-in
            const className = /\[object ([^\]]+)\]/.exec(toStringOutput)?.[1];

            // Failed to match the standard '[object ClassName]'
            if (className === undefined) {
                return toStringOutput;
            }
            if (className === 'Object') {
                // we're a user defined class or Object
                // JSON.stringify avoids problems with cycles, and is generally much
                // easier than looping through ownProperties of `val`.
                try {
                    return 'Object(' + JSON.stringify(val) + ')';
                } catch (_) {
                    return 'Object';
                }
            }
            // TODO we could test for more things here, like `Set`s and `Map`s.
            return className;
        }
        // Per MDN: 'This list of values is exhaustive.'
        // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof#description
    }
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayF64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    if (len <= 12) {
        const mem = getUint8ArrayMemory0();
        const end = ptr + len;
        let str = '';
        let i = ptr;
        for (; i + 4 <= end; i += 4) {
            const a = mem[i], b = mem[i + 1], c = mem[i + 2], d = mem[i + 3];
            if ((a | b | c | d) > 0x7F) break;
            str += String.fromCharCode(a, b, c, d);
        }
        for (; i < end; i++) {
            if (mem[i] > 0x7F) break;
            str += String.fromCharCode(mem[i]);
        }
        if (i === end) return str;
    }
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        const idx = addToExternrefTable0(e);
        wasm.__wbindgen_exn_store(idx);
        return null;
    }
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passArray32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getUint32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getFloat32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedFloat64ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('fea_kernel_rs_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
