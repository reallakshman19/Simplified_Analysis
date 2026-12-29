use crate::types::BoundaryConstraint;

#[inline]
pub fn dot3(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[inline]
pub fn cross3(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

#[inline]
pub fn norm3(a: [f64; 3]) -> f64 {
    dot3(a, a).sqrt()
}

pub fn normalize3(a: [f64; 3]) -> Result<[f64; 3], String> {
    let n = norm3(a);
    if !n.is_finite() || n < 1e-12 {
        return Err("Zero-length direction vector in boundary condition.".into());
    }
    Ok([a[0] / n, a[1] / n, a[2] / n])
}

/// Per-node local orthonormal basis Q (columns = [e0, e1, e2]) and local Dirichlet mask.
/// Global u = Q * u_local; Local u_local = Q^T * u.
#[derive(Debug, Clone)]
pub struct NodeFrame {
    /// Column-major 3x3 orthogonal matrix: q[col][row]
    pub q: [[f64; 3]; 3],
    pub is_rotated: bool,
    pub fixed_local: [bool; 3],
    pub prescribed_local: [f64; 3],
}

impl Default for NodeFrame {
    fn default() -> Self {
        Self {
            q: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
            is_rotated: false,
            fixed_local: [false; 3],
            prescribed_local: [0.0; 3],
        }
    }
}

impl NodeFrame {
    fn orthonormal_from_first(n_unit: [f64; 3]) -> [[f64; 3]; 3] {
        let seed = if n_unit[0].abs() < 0.85 {
            [1.0, 0.0, 0.0]
        } else {
            [0.0, 1.0, 0.0]
        };
        let t1_raw = cross3(n_unit, seed);
        let t1_len = norm3(t1_raw);
        let t1 = [t1_raw[0] / t1_len, t1_raw[1] / t1_len, t1_raw[2] / t1_len];
        let t2 = cross3(n_unit, t1);
        [n_unit, t1, t2]
    }

    /// Adds a scalar directional constraint `u · dir = value_m` on this node,
    /// using Gram-Schmidt orthogonalization when multiple non-parallel constraints meet.
    pub fn add_directional_constraint(&mut self, dir_unit: [f64; 3], value_m: f64) {
        let fixed_count = self.fixed_local.iter().filter(|&&f| f).count();
        if fixed_count == 3 {
            return;
        }
        if fixed_count == 0 {
            self.q = Self::orthonormal_from_first(dir_unit);
            self.is_rotated = true;
            self.fixed_local[0] = true;
            self.prescribed_local[0] = value_m;
            return;
        }
        if fixed_count == 1 {
            let e0 = self.q[0];
            let proj = dot3(dir_unit, e0);
            let orth = [
                dir_unit[0] - proj * e0[0],
                dir_unit[1] - proj * e0[1],
                dir_unit[2] - proj * e0[2],
            ];
            let orth_len = norm3(orth);
            if orth_len < 1e-6 {
                return;
            }
            let e1 = [orth[0] / orth_len, orth[1] / orth_len, orth[2] / orth_len];
            let e2 = cross3(e0, e1);
            let u1 = (value_m - proj * self.prescribed_local[0]) / orth_len;
            self.q = [e0, e1, e2];
            self.is_rotated = true;
            self.fixed_local[1] = true;
            self.prescribed_local[1] = u1;
            return;
        }
        let e0 = self.q[0];
        let e1 = self.q[1];
        let e2 = self.q[2];
        let c0 = dot3(dir_unit, e0);
        let c1 = dot3(dir_unit, e1);
        let c2 = dot3(dir_unit, e2);
        if c2.abs() < 1e-6 {
            return;
        }
        let u2 = (value_m - c0 * self.prescribed_local[0] - c1 * self.prescribed_local[1]) / c2;
        self.fixed_local[2] = true;
        self.prescribed_local[2] = u2;
    }

    pub fn fix_all_zero(&mut self) {
        self.q = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
        self.is_rotated = false;
        self.fixed_local = [true, true, true];
        self.prescribed_local = [0.0, 0.0, 0.0];
    }

    #[inline]
    pub fn to_local(&self, v: [f64; 3]) -> [f64; 3] {
        if !self.is_rotated {
            return v;
        }
        [dot3(self.q[0], v), dot3(self.q[1], v), dot3(self.q[2], v)]
    }

    #[inline]
    pub fn to_global(&self, v: [f64; 3]) -> [f64; 3] {
        if !self.is_rotated {
            return v;
        }
        let mut out = [0.0; 3];
        for r in 0..3 {
            out[r] = self.q[0][r] * v[0] + self.q[1][r] * v[1] + self.q[2][r] * v[2];
        }
        out
    }
}

pub fn build_node_frames(
    node_coords: &[f64],
    constraints: &[BoundaryConstraint],
) -> Result<Vec<NodeFrame>, String> {
    let node_count = node_coords.len() / 3;
    let mut frames = vec![NodeFrame::default(); node_count];

    for c in constraints {
        match c {
            BoundaryConstraint::Fixed { node_indices } => {
                for &idx in node_indices {
                    let i = idx as usize;
                    if i >= node_count {
                        return Err(format!("Constraint node index {i} out of bounds."));
                    }
                    frames[i].fix_all_zero();
                }
            }
            BoundaryConstraint::SlidingPlane {
                node_indices,
                normal,
            } => {
                let n = normalize3(*normal)?;
                for &idx in node_indices {
                    let i = idx as usize;
                    if i >= node_count {
                        return Err(format!("SlidingPlane node index {i} out of bounds."));
                    }
                    frames[i].add_directional_constraint(n, 0.0);
                }
            }
            BoundaryConstraint::CylindricalSupport {
                node_indices,
                axis_origin,
                axis_dir,
                fix_axial,
                fix_tangential,
            } => {
                let a = normalize3(*axis_dir)?;
                for &idx in node_indices {
                    let i = idx as usize;
                    if i >= node_count {
                        return Err(format!("CylindricalSupport node index {i} out of bounds."));
                    }
                    let p = [
                        node_coords[i * 3] - axis_origin[0],
                        node_coords[i * 3 + 1] - axis_origin[1],
                        node_coords[i * 3 + 2] - axis_origin[2],
                    ];
                    let proj = dot3(p, a);
                    let rad_raw = [p[0] - proj * a[0], p[1] - proj * a[1], p[2] - proj * a[2]];
                    let rad = normalize3(rad_raw).map_err(|_| {
                        format!("Node {i} lies directly on cylindrical support axis.")
                    })?;
                    frames[i].add_directional_constraint(rad, 0.0);
                    if *fix_axial {
                        frames[i].add_directional_constraint(a, 0.0);
                    }
                    if *fix_tangential {
                        let tang = normalize3(cross3(a, rad))?;
                        frames[i].add_directional_constraint(tang, 0.0);
                    }
                }
            }
            BoundaryConstraint::PrescribedDisplacement {
                node_indices,
                direction,
                value_m,
            } => {
                let d = normalize3(*direction)?;
                for &idx in node_indices {
                    let i = idx as usize;
                    if i >= node_count {
                        return Err(format!("PrescribedDisplacement node index {i} out of bounds."));
                    }
                    frames[i].add_directional_constraint(d, *value_m);
                }
            }
            BoundaryConstraint::ElasticFoundation { .. } => {}
        }
    }

    Ok(frames)
}

#[inline]
pub fn rotate_block_3x3(k_ab: &[[f64; 3]; 3], fa: &NodeFrame, fb: &NodeFrame) -> [[f64; 3]; 3] {
    if !fa.is_rotated && !fb.is_rotated {
        return *k_ab;
    }
    let mut tmp = [[0.0; 3]; 3];
    if fb.is_rotated {
        for r in 0..3 {
            for c in 0..3 {
                tmp[r][c] = k_ab[r][0] * fb.q[c][0]
                    + k_ab[r][1] * fb.q[c][1]
                    + k_ab[r][2] * fb.q[c][2];
            }
        }
    } else {
        tmp = *k_ab;
    }
    if !fa.is_rotated {
        return tmp;
    }
    let mut out = [[0.0; 3]; 3];
    for r in 0..3 {
        for c in 0..3 {
            out[r][c] = fa.q[r][0] * tmp[0][c]
                + fa.q[r][1] * tmp[1][c]
                + fa.q[r][2] * tmp[2][c];
        }
    }
    out
}
