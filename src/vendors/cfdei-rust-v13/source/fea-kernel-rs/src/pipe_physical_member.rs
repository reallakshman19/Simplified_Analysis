//! Candidate static two-port complementary flexibility of a physical circular/straight/taper member.
//! Euler-Bernoulli axial, bending and torsion only. No inferred code factors, shear, mass or section stress qualification.
use crate::frames::{cross3,dot3,norm3};
use serde::{Deserialize,Serialize};
type V=[f64;3];type W=[f64;6];type M6=[[f64;6];6];type M12=[[f64;12];12];
#[derive(Debug,Clone,Deserialize)]
#[serde(tag="kind",rename_all="snake_case")]
pub enum PhysicalPathSpec{Straight{start_m:V,end_m:V},Arc{start_m:V,end_m:V,center_m:V,normal:V,sweep_rad:f64}}
#[derive(Debug,Clone,Deserialize)]
pub struct PhysicalMemberConfig{
    pub path:PhysicalPathSpec,pub od_m:f64,pub wall_m:f64,
    #[serde(default)]pub end_od_m:Option<f64>,#[serde(default)]pub end_wall_m:Option<f64>,
    pub youngs_modulus_pa:f64,pub shear_modulus_pa:f64,
    /// Explicit directional bend flexibility factors; unity is a nominal geometric diagnostic, not a code default.
    pub in_plane_flexibility:f64,pub out_of_plane_flexibility:f64,pub torsion_flexibility:f64,
    pub uniform_load_n_per_m:V,#[serde(default)]pub load_linear_n_per_m:Option<V>,#[serde(default)]pub load_quadratic_n_per_m:Option<V>,pub uniform_axial_strain:f64,
}
#[derive(Debug,Clone,Serialize)]
pub struct PhysicalMemberResult{
 pub physical_length_m:f64,pub flexibility:M6,pub global_stiffness:M12,pub equivalent_load:[f64;12],pub free_tip_motion:W,pub uniform_load_resultant:W
}
const G:[(f64,f64);8]=[(0.09501250983763744,0.1894506104550685),(0.2816035507792589,0.1826034150449236),(0.4580167776572274,0.16915651939500254),(0.6178762444026438,0.14959598881657674),(0.755404408355003,0.12462897125553388),(0.8656312023878318,0.09515851168249279),(0.9445750230732326,0.06225352393864789),(0.9894009349916499,0.027152459411754096)];
fn integrate(a:f64,b:f64,mut f:impl FnMut(f64,f64)){for (x,w) in G{for s in [-1.,1.]{f(a+(b-a)*(1.+s*x)/2.,(b-a)*w/2.);}}}
fn add(a:V,b:V)->V{std::array::from_fn(|i|a[i]+b[i])}
fn sub(a:V,b:V)->V{std::array::from_fn(|i|a[i]-b[i])}
fn mul(a:V,s:f64)->V{a.map(|x|x*s)}
fn u(a:V)->V{mul(a,1./norm3(a))}
fn v(w:W,i:usize)->V{[w[i],w[i+1],w[i+2]]}
fn w(force:V,moment:V)->W{[force[0],force[1],force[2],moment[0],moment[1],moment[2]]}
fn finite(v:V)->bool{v.iter().all(|x|x.is_finite())}
fn dot_compliance(a:W,b:W,t:V,n:V,ea:f64,eiy:f64,eiz:f64,gj:f64)->f64{
 let y=cross3(n,t);
 dot3(v(a,0),t)*dot3(v(b,0),t)/ea+dot3(v(a,3),y)*dot3(v(b,3),y)/eiy+dot3(v(a,3),n)*dot3(v(b,3),n)/eiz+dot3(v(a,3),t)*dot3(v(b,3),t)/gj
}
fn inverse(c:M6)->Result<M6,String>{
 let d:[f64;6]=std::array::from_fn(|i|c[i][i].sqrt());
 if d.iter().any(|x|!x.is_finite()||*x<=0.){return Err("Nonpositive physical flexibility".into());}
 let mut l=[[0.;6];6];for i in 0..6{for j in 0..=i{let mut x=c[i][j]/d[i]/d[j];for k in 0..j{x-=l[i][k]*l[j][k];}if i==j{if x<=0.||!x.is_finite(){return Err("Singular physical flexibility".into());}l[i][j]=x.sqrt();}else{l[i][j]=x/l[j][j];}}}
 let mut inv=[[0.;6];6];for k in 0..6{let mut y=[0.;6];let mut x=[0.;6];for i in 0..6{let mut z=if i==k{1./d[i]}else{0.};for j in 0..i{z-=l[i][j]*y[j];}y[i]=z/l[i][i];}
 for i in (0..6).rev(){let mut z=y[i];for j in i+1..6{z-=l[j][i]*x[j];}x[i]=z/l[i][i];}for i in 0..6{inv[i][k]=x[i]/d[i];}}
 Ok(std::array::from_fn(|i|std::array::from_fn(|j|(inv[i][j]+inv[j][i])/2.)))
}
pub fn physical_member_candidate(c:&PhysicalMemberConfig)->Result<PhysicalMemberResult,String>{
 let positive=|x:f64|x.is_finite()&&x>0.;
 let annulus=|od:f64,t:f64|positive(od)&&positive(t)&&2.*t<od;
 let end_od=c.end_od_m.unwrap_or(c.od_m);let end_wall=c.end_wall_m.unwrap_or(c.wall_m);
 if !annulus(c.od_m,c.wall_m)||!annulus(end_od,end_wall)||!positive(c.youngs_modulus_pa)||!positive(c.shear_modulus_pa)||!positive(c.in_plane_flexibility)||!positive(c.out_of_plane_flexibility)||!positive(c.torsion_flexibility)||!finite(c.uniform_load_n_per_m)||!finite(c.load_linear_n_per_m.unwrap_or([0.;3]))||!finite(c.load_quadratic_n_per_m.unwrap_or([0.;3]))||!c.uniform_axial_strain.is_finite(){return Err("Invalid explicit member properties".into());}
 let (start,end,center,normal,sweep)=match c.path{PhysicalPathSpec::Straight{start_m,end_m}=>(start_m,end_m,None,[0.,0.,0.],0.),PhysicalPathSpec::Arc{start_m,end_m,center_m,normal,sweep_rad}=>(start_m,end_m,Some(center_m),normal,sweep_rad)};
 if !finite(start)||!finite(end)||norm3(sub(end,start))<1e-9{return Err("Invalid physical endpoints".into());}
 let delta=sub(end,start);let straight=u(delta);
 let (n,radial,radial_v,length)=if let Some(o)=center{
   if !finite(o)||!finite(normal)||norm3(normal)<1e-9||!sweep.is_finite()||sweep.abs()<1e-9||sweep.abs()>std::f64::consts::PI+1e-8{return Err("Invalid circular arc definition".into());}
   let n=u(normal);let r=sub(start,o);let rv=cross3(n,r);let radius=norm3(r);
   if radius<1e-9||dot3(r,n).abs()>radius*1e-8||norm3(sub(add(o,add(mul(r,sweep.cos()),mul(rv,sweep.sin()))),end))>radius*1e-8{return Err("Physical arc endpoint mismatch".into());}
   (n,r,rv,radius*sweep.abs())
 }else{let ref_up=if straight[2].abs()<0.9{[0.,0.,1.]}else{[0.,1.,0.]};(u(cross3(straight,ref_up)),[0.;3],[0.;3],norm3(delta))};
 let point=|s:f64|->V{if let Some(o)=center{let t=sweep*s/length;add(o,add(mul(radial,t.cos()),mul(radial_v,t.sin())))}else{add(start,mul(straight,s))}};
 let tangent=|s:f64|->V{if center.is_some(){let t=sweep*s/length;mul(add(mul(radial,-t.sin()),mul(radial_v,t.cos())),sweep/length)}else{straight}};
 let q_at=|s:f64|add(add(c.uniform_load_n_per_m,mul(c.load_linear_n_per_m.unwrap_or([0.;3]),s/length)),mul(c.load_quadratic_n_per_m.unwrap_or([0.;3]),(s/length).powi(2)));
 let mut flex=[[0.;6];6];let mut free=[0.;6];
 integrate(0.,length,|s,weight|{
   let f=s/length;let od=c.od_m+(end_od-c.od_m)*f;let wall=c.wall_m+(end_wall-c.wall_m)*f;let id=od-2.*wall;
   let a=std::f64::consts::PI/4.*(od.powi(2)-id.powi(2));let i=std::f64::consts::PI/64.*(od.powi(4)-id.powi(4));let ea=c.youngs_modulus_pa*a;let eiy=c.youngs_modulus_pa*i/c.out_of_plane_flexibility;let eiz=c.youngs_modulus_pa*i/c.in_plane_flexibility;let gj=c.shear_modulus_pa*2.*i/c.torsion_flexibility;
   let pos=point(s);let t=tangent(s);let arm=sub(end,pos);
   let loads:[W;6]=std::array::from_fn(|k|{let a:W=std::array::from_fn(|i|if i==k{1.}else{0.});w(v(a,0),add(v(a,3),cross3(arm,v(a,0))))});
   let mut md=[0.;3];let mut fd=[0.;3];integrate(s,length,|z,q|{let f=q_at(z);fd=add(fd,mul(f,q));md=add(md,mul(cross3(sub(point(z),pos),f),q));});
   let dist=w(fd,md);
   for i in 0..6{free[i]+=weight*(dot_compliance(loads[i],dist,t,n,ea,eiy,eiz,gj)+dot3(v(loads[i],0),t)*c.uniform_axial_strain);for j in 0..=i{flex[i][j]+=weight*dot_compliance(loads[i],loads[j],t,n,ea,eiy,eiz,gj);}}
 });
 for i in 0..6{for j in 0..i{flex[j][i]=flex[i][j];}}
 let ktip=inverse(flex)?;
 let mut b=[[0.;12];6];for i in 0..6{b[i][i]=-1.;b[i][i+6]=1.;if i<3{for j in 0..3{let e=std::array::from_fn(|k|if k==j{1.}else{0.});b[i][3+j]=cross3(delta,e)[i];}}}
 let mut global_stiffness=[[0.;12];12];for i in 0..12{for j in 0..12{for a in 0..6{for q in 0..6{global_stiffness[i][j]+=b[a][i]*ktip[a][q]*b[q][j];}}}}
 let tip:W=std::array::from_fn(|i|(0..6).map(|j|ktip[i][j]*free[j]).sum());
 let mut load:[f64;12]=std::array::from_fn(|i|(0..6).map(|a|b[a][i]*tip[a]).sum());
 let mut mr=[0.;3];let mut fr=[0.;3];integrate(0.,length,|s,weight|{let f=q_at(s);fr=add(fr,mul(f,weight));mr=add(mr,mul(cross3(sub(point(s),start),f),weight));});
 let resultant=w(fr,mr);for i in 0..6{load[i]+=resultant[i];}
 Ok(PhysicalMemberResult{physical_length_m:length,flexibility:flex,global_stiffness,equivalent_load:load,free_tip_motion:free,uniform_load_resultant:resultant})
}
#[cfg(test)]
mod tests{
 use super::*;
 fn arc()->PhysicalMemberConfig{PhysicalMemberConfig{path:PhysicalPathSpec::Arc{start_m:[1.,0.,0.],end_m:[0.,1.,0.],center_m:[0.,0.,0.],normal:[0.,0.,1.],sweep_rad:std::f64::consts::PI/2.},od_m:0.2191,wall_m:0.00818,end_od_m:None,end_wall_m:None,youngs_modulus_pa:200e9,shear_modulus_pa:200e9/2.6,in_plane_flexibility:1.,out_of_plane_flexibility:1.,torsion_flexibility:1.,uniform_load_n_per_m:[0.,0.,0.],load_linear_n_per_m:None,load_quadratic_n_per_m:None,uniform_axial_strain:0.}}
 #[test] fn physical_member_quarter_arc_closed_form_and_rigid_nullspace(){
  let c=arc();let out=physical_member_candidate(&c).unwrap();let pi=std::f64::consts::PI;let id=c.od_m-2.*c.wall_m;let area=pi/4.*(c.od_m.powi(2)-id.powi(2));let i=pi/64.*(c.od_m.powi(4)-id.powi(4));
  let expected=pi/4./(c.youngs_modulus_pa*area)+(3.*pi/4.-2.)/(c.youngs_modulus_pa*i);assert!((out.flexibility[0][0]-expected).abs()/expected<1e-12);
  assert!((out.flexibility[5][0]+(pi/2.-1.)/(c.youngs_modulus_pa*i)).abs()<1e-12);
  let q=[0.,0.,0.,0.,0.,1.,-1.,-1.,0.,0.,0.,1.];for row in out.global_stiffness{assert!(row.iter().zip(q).map(|(a,b)|a*b).sum::<f64>().abs()<1e-5);}
 }
 #[test] fn physical_member_taper_axial_log_oracle(){
  let mut c=arc();c.path=PhysicalPathSpec::Straight{start_m:[0.,0.,0.],end_m:[2.,0.,0.]};c.end_od_m=Some(0.1683);
  let a=|od:f64|std::f64::consts::PI*c.wall_m*(od-c.wall_m);let a0=a(c.od_m);let a1=a(0.1683);
  let exact=2.*(a1/a0).ln()/(c.youngs_modulus_pa*(a1-a0));let out=physical_member_candidate(&c).unwrap();assert!((out.flexibility[0][0]-exact).abs()/exact<1e-12);
 }
 #[test] fn physical_member_arc_thermal_and_weight_equilibrium(){
  let mut c=arc();c.uniform_axial_strain=0.002;c.uniform_load_n_per_m=[0.,0.,0.];let o=physical_member_candidate(&c).unwrap();
  assert!((o.free_tip_motion[0]+0.002).abs()<1e-12);assert!((o.free_tip_motion[1]-0.002).abs()<1e-12);
  c.uniform_axial_strain=0.;c.uniform_load_n_per_m=[0.,-100.,0.];let o=physical_member_candidate(&c).unwrap();let q=o.equivalent_load;
  assert!((q[1]+q[7]+100.*std::f64::consts::PI/2.).abs()<1e-8);
  let m=q[5]+q[11]-q[6]-q[7];assert!((m-o.uniform_load_resultant[5]).abs()<1e-8);
 }
}
