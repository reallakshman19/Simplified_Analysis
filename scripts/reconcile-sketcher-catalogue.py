"""SK13: offline audit of pinned normalized reference. Never open raw source tree.
Default writes only allowlisted, source-backed missing exact keys and aggregate audit.
Use --check for deterministic verification. Reference rights remain owner-verification scoped.
"""
import argparse, collections, hashlib, json, pathlib, subprocess, re
P=argparse.ArgumentParser();P.add_argument('upstream',type=pathlib.Path);P.add_argument('--check',action='store_true');a=P.parse_args()
up=a.upstream.resolve(); root=pathlib.Path(__file__).resolve().parents[1]; local=root/'src/sketcher/masterDb/data'; dest=local/'sk13'
PIN='622edddc88d560f0228f4f19c3757c55ec352f67'; MANIFEST='dbfb712adb478d5cdbfe08153cd8584243b4e2e8682ffed2ccc2c049f3536db3'
def load(p):return json.loads(p.read_bytes())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert subprocess.check_output(['git','-C',str(up),'rev-parse','HEAD'],text=True).strip()==PIN
manifestPath=up/'data/exports/public-export-pack.manifest.json';assert sha(manifestPath)==MANIFEST
public=load(manifestPath);policy=load(up/'data/audit/source-use-policy.json');assert policy['policy']['rawSourceTreePublishedToPages'] is False
allowed={r['path'] for r in public['publicArtifacts'] if r['path'].startswith('data/normalized/')}
def nps(v):
 try:return sum(float(i.split('/')[0])/float(i.split('/')[1]) if '/' in i else float(i) for i in str(v).split('+'))
 except (ValueError,ZeroDivisionError):return None
def name(r):
 t=r.get('componentType')
 return {'PIPE':'PIPE','FITTING':r.get('subtype'),'FLANGE':'FLANGE_'+str(r.get('subtype')),'VALVE':'VALVE_'+str(r.get('valveType')),'REDUCER':'REDUCER_'+str(r.get('reducerType')),'OLET':'OLET_'+str(r.get('oletType')),'GASKET':'GASKET_'+str(r.get('subtype')),'SUPPORT':'SUPPORT'}.get(t,t or 'SUPPORT_CONFIG')
def key(r,t=None):
 t=t or name(r); ns=str(r.get('nps',r.get('largeNps',''))).split('x'); n=nps(ns[0])
 if not n or not t:return None
 if t.startswith(('FLANGE_','VALVE_')):return (t,n,str(r.get('classRating') or r.get('rating')),str(r.get('facing')))
 sch=str(r.get('schedule') or r.get('largeSchedule') or r.get('scheduleOrRating')).upper()
 if t=='OLET_WELDOLET':sch=sch.removeprefix('SCH')
 if t=='TEE_REDUCING':return(t,n,sch,nps(ns[1] if len(ns)>1 else r.get('branchNps')))
 if t.startswith('REDUCER_'):return(t,n,sch,nps(r.get('smallNps') or r.get('branchNps')),str(r.get('smallSchedule')).upper())
 return (t,n,sch)
existing=collections.defaultdict(list)
for f in sorted(local.glob('*.json')):
 for r in load(f)['rows']:existing[key(r)].append((str(f.relative_to(root)),r))
for f in sorted((local/'extended').glob('*.json')):
 if f.name=='manifest.json':continue
 d=load(f);t=d['family']
 for row in d['rows']:
  r=dict(zip(d['columns'],row));existing[key(r,t)].append((str(f.relative_to(root)),r))
for f in sorted((root/'src/vendors/pcd/data/normalized').glob('*flanges*.json')):
 for r in load(f)['rows']:existing[key(r)].append((str(f.relative_to(root)),r))
groups=collections.defaultdict(list);counts=collections.Counter();unlisted={};inputs={}
for f in sorted((up/'data/normalized').glob('*.json')):
 x=load(f); rows=x.get('rows',[])
 rel=str(f.relative_to(up))
 if rel not in allowed:unlisted[f.name]=len(rows);continue # counts only, no values/keys exported
 inputs[rel]={'sha256':sha(f),'rows':len(rows)}
 for r in rows:
  t=name(r);counts[t]+=1;k=key(r)
  if k:groups[k].append((rel,r))
def scalar(r,k,weight=False,flat=False):
 if flat:v,b=r.get(k),r.get('valueBasis',{}).get(k)
 else:
  x=(r.get('weights' if weight else 'dimensions') or {}).get(k)
  if not isinstance(x,dict):return None
  v,b=x.get('value'),x.get('basis')
 if b not in ('SOURCE_VALUE','DERIVED_VALUE') or type(v) not in (int,float) or v<0 or (not weight and v==0):return None
 return [v,b,k]
def dims(t,r):
 if t.startswith('FLANGE_'):
  m={'thickness_mm':'flangeThicknessMm','flange_od_mm':'flangeOdMm','blind_thickness_mm':'blindThicknessMm','wn_length_mm':'wnLengthMm','hub_mm':'hubXMm','weld_dia_mm':'weldDiaMm','componentWeight_kg':'weightKg'}
  return {k:v for k,s in m.items() if (v:=scalar(r,s,weight=k=='componentWeight_kg',flat=True))}
 if t.startswith('VALVE_'):
  s={'RF':'faceToFaceRfMm','RTJ':'faceToFaceRtjMm','BW':'buttWeldLengthMm','NA':'faceToFaceMm'}.get(r.get('facing'))
  m={'faceToFace_mm':s,'height_mm':'heightMm','handwheelDiameter_mm':'handwheelDiaMm'}
  out={k:v for k,s in m.items() if s and (v:=scalar(r,s))}
  w={'RF':'rfRtjKg','RTJ':'rfRtjKg','BW':'buttWeldKg','NA':'waferKg'}.get(r.get('facing'))
  if w and (v:=scalar(r,w,weight=True)):out['componentWeight_kg']=v
  return out
 if t.startswith('OLET_'):
  m={'height_mm':'heightAMm','od_mm':'odMm','hole_mm':'holeMm','socket_bore_mm':'socketBoreMm','socket_depth_mm':'socketDepthMm','socket_od_mm':'socketOdMm','thread_length_mm':'threadLengthMm','thread_pitch_mm':'threadPitchMm','inner_bore_mm':'innerBoreMm'}
  out={k:v for k,s in m.items() if (v:=scalar(r,s))}
  if v:=scalar(r,'weightKg',weight=True):out['componentWeight_kg']=v
  return out
 if t.startswith('REDUCER_'):
  m={'od_mm':'largeEndOdMm','small_od_mm':'smallEndOdMm','overallLength_mm':'overallLengthMm'}
  out={k:v for k,s in m.items() if (v:=scalar(r,s))}
  if v:=scalar(r,'weightKg',weight=True):out['componentWeight_kg']=v
  return out
 if t.startswith(('ELBOW_','TEE_')) or t=='CAP':
  m={'od_mm':'odMm','angle_deg':'angleDeg','c2e_mm':'centerToEndMm','branchC2e_mm':'branchCenterToEndMm','overCap_mm':'overCapMm','overCapE1_mm':'overCapE1Mm','developedLength_mm':'developedLengthMm'}
  out={k:v for k,s in m.items() if (v:=scalar(r,s))}
  if v:=scalar(r,'weightKg',weight=True):out['componentWeight_kg']=v
  return out
 if t=='PIPE':
  return {k:v for k,s in {'od_mm':'odMm','wall_mm':'wallMm','kg_per_m':'weightKgPerM'}.items() if (v:=scalar(r,s,weight=k=='kg_per_m',flat=True))}
 return {}
def provenance(f,r):
 return {'id':r.get('id'),'path':f,'sha256':inputs[f]['sha256'],'row':r.get('sourceRowNumber',r.get('sourceRow')),'dataset':r.get('datasetVersion'),'source':pathlib.PurePosixPath(r['source']).name if r.get('source') else None,'status':r.get('dataStatus')}
def signature(t,r):return json.dumps({'dn':r.get('dn'),'dims':dims(t,r)},sort_keys=True)
def geometry(t,d):
 # Only new exact records accepted by existing dimensional placement logic; all
 # other kinds reference-only. New fitting mechanics are explicitly unqualified.
 if t=='FLANGE_WN':return all(d.get(k,[0,''])[1]=='SOURCE_VALUE' for k in ('thickness_mm','flange_od_mm','wn_length_mm','hub_mm','weld_dia_mm')) and d['wn_length_mm'][0]>d['thickness_mm'][0] and d['flange_od_mm'][0]>=d['hub_mm'][0]>=d['weld_dia_mm'][0]
 if t=='FLANGE_BLIND':return all(d.get(k,[0,''])[1]=='SOURCE_VALUE' for k in ('blind_thickness_mm','flange_od_mm'))
 if t=='VALVE_GATE':return 'faceToFace_mm' in d
 return False
projection=collections.defaultdict(list);holds=[];stats={};field_conflicts=[];legacy_field_differences=[]
for t,count in sorted(counts.items()):
 g=[(k,v) for k,v in sorted(groups.items(),key=lambda kv:str(kv[0])) if k[0]==t]
 represented=0;new=0;geom=0;conf=0;excluded=0; fieldCounts=collections.Counter();geometryKeys=0;massKeys=0;ambiguousFields=0;legacyDifferences=0
 for k,vs in g:
  if k in existing:represented+=1
  available=collections.defaultdict(set)
  for _,r in vs:
   for field,v in dims(t,r).items():available[field].add(v[0])
  for field,values in available.items():
   fieldCounts[field]+=1
   if len(values)>1:
    ambiguousFields+=1
    field_conflicts.append({'key':list(k),'field':field,'publicValues':sorted(values)})
  if 'componentWeight_kg' in available or 'kg_per_m' in available:massKeys+=1
  if any(f not in ('componentWeight_kg','kg_per_m') for f in available):geometryKeys+=1
  if k in existing:
   legacy=collections.defaultdict(set)
   for _,r in existing[k]:
    for field,v in (r.get('dims') or dims(t,r)).items():
     if isinstance(v,list) and len(v)>1 and v[1] in ('SOURCE_VALUE','DERIVED_VALUE'):legacy[field].add(v[0])
   for field in sorted(available.keys() & legacy.keys()):
    if available[field]!=legacy[field]:
     legacyDifferences+=1
     legacy_field_differences.append({'key':list(k),'field':field,'publicValues':sorted(available[field]),'legacyValues':sorted(legacy[field])})
  # For flange duplicates, compare actual valued fields and basis, not row IDs.
  # Some revised source rows have missing field-basis metadata: distinguish
  # incompatible sourced physical length values from absent/incomplete metadata.
  if t=='FLANGE_WN':
   lengths={r.get('wnLengthMm') for _,r in vs if r.get('valueBasis',{}).get('wnLengthMm')=='SOURCE_VALUE' and r.get('wnLengthMm',0)>0}
   if len(lengths)>1:
    holds.append({'key':list(k),'reason':'CONFLICTING_SOURCE_WN_LENGTH','alternatives':[{'provenance':provenance(f,r),'wnLength_mm':r.get('wnLengthMm')} for f,r in vs]});conf+=1
    continue
  if k in existing:continue
  if t not in {'FLANGE_WN','FLANGE_BLIND','FLANGE_SO','VALVE_GATE','OLET_SOCKOLET','OLET_THREDOLET','OLET_ELBOLET'}:
   excluded+=1;continue
  valid=[(f,r) for f,r in vs if r.get('dataStatus') in ('READY','PARTIAL') and all(provenance(f,r).get(v) is not None for v in ('id','row','dataset','source'))]
  if not valid or len({signature(t,r) for f,r in valid})!=1:
   excluded+=1;continue
  f,r=valid[0];d=dims(t,r);gok=geometry(t,d)
  projection[t].append({'key':list(k),'id':r['id'],'dn':r.get('dn'),'status':r['dataStatus'],'dimensions':d,'geometry':gok,'provenance':[provenance(f,r) for f,r in valid]});new+=1;geom+=int(gok)
 stats[t]={'publicRows':count,'publicExactKeys':len(g),'representedByLegacyKey':represented,'missingBefore':len(g)-represented,'addedExactKeys':new,'geometryEligible':geom,'referenceOnly':new-geom,'conflictHolds':conf,'unresolvedMissingExactKeys':excluded,'withoutExactKey':count-sum(len(v) for _,v in g),'sourceFieldKeyCounts':dict(fieldCounts),'keysWithAnyGeometryField':geometryKeys,'keysWithMassField':massKeys,'conflictingPublicFields':ambiguousFields,'legacyFieldDifferences':legacyDifferences}
# Preserve explicitly historical non-listed data, do not promote any of it.
summary={'schema':'sk13-public-reconciliation/v1','referenceCommit':PIN,'manifestSha256':MANIFEST,'sourceUsePolicySha256':sha(up/'data/audit/source-use-policy.json'),'sourcePolicyStatus':policy['status'],'publicNormalizedRows':sum(counts.values()),'nonlistedNormalizedRows':sum(unlisted.values()),'entireNormalizedRows':sum(counts.values())+sum(unlisted.values()),'nonlistedCountsOnly':unlisted,'publicInputs':inputs,'families':stats,'legacyProjectionCount':sum(len(v) for k,v in existing.items() if k),'legacyUniqueKeys':len([k for k in existing if k]),'holds':holds,'publicFieldConflicts':field_conflicts,'legacyFieldDifferences':legacy_field_differences,'supplementFiles':{}}
dest.mkdir(exist_ok=True)
def write(p,data):
 raw=(json.dumps(data,sort_keys=True,separators=(',',':'))+'\n').encode()
 if a.check:assert p.read_bytes()==raw,p
 else:p.write_bytes(raw)
 return hashlib.sha256(raw).hexdigest()
for t,rows in sorted(projection.items()):
 fn=t+'.json';h=write(dest/fn,rows);summary['supplementFiles'][t]={'file':fn,'count':len(rows),'sha256':h}
write(dest/'manifest.json',summary)
print('PUBLIC',summary['publicNormalizedRows'],'UNLISTED',summary['nonlistedNormalizedRows'],'TOTAL',summary['entireNormalizedRows'],'NEW',sum(v['addedExactKeys'] for v in stats.values()),'GEOMETRY',sum(v['geometryEligible'] for v in stats.values()),'HOLDS',len(holds))
for t,s in stats.items():print(t,s)
