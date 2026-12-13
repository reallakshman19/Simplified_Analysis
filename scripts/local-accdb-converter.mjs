import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import { BM3_INPUTS,convertBm3Accdb,identifyBm3 } from './bm3-accdb-projection.mjs';
import { BM4L_ACCDB_BYTES,convertBm4lAccdb } from './bm4l-accdb-projection.mjs';

const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/iu;
const localSocket = new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);

export function localAccdbConverter(lfeaCheckout, bm3 = {}) {
  const install = server => {
    const route = server.config.base.replace(/\/?$/, '/')+'__local/accdb-to-uxml';
    server.middlewares.use(async (req,res,next) => {
      if (req.url?.split('?')[0] !== route) return next();
      const finish = (status,payload) => {
        if (res.destroyed) return;
        res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
        res.end(JSON.stringify(payload));
      };
      const host = req.headers.host ?? '';
      if (!localSocket.has(req.socket.remoteAddress) || !localHost.test(host) || req.headers.origin !== 'http://'+host)
        return finish(403,{error:'ACCDB conversion is available only from the same local preview.'});
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/octet-stream')
        return finish(415,{error:'Select an original supported ACCDB file from the import menu.'});
      if (!lfeaCheckout && !bm3.checkout)
        return finish(503,{error:'Local ACCDB conversion is not configured. Set SA_LFEA_CHECKOUT for BM4_L or SA_BM3_LFEA_CHECKOUT for BM3, or import the converted UXML.'});
      const length=Number(req.headers['content-length']);
      const isBm4=length===BM4L_ACCDB_BYTES;
      if (!isBm4 && !BM3_INPUTS.some(model=>model.bytes===length))
        return finish(422,{error:'The selected file does not match a verified BM4_L or BM3 ACCDB.'});
      if (isBm4&&!lfeaCheckout)
        return finish(503,{error:'Set SA_LFEA_CHECKOUT for BM4_L or import its converted UXML.'});
      if (!isBm4&&(!bm3.checkout||!bm3.profileDir))
        return finish(503,{error:'Set SA_BM3_LFEA_CHECKOUT and SA_BM3_PROFILE_DIR for BM3 or import its converted UXML.'});
      try {
        const chunks=[];let size=0;
        for await (const chunk of req) {
          size+=chunk.length;
          if (size>length) return finish(413,{error:'ACCDB exceeds the supported file size.'});
          chunks.push(chunk);
        }
        const bytes=Buffer.concat(chunks,size);
        let result;
        if(isBm4) result=await convertBm4lAccdb(bytes,lfeaCheckout);
        else {
          const model=identifyBm3(bytes);
          if(!model)return finish(422,{error:'The selected file does not match a verified BM3 ACCDB.'});
          const path=join(bm3.profileDir,model.name+'.job-profile.json');
          let settings;
          try {
            if((await stat(path)).size>1024*1024)return finish(422,{error:'The local BM3 job profile exceeds 1 MiB.'});
            settings=await readFile(path,'utf8');
          } catch(error) {
            if(error.code==='ENOENT')return finish(422,{error:'The matching BM3 job profile is missing from SA_BM3_PROFILE_DIR.'});
            throw error;
          }
          result=await convertBm3Accdb(bytes,bm3.checkout,settings);
        }
        const {uxml,summary}=result;
        finish(200,{uxml,summary});
      } catch (error) {
        if (error.message.startsWith('This converter supports')) return finish(422,{error:error.message});
        server.config.logger.error('Local ACCDB conversion failed: '+error.message);
        finish(500,{error:'Local ACCDB conversion failed. Check the configured reviewed checkout, job profile and preview console.'});
      }
    });
  };
  return {name:'local-bm4l-accdb-converter',configureServer:install,configurePreviewServer:install};
}
