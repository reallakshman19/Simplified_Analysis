import { add,mul,dot,unit,cross } from '../view/vectorMath.js';
import {upVector} from '../view/cameraMath.js';
const AXES=[[1,0,0],[0,1,0],[0,0,1]],KEYS=['x','y','z'],COLORS=['#ff3b3b','#39ff6a','#22d3ee'];
export function supportGlyphParts({kind,held,verticalAxis,pipeAxis,od_mm,gap_mm=0,scale=1,springMount}){
  const s=od_mm*scale,parts=[];
  if(!kind||!held||!(s>0))return {s,parts};
  if(kind==='anchor'&&['x','y','z','rx','ry','rz'].every(k=>held[k]))return {s,parts:[{type:'box',size:[1.4*s,1.4*s,1.4*s]}]};
  const v=upVector(verticalAxis),a=unit(pipeAxis??[0,0,0]);
  const aligned=a&&Math.max(...AXES.map(b=>Math.abs(dot(a,b))))>=Math.cos(Math.PI/18);
  const vertical=a&&Math.abs(dot(a,v))>.98,l=vertical?(verticalAxis==='X'?[0,1,0]:[1,0,0]):a?unit(cross(a,v)):null;
  const clearance=.5*s+(gap_mm>0?Math.max(gap_mm,.1*s):0),distance=Math.max(2*s,clearance+.5*s);
  const oneWay=kind==='rest'||kind==='spring';
  const arrow=(from,to,i)=>parts.push({type:'arrow',from,to,color:COLORS[i]});
  const plate=(center,normal)=>parts.push({type:'plate',center,normal,size:[1.2*s,.1*s,1.2*s]});
  const collar=()=>parts.push({type:'collar',axis:a,radius:.6*s,tube:.08*s});
  for(let i=0;i<3;i++){
    if(!held[KEYS[i]])continue;
    const d=AXES[i],up=dot(d,v)>.99;
    if (up && kind === 'spring' && springMount === 'hanger') {
      const offset = vertical ? mul(l,.9*s) : [0,0,0];
      if (vertical) collar();
      const at = height => add(offset,mul(v,height*s));
      parts.push({type:'rod',from:at(vertical?0:.5),to:at(1),color:'#f59e0b'});
      parts.push({type:'coil',from:at(1),to:at(2.25),radius:.3*s,turns:5,color:'#f59e0b'});
      plate(at(2.3),v);
      continue;
    }
    if(up&&oneWay){
      const offset=vertical?mul(l,.9*s):[0,0,0];if(vertical)collar();
      const from=add(offset,mul(v,-distance)),to=add(offset,mul(v,vertical?-.1*s-(clearance-.5*s):-clearance));
      if(kind==='spring')parts.push({type:'coil',from,to,radius:.3*s,turns:5,color:'#f59e0b'});else arrow(from,to,i);
      plate(add(offset,mul(v,-distance-.05*s)),v);continue;
    }
    if(aligned&&Math.abs(dot(d,a))>.98){
      collar();const offset=mul(l??[1,0,0],.9*s);
      for(const sign of [-1,1])arrow(add(offset,mul(d,sign*distance)),add(offset,mul(d,sign*(.7*s+(clearance-.5*s)))),i);
    }else if(!aligned){for(const sign of [-1,1])arrow(mul(d,sign*1.6*s),[0,0,0],i);}
    else for(const sign of [-1,1])arrow(mul(d,sign*distance),mul(d,sign*clearance),i);
  }
  for(let i=0;i<3;i++)if(held[`r${KEYS[i]}`])parts.push({type:'ring',axis:AXES[i],radius:.9*s,color:COLORS[i]});
  return {s,parts};
}
