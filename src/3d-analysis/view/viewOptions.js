import { create } from 'zustand';
export const useViewOptions = create((set) => ({
  labelBudget:60,setLabelBudget:labelBudget=>{if(Number.isInteger(labelBudget)&&labelBudget>=1&&labelBudget<=500)set({labelBudget});},showPipeLabels:false,setShowPipeLabels:showPipeLabels=>set({showPipeLabels}),
  labels:'auto',setLabels:labels=>set({labels}),hoverTip:null,setHoverTip:hoverTip=>set({hoverTip}),
  resultCase:null,stressCategory:null,setStressCategory:stressCategory=>set({stressCategory}),
  setResultCase:resultCase=>set(state=>state.resultCase===resultCase?state:{resultCase,stressCategory:null}),
  deflectScale:null,setDeflectScale:deflectScale=>{if(deflectScale===null||Number.isFinite(deflectScale)&&deflectScale>0)set({deflectScale});},
  showLoads:false,toggleLoads:()=>set(s=>({showLoads:!s.showLoads})),supportToolKind:'anchor',setSupportToolKind:supportToolKind=>set({supportToolKind}),
  context:null,setContext:context=>set({context}),rightStart:null,setRightStart:rightStart=>set({rightStart}),
  pictureRequest:0,requestPicture:()=>set(s=>({pictureRequest:s.pictureRequest+1,pictureMessage:'Capturing…'})),picture:null,pictureMessage:'',setPicture:(picture,pictureMessage)=>set({picture,pictureMessage}),
  animateThermal:false,setAnimateThermal:animateThermal=>set({animateThermal}),thermalPeriod:1,setThermalPeriod:thermalPeriod=>{if(Number.isFinite(thermalPeriod)&&thermalPeriod>=0.1)set({thermalPeriod});},
  showDeflected: false,
  toggleDeflected: () => set((s) => ({ showDeflected: !s.showDeflected })),
  ortho:false,toggleOrtho:()=>set(s=>({ortho:!s.ortho})),
  symbolScale:1,setSymbolScale:symbolScale=>set({symbolScale}),
  showSupportTags:true,toggleSupportTags:()=>set(s=>({showSupportTags:!s.showSupportTags})),
  marqueeRect: null,
  setMarqueeRect: (marqueeRect) => set({ marqueeRect }),
}));
