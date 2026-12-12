import {useAdvancedView} from '../advanced/viewStore.js';
import React from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {useAnalysisStore} from '../AnalysisStore';
import {useViewOptions} from '../view/viewOptions.js';
import {useResultView} from '../view/useResultView.js';
import {fitCamera,upVector,viewDirection} from '../view/cameraMath.js';
import {finitePoint,odMm} from '../view/vectorMath.js';
import {legendFor} from '../view/resultView.js';
import {pictureRecord,decodePicture,reportPicture} from './reportPicture.js';
import {runInputs} from './runStatus.js';
import {useComparisonPaint} from '../advanced/useComparisonPaint.js';
const custody=s=>[...runInputs(s),s.codeStress,s.viewSupportLoads];
export function PictureButton(){const {requestPicture,pictureMessage}=useViewOptions();return <span className="text-xs"><button type="button" data-testid="3d-simplified-add-picture" className="ws-btn ws-btn-sm" onClick={requestPicture}>Add picture</button> {pictureMessage}</span>;}
export function ReportCapture({displaySegments}){
 const {gl,scene,camera,size,invalidate}=useThree(),v=useResultView(),request=useViewOptions(s=>s.pictureRequest),seen=React.useRef(request),comparison=useComparisonPaint();
 React.useEffect(()=>{invalidate();},[request,invalidate]);
 useFrame(()=>{
  if(seen.current===request)return;seen.current=request;
  const s=useAnalysisStore.getState(),view=useViewOptions.getState(),a=useAdvancedView.getState();
  const failure=message=>{const now=useAnalysisStore.getState(),current=useViewOptions.getState();if(current.pictureRequest!==request)return;const retained=reportPicture(current.picture,now.analysisRevision,custody(now))?current.picture:null;current.setPicture(retained,`Picture not captured: ${message}${retained?' — previous picture retained':''}`);};
  try{
   const points=Object.values(s.nodes).map(n=>n.pos).filter(finitePoint);if(!points.length)throw Error('No model to capture');
   const scope=a.section||a.hidden.size||a.isolated||comparison?{section:a.section,hidden:[...a.hidden],isolated:a.isolated?[...a.isolated]:null,comparison:comparison?{category:a.compareCategory,revisions:a.runs.map(r=>r?.revision??null)}:null}:null;
   const copy=camera.clone();if(!scope){const pad=2.5*s.segments.reduce((m,p)=>Math.max(m,Number.isFinite(odMm(p))?odMm(p):0),0),up=upVector(s.verticalAxis),goal=fitCamera({points,pad,direction:viewDirection('iso',s.verticalAxis),up,width:size.width,height:size.height,fovDeg:copy.fov??50,ortho:copy.isOrthographicCamera});copy.position.set(...goal.position);copy.up.set(...up);copy.lookAt(...goal.target);copy.near=goal.near;copy.far=goal.far;copy.zoom=goal.zoom;copy.updateProjectionMatrix();copy.updateMatrixWorld(true);}
   gl.render(scene,copy);const dataUrl=gl.domElement.toDataURL('image/png');
   const legend=comparison?{title:`Comparison B−A · ${a.compareCategory}`,items:[{label:'Increase',color:'#ef4444'},{label:'Decrease',color:'#2563eb'},{label:'Unchanged or missing',color:'#94a3b8'}],note:'Partial view; comparison source is recorded.'}:legendFor({colorMode:s.colorMode,calcMethod:s.calcMethod,codeStress:s.codeStress,segments:displaySegments??s.segments,maxMove_mm:v.maximum,caseId:v.current?.id,deflectScale:view.showDeflected?v.factor:null,unitSystem:s.unitSystem});
   const pic=pictureRecord({dataUrl,legend,revision:s.analysisRevision,inputs:custody(s),mode:s.colorMode,scope});if(!pic)throw Error('PNG capture unavailable');
   decodePicture(dataUrl).then(ok=>{if(!ok){failure('PNG decode failed');return;}const current=useViewOptions.getState(),now=useAnalysisStore.getState();if(current.pictureRequest!==request)return;if(!reportPicture(pic,now.analysisRevision,custody(now))){failure('Model changed during capture');return;}current.setPicture(pic,scope?'Current-view picture added with scope warning':'Picture added to report');});
  }catch(error){failure(error.message);}finally{gl.render(scene,camera);}
 });return null;
}
