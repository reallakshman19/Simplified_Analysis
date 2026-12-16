const statuses={'excluded-for-what-if':'Reference comparisons hidden for what-if','not-loaded':'Reference data not loaded',
 'no-case-rows':'No rows for this load case','missing-table':'CAESAR table not present','unreadable':'CAESAR table could not be read',
 'no-compatible-reference':'No compatible reference rows','unmatched':'References exist, none match calculated stations','matched':'Matched reference rows',
 'not-recovered':'Reference rows exist; nozzle loads not recovered in this view'};
export function ReviewedCaseCoverage({coverage}){
 if(!coverage)return null;
 return <section data-testid="sa-reviewed-case-coverage" className="space-y-2">
  <p>Coverage for this case only. Unmatched or unscored results are not passes. Force and moment tolerances are separate from solver equilibrium.</p>
  <div className="overflow-x-auto"><table><thead><tr>{['Result type','Calculated','Reference','Compared','Within','Outside','Unmatched: SA / reference','Unscored','Largest difference','Status'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
   <tbody>{coverage.rows.map(r=>{
    const paired=coverage.mode==='source'&&r.matched>0,scored=paired&&r.matched!==r.pairedUnscored;
    return <tr key={r.key}><th scope="row">{r.label}</th><td>{r.calculated||'—'}</td><td>{r.referenceCount??'—'}</td>
     <td>{paired?r.matched:'—'}</td><td>{scored?r.within:'—'}</td><td>{scored?r.outside:'—'}</td>
     <td>{r.missingReference===null?'—':r.missingReference+' / '+r.missingCalculation}</td><td>{paired?r.pairedUnscored:'—'}</td>
     <td>{r.maxDifference===null?'—':r.maxDifference.toFixed(3)+' '+r.units}</td>
     <td>{statuses[r.status]}{r.unusableReference>0?' · '+r.unusableReference+' reference rows rejected':''}{r.tolerance&&<><br/>{r.tolerance}</>}</td></tr>;
   })}</tbody></table></div>
  <p>Only reviewed bend sides are eligible for stress scoring; straight-pipe references are shown separately.</p>
 </section>;
}
