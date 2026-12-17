import {pcdCaseSettings as settingsFor,resolvePcdMemberConstitutive as resolveMemberConstitutive,pcdCircularSection as circularSection} from '../../core/pcd/pcdApi.js';

import {stiffnessChoiceKey,isStiffnessSection} from '../model/componentStiffnessChoices.js';
import {sameDimension as close} from '../../core/geometry/adapters/uxmlStiffness.js';
export function bindSourceStiffness(geometry,model,notes,choices={}){
  const declared=(model.segments??[]).filter(m=>m.sourceStiffness);
  if(!declared.length)return geometry;
  const members=new Map(declared.map(m=>[m.id,m])),nodes=new Map(geometry.nodes.map(n=>[n.id,n])),bound=new Set(),ignored=new Set();
  const segments=geometry.segments.map(s=>{
    const member=members.get(s.id),d=member?.sourceStiffness;
    if(!d)return s;
    const a=nodes.get(s.startNodeId),b=nodes.get(s.endNodeId),owner=d.owner,pipe=s.meta.pipe;
    const length=a&&b?Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z):null;
    const supportedBody=['FLANGE','VALVE'].includes(member.type)||
      (member.type==='PIPE'&&d.rigid?.basis==='CAESAR_ACCDB_UNSPECIFIED'&&member.component?.weightIncludesBody===true);
    if(d.format!=='UXML'||d.version!==1||d.basis!=='EQUIVALENT_CIRCULAR_SECTION'||!d.source?.trim?.()||
      !circularSection({od:d.section?.od_mm,wall:d.section?.wall_mm})||
      owner?.memberId!==member.id||owner.type!==member.type||!supportedBody||
      !close(owner.lengthMm,length)||!close(owner.od_mm,pipe.od_mm)||!close(owner.wall_mm,pipe.wall_mm))return s;
    const choice=choices[stiffnessChoiceKey(d)];
    if(choice?.mode==='PIPE'){ignored.add(s.id);return {...s,meta:{...s.meta,stiffnessOnly:true}};}
    const override=choice?.mode==='OVERRIDE'&&isStiffnessSection(choice.section?.od_mm,choice.section?.wall_mm);
    bound.add(s.id);
    return {...s,meta:{...s.meta,sourceStiffness:d,
      stiffnessSelection:{mode:override?'OVERRIDE':'SOURCE',section:override?choice.section:d.section}}};
  });
  const stale=declared.filter(m=>!bound.has(m.id)&&!ignored.has(m.id));
  if(stale.length)notes.push('Source stiffness not applied to '+stale.map(m=>m.id).join(', ')+': source ownership or physical section/length no longer matches. Ordinary section stiffness retained.');
  if(ignored.size)notes.push('Ordinary pipe stiffness selected for '+[...ignored].join(', ')+'. Local component stress is not evaluated.');
  if(bound.size)notes.push('Imported equivalent stiffness applied to '+[...bound].join(', ')+'. Includes any saved Params overrides. Original bore, weight and thermal strain retained. Local component stress is not evaluated.');
  return {...geometry,segments};
}

/** Use the same case-specific E and G as the frame. No gravity or pressure substitution. */
export function sourceStiffnessCases(input){
  const members=input.geometry.segments.filter(s=>s.meta.sourceStiffness);
  if(!members.length||input.processMissing.length)return input;
  const stiffnessInputs={};
  const cases=input.cases.map(c=>{
    const settings=settingsFor(input.baseSettings,c),overrides={};
    stiffnessInputs[c.id]=members.map(s=>{
      const d=s.meta.sourceStiffness,pick=s.meta.stiffnessSelection,eq=circularSection({od:pick.section.od_mm,wall:pick.section.wall_mm});
      const {E,G}=resolveMemberConstitutive(s,settings);
      const values={EA_N:E*eq.area,EIy_Nmm2:E*eq.inertia,EIz_Nmm2:E*eq.inertia,GJ_Nmm2:G*eq.polarInertia};
      if(Object.values(values).some(v=>!Number.isFinite(v)||v<=0))throw Error(s.id+': declared section produces invalid stiffness.');
      overrides[s.id]={componentStiffness:values};
      return {memberId:d.owner.memberId,solverMemberId:s.id,source:d.source,mode:pick.mode,importedSection:d.section,section:pick.section,E_MPa:E,G_MPa:G,...values};
    });
    return {...c,settings:{...c.settings,memberCaseOverrides:overrides}};
  });
  return {...input,cases,stiffnessInputs};
}
