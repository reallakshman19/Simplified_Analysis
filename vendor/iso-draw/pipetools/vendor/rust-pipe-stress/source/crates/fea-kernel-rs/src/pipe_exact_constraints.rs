//! Exact affine constraint elimination. Not a penalty spring.
use std::collections::{BTreeMap,HashSet};
use faer::linalg::solvers::Solve;
use faer::sparse::{SparseColMat,Triplet};
use faer::{Col,Side};
use serde::{Deserialize,Serialize};
use crate::pipe_dd_reference::{Dd,DdEntry,DdSparseFactor,dd_product,lower_dd_entries};
type Entries=Vec<(usize,f64)>;
const TOL:f64=1e-12;
#[derive(Clone,Debug,Deserialize,Serialize)]
pub struct ExactConstraintRow{pub id:String,pub terms:Entries,pub value:f64}
#[derive(Clone,Debug)]
struct Pivot{position:usize,terms:Entries,value:f64,original:Entries}
#[derive(Clone,Debug)]
pub struct ExactConstraintProjection{pub rows:Vec<Entries>,pub free_dofs:Vec<usize>,pub offset:Vec<f64>,pivots:Vec<Pivot>,pub redundant:Vec<String>,original_count:usize}
fn accumulate(m:&mut BTreeMap<usize,f64>,i:usize,v:f64){let x=m.get(&i).copied().unwrap_or(0.)+v;if x==0.{m.remove(&i);}else{m.insert(i,x);}}
pub fn eliminate_exact_constraints(n:usize,rows:&[ExactConstraintRow])->Result<ExactConstraintProjection,String>{
 if n==0{return Err("Exact constraint HOLD: invalid dimension".into());}
 let mut ids=HashSet::new();let mut pivots:Vec<Pivot>=Vec::new();let mut redundant=Vec::new();
 for (index,r) in rows.iter().enumerate(){
  if r.id.is_empty()||!ids.insert(&r.id)||!r.value.is_finite()||r.terms.is_empty(){return Err("Exact constraint HOLD: invalid row identity/value".into());}
  let mut m=BTreeMap::new();for &(i,v) in &r.terms{if i>=n||!v.is_finite(){return Err("Exact constraint HOLD: invalid row coefficient".into());}accumulate(&mut m,i,v);}
  let scale=m.values().fold(0.0_f64,|a,b|a.max(b.abs()));if scale<=0.{return Err("Exact constraint HOLD: zero original row".into());}
  for v in m.values_mut(){*v/=scale;}let mut value=r.value/scale;let mut combo=BTreeMap::from([(index,1./scale)]);
  for p in &pivots{let a=m.remove(&p.position).unwrap_or(0.);if a==0.{continue;}for &(j,v) in &p.terms{if j!=p.position{accumulate(&mut m,j,-a*v);}}value-=a*p.value;for &(j,v) in &p.original{accumulate(&mut combo,j,-a*v);}}
  let max=m.values().fold(0.0_f64,|a,b|a.max(b.abs()));if max<=TOL{if value.abs()>TOL*(1.0_f64).max((r.value/scale).abs()){return Err(format!("Exact constraint HOLD: inconsistent row {}",r.id));}redundant.push(r.id.clone());continue;}
  let (&pos,&d)=m.iter().max_by(|(ia,a),(ib,b)|a.abs().total_cmp(&b.abs()).then_with(||ib.cmp(ia))).unwrap();
  pivots.push(Pivot{position:pos,terms:m.into_iter().map(|(i,v)|(i,v/d)).collect(),value:value/d,original:combo.into_iter().map(|(i,v)|(i,v/d)).collect()});
 }
 let constrained:HashSet<_>=pivots.iter().map(|p|p.position).collect();let free_dofs=(0..n).filter(|i|!constrained.contains(i)).collect::<Vec<_>>();let mut basis=vec![vec![];n];let mut offset=vec![0.;n];
 for(i,&j)in free_dofs.iter().enumerate(){basis[j]=vec![(i,1.)];}
 for p in pivots.iter().rev(){let mut m=BTreeMap::new();let mut b=p.value;for &(d,v) in &p.terms{if d!=p.position{b-=v*offset[d];for &(j,x) in &basis[d]{accumulate(&mut m,j,-v*x);}}}offset[p.position]=b;basis[p.position]=m.into_iter().collect();}
 Ok(ExactConstraintProjection{rows:basis,free_dofs,offset,pivots,redundant,original_count:rows.len()})
}
impl ExactConstraintProjection{
 pub fn expand(&self,q:&[f64])->Result<Vec<f64>,String>{if q.len()!=self.free_dofs.len(){return Err("Exact constraint HOLD: reduced displacement dimension".into());}Ok(self.rows.iter().enumerate().map(|(i,r)|self.offset[i]+r.iter().map(|&(j,v)|q[j]*v).sum::<f64>()).collect())}
 pub fn project_force(&self,f:&[f64])->Result<Vec<f64>,String>{if f.len()!=self.rows.len(){return Err("Exact constraint HOLD: force dimension".into());}let mut out=vec![0.;self.free_dofs.len()];for (i,row) in self.rows.iter().enumerate(){for &(j,v) in row{out[j]+=v*f[i];}}Ok(out)}
 pub fn recover(&self,reaction:&[f64])->Result<(Vec<f64>,Vec<f64>),String>{if reaction.len()!=self.rows.len(){return Err("Exact constraint HOLD: reaction dimension".into());}let mut remaining=reaction.to_vec();let mut multipliers=vec![0.;self.original_count];for p in &self.pivots{let lambda=remaining[p.position];for &(i,v) in &p.terms{remaining[i]-=v*lambda;}for &(i,v) in &p.original{multipliers[i]+=v*lambda;}}Ok((multipliers,remaining))}
 pub fn project_lower_dd(&self,k:&[DdEntry])->Vec<DdEntry>{
  let mut out=vec![];let mut scatter=|i:usize,j:usize,v:Dd|{for &(a,x) in &self.rows[i]{for &(b,y) in &self.rows[j]{if a>=b{out.push(DdEntry{row:a,col:b,value:Dd::new(x).mul(v).mul(Dd::new(y))});}}}};for t in k{scatter(t.row,t.col,t.value);if t.row!=t.col{scatter(t.col,t.row,t.value);}}out
 }
 pub fn project_force_dd(&self,f:&[Dd])->Vec<Dd>{let mut out=vec![Dd::default();self.free_dofs.len()];for (i,row) in self.rows.iter().enumerate(){for &(j,v) in row{out[j]=out[j].add(Dd::new(v).mul(f[i]));}}out}
 pub fn expand_dd(&self,q:&[Dd],homogeneous:bool)->Vec<Dd>{self.rows.iter().enumerate().map(|(i,r)|r.iter().fold(Dd::new(if homogeneous{0.}else{self.offset[i]}),|a,&(j,v)|a.add(Dd::new(v).mul(q[j])))).collect()}
 pub fn recover_dd(&self,reaction:&[Dd])->(Vec<Dd>,Vec<Dd>){let mut remaining=reaction.to_vec();let mut multipliers=vec![Dd::default();self.original_count];for p in &self.pivots{let lambda=remaining[p.position];for &(i,v) in &p.terms{remaining[i]=remaining[i].sub(Dd::new(v).mul(lambda));}for &(i,v) in &p.original{multipliers[i]=multipliers[i].add(Dd::new(v).mul(lambda));}}(multipliers,remaining)}
 pub fn project_lower(&self,k:&[Triplet<usize,usize,f64>])->Vec<Triplet<usize,usize,f64>>{
  let mut out=vec![];let mut scatter=|i:usize,j:usize,v:f64|{for &(a,x) in &self.rows[i]{for &(b,y) in &self.rows[j]{if a>=b{out.push(Triplet::new(a,b,x*v*y));}}}};
  for t in k{scatter(t.row,t.col,t.val);if t.row!=t.col{scatter(t.col,t.row,t.val);}}out
 }
}
#[derive(Debug,Serialize)]
pub struct ExactLinearResult{pub displacements:Vec<f64>,#[serde(skip_serializing_if="Vec::is_empty")]pub displacement_low:Vec<f64>,pub constraint_reactions:Vec<f64>,#[serde(skip_serializing_if="Vec::is_empty")]pub constraint_reaction_low:Vec<f64>,pub unbalanced:Vec<f64>,pub redundant:Vec<String>,pub max_constraint_error:f64,pub relative_residual:f64}
fn mul_k(n:usize,k:&[Triplet<usize,usize,f64>],u:&[f64])->Vec<f64>{let mut out=vec![0.;n];for t in k{out[t.row]+=t.val*u[t.col];if t.row!=t.col{out[t.col]+=t.val*u[t.row];}}out}
fn norm(v:&[f64])->f64{v.iter().map(|x|x*x).sum::<f64>().sqrt()}
// Reuse the same exact active-set factor for base load and all tangential response columns.
pub struct PreparedExactSystem{
 projection:ExactConstraintProjection,
 k:Vec<Triplet<usize,usize,f64>>,
 factor:Option<faer::sparse::linalg::solvers::Llt<usize,f64>>,
 scale:Vec<f64>,
 offset_load:Vec<f64>,
 source_rows:Vec<ExactConstraintRow>,
 dd_k:Option<Vec<DdEntry>>,dd_factor:Option<DdSparseFactor>,dd_offset_load:Vec<Dd>,
}
impl PreparedExactSystem{
 pub fn new(n:usize,k:&[Triplet<usize,usize,f64>],rows:&[ExactConstraintRow])->Result<Self,String>{
  if k.iter().any(|t|t.row>=n||t.col>t.row||!t.val.is_finite()){return Err("Exact constraint HOLD: invalid matrix".into());}
  let projection=eliminate_exact_constraints(n,rows)?;let nf=projection.free_dofs.len();
  let (factor,scale)=if nf==0{(None,vec![])}else{
   let mut kr=projection.project_lower(k);let mut diag=vec![0.;nf];for t in &kr{if t.row==t.col{diag[t.row]+=t.val;}}
   if diag.iter().any(|x|!x.is_finite()||*x<=0.){return Err("Exact constraint HOLD: invalid reduced stiffness diagonal".into());}
   let scale=diag.iter().map(|x|1./x.sqrt()).collect::<Vec<_>>();for t in &mut kr{t.val*=scale[t.row]*scale[t.col];}
   let a=SparseColMat::<usize,f64>::try_new_from_triplets(nf,nf,&kr).map_err(|e|format!("Exact constraint stiffness build {e:?}"))?;
   let llt=a.sp_cholesky(Side::Lower).map_err(|e|format!("Exact constraint HOLD: reduced stiffness singular {e:?}"))?;(Some(llt),scale)
  };
  let offset_load=mul_k(n,k,&projection.offset);Ok(Self{projection,k:k.to_vec(),factor,scale,offset_load,source_rows:rows.to_vec(),dd_k:None,dd_factor:None,dd_offset_load:vec![]})
 }
 pub fn new_dd(n:usize,k:&[DdEntry],rows:&[ExactConstraintRow])->Result<Self,String>{
  let k=lower_dd_entries(n,k.iter().copied())?;let projection=eliminate_exact_constraints(n,rows)?;let nf=projection.free_dofs.len();let dd_factor=if nf==0{None}else{Some(DdSparseFactor::new(nf,&projection.project_lower_dd(&k),1e-13)?)};let dd_offset_load=dd_product(n,&k,&projection.offset.iter().map(|&v|Dd::new(v)).collect::<Vec<_>>());
  Ok(Self{projection,k:vec![],factor:None,scale:vec![],offset_load:vec![],source_rows:rows.to_vec(),dd_k:Some(k),dd_factor,dd_offset_load})
 }
 fn solve_dd(&self,f:&[f64],homogeneous:bool)->Result<ExactLinearResult,String>{
  let p=&self.projection;let n=p.rows.len();let fv=f.iter().map(|&x|Dd::new(x)).collect::<Vec<_>>();let effective=if homogeneous{fv.clone()}else{fv.iter().zip(&self.dd_offset_load).map(|(a,b)|a.sub(*b)).collect()};let rhs=p.project_force_dd(&effective);let q=if let Some(a)=&self.dd_factor{a.solve(&rhs)?}else{vec![]};let u=p.expand_dd(&q,homogeneous);
  let r=dd_product(n,self.dd_k.as_ref().unwrap(),&u).iter().zip(&fv).map(|(a,b)|a.sub(*b)).collect::<Vec<_>>();let (multipliers,remaining)=p.recover_dd(&r);let residual=remaining.iter().map(|x|x.value()).collect::<Vec<_>>();let relative_residual=norm(&residual)/norm(f).max(norm(&r.iter().map(|x|x.value()).collect::<Vec<_>>())).max(1.);let max_constraint_error=self.source_rows.iter().map(|c|c.terms.iter().fold(Dd::new(if homogeneous{0.}else{-c.value}),|a,&(i,x)|a.add(Dd::new(x).mul(u[i]))).value().abs()).fold(0.,f64::max);
  if !relative_residual.is_finite()||relative_residual>1e-6||!max_constraint_error.is_finite()||max_constraint_error>1e-10{return Err("Exact DD constraint HOLD: independent full physical force or closure residual failed".into());}
  Ok(ExactLinearResult{displacements:u.iter().map(|v|v.hi).collect(),displacement_low:u.iter().map(|v|v.lo).collect(),constraint_reactions:multipliers.iter().map(|v|v.hi).collect(),constraint_reaction_low:multipliers.iter().map(|v|v.lo).collect(),unbalanced:residual,redundant:p.redundant.clone(),max_constraint_error,relative_residual})
 }
 pub fn solve(&self,f:&[f64],homogeneous:bool)->Result<ExactLinearResult,String>{
  let p=&self.projection;let n=p.rows.len();if f.len()!=n||!f.iter().all(|v|v.is_finite()){return Err("Exact constraint HOLD: invalid RHS".into());}
  if self.dd_k.is_some(){return self.solve_dd(f,homogeneous);}
  let effective=if homogeneous{f.to_vec()}else{f.iter().zip(&self.offset_load).map(|(a,b)|a-b).collect()};
  let rhs=p.project_force(&effective)?;
  let q=if let Some(llt)=&self.factor{let b=Col::from_fn(rhs.len(),|i|rhs[i]*self.scale[i]);let z=llt.solve(&b);(0..rhs.len()).map(|i|z[i]*self.scale[i]).collect()}else{vec![]};
  let u=if homogeneous{p.rows.iter().map(|r|r.iter().map(|&(j,v)|q[j]*v).sum::<f64>()).collect::<Vec<_>>()}else{p.expand(&q)?};
  let r=mul_k(n,&self.k,&u).iter().zip(f).map(|(a,b)|a-b).collect::<Vec<_>>();let (constraint_reactions,unbalanced)=p.recover(&r)?;
  let relative_residual=norm(&unbalanced)/norm(f).max(norm(&r)).max(1.);let max_constraint_error=self.source_rows.iter().map(|c|(c.terms.iter().map(|&(i,a)|a*u[i]).sum::<f64>()-if homogeneous{0.}else{c.value}).abs()).fold(0.,f64::max);
  if !relative_residual.is_finite()||relative_residual>1e-6||!max_constraint_error.is_finite()||max_constraint_error>1e-10{return Err("Exact constraint HOLD: independent full physical force or closure residual failed".into());}
  Ok(ExactLinearResult{displacements:u,displacement_low:vec![],constraint_reactions,constraint_reaction_low:vec![],unbalanced,redundant:p.redundant.clone(),max_constraint_error,relative_residual})
 }
}

pub fn solve_exact_linear_constraints(n:usize,k:&[Triplet<usize,usize,f64>],f:&[f64],rows:&[ExactConstraintRow])->Result<ExactLinearResult,String>{PreparedExactSystem::new(n,k,rows)?.solve(f,false)}
#[cfg(test)]
mod tests{
 use super::*;
 #[test]fn exact_affine_constraint_and_signed_reactions_on_singular_free_frame(){
  // Three free scalar nodes joined by 100N/m springs, no elastic ground stiffness.
  let k=[Triplet::new(0,0,100.),Triplet::new(1,0,-100.),Triplet::new(1,1,200.),Triplet::new(2,1,-100.),Triplet::new(2,2,100.)];
  let f=[0.,0.,7.];let rows=[ExactConstraintRow{id:"ground".into(),terms:vec![(0,1.)],value:0.},ExactConstraintRow{id:"offset".into(),terms:vec![(1,-1.),(2,1.)],value:0.02}];
  let q=solve_exact_linear_constraints(3,&k,&f,&rows).unwrap();
  for (a,b) in q.displacements.iter().zip([0.,0.07,0.09]){assert!((a-b).abs()<1e-12);}
  for (a,b) in q.constraint_reactions.iter().zip([-7.,-5.]){assert!((a-b).abs()<1e-12);}
  assert!(q.relative_residual<1e-12&&q.max_constraint_error<1e-12);
  let mut rr=rows.to_vec();rr.push(ExactConstraintRow{id:"duplicate".into(),terms:vec![(0,2.)],value:0.});assert_eq!(solve_exact_linear_constraints(3,&k,&f,&rr).unwrap().redundant,vec!["duplicate"]);rr[2].value=1.;assert!(solve_exact_linear_constraints(3,&k,&f,&rr).is_err());
 }
}
