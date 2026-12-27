#!/usr/bin/env python3
"""Render two existing drawing UXML inputs with the exact bundled source archive.
Usage: python scripts/verify-iso02-vector-pdf.py output_dir input1.uxml input2.uxml
Requires NumPy, Matplotlib, PyMuPDF. No external UXML upload.
"""
import hashlib,json,sys,zipfile
from pathlib import Path
out=Path(sys.argv[1]).resolve();out.mkdir(parents=True,exist_ok=True)
archive=Path(__file__).resolve().parents[1]/'public/iso-pdf/uxml-iso-5.0.1.zip'
assert hashlib.sha256(archive.read_bytes()).hexdigest()=='debd095ede1988a17fd5a670fd5134130fde21af490c95023401f2531cf11b07'
with zipfile.ZipFile(archive) as z:z.extractall(out)
sys.path.insert(0,str(out))
import fitz
from uxml_iso.config import IsoStyleConfig
from uxml_iso.render_pdf import render_isometric_pdf
style=IsoStyleConfig.from_json(str(out/'wt01_3xSupport_2xText_config.json'))
rows=[]
for path in map(Path,sys.argv[2:]):
 f=out/(path.stem+'.pdf');r=render_isometric_pdf(str(path),str(f),style);p=fitz.open(f);b=f.read_bytes()
 rows.append({'name':path.stem,'input_sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'pdf_sha256':hashlib.sha256(b).hexdigest(),'pages':len(p),'vector_paths':sum(len(x.get_drawings()) for x in p),'open_end_labels':sum(x.get_text().count('OPEN END') for x in p),'layout_clashes':r['total_hard_clashes'],'qa_findings':len(r['preflight_qa']),'bytes':len(b)})
 assert b[:5]==b'%PDF-' and rows[-1]['vector_paths']>0
print(json.dumps(rows,indent=2))
