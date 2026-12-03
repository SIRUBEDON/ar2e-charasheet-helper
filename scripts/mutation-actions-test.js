const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async function checkMutationActions(browser, root) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await page.goto(pathToFileURL(path.join(root, 'test/fixture.html')).href + '?mode=blanksheet');
    await require('./content-loader').inject(page, root);
    await page.locator('#ytar2e-toggle').waitFor();
    await page.evaluate(() => {
      const api = window.YTAR2EEquipmentHelper;
      api.__test.setEquipmentForTest([{ id: 'keep', name: 'Keep', slots: ['HandR'] }]);
      api.openPanel();
      const original = Storage.prototype.setItem;
      window.__restoreStorage = () => { Storage.prototype.setItem = original; };
      Storage.prototype.setItem = function (key, value) {
        if (key === api.__test.STORAGE_KEYS.equipment) throw new DOMException('quota', 'QuotaExceededError');
        return original.call(this, key, value);
      };
      Array.from(document.querySelectorAll('.ytar2e-button')).find(button => button.textContent === '削除').click();
    });
    await page.waitForFunction(() => !window.YTAR2EEquipmentHelper.__test.state.pendingActions?.equipment);
    assert.deepEqual(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.map(item => item.name)), ['Keep'], 'failed saves must restore the list');
    await page.evaluate(() => {
      window.__restoreStorage();
      const t = window.YTAR2EEquipmentHelper.__test;
      t.state.externalUpdates.equipment = true;
      Array.from(document.querySelectorAll('.ytar2e-button')).find(button => button.textContent === '削除').click();
    });
    assert.equal(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 1, 'known external changes must block deletion before mutation');
    await page.evaluate(() => {
      window.YTAR2EEquipmentHelper.__test.state.externalUpdates.equipment = false;
      const button = Array.from(document.querySelectorAll('.ytar2e-button')).find(button => button.textContent === '複製');
      button.click(); button.click();
    });
    await page.waitForFunction(() => !window.YTAR2EEquipmentHelper.__test.state.pendingActions.equipment);
    assert.equal(await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.equipment.length), 2, 'rapid duplicate actions must run once');
  } finally { await page.close(); }
};
