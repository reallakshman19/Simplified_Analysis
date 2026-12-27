// R3F Canvas.configure() is async. Canvas's internal onCreated may run
// after React has unmounted and cleared its container ref. R3F's default
// connect calls target.addEventListener unconditionally. Do not connect an
// absent/retired DOM element; a current Canvas still gets the same events.
export function guardCanvasEventManager(manager){
 const connect=manager.connect,disconnect=manager.disconnect;
 return {...manager,connect(target){
  if(!target||typeof target.addEventListener!=='function'||typeof target.removeEventListener!=='function'||target.isConnected===false){
   disconnect?.call(manager);
   return;
  }
  return connect?.call(manager,target);
 }};
}
