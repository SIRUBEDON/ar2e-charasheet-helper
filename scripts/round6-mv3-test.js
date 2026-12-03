const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async function round6(context, page) {
  const worker = context.serviceWorkers()[0];
  const original = await worker.evaluate(() => chrome.storage.local.get(null));
  const session = await context.newCDPSession(page), contexts = [];
  session.on('Runtime.executionContextCreated', event => contexts.push(event.context));
  await session.send('Runtime.enable');
  const isolated = contexts.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
  assert.ok(isolated, 'round6 needs the installed extension world');
  const run = async expression => {
    const reply = await session.send('Runtime.evaluate', { expression, contextId: isolated.id, awaitPromise: true, returnByValue: true });
    assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  try {
    await worker.evaluate(() => chrome.storage.local.clear());
    await run(`window.round6={confirm:window.confirm,picker:window.showSaveFilePicker};`);
    await run(`(${require('./file-save-test-driver').install.toString()})()`);
    assert.equal(await run(`(()=>{
      for(const meta of [null,123,'future metadata',['future'],{paletteFavorites:'future favorites'}]) {
        const raw={schemaVersion:999,meta,equipment:[{name:'Protected shape'}]};
        if(JSON.stringify(recoveryArchiveDocument({document:raw,favorites:['extra']}))!==JSON.stringify(raw))return false;
      }
      return true;
    })()`), true, 'unknown metadata is preserved exactly when exporting a protected original');
    const seed = `(async()=>{
      const raw={schemaVersion:999,meta:{writerId:state.writerId,revision:0,paletteFavorites:['original-favorite']},equipment:[{id:'large-original',name:'Large protected',note:'Q'.repeat(5600000)}]};
      await storageSet(STORAGE_KEYS.equipment,raw);
      state.revisions.equipment=0;state.observedRevisions.equipment=0;state.externalUpdates.equipment=false;state.blockedKinds.equipment=true;
      state.favorites.equipment=['current-favorite'];
      window.round6.raw=JSON.stringify(await storageGet(STORAGE_KEYS.equipment));
      state.activeKind='equipment';state.activeTab='json';renderCurrentTab();
      return {bytes:await chrome.storage.local.getBytesInUse(STORAGE_KEYS.equipment),quota:chrome.storage.local.QUOTA_BYTES};
    })()`;
    const capacity = await run(seed);
    assert.ok(capacity.bytes > capacity.quota / 2 && capacity.bytes < capacity.quota, 'protected document fits by itself but cannot be duplicated');
    for (const stage of ['refuse', 'unavailable', 'cancel', 'create', 'write', 'close']) {
      const result = await run(`(async()=>{
        const probe=window.round6;let error='',writes=0,closes=0;
        window.confirm=()=>${JSON.stringify(stage)}!=='refuse';
        window.showSaveFilePicker=${stage === 'unavailable' ? 'undefined' : `async()=>{
          if(${JSON.stringify(stage)}==='cancel')throw new DOMException('cancel','AbortError');
          return {createWritable:async()=>{
            if(${JSON.stringify(stage)}==='create')throw new Error('create failure');
            return {write:async()=>{writes++;if(${JSON.stringify(stage)}==='write')throw new Error('write failure');},close:async()=>{closes++;throw new Error('close failure');}};
          }};
        }`};
        try{await recoverProtectedDocument('equipment');}catch(failure){error=failure.message;}
        return {error,writes,closes,blocked:state.blockedKinds.equipment,unchanged:JSON.stringify(await storageGet(STORAGE_KEYS.equipment))===probe.raw,archives:Object.keys(await storageGetAll()).filter(key=>key.startsWith('ytar2e_recovery_equipment_')).length};
      })()`);
      assert.ok(result.error, stage + ': recovery must abort');
      assert.equal(result.blocked, true, stage + ': protection stays enabled');
      assert.equal(result.unchanged, true, stage + ': stored original stays byte-equivalent');
      assert.equal(result.archives, 0, stage + ': real quota prevents a second copy');
      assert.equal(result.writes, ['write', 'close'].includes(stage) ? 1 : 0);
      assert.equal(result.closes, stage === 'close' ? 1 : 0);
    }
    // A completed file still cannot authorize replacing a newer original from another tab.
    const changed = await run(`(async()=>{
      let error='';window.confirm=()=>true;
      window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async()=>{},close:async()=>{const raw=JSON.parse(window.round6.raw);raw.equipment[0].name='Changed during export';await storageSet(STORAGE_KEYS.equipment,raw);}})});
      try{await recoverProtectedDocument('equipment');}catch(failure){error=failure.message;}
      return {error,blocked:state.blockedKinds.equipment,name:(await storageGet(STORAGE_KEYS.equipment)).equipment[0].name};
    })()`);
    assert.match(changed.error, /元データが変わりました/);
    assert.equal(changed.blocked, true);
    assert.equal(changed.name, 'Changed during export');
    await run(seed);
    const failedReplacement = await run(`(async()=>{
      let error='',closed=false;const originalWrite=writeMirrorDocument;window.confirm=()=>true;
      window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async()=>{},close:async()=>{closed=true;}})});
      writeMirrorDocument=async()=>false;
      try{await recoverProtectedDocument('equipment');}catch(failure){error=failure.message;}finally{writeMirrorDocument=originalWrite;}
      return {error,closed,blocked:state.blockedKinds.equipment,unchanged:JSON.stringify(await storageGet(STORAGE_KEYS.equipment))===window.round6.raw};
    })()`);
    assert.match(failedReplacement.error, /新しいDBを保存できません/);
    assert.equal(failedReplacement.closed, true);
    assert.equal(failedReplacement.blocked, true);
    assert.equal(failedReplacement.unchanged, true);
    for (const exit of ['bundled', 'json']) {
      await run(seed);
      const success = await run(`(async()=>{
        const probe=window.round6;let closed=false,unchangedAtClose=false,file='';window.confirm=()=>true;
        window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async text=>{file=text;},close:async()=>{unchangedAtClose=JSON.stringify(await storageGet(STORAGE_KEYS.equipment))===probe.raw;closed=true;}})});
        ${exit === 'bundled' ? "await recoverProtectedDocument('equipment');" : "const reports=await importDataFiles([new File([JSON.stringify({equipment:[{id:'recovered',name:'Recovered JSON'}]})],'recover.json')],{kind:'equipment',mode:'replace',recovery:true});if(reports[0].error)throw new Error(reports[0].error);"}
        const exported=JSON.parse(file),raw=JSON.parse(probe.raw);
        const favorites=exported.meta.paletteFavorites;delete exported.meta.paletteFavorites;delete raw.meta.paletteFavorites;
        return {closed,unchangedAtClose,exact:JSON.stringify(exported)===JSON.stringify(raw),favorites,blocked:state.blockedKinds.equipment,count:state.equipment.length,name:(await storageGet(STORAGE_KEYS.equipment)).equipment[0].name,archives:Object.keys(await storageGetAll()).filter(key=>key.startsWith('ytar2e_recovery_equipment_')).length};
      })()`);
      assert.equal(success.closed, true);
      assert.equal(success.unchangedAtClose, true, exit + ': original cannot change before close finishes');
      assert.equal(success.exact, true, exit + ': full original is exported');
      assert.deepEqual(success.favorites, ['original-favorite', 'current-favorite']);
      assert.equal(success.blocked, false);
      assert.equal(success.archives, 0, 'file fallback needs no extra storage key');
      assert.ok(success.count > 0);
      if (exit === 'json') assert.equal(success.name, 'Recovered JSON');
      const disk = await run(`loadInitialDocument('equipment')`);
      assert.equal(disk.document.equipment.length, success.count, 'replacement can be read back');
    }
    console.log(`Round6 K-08: real quota ${capacity.bytes}/${capacity.quota} bytes; both exits, refusal/unavailable/cancel/create/write/close and changed-original protection passed (picker double)`);

    // K-09: individual downloads and deletion; cancellation retains both archives.
    await run(`(async()=>{
      for(const id of ['first','second'])await storageSet('ytar2e_recovery_equipment_'+id,{document:{schemaVersion:999,equipment:[{name:id}]},favorites:[],createdAt:id});
      state.activeKind='equipment';state.activeTab='json';renderCurrentTab();
    })()`);
    const rows = page.locator('.ytar2e-recovery-archives [data-archive-key]');
    await rows.nth(1).waitFor();
    for (const id of ['first', 'second']) {
      const pending = page.waitForEvent('download');
      await page.locator(`[data-archive-key=ytar2e_recovery_equipment_${id}]`).getByRole('button', { name: 'この退避データを書き出す', exact: true }).click();
      const download = await pending;
      assert.equal(JSON.parse(fs.readFileSync(await download.path(), 'utf8')).equipment[0].name, id);
    }
    await run(`window.confirm=message=>{window.round6.confirmation=message;return false;}`);
    await rows.first().getByRole('button', { name: 'この退避データを削除', exact: true }).click();
    assert.match(await run('window.round6.confirmation'), /書き出し.*保存済み/);
    assert.equal(await rows.count(), 2);
    assert.equal(await run(`(async()=>Object.keys(await storageGetAll()).filter(key=>key.startsWith('ytar2e_recovery_equipment_')).length)()`), 2);
    const beforeDelete = await run(`(async()=>JSON.stringify(await storageGet(STORAGE_KEYS.equipment)))()`);
    await run('window.confirm=()=>true');
    await rows.first().getByRole('button', { name: 'この退避データを削除', exact: true }).click();
    await page.locator('[data-archive-key=ytar2e_recovery_equipment_first]').waitFor({ state: 'detached' });
    assert.deepEqual(await run(`(async()=>Object.keys(await storageGetAll()).filter(key=>key.startsWith('ytar2e_recovery_equipment_')))()`), ['ytar2e_recovery_equipment_second']);
    assert.equal(await run(`(async()=>JSON.stringify(await storageGet(STORAGE_KEYS.equipment)))()`), beforeDelete);
    await rows.first().getByRole('button', { name: 'この退避データを削除', exact: true }).click();
    await rows.waitFor({ state: 'detached' });
    assert.equal(await run(`(async()=>Object.keys(await storageGetAll()).filter(key=>key.startsWith('ytar2e_recovery_equipment_')).length)()`), 0);

    // K-10: real restore button + file chooser, with normal skip setting left on.
    await run(`state.skipDuplicateImports=true;window.showSaveFilePicker=window.round6.picker;renderCurrentTab()`);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '退避JSONを復旧', exact: true }).click();
    await (await chooser).setFiles({ name: 'duplicates.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ equipment: [{ id: 'dup-a', name: 'Same' }, { id: 'dup-b', name: 'Same' }] })) });
    await page.locator('.ytar2e-import-result strong', { hasText: 'duplicates.json' }).waitFor();
    assert.equal(await run('state.equipment.length'), 2, 'recovery keeps identical content with distinct IDs');
    assert.equal(await run('state.skipDuplicateImports'), true, 'normal import setting stays enabled');
    const normal = await run(`importDataFiles([new File([JSON.stringify({equipment:[{id:'dup-c',name:'Same'}]})],'normal.json')],{kind:'equipment',mode:'append',skipDuplicates:true})`);
    assert.equal(normal[0].skippedCount, 1, 'ordinary import still skips identical content');
    for (const recovery of [false, true]) {
      const pending = run(`importDataFiles([new File([JSON.stringify({schemaVersion:3,equipment:[{id:'version-only',name:'Keep version repair'}]})],'version.json')],{kind:'equipment',mode:'replace',recovery:${recovery}})`);
      const dialog = page.getByRole('dialog', { name: '取り込みデータの不備' });
      await dialog.waitFor();
      assert.match(await dialog.textContent(), /版番号 3 → 2/);
      assert.doesNotMatch(await dialog.textContent(), /1件目/);
      await dialog.getByRole('button', { name: '該当レコードだけ除いて取り込む', exact: true }).click();
      assert.ok(!(await pending)[0].error);
      assert.equal(await run('state.equipment.length'), 1, 'version-only exclusion never empties replace/recovery');
    }
    const numeric = run(`importDataFiles([new File([JSON.stringify({equipment:[{name:123}]})],'numeric.json')],{kind:'equipment',mode:'replace'})`);
    await page.getByRole('dialog', { name: '取り込みデータの不備' }).getByRole('button', { name: '既定値に直して全件取り込む', exact: true }).click();
    assert.ok(!(await numeric)[0].error);
    assert.equal(await run('state.equipment[0].name'), '123');

    // K-12: additions-only protection is labelled by retention, not an invented cause.
    await run(`(async()=>{await storageRemove(backupStorageKey('equipment'));state.backups.equipment=null;for(let i=0;i<4;i++)await appendDocumentFromInput('equipment',{equipment:[{id:'append-only-'+i,name:'Addition '+i}]},'append');renderCurrentTab();})()`);
    const protectedOption = page.locator('[name=backup-generation] option[value=protected]');
    assert.match(await protectedOption.textContent(), /長期保持の保護枠/);
    assert.doesNotMatch(await protectedOption.textContent(), /置換・削除前/);
    assert.equal(await run('protectedBackupEntry(state.backups.equipment).document.equipment.length'), 1);
    await run(`(async()=>{state.backupSelection.equipment='protected';state.backupRestored.equipment=false;await restoreBackup('equipment');})()`);
    assert.equal(await run('state.equipment[0].name'), '123', 'the labelled protection slot is still recoverable');

    // K-12: omission counts still work when the first preset is removed entirely.
    await run(`state.activeKind='item';state.itemSearchQuery='One';state.items=normalizeItemDocument({items:[{id:'one',name:'One'},{id:'two',name:'Two'}]}).document.items;state.itemPresets=[{id:'outside',name:'Outside',itemIds:['two'],itemNames:[]},{id:'partial',name:'Partial',itemIds:['one','two'],itemNames:[]}];renderCurrentTab()`);
    const exported = page.waitForEvent('download');
    await run(`downloadJson({scope:'filtered'})`);
    const itemFile = JSON.parse(fs.readFileSync(await (await exported).path(), 'utf8'));
    assert.deepEqual(itemFile.presets.map(preset => preset.id), ['partial']);
    assert.deepEqual(itemFile.presets[0].itemIds, ['one']);
    assert.equal(await page.getByText('プリセット1件は、絞り込み外のアイテム1件を除いて書き出しました。書き出さなかったプリセット 1 件。', { exact: true }).count(), 1);

    // K-13: eight real transfers retain the latest three undo operations.
    await run(`document.querySelectorAll('.ytar2e-toast').forEach(el=>el.remove());state.characterLevelOverride='99';for(let i=0;i<8;i++)applyEquipmentToSlotWithUndo(normalizeDocument({equipment:[{name:'Round6 transfer '+i,slots:['HandR']}]}).document.equipment[0],'HandR')`);
    assert.equal(await page.locator('.ytar2e-toast').count(), 3);
    assert.equal(await page.getByRole('button', { name: '元に戻す', exact: true }).count(), 3);
    for (const expected of [6, 5, 4]) {
      await page.getByRole('button', { name: '元に戻す', exact: true }).last().click();
      assert.equal(await page.locator('[name=armamentHandRName]').inputValue(), 'Round6 transfer ' + expected);
    }
    await run(`for(let i=0;i<8;i++)showToast('Notice '+i)`);
    assert.equal(await page.locator('.ytar2e-toast').count(), 3);
    assert.deepEqual(await page.locator('.ytar2e-toast-message').allTextContents(), ['Notice 5', 'Notice 6', 'Notice 7']);
    console.log('Round6 K-09-K-13: per-archive download/delete/cancel, lossless restore, version-only exclusion, numeric name, protected label, filtered export and bounded working undo passed');
  } finally {
    await run('window.__fileSaveTestDriver.disconnect();delete window.__fileSaveTestDriver');
    await run(`window.confirm=window.round6.confirm;window.showSaveFilePicker=window.round6.picker;delete window.round6`);
    await session.detach();
    await worker.evaluate(async value => { await chrome.storage.local.clear(); await chrome.storage.local.set(value); }, original);
    await page.reload();
    await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    if (await page.locator('#ytar2e-toggle').isVisible()) await page.locator('#ytar2e-toggle').click();
  }
};
