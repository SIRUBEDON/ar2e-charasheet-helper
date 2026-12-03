const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async function checkSlots(browser, root) {
  for (const [fixture, hokanjo] of [['fixture.html', false], ['hokanjo-fixture.html', true]]) {
    const page = await browser.newPage();
    try {
      await page.goto(pathToFileURL(path.join(root, 'test', fixture)).href + '?mode=blanksheet');
      await require('./content-loader').inject(page, root);
      await page.locator('#ytar2e-toggle').waitFor();
      const results = await page.evaluate(hokanjo => {
        const api = window.YTAR2EEquipmentHelper;
        const slots = ['HandR', 'HandL', 'Head', 'Body', 'Sub', 'Other'];
        const prefixes = ['IR', 'IL', 'IH', 'IB', 'IS', 'IA'];
        return slots.map((slot, i) => {
          const name = hokanjo ? `${prefixes[i]}_name` : `armament${slot}Name`;
          const item = api.normalizeDocument({ schemaVersion: 2, equipment: [{ name: `Test ${slot}`, slots: [slot], weight: 3, atk: 7 }] }).equipment[0];
          const wrote = api.applyEquipmentToSlot(item, slot);
          const value = document.getElementsByName(name)[0]?.value;
          const cleared = api.clearSlot(slot);
          return { slot, wrote, value, cleared, empty: document.getElementsByName(name)[0]?.value === '' };
        });
      }, hokanjo);
      for (const result of results) assert.deepEqual(result, { slot: result.slot, wrote: true, value: `Test ${result.slot}`, cleared: true, empty: true }, `${fixture} ${result.slot}`);
    } finally { await page.close(); }
  }
};
