import json,re,math,hashlib,glob
from pathlib import Path
import argparse
parser=argparse.ArgumentParser(description='Review-only source result station map; all files must be owner-authorized.')
parser.add_argument('--datasets',type=Path,required=True,help='Directory with private compiled full frames and source table extracts')
parser.add_argument('--sources',type=Path,required=True,help='Original owner ACCDB and OUT directory')
parser.add_argument('--model',required=True,help='Exact local stem, not included in this repository')
parser.add_argument('--case',type=int,required=True)
args=parser.parse_args()
P=args.datasets; root=args.sources
def read(p):return json.loads(p.read_text())
def unique(rows,label):
 if len(rows)!=1:raise ValueError(f'{label}: expected one, found {len(rows)}')
 return rows[0]
def nn(x):return int(x.replace('N:',''))
def reportBends(report):
 # First matching original From/To input block only, separate from later summaries.
 start=None; records={}
 for ix,l in enumerate(report.splitlines()):
  m=re.match(r'^\s*From\s+(\d+)\s+To\s+(\d+)\s+',l,re.I)
  if m:start=(int(m[1]),int(m[2]));saw_bend=False;continue
  if start is None:continue
  if re.search(r'BEND at "TO" end',l,re.I):saw_bend=True;continue
  if not saw_bend:continue
  m=re.search(r'Radius\s*=\s*([0-9.,]+)\s*mm\.\s*\([^)]*\)\s*Bend Angle\s*=\s*([.\d]+)',l,re.I)
  if not m: continue
  angle=float(m[2]); radius=float(m[1].replace(',','')); positions=[(float(a),int(b)) for line in report.splitlines()[ix:ix+3] for a,b in re.findall(r'Angle/Node\s*@\d+\s*=\s*([.\d]+)\s+(\d+)',line,re.I)]
  if not positions: positions=[]
  current={'from':start[0],'to':start[1],'radiusMm':radius,'angleDeg':angle,'positions':positions,'reportLine':ix+1}
  if start in records:
   old=records[start];assert all(current[k]==old[k] for k in ['radiusMm','angleDeg','positions']),f'contradictory source report rows {start}'
  else:records[start]=current
  start=None
 return records
def reportTees(report):
 lines=report.splitlines();out={}
 for i,l in enumerate(lines[:-1]):
  m=re.search(r'Tee Node=\s*(\d+)\s*\|\s*Type\s*=\s*([\d.]+)',l,re.I)
  if m:
   q=re.search(r'Srf.Node=\s*(\d+)',lines[i+1],re.I)
   if q:
    node=int(m[1]);surface=int(q[1]);rp=re.search(r'\brp\s*=\s*([.\d]+)\s*mm\.',lines[i+2],re.I);x={'center':node,'surface':surface,'type':m[2],'reportLine':i+1,'reportedRpMm':float(rp[1]) if rp else None}
    assert node not in out or out[node]['surface']==surface
    out[node]=x
 return out
for name,case in [(args.model,args.case)]:
 d=read(P/f'{name}-L{case}-full.json');src=read(P/f'{name}-stress-source.json');inputs=read(P/f'{name}-inputs.json')
 report=(root/f'{name}.OUT').read_bytes().decode('latin1')
 br=reportBends(report);tr=reportTees(report);geom=d['input']['geometry']; segments={s['id']:s for s in geom['segments']}; nodes={n['id']:n for n in geom['nodes']}
 print(name,'report bend keys',list(br),'tee',tr)
 # Bind report source records independently to exact input owner.
 bm={}; sourceMap={}
 def put(k,v):
  if k in sourceMap:
   assert sourceMap[k]==v, (k,sourceMap[k],v)
  sourceMap[k]=v
 for b in src['bends']:
  owner=b['owner'];mem=unique([m for m in src['members'] if m['id']==owner.replace('BEND-','E')],owner)
  a,z=nn(mem['from']),nn(mem['to']); raw=unique([r for r in inputs['INPUT_BASIC_ELEMENT_DATA'] if r['FROM_NODE']==a and r['TO_NODE']==z],f'member {a}>{z}')
  decl=unique([r for r in inputs['INPUT_BENDS'] if r['BEND_PTR']==raw['BEND_PTR']==b['flangedEnds']['pointer']],owner)
  arc=unique([s for s in geom['segments'] if s['meta'].get('elbow',{}).get('sourceElbowId')==owner],owner)
  row=br.get((a,z))
  assert row, ('missing original OUT bend',a,z)
  assert abs(row['angleDeg']-abs(arc['meta']['arc']['sweepRad'])*180/math.pi)<.01, (row,arc['meta']['arc'])
  assert abs(row['radiusMm']-decl['RADIUS'])<.002
  decpos={int(decl[f'NODE{i}']):float(decl[f'ANGLE{i}']) for i in range(1,4) if decl[f'NODE{i}']>0}
  assert set(decpos)=={n for deg,n in row['positions']},(decl,row)
  for deg,n in row['positions']:assert abs(decpos[n]-deg)<.01 or abs(decpos[n]+2.0202)<.0001,(decl,row)
  positions=sorted(row['positions']);bm[z]={'owner':owner,'parent':arc['id'],'sourceRow':row,'pointer':raw['BEND_PTR'],'inputOwner':mem['id'],'positions':positions}
  for deg,n in [*positions,(row['angleDeg'],z)]:put(n,{'kind':'ARC','owner':owner,'parent':arc['id'],'fraction':deg/row['angleDeg'],'angleDeg':deg,'sourceReportLine':row['reportLine']})
 for t in tr.values():
  cen,srf=t['center'],t['surface']; matches=[s for s in geom['segments'] if s['meta'].get('sourceTeeEnd',{}).get('nodeId')==f'N:{cen}']
  s=unique(matches,f'tee center {cen}'); meta=s['meta']['sourceTeeEnd'];assert meta['branchId']==s['id']
  put(srf,{'kind':'TEE_SURFACE','parent':s['id'],'center':f'N:{cen}','side':meta['end'],'offsetMm':meta['offsetMm'],'sourceReportLine':t['reportLine']})
 for mem in src['members']:
  for k in ('from','to'):
   n=nn(mem[k]); nid=mem[k]
   if n in sourceMap:continue
   assert nid in nodes,(name,nid)
   put(n,{'kind':'NODE','node':nid})
 # Map exact output rows to source member and corresponding physical end.
 # Source member subdivisions are from explicit OUT arc reporting nodes and tee surface records.
 pieces={}
 def add(a,b,left,right,owner):
  assert a!=b
  if (a,b) in pieces:raise ValueError(('ambiguous source result pair',a,b,pieces[(a,b)],owner))
  pieces[a,b]={'from':a,'to':b,'owner':owner,'F':left,'T':right}
 for mem in src['members']:
  a,z=nn(mem['from']),nn(mem['to']);s=segments[mem['id']]
  raw=unique([r for r in inputs['INPUT_BASIC_ELEMENT_DATA'] if r['FROM_NODE']==a and r['TO_NODE']==z],f'member {a}>{z}')
  typ='RIGID' if raw['RIGID_PTR']>0 else 'REDUCER' if raw['REDUCER_PTR']>0 else 'STRAIGHT'
  def pipe(side):return {'kind':typ,'parent':mem['id'],'side':side,'sourceNode':a if side=='START' else z}
  pts=[a];left=[pipe('START')];right=[pipe('START')]
  t=s['meta'].get('sourceTeeEnd')
  if t and nn(t['nodeId']) in tr:
   node=nn(t['nodeId']); sf=tr[node]['surface'];side=t['end']
   if side=='START':
    # First virtual offset row belongs to center/branch, next starts at surface.
    left[0]={'kind':'TEE_CENTER','parent':mem['id'],'side':'START','sourceNode':a}
    pts.append(sf);left.append({'kind':'TEE_SURFACE','parent':mem['id'],'side':'START','sourceNode':sf});right.append(left[-1])
   else:assert side=='END' and node==z
  if z in bm and bm[z]['inputOwner']==mem['id']:
   b=bm[z]
   def arc(val,side):return {'kind':'ARC','parent':b['parent'],'owner':b['owner'],'side':side,'fraction':val/b['sourceRow']['angleDeg']}
   # In two INLET jobs source E13 is a sub-micrometre tangent rounding remainder.
   # When no inlet tag is declared and the source FROM lies on the inlet
   # within the disclosed 0.005 mm geometry precision, recover the arc start
   # for the SOURCE bend-side section rather than pretending it is plain pipe.
   start,end=nodes[s['startNodeId']],nodes[s['endNodeId']]
   tangent_gap=math.dist([start[k] for k in ('x','y','z')],[end[k] for k in ('x','y','z')])
   if b['positions'] and b['positions'][0][0]>0 and tangent_gap<0.005:
    assert len(pts)==1
    left[0]={**arc(0,'START'),'sourceAliasNode':a,'tangentGapMm':tangent_gap}
   for j,(angle,n) in enumerate(b['positions']):
    pts.append(n);left.append(arc(angle,'START'));right.append(pipe('END') if angle==0 else arc(angle,'END'))
   pts.append(z);left.append(arc(b['sourceRow']['angleDeg'],'START'));right.append(arc(b['sourceRow']['angleDeg'],'END'))
  else:
   if t and t['end']=='END' and nn(t['nodeId']) in tr:
    sf=tr[z]['surface'];pts.append(sf);left.append({'kind':'TEE_SURFACE','parent':mem['id'],'side':'END','sourceNode':sf});right.append(left[-1])
    pts.append(z);left.append({'kind':'TEE_CENTER','parent':mem['id'],'side':'END','sourceNode':z});right.append(left[-1])
   else: pts.append(z);left.append(pipe('END'));right.append(pipe('END'))
  for j in range(len(pts)-1): add(pts[j],pts[j+1],left[j],right[j+1],mem['id'])
 refpairs={(r['FROM_NODE'],r['TO_NODE']) for r in src['tables']['OUTPUT_COMPONENT_STRESSES'] if r['LCASE_NUM']==case}
 if set(pieces)!=refpairs:
  print('source pair differences',sorted(refpairs-set(pieces)),sorted(set(pieces)-refpairs))
 for k in refpairs-set(pieces):pieces[k]={'from':k[0],'to':k[1],'reason':'Source row not uniquely mapped'}
 disp={r['NODE'] for r in src['tables']['OUTPUT_DISPLACEMENTS'] if r['LCASE_NUM']==case}
 print('source rows',len(refpairs),'mapped',len(refpairs & {k for k,v in pieces.items() if 'F'in v}),'displ',len(disp),'mapped',len(disp&set(sourceMap)),'missing',disp-set(sourceMap))
 result={'name':name,'sourceSha':hashlib.sha256((root/(name+'.ACCDB')).read_bytes()).hexdigest(),'reportSha':hashlib.sha256((root/(name+'.OUT')).read_bytes()).hexdigest(),'nodes':sourceMap,'pairs':[pieces[k] for k in sorted(refpairs)],'sourceBends':bm,'sourceTees':tr}
 (P/f'{name}-station-map.json').write_text(json.dumps(result,indent=2))
