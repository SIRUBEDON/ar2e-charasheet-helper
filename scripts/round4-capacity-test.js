const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function capacityTests(context, page, run, root) {
  const sample = JSON.parse(fs.readFileSync(path.join(root, 'data/equipment.json'), 'utf8')).equipment[0];
  const reset = `(async()=>{
    for(const kind of ['equipment','skill','item']) {
      await chrome.storage.local.remove([STORAGE_KEYS[kind],backupStorageKey(kind)]);
      state.backups[kind]=null;state.backupRestored[kind]=false;state.backupSelection[kind]=0;
      state.revisions[kind]=0;state.observedRevisions[kind]=0;state.externalUpdates[kind]=false;state.blockedKinds[kind]=false;
    }
  })()`;
  await run(`window.round4Capacity={confirm:window.confirm,picker:window.showSaveFilePicker};`);
  await run(`(${require('./file-save-test-driver').install.toString()})()`);
  let measurements;
  try {
    await run(reset);
    measurements = await run(`(async()=>{
      const probe=window.round4Capacity, sample=${JSON.stringify(sample)};
      state.activeKind='equipment';
      const raw={schemaVersion:2,meta:{writerId:state.writerId},equipment:Array.from({length:10001},(_,i)=>({...sample,id:'capacity-'+i,name:sample.name+' '+i}))};
      await chrome.storage.local.set({[STORAGE_KEYS.equipment]:raw});
      assignDocument('equipment',await loadInitialDocument('equipment'),'round4 capacity',false);
      state.externalUpdates.equipment=false;
      if(!await flushPersistMirror('equipment')) throw new Error('Real-sized DB must save before quota probe');
      const quota=chrome.storage.local.QUOTA_BYTES;
      let documentBytes=await chrome.storage.local.getBytesInUse(STORAGE_KEYS.equipment);
      for(let i=0;documentBytes<=quota/2 && i<4;i++) {
        for(const item of state.equipment) item.note+=' '+ 'Q'.repeat(64);
        if(!await flushPersistMirror('equipment')) throw new Error('Padded real-sized DB must save');
        documentBytes=await chrome.storage.local.getBytesInUse(STORAGE_KEYS.equipment);
      }
      probe.memory=JSON.stringify(currentDocument('equipment'));
      probe.disk=JSON.stringify(await storageGet(STORAGE_KEYS.equipment));
      probe.tiny={schemaVersion:2,equipment:[{id:'capacity-replacement',name:'Capacity replacement',slots:['HandR']}]};
      probe.unchanged=async()=>JSON.stringify(currentDocument('equipment'))===probe.memory && JSON.stringify(await storageGet(STORAGE_KEYS.equipment))===probe.disk;
      window.confirm=()=>false;
      window.showSaveFilePicker=async()=>{throw new Error('Refused fallback must not open picker');};
      return {count:state.equipment.length,documentBytes,totalBytes:await chrome.storage.local.getBytesInUse(null),quota};
    })()`);
    assert.equal(measurements.count, 10001, 'capacity probe uses a real-sized DB above 10000 records');
    assert.ok(measurements.documentBytes > measurements.quota / 2, 'DB plus one full backup must exceed the real quota');
    assert.ok(measurements.totalBytes < measurements.quota, 'the DB itself must fit the real quota');

    for (const [label, action] of [
      ['required backup', "saveBackup('equipment',{required:true})"],
      ['backup restore', "restoreBackup('equipment')"],
      ['file replacement', "replaceDocumentFromInput('equipment',JSON.stringify(probe.tiny),'capacity replacement',false)"]
    ]) {
      const result = await run(`(async()=>{
        const probe=window.round4Capacity;
        state.backups.equipment={document:clone(probe.tiny),favorites:[],previous:[]};
        state.backupRestored.equipment=false;state.backupSelection.equipment=0;
        let error='';try{await ${action};}catch(failure){error=String(failure.message);}
        return {error,unchanged:await probe.unchanged(),backupStored:Boolean(await storageGet(backupStorageKey('equipment')))};
      })()`);
      assert.match(result.error, /操作をキャンセル/, label + ': real quota failure must abort');
      assert.equal(result.unchanged, true, label + ': refusal preserves memory and stored DB');
      assert.equal(result.backupStored, false, label + ': failed backup must not appear persisted');
    }

    for (const stage of ['cancel', 'write', 'close']) {
      const result = await run(`(async()=>{
        const probe=window.round4Capacity;let writes=0,closes=0,error='';
        window.confirm=()=>true;
        window.showSaveFilePicker=async()=>{
          if(${JSON.stringify(stage)}==='cancel') throw new DOMException('Round4 picker cancellation','AbortError');
          return {createWritable:async()=>({
            write:async()=>{writes++;if(${JSON.stringify(stage)}==='write') throw new Error('Round4 backup write failure');},
            close:async()=>{closes++;throw new Error('Round4 backup close failure');}
          })};
        };
        try{await replaceDocumentFromInput('equipment',JSON.stringify(probe.tiny),'failed capacity replacement',false);}catch(failure){error=String(failure.message);}
        return {error,writes,closes,unchanged:await probe.unchanged()};
      })()`);
      assert.ok(result.error, stage + ': failed file fallback must reject');
      assert.equal(result.unchanged, true, stage + ': failed fallback preserves memory and stored DB');
      assert.equal(result.writes, stage === 'cancel' ? 0 : 1, stage + ': expected write calls');
      assert.equal(result.closes, stage === 'close' ? 1 : 0, stage + ': expected close calls');
    }

    const success = await run(`(async()=>{
      const probe=window.round4Capacity;let writes=0,closes=0,backupMatches=false,closedBeforeReplacement=false;
      window.confirm=()=>true;
      window.showSaveFilePicker=async()=>({createWritable:async()=>({
        write:async text=>{
          writes++;
          const exported=JSON.parse(text),original=JSON.parse(probe.memory);
          original.meta={...original.meta,paletteFavorites:clone(state.favorites.equipment)};
          backupMatches=JSON.stringify(exported)===JSON.stringify(original);
        },
        close:async()=>{closes++;closedBeforeReplacement=await probe.unchanged();}
      })});
      await replaceDocumentFromInput('equipment',JSON.stringify(probe.tiny),'successful capacity replacement',false);
      const disk=await storageGet(STORAGE_KEYS.equipment);
      return {writes,closes,backupMatches,closedBeforeReplacement,count:state.equipment.length,diskCount:disk.equipment.length,name:disk.equipment[0].name};
    })()`);
    assert.deepEqual(success, {writes:1,closes:1,backupMatches:true,closedBeforeReplacement:true,count:1,diskCount:1,name:'Capacity replacement'}, 'complete file backup must precede replacement; exported backup retains the entire original DB');
    console.log('MV3 round4: capacity ' + measurements.documentBytes + ' bytes / ' + measurements.quota + '; refusal, cancel/write/close failures and completed file fallback verified (picker double)');
    return measurements;
  } finally {
    await run('window.__fileSaveTestDriver.disconnect();delete window.__fileSaveTestDriver');
    await run(`window.confirm=window.round4Capacity.confirm;window.showSaveFilePicker=window.round4Capacity.picker;delete window.round4Capacity;`);
    await run(reset);
    assert.equal(await run(`(async()=>{
      for(const kind of ['equipment','skill','item']) {
        assignDocument(kind,await loadBundledDocument(kind),'bundled after capacity test',false);
        if(!await flushPersistMirror(kind)) return false;
      }
      state.activeKind='equipment';clearRuntimeWarning('browser-save');renderCurrentTab();return true;
    })()`), true, 'capacity test restores bundled storage for following MV3 cases');
  }
};
