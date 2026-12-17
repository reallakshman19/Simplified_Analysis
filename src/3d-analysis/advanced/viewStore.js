import {create} from 'zustand';
export const useAdvancedView=create(set=>({
  instancedPipes:false,setInstancedPipes:instancedPipes=>set({instancedPipes}),
  showEquipment:false,setShowEquipment:showEquipment=>set({showEquipment}),
  showPumpConnections:true,setShowPumpConnections:showPumpConnections=>set({showPumpConnections}),
  showHangers:true,setShowHangers:showHangers=>set({showHangers}),
  modeId:null,modeAmplitude:null,modePeriod:null,setModeId:modeId=>set({modeId}),setModeAmplitude:modeAmplitude=>set({modeAmplitude}),setModePeriod:modePeriod=>set({modePeriod}),
  hidden:new Set(),isolated:null,section:null,demand:false,measurement:[null,null],runs:[null,null],compareFamily:'stress',compareField:'ratio',comparePaint:false,compareCategory:'SUS',setComparePaint:(comparePaint,compareCategory)=>set({comparePaint,compareCategory}),
  hide:ids=>set(s=>({hidden:new Set([...s.hidden,...ids])})),isolate:ids=>set({isolated:new Set(ids),hidden:new Set()}),
  resetVisibility:()=>set({hidden:new Set(),isolated:null,section:null}),setSection:section=>set({section}),setDemand:demand=>set({demand}),
  setPoint:(i,id)=>set(s=>({measurement:s.measurement.map((v,j)=>i===j?id:v)})),
  setRun:(i,run)=>set(s=>({runs:s.runs.map((r,j)=>j===i?run:r)})),
  setComparison:(compareFamily,compareField)=>set({compareFamily,compareField}),
}));
