import {useEffect,useState,useSyncExternalStore} from 'react';
import {useAppStore} from '../../store/appStore.js';
import {useSketchStore} from '../../sketcher/SketcherStore.js';
import {useExtendedStore} from '../../calc-extended/store/useExtendedStore.js';
import {usePipeRackStore} from '../../piperack/store/usePipeRackStore.js';
import {inputKey,resultFreshness} from './calculationRevision.js';
const records=new Map(); // one historical snapshot per workspace, retained across navigation
const stores=[useAppStore,useSketchStore,useExtendedStore,usePipeRackStore];
const subscribe=notify=>{const unsub=stores.map(s=>s.subscribe(notify));return ()=>unsub.forEach(u=>u());};
export const calculationSession=()=>useExtendedStore.getState().projectLoadSequence??0;
export function currentInputKey(readInput){try{return inputKey(readInput(),calculationSession());}catch{return null;}}
export function markEngineeringDraftChanged(scope){const app=useAppStore.getState();if(app.activeReportContext?.moduleId===scope&&!app.resultsStale)app.markResultsStale();}
export function useEngineeringCalculation(scope,readInput){
 const currentKey=useSyncExternalStore(subscribe,()=>currentInputKey(readInput));
 const [record,setRecord]=useState(()=>records.get(scope)??null);
 const setLast=next=>{if(next)records.set(scope,next);else records.delete(scope);setRecord(next);};
 const freshness=resultFreshness(record,currentKey);
 useEffect(()=>{if(freshness==='HISTORICAL')markEngineeringDraftChanged(scope);},[scope,freshness]);
 return {record,setLast,currentKey,freshness};
}
