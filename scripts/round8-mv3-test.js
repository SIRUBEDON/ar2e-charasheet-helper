const assert = require('node:assert/strict');

module.exports = async function round8(context) {
  const worker = context.serviceWorkers()[0];
  const originalStorage = await worker.evaluate(() => chrome.storage.local.get(null));
  const page = await context.newPage();
  let session;
  try {
    for (const [kind, label, recordsKey] of [['equipment', '装備', 'equipment'], ['skill', 'スキル', 'skills'], ['item', 'アイテム', 'items']]) {
      for (const changeAtClose of [false, true]) {
        console.log(`Round8 starting ${kind}: changeAtClose=${changeAtClose}`);
        await session?.detach();
        const key = `ytar2e_${kind}_document_v1`;
        const original = { schemaVersion: 2, meta: { round8Payload: 'R'.repeat(5600000) }, [recordsKey]: [{ id: 'r8-keep', name: 'Round8 Keep' }] };
        await worker.evaluate(async ({ key, original }) => { await chrome.storage.local.clear(); await chrome.storage.local.set({ [key]: original }); }, { key, original });
        await page.goto(`https://yutorize.work/ytsheet/ar2e/?mode=edit&id=round8-${kind}`);
        await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
        if (await page.locator('#ytar2e-toggle').isVisible()) await page.locator('#ytar2e-toggle').click();
        session = await context.newCDPSession(page);
        const worlds = [];
        session.on('Runtime.executionContextCreated', event => worlds.push(event.context));
        await session.send('Runtime.enable');
        const world = worlds.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
        assert.ok(world, 'round8 uses the installed extension world');
        const run = async expression => {
          const reply = await session.send('Runtime.evaluate', { expression, contextId: world.id, awaitPromise: true, returnByValue: true });
          assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
          return reply.result.value;
        };
        await run(`window.confirm=()=>true;window.r8={calls:0};window.showSaveFilePicker=()=>{r8.calls++;r8.active=navigator.userActivation.isActive;return Promise.resolve({createWritable:async()=>({write:async text=>{r8.file=JSON.parse(text);},close:async()=>{r8.unchangedAtClose=JSON.stringify(await storageGet(STORAGE_KEYS[${JSON.stringify(kind)}]))===r8.before;if(${changeAtClose}){setFavorite(${JSON.stringify(kind)},'r8-keep',false);await persistFavorites();}r8.closed=true;}})});};`);
        await page.locator('.ytar2e-kind-button').getByText(label, { exact: true }).click();
        await page.getByRole('tab', { name: 'データ管理', exact: true }).click();
        const restore = page.getByRole('button', { name: '同梱データに戻す', exact: true });
        await restore.click();
        const prompt = page.getByRole('group', { name: '保存先の選択', exact: true });
        await prompt.waitFor();
        assert.match(await prompt.textContent(), new RegExp(`${label}DB（同梱データへの復帰）`));
        const before = await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
        const memoryBefore = await run(`(async()=>{r8.before=JSON.stringify(await storageGet(STORAGE_KEYS[${JSON.stringify(kind)}]));return currentDocument(${JSON.stringify(kind)});})()`);
        // Repeating the real user operation must not even flush the DB again.
        await restore.click();
        await page.getByText(new RegExp(`${label}DBの「同梱データへの復帰」は保存先の選択を待っています`)).waitFor();
        assert.equal(await prompt.count(), 1);
        assert.equal(await run('r8.calls'), 0);
        assert.deepEqual(await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key), before);
        // Add a star through the normal UI while its backup confirmation waits.
        await page.getByRole('tab', { name: '検索・編集', exact: true }).click();
        await page.locator('.ytar2e-card').filter({ has: page.locator('.ytar2e-card-title', { hasText: 'Round8 Keep' }) }).getByRole('button', { name: '☆ お気に入り', exact: true }).click();
        assert.equal(await run(`isFavorite(${JSON.stringify(kind)},'r8-keep')`), true);
        await prompt.getByRole('button', { name: 'ファイルへ保存して続ける', exact: true }).click();
        await prompt.waitFor({ state: 'detached' });
        await page.getByText(changeAtClose ? /同梱JSONへ戻せませんでした: バックアップ中にDBまたは★が変更/ : new RegExp(`${label}を同梱JSONの\\d+件に戻しました`)).waitFor();
        const result = await run('({file:r8.file,closed:r8.closed,unchangedAtClose:r8.unchangedAtClose,active:r8.active,calls:r8.calls})');
        assert.equal(result.calls, 1);
        assert.equal(result.active, true, 'K-14 still supplies fresh activation');
        assert.equal(result.closed, true);
        assert.equal(result.unchangedAtClose, true);
        assert.deepEqual(result.file, { ...memoryBefore, meta: { ...memoryBefore.meta, paletteFavorites: ['r8-keep'] } }, 'archive includes the star added during confirmation');
        if (changeAtClose) {
          assert.deepEqual(await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key), before, 'star change during close aborts replacement');
          assert.equal(await run(`currentDocument(${JSON.stringify(kind)}).${recordsKey}[0].id`), 'r8-keep');
        } else {
          assert.equal(await run(`currentDocument(${JSON.stringify(kind)}).${recordsKey}.some(value=>value.id==='r8-keep')`), false, 'replacement really removes the old record');
          assert.deepEqual(await run(`state.backups.${kind}.favorites`), ['r8-keep']);
        }
      }
    }
    console.log('Round8 R7-01/R7-02: all three kinds deduplicate real restore requests; UI star added during confirmation is archived; close-time star changes preserve the original DB');
  } finally {
    await session?.detach();
    await page.close();
    await worker.evaluate(async value => { await chrome.storage.local.clear(); await chrome.storage.local.set(value); }, originalStorage);
  }
};
