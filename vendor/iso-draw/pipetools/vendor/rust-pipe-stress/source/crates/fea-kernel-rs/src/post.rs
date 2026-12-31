use crate::frames::{cross3, dot3, norm3, normalize3};
use crate::stress::{principal_stresses, von_mises_from_tensor};
use crate::types::ElementType;
use serde::Serialize;

const TET10_SUBTETS: [[usize; 4]; 8] = [
    [0, 4, 6, 7],
    [4, 1, 5, 9],
    [6, 5, 2, 8],
    [7, 9, 8, 3],
    [4, 5, 9, 8],
    [4, 9, 7, 8],
    [4, 7, 6, 8],
    [4, 6, 5, 8],
];

#[derive(Debug, Clone)]
pub struct VolumetricSliceOutput {
    pub base_positions_f32: Vec<f32>,
    pub displacements_f32: Vec<f32>,
    pub scalars_f32: Vec<f32>,
    pub tri_element_ids: Vec<u32>,
    pub triangle_count: usize,
    pub cut_area_m2: f64,
    pub min_scalar: f64,
    pub max_scalar: f64,
}

#[derive(Debug, Clone, Copy)]
struct CutVertex {
    pos: [f64; 3],
    disp: [f64; 3],
    scalar: f64,
}

#[inline]
fn lerp_cut_vertex(
    coords: &[f64],
    disp_f32: &[f32],
    scalars_f32: &[f32],
    na: usize,
    nb: usize,
    t: f64,
) -> CutVertex {
    let a3 = na * 3;
    let b3 = nb * 3;
    let u = 1.0 - t;
    CutVertex {
        pos: [
            u * coords[a3] + t * coords[b3],
            u * coords[a3 + 1] + t * coords[b3 + 1],
            u * coords[a3 + 2] + t * coords[b3 + 2],
        ],
        disp: [
            u * disp_f32[a3] as f64 + t * disp_f32[b3] as f64,
            u * disp_f32[a3 + 1] as f64 + t * disp_f32[b3 + 1] as f64,
            u * disp_f32[a3 + 2] as f64 + t * disp_f32[b3 + 2] as f64,
        ],
        scalar: u * scalars_f32[na] as f64 + t * scalars_f32[nb] as f64,
    }
}

fn push_oriented_tri(
    v0: CutVertex,
    mut v1: CutVertex,
    mut v2: CutVertex,
    outward_normal: [f64; 3],
    elem_id: u32,
    out: &mut VolumetricSliceOutput,
) {
    let e1 = [v1.pos[0] - v0.pos[0], v1.pos[1] - v0.pos[1], v1.pos[2] - v0.pos[2]];
    let e2 = [v2.pos[0] - v0.pos[0], v2.pos[1] - v0.pos[1], v2.pos[2] - v0.pos[2]];
    let n = cross3(e1, e2);
    let area2 = norm3(n);
    if area2 <= 1e-20 {
        return;
    }
    if dot3(n, outward_normal) < 0.0 {
        std::mem::swap(&mut v1, &mut v2);
    }

    for v in [v0, v1, v2] {
        out.base_positions_f32.push(v.pos[0] as f32);
        out.base_positions_f32.push(v.pos[1] as f32);
        out.base_positions_f32.push(v.pos[2] as f32);
        out.displacements_f32.push(v.disp[0] as f32);
        out.displacements_f32.push(v.disp[1] as f32);
        out.displacements_f32.push(v.disp[2] as f32);
        out.scalars_f32.push(v.scalar as f32);
        if v.scalar < out.min_scalar {
            out.min_scalar = v.scalar;
        }
        if v.scalar > out.max_scalar {
            out.max_scalar = v.scalar;
        }
    }
    out.tri_element_ids.push(elem_id);
    out.triangle_count += 1;
    out.cut_area_m2 += 0.5 * area2;
}

fn slice_linear_tet(
    tet: [usize; 4],
    elem_id: u32,
    coords: &[f64],
    disp_f32: &[f32],
    scalars_f32: &[f32],
    plane_normal: [f64; 3],
    plane_offset: f64,
    out: &mut VolumetricSliceOutput,
) {
    let mut dist = [0.0f64; 4];
    let mut neg = [0usize; 4];
    let mut pos = [0usize; 4];
    let mut n_neg = 0usize;
    let mut n_pos = 0usize;

    for i in 0..4 {
        let p3 = tet[i] * 3;
        let d = coords[p3] * plane_normal[0]
            + coords[p3 + 1] * plane_normal[1]
            + coords[p3 + 2] * plane_normal[2]
            - plane_offset;
        dist[i] = d;
        if d < 0.0 {
            neg[n_neg] = i;
            n_neg += 1;
        } else {
            pos[n_pos] = i;
            n_pos += 1;
        }
    }

    if n_neg == 0 || n_pos == 0 {
        return;
    }

    let outward = [-plane_normal[0], -plane_normal[1], -plane_normal[2]];

    let edge_cut = |ia: usize, ib: usize| -> CutVertex {
        let da = dist[ia];
        let db = dist[ib];
        let denom = da - db;
        let t = if denom.abs() > 1e-24 {
            (da / denom).clamp(0.0, 1.0)
        } else {
            0.5
        };
        lerp_cut_vertex(coords, disp_f32, scalars_f32, tet[ia], tet[ib], t)
    };

    if n_neg == 1 || n_pos == 1 {
        let (lone, others) = if n_neg == 1 {
            (neg[0], [pos[0], pos[1], pos[2]])
        } else {
            (pos[0], [neg[0], neg[1], neg[2]])
        };
        let q0 = edge_cut(lone, others[0]);
        let q1 = edge_cut(lone, others[1]);
        let q2 = edge_cut(lone, others[2]);
        push_oriented_tri(q0, q1, q2, outward, elem_id, out);
    } else {
        let (a, b) = (neg[0], neg[1]);
        let (c, d) = (pos[0], pos[1]);
        let q0 = edge_cut(a, c);
        let q1 = edge_cut(a, d);
        let q2 = edge_cut(b, d);
        let q3 = edge_cut(b, c);
        push_oriented_tri(q0, q1, q2, outward, elem_id, out);
        push_oriented_tri(q0, q2, q3, outward, elem_id, out);
    }
}

pub fn slice_tet_mesh_by_plane(
    coords: &[f64],
    elem_conn: &[u32],
    elem_type: ElementType,
    nodal_disp_f32: &[f32],
    nodal_scalar_f32: &[f32],
    plane_normal: [f64; 3],
    plane_offset: f64,
) -> Result<VolumetricSliceOutput, String> {
    let n_unit = normalize3(plane_normal)?;
    let stride = match elem_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    if elem_conn.len() % stride != 0 {
        return Err("elem_conn length mismatch in volumetric slicer.".into());
    }

    let mut out = VolumetricSliceOutput {
        base_positions_f32: Vec::new(),
        displacements_f32: Vec::new(),
        scalars_f32: Vec::new(),
        tri_element_ids: Vec::new(),
        triangle_count: 0,
        cut_area_m2: 0.0,
        min_scalar: f64::INFINITY,
        max_scalar: f64::NEG_INFINITY,
    };

    for (elem_idx, elem) in elem_conn.chunks_exact(stride).enumerate() {
        let eid = elem_idx as u32;
        match elem_type {
            ElementType::Tet4 => {
                let tet = [
                    elem[0] as usize,
                    elem[1] as usize,
                    elem[2] as usize,
                    elem[3] as usize,
                ];
                slice_linear_tet(tet, eid, coords, nodal_disp_f32, nodal_scalar_f32, n_unit, plane_offset, &mut out);
            }
            ElementType::Tet10 => {
                for sub in &TET10_SUBTETS {
                    let tet = [
                        elem[sub[0]] as usize,
                        elem[sub[1]] as usize,
                        elem[sub[2]] as usize,
                        elem[sub[3]] as usize,
                    ];
                    slice_linear_tet(tet, eid, coords, nodal_disp_f32, nodal_scalar_f32, n_unit, plane_offset, &mut out);
                }
            }
        }
    }

    if out.triangle_count == 0 {
        out.min_scalar = 0.0;
        out.max_scalar = 0.0;
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize)]
pub struct PathSamplePoint {
    pub distance_m: f64,
    pub position: [f64; 3],
    pub inside_solid: bool,
    pub stress_tensor_pa: [f64; 6],
    pub von_mises_pa: f64,
    pub tresca_pa: f64,
    pub principals_pa: [f64; 3],
}

#[derive(Debug, Clone, Serialize)]
pub struct StressLinearizationResult {
    pub point_a: [f64; 3],
    pub point_b: [f64; 3],
    pub thickness_m: f64,
    pub samples: Vec<PathSamplePoint>,
    pub membrane_tensor_pa: [f64; 6],
    pub bending_tensor_pa: [f64; 6],
    pub membrane_von_mises_pa: f64,
    pub membrane_tresca_pa: f64,
    pub bending_von_mises_pa: f64,
    pub membrane_plus_bending_a_von_mises_pa: f64,
    pub membrane_plus_bending_b_von_mises_pa: f64,
    pub peak_a_von_mises_pa: f64,
    pub peak_b_von_mises_pa: f64,
}

fn tet_barycentric(p: [f64; 3], coords: &[f64], v: [usize; 4]) -> Option<[f64; 4]> {
    let p0 = [coords[v[0] * 3], coords[v[0] * 3 + 1], coords[v[0] * 3 + 2]];
    let e1 = [
        coords[v[1] * 3] - p0[0],
        coords[v[1] * 3 + 1] - p0[1],
        coords[v[1] * 3 + 2] - p0[2],
    ];
    let e2 = [
        coords[v[2] * 3] - p0[0],
        coords[v[2] * 3 + 1] - p0[1],
        coords[v[2] * 3 + 2] - p0[2],
    ];
    let e3 = [
        coords[v[3] * 3] - p0[0],
        coords[v[3] * 3 + 1] - p0[1],
        coords[v[3] * 3 + 2] - p0[2],
    ];
    let r = [p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]];

    let c23 = cross3(e2, e3);
    let det = dot3(e1, c23);
    if det.abs() < 1e-24 {
        return None;
    }
    let inv = 1.0 / det;
    let l1 = dot3(r, c23) * inv;
    let l2 = dot3(e1, cross3(r, e3)) * inv;
    let l3 = dot3(e1, cross3(e2, r)) * inv;
    let l0 = 1.0 - l1 - l2 - l3;
    Some([l0, l1, l2, l3])
}

pub fn linearize_stress_along_line(
    coords: &[f64],
    elem_conn: &[u32],
    elem_type: ElementType,
    nodal_stress_tensor_f32: &[f32],
    point_a: [f64; 3],
    point_b: [f64; 3],
    num_samples: usize,
) -> Result<StressLinearizationResult, String> {
    let n_pts = num_samples.max(5);
    let delta = [
        point_b[0] - point_a[0],
        point_b[1] - point_a[1],
        point_b[2] - point_a[2],
    ];
    let thickness = norm3(delta);
    if !thickness.is_finite() || thickness < 1e-9 {
        return Err("Stress Classification Line endpoints A and B must be distinct.".into());
    }

    let stride = match elem_type {
        ElementType::Tet4 => 4,
        ElementType::Tet10 => 10,
    };
    let elem_count = elem_conn.len() / stride;

    let mut aabbs: Vec<([f64; 3], [f64; 3])> = Vec::with_capacity(elem_count);
    for elem in elem_conn.chunks_exact(stride) {
        let mut mn = [f64::INFINITY; 3];
        let mut mx = [f64::NEG_INFINITY; 3];
        for &n in &elem[0..4] {
            let i3 = n as usize * 3;
            for k in 0..3 {
                mn[k] = mn[k].min(coords[i3 + k]);
                mx[k] = mx[k].max(coords[i3 + k]);
            }
        }
        aabbs.push((mn, mx));
    }

    let mut samples = Vec::with_capacity(n_pts);
    let eps = 1e-5;

    for i in 0..n_pts {
        let frac = i as f64 / (n_pts - 1) as f64;
        let pos = [
            point_a[0] + frac * delta[0],
            point_a[1] + frac * delta[1],
            point_a[2] + frac * delta[2],
        ];

        let mut hit_tensor: Option<[f64; 6]> = None;

        for (e, elem) in elem_conn.chunks_exact(stride).enumerate() {
            let (mn, mx) = aabbs[e];
            if pos[0] < mn[0] - eps || pos[0] > mx[0] + eps
                || pos[1] < mn[1] - eps || pos[1] > mx[1] + eps
                || pos[2] < mn[2] - eps || pos[2] > mx[2] + eps
            {
                continue;
            }
            let corners = [
                elem[0] as usize,
                elem[1] as usize,
                elem[2] as usize,
                elem[3] as usize,
            ];
            if let Some(l) = tet_barycentric(pos, coords, corners) {
                if l[0] >= -eps && l[1] >= -eps && l[2] >= -eps && l[3] >= -eps {
                    let mut tensor = [0.0f64; 6];
                    match elem_type {
                        ElementType::Tet4 => {
                            for a in 0..4 {
                                let base = corners[a] * 6;
                                for c in 0..6 {
                                    tensor[c] += l[a] * nodal_stress_tensor_f32[base + c] as f64;
                                }
                            }
                        }
                        ElementType::Tet10 => {
                            let w = [
                                l[0] * (2.0 * l[0] - 1.0),
                                l[1] * (2.0 * l[1] - 1.0),
                                l[2] * (2.0 * l[2] - 1.0),
                                l[3] * (2.0 * l[3] - 1.0),
                                4.0 * l[0] * l[1],
                                4.0 * l[1] * l[2],
                                4.0 * l[2] * l[0],
                                4.0 * l[0] * l[3],
                                4.0 * l[2] * l[3],
                                4.0 * l[1] * l[3],
                            ];
                            for a in 0..10 {
                                let base = elem[a] as usize * 6;
                                for c in 0..6 {
                                    tensor[c] += w[a] * nodal_stress_tensor_f32[base + c] as f64;
                                }
                            }
                        }
                    }
                    hit_tensor = Some(tensor);
                    break;
                }
            }
        }

        let (inside_solid, t_val) = match hit_tensor {
            Some(t) => (true, t),
            None => (false, [0.0; 6]),
        };
        let principals = principal_stresses(t_val);
        samples.push(PathSamplePoint {
            distance_m: frac * thickness,
            position: pos,
            inside_solid,
            stress_tensor_pa: t_val,
            von_mises_pa: von_mises_from_tensor(t_val),
            tresca_pa: principals[0] - principals[2],
            principals_pa: principals,
        });
    }

    let mut membrane = [0.0f64; 6];
    let mut bending = [0.0f64; 6];

    // Exact piecewise-linear integration of sigma(s) and s * sigma(s) over each segment [s_i, s_{i+1}],
    // so linear stress distributions integrate membrane and bending to machine precision for any n_pts.
    for i in 0..(n_pts - 1) {
        let s0 = samples[i].distance_m - 0.5 * thickness;
        let s1 = samples[i + 1].distance_m - 0.5 * thickness;
        let ds = samples[i + 1].distance_m - samples[i].distance_m;
        for c in 0..6 {
            let sig0 = samples[i].stress_tensor_pa[c];
            let sig1 = samples[i + 1].stress_tensor_pa[c];
            membrane[c] += 0.5 * (sig0 + sig1) * ds / thickness;
            let moment = ds * ((2.0 * s0 + s1) * sig0 + (s0 + 2.0 * s1) * sig1) / 6.0;
            bending[c] += moment * (6.0 / (thickness * thickness));
        }
    }

    let mut mb_a = [0.0f64; 6];
    let mut mb_b = [0.0f64; 6];
    let mut peak_a = [0.0f64; 6];
    let mut peak_b = [0.0f64; 6];
    let sig_a = samples[0].stress_tensor_pa;
    let sig_b = samples[n_pts - 1].stress_tensor_pa;

    for c in 0..6 {
        mb_a[c] = membrane[c] - bending[c];
        mb_b[c] = membrane[c] + bending[c];
        peak_a[c] = sig_a[c] - mb_a[c];
        peak_b[c] = sig_b[c] - mb_b[c];
    }

    let p_m = principal_stresses(membrane);

    Ok(StressLinearizationResult {
        point_a,
        point_b,
        thickness_m: thickness,
        samples,
        membrane_tensor_pa: membrane,
        bending_tensor_pa: bending,
        membrane_von_mises_pa: von_mises_from_tensor(membrane),
        membrane_tresca_pa: p_m[0] - p_m[2],
        bending_von_mises_pa: von_mises_from_tensor(bending),
        membrane_plus_bending_a_von_mises_pa: von_mises_from_tensor(mb_a),
        membrane_plus_bending_b_von_mises_pa: von_mises_from_tensor(mb_b),
        peak_a_von_mises_pa: von_mises_from_tensor(peak_a),
        peak_b_von_mises_pa: von_mises_from_tensor(peak_b),
    })
}
