use crate::frames::{cross3, norm3};

/// 6-point symmetric degree-4 Dunavant quadrature on the reference triangle (sum w = 0.5).
const A1: f64 = 0.816847572980459;
const B1: f64 = 0.091576213509771;
const W1: f64 = 0.054975871827661;

const A2: f64 = 0.108103018168070;
const B2: f64 = 0.445948490915965;
const W2: f64 = 0.1116907948390055;

const TRI_GAUSS_6: [[f64; 3]; 6] = [
    [A1, B1, W1],
    [B1, A1, W1],
    [B1, B1, W1],
    [A2, B2, W2],
    [B2, A2, W2],
    [B2, B2, W2],
];

fn eval_surface_tri(
    r: f64,
    s: f64,
    nodes_per_tri: usize,
    n: &mut [f64; 6],
    dr: &mut [f64; 6],
    ds: &mut [f64; 6],
) {
    let l0 = 1.0 - r - s;
    let l1 = r;
    let l2 = s;

    if nodes_per_tri == 3 {
        n[0] = l0;
        n[1] = l1;
        n[2] = l2;
        dr[0] = -1.0;
        dr[1] = 1.0;
        dr[2] = 0.0;
        ds[0] = -1.0;
        ds[1] = 0.0;
        ds[2] = 1.0;
    } else {
        n[0] = l0 * (2.0 * l0 - 1.0);
        n[1] = l1 * (2.0 * l1 - 1.0);
        n[2] = l2 * (2.0 * l2 - 1.0);
        n[3] = 4.0 * l0 * l1;
        n[4] = 4.0 * l1 * l2;
        n[5] = 4.0 * l2 * l0;

        let d0 = -(4.0 * l0 - 1.0);
        dr[0] = d0;
        ds[0] = d0;
        dr[1] = 4.0 * l1 - 1.0;
        ds[1] = 0.0;
        dr[2] = 0.0;
        ds[2] = 4.0 * l2 - 1.0;
        dr[3] = 4.0 * (l0 - l1);
        ds[3] = -4.0 * l1;
        dr[4] = 4.0 * l2;
        ds[4] = 4.0 * l1;
        dr[5] = -4.0 * l2;
        ds[5] = 4.0 * (l0 - l2);
    }
}

fn surface_directed_jacobian(
    coords: &[f64],
    tri_nodes: &[u32],
    nodes_per_tri: usize,
    dr: &[f64; 6],
    ds: &[f64; 6],
) -> [f64; 3] {
    let mut gr = [0.0; 3];
    let mut gs = [0.0; 3];
    for a in 0..nodes_per_tri {
        let idx = tri_nodes[a] as usize * 3;
        let (px, py, pz) = (coords[idx], coords[idx + 1], coords[idx + 2]);
        gr[0] += dr[a] * px;
        gr[1] += dr[a] * py;
        gr[2] += dr[a] * pz;
        gs[0] += ds[a] * px;
        gs[1] += ds[a] * py;
        gs[2] += ds[a] * pz;
    }
    cross3(gr, gs)
}

pub fn integrate_surface_area(
    coords: &[f64],
    surface_tris: &[u32],
    nodes_per_tri: usize,
) -> Result<f64, String> {
    if nodes_per_tri != 3 && nodes_per_tri != 6 {
        return Err(format!("Surface triangles must have 3 or 6 nodes, got {nodes_per_tri}."));
    }
    if surface_tris.len() % nodes_per_tri != 0 {
        return Err("Surface triangle array length is not a multiple of nodes_per_tri.".into());
    }
    let mut n = [0.0; 6];
    let mut dr = [0.0; 6];
    let mut ds = [0.0; 6];
    let mut total_area = 0.0;

    for tri in surface_tris.chunks_exact(nodes_per_tri) {
        for &[r, s, w] in &TRI_GAUSS_6 {
            eval_surface_tri(r, s, nodes_per_tri, &mut n, &mut dr, &mut ds);
            let j_vec = surface_directed_jacobian(coords, tri, nodes_per_tri, &dr, &ds);
            total_area += w * norm3(j_vec);
        }
    }
    Ok(total_area)
}

pub fn integrate_consistent_pressure(
    coords: &[f64],
    surface_tris: &[u32],
    nodes_per_tri: usize,
    pressure_pa: f64,
    rhs_global: &mut [f64],
) -> Result<(), String> {
    if nodes_per_tri != 3 && nodes_per_tri != 6 {
        return Err(format!("Unsupported surface triangle node count: {nodes_per_tri}"));
    }
    let mut n = [0.0; 6];
    let mut dr = [0.0; 6];
    let mut ds = [0.0; 6];

    for tri in surface_tris.chunks_exact(nodes_per_tri) {
        for &[r, s, w] in &TRI_GAUSS_6 {
            eval_surface_tri(r, s, nodes_per_tri, &mut n, &mut dr, &mut ds);
            let j_vec = surface_directed_jacobian(coords, tri, nodes_per_tri, &dr, &ds);
            let scale = -pressure_pa * w;
            for a in 0..nodes_per_tri {
                let d3 = tri[a] as usize * 3;
                let na = scale * n[a];
                rhs_global[d3] += na * j_vec[0];
                rhs_global[d3 + 1] += na * j_vec[1];
                rhs_global[d3 + 2] += na * j_vec[2];
            }
        }
    }
    Ok(())
}

pub fn integrate_consistent_total_force(
    coords: &[f64],
    surface_tris: &[u32],
    nodes_per_tri: usize,
    total_force_n: [f64; 3],
    rhs_global: &mut [f64],
) -> Result<(), String> {
    let area = integrate_surface_area(coords, surface_tris, nodes_per_tri)?;
    if area <= 1e-20 {
        return Err("Loaded surface has zero area.".into());
    }
    let traction = [
        total_force_n[0] / area,
        total_force_n[1] / area,
        total_force_n[2] / area,
    ];
    let mut n = [0.0; 6];
    let mut dr = [0.0; 6];
    let mut ds = [0.0; 6];

    for tri in surface_tris.chunks_exact(nodes_per_tri) {
        for &[r, s, w] in &TRI_GAUSS_6 {
            eval_surface_tri(r, s, nodes_per_tri, &mut n, &mut dr, &mut ds);
            let j_vec = surface_directed_jacobian(coords, tri, nodes_per_tri, &dr, &ds);
            let da = w * norm3(j_vec);
            for a in 0..nodes_per_tri {
                let d3 = tri[a] as usize * 3;
                let na = da * n[a];
                rhs_global[d3] += na * traction[0];
                rhs_global[d3 + 1] += na * traction[1];
                rhs_global[d3 + 2] += na * traction[2];
            }
        }
    }
    Ok(())
}

pub fn integrate_elastic_foundation_blocks(
    coords: &[f64],
    surface_tris: &[u32],
    nodes_per_tri: usize,
    stiffness_n_m3: f64,
) -> Result<Vec<(usize, usize, f64)>, String> {
    if nodes_per_tri != 3 && nodes_per_tri != 6 {
        return Err(format!("Unsupported surface triangle node count: {nodes_per_tri}"));
    }
    let mut n = [0.0; 6];
    let mut dr = [0.0; 6];
    let mut ds = [0.0; 6];
    let mut entries =
        Vec::with_capacity((surface_tris.len() / nodes_per_tri) * nodes_per_tri * nodes_per_tri);

    for tri in surface_tris.chunks_exact(nodes_per_tri) {
        let mut local_m = [[0.0; 6]; 6];
        for &[r, s, w] in &TRI_GAUSS_6 {
            eval_surface_tri(r, s, nodes_per_tri, &mut n, &mut dr, &mut ds);
            let da = w * norm3(surface_directed_jacobian(coords, tri, nodes_per_tri, &dr, &ds));
            let kw = stiffness_n_m3 * da;
            for a in 0..nodes_per_tri {
                for b in 0..nodes_per_tri {
                    local_m[a][b] += kw * n[a] * n[b];
                }
            }
        }
        for a in 0..nodes_per_tri {
            for b in 0..nodes_per_tri {
                let v = local_m[a][b];
                if v.abs() > 1e-24 {
                    entries.push((tri[a] as usize, tri[b] as usize, v));
                }
            }
        }
    }
    Ok(entries)
}
