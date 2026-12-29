/** Deterministic local Node 24 type stripping of the reviewed source; the source files remain verbatim. */
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
const files=['pipeStressWasmCandidate','pipeStressValidation','pipeStressJunction','pipeStressRigidProjection',
  'pipeStressReferenceCase','pipeStressPriorColdProjection','pipeStressPriorEvidence','pipeStressPriorSchedule',
  'pipeStressChordReference','pipeStressReferenceReceipt'];
for (const name of files) {
  const raw=readFileSync(new URL('./source/'+name+'.ts',import.meta.url),'utf8');
  const js=stripTypeScriptTypes(raw,{mode:'strip'}).replace(/from "@g3d\/core-contracts"/g,'from "./pipeStressReferenceCase.js"')
    .replace(/(from\s*["']\.\/)([\w-]+)(["'])/g,'$1$2.js$3').replace(/[ \t]+$/gm,'');
  writeFileSync(new URL('./'+name+'.js',import.meta.url), '// Generated locally from frozen CFDEI TypeScript; do not edit.\n'+js);
}
