// Force-based flexibility integration for a linearly tapered circular reducer.
// Gauss-Legendre integration on eight subintervals avoids endpoint singularities.
const gaussX=[-.9602898564975363,-.7966664774136267,-.525532409916329,-.1834346424956498,.1834346424956498,.525532409916329,.7966664774136267,.9602898564975363];
const gaussW=[.1012285362903763,.2223810344533745,.3137066458778873,.362683783378362,.362683783378362,.3137066458778873,.2223810344533745,.1012285362903763];
export function integrate01(f){
 let total=0;
 for(let i=0;i<8;i++)for(let j=0;j<8;j++)total+=gaussW[j]*f((i+(gaussX[j]+1)/2)/8)/16;
 return total;
}
export function taperedSectionAt(a,b,t){
 const od=a.od+(b.od-a.od)*t, id=a.id+(b.id-a.id)*t;
 const A=Math.PI/4*(od*od-id*id),I=Math.PI/64*(od**4-id**4);
 return {A,I,J:2*I,Z:2*I/od};
}
export function taperFlexibility(a,b,L,E,G,factor,flex){
 const section=t=>taperedSectionAt(a,b,t);
 const axial=L*integrate01(t=>1/(E*section(t).A*factor));
 const torsion=L*integrate01(t=>1/(G*section(t).J*factor));
 const invEI=t=>flex/(E*section(t).I*factor);
 const a11=L*integrate01(t=>(1-t)**2*invEI(t)),a22=L*integrate01(t=>t*t*invEI(t)),a12=-L*integrate01(t=>t*(1-t)*invEI(t));
 const det=a11*a22-a12*a12;
 if(!(axial>0&&torsion>0&&det>0))throw Error('Invalid tapered member flexibility.');
 return {EA:L/axial,GJ:L/torsion,bending:[[a22/det,-a12/det],[-a12/det,a11/det]]};
}
export function taperedBendingStiffness(L,B){
 const T=[[1/L,1,-1/L,0],[1/L,0,-1/L,1]];
 return Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>T.reduce((v,row,a)=>v+T.reduce((s,col,b)=>s+row[i]*B[a][b]*col[j],0),0)));
}
export function frustumAreaMean(a,b){
 return Math.PI/12*(a.od*a.od+a.od*b.od+b.od*b.od-a.id*a.id-a.id*b.id-b.id*b.id);
}
export function frustumBoreMean(a,b){return Math.PI/12*(a.id*a.id+a.id*b.id+b.id*b.id);}
