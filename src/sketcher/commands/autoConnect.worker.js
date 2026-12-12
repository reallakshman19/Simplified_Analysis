import {autoConnectPipes} from './professionalDraftingCommands.js';
self.onmessage=({data})=>{try{self.postMessage({result:autoConnectPipes(data)});}catch(error){self.postMessage({error:String(error?.message??error)});}};
