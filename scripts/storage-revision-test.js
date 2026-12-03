const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('serialized document writes reject stale tabs and avoid identical writes', async () => {
  const records = {};
  let listener, count = 0;
  const chrome = {
    runtime: { id: 'test-extension', onMessage: { addListener(fn) { listener = fn; } } },
    storage: { local: {
      get(key, done) { queueMicrotask(() => done({ [key]: records[key] })); },
      set(data, done) { Object.assign(records, data); count++; queueMicrotask(done); }
    } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/background.js'), 'utf8'), { chrome, structuredClone });
  const send = (name, revision, force = false) => new Promise(resolve => listener({
    type: 'ytar2e:save-document', key: 'ytar2e_equipment_document_v1',
    document: { schemaVersion: 2, equipment: [{ name }] }, expectedRevision: revision, force
  }, { id: chrome.runtime.id }, resolve));
  const [first, stale] = await Promise.all([send('First', 0), send('Stale', 0)]);
  assert.equal(first.saved, true);
  assert.equal(stale.conflict, true);
  assert.equal(records.ytar2e_equipment_document_v1.equipment[0].name, 'First');
  const stored = records.ytar2e_equipment_document_v1;
  records.ytar2e_equipment_document_v1 = { equipment: stored.equipment, meta: stored.meta, schemaVersion: stored.schemaVersion };
  assert.equal((await send('First', 0)).saved, true);
  assert.equal(count, 1, 'identical contents must not trigger another storage change');
  assert.equal((await send('Forced', 0, true)).revision, 2);
});
