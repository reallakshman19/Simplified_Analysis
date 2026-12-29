// Native radius and true source delta directions define a proposed physical
// tangent. Translate a complete unrestrained rigid chain without changing its
// dimensions; explicitly transfer the discrepancy into one next straight pipe.
const fail=reason=>({ok:false,reason}),sub=(a,b)=>a.map((v,i)=>v-b[i]),mag=v=>Math.hypot(...v),unit=v=>v.map(x=>x/mag(v)),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(v,k)=>v.map(x=>x*k);
const map=v=>[v[0],-v[2]||0,v[1]],neg=v=>v.map(x=>-x||0);
export function planNativeBendChain(native,stationRows,element,side,toleranceMm){
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||native.upAxis!=='Y'||!['INCOMING','OUTGOING'].includes(side)||!Number.isFinite(toleranceMm)||toleranceMm<=0||toleranceMm>10)return fail('Verified native geometry, explicit side and 0–10 mm review tolerance required.');
 const e=native.geometry.elements.find(x=>x.element===element),bend=native.bends.rows.find(x=>x.element===element);if(!e||!bend)return fail('Original native bend record absent.');
 const incident=node=>native.geometry.elements.filter(x=>x.from===node||x.to===node),out=incident(e.to).filter(x=>x.element!==element);
 if(out.length!==1||out[0].from!==e.to)return fail('Original bend has no unique directed carrier.');
 const q=out[0],u=unit(neg(map(e.deltaMm))),v=unit(map(q.deltaMm)),sweep=Math.PI-Math.acos(Math.max(-1,Math.min(1,dot(u,v)))),takeout=bend.radiusMm*Math.tan(sweep/2);
 if(!Number.isFinite(takeout)||takeout<=0)return fail('Original native circular tangent unavailable.');
 const stations=new Map();for(const n of stationRows){if(stations.has(n.station))return fail('Ambiguous displayed station '+n.station);stations.set(n.station,n);}
 const corner=stations.get(e.to),before=stations.get(e.from),after=stations.get(q.to);
 if(!corner||!before||!after)return fail('Original displayed corner/ports unavailable.');
 const chosen=side==='INCOMING'?before:after,other=side==='INCOMING'?after:before,which=side==='INCOMING'?e:q,dir=side==='INCOMING'?u:v,otherDir=side==='INCOMING'?v:u;
 const desired=add(corner.point,mul(dir,takeout)),movement=sub(desired,chosen.point),magnitudeMm=mag(movement);
 if(magnitudeMm<=.002||magnitudeMm>toleranceMm)return fail('Native exact tangent correction is absent or exceeds selected tolerance.');
 const otherDelta=sub(other.point,corner.point);if(mag(otherDelta)+.002<takeout||dot(unit(otherDelta),otherDir)<1-1e-8)return fail('Other bend carrier also requires separate geometric authority.');
 const hasEvidence=station=>native.rows.some(r=>r.node===station||r.cnode===station)||native.geometry.anchors.some(r=>r.node===station)||[...(native.forces?.rows??[]),...(native.displacements?.rows??[]),...(native.misc?.hangers??[])].some(r=>r.node===station);
 const rigidByElement=new Map(native.rigids.rows.map(r=>[r.element,r])),bendElements=new Set(native.bends.rows.map(r=>r.element)),moves=[],rigids=[],visited=new Set([e.to]);
 let current=chosen.station,previous=which.element,tail;
 for(let k=0;k<32;k++){
  const n=stations.get(current);if(!n||n.protected||hasEvidence(current)||visited.has(current))return fail('Rigid chain station is ambiguous or protected: '+current);
  visited.add(current);moves.push({station:current,oldPoint:n.point,newPoint:add(n.point,movement)});
  const links=incident(current).filter(x=>x.element!==previous);if(links.length!==1)return fail('Rigid chain branches or terminates at '+current);
  const edge=links[0],next=edge.from===current?edge.to:edge.from,nextNode=stations.get(next);if(!nextNode)return fail('Original chain endpoint unavailable.');
  const oldVector=sub(nextNode.point,n.point),L=mag(oldVector),r=rigidByElement.get(edge.element);
  if(r){if(Math.abs(L-r.lengthMm)>.02)return fail('Rigid chain member span differs from native body length E'+edge.element);rigids.push({element:edge.element,from:current,to:next,nativeLengthMm:r.lengthMm,oldLengthMm:L,newLengthMm:L,dryWeightN:r.weightN});previous=edge.element;current=next;continue;}
  if(!rigids.length||bendElements.has(edge.element)||edge.element===element)return fail('Chain must finish in a separate straight carrier after at least one rigid.');
  const newVector=sub(nextNode.point,add(n.point,movement)),newLength=mag(newVector);
  if(!(L>0&&newLength>0)||dot(oldVector,newVector)<=0||mag(newVector)<.001)return fail('Terminal pipe would reverse or vanish.');
  tail={element:edge.element,from:current,to:next,oldVectorMm:oldVector,newVectorMm:newVector,oldLengthMm:L,newLengthMm:newLength,fixedFarPoint:nextNode.point};break;
 }
 if(!tail)return fail('No eligible straight carrier in bounded rigid chain.');
 const arrival=add(corner.point,mul(u,takeout)),departure=add(corner.point,mul(v,takeout)),bis=unit(add(u,v)),center=add(corner.point,mul(bis,bend.radiusMm/Math.cos(sweep/2)));
 return {ok:true,schema:'cii14-exact-native-bend-chain/v1',sourceSha256:native.sourceSha256,element,sourceLine:bend.sourceLine,cornerStation:e.to,carrierElement:which.element,side,radiusMm:bend.radiusMm,angleDegrees:sweep*180/Math.PI,takeoutMm:takeout,corner:corner.point,arrival,departure,center,movementMm:movement,magnitudeMm,toleranceMm,moves,rigids,tail,authority:'EXPLICIT_NATIVE_BEND_RIGID_CHAIN_STRAIGHT_TRANSFER_ALTERNATIVE',analysisRelease:'BLOCKED'};
}
