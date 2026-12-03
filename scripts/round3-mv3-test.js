const assert = require('node:assert/strict');
module.exports = async function round3(context, page, root) {
  page.on('dialog', dialog => dialog.dismiss());
  const session = await context.newCDPSession(page);
  const contexts = [];
  session.on('Runtime.executionContextCreated', event => contexts.push(event.context));
  await session.send('Runtime.enable');
  const isolated = contexts.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
  assert.ok(isolated, 'real extension isolated world must exist');
  const run = async expression => {
    const reply = await session.send('Runtime.evaluate', { expression, contextId: isolated.id, awaitPromise: true, returnByValue: true });
    assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  const worker = context.serviceWorkers()[0];
  const check = async (expression, label) => { console.log('MV3: '+label); const value = await run(expression); assert.equal(value,true,label); };
  await check(`(async () => {
    for (const kind of ['equipment','skill','item']) {
      const key = kind === 'skill' ? 'skills' : kind === 'item' ? 'items' : 'equipment';
      const raw = { schemaVersion: 2, [key]: [{ id: 'blank-'+kind, name: '' }] };
      await chrome.storage.local.set({ [STORAGE_KEYS[kind]]: raw });
      const loaded = await loadInitialDocument(kind);
      if (loaded.document[key][0].name !== '') return false;
      assignDocument(kind, loaded, 'test', false); state.externalUpdates[kind]=false;
      await saveBackup(kind, { required: true });
      state.backupRestored[kind] = false;
      await restoreBackup(kind);
      if (state.blockedKinds[kind]) return false;
      const exportedDocument = exportDocumentForKind(kind,'all'); delete exportedDocument.meta.writerId; delete exportedDocument.meta.revision;
      const exported = JSON.stringify(exportedDocument);
      const before=JSON.stringify(currentDocument(kind));
      (() => { const timer=setInterval(() => { const button=document.querySelector('.ytar2e-import-repair button:last-child'); if(button) {clearInterval(timer);button.click();} },10); })();
      try { await replaceDocumentFromInput(kind, exported, 'roundtrip', false); return false; }
      catch(error) { if(!error.message.includes('中止')) throw error; }
      if(JSON.stringify(currentDocument(kind))!==before) return false;
    }
    return true;
  })()`, 'priority 1: three kinds stored load/restore, blank self-export import cancelled');
  const failNext = async kind => worker.evaluate(key => {
    const original=chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set=function(data,callback){
      if(Object.hasOwn(data,key)){chrome.storage.local.set=original;throw new Error('Round3 injected write failure');}
      return original(data,callback);
    };
  }, `ytar2e_${kind}_document_v1`);
  for(const kind of ['equipment','skill','item']) {
    await failNext(kind);
    await check(`(async()=>{
      const kind=${JSON.stringify(kind)}, key=kind==='skill'?'skills':kind==='item'?'items':'equipment';
      const count=state[key].length;
      await runDocumentAction(kind,null,async()=>{state[key].push({...state[key][0],id:'blank-rollback'});await persistMirror(kind);});
      return state[key].length===count && state[key][0].name==='' && !state.externalUpdates[kind] && await persistMirror(kind);
    })()`, 'priority 1: blank DB rollback and retry / '+kind);
  }
  await run(`(async()=>{for(const kind of ['equipment','skill','item']){await chrome.storage.local.remove(backupStorageKey(kind));state.backups[kind]=null;}})()`);
  for(const kind of ['skill','item','equipment']) {
    await check(`(async()=>{
      const kind=${JSON.stringify(kind)}, key=kind==='skill'?'skills':kind==='item'?'items':'equipment';
      const raw={schemaVersion:2,meta:{writerId:state.writerId},[key]:Array.from({length:10001},(_,i)=>({id:'large-'+i,name:'Large '+i}))};
      await chrome.storage.local.set({[STORAGE_KEYS[kind]]:raw});
      assignDocument(kind,await loadInitialDocument(kind),'large',false);state.externalUpdates[kind]=false;
      await saveBackup(kind,{required:true});state.backupRestored[kind]=false;
      await restoreBackup(kind);
      const exported=exportDocumentForKind(kind,'all'); delete exported.meta.writerId; delete exported.meta.revision;
      const before=JSON.stringify(currentDocument(kind));
      try { await replaceDocumentFromInput(kind,JSON.stringify(exported),'roundtrip',false); return false; }
      catch(error) { if(!error.message.includes('中止')) throw error; }
      if(JSON.stringify(currentDocument(kind))!==before) return false;
      return state[key].length===10001;
    })()`, 'priority 2: large stored DB load/restore, oversized self-export import cancelled / '+kind);
    await failNext(kind);
    await check(`(async()=>{
      const kind=${JSON.stringify(kind)}, key=kind==='skill'?'skills':kind==='item'?'items':'equipment';
      await runDocumentAction(kind,null,async()=>{state[key].push({...state[key][0],id:'large-rollback'});await persistMirror(kind);});
      return state[key].length===10001 && !state.externalUpdates[kind] && await persistMirror(kind);
    })()`, 'priority 2: large DB rollback and retry / '+kind);
    if(kind!=='equipment') await run(`(async()=>{
      const kind=${JSON.stringify(kind)};
      await chrome.storage.local.remove([STORAGE_KEYS[kind],backupStorageKey(kind)]);
      state.backups[kind]=null;state.revisions[kind]=0;state.observedRevisions[kind]=0;
      assignDocument(kind,await loadBundledDocument(kind),'bundled',false);await persistMirror(kind);
    })()`);
  }
  await worker.evaluate(() => {
    const original=chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set=function(data, callback){
      if(Object.hasOwn(data,'ytar2e_equipment_document_v1')){ chrome.storage.local.set=original; throw new Error('Round3 injected save failure'); }
      return original(data,callback);
    };
  });
  await check(`(async()=>{
    const count=state.equipment.length;
    await runDocumentAction('equipment',null,async()=>{ state.equipment.push({...state.equipment[0],id:'must-rollback'}); await persistMirror('equipment'); });
    return state.equipment.length===count && !state.externalUpdates.equipment && await persistMirror('equipment');
  })()`, 'priority 5 and R2-P-02: worker failure rolls large DB back and allows retry');
  await check(`(async () => {
    state.activeKind='equipment';
    state.externalUpdates.equipment=false;
    await restoreBundledDocument('equipment');
    const doc=currentDocument('equipment'); doc.meta.revision=999;
    await replaceDocumentFromInput('equipment',doc,'foreign revision',false);
    await appendDocumentFromInput('equipment',{schemaVersion:2,equipment:[{id:'append-revision',name:'Revision probe'}]},'append');
    state.equipment[0].note += ' edited after import';
    return await persistMirror('equipment');
  })()`, 'priority 4: import revision never poisons next save');
  await check(`(async()=>{
    for(const kind of ['equipment','skill','item']) { await chrome.storage.local.remove(backupStorageKey(kind)); state.backups[kind]=null; }
    const before=JSON.stringify(currentDocument('equipment'));
    const linked=state.fileHandles.equipment;
    const bytes=new Uint8Array([...new TextEncoder().encode(JSON.stringify({schemaVersion:2,equipment:[{name:'X'}]}).replace('X','PLACEHOLDER').split('PLACEHOLDER')[0]),0x82,0xa0,...new TextEncoder().encode(JSON.stringify({schemaVersion:2,equipment:[{name:'X'}]}).replace('X','PLACEHOLDER').split('PLACEHOLDER')[1])]);
    window.showOpenFilePicker=async()=>[{getFile:async()=>new File([bytes],'shift-jis.json')}];
    await openJsonFile();
    return JSON.stringify(currentDocument('equipment'))===before && state.fileHandles.equipment===linked;
  })()`, 'priority 7: invalid UTF-8 linked file preserves DB and handle');
  await run(`state.activeKind='equipment'; state.equipment=[normalizeEquipmentItem({id:'draft-probe',name:'Draft Probe',note:'NOTE',effectMemo:'EFFECT',link:{tag:'Old',threshold:1,effect:'Old effect'}},0,[]),normalizeEquipmentItem({id:'other-probe',name:'Other Probe'},1,[])]; state.searchQuery=''; state.editingId='draft-probe'; state.editDraft=clone(state.equipment[0]); renderCurrentTab();`);
  const form=page.locator('#ytar2e-panel form');
  await form.locator('[name=description]').fill('NOTE\nEFFECT!');
  await form.locator('details').filter({has:page.locator('summary',{hasText:'リンク装備'})}).evaluate(el=>{el.open=true;});
  for(const [name,value] of [['linkTag','L1'],['linkThreshold','4'],['linkEffect','E1']]) await form.locator(`[name=${name}]`).fill(value);
  await page.locator('#ytar2e-panel [name=sort]').selectOption('nameDesc');
  await form.locator('details').filter({has:page.locator('summary',{hasText:'リンク装備'})}).evaluate(el=>{el.open=true;});
  for(const [name,value] of [['linkTag','L2'],['linkThreshold','9'],['linkEffect','E2']]) await form.locator(`[name=${name}]`).fill(value);
  await page.locator('.ytar2e-card').filter({has:page.locator('.ytar2e-card-title',{hasText:'Other Probe'})}).first().getByRole('button',{name:'複製',exact:true}).click();
  await page.getByText('複製しました',{exact:true}).last().waitFor();
  assert.equal(await form.locator('[name=description]').inputValue(),'NOTE\nEFFECT!','priority 8: effect must not duplicate');
  for(const [name,value] of [['linkTag','L2'],['linkThreshold','9'],['linkEffect','E2']]) assert.equal(await form.locator(`[name=${name}]`).inputValue(),value,'priority 8: link draft must not rewind');
  const equipmentBeforeUndo = await page.locator('[name=armamentHandRName]').inputValue();
  await run(`document.querySelectorAll('.ytar2e-toast').forEach(el=>el.remove()); applyEquipmentToSlotWithUndo(state.equipment[0],'HandR');`);
  const transferred=await page.locator('[name=armamentHandRName]').inputValue();
  await page.locator('[name=armamentHandRName]').fill('Manual protected');
  const undo=page.getByRole('button',{name:'元に戻す',exact:true}).first();
  await undo.click();
  assert.equal(await page.locator('[name=armamentHandRName]').inputValue(),'Manual protected','priority 9: undo must preserve manual input');
  assert.equal(await undo.count(),1,'R2-P-06: rejected undo must stay retryable');
  await page.locator('[name=armamentHandRName]').fill(transferred);
  await undo.click();
  assert.equal(await page.locator('[name=armamentHandRName]').inputValue(), equipmentBeforeUndo, 'T-01: equipment retry restores original value');
  assert.equal(await undo.count(), 0, 'T-01: successful equipment retry dismisses undo');
  const bundled = JSON.parse(require('node:fs').readFileSync(require('node:path').join(root,'data/items.json'),'utf8'));
  const bag=bundled.items.find(item=>item.storage?.mode==='capacity' && item.kind==='item');
  bundled.items.push({...bag,id:'retagged-storage',name:'Retagged storage',type:'道具'});
  await run(`state.activeKind='item'; assignDocument('item',normalizeItemDocument(${JSON.stringify(bundled)}),'bundled',false); renderCurrentTab(); setPanelOpen(true);`);
  for (const item of bundled.items) {
    await page.locator('#ytar2e-panel input[type=search]').fill(item.name);
    const card=page.locator('.ytar2e-card').filter({has:page.locator('.ytar2e-card-title',{hasText:item.name})}).first();
    await card.getByRole('button',{name:'編集',exact:true}).click();
    const before=await run(`JSON.stringify(state.items.find(item=>item.id===${JSON.stringify(item.id)}).storage)`);
    await page.locator('#ytar2e-panel form.ytar2e-item-form').getByRole('button',{name:'保存',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#ytar2e-panel form.ytar2e-item-form'));
    assert.equal(await run(`JSON.stringify(state.items.find(item=>item.id===${JSON.stringify(item.id)}).storage)`),before,'priority 6/A13: bundled storage must survive save');
  }
  await check(`(async()=>{state.activeKind='equipment'; await flushPersistMirror('equipment'); const before=state.revisions.equipment; await flushPersistMirror('equipment'); await flushPersistMirror('equipment'); return state.revisions.equipment===before;})()`, 'priority 10: no-op real storage writes');
  const manager=await context.newPage(); await manager.goto('chrome://extensions/');
  await manager.evaluate(id=>chrome.management.setEnabled(id,false),new URL(worker.url()).hostname);
  await manager.close();
  await check(`(async()=>{
    for(let i=0;i<200 && chrome.runtime?.id;i++) await new Promise(resolve=>setTimeout(resolve,10));
    if(chrome.runtime?.id) return false;
    const apiPresent=Boolean(chrome.storage?.local);
    const rawFavorites=JSON.stringify(state.favoriteBaseline), rawLevel=state.characterLevelOverride;
    await toggleFavorite('equipment',state.equipment[0].id);
    await saveCharacterLevelOverride('8');
    savePanelWidth(470); savePanelCollapsed(false);
    await new Promise(resolve=>setTimeout(resolve,0));
    if(!apiPresent || JSON.stringify(state.favorites)!==rawFavorites || state.characterLevelOverride!==rawLevel || Object.keys(localStorage).some(key=>key.startsWith('ytar2e_'))) return false;
    document.querySelectorAll('.ytar2e-toast').forEach(el=>el.remove());
    await runDocumentAction('equipment',null,async()=>{state.equipment.push({...state.equipment[0],id:'disabled-copy'});await persistOrWarn('equipment');});
    const messages=Array.from(document.querySelectorAll('.ytar2e-toast-message'),el=>el.textContent);
    if(messages.some(message=>message.includes('画面上の変更は残っています'))||!messages.some(message=>message.includes('画面の変更を元に戻しました')))return false;
    console.log('MV3 T-04: invalidated context rejected writes with untouched chrome.storage API');
    Object.defineProperty(chrome,'storage',{value:undefined,configurable:true});
    const before=JSON.stringify(state.favoriteBaseline), level=state.characterLevelOverride;
    await toggleFavorite('equipment',state.equipment[0].id);
    await saveCharacterLevelOverride('9');
    savePanelWidth(480); savePanelCollapsed(true);
    await new Promise(resolve=>setTimeout(resolve,0));
    return JSON.stringify(state.favorites)===before && state.characterLevelOverride===level && !Object.keys(localStorage).some(key=>key.startsWith('ytar2e_'));
  })()`, 'priority 3 / T-04: real disable with intact API, then missing API, rejects writes without site storage');
  assert.ok(worker, 'real service worker');
  await session.detach();
};
