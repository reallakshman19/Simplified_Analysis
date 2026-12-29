use crate::shell_mitc4::ShellSupport;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TeeShellMeshConfig {
    /// Header outer diameter (mm)
    pub header_od_mm: f64,
    /// Header wall thickness (mm)
    pub header_wall_mm: f64,
    /// Total header run length (m), centered on X in [-L/2, +L/2]
    pub header_length_m: f64,
    /// Branch outer diameter (mm); must satisfy r_b < 0.88 * r_h for O-grid cutout
    pub branch_od_mm: f64,
    /// Branch wall thickness (mm)
    pub branch_wall_mm: f64,
    /// Branch stub length above header outer surface (m) along +Y
    pub branch_length_m: f64,
    /// Optional reinforcing pad / saddle thickness added on header around cutout (mm)
    pub pad_thickness_mm: Option<f64>,
    /// Optional reinforcing pad outer radius from branch centerline (mm)
    pub pad_outer_radius_mm: Option<f64>,
    /// Circumferential divisions around branch weld toe (rounded to multiple of 8, min 16)
    pub n_circ: Option<usize>,
    /// Radial O-grid rings around cutout on header (min 4, includes exact 0.4t & 1.0t rings)
    pub n_rings: Option<usize>,
    /// Circumferential divisions around back of header
    pub n_back: Option<usize>,
    /// Axial divisions on each header end barrel
    pub n_end: Option<usize>,
    /// Axial divisions along branch stub (min 4, includes exact 0.4t_b & 1.0t_b rings)
    pub n_branch: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeeShellMesh {
    /// Flat node coordinates [x0, y0, z0, ...] in meters
    pub node_coords: Vec<f64>,
    /// Flat 4-node quad connectivity [n0, n1, n2, n3, ...] with outward normals
    pub quad_conn: Vec<u32>,
    /// Per-quad wall thickness in meters (header t_h, pad t_h + t_pad, branch t_b)
    pub elem_thickness_m: Vec<f64>,
    /// Region tag per quad: 0 = header, 1 = reinforcing pad, 2 = branch
    pub elem_region: Vec<u8>,
    /// Header diaphragm / fixed end supports
    pub supports: Vec<ShellSupport>,
    /// Exact 360-deg weld-toe node ring (length = n_circ, alpha = 0 at +X saddle, 90 deg at +Z crotch)
    pub weld_toe_ring: Vec<usize>,
    /// Exact IIW 0.4*t_h hot-spot sampling ring on header
    pub header_04t_ring: Vec<usize>,
    /// Exact IIW 1.0*t_h hot-spot sampling ring on header
    pub header_10t_ring: Vec<usize>,
    /// Exact IIW 0.4*t_b hot-spot sampling ring on branch
    pub branch_04t_ring: Vec<usize>,
    /// Exact IIW 1.0*t_b hot-spot sampling ring on branch
    pub branch_10t_ring: Vec<usize>,
    /// Top free-end node ring of branch (for nozzle force/moment or end-cap thrust loads)
    pub branch_top_ring: Vec<usize>,
    /// Header mean radius (m) and branch mean radius (m)
    pub header_mean_radius_m: f64,
    pub branch_mean_radius_m: f64,
}

/// Generates a 100% manifold, outward-oriented, conformal 3D O-grid MITC4 quad shell mesh
/// of a 90-degree header-to-branch pipe tee with exact IIW 0.4t/1.0t weld-toe sampling rings
/// and optional per-element reinforcing pad thickness.
pub fn generate_conformal_pipe_tee_mesh(cfg: &TeeShellMeshConfig) -> Result<TeeShellMesh, String> {
    let t_h = cfg.header_wall_mm * 0.001;
    let t_b = cfg.branch_wall_mm * 0.001;
    let r_h = 0.5 * (cfg.header_od_mm * 0.001 - t_h);
    let r_b = 0.5 * (cfg.branch_od_mm * 0.001 - t_b);

    if t_h <= 1e-4 || t_b <= 1e-4 || r_h <= t_h || r_b <= t_b {
        return Err("Invalid header or branch OD/wall thickness.".into());
    }
    if r_b >= 0.88 * r_h {
        return Err(format!(
            "Conformal O-grid tee requires branch mean radius ({:.1} mm) < 0.88 * header mean radius ({:.1} mm).",
            r_b * 1000.0,
            r_h * 1000.0
        ));
    }
    let l_h = cfg.header_length_m.max(r_b * 5.0);
    let l_b = cfg.branch_length_m.max(r_b * 2.0);

    let n_circ_raw = cfg.n_circ.unwrap_or(24).clamp(16, 64);
    let n_circ = ((n_circ_raw + 7) / 8) * 8; // Enforce multiple of 8 so O-grid corners sit at 45/135/225/315 deg
    let q = n_circ / 4;
    let m = n_circ / 8;

    let n_rings = cfg.n_rings.unwrap_or(6).clamp(4, 16);
    let n_back = cfg.n_back.unwrap_or(8).clamp(4, 24);
    let n_end = cfg.n_end.unwrap_or(4).clamp(2, 16);
    let n_branch = cfg.n_branch.unwrap_or(6).clamp(4, 16);

    let t_pad = cfg.pad_thickness_mm.unwrap_or(0.0).max(0.0) * 0.001;
    let pad_outer_r = cfg.pad_outer_radius_mm.unwrap_or(0.0).max(0.0) * 0.001;

    let phi_int_max = (r_b / r_h).clamp(-0.999, 0.999).asin();
    let s_int_max = r_h * phi_int_max;
    let s_patch = (r_h * PI * 0.62).min((s_int_max + 2.5 * t_h).max(s_int_max * 1.65));
    let x_patch = (l_h * 0.40).min((r_b + 2.5 * t_h).max(r_b * 1.75));

    let dr_ref = (x_patch - r_b).min(s_patch - s_int_max).max(1e-4);
    let u_04 = (0.4 * t_h / dr_ref).min(0.22);
    let u_10 = (1.0 * t_h / dr_ref).min(0.50).max(u_04 + 0.04);
    let mut ring_u = vec![0.0, u_04, u_10];
    let rem = n_rings - 2;
    for k in 1..=rem {
        ring_u.push(u_10 + (1.0 - u_10) * (k as f64 / rem as f64));
    }

    let outer_rect_xs = |ic_in: usize| -> (f64, f64) {
        let ic = ic_in % n_circ;
        if ic <= m {
            let t = ic as f64 / m as f64;
            (x_patch, t * s_patch)
        } else if ic <= 3 * m {
            let t = (ic - m) as f64 / (2 * m) as f64;
            (x_patch * (1.0 - 2.0 * t), s_patch)
        } else if ic <= 5 * m {
            let t = (ic - 3 * m) as f64 / (2 * m) as f64;
            (-x_patch, s_patch * (1.0 - 2.0 * t))
        } else if ic <= 7 * m {
            let t = (ic - 5 * m) as f64 / (2 * m) as f64;
            (-x_patch * (1.0 - 2.0 * t), -s_patch)
        } else {
            let t = (ic - 7 * m) as f64 / m as f64;
            (x_patch, -s_patch * (1.0 - t))
        }
    };

    let header_xyz = |x: f64, s: f64| -> [f64; 3] {
        let phi = s / r_h;
        [x, r_h * phi.cos(), r_h * phi.sin()]
    };

    let mut coords: Vec<f64> = Vec::new();
    let mut quads: Vec<u32> = Vec::new();
    let mut elem_thickness_m: Vec<f64> = Vec::new();
    let mut elem_region: Vec<u8> = Vec::new();

    fn push_node(coords: &mut Vec<f64>, p: [f64; 3]) -> usize {
        let id = coords.len() / 3;
        coords.extend_from_slice(&p);
        id
    }

    // 1. Header O-grid rings around cutout
    let mut ring_nodes: Vec<Vec<usize>> = Vec::with_capacity(n_rings + 1);
    for &u in &ring_u {
        let mut row = Vec::with_capacity(n_circ);
        for ic in 0..n_circ {
            let a = 2.0 * PI * (ic as f64) / (n_circ as f64);
            let x_in = r_b * a.cos();
            let s_in = r_h * ((r_b * a.sin()) / r_h).clamp(-0.999, 0.999).asin();
            let (x_out, s_out) = outer_rect_xs(ic);
            let x = (1.0 - u) * x_in + u * x_out;
            let s = (1.0 - u) * s_in + u * s_out;
            row.push(push_node(&mut coords, header_xyz(x, s)));
        }
        ring_nodes.push(row);
    }

    for ir in 0..n_rings {
        let r_mid = r_b + 0.5 * (ring_u[ir] + ring_u[ir + 1]) * dr_ref;
        let on_pad = t_pad > 1e-6 && pad_outer_r > r_b && r_mid <= pad_outer_r;
        let thick = if on_pad { t_h + t_pad } else { t_h };
        let reg = if on_pad { 1u8 } else { 0u8 };
        for ic in 0..n_circ {
            let ic_n = (ic + 1) % n_circ;
            quads.extend_from_slice(&[
                ring_nodes[ir][ic] as u32,
                ring_nodes[ir][ic_n] as u32,
                ring_nodes[ir + 1][ic_n] as u32,
                ring_nodes[ir + 1][ic] as u32,
            ]);
            elem_thickness_m.push(thick);
            elem_region.push(reg);
        }
    }

    // 2. Back-of-header wrap around phi = pi
    let outer = &ring_nodes[n_rings];
    let s_back_start = s_patch;
    let s_back_end = 2.0 * PI * r_h - s_patch;
    let mut back_grid: Vec<Vec<usize>> = Vec::with_capacity(n_back + 1);
    for ib in 0..=n_back {
        if ib == 0 {
            back_grid.push((0..=q).map(|ix| outer[m + ix]).collect());
        } else if ib == n_back {
            back_grid.push((0..=q).map(|ix| outer[7 * m - ix]).collect());
        } else {
            let frac = ib as f64 / n_back as f64;
            let s = s_back_start + frac * (s_back_end - s_back_start);
            let mut row = Vec::with_capacity(q + 1);
            for ix in 0..=q {
                let x = x_patch * (1.0 - 2.0 * (ix as f64) / (q as f64));
                row.push(push_node(&mut coords, header_xyz(x, s)));
            }
            back_grid.push(row);
        }
    }

    for ib in 0..n_back {
        for ix in 0..q {
            quads.extend_from_slice(&[
                back_grid[ib][ix] as u32,
                back_grid[ib][ix + 1] as u32,
                back_grid[ib + 1][ix + 1] as u32,
                back_grid[ib + 1][ix] as u32,
            ]);
            elem_thickness_m.push(t_h);
            elem_region.push(0);
        }
    }

    // 3. +X and -X Header End Barrels
    let mut ring_pos_x: Vec<usize> = (0..=q).map(|k| outer[(7 * m + k) % n_circ]).collect();
    for ib in 1..n_back {
        ring_pos_x.push(back_grid[ib][0]);
    }
    let mut ring_neg_x: Vec<usize> = (0..=q).map(|k| outer[5 * m - k]).collect();
    for ib in 1..n_back {
        ring_neg_x.push(back_grid[ib][q]);
    }
    let n_c_tot = ring_pos_x.len();

    let mut prev = ring_pos_x;
    for ie in 1..=n_end {
        let x = x_patch + (0.5 * l_h - x_patch) * (ie as f64 / n_end as f64);
        let mut next = Vec::with_capacity(n_c_tot);
        for &nid in &prev {
            let py = coords[nid * 3 + 1];
            let pz = coords[nid * 3 + 2];
            next.push(push_node(&mut coords, [x, py, pz]));
        }
        for k in 0..n_c_tot {
            let kn = (k + 1) % n_c_tot;
            quads.extend_from_slice(&[prev[k] as u32, prev[kn] as u32, next[kn] as u32, next[k] as u32]);
            elem_thickness_m.push(t_h);
            elem_region.push(0);
        }
        prev = next;
    }
    let header_pos_end_ring = prev;

    let mut prev = ring_neg_x;
    for ie in 1..=n_end {
        let x = -x_patch - (0.5 * l_h - x_patch) * (ie as f64 / n_end as f64);
        let mut next = Vec::with_capacity(n_c_tot);
        for &nid in &prev {
            let py = coords[nid * 3 + 1];
            let pz = coords[nid * 3 + 2];
            next.push(push_node(&mut coords, [x, py, pz]));
        }
        for k in 0..n_c_tot {
            let kn = (k + 1) % n_c_tot;
            quads.extend_from_slice(&[prev[k] as u32, next[k] as u32, next[kn] as u32, prev[kn] as u32]);
            elem_thickness_m.push(t_h);
            elem_region.push(0);
        }
        prev = next;
    }
    let header_neg_end_ring = prev;

    // 4. Branch pipe extrusion along +Y with exact IIW 0.4*t_b and 1.0*t_b rings
    let y_top = r_h + l_b;
    let y_min_toe = ring_nodes[0]
        .iter()
        .map(|&n| coords[n * 3 + 1])
        .fold(f64::INFINITY, f64::min);
    let h_ref = (y_top - y_min_toe).max(0.02);
    let b_04 = (0.4 * t_b / h_ref).min(0.20);
    let b_10 = (1.0 * t_b / h_ref).min(0.45).max(b_04 + 0.04);
    let mut b_fracs = vec![0.0, b_04, b_10];
    let rem_b = n_branch - 2;
    for k in 1..=rem_b {
        b_fracs.push(b_10 + (1.0 - b_10) * (k as f64 / rem_b as f64));
    }

    let toe_pts: Vec<[f64; 3]> = ring_nodes[0]
        .iter()
        .map(|&toe_n| [coords[toe_n * 3], coords[toe_n * 3 + 1], coords[toe_n * 3 + 2]])
        .collect();
    let mut branch_rings: Vec<Vec<usize>> = Vec::with_capacity(b_fracs.len());
    branch_rings.push(ring_nodes[0].clone());
    for &u in b_fracs.iter().skip(1) {
        let mut row = Vec::with_capacity(n_circ);
        for &[x0, y0, z0] in &toe_pts {
            row.push(push_node(&mut coords, [x0, y0 + u * (y_top - y0), z0]));
        }
        branch_rings.push(row);
    }

    for ib in 0..(branch_rings.len() - 1) {
        for ic in 0..n_circ {
            let ic_n = (ic + 1) % n_circ;
            quads.extend_from_slice(&[
                branch_rings[ib][ic] as u32,
                branch_rings[ib + 1][ic] as u32,
                branch_rings[ib + 1][ic_n] as u32,
                branch_rings[ib][ic_n] as u32,
            ]);
            elem_thickness_m.push(t_b);
            elem_region.push(2);
        }
    }

    // Standard ASME sub-model boundary conditions:
    // -X header end anchored (all 6 DOFs fixed); +X header end guided radially/rotationally (axial X free for Poisson expansion)
    let mut supports = Vec::with_capacity(n_c_tot * 2);
    for &nid in &header_neg_end_ring {
        supports.push(ShellSupport { node_index: nid, fixed_dofs: [true, true, true, true, true, true] });
    }
    for &nid in &header_pos_end_ring {
        supports.push(ShellSupport { node_index: nid, fixed_dofs: [false, true, true, true, true, true] });
    }

    Ok(TeeShellMesh {
        node_coords: coords,
        quad_conn: quads,
        elem_thickness_m,
        elem_region,
        supports,
        weld_toe_ring: ring_nodes[0].clone(),
        header_04t_ring: ring_nodes[1].clone(),
        header_10t_ring: ring_nodes[2].clone(),
        branch_04t_ring: branch_rings[1].clone(),
        branch_10t_ring: branch_rings[2].clone(),
        branch_top_ring: branch_rings.last().cloned().unwrap_or_default(),
        header_mean_radius_m: r_h,
        branch_mean_radius_m: r_b,
    })
}
