"""Independent raw-source audit and closed-form control, stdlib only.
Run at repository root: python scripts/sk20-source-audit.py > /tmp/sk20.json
No candidate code, no plant support/material inference.
"""
import json, hashlib, math, collections
from pathlib import Path
from xml.etree import ElementTree as ET

def raw(path, sha):
    b = Path(path).read_bytes()
    assert hashlib.sha256(b).hexdigest() == sha, path
    return b

wtsha = '1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c'
asimsha = '88e62782772d743e9236d13775476826f9649ab06d3161de35dc500baa85a9c6'
r = ET.fromstring(raw('tests/fixtures/uxml/editor-wt01-c2.uxml',wtsha))
def rows(section): return [json.loads(x.attrib['data']) for x in r.find(section)]
c = {x['id']:x for x in rows('Components')}
a = {x['id']:x['point'] for x in rows('Anchors')}
def masses(length,od,wall,steel,fluid,ins,insrho):
    d,t,h = od/1000,wall/1000,ins/1000
    inner=d-2*t
    area=math.pi/4*(d*d-inner*inner)
    return {'steel_kg':length*area*steel,'fluid_kg':length*math.pi/4*inner**2*fluid,
            'insulation_kg':length*math.pi/4*((d+2*h)**2-d*d)*insrho}
pipes=[]
for s in rows('Segments'):
    if s['type']!='PIPE_AXIS': continue
    comp=c[s['componentId']]; p=comp['rawAttributes']; d=comp['derived']['dimensions']
    start,end=a[s['startAnchorId']],a[s['endAnchorId']]
    l=math.dist(list(start.values()),list(end.values()))/1000
    row={'id':comp['id'],'line':comp['pipelineRef'],'start_mm':start,'end_mm':end,'length_m':l,'od_mm':d['odMm'],'wall_mm':d['wallMm'],
         'material':p['MATERIAL'],'steel_density':p['MATERIAL-DENSITY-KG-M3'],'fluid':p['FLUID'],'fluid_density':p['FLUID-DENSITY-KG-M3'],
         'insulation_mm':p['INSULATION-THICKNESS'],'insulation_density':p['INSULATION-DENSITY-KG-M3'],
         'installation_C':p['INSTALLATION-TEMPERATURE'],'temperature_C':p['TEMPERATURE-1'],'pressure_kPa_raw':p['PRESSURE-1'],'corrosion_mm':p['CORROSION-ALLOWANCE']}
    row.update(masses(l,row['od_mm'],row['wall_mm'],row['steel_density'],row['fluid_density'],row['insulation_mm'],row['insulation_density']))
    pipes.append(row)
assert len(pipes)==12
supports=[{'id':x['componentId'],'law':x['restraint'],'hosts':x['hostCandidates']} for x in rows('Supports')]
fit=[{'id':v['id'],'type':v['type'],'explicit_dry_kg':v['rawAttributes'].get('DRY-MASS-KG')} for v in c.values() if v['type'] not in ('PIPE','SUPPORT')]
# Test-only separate horizontal cantilever: choose longest raw WT01 straight pipe;
# preserve nominal source section and source densities. No pressure or thermal
# load in this control, full fixity at A; this is NOT the original system.
p=max(pipes,key=lambda x:x['length_m'])
L,D,t=p['length_m'],p['od_mm']/1000,p['wall_mm']/1000
I=math.pi/64*(D**4-(D-2*t)**4)
mass=sum(p[k] for k in ('steel_kg','fluid_kg','insulation_kg'))
g=9.80665
ctrl={'source_id':p['id'],'L_m':L,'od_mm':p['od_mm'],'wall_mm':p['wall_mm'],'steel_density':p['steel_density'],
      'fluid_density':p['fluid_density'],'insulation_mm':p['insulation_mm'],'insulation_density':p['insulation_density'],
      'mass_kg':mass,'g_m_s2':g,'reaction_z_N':mass*g,'reaction_y_Nm':-mass*g*L/2,'I_m4':I,
      'test_modulus_MPa':200000,'EB_tip_z_mm':-mass*g*L**3/(8*200e9*I)*1000,
      'reaction_rel_tol':0.0001,'EB_tip_rel_tol':0.03}
x=json.loads(raw('benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',asimsha))
cs=[(bi,ci,v) for bi,b in enumerate(x['objects']) for ci,v in enumerate(b['children'])]
def num(v): return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
invalid=[]; valid=[]; missing=[]; supports_a=[]
for bi,ci,v in cs:
    e=v['enrichedAttributes']; typ=v['type']; attr=v['attributes']; od=e.get('pipeOdMm'); wall=e.get('wallThicknessMm'); rid=f'B{bi}-C{ci}'
    if num(od) and num(wall) and (od<=0 or wall<=0 or 2*wall>=od):
        invalid.append({'id':rid,'type':typ,'od_mm':od,'wall_mm':wall})
    if typ=='PIPE':
        if not (num(od) and num(wall) and od>2*wall>0):
            missing.append(rid)
        elif all(isinstance(attr.get(k),dict) for k in ('APOS','LPOS')):
            length=math.dist([attr['APOS'][k] for k in 'xyz'],[attr['LPOS'][k] for k in 'xyz'])/1000
            valid.append({'id':rid,'length_m':length,'od_mm':od,'wall_mm':wall,'material':e.get('material'),'density':e.get('materialDensityKgM3'),'source_status':e.get('status'),'needs_review':e.get('needsReview')})
    if typ=='SUPPORT':
        supports_a.append({'id':rid,'name':v['name'],'source_note':attr.get('ISONOTE'),'source_type':attr.get('SUPPORT_TYPE'),'raw_note_keys':{k:attr[k] for k in ['USTSTATLOAD','USTTESTLOAD','USTMAXTRAVEL'] if k in attr}})
assert len(cs)==4608 and len(supports_a)==1331
output={'wt01':{'sha256':wtsha,'inventory':dict(collections.Counter(v['type'] for v in c.values())),
        'counts':{s:len(rows(s)) for s in ['Components','Anchors','Ports','Segments','Supports']},
        'pipes':pipes,'pipe_only_totals':{k:sum(p[k] for p in pipes) for k in ('length_m','steel_kg','fluid_kg','insulation_kg')},
        'fittings':fit,'known_fitting_dry_subtotal_kg':sum(v['explicit_dry_kg'] or 0 for v in fit),'supports':supports},
        'asim':{'sha256':asimsha,'branches':len(x['objects']),'occurrences':len(cs),'types':dict(collections.Counter(v['type'] for _,_,v in cs)),
        'invalid_dimension_counts':dict(collections.Counter(v['type'] for v in invalid)),'invalid_dimensions':invalid,
        'pipe_section_missing_or_invalid':missing,'positive_geometry_pipe_chords':valid,'support_occurrences':supports_a,
        'enrichment_status':dict(collections.Counter(v['enrichedAttributes'].get('status') for _,_,v in cs))},
        'control':ctrl}
print(json.dumps(output,indent=2,sort_keys=True))
