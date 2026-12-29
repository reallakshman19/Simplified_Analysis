use crate::frames::{cross3,norm3};
use crate::pipe_stress_nl::{NonlinearPipeStressConfig,NonlinearPipeSupport};
pub type ActiveSupportDirection=(usize,[f64;3]);
pub fn support_rigid_groups(cfg:&NonlinearPipeStressConfig)->Vec<Vec<usize>>{
 let mut adj=vec![Vec::new();cfg.nodes_m.len()];
 for e in &cfg.elements{adj[e.start_node].push(e.end_node);adj[e.end_node].push(e.start_node);}
 for e in &cfg.rigid_bodies{adj[e.start_node].push(e.end_node);adj[e.end_node].push(e.start_node);}
 for e in &cfg.kinematic_links{adj[e.start_node].push(e.end_node);adj[e.end_node].push(e.start_node);}
 for e in &cfg.junctions{adj[e.start_node].push(e.end_node);adj[e.end_node].push(e.start_node);}
 let anchored=cfg.supports.iter().filter_map(|s|if let NonlinearPipeSupport::Anchor{node_index}=s{Some(*node_index)}else{None}).collect::<std::collections::HashSet<_>>();
 let mut visited=vec![false;adj.len()];let mut groups=Vec::new();
 for i in 0..adj.len(){if visited[i]{continue;}let mut q=vec![i];visited[i]=true;let mut j=0;while j<q.len(){for &k in &adj[q[j]]{if !visited[k]{visited[k]=true;q.push(k);}}j+=1;}if !q.iter().any(|v|anchored.contains(v)){groups.push(q);}}
 groups
}
pub fn assert_support_rigid_mode_rank(nodes:&[[f64;3]],groups:&[Vec<usize>],rows:&[ActiveSupportDirection],label:&str)->Result<(),String>{assert_mixed_support_rigid_mode_rank(nodes,groups,rows,&[],label)}
pub fn assert_mixed_support_rigid_mode_rank(nodes:&[[f64;3]],groups:&[Vec<usize>],rows:&[ActiveSupportDirection],rot_rows:&[ActiveSupportDirection],label:&str)->Result<(),String>{
 for g in groups{
  let origin=nodes[g[0]];let local=g.iter().map(|&i|(i,[nodes[i][0]-origin[0],nodes[i][1]-origin[1],nodes[i][2]-origin[2]])).collect::<std::collections::HashMap<_,_>>();
  let len=local.values().map(|v|norm3(*v)).fold(1e-6_f64,f64::max);let mut basis:Vec<[f64;6]>=Vec::new();
  for (&(node,d),rotation) in rows.iter().map(|r|(r,false)).chain(rot_rows.iter().map(|r|(r,true))){let Some(r)=local.get(&node)else{continue;};if norm3(d)<=0.0{continue;}let rot=cross3(*r,d);let mut v=if rotation{[0.,0.,0.,d[0],d[1],d[2]]}else{[d[0],d[1],d[2],rot[0]/len,rot[1]/len,rot[2]/len]};
   let norm=v.iter().map(|x|x*x).sum::<f64>().sqrt();if !norm.is_finite()||norm<=0.0{continue;}v=v.map(|x|x/norm);
   for _ in 0..2{for b in &basis{let f=v.iter().zip(b).map(|(x,y)|x*y).sum::<f64>();for j in 0..6{v[j]-=f*b[j];}}}
   let norm=v.iter().map(|x|x*x).sum::<f64>().sqrt();if norm>1e-8{basis.push(v.map(|x|x/norm));}if basis.len()==6{break;}
  }
  if basis.len()!=6{return Err(format!("Pipe stress HOLD: {label} active restraints constrain only {}/6 rigid modes in component at node {}. No artificial anchor introduced.",basis.len(),g[0]));}
 }
 Ok(())
}
pub fn friction_tangent_directions(t:[f64;3])->Vec<[f64;3]>{
 let [a,b,c]=t;let scale=a.abs().max(b.abs()).max(c.abs());if scale<=0.0{return vec![];}
 if a*b-c*c>1e-10*scale*scale{return vec![[1.,0.,0.],[0.,0.,1.]];}
 if a>b{vec![[a,0.,c]]}else{vec![[c,0.,b]]}
}
