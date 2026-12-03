const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async function checkDataSafetyBrowser(browser, root) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await page.goto(pathToFileURL(path.join(root, 'test/fixture.html')).href + '?mode=blanksheet');
    await require('./content-loader').inject(page, root);
    await page.locator('#ytar2e-toggle').click();
    await page.locator('.ytar2e-card').filter({ hasText: 'サンプル片手武器A' }).getByRole('button', { name: '編集', exact: true }).click();
    await page.locator('.ytar2e-inline-form [name=name]').fill('Unsubmitted draft');
    await page.locator('#ytar2e-panel input[type=search]').fill('no matching record');
    await page.waitForFunction(() => window.YTAR2EEquipmentHelper.__test.state.searchQuery === 'no matching record');
    await page.locator('#ytar2e-panel input[type=search]').fill('');
    await page.waitForFunction(() => window.YTAR2EEquipmentHelper.__test.state.searchQuery === '');
    assert.equal(await page.locator('.ytar2e-inline-form [name=name]').inputValue(), 'Unsubmitted draft');
    await page.locator('.ytar2e-inline-form').getByRole('button', { name: 'キャンセル', exact: true }).click();
    const crossKind = await page.evaluate(async () => {
      const t = window.YTAR2EEquipmentHelper.__test;
      t.setSkillsForTest([{ id: 'keep-skill', name: 'Keep Skill' }]);
      t.state.activeKind = 'equipment';
      t.state.importMode = 'replace';
      t.state.skillImportMode = 'append';
      const file = new File([JSON.stringify({ schemaVersion: 2, skills: [{ id: 'added-skill', name: 'Added Skill' }] })], 'skills.json');
      const reports = await t.importDataFiles([file], { mode: 'replace' });
      return { names: t.state.skills.map(item => item.name), errors: reports.filter(report => report.error) };
    });
    assert.deepEqual(crossKind.names, ['Keep Skill', 'Added Skill']);
    assert.deepEqual(crossKind.errors, []);
    await page.locator('.ytar2e-kind-button', { hasText: 'アイテム' }).click();
    await page.locator('.ytar2e-tab', { hasText: '検索・編集' }).click();
    const owned = page.locator('details', { has: page.locator('summary', { hasText: '現在所持品エディタ' }) });
    await owned.locator('summary').first().click();
    await owned.getByRole('button', { name: 'シートから読み込み', exact: true }).click();
    await page.locator('[name=items]').fill('Newer sheet contents @[1*20]\n\n: Heading');
    await owned.getByRole('button', { name: 'シートへ反映', exact: true }).click();
    assert.equal(await page.locator('[name=items]').inputValue(), 'Newer sheet contents @[1*20]\n\n: Heading');
    const malformedNote = await page.evaluate(() => {
      const t = window.YTAR2EEquipmentHelper.__test;
      const note = document.getElementsByName('battleOtherNote')[0];
      note.value = 'Before\n【データパレット:リンク効果】\nKeep following text';
      const before = note.value;
      t.setEquipmentForTest([{ name: 'Link', slots: ['HandR'], link: { tag: 'Test', threshold: 1, effect: 'Effect' } }]);
      t.appendLinkSummaryToSheet(t.state.equipment);
      return note.value === before;
    });
    assert.equal(malformedNote, true, 'a missing end marker must never erase following notes');
  } finally { await page.close(); }
};
