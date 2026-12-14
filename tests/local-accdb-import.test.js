import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {localAccdbConverter} from '../scripts/local-accdb-converter.mjs';
import {BM4L_ACCDB_BYTES,convertBm4lAccdb} from '../scripts/bm4l-accdb-projection.mjs';
import {accdbProjectionOrientation} from '../src/core/geometry/adapters/readEngineeringSourceFile.js';
import {mapPoint} from '../src/core/geometry/projectFrame.js';

test('ACCDB UI projection uses Z-up geometry and never silently overrides a different source frame',()=>{
  assert.deepEqual(mapPoint([2,-4,3],accdbProjectionOrientation('Y',null)),[2,3,4]);
  assert.deepEqual(mapPoint([0,0,1],accdbProjectionOrientation('Y',null)),[0,1,0]);
  assert.throws(()=>accdbProjectionOrientation('Y',{sourceUpAxis:'Y',projectUpAxis:'Y'}),/Z-up UXML/);
});

test('an equal-length non-BM4_L file is refused before reading Access tables',async()=>{
  await assert.rejects(convertBm4lAccdb(Buffer.alloc(BM4L_ACCDB_BYTES),'non-existing-checkout'),/does not match/);
});

async function serve(t,checkout,bm3) {
  let handler;
  localAccdbConverter(checkout,bm3).configurePreviewServer({
    config:{base:'/Simplified_Analysis/',logger:{error:msg=>assert.fail(msg)}},
    middlewares:{use:fn=>{handler=fn;}},
  });
  const server=createServer((req,res)=>handler(req,res,()=>{res.writeHead(404).end();}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/Simplified_Analysis/__local/accdb-to-uxml';
  const request=(headers={},body=new Uint8Array(2))=>fetch(url,{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/octet-stream',...headers},body,
  });
  return {origin,url,request};
}

test('local preview accepts only same-origin binary requests and stops at the verified file profile',async t=>{
  const {origin,url,request}=await serve(t,'non-existing-checkout');
  assert.equal((await fetch(origin+'/unrelated')).status,404);
  assert.equal((await fetch(url)).status,403);
  assert.equal((await request({Origin:'https://example.test'})).status,403);
  assert.equal((await request({'Content-Type':'text/plain'})).status,415);
  const wrongSize=await request();
  assert.equal(wrongSize.status,422);
  assert.equal(wrongSize.headers.get('cache-control'),'no-store');
  const wrongBytes=await request({},new Uint8Array(BM4L_ACCDB_BYTES));
  assert.equal(wrongBytes.status,422);
  assert.match((await wrongBytes.json()).error,/does not match/);
});

test('without its local configuration the converter explains the supported UXML alternative',async t=>{
  const {request}=await serve(t,undefined);
  const response=await request();
  assert.equal(response.status,503);
  assert.match((await response.json()).error,/SA_LFEA_CHECKOUT.*UXML/);
});


test('reviewed local import requires the original model, report and profile and stays same-origin',async t=>{
 const {origin,url}=await serve(t,undefined,{checkout:'non-existing-checkout'});
 const body=new FormData();
 body.set('accdb',new Blob(['placeholder']),'model.accdb');
 body.set('profile',new Blob(['{}']),'case.json');
 const send=Origin=>fetch(url,{method:'POST',headers:{Origin},body});
 assert.equal((await send('http://example.test')).status,403);
 const missing=await send(origin);
 assert.equal(missing.status,422);
 assert.match((await missing.json()).error,/original ACCDB, its OUT report/);
 body.set('report',new Blob(['placeholder']),'case.out');
 const wrongProfile=await send(origin);
 assert.equal(wrongProfile.status,422);
 assert.match((await wrongProfile.json()).error,/source-bound sustained/);
});
