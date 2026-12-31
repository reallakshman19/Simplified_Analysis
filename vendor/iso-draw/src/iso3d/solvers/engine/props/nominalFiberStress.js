// Circular-section normal stress and torsion, not an ASME code equation.
export function nominalFiberStress(axialMPa,bendingMPa,torsionMPa){
 if(![axialMPa,bendingMPa,torsionMPa].every(Number.isFinite))return null;
 const topMPa=axialMPa+bendingMPa,bottomMPa=axialMPa-bendingMPa,absoluteMPa=Math.max(Math.abs(topMPa),Math.abs(bottomMPa));
 return {topMPa,bottomMPa,absoluteMPa,vonMisesMPa:Math.hypot(absoluteMPa,Math.sqrt(3)*torsionMPa)};
}
