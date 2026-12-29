/* Classic worker so Pyodide can initialize off the UI thread using importScripts. */
const runtimeUrl = 'https://cdn.jsdelivr.net/pyodide/v0.29.3/full/';
const extractorUrl = new URL('uxml-iso-5.0.1.zip', self.location.href);
const work = '/pipetools-iso-pdf';
const inputFile = work + '/PipeTools sketch.uxml';
const outputFile = work + '/isometric.pdf';
let runtime;

async function prepare() {
  importScripts(runtimeUrl + 'pyodide.js');
  const python = await self.loadPyodide({ indexURL:runtimeUrl });
  const response = await fetch(extractorUrl);
  if (!response.ok) throw Error('Could not load the isometric extractor (HTTP ' + response.status + ').');
  python.FS.mkdirTree(work);
  const bytes=await response.arrayBuffer();
  const checksum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(checksum!=='debd095ede1988a17fd5a670fd5134130fde21af490c95023401f2531cf11b07') throw Error('PDF extractor SHA-256 mismatch.');
  python.unpackArchive(bytes, 'zip', { extractDir:work });
  await python.loadPackage(['numpy', 'matplotlib']);
  python.runPython(`
import sys
sys.path.insert(0, '/pipetools-iso-pdf')
import json
from dataclasses import asdict
from uxml_iso.config import IsoStyleConfig
from uxml_iso.render_pdf import render_isometric_pdf
from matplotlib.pyplot import close
default_pdf_style = IsoStyleConfig.from_json('/pipetools-iso-pdf/wt01_3xSupport_2xText_config.json')

def render_pipetools_pdf(settings_json):
    try:
        style = asdict(default_pdf_style)
        for key, value in json.loads(settings_json).items():
            if isinstance(style.get(key), dict):
                style[key].update(value)
            else:
                style[key] = value
        trace = render_isometric_pdf('/pipetools-iso-pdf/PipeTools sketch.uxml',
                                    '/pipetools-iso-pdf/isometric.pdf', IsoStyleConfig.from_dict(style))
        return json.dumps({
            'pages': trace['total_sheets'],
            'layoutClashes': trace['total_hard_clashes'],
            'qaFindings': len(trace['preflight_qa']),
        })
    finally:
        close('all')
`);
  return python;
}

self.onmessage = async ({data}) => {
  const {id, xml, settings} = data;
  let python;
  try {
    if (typeof xml !== 'string' || !xml.trim()) throw Error('The sketch has no UXML drawing data.');
    if (!runtime) {
      self.postMessage({id, phase:'Loading PDF renderer…'});
      runtime = prepare();
    }
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(xml))),x=>x.toString(16).padStart(2,'0')).join('');
    if(digest!==data.inputSha256)throw Error('Drawing request SHA-256 mismatch.');
    python = await runtime;
    self.postMessage({id, phase:'Laying out isometric sheets…'});
    python.FS.writeFile(inputFile, xml, {encoding:'utf8'});
    python.globals.set('pdf_settings_json', JSON.stringify(settings??{}));
    const receipt = JSON.parse(python.runPython('render_pipetools_pdf(pdf_settings_json)'));
    const bytes = python.FS.readFile(outputFile).slice();
    self.postMessage({id, receipt:{...receipt,inputSha256:digest}, bytes}, [bytes.buffer]);
  } catch (error) {
    const lines = String(error?.message ?? error).trim().split('\n').filter(Boolean);
    self.postMessage({id, error:lines.at(-1) ?? 'The PDF renderer failed.'});
  } finally {
    if (python) {
      for (const path of [inputFile,outputFile]) {
        if (python.FS.analyzePath(path).exists) python.FS.unlink(path);
      }
    }
  }
};
