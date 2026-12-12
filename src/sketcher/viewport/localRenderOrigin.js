// Keep authoritative engineering coordinates in double precision. Only GPU
// instance translations and float32 vertex positions are relative to an origin.
export function localRenderPoint(point,origin){return point.map((v,i)=>v-origin[i]);}
export function renderOrigin(point){return Array.isArray(point)&&point.length===3&&point.every(Number.isFinite)?[...point]:[0,0,0];}
