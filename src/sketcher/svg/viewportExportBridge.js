// The active main viewport registers a synchronous camera getter. No window
// globals, no camera mutation or persistent UI state.
let active=null;
export function registerVectorViewport(get){active=get;return ()=>{if(active===get)active=null;};}
export function currentVectorViewport(){return active?.()??null;}
