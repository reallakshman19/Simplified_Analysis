use std::f64::consts::FRAC_PI_3;

/// Closed-form trigonometric eigenvalues of a symmetric 3x3 Cauchy stress tensor
/// [sxx, syy, szz, txy, tyz, tzx]. Returns [sigma_1, sigma_2, sigma_3] sorted descending.
#[inline]
pub fn principal_stresses(s: [f64; 6]) -> [f64; 3] {
    let (sxx, syy, szz, txy, tyz, tzx) = (s[0], s[1], s[2], s[3], s[4], s[5]);
    let p1 = txy * txy + tyz * tyz + tzx * tzx;
    let diag_scale = sxx * sxx + syy * syy + szz * szz + 1.0;

    if p1 <= 1e-24 * diag_scale {
        let mut e = [sxx, syy, szz];
        if e[0] < e[1] {
            e.swap(0, 1);
        }
        if e[1] < e[2] {
            e.swap(1, 2);
        }
        if e[0] < e[1] {
            e.swap(0, 1);
        }
        return e;
    }

    let q = (sxx + syy + szz) / 3.0;
    let dxx = sxx - q;
    let dyy = syy - q;
    let dzz = szz - q;
    let p2 = dxx * dxx + dyy * dyy + dzz * dzz + 2.0 * p1;
    let p = (p2 / 6.0).sqrt();
    if p <= 1e-24 {
        return [q, q, q];
    }

    let inv_p = 1.0 / p;
    let b00 = dxx * inv_p;
    let b11 = dyy * inv_p;
    let b22 = dzz * inv_p;
    let b01 = txy * inv_p;
    let b12 = tyz * inv_p;
    let b02 = tzx * inv_p;

    let det_b = b00 * (b11 * b22 - b12 * b12)
        - b01 * (b01 * b22 - b12 * b02)
        + b02 * (b01 * b12 - b11 * b02);
    let r = (0.5 * det_b).clamp(-1.0, 1.0);
    let phi = r.acos() / 3.0;

    let s1 = q + 2.0 * p * phi.cos();
    let s3 = q + 2.0 * p * (phi + 2.0 * FRAC_PI_3).cos();
    let s2 = 3.0 * q - s1 - s3;
    [s1, s2, s3]
}

#[inline]
pub fn von_mises_from_tensor(s: [f64; 6]) -> f64 {
    let vm_sq = 0.5 * ((s[0] - s[1]).powi(2) + (s[1] - s[2]).powi(2) + (s[2] - s[0]).powi(2))
        + 3.0 * (s[3] * s[3] + s[4] * s[4] + s[5] * s[5]);
    vm_sq.max(0.0).sqrt()
}

#[inline]
pub fn tensor_diff_norm(a: [f64; 6], b: [f64; 6]) -> f64 {
    let d0 = a[0] - b[0];
    let d1 = a[1] - b[1];
    let d2 = a[2] - b[2];
    let d3 = a[3] - b[3];
    let d4 = a[4] - b[4];
    let d5 = a[5] - b[5];
    (d0 * d0 + d1 * d1 + d2 * d2 + 2.0 * (d3 * d3 + d4 * d4 + d5 * d5)).sqrt()
}
