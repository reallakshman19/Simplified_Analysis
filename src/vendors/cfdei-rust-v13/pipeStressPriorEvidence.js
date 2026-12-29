// Generated locally from frozen CFDEI TypeScript; do not edit.
                                
const row=(v        )    =>v!==null&&typeof v==="object"&&!Array.isArray(v)?v       :{};
const rows=(v        )      =>Array.isArray(v)?v.map(row):[];
const str=(v        )=>typeof v==="string"?v:"";
const finite=(v        )            =>typeof v==="number"&&Number.isFinite(v);
const digest=(v        )=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
/** Same recursively sorted JSON value as earlier paired source receipts, never a hash of edited display geometry. */
export function canonicalPriorEvidenceJson(v        )       {
 function sorted(x        )        {if(Array.isArray(x))return x.map(sorted);if(x&&typeof x==="object"){const o=row(x);return Object.fromEntries(Object.keys(o).sort().map(k=>[k,sorted(o[k])]));}return x;}
 return JSON.stringify(sorted(v));
}
                                        
                                                                                                                                                                                                                                                                                                                                                                                     
 
/** Read-only authority and capability check. This is NOT a source-to-solver converter. */
export function auditPriorColdEvidence(evidence        ,sourceHash       ,inputHash       )                       {
 const e=row(evidence),input=row(e.input),g=row(input.geometry),s=row(input.baseSettings??input.settings),nodes=rows(g.nodes),members=rows(g.segments),contacts=rows(s.contacts),laws=rows(input.laws),links=rows(s.rigidLinks),constraints=rows(s.constraints),steps=rows(input.steps);
 const issues         =[],capabilityHolds         =[],counts                      ={};
 const ids=new Set        (),memberIds=new Set        ();
 if(e.engineeringQualified!==false||e.sourceRelease!=="BLOCKED")issues.push("Prior evidence must retain explicit non-qualified and release-blocked status.");
 if(!digest(e.sourceSha256)||e.sourceSha256!==sourceHash)issues.push("Exact original CII byte digest does not match the prior receipt.");
 if(!digest(e.inputSha256)||e.inputSha256!==inputHash)issues.push("Canonical reviewed input digest does not match the prior receipt.");
 if(g.unit!=="mm"||!nodes.length||!members.length)issues.push("Nonempty original reviewed millimeter model required.");
 for(const n of nodes){const id=str(n.id);if(!id||ids.has(id)||![n.x,n.y,n.z].every(finite))issues.push("Invalid or duplicate reviewed node ID/coordinates.");ids.add(id);}
 for(const m of members){const id=str(m.id),t=str(m.type),md=row(m.meta);counts[t]=(counts[t]??0)+1;
  if(!id||memberIds.has(id)||!ids.has(str(m.startNodeId))||!ids.has(str(m.endNodeId))||m.startNodeId===m.endNodeId||!["PIPE","ELBOW","REDUCER","RIGID"].includes(t))issues.push("Invalid reviewed member ID, endpoint or type.");
  if(!finite(m.diameter)||!finite(m.thickness)||m.thickness<=0||m.diameter<=2*m.thickness||!finite(md.densityKgM3)||md.densityKgM3<=0||!finite(md.modulusMPa)||md.modulusMPa<=0||!finite(md.poisson)||md.poisson<0||md.poisson>=.5)issues.push("Invalid reviewed material or nominal annulus on "+id+".");
  memberIds.add(id);}
 const acceleration=s.accelerationMmS2;
 if(s.thermalEnabled!==false||s.pressureMPa!==undefined&&s.pressureMPa!==0||!Array.isArray(acceleration)||acceleration.length!==3||acceleration[0]!==0||acceleration[1]!==0||acceleration[2]!==-9806.65)issues.push("Evidence is not the exact supported original cold gravity reference basis.");
 const overrides=row(s.nodeOverrides),hasH=Object.values(overrides).some(v=>Object.keys(row(row(v).loads)).length>0);
 for(const [id,v] of Object.entries(overrides)){const l=row(row(v).loads);
  if(!ids.has(id)||Object.keys(row(v)).some(k=>k!=="loads")||Object.keys(l).some(k=>k!=="z")||!finite(l.z)||l.z<0)issues.push("Unsupported reviewed cold preload/override.");
 }
 const formula=s.thermalEnabled===false&&s.pressureMPa!==undefined?s.pressureMPa===0?(hasH?"W+H":"W"):null:s.thermalEnabled===false?(hasH?"W+H":"W"):null;
 if(steps.length&&(steps.length!==1||steps[0].category!=="SUSTAINED"||row(steps[0].settings).caseMechanicalFactor!==1||row(steps[0].settings).caseThermalFactor!==0||Object.keys(row(steps[0].settings)).some(k=>!["caseMechanicalFactor","caseThermalFactor"].includes(k))))issues.push("Prior reference steps are not a single exact gravity-only case.");
 for(const c of contacts){const n=c.normal;if(!ids.has(str(c.nodeId))||!str(c.id)||!Array.isArray(n)||n.length!==3||!n.every(finite)||Math.abs(Math.hypot(...n)-1)>1e-8||!finite(c.gapMm)||c.gapMm<0||!finite(c.frictionCoefficient)||c.frictionCoefficient<0||c.normalStiffnessNPerMm!=null&&(!finite(c.normalStiffnessNPerMm)||c.normalStiffnessNPerMm<=0)||c.settlementMm!=null&&c.settlementMm!==0)issues.push("Invalid original reviewed contact.");}
 for(const l of links)if(!ids.has(str(l.masterNodeId))||!ids.has(str(l.slaveNodeId))||l.masterNodeId===l.slaveNodeId||l.enabled!==true)issues.push("Invalid reviewed CNode link.");
 for(const c of constraints){const t=rows(c.terms);if(c.value!==0||t.length!==1||!ids.has(str(t[0].nodeId))||!["x","y","z","rx","ry","rz"].includes(str(t[0].dof))||t[0].coefficient!==1)issues.push("Invalid reviewed zero displacement mask.");}
 for(const l of laws)if(!ids.has(str(l.nodeId))||!finite(l.k1NPerMm)||l.k1NPerMm<=0||!finite(l.k2NPerMm)||l.k2NPerMm<0||!finite(l.fyN)||l.fyN<0)issues.push("Invalid reviewed bilinear restraint.");
 if(s.arcFormulation==="chord"&&counts.ELBOW)capabilityHolds.push("Exact prior chord discretization and source-equivalent arc loads/recovery; native-arc comparison must be separate.");
 if(counts.RIGID)capabilityHolds.push("Exact original reviewed body dry/fluid/insulation mass and COG; do not replace with dry-only or catalogue assumptions.");
 if(counts.REDUCER)capabilityHolds.push("Exact reviewed reducer taper and variable fluid/insulation mass/load basis.");
 if(links.length)capabilityHolds.push("Explicit original zero-mass CNode kinematic links and support ownership.");
 if(constraints.length)capabilityHolds.push("Exact prescribed-zero individual DOF constraints.");
 if(laws.length)capabilityHolds.push("Original signed monotonic bilinear force laws and accepted elastic/open/yield checks.");
 if(contacts.some(c=>c.normalStiffnessNPerMm==null))capabilityHolds.push("Exact ideal contact constraints: a finite penalty stiffness is not equivalent to the prior source law.");
 if(contacts.length)capabilityHolds.push("Source-equivalent signed contact stiffness, adaptive friction history and industrial precision/equilibrium.");
 capabilityHolds.push("Explicit source-bound transfer/review and signed reaction, displacement, stress comparison not yet qualified.");
 return{sourceSha256:str(e.sourceSha256),inputSha256:str(e.inputSha256),nodeCount:nodes.length,memberCount:members.length,counts,anchors:nodes.filter(n=>n.restraint==="ANCHOR").length,contacts:contacts.length,idealContacts:contacts.filter(c=>c.normalStiffnessNPerMm==null).length,finiteContacts:contacts.filter(c=>c.normalStiffnessNPerMm!=null).length,positiveFriction:contacts.filter(c=>finite(c.frictionCoefficient)&&c.frictionCoefficient>0).length,bilinearLaws:laws.length,rigidLinks:links.length,zeroMasks:constraints.length,arcFormulation:str(s.arcFormulation),caseFormula:formula,issues:[...new Set(issues)],capabilityHolds,verifiedCustody:issues.length===0};
}
