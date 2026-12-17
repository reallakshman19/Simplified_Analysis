// Explicit measured axial section. Never synthesize missing catalogue dimensions.
const types=new Set(['CAP','FLANGE','FLANGE_WN','FLANGE_BLIND','REDUCER','VALVE','VALVE_GATE','VALVE_GLOBE','VALVE_CHECK','VALVE_BALL']);
export const supportsRevolvedProfile=s=>types.has(String(s?.properties?.type??s?.type??'').toUpperCase());
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const between=(a,b,c)=>c[0]>=Math.min(a[0],b[0])&&c[0]<=Math.max(a[0],b[0])&&c[1]>=Math.min(a[1],b[1])&&c[1]<=Math.max(a[1],b[1]);
function intersects(a,b,c,d){
 const x=orient(a,b,c),y=orient(a,b,d),z=orient(c,d,a),w=orient(c,d,b);
 return (x===0&&between(a,b,c))||(y===0&&between(a,b,d))||(z===0&&between(c,d,a))||(w===0&&between(c,d,b))||(Math.sign(x)!==Math.sign(y)&&Math.sign(z)!==Math.sign(w));
}
export function validateRevolvedProfile(p){
 if(!p||typeof p.source!=='string'||!p.source.trim()||!Number.isFinite(p.lengthMm)||p.lengthMm<=0||!Number.isInteger(p.radialSegments)||p.radialSegments<8||p.radialSegments>256)return false;
 const q=p.points;if(!Array.isArray(q)||q.length<4||q.length>512||q.some(a=>!Array.isArray(a)||a.length!==2||!a.every(Number.isFinite)||a[0]<0||a[1]<0||a[1]>p.lengthMm))return false;
 if(q[0].some((v,i)=>v!==q.at(-1)[i])||Math.min(...q.map(a=>a[1]))!==0||Math.max(...q.map(a=>a[1]))!==p.lengthMm)return false;
 let area=0;const n=q.length-1;
 for(let i=0;i<n;i++){const a=q[i],b=q[i+1];if(a.every((v,k)=>v===b[k]))return false;area+=a[0]*b[1]-b[0]*a[1];
  for(let j=i+2;j<n;j++){if(i===0&&j===n-1)continue;if(intersects(a,b,q[j],q[j+1]))return false;}
 }
 return Number.isFinite(area)&&area!==0;
}
export function makeRevolvedProfile(s,lengthMm,source,sectionText,radialSegments){
 if(!supportsRevolvedProfile(s))return null;
 const points=sectionText.trim().split(/\n/).map(l=>l.trim().split(/[\s,]+/).map(Number));
 const p={schema:'measured-revolved-profile/v1',source:source.trim(),lengthMm,points,radialSegments};
 return validateRevolvedProfile(p)?p:null;
}
export const hasAuthoredProfile=s=>supportsRevolvedProfile(s)&&validateRevolvedProfile(s.properties?.authoredRevolvedProfile);
