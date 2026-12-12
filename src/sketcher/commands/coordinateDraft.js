// Parse a complete absolute XYZ edit. Empty strings are not zero.
export function parseCoordinateDraft(values){
 if(!Array.isArray(values)||values.length!==3||values.some(v=>typeof v!=='string'||!v.trim()||!Number.isFinite(Number(v))))return null;
 return values.map(Number);
}
export function samePosition(a,b){return Array.isArray(a)&&Array.isArray(b)&&a.length===3&&b.length===3&&a.every((v,i)=>v===b[i]);}
