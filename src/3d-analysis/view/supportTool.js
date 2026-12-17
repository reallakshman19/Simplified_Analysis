import {finitePoint,sub,dot,add,mul,norm} from './vectorMath.js';
export const HANGER_PRESET = 'spring-hanger';
export const SUPPORT_OPTIONS=['anchor','rest','guide','spring',HANGER_PRESET,''];
export const supportOptionLabel = value => value === HANGER_PRESET ? 'Variable spring hanger' : value || 'None';
export function splitPoint(a,b,p,minLength=1){if(![a,b,p].every(finitePoint))return null;const d=sub(b,a),l=norm(d);if(l<2*minLength)return null;const t=dot(sub(p,a),d)/(l*l);if(t<minLength/l||t>1-minLength/l)return null;return add(a,mul(d,t));}
export function historyKey(e){if(e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||e.altKey||!(e.ctrlKey||e.metaKey))return null;const k=e.key.toLowerCase();return k==='z'?(e.shiftKey?'redo':'undo'):k==='y'&&!e.shiftKey?'redo':null;}
export function contextAllowed(start,end){return start?.length===2&&end?.length===2&&Math.hypot(end[0]-start[0],end[1]-start[1])<=4;}
export function rowTarget(id,kind,nodes,segments){
 if(kind==='node')return Object.hasOwn(nodes,id)?{kind,id}:null;
 const matches=segments.filter(s=>s.id===id).length;
 if(kind==='code'){
  const corner=/^elbow (.+)$/.exec(id)?.[1];
  if(corner&&Object.hasOwn(nodes,corner)){if(matches)return null;return {kind:'node',id:corner};}
  kind='pipe';
 }
 return kind==='pipe'&&matches===1?{kind,id}:null;
}
