export const isImperial=system=>['imperial','us'].includes(system);
const IMP={length:[25.4,'in'],force:[4.4482216152605,'lbf'],moment:[4.4482216152605*.0254,'lbf·in'],stress:[.006894757293168,'psi']};
const SI={length:[1,'mm'],force:[1,'N'],moment:[1,'N·m'],stress:[1,'MPa']};
export function convertDisplay(value,kind,system){const [factor,unit]=(isImperial(system)?IMP:SI)[kind]??[];return {value:Number.isFinite(value)&&factor?value/factor:null,unit:unit??null};}
export function unitOnlyChange(next,previous){if(!next||!previous||next===previous)return false;const keys=new Set([...Object.keys(next),...Object.keys(previous)]);return [...keys].every(k=>k==='projectUnitSystem'||Object.is(next[k],previous[k]));}
