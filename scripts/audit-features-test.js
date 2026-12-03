const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async function checkAuditFeatures(browser, root) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await page.goto(pathToFileURL(path.join(root, 'test/fixture.html')).href + '?mode=blanksheet&id=audit-character');
    await require('./content-loader').inject(page, root);
    await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    const outcomes = await page.evaluate(async () => {
      const t = window.YTAR2EEquipmentHelper.__test;
      const state = t.state;
      t.showUndoToast('Audit undo', () => { window.__auditUndone = true; });
      document.querySelector('.ytar2e-toast-action').click();
      const undo = window.__auditUndone === true;
      const autoLevel = document.createElement('input');
      autoLevel.name = 'level'; autoLevel.value = '8'; document.body.appendChild(autoLevel);
      const detectedLevel = t.detectCharacterLevel() === 8;
      autoLevel.remove();
      state.characterLevelOverride = '1';
      const level = t.shouldWarnEquipmentLevel({ equipLevel: 2 });
      const eqSort = t.compareEquipmentDefault({ item: { type: 'A', name: 'Z' }, index: 0 }, { item: { type: 'B', name: 'A' }, index: 1 }) < 0;
      const skillSort = t.compareSkillDefault({ item: { source: 'general', timing: 'メジャー', name: 'A' }, index: 0 }, { item: { source: 'general', timing: 'メジャー', name: 'B' }, index: 1 }) < 0;
      t.savePanelWidth(500);
      const width = t.readStoredPanelWidth() === 500 && JSON.parse(localStorage.getItem(t.PANEL_WIDTH_STORAGE_KEY)) === 500;
      t.savePanelCollapsed(false);
      await t.loadPanelCollapsed();
      const collapsed = state.panelCollapsed === false;
      t.setFavorite('equipment', 'audit-favorite', true);
      await t.persistFavorites();
      const favorite = JSON.parse(localStorage.getItem(t.favoriteRecordKey('equipment', 'audit-favorite'))) === true;
      await t.saveCharacterLevelOverride('7');
      const savedLevel = JSON.parse(localStorage.getItem(t.characterLevelStorageKey())) === '7';
      state.activeKind = 'equipment';
      let saved = '';
      state.fileHandles.equipment = {
        queryPermission: async () => 'granted', requestPermission: async () => 'granted',
        createWritable: async () => ({ write: async text => { saved = text; }, close: async () => {} })
      };
      await t.saveJsonFile();
      const fileSaved = Boolean(saved && JSON.parse(saved).equipment.length);
      window.showOpenFilePicker = async () => [{ getFile: async () => new File([JSON.stringify({ schemaVersion: 2, equipment: [{ id: 'audit-open', name: 'Audit Open', slots: ['HandR'] }] })], 'audit.json') }];
      await t.openJsonFile();
      const fileOpened = state.equipment[0]?.name === 'Audit Open';
      t.setEquipmentForTest([{ id: 'purchase', name: 'Audit Purchase', slots: ['HandR'], price: 10 }]);
      document.getElementsByName('armamentHandRName')[0].value = 'Audit Purchase';
      document.getElementsByName('cashbook')[0].value = '';
      state.activeKind = 'equipment';
      state.activeTab = 'manage';
      window.YTAR2EEquipmentHelper.openPanel();
      document.querySelector('[data-tab=manage]').click();
      const purchaseButton = Array.from(document.querySelectorAll('button')).find(button => button.textContent === '現在装備を収支へ購入反映');
      purchaseButton?.click();
      const purchaseAll = document.getElementsByName('cashbook')[0].value.includes('Audit Purchase::-10');
      document.querySelectorAll('.ytar2e-toast').forEach(el => el.remove());
      t.clearSlotWithUndo('HandR');
      document.querySelector('.ytar2e-toast-action')?.click();
      const resetUndo = document.getElementsByName('armamentHandRName')[0].value === 'Audit Purchase';
      document.querySelectorAll('.ytar2e-toast').forEach(el => el.remove());
      const note = document.getElementsByName('battleOtherNote')[0];
      note.value = 'Keep note';
      t.setEquipmentForTest([{ name: 'Link Test', slots: ['HandR'], link: { tag: 'Audit Link', threshold: 1, effect: 'Audit effect' } }]);
      const linked = t.appendLinkSummaryToSheetWithUndo(state.equipment);
      document.querySelector('.ytar2e-toast-action')?.click();
      const linkUndo = linked && note.value === 'Keep note';
      return { undo, level, detectedLevel, eqSort, skillSort, width, collapsed, favorite, savedLevel, fileSaved, fileOpened, purchaseAll, resetUndo, linkUndo };
    });
    for (const [feature, passed] of Object.entries(outcomes)) assert.equal(passed, true, `audit feature ${feature}`);
    await assert.doesNotReject(() => page.evaluate(() => window.YTAR2EEquipmentHelper.restoreBundledData('equipment')), 'bundled restore must complete without an exception');
    const bundled = JSON.parse(fs.readFileSync(path.join(root, 'data/equipment.json'), 'utf8')).equipment;
    assert.deepEqual(await page.evaluate(() => {
      const items = window.YTAR2EEquipmentHelper.__test.state.equipment;
      return { count: items.length, first: items[0]?.name };
    }), { count: bundled.length, first: bundled[0].name }, 'bundled restore must replace the current document');
    const download = page.waitForEvent('download', { timeout: 5000 });
    // Keep the artifact wait as a native TimeoutError; assert the requested download separately.
    download.catch(() => {});
    const requests = await page.evaluate(async () => {
      const original = window.HTMLAnchorElement.prototype.click, names = [];
      window.HTMLAnchorElement.prototype.click = function () { names.push(this.download); return original.call(this); };
      try { await window.YTAR2EEquipmentHelper.__test.downloadJson(); }
      finally { window.HTMLAnchorElement.prototype.click = original; }
      return names;
    });
    assert.equal(requests.length, 1, 'JSON export must request one download');
    assert.ok((await download).suggestedFilename().endsWith('.json'));
    await page.goto(pathToFileURL(path.join(root, 'test/hokanjo-fixture.html')).href);
    await require('./content-loader').inject(page, root);
    await page.locator('#ytar2e-toggle').waitFor({ state: 'attached' });
    let generalAdded;
    await assert.doesNotReject(async () => { generalAdded = await page.evaluate(() => {
      const t = window.YTAR2EEquipmentHelper.__test;
      document.getElementsByName('ippanskill_name[]').forEach(field => { field.value = 'Occupied'; });
      const item = t.normalizeSkillDocument({ schemaVersion: 2, skills: [{ name: 'Audit General Skill', source: 'general' }] }).document.skills[0];
      return t.applySkillToEmptyRow(item) && Array.from(document.getElementsByName('ippanskill_name[]')).some(field => field.value === item.name);
    }); }, 'general skill row creation must complete without an exception');
    assert.equal(generalAdded, true, 'general skill must add a new hokanjo row');
    const checkboxRestored = await page.evaluate(() => {
      const field = document.getElementsByName('IR_Auto_Select')[0];
      const name = document.getElementsByName('IR_name')[0];
      field.checked = false;
      name.style.display = 'none';
      document.querySelectorAll('.ytar2e-toast').forEach(el => el.remove());
      window.YTAR2EEquipmentHelper.__test.clearSlotWithUndo('HandR');
      document.querySelector('.ytar2e-toast-action').click();
      return !field.checked && name.style.display === 'none';
    });
    assert.equal(checkboxRestored, true, 'native inherited checkbox state and visibility must survive undo');
  } finally { await page.close(); }
};
