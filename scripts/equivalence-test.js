const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const baselineFile = path.join(root, 'test/round6-baseline.json');

async function capture(browser) {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const RealDate = Date;
    window.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : ['2026-01-01T00:00:00.000Z'])); }
      static now() { return 1767225600000; }
    };
    let id = 0;
    Object.defineProperty(crypto, 'randomUUID', { value: () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}` });
  });
  try {
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(root, 'test/fixture.html')).href + '?mode=blanksheet');
    await require('./content-loader').inject(page, root);
    await page.locator('#ytar2e-toggle').waitFor();
    const snapshots = {};
    for (const kind of ['equipment', 'skill', 'item']) {
      for (const tab of ['manage', 'json']) {
        for (const view of ['card', 'list', 'table']) {
          snapshots[`${kind}/${tab}/${view}`] = await page.evaluate(({ kind, tab, view }) => {
            const api = window.YTAR2EEquipmentHelper;
            const state = api.__test.state;
            state.activeKind = kind;
            state.activeTab = tab;
            state.editView = state.skillEditView = state.itemEditView = view;
            api.openPanel();
            // Tab selection rerenders through the same public UI path used in production.
            state.els.tabs.querySelector(`[data-tab="${tab}"]`).click();
            return document.querySelector('#ytar2e-panel').outerHTML;
          }, { kind, tab, view });
        }
      }
    }
    snapshots.domain = await page.evaluate(() => {
      const api = window.YTAR2EEquipmentHelper;
      return {
        api: Object.keys(api).sort(), hooks: Object.keys(api.__test).sort(),
        equipment: api.normalizeDocumentWithWarnings({ schemaVersion: 1, equipment: [{ name: 'Test A', slots: ['HandR'], price: '1,500' }] }),
        skills: api.__test.normalizeSkillDocument({ schemaVersion: 1, skills: [{ name: 'Test B', timing: 'メジャー' }] }),
        items: api.__test.normalizeItemDocument({ schemaVersion: 1, items: [{ name: 'Test C', weight: '0.5' }] })
      };
    });
    return snapshots;
  } finally { await context.close(); }
}

async function check(record = false) {
  const browser = await chromium.launch({ headless: true });
  try {
    const first = await capture(browser);
    assert.deepEqual(await capture(browser), first, 'baseline capture must be repeatable');
    if (record) fs.writeFileSync(baselineFile, JSON.stringify(first, null, 2) + '\n');
    else assert.deepEqual(first, JSON.parse(fs.readFileSync(baselineFile, 'utf8')), 'round6 must preserve approved domain outputs, API keys and 18 panel states');
  } finally { await browser.close(); }
}
module.exports = check;
if (require.main === module) check(process.argv.includes('--record')).catch(error => { console.error(error); process.exitCode = 1; });
