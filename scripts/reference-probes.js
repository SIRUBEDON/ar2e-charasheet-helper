const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'), copy=fs.mkdtempSync(path.join(os.tmpdir(),'ar2e-reference-'));
const results=[];
if(path.dirname(copy)!==os.tmpdir())throw new Error('Unexpected probe path');
try {
 for(const name of ['src','scripts','manifest.json'])fs.cpSync(path.join(root,name),path.join(copy,name),{recursive:true});
 const run=()=>spawnSync(process.execPath,[path.join(copy,'scripts/check-cross-file.js')],{cwd:os.tmpdir(),env:{...process.env,NODE_PATH:path.join(root,'node_modules')},encoding:'utf8',timeout:60000});
 const normal=run(); if(normal.status!==0)throw new Error('Reference baseline failed: '+normal.stdout+normal.stderr);
 const probes=[
 ['rule-disabled','scripts/check-cross-file.js',"'no-undef': 'error'","'no-undef': 'off'"],
 ['browser-global-typo','src/content/storage/documents.js','if (state.blockedKinds[kind])','if (status.blockedKinds[kind])'],
 ['duplicate-function','src/content/ui/toast.js','', '\nfunction persistMirror(){ return true; }'],
 ['forward-reference','src/content/constants.js','', '\nconst badForward = state.activeKind;'],
 ['worker-typo','src/background.js','await get(message.key)','await gte(message.key)'],
 ['main-world-typo','src/main-world.js','allowed.has','alowed.has'],
 ['script-typo','scripts/audit-mutation-test.js','results.push','reslts.push']
 ];
 for(const [name,file,from,to] of probes){
  const dest=path.join(copy,file),before=fs.readFileSync(dest,'utf8');
  if(from&&!before.includes(from))throw new Error('Probe not applied: '+name);
  fs.writeFileSync(dest,from?before.replace(from,to):before+to);
  const r=run();fs.writeFileSync(dest,before);
  const status=r.status===1?'detected':'survived';results.push({name,status,exitCode:r.status,output:(r.stdout+r.stderr).slice(-2000)});console.log(name+': '+status);
 }
 fs.writeFileSync(path.join(root,'docs/'+(process.env.AR2E_RESULT_PREFIX||'round6')+'-reference-results.json'),JSON.stringify({outsideCwdBaseline:normal.status,results},null,2)+'\n');
 process.exitCode=results.every(r=>r.status==='detected')?0:1;
} finally {fs.rmSync(copy,{recursive:true,force:true});}
