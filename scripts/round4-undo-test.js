const assert = require('node:assert/strict');

module.exports = async function undoTests(context, page, hokanjo = false) {
  const session = await context.newCDPSession(page), contexts = [];
  session.on('Runtime.executionContextCreated', event => contexts.push(event.context));
  await session.send('Runtime.enable');
  const isolated = contexts.find(value => value.name.includes('chrome-extension://') || value.origin.startsWith('chrome-extension://'));
  assert.ok(isolated, 'undo test needs real extension world');
  const run = async expression => {
    const reply = await session.send('Runtime.evaluate', { expression, contextId: isolated.id, awaitPromise: true, returnByValue: true });
    assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  const field = name => page.locator(`[name="${name}"]`).first();
  const clearToasts = () => run("document.querySelectorAll('.ytar2e-toast').forEach(el=>el.remove())");
  const retry = async (action, name, label) => {
    await clearToasts();
    const before = await field(name).inputValue();
    assert.ok(await run(action), label + ': action must write');
    const after = await field(name).inputValue();
    assert.notEqual(after, before, label + ': transfer changes target');
    await field(name).evaluate(el => { el.value = 'Manual protected'; });
    const undo = page.getByRole('button', { name: '元に戻す', exact: true });
    await undo.click();
    assert.equal(await field(name).inputValue(), 'Manual protected', label + ': preserve manual input');
    assert.equal(await undo.count(), 1, label + ': rejected undo stays retryable');
    await field(name).evaluate((el, value) => { el.value = value; }, after);
    await undo.click();
    assert.equal(await field(name).inputValue(), before, label + ': retry restores original value');
    assert.equal(await undo.count(), 0, label + ': retry dismisses undo');
  };
  try {
    const name = hokanjo ? 'IR_name' : 'armamentHandRName';
    const unused = hokanjo ? 'IR_only_cls' : 'armamentHandRType';
    await run(`window.round4Equipment=normalizeDocument({schemaVersion:2,equipment:[{id:'undo-probe',name:'Undo probe',slots:['HandR'],price:10}]}).document.equipment[0]; delete window.round4Equipment.classRestriction;`);
    const modeBefore = hokanjo ? await run("[getField(document,'IR_Auto_Select').checked, getField(document,'IR_name').style.display, getField(document,'IR_id').style.display]") : null;
    await retry("applyEquipmentToSlotWithUndo(window.round4Equipment,'HandR')", name, 'equipment / ' + hokanjo);
    if (hokanjo) assert.deepEqual(await run("[getField(document,'IR_Auto_Select').checked, getField(document,'IR_name').style.display, getField(document,'IR_id').style.display]"), modeBefore, 'hokanjo undo restores input mode and its unchanged display');
    await clearToasts();
    const normalizedBefore = await field(name).inputValue();
    await field(name).evaluate(el => el.addEventListener('input', () => { el.value = el.value.toUpperCase(); }, { once: true }));
    await run("applyEquipmentToSlotWithUndo(window.round4Equipment,'HandR')");
    assert.equal(await field(name).inputValue(), 'UNDO PROBE', 'synchronous site normalization runs');
    await page.getByRole('button', { name: '元に戻す', exact: true }).click();
    assert.equal(await field(name).inputValue(), normalizedBefore, 'synchronous normalization must not reject immediate undo');
    // Also cover writes whose value already equalled the transferred value.
    await field(name).evaluate(el => { el.value = 'Undo probe'; });
    await clearToasts();
    await run("applyEquipmentToSlotWithUndo(window.round4Equipment,'HandR')");
    await field(name).evaluate(el => { el.value = 'Changed after equal write'; });
    await page.getByRole('button', { name: '元に戻す', exact: true }).click();
    assert.equal(await field(name).inputValue(), 'Changed after equal write', 'same-value owned write remains protected');
    assert.equal(await page.getByRole('button', { name: '元に戻す', exact: true }).count(), 1);
    for (const action of ["applyEquipmentToSlotWithUndo(window.round4Equipment,'HandR')", "clearSlotWithUndo('HandR')"]) {
      await clearToasts();
      await field(name).evaluate(el => { el.value = 'Before equipment action'; });
      assert.ok(await run(action));
      // A delayed site calculation changes a property the extension did not write.
      await page.evaluate(({ name, unused, hokanjo }) => new Promise(resolve => setTimeout(() => {
        document.getElementsByName(name)[0].style.display = 'inline-block';
        if (hokanjo && actionIsApply()) document.getElementsByName(unused)[0].value = 'Site calculation';
        function actionIsApply() { return document.getElementsByName(name)[0].value === 'Undo probe'; }
        resolve();
      }, 0)), { name, unused, hokanjo });
      await page.getByRole('button', { name: '元に戻す', exact: true }).click();
      assert.equal(await field(name).inputValue(), 'Before equipment action', 'unowned site display must not block equipment undo');
      assert.equal(await field(name).evaluate(el => el.style.display), 'inline-block', 'undo preserves site display');
      assert.equal(await page.getByRole('button', { name: '元に戻す', exact: true }).count(), 0);
      if (hokanjo && action.startsWith('apply')) assert.equal(await field(unused).inputValue(), 'Site calculation', 'undo preserves an unwritten slot field');
    }
    {
      if (hokanjo) {
        await retry("performSheetActionWithUndo('skill',()=>applySkillToEmptyRow(normalizeSkillDocument({schemaVersion:2,skills:[{name:'Undo skill'}]}).document.skills[0]))", 'skill_name[]', 'K-04 hokanjo generic skill');
        await retry("performSheetActionWithUndo('inventory',()=>applyInventoryItemToSheet({name:'Undo inventory',weight:1}))", 'item_name[]', 'K-04 hokanjo inventory');
        await retry("performSheetActionWithUndo('purchase',()=>appendInventoryItemPurchaseToCashbook({name:'Undo purchase',price:20}))", 'money', 'K-04 hokanjo purchase');
      } else {
      await retry("performSheetActionWithUndo('skill',()=>applySkillToEmptyRow(normalizeSkillDocument({schemaVersion:2,skills:[{name:'Undo skill'}]}).document.skills[0]))", 'skill1Name', 'N-03 generic skill');
      await retry("performSheetActionWithUndo('inventory',()=>applyInventoryItemToSheet({name:'Undo inventory',weight:1}))", 'items', 'N-03 generic inventory');
      await retry("performSheetActionWithUndo('item purchase',()=>appendInventoryItemPurchaseToCashbook({id:'undo-item',name:'Undo purchase',price:20}))", 'cashbook', 'N-03 generic item purchase');
      await retry('appendEquipmentPurchaseToCashbookWithUndo(window.round4Equipment)', 'cashbook', 'T-07 single equipment purchase');
      await run("setFieldValue(document,'armamentHandRName','Undo probe')");
      await retry('appendEquippedEquipmentPurchasesToCashbookWithUndo(document,window,[window.round4Equipment]).count', 'cashbook', 'T-07 bulk equipment purchase');
      await retry("appendLinkSummaryToSheetWithUndo([{name:'Link',link:{tag:'Probe',threshold:1,effect:'Effect'}}])", 'battleOtherNote', 'T-07 remarks link');
    }
    }
    console.log('MV3 round4: undo manual protection, retry, owned fields and delayed fixture calculation / ' + (hokanjo ? 'hokanjo' : 'ytsheet'));
  } finally { await session.detach(); }
};
