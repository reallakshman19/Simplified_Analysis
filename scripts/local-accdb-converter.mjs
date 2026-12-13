import { BM4L_ACCDB_BYTES,convertBm4lAccdb } from './bm4l-accdb-projection.mjs';

const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/iu;
const localSocket = new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);

export function localAccdbConverter(lfeaCheckout) {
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
        return finish(415,{error:'Select the original BM4_L ACCDB file from the import menu.'});
      if (!lfeaCheckout)
        return finish(503,{error:'Local ACCDB conversion is not configured. Start the preview with SA_LFEA_CHECKOUT set to the LFEA checkout, or import the converted UXML.'});
      if (Number(req.headers['content-length']) !== BM4L_ACCDB_BYTES)
        return finish(422,{error:'This converter supports the verified BM4_L ACCDB only. The selected file does not match it.'});
      try {
        const chunks=[];let size=0;
        for await (const chunk of req) {
          size+=chunk.length;
          if (size>BM4L_ACCDB_BYTES) return finish(413,{error:'ACCDB exceeds the supported file size.'});
          chunks.push(chunk);
        }
        const {uxml,summary}=await convertBm4lAccdb(Buffer.concat(chunks,size),lfeaCheckout);
        finish(200,{uxml,summary});
      } catch (error) {
        if (error.message.startsWith('This converter supports')) return finish(422,{error:error.message});
        server.config.logger.error('Local BM4_L conversion failed: '+error.message);
        finish(500,{error:'The local BM4_L conversion failed. Check the configured LFEA checkout and preview console.'});
      }
    });
  };
  return {name:'local-bm4l-accdb-converter',configureServer:install,configurePreviewServer:install};
}
