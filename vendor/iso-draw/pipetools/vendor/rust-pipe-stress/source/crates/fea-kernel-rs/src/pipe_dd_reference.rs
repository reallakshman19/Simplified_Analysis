//! Two-word sparse symmetric LDL for explicitly selected mechanical benchmark precision.
//! The low word is retained in assembly, reduction and recovered physical force.
use std::collections::{BTreeMap,BTreeSet};
#[derive(Clone,Copy,Debug,Default,PartialEq)]
pub struct Dd{pub hi:f64,pub lo:f64}
fn two_sum(a:f64,b:f64)->Dd{let hi=a+b;let v=hi-a;Dd{hi,lo:(a-(hi-v))+(b-v)}}
impl Dd{
 pub fn new(x:f64)->Self{Self{hi:x,lo:0.}}
 pub fn value(self)->f64{self.hi+self.lo}
 pub fn finite(self)->bool{self.hi.is_finite()&&self.lo.is_finite()}
 pub fn zero(self)->bool{self.hi==0.&&self.lo==0.}
 pub fn neg(self)->Self{Self{hi:-self.hi,lo:-self.lo}}
 pub fn add(self,b:Self)->Self{let s=two_sum(self.hi,b.hi);two_sum(s.hi,s.lo+self.lo+b.lo)}
 pub fn sub(self,b:Self)->Self{self.add(b.neg())}
 pub fn mul(self,b:Self)->Self{let p=self.hi*b.hi;let e=self.hi.mul_add(b.hi,-p);two_sum(p,e+self.hi*b.lo+self.lo*b.hi+self.lo*b.lo)}
 pub fn div(self,b:Self)->Self{let q=Self::new(self.hi/b.hi);let r=self.sub(b.mul(q));let x=q.add(Self::new(r.value()/b.hi));let r2=self.sub(b.mul(x));x.add(Self::new(r2.value()/b.hi))}
}
#[derive(Clone,Copy,Debug)]
pub struct DdEntry{pub row:usize,pub col:usize,pub value:Dd}
pub fn add_dd(m:&mut BTreeMap<usize,Dd>,j:usize,v:Dd){let x=m.get(&j).copied().unwrap_or_default().add(v);if x.zero(){m.remove(&j);}else{m.insert(j,x);}}
pub fn dd_product(n:usize,k:&[DdEntry],u:&[Dd])->Vec<Dd>{let mut out=vec![Dd::default();n];for t in k{out[t.row]=out[t.row].add(t.value.mul(u[t.col]));if t.row!=t.col{out[t.col]=out[t.col].add(t.value.mul(u[t.row]));}}out}
pub fn lower_dd_entries(n:usize,entries:impl IntoIterator<Item=DdEntry>)->Result<Vec<DdEntry>,String>{let mut rows=vec![BTreeMap::new();n];for t in entries{if t.row>=n||t.col>t.row||!t.value.finite(){return Err("DD stiffness HOLD: invalid lower entry".into());}add_dd(&mut rows[t.row],t.col,t.value);}Ok(rows.into_iter().enumerate().flat_map(|(row,x)|x.into_iter().map(move |(col,value)|DdEntry{row,col,value})).collect())}
#[derive(Clone,Debug)]
struct Step{p:usize,pivot:Dd,neighbor:Vec<(usize,Dd)>,factors:Vec<(usize,Dd)>}
pub struct DdSparseFactor{scale:Vec<f64>,steps:Vec<Step>}
impl DdSparseFactor{
 pub fn new(n:usize,k:&[DdEntry],pivot_tol:f64)->Result<Self,String>{
  if !pivot_tol.is_finite()||pivot_tol<=0.{return Err("DD stiffness HOLD: invalid pivot tolerance".into());}
  let mut a=vec![BTreeMap::new();n];for t in k{if t.row>=n||t.col>t.row||!t.value.finite(){return Err("DD stiffness HOLD: invalid matrix".into());}add_dd(&mut a[t.row],t.col,t.value);if t.row!=t.col{add_dd(&mut a[t.col],t.row,t.value);}}
  let scale=(0..n).map(|i|a[i].get(&i).copied().unwrap_or_default().value().sqrt()).collect::<Vec<_>>();
  if scale.iter().any(|v|!v.is_finite()||*v<=0.){return Err("DD stiffness HOLD: invalid positive diagonal".into());}
  for i in 0..n{for (j,x) in &mut a[i]{*x=x.div(Dd::new(scale[i])).div(Dd::new(scale[*j]));}}
  let mut active=vec![true;n];let degree=|row:&BTreeMap<usize,Dd>,i:usize|row.len()-usize::from(row.contains_key(&i));
  let mut queue=(0..n).map(|i|(degree(&a[i],i),i)).collect::<BTreeSet<_>>();let mut steps=Vec::with_capacity(n);
  while let Some((_,p))=queue.pop_first(){active[p]=false;let pivot=a[p].get(&p).copied().unwrap_or_default();if !pivot.finite()||pivot.value()<=pivot_tol{return Err(format!("DD stiffness HOLD: singular/ill-conditioned pivot {p} ({:.3e})",pivot.value()));}
   let neighbor=a[p].iter().filter(|(j,_)|**j!=p&&active[**j]).map(|(j,v)|(*j,*v)).collect::<Vec<_>>();
   let factors=neighbor.iter().map(|(i,v)|(*i,v.div(pivot))).collect::<Vec<_>>();
   for &(i,_) in &neighbor{queue.remove(&(degree(&a[i],i),i));}
   for &(i,l) in &factors{a[i].remove(&p);for &(j,v) in &neighbor{add_dd(&mut a[i],j,l.mul(v).neg());}}
   for &(i,_) in &neighbor{queue.insert((degree(&a[i],i),i));}a[p].clear();steps.push(Step{p,pivot,neighbor,factors});
  }
  Ok(Self{scale,steps})
 }
 pub fn solve(&self,rhs:&[Dd])->Result<Vec<Dd>,String>{
  if rhs.len()!=self.scale.len()||rhs.iter().any(|v|!v.finite()){return Err("DD stiffness HOLD: invalid RHS".into());}
  let mut b=rhs.iter().zip(&self.scale).map(|(v,s)|v.div(Dd::new(*s))).collect::<Vec<_>>();let mut x=vec![Dd::default();b.len()];
  for st in &self.steps{for &(i,l) in &st.factors{b[i]=b[i].sub(l.mul(b[st.p]));}}
  for st in self.steps.iter().rev(){let mut v=b[st.p];for &(j,w) in &st.neighbor{v=v.sub(w.mul(x[j]));}x[st.p]=v.div(st.pivot);}
  for(i,v)in x.iter_mut().enumerate(){*v=v.div(Dd::new(self.scale[i]));if !v.finite(){return Err("DD stiffness HOLD: nonfinite displacement".into());}}Ok(x)
 }
}
/// Exact global relative end deformation B^T K_BB B. It reproduces both rigid translations and
/// rotations algebraically before sparse assembly, without using rounded full K to edit reactions.
pub fn relative_member_lower(ix:[usize;12],delta:[f64;3],kg:&[[f64;12];12])->Vec<DdEntry>{
 let [x,y,z]=delta;let mut b=[[0.;12];6];for i in 0..6{b[i][i]=-1.;b[i][i+6]=1.;}
 b[0][4]=-z;b[0][5]=y;b[1][3]=z;b[1][5]=-x;b[2][3]=-y;b[2][4]=x;
 let kb:[[Dd;6];6]=std::array::from_fn(|i|std::array::from_fn(|j|Dd::new(kg[i+6][j+6]).add(Dd::new(kg[j+6][i+6])).mul(Dd::new(0.5))));
 let mut out=vec![];for i in 0..12{for j in 0..12{if ix[i]<ix[j]{continue;}let mut v=Dd::default();for a in 0..6{if b[a][i]==0.{continue;}for k in 0..6{if b[k][j]!=0.{v=v.add(Dd::new(b[a][i]).mul(kb[a][k]).mul(Dd::new(b[k][j])));}}}if !v.zero(){out.push(DdEntry{row:ix[i],col:ix[j],value:v});}}}out
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn cancellation_and_exact_residual(){let x=Dd::new(1e18).add(Dd::new(1.)).sub(Dd::new(1e18));assert_eq!(x.value(),1.);let k=[DdEntry{row:0,col:0,value:Dd::new(1e9).add(Dd::new(1.))},DdEntry{row:1,col:0,value:Dd::new(-1e9)},DdEntry{row:1,col:1,value:Dd::new(1e9).add(Dd::new(1.))}];let f=vec![Dd::new(1.),Dd::new(1.)];let fact=DdSparseFactor::new(2,&k,1e-13).unwrap();let u=fact.solve(&f).unwrap();let r=dd_product(2,&k,&u);assert!(u.iter().all(|v|(v.value()-1.).abs()<1e-12));assert!(r.iter().zip(f).all(|(a,b)|a.sub(b).value().abs()<1e-15));}
}

#[cfg(test)]mod scale_tests{use super::*;#[test]fn six_thousand_ill_conditioned_dofs(){let n=6000;let stiff=Dd::new(1e12);let mut k=Vec::new();for i in 0..n{let degrees=if i==0||i==n-1{1.}else{2.};k.push(DdEntry{row:i,col:i,value:stiff.mul(Dd::new(degrees)).add(Dd::new(1.))});if i>0{k.push(DdEntry{row:i,col:i-1,value:stiff.neg()});}}let f=vec![Dd::new(1.);n];let start=std::time::Instant::now();let fac=DdSparseFactor::new(n,&k,1e-13).unwrap();let u=fac.solve(&f).unwrap();let f2=vec![Dd::new(2.);n];let u2=fac.solve(&f2).unwrap();let max=u.iter().map(|x|(x.value()-1.).abs()).fold(0.,f64::max);let residual=dd_product(n,&k,&u).iter().zip(f).map(|(a,b)|a.sub(b).value().abs()).fold(0.,f64::max);eprintln!("DD 6000 DOFs: {:.3}s max displacement {:.3e}, original residual {:.3e}",start.elapsed().as_secs_f64(),max,residual);assert!(max<1e-12&&residual<1e-13);assert!(u2.iter().all(|v|(v.value()-2.).abs()<2e-12));}}
