const assert = require('node:assert/strict');

module.exports = async function round4(context, page, root) {
  const session = await context.newCDPSession(page), contexts = [];
  session.on('Runtime.executionContextCreated', event => contexts.push(event.context));
  await session.send('Runtime.enable');
  const isolated = contexts.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
  assert.ok(isolated, 'round4: real extension isolated world');
  const run = async expression => {
    const reply = await session.send('Runtime.evaluate', { expression, contextId: isolated.id, awaitPromise: true, returnByValue: true });
    assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  try {
    await page.locator('.ytar2e-kind-button', { hasText: 'アイテム' }).click();
    await page.locator('#ytar2e-panel input[type=search]').fill('');
    await page.locator('#ytar2e-panel').getByRole('button', { name: '追加', exact: true }).click();
    const form = page.locator('form.ytar2e-item-form');
    await form.locator('[name=name]').fill('Round4 new tool');
    await form.locator('[name=type]').fill('道具');
    assert.equal(await run('state.itemEditDraft.storage.mode'), 'none', 'N-01: hidden storage must not enter new draft');
    await run("state.itemEditDraft.storage.mode='capacity'");
    await form.getByRole('button', { name: '保存', exact: true }).click();
    await page.getByText('保存しました', { exact: true }).last().waitFor();
    const worker = context.serviceWorkers()[0];
    const stored = await worker.evaluate(async () => (await chrome.storage.local.get('ytar2e_item_document_v1')).ytar2e_item_document_v1);
    assert.equal(stored.items.find(item => item.name === 'Round4 new tool').storage.mode, 'none', 'N-01: new tool persists without storage');
    const card = page.locator('.ytar2e-card').filter({ has: page.locator('.ytar2e-card-title', { hasText: 'Round4 new tool' }) }).first();
    await card.getByRole('button', { name: '所持品へ追加', exact: true }).click();
    assert.equal((await page.locator('[name=items]').inputValue()).split('\n').find(line => line.startsWith('Round4 new tool')), 'Round4 new tool @[0]', 'N-01: new tool transfer has no storage wording');
    console.log('MV3 round4: N-01 add form, persisted storage and inventory transfer passed');
    const imports = await run(`(async () => {
      const results = [];
      for (const kind of ['equipment','skill','item']) {
        const key = importRecordsKey(kind);
        state.activeKind = kind;
        state.externalUpdates[kind] = false;
        const before = JSON.stringify(currentDocument(kind));
        const diskBefore = JSON.stringify(await storageGet(STORAGE_KEYS[kind]));
        const stamped = { id:'external', name:'External', createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-01T00:00:00.000Z' };
        for (const [records, message] of [[[{...stamped,name:''}],'名前がありません'],[Array.from({length:10001},(_,i)=>({...stamped,id:String(i)})),'10000件']]) {
          const value = {schemaVersion:2,[key]:records};
          if (records.length === 1) (() => { const timer=setInterval(() => { const button=document.querySelector('.ytar2e-import-repair button:last-child'); if(button) {clearInterval(timer);button.click();} },10); })();
          const confirmBefore = window.confirm; window.confirm = () => false;
          const reports = await importDataFiles([new File([JSON.stringify(value)],'external.json')], {kind,mode:'append'});
          window.confirm = confirmBefore;
          results.push(Boolean(reports.length === 1 && reports[0].error?.includes('中止') && Boolean(message) && JSON.stringify(currentDocument(kind)) === before && JSON.stringify(await storageGet(STORAGE_KEYS[kind])) === diskBefore));
          if (!results.at(-1)) return results;
        }
        const exported = exportDocumentForKind(kind,'all');
        delete exported.meta.writerId; delete exported.meta.revision;
        const reports = await importDataFiles([new File([JSON.stringify(exported)],'self-export.json')], {kind,mode:'replace'});
        results.push({ kind, reports, expected: exported[key], actual: currentDocument(kind)[key], disk: (await storageGet(STORAGE_KEYS[kind]))[key] });
      }
      state.activeTab='manage'; renderCurrentTab();
      return results;
    })()`);
    for (const result of imports) {
      if (typeof result === 'boolean') assert.equal(result, true, 'F2: cancelled blank/oversized file with memory and disk unchanged');
      else {
        assert.ok(!result.reports.some(report => report.error), JSON.stringify(result.reports));
        assert.deepEqual(result.actual, result.expected, 'N-02: valid self-export roundtrip / ' + result.kind);
        assert.deepEqual(result.disk, result.expected, 'N-02: valid self-export persists / ' + result.kind);
      }
    }
    console.log('MV3 round4: N-02 real File imports and three valid self-export roundtrips passed');
    await require('./round4-undo-test')(context, page);
    const hokanjo = await context.newPage();
    try {
      await hokanjo.goto('https://charasheet.vampire-blood.net/ara2_pc_making.html');
      await hokanjo.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
      await require('./round4-undo-test')(context, hokanjo, true);
    } finally { await hokanjo.close(); }
    if (!process.env.AR2E_ROUND3_REVERT && !process.env.AR2E_ROUND4_REVERT) await require('./round4-capacity-test')(context, page, run, root);
    await require('./round4-file-boundary-test')(run);
  } finally {
    await session.detach();
  }
};
