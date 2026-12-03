const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function cleanupExtensionProfile(profile, failure) {
  if (path.dirname(profile) !== os.tmpdir() || !path.basename(profile).startsWith('ar2e-extension-')) throw new Error('Unexpected extension profile path');
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch (error) {
    if (!failure) throw error;
    console.error('Profile cleanup also failed:', error);
  }
}

module.exports = async function checkExtension(chromium, root) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ar2e-extension-'));
  const extension = path.join(profile, 'extension');
  fs.mkdirSync(extension);
  for (const name of ['src', 'data', 'icons', 'manifest.json']) fs.cpSync(path.join(root, name), path.join(extension, name), { recursive: true });
  const acorn = require('acorn');
  const contentFiles = require('./content-loader').files(root);
  for (const file of contentFiles) fs.writeFileSync(path.join(extension, file), require('./content-loader').applyAuditMutation(fs.readFileSync(path.join(root, file), 'utf8')));
  if (process.env.AR2E_ROUND3_REVERT) {
    const value=require('./round3-reverts.json')[process.env.AR2E_ROUND3_REVERT];
    for (const [file,from,to] of (Array.isArray(value[0]) ? value : [value])) {
      const filename=path.join(extension,file), source=fs.readFileSync(filename,'utf8').replace(/\r\n/g,'\n');
      assert.equal(source.split(from).length,2,'revert must apply exactly once');
      fs.writeFileSync(filename,source.replace(from,()=>to));
    }
  }
  if (process.env.AR2E_ROUND4_REVERT) {
    for (const [file, from, to] of require('./round4-reverts.json')[process.env.AR2E_ROUND4_REVERT]) {
      const filename = path.join(extension, file), source = fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
      assert.equal(source.split(from).length, 2, 'round4 revert must apply exactly once');
      fs.writeFileSync(filename, source.replace(from, () => to));
    }
  }
  const names = contentFiles.flatMap(file => {
    const ast = acorn.parse(fs.readFileSync(path.join(root, file), 'utf8'), { ecmaVersion: 'latest' });
    const nodes = ast.body[0]?.expression?.callee?.body?.body || ast.body;
    return nodes.flatMap(node => node.type === 'FunctionDeclaration' ? [node.id.name] : node.type === 'VariableDeclaration' ? node.declarations.map(d => d.id.name) : []);
  });
  fs.writeFileSync(path.join(extension, 'gate-first.js'), `const ar2eGateValue = 41; function ar2eGateFunction() { return ar2eGateValue + 1; }\nconst ar2eGateCollisions = ${JSON.stringify(names)}.filter(name => name in window);`);
  fs.writeFileSync(path.join(extension, 'gate-second.js'), `if (ar2eGateValue !== 41 || ar2eGateFunction() !== 42 || ar2eGateCollisions.length) throw new Error('Shared script scope or global collision gate failed: ' + ar2eGateCollisions); document.documentElement.dataset.ar2eGate = 'passed';`);
  const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8'));
  manifest.content_scripts.find(entry => entry.world !== 'MAIN').js.unshift('gate-first.js', 'gate-second.js');
  fs.writeFileSync(path.join(extension, 'manifest.json'), JSON.stringify(manifest));
  let context, failure;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
    });
    await context.route(/^https?:/, route => {
      const host = new URL(route.request().url()).hostname;
      if (!['yutorize.work', 'yutorize.2-d.jp', 'charasheet.vampire-blood.net'].includes(host)) return route.abort();
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(root, 'test', host === 'charasheet.vampire-blood.net' ? 'hokanjo-fixture.html' : 'fixture.html'), 'utf8') });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('https://yutorize.work/ytsheet/ar2e/?mode=edit&id=round3');
    await page.locator('#ytar2e-toggle').click();
    assert.equal(await page.locator('html').getAttribute('data-ar2e-gate'), 'passed');
    if (process.env.AR2E_ROUND7_ONLY) { await require('./round7-mv3-test')(context); return; }
    if (process.env.AR2E_ROUND8_ONLY) { await require('./round8-mv3-test')(context); return; }
    assert.ok(await page.locator('.ytar2e-card').count() > 0, 'bundled equipment must load before transfer');
    const subscriptionSession = await context.newCDPSession(page), worlds = [];
    subscriptionSession.on('Runtime.executionContextCreated', event => worlds.push(event.context));
    await subscriptionSession.send('Runtime.enable');
    const world = worlds.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
    assert.ok(world, 'extension isolated world must exist');
    const subscription = await subscriptionSession.send('Runtime.evaluate', { expression: 'state.storageChangeAttached === true', contextId: world.id, returnByValue: true });
    await subscriptionSession.detach();
    assert.equal(subscription.result.value, true, 'cross-tab synchronization must subscribe to storage changes');
    const equipment = JSON.parse(fs.readFileSync(path.join(root, 'data/equipment.json'), 'utf8')).equipment[0];
    await page.locator('#ytar2e-panel input[type=search]').fill(equipment.name);
    const card = page.locator('.ytar2e-card').filter({ has: page.locator('.ytar2e-card-title', { hasText: equipment.name }) }).first();
    await card.getByRole('button', { name: '右手へ転記', exact: true }).click({timeout:5000});
    assert.equal(await page.evaluate(() => window.__calcBattleCalls > 0), true, 'MAIN world calculator must run during transfer');
    assert.equal(await page.locator('[name=armamentHandRName]').inputValue(), equipment.name);
    const other = await context.newPage();
    await other.goto('https://yutorize.2-d.jp/ytsheet/ar2e/?mode=edit&probe=second');
    await other.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    if (await other.locator('#ytar2e-toggle').isVisible()) await other.locator('#ytar2e-toggle').click();
    const secondEquipment = JSON.parse(fs.readFileSync(path.join(root, 'data/equipment.json'), 'utf8')).equipment[1];
    await other.locator('#ytar2e-panel input[type=search]').fill(secondEquipment.name);
    const otherCard = other.locator('.ytar2e-card').filter({ has: other.locator('.ytar2e-card-title', { hasText: secondEquipment.name }) }).first();
    await Promise.all([
      card.getByRole('button', { name: '☆ お気に入り', exact: true }).click(),
      otherCard.getByRole('button', { name: '☆ お気に入り', exact: true }).click()
    ]);
    await page.locator('#ytar2e-panel input[type=search]').fill('');
    // Observe the completed storage writes before checking rendered synchronization.
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const favorites = await worker.evaluate(() => chrome.storage.local.get(null));
    for (const item of [equipment, secondEquipment]) {
      assert.equal(favorites[`ytar2e_favorite_v2:equipment:${encodeURIComponent(item.id)}`], true, 'favorite changes must persist');
    }
    // If storage delivery stalls this remains a TimeoutError, not an assertion conversion.
    await page.waitForFunction(() => document.querySelector('#ytar2e-panel input[type=search]')?.dataset.searchPending !== 'true', {}, { timeout: 5000 });
    for (const item of [equipment, secondEquipment]) {
      assert.equal(await page.locator('.ytar2e-card').filter({ has: page.locator('.ytar2e-card-title', { hasText: item.name }) }).first().getByRole('button', { name: '★ お気に入り', exact: true }).count(), 1, 'favorite changes must synchronize after storage and search completion');
    }
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.items.add(new File([JSON.stringify({ schemaVersion: 2, equipment: [{ id: 'storage-probe', name: 'Storage Probe', slots: ['HandR'] }] })], 'probe.json', { type: 'application/json' }));
      document.querySelector('#ytar2e-panel').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    });
    await other.getByText('他のタブで装備DBが更新されました', { exact: true }).waitFor({ timeout: 5000 });
    await other.reload();
    await other.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    if (await other.locator('#ytar2e-toggle').isVisible()) await other.locator('#ytar2e-toggle').click();
    await other.locator('#ytar2e-panel input[type=search]').fill('Storage Probe');
    await other.locator('.ytar2e-card-title', { hasText: 'Storage Probe' }).waitFor();
    await other.close();
    const hokanjo = await context.newPage();
    await hokanjo.goto('https://charasheet.vampire-blood.net/ara2_pc_making.html');
    await hokanjo.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    if (await hokanjo.locator('#ytar2e-toggle').isVisible()) await hokanjo.locator('#ytar2e-toggle').click();
    await hokanjo.locator('#ytar2e-panel input[type=search]').fill(equipment.name);
    await hokanjo.locator('.ytar2e-card').filter({ has: hokanjo.locator('.ytar2e-card-title', { hasText: equipment.name }) }).first().getByRole('button', { name: '右手へ転記', exact: true }).click();
    assert.equal(await hokanjo.locator('[name=IR_name]').inputValue(), equipment.name);
    await hokanjo.close();
    await page.locator('.ytar2e-tab', { hasText: '検索・編集' }).click();
    for (const [label, file, key] of [['装備', 'equipment', 'equipment'], ['スキル', 'skills', 'skills'], ['アイテム', 'items', 'items']]) {
      await page.locator('.ytar2e-kind-button', { hasText: label }).click();
      const name = JSON.parse(fs.readFileSync(path.join(root, `data/${file}.json`), 'utf8'))[key][0].name;
      await page.locator('#ytar2e-panel input[type=search]').fill(name);
      const deleting = page.locator('.ytar2e-card').filter({ has: page.locator('.ytar2e-card-title', { hasText: name }) }).first();
      await deleting.getByRole('button', { name: '削除', exact: true }).click();
      const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
      const storageKey = `ytar2e_${key === 'skills' ? 'skill' : key === 'items' ? 'item' : 'equipment'}_document_v1`;
      await page.getByText('削除しました', { exact: true }).last().waitFor();
      const stored = await worker.evaluate(async key => (await chrome.storage.local.get(key))[key], storageKey);
      assert.ok(!stored[key].some(item => item.name === name), `${label} deletion must persist`);
      await page.reload();
      await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
      if (await page.locator('#ytar2e-toggle').isVisible()) await page.locator('#ytar2e-toggle').click();
      await page.locator('.ytar2e-kind-button', { hasText: label }).click();
      await page.locator('#ytar2e-panel input[type=search]').fill(name);
      assert.equal(await page.locator('.ytar2e-card-title', { hasText: name }).count(), 0, `${label} deletion must survive reload`);
    }
    if (!process.env.AR2E_AUDIT_MUTATION) {
      if (!process.env.AR2E_ROUND5_ONLY) await require('./round4-mv3-test')(context, page, root);
      await require('./round5-mv3-test')(context, page);
      await require('./round6-mv3-test')(context, page);
      if (!process.env.AR2E_ROUND3_REVERT && !process.env.AR2E_ROUND4_REVERT) await require('./round7-mv3-test')(context);
      if (!process.env.AR2E_ROUND3_REVERT && !process.env.AR2E_ROUND4_REVERT) await require('./round8-mv3-test')(context);
      if (!process.env.AR2E_ROUND5_ONLY) await require('./round3-mv3-test')(context, page, root);
    }
    assert.deepEqual(errors, []);
    console.log('Installed MV3 extension: bundled data, manifest injection and MAIN world calculator passed.');
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    await context?.close();
    cleanupExtensionProfile(profile, failure);
  }
};
