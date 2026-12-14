// Comparison only: never import this module into the solver or pass its output to one.
const fields=['sifInPlane','sifOutOfPlane','sifTorsional','kInPlane','kOutOfPlane'];
const isFiniteNumber=Number.isFinite;
const counts=new Map([['none',0],['1-single',1],['2-double',2]]);
const unique=(rows,match)=>{const found=rows.filter(match);return found.length===1?found[0]:null;};
const number=/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u;
const resolution=s=>10**-(s.split('.')[1]?.length??0);
export function readCaesarBendRanges(report){
 const lines=String(report).split(/\r?\n/u), rows=[],locations=[];
 for(let i=0;i<lines.length;i++)if(/^\s*CAESAR II\s+MISC\.\s+BEND REPORT\s*$/iu.test(lines[i]))locations.push(i);
 for(const heading of locations){
  const header=lines.slice(heading+1,heading+16).findIndex(l=>/^\s*BEND\s+FLANGE\s+h\s+SIFi\s+SIFo\s+SIFt\s+FLEXi\s+FLEXo\s*$/u.test(l));
  if(header<0)continue;
  for(let i=heading+header+2;i<lines.length;i++){
   const t=lines[i].trim();
   if(!t||/^[-\s]+$/u.test(t)){if(rows.at(-1)?.line===i)break;continue;}
   const m=t.match(/^(\d+)\s+(\S+)\s+(\S+)\s+(.+)$/u);
   if(!m||!counts.has(m[2].toLowerCase())||!number.test(m[3]))break;
   const parts=m[4].split(/\s*->\s*|\s+/u);
   if(parts.length!==10||!parts.every(p=>number.test(p)&&isFiniteNumber(Number(p))))break;
   const factors={};
   fields.forEach((name,j)=>{
    const tokens=parts.slice(j*2,j*2+2).sort((a,b)=>Number(a)-Number(b));
    factors[name]={min:Number(tokens[0]),max:Number(tokens[1]),printed:tokens};
   });
   rows.push({node:Number(m[1]),flangedEnds:counts.get(m[2].toLowerCase()),line:i+1,factors});
  }
 }
 return rows;
}
function rangeEvidence(value,range,reason){
 const sa=isFiniteNumber(value)?value:null;
 if(reason||!range||sa===null)return {status:sa===null?'unavailable':'diagnostic',sa,reason:reason??'No comparable factor.'};
 const [lo,hi]=range.printed.map(resolution);
 // A rounded endpoint is evidence of an interval, not an exact case value.
 const within=sa>=range.min-lo/2-1e-12&&sa<=range.max+hi/2+1e-12;
 return {status:'compared',kind:'printed range, not case-specific',sa,caesar:range,withinPrintedPrecision:within};
}
export function buildReviewedSustainedLedger({source,project,result,reference,report}){
 const ranges=readCaesarBendRanges(report), submitted=project.sustainedReplay;
 const sameCase=result.caseId==='BM3-L'+submitted.caseNumber&&source.pressureCase===submitted.expression&&
  source.edition===project.edition&&source.bourdon===project.bourdon&&source.ambientC===submitted.ambientC;
 const stressRows=result.sustainedStress?.declared??[];
 const bends=result.bendFactors.map(b=>{
  const count=b.flangedEnds?.count??null, reportRows=ranges.filter(r=>r.node===Number(b.node));
  const out=reportRows.length===1?reportRows[0]:null;
  const reason=!sameCase?'Run does not match the bound source case.':
   count===null?'Source flange count is unknown.':
   reportRows.length>1?'Ambiguous OUT bend rows.':
   out&&out.flangedEnds!==count?'ACCDB and OUT flange counts disagree.':null;
  const referenceScope=b.caseSif?.category==='Sustained'&&b.caseSif.slot===1&&
   isFiniteNumber(b.pressureMPa)&&Math.abs(b.pressureMPa-b.caseSif.pressureMPa)<1e-9;
  const values=[b.caseSif?.inPlane,b.caseSif?.outOfPlane,b.caseSif?.torsional,b.flexibilityInPlane,b.flexibilityOutOfPlane];
  const factors=Object.fromEntries(fields.map((k,i)=>[k,rangeEvidence(values[i],out?.factors[k],reason??(!referenceScope?'Not the reviewed P1 sustained factor basis.':null)??(!out?'No exact OUT bend range.':null))]));
  const refs=reference.filter(r=>r.owner===b.owner);
  const computed=stressRows.filter(r=>r.id===b.owner||r.id.startsWith(b.owner+'-'));
  const points=[...new Set([...computed.map(s=>s.id),...refs.map(s=>s.id)])].map(id=>{
   const row=unique(computed,r=>r.id===id), ref=unique(refs,r=>r.id===id);
   const sa=isFiniteNumber(row?.stressMPa)?row.stressMPa:null;
   const basis={id,section:row?.station??ref?.station??null,caesarNode:ref?.node??null,
    sourceRow:ref?.sourceRow??null};
   if(reason)return {...basis,status:sa===null?'unavailable':'diagnostic',sa,reason};
   if(ref?.straight)return {...basis,status:'reference-only',caesarMPa:ref.stressMPa};
   if(!referenceScope||sa===null||!isFiniteNumber(ref?.stressMPa))return {...basis,status:sa===null?'unavailable':'diagnostic',sa,
    reason:row?.reason??'No unique, matching native and CAESAR stress section.'};
   const deltaMPa=sa-ref.stressMPa;
   return {...basis,status:'compared',saMPa:sa,caesarMPa:ref.stressMPa,deltaMPa,
    absolutePercentDifference:ref.stressMPa===0?null:Math.abs(deltaMPa/ref.stressMPa)*100};
  });
  return {owner:b.owner,bendNode:b.node,inputTable:'INPUT_BENDS',pointer:b.flangedEnds?.pointer??null,
   flangeCount:count,physicalFlangeSide:null,flangeSideNote:'These records do not establish which tangent is flanged.',
   pressureMPa:b.pressureMPa,reportLine:out?.line??null,factors,points};
 });
 const statuses=bends.flatMap(b=>b.points.map(p=>p.status));
 return {schema:'sa-reviewed-sustained-ledger/v1',source,caseNumber:submitted.caseNumber,caseId:result.caseId,
  expression:submitted.expression,residualN:result.residual,summary:Object.fromEntries(
   ['compared','diagnostic','unavailable','reference-only'].map(s=>[s,statuses.filter(x=>x===s).length])),bends};
}

