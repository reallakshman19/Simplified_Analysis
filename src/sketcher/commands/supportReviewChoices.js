// Prepare choices, never mutate the graph. Ambiguous or missing candidates remain
// unselected. Engineer supplies the displacement bound and explicitly applies.
export function uniqueSupportChoices(rows,limit){
 if(!Number.isFinite(limit)||limit<0)return {choices:{},ambiguous:0,missing:rows.length};
 const choices={};let ambiguous=0,missing=0;
 for(const row of rows){const eligible=row.candidates.filter(c=>Number.isFinite(c.distanceMm)&&c.distanceMm<=limit);
  if(eligible.length===1)choices[row.nodeId]=eligible[0].segmentId;
  else if(eligible.length>1)ambiguous++;else missing++;
 }
 return {choices,ambiguous,missing};
}
