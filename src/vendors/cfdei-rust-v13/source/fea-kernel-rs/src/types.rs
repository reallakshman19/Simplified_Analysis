use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ElementType {
    Tet4,
    Tet10,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
pub struct MaterialProps {
    pub youngs_modulus_pa: f64,
    pub poissons_ratio: f64,
    pub density_kg_m3: f64,
    pub yield_strength_pa: f64,
    /// Optional knockdown multiplier (e.g. 0.60 for FDM printed parts along Z)
    pub strength_knockdown: Option<f64>,
}

/// Nodal boundary condition supporting full fixation, arbitrary-normal sliding/cylindrical
/// constraints, prescribed non-zero displacements, and elastic foundations.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum BoundaryConstraint {
    /// Fix u_x = u_y = u_z = 0 on all listed nodes
    Fixed { node_indices: Vec<u32> },
    /// Fix displacement strictly along an arbitrary unit normal `normal` per node,
    /// leaving tangential motion 100% free (exact rotated local CSYS).
    SlidingPlane {
        node_indices: Vec<u32>,
        normal: [f64; 3],
    },
    /// Cylindrical/curved bore or pin support: constrains radial normal computed from each node's
    /// position relative to `(axis_origin, axis_dir)` (optionally also fixing axial/tangential motion).
    CylindricalSupport {
        node_indices: Vec<u32>,
        axis_origin: [f64; 3],
        axis_dir: [f64; 3],
        fix_axial: bool,
        fix_tangential: bool,
    },
    /// Prescribed displacement along an arbitrary unit direction (or global axis)
    PrescribedDisplacement {
        node_indices: Vec<u32>,
        direction: [f64; 3],
        value_m: f64,
    },
    /// Distributed elastic spring foundation (N/m^3) integrated consistently over Tri3/Tri6 faces
    ElasticFoundation {
        surface_tris: Vec<u32>,
        nodes_per_tri: usize, // 3 or 6
        stiffness_n_m3: f64,
    },
}

/// Consistent boundary and body loads.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SurfaceOrBodyLoad {
    /// Uniform pressure (Pa; positive acts inward along -normal) integrated via Tri3/Tri6 Gauss quadrature
    Pressure {
        surface_tris: Vec<u32>,
        nodes_per_tri: usize, // 3 or 6
        pressure_pa: f64,
    },
    /// Total force vector (N) distributed as uniform traction t = F / Area over curved Tri3/Tri6 faces
    TotalFaceForce {
        surface_tris: Vec<u32>,
        nodes_per_tri: usize, // 3 or 6
        force_n: [f64; 3],
    },
    /// Uniform gravity / inertial acceleration (m/s^2) integrated consistently over volume
    Gravity { acceleration_m_s2: [f64; 3] },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ThermalLoadField {
    /// Coefficient of thermal expansion alpha (1/K), e.g. 23.1e-6 for 6061-T6 Al
    pub thermal_expansion_coeff: f64,
    /// Stress-free reference temperature (same unit as nodal_temperatures)
    pub reference_temp: f64,
    /// Per-node temperature array (len = node_count) from solve_steady_thermal
    pub nodal_temperatures: Vec<f64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SolveConfig {
    pub element_type: ElementType,
    pub material: MaterialProps,
    pub constraints: Vec<BoundaryConstraint>,
    pub loads: Vec<SurfaceOrBodyLoad>,
    /// Optional one-way coupled thermal load field
    #[serde(default)]
    pub thermal_field: Option<ThermalLoadField>,
    /// Optional thread count override (0 = auto)
    pub num_threads: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct EquilibriumAudit {
    pub total_applied_force_n: [f64; 3],
    pub total_reaction_force_n: [f64; 3],
    pub force_balance_rel_error: f64,
    pub total_applied_moment_nm: [f64; 3],
    pub total_reaction_moment_nm: [f64; 3],
    pub moment_balance_rel_error: f64,
    pub max_stress_discontinuity_pa: f64,
    pub mean_stress_discontinuity_ratio: f64,
}

/// Full engineering output payload (downcast to f32 for direct GPU buffer upload, with f64 summary).
#[derive(Debug, Clone)]
pub struct SolveOutput {
    pub dof_count: usize,
    pub nnz_lower: usize,
    pub solve_time_ms: f64,
    /// Nodal displacements [ux, uy, uz, ...] in meters (len = node_count * 3)
    pub nodal_disp_f32: Vec<f32>,
    /// Nodal-averaged 6-component Cauchy stress [sxx, syy, szz, txy, tyz, tzx, ...] in Pa (len = node_count * 6)
    pub nodal_stress_tensor_f32: Vec<f32>,
    /// Nodal principal stresses [s1, s2, s3, ...] sorted s1 >= s2 >= s3 in Pa (len = node_count * 3)
    pub nodal_principals_f32: Vec<f32>,
    /// Nodal Von Mises stress in Pa (len = node_count)
    pub nodal_von_mises_f32: Vec<f32>,
    /// Nodal Tresca stress (s1 - s3) in Pa (len = node_count)
    pub nodal_tresca_f32: Vec<f32>,
    /// Nodal Safety Factor against effective yield (len = node_count)
    pub nodal_safety_factor_f32: Vec<f32>,
    /// RMS unaveraged-vs-averaged stress jump per node in Pa (mesh refinement error indicator)
    pub nodal_stress_error_f32: Vec<f32>,
    pub max_displacement_m: f64,
    pub max_von_mises_pa: f64,
    pub max_principal_pa: f64,
    pub min_principal_pa: f64,
    pub min_safety_factor: f64,
    pub audit: EquilibriumAudit,
}
