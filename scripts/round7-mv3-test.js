const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');

module.exports = async function round7(context) {
  const worker = context.serviceWorkers()[0];
  const originalStorage = await worker.evaluate(() => chrome.storage.local.get(null));
  const key = 'ytar2e_equipment_document_v1';
  const raw = { schemaVersion: 999, futureTop: ['preserve'], meta: { revision: 7, paletteFavorites: ['protected'], futureField: 'keep' }, equipment: [{ id: 'protected', name: 'Unreadable original', note: 'Q'.repeat(5600000) }] };
  const page = await context.newPage();
  let session, run;
  const start = async (documentValue = raw) => {
    await session?.detach();
    await worker.evaluate(async ({ key, documentValue }) => { await chrome.storage.local.clear(); await chrome.storage.local.set({ [key]: documentValue }); }, { key, documentValue });
    await page.goto('https://yutorize.work/ytsheet/ar2e/?mode=edit&id=round7');
    await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    if (await page.locator('#ytar2e-toggle').isVisible()) await page.locator('#ytar2e-toggle').click();
    session = await context.newCDPSession(page);
    const worlds = [];
    session.on('Runtime.executionContextCreated', event => worlds.push(event.context));
    await session.send('Runtime.enable');
    const world = worlds.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
    assert.ok(world, 'round7 uses the installed extension world');
    run = async expression => {
      const reply = await session.send('Runtime.evaluate', { expression, contextId: world.id, awaitPromise: true, returnByValue: true });
      assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
      return reply.result.value;
    };
    await run(`(async()=>{window.r7={native:window.showSaveFilePicker,calls:0,writes:0,closes:0,raw:JSON.stringify(await storageGet(STORAGE_KEYS.equipment))};window.confirm=()=>{throw new Error('Recovery must not use a browser confirmation');};})()`);
  };
  const unchanged = async () => assert.deepEqual(await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key), raw, 'the complete stored original stays unchanged');
  const prompt = page.getByRole('group', { name: '保存先の選択', exact: true });
  const execute = prompt.getByRole('button', { name: 'ファイルへ保存して続ける', exact: true });
  const begin = async exit => {
    assert.equal(await run('state.blockedKinds.equipment'), true, 'protection comes from actual startup');
    if (exit === 'bundled') {
      await page.getByRole('button', { name: '元データを退避して同梱データで使い始める', exact: true }).click();
    } else {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: '元データを退避してJSONを取り込む', exact: true }).click();
      await (await chooser).setFiles({ name: 'round7.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ equipment: [{ id: 'json-replacement', name: 'Round7 JSON' }] })) });
    }
    await prompt.waitFor();
    assert.equal(await page.getByRole('button', { name: '元データを退避して同梱データで使い始める', exact: true }).isDisabled(), true, 'recovery buttons stay disabled during storage/file work');
    assert.equal(await page.getByRole('button', { name: '元データを退避してJSONを取り込む', exact: true }).isDisabled(), true);
  };
  const settle = async () => {
    await prompt.waitFor({ state: 'detached' });
    // The warning is removed only after success; failed operations reenable it.
    for (let i = 0; i < 100 && await run('Boolean(state.dataImportBusy || state.pendingWarningActions?.size)'); i++) await delay(20);
    assert.equal(await run('Boolean(state.dataImportBusy || state.pendingWarningActions?.size)'), false, 'operation completes');
  };
  try {
    for (const exit of ['bundled', 'json']) {
      await start();
      assert.equal(await page.getByText(/装備の保存データを保護しました/).count(), 1);
      const capacity = await worker.evaluate(async key => ({ bytes: await chrome.storage.local.getBytesInUse(key), quota: chrome.storage.local.QUOTA_BYTES }), key);
      assert.ok(capacity.bytes > capacity.quota / 2 && capacity.bytes < capacity.quota);
      for (const stage of ['refuse', 'cancel', 'activation', 'permission', 'create', 'write', 'close']) {
        await run(`window.r7.calls=window.r7.writes=window.r7.closes=0;window.showSaveFilePicker=async()=>{
          const p=window.r7;p.calls++;p.active=navigator.userActivation.isActive;
          const stage=${JSON.stringify(stage)};
          if(stage==='cancel')throw new DOMException('The user aborted a request.','AbortError');
          if(stage==='activation')throw new DOMException('Must be handling a user gesture to show a file picker.','SecurityError');
          if(stage==='permission')throw new DOMException('Permission denied','NotAllowedError');
          return {createWritable:async()=>{if(stage==='create')throw new Error('create failed');return {write:async()=>{p.writes++;if(stage==='write')throw new Error('write failed');},close:async()=>{p.closes++;throw new Error('close failed');}};}};
        }`);
        await begin(exit);
        if (stage === 'refuse') await prompt.getByRole('button', { name: '中止', exact: true }).click();
        else await execute.click();
        await settle();
        await unchanged();
        assert.equal(await run('state.blockedKinds.equipment'), true);
        assert.deepEqual(await worker.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter(key => key.startsWith('ytar2e_recovery_'))), []);
        const probe = await run('({calls:r7.calls,writes:r7.writes,closes:r7.closes,active:r7.active})');
        assert.equal(probe.calls, stage === 'refuse' ? 0 : 1);
        if (stage !== 'refuse') assert.equal(probe.active, true, 'trusted execute click supplies fresh activation');
        assert.equal(probe.writes, ['write', 'close'].includes(stage) ? 1 : 0);
        assert.equal(probe.closes, stage === 'close' ? 1 : 0);
        if (exit === 'json') {
          const text = await page.locator('.ytar2e-import-error').textContent();
          assert.doesNotMatch(text, /The user aborted|Must be handling|Permission denied|failed/);
          if (stage === 'cancel') assert.match(text, /操作をキャンセル/);
          if (stage === 'activation') assert.match(text, /もう一度ボタンを押して、すぐに保存先/);
        }
      }
      // Read for longer than the measured activation window, then use the real API.
      await run(`window.showSaveFilePicker=options=>{const p=r7;p.active=navigator.userActivation.isActive;p.elapsed=performance.now()-p.ready;return p.native.call(window,options).catch(error=>{p.nativeError=error.name;p.nativeMessage=error.message;throw error;});};`);
      await begin(exit);
      await run('r7.ready=performance.now()');
      await delay(6100);
      await execute.click();
      await settle();
      const native = await run('({active:r7.active,elapsed:r7.elapsed,error:r7.nativeError,message:r7.nativeMessage})');
      assert.ok(native.elapsed >= 6000);
      assert.equal(native.active, true);
      assert.equal(native.error, 'AbortError', 'headless native picker reaches cancellation, rather than activation rejection');
      await unchanged();
      assert.equal(await run('state.blockedKinds.equipment'), true);
      console.log(`Round7 K-14/K-17 ${exit}: startup ${capacity.bytes}/${capacity.quota} bytes; seven failure choices preserve original; native picker after ${Math.round(native.elapsed)}ms: ${native.error}, activation=${native.active}`);

      await run(`window.showSaveFilePicker=async()=>{r7.calls++;return {createWritable:async()=>({write:async text=>{r7.file=text;},close:async()=>{r7.unchangedAtClose=JSON.stringify(await storageGet(STORAGE_KEYS.equipment))===r7.raw;r7.closed=true;}})};};`);
      await begin(exit);
      // Two immediate DOM clicks must still yield one picker and one recovery.
      await execute.evaluate(button => { button.click(); button.click(); });
      await settle();
      const success = await run('({closed:r7.closed,unchangedAtClose:r7.unchangedAtClose,file:JSON.parse(r7.file),blocked:state.blockedKinds.equipment,count:state.equipment.length})');
      assert.equal(success.closed, true);
      assert.equal(success.unchangedAtClose, true);
      assert.deepEqual(success.file, raw);
      assert.equal(success.blocked, false);
      assert.ok(success.count > 0);
      assert.equal(await run('r7.calls'), 2, 'one prior failure and one new selection, without a duplicate click');
      if (exit === 'json') assert.equal(await run('state.equipment[0].name'), 'Round7 JSON');
      // A successful replacement remains readable after a real reload.
      await page.reload();
      await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
      assert.equal(await page.getByText(/装備の保存データを保護しました/).count(), 0);
    }

    // Normal readable DB: old backup fallback also survives a long explanation.
    const valid = { ...raw, schemaVersion: 2 };
    await start(valid);
    await run(`window.confirm=()=>true;state.activeTab='json';renderCurrentTab();window.showSaveFilePicker=options=>{r7.active=navigator.userActivation.isActive;return r7.native.call(window,options).catch(error=>{r7.nativeError=error.name;throw error;});};`);
    await page.getByRole('button', { name: '同梱データに戻す', exact: true }).click();
    await prompt.waitFor();
    // The existing pre-backup flush normalizes and stamps a valid document.
    // Compare the complete snapshot after that flush, before opening the picker.
    const beforeBackup = await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
    await delay(6100);
    await execute.click();
    await prompt.waitFor({ state: 'detached' });
    assert.equal(await run('r7.active'), true);
    assert.equal(await run('r7.nativeError'), 'AbortError');

    await run('state.fileHandles.equipment=null;r7.active=false;');
    const disconnectedBefore = await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
    await page.getByRole('button', { name: '連携ファイルに保存', exact: true }).click();
    assert.equal(await run('r7.active'), true, 'unlinked save calls the native picker directly from the original click');
    assert.deepEqual(await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key), disconnectedBefore);
    assert.deepEqual(await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key), beforeBackup, 'cancelled native backup keeps the valid original');
    console.log('Round7 K-14 backup: native picker after 6100ms explanation has fresh activation; cancellation preserves DB');

    // An update arriving while the panel is open must not be overwritten.
    await run(`window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async()=>{},close:async()=>{const changed=await storageGet(STORAGE_KEYS.equipment);changed.equipment[0].name='Newer valid DB';await storageSet(STORAGE_KEYS.equipment,changed);}})});`);
    await page.getByRole('button', { name: '同梱データに戻す', exact: true }).click();
    await prompt.waitFor();
    await execute.click();
    await prompt.waitFor({ state: 'detached' });
    await page.getByText(/同梱JSONへ戻せませんでした: バックアップ中にDBまたは★が変更/).waitFor();
    assert.equal(await run(`(async()=>(await storageGet(STORAGE_KEYS.equipment)).equipment[0].name)()`), 'Newer valid DB');

    // A pre-existing external update is intentional for this action: archive
    // that stored version, then force-save the current in-memory version.
    await start(valid);
    await run(`window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async text=>{r7.externalFile=JSON.parse(text);},close:async()=>{r7.externalClosed=true;}})});`);
    const external = structuredClone(valid);
    external.equipment[0].name = 'External original';
    external.meta.writerId = 'another-tab';
    external.meta.revision = 8;
    await worker.evaluate(async ({ key, external }) => chrome.storage.local.set({ [key]: external }), { key, external });
    await page.getByText('他のタブで装備DBが更新されました', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'この内容で上書き', exact: true }).click();
    await prompt.waitFor();
    await execute.click();
    await settle();
    assert.equal(await run('r7.externalClosed'), true);
    assert.equal(await run('r7.externalFile.equipment[0].name'), 'External original', 'external original is archived before intentional overwrite');
    assert.equal(await run(`(async()=>(await storageGet(STORAGE_KEYS.equipment)).equipment[0].name)()`), 'Unreadable original', 'file fallback still allows the intentional overwrite operation');
    external.equipment[0].name = 'External second version';
    external.meta.revision = 10;
    await worker.evaluate(async ({ key, external }) => chrome.storage.local.set({ [key]: external }), { key, external });
    await page.getByText('他のタブで装備DBが更新されました', { exact: true }).waitFor();
    await run(`window.showSaveFilePicker=async()=>{throw new DOMException('The user aborted a request.','AbortError');};`);
    await page.getByRole('button', { name: 'この内容で上書き', exact: true }).click();
    await prompt.waitFor();
    await execute.click();
    await settle();
    assert.equal(await page.getByText('操作をキャンセルしました。', { exact: true }).count(), 1, 'warning actions also explain picker cancellation in Japanese');
    assert.equal(await run(`(async()=>(await storageGet(STORAGE_KEYS.equipment)).equipment[0].name)()`), 'External second version');
    assert.equal(await page.getByRole('button', { name: 'この内容で上書き', exact: true }).isEnabled(), true);

    // Opening a linked file normally ignores cancellation of its initial picker.
    // Cancellation of the subsequent mandatory backup must be explained instead.
    await start(valid);
    await run(`state.activeTab='json';renderCurrentTab();window.showOpenFilePicker=async()=>[{name:'replacement.json',getFile:async()=>new File([JSON.stringify({equipment:[{name:'Linked replacement'}]})],'replacement.json')}];window.showSaveFilePicker=async()=>{throw new DOMException('The user aborted a request.','AbortError');};`);
    await page.getByRole('button', { name: 'ファイルを開いて連携', exact: true }).click();
    await prompt.waitFor();
    const linkedBefore = await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
    await execute.click();
    await prompt.waitFor({ state: 'detached' });
    await page.getByText('JSONを開けませんでした: 操作をキャンセルしました。', { exact: true }).waitFor();
    assert.deepEqual(await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key), linkedBefore);
    assert.equal(await run('state.fileHandles.equipment'), null);

    // The third picker site (linked save) requests a fresh click after permissions.
    await start({ schemaVersion: 2, equipment: [{ id: 'keep', name: 'Keep' }] });
    await run(`state.activeTab='json';renderCurrentTab();state.fileHandles.equipment={queryPermission:async()=>{await new Promise(resolve=>setTimeout(resolve,6100));return 'denied';},requestPermission:async()=> 'denied'};window.showSaveFilePicker=options=>{r7.active=navigator.userActivation.isActive;return r7.native.call(window,options).catch(error=>{r7.nativeError=error.name;throw error;});};`);
    await page.getByRole('button', { name: '連携ファイルに保存', exact: true }).click();
    await prompt.waitFor();
    await execute.click();
    await prompt.waitFor({ state: 'detached' });
    assert.equal(await run('r7.active'), true);
    assert.equal(await run('r7.nativeError'), 'AbortError');

    // Small protected originals use a storage archive; repeated warning clicks
    // cannot create duplicate archives, including while a warning rerenders.
    await start({ schemaVersion: 999, equipment: [{ name: 'Small protected' }] });
    await page.getByRole('button', { name: '元データを退避して同梱データで使い始める', exact: true }).evaluate(button => { button.click(); button.click(); });
    await page.getByText('元データを別キーへ退避して使い始めました。データ管理から退避JSONを書き出せます。', { exact: true }).waitFor();
    assert.equal(await worker.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter(key => key.startsWith('ytar2e_recovery_equipment_')).length), 1);

    // Archive list tolerates malformed entries and updates usage without navigating.
    await start({ schemaVersion: 2, equipment: [{ id: 'keep', name: 'Keep' }] });
    await run(`(async()=>{await storageSet('ytar2e_recovery_equipment_null',null);await storageSet('ytar2e_recovery_equipment_number',42);await storageSet('ytar2e_recovery_equipment_array',[]);await storageSet('ytar2e_recovery_equipment_object',{});await storageSet('ytar2e_recovery_equipment_valid',{document:{equipment:[{name:'Archive',note:'x'.repeat(1000)}]},createdAt:'2026-11-27T12:30:54.240Z'});state.activeTab='json';renderCurrentTab();window.confirm=()=>true;})()`);
    const row = page.locator('[data-archive-key=ytar2e_recovery_equipment_valid]');
    await row.waitFor();
    assert.equal(await page.locator('[data-archive-key]').count(), 1);
    assert.match(await row.textContent(), /2026\/11\/27 21:30:54/);
    const usage = page.getByText(/^使用量:/);
    const beforeUsage = await usage.textContent();
    await row.getByRole('button', { name: 'この退避データを削除', exact: true }).click();
    await row.waitFor({ state: 'detached' });
    await page.waitForFunction(text => Array.from(document.querySelectorAll('p')).some(el => el.textContent.startsWith('使用量:') && el.textContent !== text), beforeUsage);
    assert.equal(await usage.textContent(), `使用量: ${await run('storageUsage()')}`);

    // Real filtered export distinguishes omitted presets and invalid references.
    await run(`state.activeKind='item';state.items=normalizeItemDocument({items:[{id:'one',name:'One'},{id:'two',name:'Two'}]}).document.items;state.itemSearchQuery='One';state.itemPresets=[{id:'outside',itemIds:['two'],itemNames:[]},{id:'empty',itemIds:[],itemNames:[]},{id:'missing',itemIds:['missing'],itemNames:['Missing']},{id:'partial',itemIds:['one','two','missing'],itemNames:['One','Two','Missing']}];renderCurrentTab();`);
    const pendingDownload = page.waitForEvent('download');
    await run(`downloadJson({scope:'filtered'})`);
    const exported = JSON.parse(fs.readFileSync(await (await pendingDownload).path(), 'utf8'));
    assert.deepEqual(exported.presets.map(value => value.id), ['partial']);
    assert.equal(await page.getByText('プリセット1件は、絞り込み外のアイテム2件を除いて書き出しました。書き出さなかったプリセット 3 件。', { exact: true }).count(), 1);

    // Ordinary notifications must leave all three retained undo actions available.
    await run(`document.querySelectorAll('.ytar2e-toast').forEach(el=>el.remove());r7.undos=[];for(let i=0;i<3;i++)showUndoToast('Undo '+i,()=>{r7.undos.push(i);return true;});for(let i=0;i<8;i++)showToast('Notice '+i);`);
    assert.equal(await page.getByRole('button', { name: '元に戻す', exact: true }).count(), 3);
    assert.equal(await page.locator('.ytar2e-toast').count(), 6);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '元に戻す', exact: true }).first().click();
    assert.deepEqual(await run('r7.undos'), [0, 1, 2]);
    console.log('Round7 K-15/K-16: three undo actions survive ordinary notices; malformed archive entries, JST time, live usage and accurate filtered export verified');
  } finally {
    await session?.detach();
    await page.close();
    await worker.evaluate(async value => { await chrome.storage.local.clear(); await chrome.storage.local.set(value); }, originalStorage);
  }
};
