use crate::frames::{cross3,dot3,norm3};
use serde::{Deserialize,Serialize};
#[derive(Debug,Clone,Deserialize,Serialize)]
pub struct PipeStressJunctionSpec{pub id:String,pub start_node:usize,pub end_node:usize,pub axis:[f64;3],pub plane_normal:[f64;3],pub stiffness:[[f64;6];6],pub evidence_ref:String}
#[derive(Debug,Clone,Serialize)]
pub struct PipeJunctionResult{pub id:String,pub relative_local_dof:[f64;6],pub local_wrench:[f64;6],pub energy_nm:f64,pub evidence_ref:String}
pub struct PreparedPipeJunction{pub j:PipeStressJunctionSpec,pub b:[[f64;12];6],pub kg:[[f64;12];12],pub dofs:[usize;12]}
impl PreparedPipeJunction {
 pub fn prepare(j:&PipeStressJunctionSpec,nodes:&[[f64;3]])->Result<Self,String>{
  let fail=|s:&str|format!("Junction HOLD: {} {}",j.id,s);
  if j.start_node>=nodes.len()||j.end_node>=nodes.len()||j.start_node==j.end_node||j.id.is_empty()||j.evidence_ref.trim().is_empty(){return Err(fail("invalid identity, ports or evidence"));}
  let a=nodes[j.start_node];let b=nodes[j.end_node];if norm3([a[0]-b[0],a[1]-b[1],a[2]-b[2]])>1e-9{return Err(fail("requires coincident physical nodes"));}
  let unit=|v:[f64;3]|->Result<[f64;3],String>{let l=norm3(v);if !l.is_finite()||l<1e-12{return Err(fail("invalid explicit local frame"));}Ok(v.map(|x|x/l))};
  let x=unit(j.axis)?;let n=unit(j.plane_normal)?;if dot3(x,n).abs()>1e-8{return Err(fail("nonorthogonal local frame"));}
  let y=unit(cross3(n,x))?;let z=unit(cross3(x,y))?;let r=[x,y,z];let k=j.stiffness;
  if !k.iter().flatten().all(|v|v.is_finite())||(0..6).any(|i|k[i][i]<0.){return Err(fail("invalid stiffness"));}
  let d: [f64;6]=std::array::from_fn(|i|if k[i][i]>0.{k[i][i].sqrt()}else{1.});
  let mut a:[[f64;6];6]=std::array::from_fn(|i|std::array::from_fn(|m|k[i][m]/d[i]/d[m]));
  for i in 0..6{for m in 0..6{if (a[i][m]-a[m][i]).abs()>1e-10{return Err(fail("nonsymmetric stiffness"));}}}
  for i in 0..6{let p=a[i][i];if p< -1e-10{return Err(fail("stiffness not PSD"));}if p<=1e-12{if a[i][i+1..].iter().any(|v|v.abs()>1e-10){return Err(fail("released DOF coupled"));}continue;}for m in i+1..6{for n in i+1..6{a[m][n]-=a[m][i]*a[n][i]/p;}}}
  let b:[[f64;12];6]=std::array::from_fn(|i|std::array::from_fn(|m|if i/3==(m%6)/3{(if m<6{-1.}else{1.})*r[i%3][m%3]}else{0.}));
  let kg=std::array::from_fn(|i|std::array::from_fn(|m|{let mut w=0.;for p in 0..6{for q in 0..6{w+=b[p][i]*k[p][q]*b[q][m];}}w}));
  let dofs=std::array::from_fn(|i|6*(if i<6{j.start_node}else{j.end_node})+i%6);
  Ok(Self{j:j.clone(),b,kg,dofs})
 }
 pub fn recover(&self,u:&[f64])->PipeJunctionResult{
  let d:[f64;6]=std::array::from_fn(|i|(0..12).map(|k|self.b[i][k]*u[self.dofs[k]]).sum());let w:[f64;6]=std::array::from_fn(|i|(0..6).map(|k|self.j.stiffness[i][k]*d[k]).sum());
  PipeJunctionResult{id:self.j.id.clone(),relative_local_dof:d,local_wrench:w,energy_nm:(0..6).map(|i|d[i]*w[i]).sum::<f64>()/2.,evidence_ref:self.j.evidence_ref.clone()}
 }
}
