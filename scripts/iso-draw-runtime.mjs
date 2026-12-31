import { createHash } from 'node:crypto';
import { createReadStream, cpSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../vendor/iso-draw/', import.meta.url));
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
  for (const path of ['pipetools/index.html','pipetools/iso-host.js','source-manifest.json']) paths.add(path);
  return paths;
}

// Development and build share the same allowlisted static assets; no solver is
// initiated by mounting the parent tab, and normal builds omit candidate assets.
export function isoDrawPreviewPlugin() {
  const paths = verifyIsoDrawSnapshot();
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
        if(!paths.has(path)){res.statusCode=404;return res.end('Iso Draw asset unavailable');}
        const file=join(root,path);
        res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');
        res.setHeader('Content-Length',statSync(file).size);
        res.setHeader('Cache-Control','no-store');
        if(req.method==='HEAD') return res.end();
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(){
      const target=resolve(config.root,config.build.outDir,'iso-draw-runtime');
      for(const path of paths) cpSync(join(root,path),join(target,path),{force:true});
    },
  };
}
