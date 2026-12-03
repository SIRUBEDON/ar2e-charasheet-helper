const test = require('node:test');
const assert = require('node:assert/strict');
const { loadContentApi } = require('./smoke-test');

test('K-11/K-12: document version repairs do not exclude valid records; non-string names survive defaults', () => {
  const t = loadContentApi().__test;
  for (const [kind, key] of [['equipment', 'equipment'], ['skill', 'skills'], ['item', 'items']]) {
    const inspection = t.inspectImportInput(kind, { schemaVersion: 3, [key]: [{ id: 'keep', name: 'Keep' }, { id: 'number', name: 123 }] });
    assert.match(inspection.issues[0], /版番号 3 → 2/);
    assert.deepEqual(Array.from(inspection.invalid), [1], 'only the actual name repair belongs to a record');
    assert.equal(inspection.raw[key][1].name, '123');
    assert.match(inspection.issues[1], /名前 123 → "123"/);
    assert.equal(t.normalizeByKind(kind, inspection.raw, { stored: true }).document[key][1].name, '123');
    const versionOnly = t.inspectImportInput(kind, { schemaVersion: 3, [key]: [{ name: 'Keep' }] });
    assert.equal(versionOnly.invalid.size, 0);
    assert.equal(versionOnly.issues.length, 1, 'version repair appears once at document level');
  }
});

test('K-12: filtered item export drops empty presets and retains partial ID/name references', () => {
  const t = loadContentApi().__test;
  t.setInventoryItemsForTest([{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }]);
  t.state.itemSearchQuery = 'One';
  t.state.itemPresets = [
    { id: 'outside', name: 'Outside', itemIds: ['two'], itemNames: [] },
    { id: 'partial', name: 'Partial', itemIds: ['one', 'two'], itemNames: [] },
    { id: 'names', name: 'Names', itemIds: [], itemNames: ['One', 'Two'] },
    { id: 'empty', name: 'Empty', itemIds: [], itemNames: [] }
  ];
  const filtered = JSON.parse(JSON.stringify(t.exportDocumentForKind('item', 'filtered')));
  assert.deepEqual(filtered.presets.map(preset => preset.id), ['partial', 'names']);
  assert.deepEqual(filtered.presets[0].itemIds, ['one']);
  assert.deepEqual(filtered.presets[1].itemNames, ['One']);
  assert.equal(t.exportDocumentForKind('item', 'all').presets.length, 4, 'whole DB export preserves all presets');
  assert.equal(t.state.itemPresets[0].itemIds[0], 'two', 'export does not edit the DB');
});
