const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async function checkAccessibleUi(browser, root, screenshots = false) {
  for (const [name, viewport, colorScheme] of [['desktop-light', { width: 1280, height: 900 }, 'light'], ['mobile-dark', { width: 375, height: 812 }, 'dark']]) {
    const page = await browser.newPage({ viewport, colorScheme, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(pathToFileURL(path.join(root, 'test/fixture.html')).href + '?mode=blanksheet');
      await page.addStyleTag({ path: path.join(root, 'src/content.css') });
      await require('./content-loader').inject(page, root);
      const toggle = page.locator('#ytar2e-toggle'), panel = page.locator('#ytar2e-panel');
      await toggle.waitFor();
      assert.equal(await panel.evaluate(el => el.inert && el.hidden), true);
      await toggle.click();
      await page.waitForFunction(() => document.activeElement?.matches('#ytar2e-panel input[type=search]'));
      await page.getByRole('tab', { name: '検索・編集' }).focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.getByRole('tab', { name: 'データ管理' }).getAttribute('aria-selected'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await panel.isVisible(), false);
      assert.equal(await toggle.evaluate(el => document.activeElement === el), true);
      await toggle.click();
      await page.getByRole('tab', { name: '検索・編集' }).click();
      if (viewport.width > 640) {
        const handle = page.getByRole('separator', { name: 'パネルの幅' });
        const before = (await panel.boundingBox()).width;
        await handle.focus(); await page.keyboard.press('ArrowLeft');
        assert.equal(Math.round((await panel.boundingBox()).width), Math.round(before + 16));
        await page.keyboard.press('ArrowRight');
        const rect = await handle.boundingBox();
        await page.mouse.click(rect.x + rect.width / 2, rect.y + 100, { button: 'right' });
        assert.equal(Math.round((await panel.boundingBox()).width), Math.round(before));
        await page.mouse.move(rect.x + rect.width / 2, rect.y + 100);
        await page.mouse.down(); await page.mouse.move(rect.x - 40, rect.y + 100);
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        assert.equal(await panel.evaluate(el => el.classList.contains('ytar2e-resizing')), false);
        await page.mouse.up();
        await handle.focus(); await page.keyboard.press('Home');
        for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
      } else assert.ok((await panel.boundingBox()).width <= viewport.width - 40);
      const filter = panel.locator('.ytar2e-filter-panel');
      await filter.evaluate(el => { el.open = true; });
      await page.getByRole('tab', { name: 'データ管理' }).click();
      await page.getByRole('tab', { name: '検索・編集' }).click();
      assert.equal(await filter.evaluate(el => el.open), true, 'filter expansion must survive tab switches');
      await panel.locator('input[type=search]').fill('片手武器');
      await page.waitForFunction(() => window.YTAR2EEquipmentHelper.__test.state.searchQuery === '片手武器');
      await panel.locator('.ytar2e-filter-reset').click();
      assert.equal(await panel.locator('input[type=search]').inputValue(), '');
      const field = page.locator('[name=armamentHandRName]');
      await field.evaluate(el => { el.style.cssText = 'position:fixed;bottom:8px;left:8px;width:180px'; });
      await page.evaluate(() => {
        const items = window.YTAR2EEquipmentHelper.__test.state.equipment;
        const source = items.find(item => item.name.includes('片手武器'));
        for (let i = 0; i < 13; i++) items.push({ ...source, id: `ui-limit-${i}`, name: `片手武器 UI ${i}` });
      });
      await field.fill('片手武器');
      await page.locator('#ytar2e-suggest [role=option]').first().waitFor();
      assert.equal(await page.locator('#ytar2e-suggest [role=option]').count(), 12);
      assert.match(await page.locator('#ytar2e-suggest').textContent(), /先頭12件を表示/);
      const popup = await page.locator('#ytar2e-suggest').boundingBox(), input = await field.boundingBox();
      assert.ok(popup.y < input.y && popup.y >= 0 && popup.y + popup.height <= viewport.height);
      await page.keyboard.press('Escape');
      await field.fill('片手武器');
      await page.locator('#ytar2e-suggest [role=option]').first().waitFor();
      await page.keyboard.press('Escape');
      await field.press('Alt+Delete');
      assert.equal(await field.inputValue(), '', 'keyboard reset must clear its native field');
      await field.evaluate(el => el.removeAttribute('style'));
      await panel.locator('.ytar2e-content').evaluate(el => { el.scrollTop = 0; });
      if (screenshots) {
        fs.mkdirSync(path.join(root, 'dist/qa'), { recursive: true });
        await page.screenshot({ path: path.join(root, `dist/qa/ui-${name}.png`) });
      }
      await page.emulateMedia({ media: 'print' });
      assert.equal(await panel.isVisible(), false, 'extension controls must not print');
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
};
