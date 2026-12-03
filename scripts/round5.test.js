const test = require('node:test');
const assert = require('node:assert/strict');
const { loadContentApi } = require('./smoke-test');

test('F2-F5: legacy values, numeric versions, dates and missing preset references survive stored reads', async () => {
  const store = {};
  const api = loadContentApi({ localStorage: { getItem: key => store[key] || null, setItem: (key, value) => { store[key] = value; } } });
  const t = api.__test;
  for (const [kind, key, record] of [
    ['equipment', 'equipment', { name: '', slots: ['handr'], equipLevel: 0, weight: -1 }],
    ['skill', 'skills', { name: '', slMax: 0, cost: -1 }],
    ['item', 'items', { name: '', kind: 'Mount', storage: { mode: 'ZEROweight' } }]
  ]) {
    const raw = { schemaVersion: '2', [key]: Array.from({ length: 10001 }, (_, index) => ({ ...record, id: String(index), createdAt: '2026/01/02 03:04', updatedAt: '2026-01-03' })) };
    if (kind === 'item') raw.presets = [{ id: 'preset', name: 'Missing', itemIds: ['ghost-id'] }];
    store[t.STORAGE_KEYS[kind]] = JSON.stringify(raw);
    const loaded = await t.loadInitialDocument(kind);
    assert.equal(loaded.document[key].length, 10001);
    assert.equal(loaded.document[key][0].createdAt, '2026/01/02 03:04');
    assert.equal(loaded.document[key][0].updatedAt, '2026-01-03');
    if (kind === 'item') assert.deepEqual(Array.from(loaded.document.presets[0].itemIds), ['ghost-id']);
  }
});

test('F2: inspection lists per-record repairs and accepts case differences', () => {
  const t = loadContentApi().__test;
  const equipment = t.inspectImportInput('equipment', { schemaVersion: '2', equipment: [{ name: 'Good', slots: ['HANDR'] }, { name: 'Bad', slots: ['頭部'] }, {}] });
  assert.deepEqual(Array.from(equipment.invalid), [1, 2]);
  assert.match(equipment.issues.join('\n'), /2件目.*部位/);
  assert.match(equipment.issues.join('\n'), /3件目.*名前/);
  assert.equal(t.inspectImportInput('item', { items: [{ name: 'Mount', kind: 'Mount', storage: { mode: 'ZEROWEIGHT' } }] }).issues.length, 0);
  assert.equal(t.inspectImportInput('skill', { skills: [{ name: 'Legacy', slMax: 0, cost: -1 }] }).issues.length, 1);
});

test('F7: similar names are preserved on deletion and append; exact content is skipped', () => {
  const api = loadContentApi(), t = api.__test;
  const source = api.normalizeDocument({ equipment: ['剣１', '剣1', '剣①', ' 剣1 '].map((name, index) => ({ id: String(index), name })) });
  const plan = t.createDuplicateRemovalPlan('equipment', source);
  assert.equal(plan.count, 0);
  assert.ok(plan.similarGroups.length >= 2);
  const merged = t.mergeImportDocuments('equipment', [{ document: source, label: 'similar' }, { document: source, label: 'exact' }], { schemaVersion: 2, equipment: [] }, true);
  assert.equal(merged.document.equipment.length, 4);
  assert.equal(merged.reports[1].skippedCount, 4);
});

test('F11: no-ID pages use the legacy common key and manual level precedes detection', async () => {
  const store = {};
  const api = loadContentApi({ localStorage: { getItem: key => store[key] || null, setItem: (key, value) => { store[key] = value; } } }), t = api.__test;
  assert.equal(t.characterLevelStorageKey(), t.STORAGE_KEYS.characterLevelOverride);
  await t.saveCharacterLevelOverride('7');
  assert.equal(JSON.parse(store[t.STORAGE_KEYS.characterLevelOverride]), '7');
  const document = { getElementsByName: name => name === 'level' ? [{ value: '3' }] : [] };
  assert.equal(t.getCurrentCharacterLevel(document), 7);
  t.state.characterLevelOverride = '';
  assert.equal(t.getCurrentCharacterLevel(document), 3);
});

test('F10: legacy backup stays recoverable after four append backups', async () => {
  const old = { schemaVersion: 2, equipment: [{ id: 'old', name: 'Old restore point' }] };
  const store = { ytar2e_backup_equipment_v1: JSON.stringify({ document: old, favorites: ['old'], previous: [], meta: { createdAt: '2026-01-01' } }) };
  const t = loadContentApi({ localStorage: { getItem: key => store[key] || null, setItem: (key, value) => { store[key] = value; } } }).__test;
  t.setEquipmentForTest([{ id: 'new', name: 'Current' }]);
  for (let index = 0; index < 4; index++) await t.appendDocumentFromInput('equipment', { equipment: [{ id: String(index), name: 'Append '+index }] }, 'append');
  const backup = JSON.parse(store.ytar2e_backup_equipment_v1);
  assert.deepEqual(backup.protected.document, old);
  assert.equal(backup.previous.length, 2);
  t.state.backupSelection.equipment = 'protected';
  await t.restoreBackup('equipment');
  assert.equal(t.state.equipment[0].name, 'Old restore point');
});
