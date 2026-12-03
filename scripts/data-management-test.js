const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

module.exports = async function checkDataManagement(browser, root) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const file = (name, document) => ({ name, text: JSON.stringify({ schemaVersion: 2, ...document }) });
  const drop = async files => {
    const prevented = await page.evaluate(files => {
      const data = new DataTransfer();
      for (const file of files) data.items.add(new File([file.text], file.name, { type: 'application/json' }));
      const panel = document.querySelector('#ytar2e-panel');
      const over = new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true });
      panel.dispatchEvent(over);
      const drop = new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true });
      panel.dispatchEvent(drop);
      return over.defaultPrevented && drop.defaultPrevented;
    }, files);
    assert.strictEqual(prevented, true, 'ドロップでブラウザがJSONへ移動しない');
    await page.waitForFunction(() => {
      const state = window.YTAR2EEquipmentHelper.__test.state;
      return !state.dataImportBusy && state.dataImportResults.length > 0;
    });
    return page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.dataImportResults);
  };
  try {
    await page.goto(pathToFileURL(path.join(root, 'test', 'fixture.html')).href + '?mode=blanksheet');
    await page.addStyleTag({ path: path.join(root, 'src', 'content.css') });
    await require('./content-loader').inject(page, root);
    await page.waitForSelector('#ytar2e-toggle');
    await page.locator('#ytar2e-toggle').click();
    await page.evaluate(() => {
      const test = window.YTAR2EEquipmentHelper.__test;
      test.setEquipmentForTest([]);
      test.setSkillsForTest([]);
      test.setInventoryItemsForTest([]);
      test.setItemPresetsForTest([]);
    });
    const equipment = { id: 'gear-a', name: '武器A', slots: ['HandR'], type: '長剣', atk: 5 };
    const item = { id: 'item-a', name: 'ポーションA', weight: 1, price: 10 };
    const firstReports = await drop([
      file('skill-looking-name.json', { equipment: [equipment] }),
      file('equipment-again.json', { equipment: [equipment, { ...equipment, id: 'gear-b', name: '武器B', atk: 7 }] }),
      file('skills.json', { skills: [{ id: 'skill-a', name: 'スキルA', timing: 'メジャー', effect: '効果A' }] }),
      file('items.json', { items: [item], presets: [{ id: 'preset-a', name: '基本セット', itemIds: ['item-a'] }] }),
      { name: 'broken.json', text: '{ broken' }
    ]);
    assert.strictEqual(firstReports.filter(report => !report.error).length, 4);
    assert.strictEqual(firstReports.find(report => report.label === 'skill-looking-name.json').kind, 'equipment');
    assert.strictEqual(firstReports.find(report => report.label === 'equipment-again.json').skippedCount, 1);
    assert.ok(firstReports.find(report => report.label === 'broken.json').error.includes('JSONの形式'));
    const firstState = await page.evaluate(() => {
      const state = window.YTAR2EEquipmentHelper.__test.state;
      return { activeKind: state.activeKind, activeTab: state.activeTab, equipment: state.equipment.length, skills: state.skills.length, items: state.items.length };
    });
    assert.deepStrictEqual(firstState, { activeKind: 'equipment', activeTab: 'json', equipment: 2, skills: 1, items: 1 });
    assert.deepStrictEqual(await page.locator('.ytar2e-data-group-title').allTextContents(), ['データ管理', 'データの取り込み', 'バックアップ']);
    assert.strictEqual(await page.getByRole('button', { name: 'ファイルを開いて連携', exact: true }).count(), 1);
    assert.strictEqual(await page.getByRole('button', { name: '連携ファイルに保存', exact: true }).count(), 1);
    assert.strictEqual(await page.getByRole('button', { name: 'JSONを書き出す', exact: true }).count(), 1);

    const itemVariant = file('item-variant.json', {
      items: [{ ...item, name: '別ポーション', price: 20 }],
      presets: [{ id: 'preset-b', name: '別セット', itemIds: ['item-a'] }]
    });
    await drop([itemVariant]);
    const variant = await page.evaluate(() => {
      const state = window.YTAR2EEquipmentHelper.__test.state;
      return { item: state.items.find(item => item.name === '別ポーション'), preset: state.itemPresets.find(preset => preset.name === '別セット') };
    });
    assert.notStrictEqual(variant.item.id, 'item-a', '同一ID・別内容のレコードは別IDで保持');
    assert.deepStrictEqual(variant.preset.itemIds, [variant.item.id], '再採番したアイテムへプリセットの参照も移す');
    const repeated = await drop([itemVariant]);
    assert.strictEqual(repeated[0].skippedCount, 1);
    assert.strictEqual(repeated[0].skippedPresetCount, 1);
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.items.length), 2);

    await page.locator('[data-kind="equipment"]').click();
    await page.getByRole('combobox', { name: '取り込み方式', exact: true }).selectOption('replace');
    const replacement = await drop([
      file('replace-one.json', { equipment: [{ id: 'replace-a', name: '置換A', slots: ['Head'] }] }),
      file('replace-two.json', { equipment: [{ id: 'replace-b', name: '置換B', slots: ['Body'] }] })
    ]);
    assert.strictEqual(replacement.length, 2);
    const replaced = await page.evaluate(() => {
      const state = window.YTAR2EEquipmentHelper.__test.state;
      return { names: state.equipment.map(item => item.name), backup: state.backups.equipment.document.equipment.map(item => item.name) };
    });
    assert.deepStrictEqual(replaced.names, ['置換A', '置換B'], '複数ファイルの置換でも先のファイルを消さない');
    assert.deepStrictEqual(replaced.backup, ['武器A', '武器B']);

    await page.getByRole('combobox', { name: '取り込み方式', exact: true }).selectOption('append');
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'ファイルを選んで取り込む', exact: true }).click();
    const chooser = await chooserPromise;
    assert.strictEqual(chooser.isMultiple(), true);
    await chooser.setFiles([
      { name: 'chosen-skills.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ skills: [{ id: 'chosen-skill', name: '選択スキル', effect: '効果' }] })) },
      { name: 'chosen-items.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ items: [{ id: 'chosen-item', name: '選択アイテム', weight: 2 }] })) }
    ]);
    await page.waitForFunction(() => {
      const state = window.YTAR2EEquipmentHelper.__test.state;
      return !state.dataImportBusy && state.skills.some(skill => skill.id === 'chosen-skill');
    });
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.activeKind), 'skill');
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.items.some(item => item.id === 'chosen-item')), true);
    await page.getByRole('checkbox', { name: '同じ内容のデータをスキップ', exact: true }).uncheck();
    const allowed = await drop([file('allow-duplicate.json', { skills: [{ id: 'chosen-skill', name: '選択スキル', effect: '効果' }] })]);
    assert.strictEqual(allowed[0].count, 1, 'スキップを無効にすると従来どおり追加');
    const unknown = await drop([{ name: 'unknown.json', text: '[{"name":"種類不明"}]' }, { name: 'notes.txt', text: '{}' }]);
    assert.strictEqual(unknown.filter(report => report.error).length, 1);
    assert.strictEqual(unknown.find(report => report.label === 'unknown.json').kind, 'skill', 'F8 unknown arrays use selected kind');

    await page.locator('[data-kind="equipment"]').click();
    await page.getByRole('combobox', { name: '取り込み方式', exact: true }).selectOption('replace');
    const blocked = file('blocked.json', { equipment: [{ id: 'blocked', name: '保存失敗の確認', slots: ['Head'] }] });
    await page.evaluate(() => {
      window.__savedSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ytar2e_backup_equipment_v1') throw new Error('backup-write-failed');
        return window.__savedSetItem.call(this, key, value);
      };
    });
    const backupFailurePending = drop([blocked]);
    await page.getByRole('group', { name: '保存先の選択', exact: true }).getByRole('button', { name: '中止', exact: true }).click();
    const backupFailure = await backupFailurePending;
    assert.ok(backupFailure[0].error.includes('操作をキャンセルしました'));
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 2);
    await page.evaluate(() => {
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ytar2e_equipment_document_v1' && JSON.parse(value).equipment[0].id === 'blocked') throw new Error('db-write-failed');
        return window.__savedSetItem.call(this, key, value);
      };
    });
    const saveFailure = await drop([blocked]);
    assert.ok(saveFailure[0].error.includes('取り込んだDBを保存できませんでした'));
    assert.deepStrictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.map(item => item.name)), ['置換A', '置換B']);
    assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ytar2e_equipment_document_v1')).equipment.length), 2);
    await page.evaluate(() => { Storage.prototype.setItem = window.__savedSetItem; });

    for (const kind of ['equipment', 'skill', 'item']) {
      await page.evaluate(kind => {
        const test = window.YTAR2EEquipmentHelper.__test;
        const records = Array.from({ length: 120 }, (_, index) => ({
          id: `${kind}-${index}`, name: `位置確認${String(index).padStart(3, '0')}`,
          slots: ['HandR'], timing: 'メジャー', note: '説明', effect: '効果'
        }));
        if (kind === 'equipment') { test.setEquipmentForTest(records); test.state.equipmentManageLimit = 50; }
        if (kind === 'skill') { test.setSkillsForTest(records); test.state.skillManageLimit = 50; }
        if (kind === 'item') { test.setInventoryItemsForTest(records); test.state.itemManageLimit = 50; }
      }, kind);
      await page.locator(`[data-kind="${kind}"]`).click();
      await page.locator('[data-tab="manage"]').click();
      assert.strictEqual(await page.locator('.ytar2e-result-summary').textContent(), '50/120件表示');
      await page.locator('.ytar2e-show-more').click();
      assert.strictEqual(await page.locator('.ytar2e-result-summary').textContent(), '100/120件表示');
      const card = page.locator('.ytar2e-list > .ytar2e-card').nth(20);
      await card.scrollIntoViewIfNeeded();
      const before = await page.locator('.ytar2e-content').evaluate(element => element.scrollTop);
      await card.locator('.ytar2e-button-favorite').click();
      await page.waitForFunction(() => document.querySelectorAll('.ytar2e-list > .ytar2e-card')[20].querySelector('.ytar2e-button-favorite').classList.contains('ytar2e-active'));
      assert.strictEqual(await page.locator('.ytar2e-content').evaluate(element => element.scrollTop), before, `${kind}: お気に入り操作で位置を保つ`);
      await card.getByRole('button', { name: '編集', exact: true }).click();
      await page.waitForSelector('.ytar2e-inline-form');
      assert.strictEqual(await page.locator('.ytar2e-content').evaluate(element => element.scrollTop), before, `${kind}: 編集開始で位置を保つ`);
      await page.locator('.ytar2e-inline-form textarea').first().fill('更新した説明');
      const save = page.locator('.ytar2e-inline-form').getByRole('button', { name: '保存', exact: true });
      await save.scrollIntoViewIfNeeded();
      const savePosition = await page.locator('.ytar2e-content').evaluate(element => element.scrollTop);
      await save.click();
      await page.waitForSelector('.ytar2e-inline-form', { state: 'detached' });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.strictEqual(await page.locator('.ytar2e-content').evaluate(element => element.scrollTop), savePosition, `${kind}: 保存完了で位置を保つ`);
    }
    assert.deepStrictEqual(errors, []);
  } finally {
    await page.close();
  }
};
