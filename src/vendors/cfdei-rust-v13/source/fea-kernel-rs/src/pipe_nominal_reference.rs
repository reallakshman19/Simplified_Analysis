//! Nominal cold Euler-Bernoulli source-reference stress; never a code check.
use std::f64::consts::PI;
fn poly(c:&[f64],t:f64)->f64{c.iter().rev().fold(0.,|a,x|a*t+x)}
fn diff(c:&[f64])->Vec<f64>{c.iter().enumerate().skip(1).map(|(i,x)|*x*i as f64).collect()}
fn plus(a:&[f64],b:&[f64])->Vec<f64>{(0..a.len().max(b.len())).map(|i|a.get(i).copied().unwrap_or(0.)+b.get(i).copied().unwrap_or(0.)).collect()}
fn mult(a:&[f64],b:&[f64])->Vec<f64>{let mut c=vec![0.;a.len()+b.len()-1];for(i,x)in a.iter().enumerate(){for(j,y)in b.iter().enumerate(){c[i+j]+=x*y;}}c}
fn roots01(raw:&[f64])->Vec<f64>{
 let scale=raw.iter().map(|x|x.abs()).fold(0.,f64::max);if scale==0.{return vec![];}let mut c=raw.iter().map(|x|x/scale).collect::<Vec<_>>();while c.len()>1&&c.last().unwrap().abs()<1e-14{c.pop();}
 if c.len()==1{return vec![];}if c.len()==2{let t=-c[0]/c[1];return if (0.0..=1.0).contains(&t){vec![t]}else{vec![]};}
 let mut cuts=vec![0.,1.];cuts.extend(roots01(&diff(&c)).into_iter().filter(|t|*t>0.&&*t<1.));cuts.sort_by(f64::total_cmp);let mut out=vec![];
 for &t in &cuts{if poly(&c,t).abs()<1e-11{out.push(t);}}
 for w in cuts.windows(2){let(mut a,mut b)=(w[0],w[1]);let mut fa=poly(&c,a);if fa*poly(&c,b)>=0.{continue;}for _ in 0..60{let m=(a+b)/2.;let fm=poly(&c,m);if fm==0.{a=m;b=m;break;}if fa*fm<=0.{b=m;}else{a=m;fa=fm;}}out.push((a+b)/2.);}
 out.sort_by(f64::total_cmp);out.dedup();out
}
pub fn nominal_uniform_peak(fl:&[f64;12],l:f64,q:[f64;3],a:f64,z:f64)->f64{
 let n=[-fl[0],-q[0]*l];let my=[-fl[4],-fl[2]*l,-q[2]*l*l/2.];let mz=[-fl[5],fl[1]*l,q[1]*l*l/2.];let b2=plus(&mult(&my,&my),&mult(&mz,&mz));let half=diff(&b2).iter().map(|x|x/2.).collect::<Vec<_>>();let slope=diff(&n).iter().map(|x|x*z/a).collect::<Vec<_>>();
 let sta=plus(&mult(&half,&half),&mult(&b2,&mult(&slope,&slope)).iter().map(|x|-x).collect::<Vec<_>>());
 let mut ts=vec![0.,1.];for c in [&n[..],&diff(&my),&diff(&mz),&diff(&b2),&sta]{ts.extend(roots01(c));}
 ts.into_iter().map(|t|(poly(&n,t).abs()/a+poly(&my,t).hypot(poly(&mz,t))/z).hypot(3_f64.sqrt()*fl[3]/(2.*z))/1e6).fold(0.,f64::max)
}
pub fn nominal_taper_peak(fl:&[f64;12],l:f64,w:[f64;3],r3:[[f64;3];3],od:f64,wall:f64,end_od:f64,end_wall:f64)->f64{
 let at=|f:f64|{let s=l*f;let fy=l*(w[0]*f+w[1]*f*f/2.+w[2]*f.powi(3)/3.);let first=l*l*(w[0]*f*f/2.+w[1]*f.powi(3)/3.+w[2]*f.powi(4)/4.);let n=-fl[0]-r3[0][1]*fy;let my=-fl[4]-s*fl[2]+r3[2][1]*(first-s*fy);let mz=-fl[5]+s*fl[1]-r3[1][1]*(first-s*fy);let r=(od+(end_od-od)*f)/2.;let ri=r-(wall+(end_wall-wall)*f);let a=PI*(r*r-ri*ri);let z=PI/4.*(r.powi(4)-ri.powi(4))/r;(n.abs()/a+my.hypot(mz)/z).hypot(3_f64.sqrt()*fl[3]/(2.*z))/1e6};
 let grid=(0..=64).map(|i|at(i as f64/64.)).collect::<Vec<_>>();let mut best=grid.iter().copied().fold(0.,f64::max);
 for i in 1..64{if grid[i]<grid[i-1]||grid[i]<grid[i+1]||(grid[i]==grid[i-1]&&grid[i]==grid[i+1]){continue;}let(mut a,mut b)=((i-1)as f64/64.,(i+1)as f64/64.);for _ in 0..32{let u=a+(b-a)/3.;let v=b-(b-a)/3.;if at(u)<at(v){a=u;}else{b=v;}}best=best.max(at((a+b)/2.));}best
}
#[cfg(test)]mod tests{use super::*;#[test]fn interior_uniform_and_torsion(){let mut f=[0.;12];f[1]=50.;assert!((nominal_uniform_peak(&f,10.,[0.,-10.,0.],0.01,0.001)-0.125).abs()<1e-12);f[1]=0.;f[3]=100.;assert!((nominal_uniform_peak(&f,10.,[0.;3],0.01,0.001)-3_f64.sqrt()*0.05).abs()<1e-12);}}
