import test from 'node:test';import assert from 'node:assert/strict';import {pictureRecord,reportPicture,pictureMarkdown,validPng} from '../src/3d-analysis/professional/reportPicture.js';
const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLh8AAAAASUVORK5CYII=',inputs=[{}],args={dataUrl,legend:{title:'Type',items:[]},revision:1,inputs,mode:'type'};
test('PNG signature alone is rejected',()=>assert.equal(validPng('data:image/png;base64,iVBORw0KGgo'),false));
test('truncated PNG chunks rejected',()=>assert.equal(validPng(dataUrl.slice(0,-16)),false));
test('scoped view retains explicit hidden geometry provenance',()=>{const p=pictureRecord({...args,scope:{hidden:['S1']}});assert.ok(p);assert.equal(reportPicture(p,1,inputs).scope.hidden[0],'S1');assert.match(pictureMarkdown(p),/View scope.*S1/);});
