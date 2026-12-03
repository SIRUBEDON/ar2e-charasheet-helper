const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async function checkBackupRegressions(browser, root) {
  const page = await browser.newPage();
  try {
    await page.goto(pathToFileURL(path.join(root, 'test/fixture.html')).href + '?mode=blanksheet');
    await require('./content-loader').inject(page, root);
    await page.locator('#ytar2e-toggle').waitFor();
    await page.evaluate(require('./file-save-test-driver').install);
    const result = await page.evaluate(async () => {
      const t = window.YTAR2EEquipmentHelper.__test;
      t.setEquipmentForTest([{ id: 'keep', name: 'Keep', slots: ['HandR'] }]);
      t.setFavorite('equipment', 'keep', true);
      await t.persistFavorites();
      let backup = '', closed = false;
      let confirmation = '';
      window.confirm = message => { confirmation = message; return true; };
      window.showSaveFilePicker = async () => ({ createWritable: async () => ({
        write: async text => { backup = text; }, close: async () => { closed = true; }
      }) });
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.includes('ytar2e_backup_')) throw new DOMException('quota', 'QuotaExceededError');
        if (key === t.STORAGE_KEYS.equipment && JSON.parse(value).equipment[0]?.name === 'Replacement' && !closed) throw new Error('replacement preceded physical backup');
        return original.call(this, key, value);
      };
      try { await t.replaceDocumentFromInput('equipment', { schemaVersion: 2, equipment: [{ id: 'replacement', name: 'Replacement', slots: ['HandR'] }] }, 'replacement', true); }
      finally { Storage.prototype.setItem = original; }
      const physicalFirst = confirmation.includes('10,485,760') && confirmation.includes('DBとバックアップ') && closed && JSON.parse(backup).equipment[0].name === 'Keep' && t.state.equipment[0].name === 'Replacement';
      await t.replaceDocumentFromInput('equipment', JSON.parse(backup), 'physical backup', true);
      const favoriteRestored = t.isFavorite('equipment', 'keep');
      for (const name of ['One', 'Two', 'Three', 'Four']) {
        t.setEquipmentForTest([{ id: name, name, slots: ['HandR'] }]);
        await t.saveBackup('equipment', { required: true });
      }
      const boundedHistory = t.state.backups.equipment.previous.length === 2 && t.state.backups.equipment.document.equipment[0].name === 'Four';
      await t.restoreBackup('equipment');
      const repeatBlocked = await t.restoreBackup('equipment') === null;
      return { physicalFirst, favoriteRestored, boundedHistory, repeatBlocked };
    });
    assert.deepEqual(result, { physicalFirst: true, favoriteRestored: true, boundedHistory: true, repeatBlocked: true });
  } finally { await page.close(); }
};
