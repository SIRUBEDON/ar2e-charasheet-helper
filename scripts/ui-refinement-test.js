const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

module.exports = async function checkUiRefinements(browser, root) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  const checkDuplicates = async () => {
    await page.locator('.ytar2e-data-duplicates').evaluate(element => { element.open = true; });
    await page.getByRole('button', { name: '重複を検知', exact: true }).click();
  };
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(pathToFileURL(path.join(root, 'test', 'fixture.html')).href + '?mode=blanksheet');
    await page.addStyleTag({ path: path.join(root, 'src', 'content.css') });
    await require('./content-loader').inject(page, root);
    await page.waitForSelector('#ytar2e-toggle');
    await page.locator('#ytar2e-toggle').click();

    for (const kind of ['equipment', 'skill', 'item']) {
      await page.locator(`[data-kind="${kind}"]`).click();
      assert.strictEqual(await page.locator('#ytar2e-panel [name="view"]').inputValue(), 'card');
    }
    await page.evaluate(() => {
      const api = window.YTAR2EEquipmentHelper;
      api.__test.setEquipmentForTest([
        { id: 'linked', name: 'リンク確認', slots: ['HandR'], link: { tag: 'セット', threshold: 2, effect: 'リンク効果' } }
      ]);
      document.querySelector('[name="armamentHandRName"]').value = 'リンク確認';
    });
    await page.locator('[data-kind="equipment"]').click();
    const links = page.locator('details', { has: page.locator('summary', { hasText: '現在装備・リンク装備' }) });
    assert.strictEqual(await links.evaluate(element => element.open), false);
    await links.locator('summary').click();
    await page.locator('.ytar2e-card .ytar2e-button', { hasText: '編集' }).first().click();
    assert.strictEqual(await links.evaluate(element => element.open), false, '再描画でリンク欄を自動展開しない');
    assert.strictEqual(await page.locator('[data-ytar2e-link-fields="equipment"]').evaluate(element => element.open), false);
    await page.locator('.ytar2e-inline-form .ytar2e-button', { hasText: 'キャンセル' }).click();

    await page.evaluate(() => {
      window.YTAR2EEquipmentHelper.__test.setSkillsForTest(Array.from({ length: 125 }, (_, index) => ({
        id: `scroll-${index}`, name: `スクロール確認${String(index).padStart(3, '0')}`,
        timing: 'メジャー', source: 'general', effect: '長い効果説明を含むスキル。'.repeat(8)
      })));
    });
    await page.locator('[data-kind="skill"]').click();
    for (const viewport of [{ width: 1280, height: 900 }, { width: 800, height: 600 }]) {
      await page.setViewportSize(viewport);
      for (const view of ['card', 'compact', 'table', 'line']) {
        await page.locator('#ytar2e-panel [name="view"]').selectOption(view);
        for (const count of [100, 125]) {
          const more = page.locator('.ytar2e-show-more');
          await more.scrollIntoViewIfNeeded();
          const before = await page.locator('.ytar2e-content').evaluate(element => ({ top: element.scrollTop, left: element.scrollLeft }));
          assert.ok(before.top > 100, '追加表示前に一覧をスクロールしておく');
          const previousCard = page.locator('.ytar2e-list > .ytar2e-card').last();
          const previousTop = (await previousCard.boundingBox()).y;
          await more.click();
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const after = await page.locator('.ytar2e-content').evaluate(element => ({ top: element.scrollTop, left: element.scrollLeft }));
          assert.deepStrictEqual(after, before, `${view}/${viewport.width}: 追加表示でスクロール位置を変えない`);
          assert.strictEqual(await page.locator('.ytar2e-list > .ytar2e-card').count(), count);
          const previousIndex = count === 100 ? 49 : 99;
          assert.ok(Math.abs((await page.locator('.ytar2e-list > .ytar2e-card').nth(previousIndex).boundingBox()).y - previousTop) <= 1);
        }
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    for (const kind of ['equipment', 'skill', 'item']) {
      await page.evaluate(kind => {
        const test = window.YTAR2EEquipmentHelper.__test;
        const first = { id: `${kind}-first`, name: '同名データ', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
        if (kind === 'equipment') Object.assign(first, { atk: 3, slots: ['HandR'], link: { tag: '組', threshold: 2, effect: '効果A' } });
        if (kind === 'skill') Object.assign(first, { source: 'general', effect: '効果A' });
        if (kind === 'item') Object.assign(first, { effect: '効果A', storage: { mode: 'capacity', capacityBonus: 5 } });
        const duplicate = { ...first, id: `${kind}-copy`, createdAt: '2026-02-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z' };
        if (kind === 'equipment') duplicate.link = { effect: '効果A', threshold: 2, tag: '組' };
        const variant = { ...first, id: `${kind}-variant` };
        if (kind === 'equipment') variant.atk = 4;
        else variant.effect = '効果B';
        const records = [first, duplicate, variant];
        if (kind === 'equipment') test.setEquipmentForTest(records);
        if (kind === 'skill') test.setSkillsForTest(records);
        if (kind === 'item') {
          test.setInventoryItemsForTest(records);
          test.setItemPresetsForTest([
            { id: 'preset-first', name: '同じセット', itemIds: ['item-first'], note: '同じメモ' },
            { id: 'preset-copy', name: '同じセット', itemIds: ['item-copy'], note: '同じメモ' },
            { id: 'preset-variant', name: '別のセット', itemIds: ['item-copy', 'item-variant'] }
          ]);
        }
        test.state.favorites[kind] = [`${kind}-copy`];
        test.state.exportScopes[kind] = 'filtered';
      }, kind);
      await page.locator(`[data-kind="${kind}"]`).click();
      await page.locator('[data-tab="json"]').click();
      await checkDuplicates();
      const count = kind === 'item' ? 2 : 1;
      const deleteButton = page.getByRole('button', { name: `重複${count}件を削除`, exact: true });
      await deleteButton.click();
      await page.waitForFunction(kind => {
        const state = window.YTAR2EEquipmentHelper.__test.state;
        const records = kind === 'skill' ? state.skills : kind === 'item' ? state.items : state.equipment;
        return records.length === 2 && !Array.from(document.querySelectorAll('button')).some(button => button.textContent === '削除中…');
      }, kind);
      const saved = await page.evaluate(kind => {
        const state = window.YTAR2EEquipmentHelper.__test.state;
        const records = kind === 'skill' ? state.skills : kind === 'item' ? state.items : state.equipment;
        return {
          ids: records.map(record => record.id), favorites: state.favorites[kind],
          backup: state.backups[kind], presets: state.itemPresets,
          storage: JSON.parse(localStorage.getItem(`ytar2e_${kind}_document_v1`))
        };
      }, kind);
      assert.deepStrictEqual(saved.ids, [`${kind}-first`, `${kind}-variant`], '先頭を残し、同名・別内容は保持');
      assert.deepStrictEqual(saved.favorites, [`${kind}-first`], '削除側のお気に入りを引き継ぐ');
      const recordsKey = kind === 'skill' ? 'skills' : kind === 'item' ? 'items' : 'equipment';
      assert.strictEqual(saved.backup.document[recordsKey].length, 3);
      assert.strictEqual(saved.storage[recordsKey].length, 2);
      if (kind === 'item') {
        assert.deepStrictEqual(saved.presets.map(preset => [preset.id, preset.itemIds]), [
          ['preset-first', ['item-first']], ['preset-variant', ['item-first', 'item-variant']]
        ]);
      }
      await checkDuplicates();
      assert.ok((await page.locator('.ytar2e-content').textContent()).includes('内容が同じ重複はありません。'));
      await page.getByRole('button', { name: '直前の状態に戻す', exact: true }).click();
      await page.waitForFunction(kind => {
        const state = window.YTAR2EEquipmentHelper.__test.state;
        return state.favorites[kind].includes(`${kind}-copy`);
      }, kind);
      const restored = await page.evaluate(kind => {
        const state = window.YTAR2EEquipmentHelper.__test.state;
        return { records: kind === 'skill' ? state.skills : kind === 'item' ? state.items : state.equipment, presets: state.itemPresets };
      }, kind);
      assert.strictEqual(restored.records.length, 3, 'バックアップで削除前のレコードを復元');
      if (kind === 'item') assert.strictEqual(restored.presets.length, 3);
    }

    await page.locator('[data-kind="equipment"]').click();
    await checkDuplicates();
    await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment[0].atk += 1);
    await page.getByRole('button', { name: '重複1件を削除', exact: true }).click();
    assert.ok((await page.locator('.ytar2e-content').textContent()).includes('検知後にDBが変更されました'));
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 3);
    await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment[0].atk -= 1);
    await checkDuplicates();
    await page.evaluate(() => {
      window.__originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ytar2e_backup_equipment_v1') throw new Error('backup-write-failed');
        return window.__originalSetItem.call(this, key, value);
      };
    });
    await page.getByRole('button', { name: '重複1件を削除', exact: true }).click();
    await page.getByRole('group', { name: '保存先の選択', exact: true }).getByRole('button', { name: '中止', exact: true }).click();
    await page.waitForFunction(() => document.body.textContent.includes('操作をキャンセルしました'));
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 3);
    await page.evaluate(() => { window.__duplicatePicker = window.showSaveFilePicker; });
    for (const [name, message, expected] of [
      ['AbortError', 'The user aborted a request.', '操作をキャンセルしました。'],
      ['SecurityError', 'Must be handling a user gesture to show a file picker.', 'もう一度ボタンを押して、すぐに保存先を選んでください。']
    ]) {
      await checkDuplicates();
      await page.evaluate(({ name, message }) => { window.showSaveFilePicker = () => Promise.reject(new DOMException(message, name)); }, { name, message });
      await page.getByRole('button', { name: '重複1件を削除', exact: true }).click();
      await page.getByRole('group', { name: '保存先の選択', exact: true }).getByRole('button', { name: 'ファイルへ保存して続ける', exact: true }).click();
      const result = page.locator('.ytar2e-data-duplicates');
      await result.getByText(new RegExp(expected.replace(/[。]/g, ''))).waitFor();
      assert.ok((await result.textContent()).includes(expected));
      assert.doesNotMatch(await result.textContent(), /The user aborted|Must be handling/);
      assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 3);
    }
    await page.evaluate(() => { window.showSaveFilePicker = window.__duplicatePicker; delete window.__duplicatePicker; });
    await page.evaluate(() => {
      Storage.prototype.setItem = window.__originalSetItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ytar2e_favorites_v1') throw new Error('favorites-write-failed');
        return window.__originalSetItem.call(this, key, value);
      };
    });
    await checkDuplicates();
    await page.getByRole('button', { name: '重複1件を削除', exact: true }).click();
    await page.waitForFunction(() => document.body.textContent.includes('お気に入りを保存できなかったため'));
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 3);
    await page.evaluate(() => {
      Storage.prototype.setItem = window.__originalSetItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ytar2e_equipment_document_v1' && JSON.parse(value).equipment.length === 2) throw new Error('db-write-failed');
        return window.__originalSetItem.call(this, key, value);
      };
    });
    await checkDuplicates();
    await page.getByRole('button', { name: '重複1件を削除', exact: true }).click();
    await page.waitForFunction(() => document.body.textContent.includes('DBを保存できなかったため'));
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 3);
    assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ytar2e_equipment_document_v1')).equipment.length), 3);
    assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ytar2e_favorites_v1')).equipment), ['equipment-copy']);
    await page.evaluate(() => {
      Storage.prototype.setItem = window.__originalSetItem;
      window.YTAR2EEquipmentHelper.__test.state.externalUpdates.equipment = true;
    });
    await checkDuplicates();
    await page.getByRole('button', { name: '重複1件を削除', exact: true }).click();
    assert.ok((await page.locator('.ytar2e-content').textContent()).includes('他のタブの更新を先に再読込'));
    assert.strictEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 3);
    assert.deepStrictEqual(errors, []);
  } finally {
    await page.close();
  }
};
