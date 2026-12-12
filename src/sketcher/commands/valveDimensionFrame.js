const axes={X:[1,0,0],Y:[0,1,0],Z:[0,0,1],'-X':[-1,0,0],'-Y':[0,-1,0],'-Z':[0,0,-1]};
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const unit=v=>{const L=Math.hypot(...v);return L>0&&Number.isFinite(L)?v.map(x=>x/L):null;};
export function makeValveDimensionFrame(row,choice,axis){
 if(!choice||choice.heightDatum!=='AXIS_TO_WHEEL_CENTER'||!(row.height_mm>0&&row.handwheelDiameter_mm>0))return null;
 const reference=axes[choice.direction];if(!reference)return null;
 const stem=reference.map((v,i)=>v-dot(reference,axis)*axis[i]);
 if(Math.hypot(...stem)<1e-8)return null;
 return {direction:choice.direction,stemDirection:unit(stem),heightDatum:choice.heightDatum,heightMm:row.height_mm,wheelDiameterMm:row.handwheelDiameter_mm};
}
export function valveDimensionPose(segment,nodes){
 const e=segment.properties?.valveDisplayEnvelope,a=nodes[segment.startNode]?.pos,b=nodes[segment.endNode]?.pos;
 if(!e||!a||!b||!(e.heightMm>0&&e.wheelDiameterMm>0))return null;
 const axis=unit(b.map((x,i)=>x-a[i])),stem=e.stemDirection??axes[e.direction];
 if(!axis||!stem||!stem.every(Number.isFinite)||Math.abs(dot(axis,stem))>1e-8)return null;
 const up=unit(stem);if(!up)return null;
 const center=a.map((x,i)=>(x+b[i])/2),wheel=center.map((x,i)=>x+up[i]*e.heightMm);
 return {center,wheel,up,wheelDiameterMm:e.wheelDiameterMm,heightMm:e.heightMm};
}
