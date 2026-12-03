const assert = require('node:assert/strict');

module.exports = async function round5(context, page) {
  page.setDefaultTimeout(5000);
  const worker = context.serviceWorkers()[0];
  const original = await worker.evaluate(() => chrome.storage.local.get(null));
  const session = await context.newCDPSession(page), contexts = [];
  session.on('Runtime.executionContextCreated', event => contexts.push(event.context));
  await session.send('Runtime.enable');
  const isolated = contexts.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
  assert.ok(isolated);
  const run = async expression => {
    const reply = await session.send('Runtime.evaluate', { expression, contextId: isolated.id, awaitPromise: true, returnByValue: true });
    assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  const check = async (expression, message) => assert.equal(await run(expression), true, message);
  try {
    await run(`(async()=>{for(const kind of ['equipment','skill','item']) {
      await storageRemove(backupStorageKey(kind)); state.backups[kind]=null;
      assignDocument(kind,await loadBundledDocument(kind),'round5',false); state.externalUpdates[kind]=false;
      await persistMirror(kind);
    } state.activeKind='equipment';state.activeTab='manage';renderCurrentTab();})()`);
    for (const choice of ['既定値に直して全件取り込む', '該当レコードだけ除いて取り込む', '中止']) {
      const before = await run('JSON.stringify(currentDocument("equipment"))');
      const pending = run(`importDataFiles([new File([JSON.stringify({schemaVersion:'2',equipment:[{id:'valid',name:'Valid',createdAt:'2026-01-02'},{id:'invalid',name:'',slots:['頭部']}]})],'repair.json')],{kind:'equipment',mode:'replace',skipDuplicates:false})`);
      const dialog = page.getByRole('dialog', { name: '取り込みデータの不備' });
      await dialog.waitFor();
      assert.match(await dialog.textContent(), /2件目.*名前.*部位/);
      await dialog.getByRole('button', { name: choice, exact: true }).click();
      const reports = await pending;
      if (choice === '中止') { assert.match(reports[0].error, /中止/); assert.equal(await run('JSON.stringify(currentDocument("equipment"))'), before); }
      else {
        assert.ok(!reports[0].error);
        assert.equal(await run('state.equipment.length'), choice.startsWith('既定値') ? 2 : 1);
        assert.equal(await run('state.equipment[0].createdAt'), '2026-01-02');
      }
    }
    console.log('Round5 F2-F4: real File repair dialog defaults / exclude / cancel passed');
    await check(`(async()=>{
      for (const kind of ['equipment','skill','item']) {
        state.activeKind=kind;
        await restoreBundledDocument(kind);
        const key=importRecordsKey(kind), first=currentDocument(kind)[key][0];
        const second={...first,id:'favorite-added-'+kind};
        state.favorites[kind]=[first.id]; await persistFavorites();
        const input={schemaVersion:2,meta:{paletteFavorites:[second.id]},[key]:[first,second]};
        await replaceDocumentFromInput(kind,input,'linked',false);
        if(!state.favorites[kind].includes(first.id)||!state.favorites[kind].includes(second.id))return false;
        const reports=await importDataFiles([new File([JSON.stringify(input)],'favorites.json')],{kind,mode:'replace',skipDuplicates:false});
        if(reports[0].error||!state.favorites[kind].includes(first.id))return false;
        await restoreBundledDocument(kind); if(!state.favorites[kind].includes(first.id))return false;
      }return true;
    })()`, 'F1 favorites survive linked / import / bundled replacement for all kinds');
    await check(`(async()=>{
      const kind='equipment'; state.activeKind=kind; await replaceDocumentFromInput(kind,{equipment:[{id:'base',name:'Before append'}]},'base',true);
      const content = value => JSON.stringify(value,(_,entry)=>entry && typeof entry==='object' && !Array.isArray(entry) ? Object.fromEntries(Object.entries(entry).sort(([a],[b])=>a.localeCompare(b))) : entry);
      const protectedBefore=content(protectedBackupEntry(state.backups[kind]));
      for(let i=0;i<4;i++) await appendDocumentFromInput(kind,{equipment:[{id:'append-'+i,name:'Append '+i}]},'append');
      const saved=await storageGet(backupStorageKey(kind));
      if(saved.previous.length!==2 || content(saved.protected)!==protectedBefore)return {stage:'rotation',previous:saved.previous.length,before:protectedBefore,after:JSON.stringify(saved.protected)};
      const originalSet=storageSet; storageSet=async(key,value)=>{if(key===backupStorageKey(kind))throw new Error('quota');return originalSet(key,value);};
      try {await appendDocumentFromInput(kind,{equipment:[{id:'optional',name:'Optional backup'}]},'append');}
      finally {storageSet=originalSet;}
      return state.equipment.some(item=>item.id==='optional') && content((await storageGet(backupStorageKey(kind))).protected)===protectedBefore || {stage:'optional',names:state.equipment.map(item=>item.name),before:protectedBefore,after:JSON.stringify((await storageGet(backupStorageKey(kind))).protected)};
    })()`, 'F10 dedicated destructive backup survives additions and optional quota failure');
    await check(`(async()=>{
      const reports=await importDataFiles([new File([JSON.stringify({equipment:[{name:'Selected'}],skills:[{name:'Ignored'}]})],'mixed.json')],{kind:'equipment',mode:'replace'});
      if(reports[0].error||!reports[0].warnings.some(value=>value.includes('スキル')))return false;
      await replaceDocumentFromInput('equipment',[{name:'Unclassified'}],'array',true);
      const wrong=await importDataFiles([new File([JSON.stringify({skills:[{name:'Wrong'}]})],'wrong.json')],{kind:'equipment'});
      return state.equipment[0].name==='Unclassified' && Boolean(wrong[0].error);
    })()`, 'F8 selected section, unclassified array and wrong-kind protection');
    await check(`(async()=>{
      const confirmBefore=window.confirm;let asks=0;window.confirm=()=>{asks++;return true;};
      try {
        const text=JSON.stringify({equipment:[{id:'large-file',name:'Large file'}]});
        const file=new File([text,' '.repeat(10*1024*1024-text.length+1)],'large.json');
        const reports=await importDataFiles([file],{kind:'equipment',mode:'replace'});
        const rows=parseDelimitedRows('x\\n'.repeat(1001));
        return !reports[0].error && state.equipment[0].id==='large-file' && rows.length>1000 && asks===2;
      } finally {window.confirm=confirmBefore;}
    })()`, 'F2 large files and paste rows proceed after confirmation');
    await check(`(async()=>{
      const before=JSON.stringify(currentDocument('equipment'));let written='';
      const handle={name:'round5.json',createWritable:async()=>({write:async value=>{written=value;},close:async()=>{}})};
      window.showSaveFilePicker=async()=>handle;state.activeKind='equipment';state.fileHandles.equipment=null;
      await saveJsonFile();
      if(state.fileHandles.equipment!==handle||JSON.parse(written).equipment[0].name!==state.equipment[0].name||JSON.stringify(currentDocument('equipment'))!==before)return false;
      state.fileHandles.equipment=null;window.showSaveFilePicker=async()=>{throw new DOMException('cancel','AbortError');};await saveJsonFile();
      return !state.fileHandles.equipment && JSON.stringify(currentDocument('equipment'))===before;
    })()`, 'F20 disconnected save chooses destination without DB replacement; cancel preserves data');
    await check(`(()=>{
      document.querySelectorAll('.ytar2e-toast').forEach(el=>el.remove());
      const item=normalizeSkillDocument({skills:[{name:'Expression transfer',cost:'SL×2',source:'New source'}]}).document.skills[0];
      setFieldValue(document,'skill1Name','');
      const wrote=performSheetActionWithUndo('skill',()=>applySkillToRow(item,1));
      return wrote && getField(document,'skill1Name').value===item.name && getField(document,'skill1Cost').value==='' && getField(document,'skill1Type').value==='New source' && document.querySelector('#ytar2e-toasts').textContent.includes('未入力');
    })()`, 'F13/F19 expression cost clears only cost; missing source added without confirm');
    await check(`(()=>{
      const item={name:'薬:A\\n次',weight:1,price:10};
      const originalName=item.name;
      const wrote=applyInventoryItemToSheet(item);
      const first=appendEquipmentPurchaseToCashbook(item),second=appendEquipmentPurchaseToCashbook(item);
      const third=appendInventoryItemPurchaseToCashbook(item),fourth=appendInventoryItemPurchaseToCashbook(item);
      return wrote && first && second && third && fourth && item.name===originalName && getField(document,'items').value.includes('薬:A 次') && document.querySelector('#ytar2e-toasts').textContent.includes('区切り');
    })()`, 'F12/F14/F19 repeat purchases and colon/newline inventory transfer');
    await check(`(()=>{
      const confirmBefore=window.confirm;let asks=0;window.confirm=()=>{asks++;return true;};state.characterLevelOverride='99';
      setFieldValue(document,'armamentHandLName','Shield');
      const item=normalizeDocument({equipment:[{name:'One or two',usage:'片（両）'}]}).document.equipment[0];
      applyEquipmentToSlotWithWarning(item,'HandR');const one=asks;item.usage='両';applyEquipmentToSlotWithWarning(item,'HandR');window.confirm=confirmBefore;
      return one===0 && asks===1;
    })()`, 'F15/F19 two-hand confirmation only for exact 両');
    await run(`state.activeKind='equipment';state.activeTab='manage';state.searchQuery='';state.equipment=normalizeDocument({equipment:[{id:'edit-zero',name:'Same edit',equipLevel:0,weight:-2,price:-3},{id:'same-edit',name:'Same edit'}]}).document.equipment;state.editDraft=null;renderCurrentTab();window.round5Confirm=window.confirm;window.round5Asks=0;window.confirm=()=>{window.round5Asks++;return true;};`);
    await page.locator('#ytar2e-panel').getByRole('button', { name: '編集', exact: true }).first().click();
    for (const name of ['equipLevel','weight','price']) assert.equal(await page.locator('form.ytar2e-inline-form').locator(`[name=${name}]`).getAttribute('min'), null, 'F16 no numeric lower bound');
    await page.locator('#ytar2e-panel').getByRole('button', { name: '編集', exact: true }).last().click();
    assert.equal(await run('window.round5Asks'), 0, 'F16 unchanged draft needs no confirmation');
    await page.locator('form.ytar2e-inline-form [name=name]').fill('Changed draft');
    await page.locator('#ytar2e-panel').getByRole('button', { name: '編集', exact: true }).first().click();
    assert.equal(await run('window.round5Asks'), 1, 'F16 changed draft confirms discard');
    await page.locator('form.ytar2e-inline-form [name=price]').fill('-4');
    await run(`window.round5SaveDone=new Promise(resolve=>{
      const original=runDocumentAction;
      runDocumentAction=async(...args)=>{
        try { const result=await original(...args);resolve({result});return result; }
        catch(error) { resolve({error:String(error)});throw error; }
        finally { runDocumentAction=original; }
      };
    });void 0;`);
    await page.locator('form.ytar2e-inline-form').getByRole('button', { name: '保存', exact: true }).click();
    assert.deepEqual(await run('window.round5SaveDone'), { result: true }, 'F16 editor save must complete successfully before checking that the form closes');
    await page.locator('form.ytar2e-inline-form').waitFor({ state: 'detached' });
    assert.equal(await run('state.equipment.find(item=>item.id==="edit-zero").equipLevel'), 0, 'F16 existing zero level saves');
    assert.equal(await run(`(async()=>(await storageGet(STORAGE_KEYS.equipment)).equipment.find(item=>item.id==='edit-zero').price)()`), -4, 'F16 negative price reaches browser storage');
    assert.equal(await run('window.round5Asks'), 1, 'F19 same-name save does not confirm');
    await run('window.confirm=window.round5Confirm');
    await check(`(async()=>{
      state.activeKind='item';state.activeTab='manage';state.itemSearchQuery='One';
      state.items=normalizeItemDocument({items:[{id:'one',name:'One'},{id:'two',name:'Two'}]}).document.items;
      state.itemPresets=[{id:'all',name:'Set',itemIds:['one','two','ghost'],itemNames:[]}];renderCurrentTab();
      const exported=exportDocumentForKind('item','filtered');
      return exported.presets.length===1 && exported.presets[0].itemIds.join()==='one' && document.querySelector('#ytar2e-panel').textContent.includes('1件が見つかりません');
    })()`, 'F5/F6 missing references stay visible and filtered export keeps partial preset');
    const downloadPending = page.waitForEvent('download');
    await run("downloadJson({scope:'filtered'})");
    const download = await downloadPending;
    assert.ok(download.suggestedFilename().includes('filtered'));
    assert.ok(await page.getByText('プリセット1件は、絞り込み外のアイテム1件を除いて書き出しました。', { exact: true }).count(), 'F6 omission counts exclude unresolved references');
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await page.locator('#ytar2e-panel').evaluate(el => getComputedStyle(el).colorScheme), 'light', 'F17 forced light theme');
    await run("state.activeKind='equipment';state.activeTab='manage';state.searchQuery='';renderCurrentTab()");
    await page.locator('[name=armamentHandRName]').focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#ytar2e-panel').isVisible(), true, 'F18 outside Esc preserves panel');
    assert.equal(await page.locator('.ytar2e-slot-reset').first().evaluate(el => el.tabIndex), 0, 'F18 reset is tabbable');
    await run("state.equipment=[{...state.equipment[0],id:'suggest',name:'Round5 Suggest'}];closeSuggestion()");
    await page.locator('[name=armamentHandRName]').fill('Round5');
    await page.locator('#ytar2e-suggest [role=option]').first().waitFor();
    assert.equal(await page.locator('#ytar2e-suggest [role=option]').first().getAttribute('aria-selected'), 'true');
    await page.locator('[name=armamentHandRName]').press('End');
    await page.keyboard.type(' S');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('[name=armamentHandRName]').inputValue(), 'Round5 Suggest', 'F18 typing keeps Enter selection');
    await page.locator('[name=armamentHandRName]').fill('Round5');
    await page.locator('[name=armamentHandRName]').dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
    assert.equal(await page.locator('[name=armamentHandRName]').inputValue(), 'Round5', 'F18 IME Enter does not transfer');
    await run("closeSuggestion(); state.editDraft=null;renderCurrentTab()");
    for (const [kind, label] of [['equipment','装備'],['skill','スキル'],['item','アイテム']]) {
      await page.locator('.ytar2e-kind-button', { hasText: label }).click();
      const bulk = page.locator('.ytar2e-bulk-add').filter({ has: page.locator('summary', { hasText: /^まとめて追加$/ }) });
      await bulk.evaluate(el => { el.open = true; });
      for (let i = 0; i < 2; i++) await bulk.getByRole('button', { name: '行追加', exact: true }).click();
      assert.equal(await bulk.locator('[name=name]').count(), 8, 'K-02: row additions remain before entering the eighth row');
      await bulk.locator('[name=name]').nth(7).fill('Eighth row '+kind);
      await page.getByRole('tab', { name: 'データ管理', exact: true }).click();
      await page.getByRole('tab', { name: '検索・編集', exact: true }).click();
      assert.equal(await bulk.locator('[name=name]').count(), 8, 'K-02: all eight rows remain after rerender');
      assert.equal(await bulk.locator('[name=name]').nth(7).inputValue(), 'Eighth row '+kind, 'K-02: eighth row survives tab switch');
      await page.locator('#ytar2e-panel').getByRole('button', { name: '編集', exact: true }).first().click();
      assert.equal(await bulk.locator('[name=name]').count(), 8, 'K-02: all eight rows remain after rerender');
      assert.equal(await bulk.locator('[name=name]').nth(7).inputValue(), 'Eighth row '+kind, 'K-02: opening edit preserves bulk');
    }
    console.log('Round5 F12-F20 and K-02: fixture transfer, theme, keyboard and eight-row preservation passed');
    await worker.evaluate(() => chrome.storage.local.set({ ytar2e_character_level_override_v1: '7' }));
    const legacyLevelPage = await context.newPage();
    try {
      await legacyLevelPage.goto('https://yutorize.work/ytsheet/ar2e/?mode=edit&id=legacy-level');
      await legacyLevelPage.locator('#ytar2e-toggle').waitFor({state:'attached'});
      if(await legacyLevelPage.locator('#ytar2e-toggle').isVisible()) await legacyLevelPage.locator('#ytar2e-toggle').click();
      const level = legacyLevelPage.getByText('現在Lv', { exact: true }).locator('..').locator('input');
      assert.equal(await level.inputValue(), '7', 'F11 missing character value falls back to legacy common value');
      assert.equal(await level.isEnabled(), true, 'F11 detected level does not disable manual override');
      await level.fill('4'); await level.dispatchEvent('change');
      await legacyLevelPage.waitForTimeout(20);
      assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('ytar2e_character_level_override_v1')).ytar2e_character_level_override_v1), '7', 'F11 common legacy value is retained');
    } finally { await legacyLevelPage.close(); }
    await run("state.activeKind='equipment';state.activeTab='json';state.externalUpdates.equipment=false;state.blockedKinds.equipment=true");
    await worker.evaluate(() => chrome.storage.local.set({ ytar2e_equipment_document_v1: { schemaVersion: 999, equipment: [{ name: 'Protected original' }] } }));
    const archiveFailure = check(`(async()=>{
      const before=JSON.stringify(await storageGet(STORAGE_KEYS.equipment)), originalSet=storageSet;
      storageSet=async(key,value)=>{if(key.startsWith('ytar2e_recovery_'))throw new Error('quota');return originalSet(key,value);};
      let failed=false;try {await recoverProtectedDocument('equipment');} catch(_) {failed=true;} finally {storageSet=originalSet;}
      return failed && state.blockedKinds.equipment && JSON.stringify(await storageGet(STORAGE_KEYS.equipment))===before;
    })()`, 'F9 archive failure leaves protected original untouched');
    await page.getByRole('group', { name: '保存先の選択', exact: true }).getByRole('button', { name: '中止', exact: true }).click();
    await archiveFailure;
    await check(`(async()=>{
      const value=await recoverProtectedDocument('equipment');
      const archives=Object.entries(await storageGetAll()).filter(([key])=>key.startsWith('ytar2e_recovery_equipment_'));
      return Boolean(value) && !state.blockedKinds.equipment && archives.some(([,value])=>value.document.schemaVersion===999);
    })()`, 'F9 protected exit archives unreadable original before replacing');
    await run("state.blockedKinds.equipment=true;state.externalUpdates.equipment=false");
    const recoveryPending = run(`importDataFiles([new File([JSON.stringify({schemaVersion:2,equipment:[{name:''},{name:'Recovered'}]})],'recovery.json')],{kind:'equipment',mode:'replace',recovery:true,skipDuplicates:false})`);
    await page.getByRole('dialog', { name: '取り込みデータの不備' }).getByRole('button', { name: '該当レコードだけ除いて取り込む', exact: true }).click();
    assert.ok(!(await recoveryPending)[0].error, 'F9/S-05 protected JSON recovery passes choice flow');
    assert.equal(await run('state.equipment[0].name'), 'Recovered');
    const beforeRecovery = await run('JSON.stringify(currentDocument("equipment"))');
    const ordinaryPending = run(`importDataFiles([new File([JSON.stringify({equipment:[{name:''},{name:'Recovered again'}]})],'archived.json')],{kind:'equipment',mode:'replace',recovery:true,skipDuplicates:false})`);
    await page.getByRole('dialog', { name: '取り込みデータの不備' }).getByRole('button', { name: '既定値に直して全件取り込む', exact: true }).click();
    assert.ok(!(await ordinaryPending)[0].error, 'S-05 ordinary archive recovery accepts repaired blanks');
    assert.deepEqual(await run('protectedBackupEntry(state.backups.equipment).document'), JSON.parse(beforeRecovery), 'S-05 current DB backed up before recovery');
    await check(`(async()=>{
      const originalConfirm=window.confirm;window.confirm=()=>true;
      try {
        const value={equipment:Array.from({length:10001},(_,index)=>({id:'recovery-'+index,name:'Large recovery '+index}))};
        const reports=await importDataFiles([new File([JSON.stringify(value)],'large-recovery.json')],{kind:'equipment',mode:'replace',recovery:true,skipDuplicates:false});
        return !reports[0].error && state.equipment.length===10001 && protectedBackupEntry(state.backups.equipment).document.equipment.length===2;
      } finally {window.confirm=originalConfirm;}
    })()`, 'S-05 oversized archived DB is recoverable after confirmation with prior data backed up');
    console.log('Round5 F9 / S-05: protected archive exit passed');
  } finally {
    await session.detach();
    await worker.evaluate(async original => { await chrome.storage.local.clear(); await chrome.storage.local.set(original); }, original);
    await page.reload();
    await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    if (await page.locator('#ytar2e-toggle').isVisible()) await page.locator('#ytar2e-toggle').click();
  }
};
