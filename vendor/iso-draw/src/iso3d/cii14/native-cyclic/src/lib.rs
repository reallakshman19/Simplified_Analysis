//! Kinematic hardening equilibrium through exact linear-frame flexibility.
//! Raw ABI uses f64 slices; no dependencies, hidden defaults or frame-property inference.
#[derive(Clone, Copy, Default, Debug)]
struct State { p: f64, dissipated: f64 }
#[derive(Clone, Copy)]
struct Law { k1: f64, k2: f64, fy: f64, bilateral: bool }
#[derive(Clone, Copy, Debug)]
struct Response { r: f64, k: f64, p: f64, back: f64, diss: f64, branch: f64, settlement: f64, yield_error: f64 }

impl Law {
    fn evaluate(self, q: f64, s: State) -> Response {
        let h = if self.k1 == self.k2 { 0. } else { self.k1*self.k2/(self.k1-self.k2) };
        let trial = self.k1*(q-s.p);
        // On unloading a yielded unilateral spring, reverse yield can occur
        // before zero force. Integrate that branch to the zero-force opening
        // point, then keep the separation state without tensile stress.
        let opening_p=if h>0. {s.p.max(-self.fy/h)} else {s.p};
        if !self.bilateral && q>=opening_p {
            return Response{r:0.,k:0.,p:opening_p,back:h*opening_p,
                diss:s.dissipated+self.fy*(opening_p-s.p).abs(),branch:0.,settlement:opening_p,yield_error:0.};
        }
        if self.k1 == self.k2 {
            return Response{r:-trial,k:self.k1,p:s.p,back:0.,diss:s.dissipated,branch:4.,settlement:s.p,yield_error:0.};
        }
        let shifted=trial-h*s.p;
        let excess=shifted.abs()-self.fy;
        if excess<=1e-10*self.fy.max(1.) {
            return Response{r:-trial,k:self.k1,p:s.p,back:h*s.p,diss:s.dissipated,branch:1.,settlement:s.p,yield_error:0.};
        }
        let dp=shifted.signum()*excess/(self.k1+h);
        let p=s.p+dp;
        let stress=self.k1*(q-p);
        Response{r:-stress,k:self.k2,p,back:h*p,diss:s.dissipated+self.fy*dp.abs(),
            branch:if dp>0. {2.}else{3.},settlement:q-stress/self.k2,yield_error:((stress-h*p).abs()-self.fy).abs()}
    }
}
fn linear_solve(mut a:Vec<f64>, mut b:Vec<f64>, n:usize)->Option<Vec<f64>> {
    for k in 0..n {
        let pivot=(k..n).max_by(|&i,&j|a[i*n+k].abs().total_cmp(&a[j*n+k].abs()))?;
        if !a[pivot*n+k].is_finite() || a[pivot*n+k].abs()<1e-14 {return None}
        for j in k..n {a.swap(k*n+j,pivot*n+j)} b.swap(k,pivot);
        for i in k+1..n {let f=a[i*n+k]/a[k*n+k]; for j in k+1..n {a[i*n+j]-=f*a[k*n+j];} b[i]-=f*b[k];}
    }
    for i in (0..n).rev() {
        b[i]=(b[i]-(i+1..n).map(|j|a[i*n+j]*b[j]).sum::<f64>())/a[i*n+i];
    }
    b.iter().all(|v|v.is_finite()).then_some(b)
}
fn residual(c:&[f64],free:&[f64],q:&[f64],r:&[Response])->Vec<f64> {
    let n=q.len(); (0..n).map(|i|q[i]-free[i]-(0..n).map(|j|c[i*n+j]*r[j].r).sum::<f64>()).collect()
}
fn norm(x:&[f64])->f64 {x.iter().fold(0_f64, |a,v|a.max(v.abs()))}
const HEADER:usize=3; // n laws, m increments, iteration limit
const ROW:usize=10; // q, reaction, tangent, plastic, backstress, dissipation, branch, settlement, yield error, iterations
fn integer(v:f64,min:usize,max:usize)->Option<usize> {
    (v.is_finite() && v.fract()==0. && v>=min as f64 && v<=max as f64).then_some(v as usize)
}
fn solve(input:&[f64],out:&mut[f64])->i32 {
    if input.len()<HEADER || out.len()<2 || input.iter().any(|v|!v.is_finite()) {return -1}
    let Some(n)=integer(input[0],1,512) else{return -1};
    let Some(m)=integer(input[1],1,100000) else{return -1};
    let Some(limit)=integer(input[2],1,100000) else{return -1};
    if input.len()!=HEADER+n*n+n+4*n+m || out.len()!=2+n*m*ROW {return -1}
    let c=&input[HEADER..HEADER+n*n]; let q0=&input[HEADER+n*n..HEADER+n*n+n];
    let mut laws=Vec::with_capacity(n);
    for row in input[HEADER+n*n+n..HEADER+n*n+5*n].chunks_exact(4) {
        let (k1,k2,fy)=(row[0],row[1],row[2]);
        if k1<=0.||k2<=0.||k2>k1||fy<=0.|| !(row[3]==0.||row[3]==1.) || (k1!=k2 && !(k1*k2/(k1-k2)).is_finite()) {return -2}
        laws.push(Law{k1,k2,fy,bilateral:row[3]==1.});
    }
    // Reject non-reciprocal or negative diagonal flexibility, never idealize the matrix.
    for i in 0..n {
        if c[i*n+i]<0. {return -3}
        for j in 0..i {let x=c[i*n+j];let y=c[j*n+i];if (x-y).abs()>1e-11+1e-7*x.abs().max(y.abs()){return -3}}
    }
    let mut committed=vec![State::default();n];
    let mut q=vec![0.;n]; out[0]=0.;out[1]=0.;
    for (step,factor) in input[HEADER+n*n+5*n..].iter().enumerate() {
        let free:Vec<_>=q0.iter().map(|x|x*factor).collect();
        let tol=1e-9+1e-9*norm(&free);
        let mut accepted=false;
        for iteration in 1..=limit {
            let r:Vec<_>=laws.iter().zip(&committed).zip(&q).map(|((&l,&s),&x)|l.evaluate(x,s)).collect();
            let res=residual(c,&free,&q,&r);
            if norm(&res)<=tol && r.iter().all(|v|v.yield_error<=1e-5 && v.r.is_finite() && v.p.is_finite() && v.diss.is_finite()) {
                for i in 0..n {
                    let v=r[i]; let j=2+(step*n+i)*ROW;
                    out[j..j+ROW].copy_from_slice(&[q[i],v.r,v.k,v.p,v.back,v.diss,v.branch,v.settlement,v.yield_error,iteration as f64]);
                    committed[i]=State{p:v.p,dissipated:v.diss};
                }
                out[0]=(step+1) as f64; accepted=true;break
            }
            let jac=(0..n*n).map(|ij| {let (i,j)=(ij/n,ij%n); (if i==j {1.}else{0.})+c[ij]*r[j].k}).collect();
            let Some(delta)=linear_solve(jac,res.iter().map(|x|-x).collect(),n) else {break};
            // Backtracking reduces residual without committing any rejected constitutive state.
            let mut alpha=1.; let mut improved=false;
            for _ in 0..32 {
                let trial:Vec<_>=q.iter().zip(&delta).map(|(x,d)|x+alpha*d).collect();
                let tr:Vec<_>=laws.iter().zip(&committed).zip(&trial).map(|((&l,&s),&x)|l.evaluate(x,s)).collect();
                let nr=norm(&residual(c,&free,&trial,&tr));
                if nr.is_finite() && (nr<norm(&res)||nr<=tol) {q=trial;improved=true;break}
                alpha*=0.5;
            }
            if !improved {break}
        }
        if !accepted {out[1]=(step+1) as f64;return 1}
    }
    0
}
#[no_mangle]
pub extern "C" fn alloc_f64(len:usize)->*mut f64 {
    let a=vec![0.;len].into_boxed_slice(); Box::into_raw(a) as *mut f64
}
/// # Safety: ptr and len must be the original, live allocation from alloc_f64.
#[no_mangle]
pub unsafe extern "C" fn free_f64(ptr:*mut f64,len:usize) {
    if !ptr.is_null() {drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr,len)));}
}
/// # Safety: distinct valid allocated slices; caller retains ownership.
#[no_mangle]
pub unsafe extern "C" fn cyclic_solve(input:*const f64,in_len:usize,out:*mut f64,out_len:usize)->i32 {
    if input.is_null()||out.is_null(){return -1}
    solve(std::slice::from_raw_parts(input,in_len),std::slice::from_raw_parts_mut(out,out_len))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn linear_equilibrium() {
        let x=[1.,3.,32.,0.01,-2.,100.,100.,50.,1.,0.,1.,-1.];
        let mut o=[0.;32];assert_eq!(solve(&x,&mut o),0);
        assert!((o[12]+1.).abs()<1e-8);assert!((o[13]-100.).abs()<1e-8);assert!((o[22]-1.).abs()<1e-8);
    }
    #[test] fn rejects_malformed_and_nonreciprocal() {
        let mut o=[0.;22];assert_eq!(solve(&[2.,1.,20.,1.,0.9,0.3,1.,0.,0.,1.,1.,1.,1.,1.,1.,1.,1.,0.],&mut o),-3);
        assert_eq!(solve(&[1.,1.,0.],&mut o),-1);
    }
    #[test] fn elastic_yield_unload_reverse() {
        let l=Law{k1:100.,k2:10.,fy:20.,bilateral:true};
        let e=l.evaluate(0.1,State::default());assert_eq!(e.branch,1.);
        let a=l.evaluate(1.,State::default());assert!((a.r+28.).abs()<1e-9);
        let s=State{p:a.p,dissipated:a.diss};
        let b=l.evaluate(0.9,s);assert_eq!(b.branch,1.);assert!((b.p-a.p.max(-l.fy/(l.k1*l.k2/(l.k1-l.k2)))).abs()<1e-10);
        let c=l.evaluate(-1.,s);assert_eq!(c.branch,3.);assert!(c.diss>a.diss);
    }
    #[test] fn unilateral_open() {
        let l=Law{k1:100.,k2:10.,fy:20.,bilateral:false};
        let a=l.evaluate(-4.,State::default());
        let b=l.evaluate(1.,State{p:a.p,dissipated:a.diss});assert_eq!(b.r,0.);assert!((b.p-a.p.max(-l.fy/(l.k1*l.k2/(l.k1-l.k2)))).abs()<1e-10);
    }
}
