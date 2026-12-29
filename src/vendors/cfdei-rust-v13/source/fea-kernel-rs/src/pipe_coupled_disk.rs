//! Same-current-normal ideal Coulomb disk projection in an exact active-set affine response.
#[derive(Clone,Debug)]
pub struct CoupledDiskRow{pub mu:f64,pub bilateral:bool,pub normal_at_zero:f64,pub normal_sensitivity:Vec<f64>,pub tangential_at_zero:[f64;2],pub tangent_x:Vec<f64>,pub tangent_y:Vec<f64>}
fn dot(a:&[f64],b:&[f64])->f64{a.iter().zip(b).map(|(x,y)|x*y).sum()}
fn evaluate(rows:&[CoupledDiskRow],force:&[f64],derivative:bool)->(Vec<f64>,Vec<f64>,f64){
 let m=force.len();let mut res=vec![0.;m];let mut jac=if derivative{vec![0.;m*m]}else{vec![]};
 for(i,r)in rows.iter().enumerate(){let j=2*i;let normal=r.normal_at_zero+dot(&r.normal_sensitivity,force);let cap=r.mu*if r.bilateral{normal.abs()}else{normal.max(0.)};let vx=r.tangential_at_zero[0]+dot(&r.tangent_x,force);let vy=r.tangential_at_zero[1]+dot(&r.tangent_y,force);let scale=1./(r.tangent_x[j].abs()+r.tangent_y[j+1].abs()).max(1e-11);let y=[force[j]-scale*vx,force[j+1]-scale*vy];let len=y[0].hypot(y[1]);
 if len<=cap&&cap>0.{res[j]=scale*vx;res[j+1]=scale*vy;if derivative{for k in 0..m{jac[j*m+k]=scale*r.tangent_x[k];jac[(j+1)*m+k]=scale*r.tangent_y[k];}}continue;}
 let u=if len>0.{y.map(|v|v/len)}else{[0.;2]};let blend=if len>0.{cap/len}else{0.};res[j]=force[j]-cap*u[0];res[j+1]=force[j+1]-cap*u[1];if !derivative{continue;}
 let sign=if r.bilateral{normal.signum()}else{if normal>0.{1.}else{0.}};
 for k in 0..m{let a=if k==j{1.}else{0.};let b=if k==j+1{1.}else{0.};let dx=a-scale*r.tangent_x[k];let dy=b-scale*r.tangent_y[k];let radial=u[0]*dx+u[1]*dy;let dr=sign*r.mu*r.normal_sensitivity[k];jac[j*m+k]=a-dr*u[0]-blend*(dx-radial*u[0]);jac[(j+1)*m+k]=b-dr*u[1]-blend*(dy-radial*u[1]);}
 }
 let score=dot(&res,&res).sqrt();(res,jac,score)
}
fn solve_dense(n:usize,a:&[f64],rhs:&[f64])->Option<Vec<f64>>{
 let mut k=a.to_vec();let mut f=rhs.to_vec();
 for c in 0..n{
  let p=(c..n).max_by(|&i,&j|k[i*n+c].abs().total_cmp(&k[j*n+c].abs()))?;
  if !k[p*n+c].is_finite()||k[p*n+c].abs()<1e-18{return None;}
  if p!=c{for j in c..n{k.swap(c*n+j,p*n+j);}f.swap(c,p);}
  for r in c+1..n{let v=k[r*n+c]/k[c*n+c];for j in c+1..n{k[r*n+j]-=v*k[c*n+j];}f[r]-=v*f[c];}
 }
 let mut u=vec![0.;n];for i in (0..n).rev(){let mut v=f[i];for j in i+1..n{v-=k[i*n+j]*u[j];}u[i]=v/k[i*n+i];}Some(u)
}
pub fn solve_coupled_ideal_disk(rows:&[CoupledDiskRow],initial:&[f64],max_iterations:usize)->Result<(Vec<f64>,usize,f64),String>{
 let n=2*rows.len();if initial.len()!=n||!initial.iter().all(|v|v.is_finite())||rows.iter().any(|r|!r.mu.is_finite()||r.mu<=0.||!r.normal_at_zero.is_finite()||!r.tangential_at_zero.iter().all(|v|v.is_finite())||[&r.normal_sensitivity,&r.tangent_x,&r.tangent_y].iter().any(|a|a.len()!=n||!a.iter().all(|v|v.is_finite()))){return Err("Ideal Coulomb HOLD: malformed source response".into());}
 let mut force=initial.to_vec();for it in 0..max_iterations{let (res,jac,score)=evaluate(rows,&force,true);if score<=1e-10{return Ok((force,it,score));}if !score.is_finite(){break;}let mut improved=false;
 for damping in [0.,1e-12,1e-10,1e-8,1e-6,1e-4,1e-2,0.1,1.,10.]{
  let step=if damping==0.{solve_dense(n,&jac,&res.iter().map(|x|-x).collect::<Vec<_>>())}else{
   let(mut k,mut rhs)=(vec![0.;n*n],vec![0.;n]);for i in 0..n{for h in 0..n{rhs[i]-=jac[h*n+i]*res[h];}for j in 0..n{let v=(0..n).map(|h|jac[h*n+i]*jac[h*n+j]).sum::<f64>();k[i*n+j]=v+if i==j{damping}else{0.};}}
   let scale=(0..n).map(|i|1./k[i*n+i].sqrt()).collect::<Vec<_>>();for i in 0..n{rhs[i]*=scale[i];for j in 0..n{k[i*n+j]*=scale[i]*scale[j];}}
   solve_dense(n,&k,&rhs).map(|u|u.iter().zip(&scale).map(|(x,s)|x*s).collect())
  };
  let Some(step)=step else{continue;};let mut fraction=1.;while fraction>=1./4096.{let trial=force.iter().zip(&step).map(|(f,d)|f+fraction*d).collect::<Vec<_>>();if evaluate(rows,&trial,false).2<score{force=trial;improved=true;break;}fraction/=2.;}if improved{break;}
 }
 if !improved{break;}
 }
 Err("Ideal Coulomb HOLD: coupled disk residual did not converge".into())
}
#[cfg(test)]mod tests{use super::*;#[test]fn coupled_current_normal_disk(){
 let r=CoupledDiskRow{mu:0.3,bilateral:false,normal_at_zero:100.,normal_sensitivity:vec![0.2,0.],tangential_at_zero:[1.,0.],tangent_x:vec![0.01,0.],tangent_y:vec![0.,0.01]};
 let (f,_,res)=solve_coupled_ideal_disk(&[r],&[0.,0.],100).unwrap();assert!((f[0]+30./1.06).abs()<1e-9);assert!(f[1].abs()<1e-12&&res<1e-10);
}}
