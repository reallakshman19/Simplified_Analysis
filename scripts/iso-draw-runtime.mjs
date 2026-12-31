import { createHash } from 'node:crypto';
import { createReadStream, cpSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../vendor/iso-draw/', import.meta.url));
const adaptations = fileURLToPath(new URL('../vendor/iso-draw-adaptations/', import.meta.url));
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.wasm':'application/wasm',
  '.uxml':'application/xml','.zip':'application/zip','.txt':'text/plain; charset=utf-8'};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// The separately reviewed compatibility host is excluded from the donor hash list.
// Everything else is exact original donor source. No fetch from GitHub at runtime.
export function verifyIsoDrawSnapshot(directory = root) {
  const manifest = JSON.parse(readFileSync(join(directory,'source-manifest.json'),'utf8'));
  if (manifest.donor !== '0c03432cad43412ec6c0c34e3d4da912c6d5754c' || manifest.files.length !== 658) {
    throw Error('Unexpected Iso Draw donor manifest.');
  }
  const paths = new Set();
  for (const {path,bytes,sha256} of manifest.files) {
    const filename=resolve(directory,path);
    if (!filename.startsWith(resolve(directory)+sep) || !realpathSync(filename).startsWith(realpathSync(directory)+sep) || paths.has(path)) throw Error('Invalid Iso Draw source path: '+path);
    const data=readFileSync(filename);
    if (data.length!==bytes || digest(data)!==sha256) throw Error('Iso Draw source changed: '+path);
    paths.add(path);
  }
  for (const path of ['pipetools/index.html','pipetools/iso-host.js','pipetools/sa-iso-measure.js','source-manifest.json']) paths.add(path);
  return paths;
}

// Explicit recipient-only adaptations; original donor files remain immutable.
// Every override must bind the exact original SHA and its replacement SHA.
export function isoDrawRuntimeFiles() {
  const paths=verifyIsoDrawSnapshot();
  const files=new Map([...paths].map(path=>[path,join(root,path)]));
  const manifestPath=join(adaptations,'overrides.json');
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
  if(manifest.schema!=='sa-iso-runtime-overrides/v1'||!Array.isArray(manifest.files))throw Error('Invalid Iso Draw override receipt.');
  const allowed=new Set(['pipetools/js/iso3d/isoMockLoader.js','pipetools/js/iso3d/isoProjectActions.js','pipetools/js/iso3d/isoProjectState.js','pipetools/js/iso3d/state.js','pipetools/js/iso3d/isoSolveJob.js','pipetools/js/iso3d/ui.js','pipetools/js/iso3d/isoCanvasHandlers.js','pipetools/js/iso3d/isoCanvasRenderer.js','pipetools/js/iso3d/isoSvgDownload.js','pipetools/js/iso3d/isoCanvasLabels.js','pipetools/js/iso3d/isoCatalogFilters.js','pipetools/js/iso3d/isoSpecPickerDrawer.js','pipetools/js/iso3d/isoCatalogLoader.js','pipetools/js/iso3d/isoCatalogContext.js','src/iso3d/isoRouteModel.js','src/iso3d/isoDraftingCoords.js','src/iso3d/isoMaterialLibrary.js','src/iso3d/isoPropertyPropagation.js','src/iso3d/isoInputBasis.js','src/iso3d/isoUxmlWriteAttributes.js','src/iso3d/isoUxmlAttrHelper.js','src/iso3d/isoSourceSectionProperties.js','src/iso3d/isoSupportModel.js','src/iso3d/isoSupportIssues.js','src/iso3d/isoSourceSupportHost.js','src/iso3d/isoSupportExchange.js','src/iso3d/isoUxmlAdapterWriter.js','pipetools/js/iso3d/isoExchangeDownload.js']);
  const seen=new Set();
  for(const item of manifest.files){
    if(!allowed.has(item.path)||seen.has(item.path)||!files.has(item.path))throw Error('Unapproved Iso Draw adaptation: '+item.path);
    seen.add(item.path);
    const replacement=join(adaptations,item.path);
    if(digest(readFileSync(files.get(item.path)))!==item.donorSha256||
      digest(readFileSync(replacement))!==item.overrideSha256)throw Error('Iso Draw adaptation hash drift: '+item.path);
    files.set(item.path,replacement);
  }
  if(seen.size!==allowed.size)throw Error('Incomplete Iso Draw adaptation receipt.');
  files.set('sa-runtime-overrides.json',manifestPath);
  return files;
}

export function verifyIsoDrawPackagedRuntime(directory){
  const files=isoDrawRuntimeFiles();
  for(const [path,source] of files)if(digest(readFileSync(join(directory,path)))!==digest(readFileSync(source)))throw Error('Packaged Iso Draw runtime drift: '+path);
  return files.size;
}

// Development and build share the same allowlisted static assets; no solver is
// initiated by mounting the parent tab, and normal builds omit candidate assets.
export function isoDrawPreviewPlugin() {
  const files = isoDrawRuntimeFiles();
  let config;
  return {
    name:'iso-draw-pinned-preview',
    configResolved(value){config=value;},
    configureServer(server){
      const prefix=config.base+'iso-draw-runtime/';
      server.middlewares.use((req,res,next)=>{
        const raw=req.url?.split('?')[0];
        if(!raw?.startsWith(prefix)) return next();
        let path;
        try{path=decodeURIComponent(raw.slice(prefix.length));}catch{res.statusCode=400;return res.end();}
        if(!files.has(path)){res.statusCode=404;return res.end('Iso Draw asset unavailable');}
        const file=files.get(path);
        res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');
        res.setHeader('Content-Length',statSync(file).size);
        res.setHeader('Cache-Control','no-store');
        if(req.method==='HEAD') return res.end();
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(){
      const target=resolve(config.root,config.build.outDir,'iso-draw-runtime');
      for(const [path,source] of files) cpSync(source,join(target,path),{force:true});
    },
  };
}
