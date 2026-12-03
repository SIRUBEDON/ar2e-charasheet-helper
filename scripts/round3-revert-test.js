const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {classifyMutationResult}=require('./test-outcome');
const root=path.resolve(__dirname,'..');
const names=Object.keys(require('./round3-reverts.json')).slice(Number(process.argv[2]||0),process.argv[3]?Number(process.argv[3]):undefined);
const results=[];
for(const name of names){
 const r=spawnSync(process.execPath,['-e',"require('./scripts/extension-test')(require('playwright').chromium,process.cwd()).catch(e=>{console.error(e);process.exitCode=1})"],{cwd:root,env:{...process.env,AR2E_ROUND3_REVERT:name},encoding:'utf8',timeout:180000});
 const output=r.stdout+r.stderr;
 const status=classifyMutationResult(r,true);
 results.push({name,status,exitCode:r.status,output:output.slice(-6000)}); console.log(name+': '+status);
}
const hashes=require('./test-fingerprint')(root);
fs.writeFileSync(path.join(root,'docs/'+(process.env.AR2E_RESULT_PREFIX||'round6')+'-legacy-reverts-'+(process.argv[2]||'all')+'-'+(process.argv[3]||'end')+'.json'),JSON.stringify({measuredAt:new Date().toISOString(),hashes,results},null,2)+'\n');
process.exitCode=results.every(r=>r.status==='detected')?0:1;
