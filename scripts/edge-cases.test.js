const test = require('node:test');
const assert = require('node:assert/strict');
const { loadContentApi } = require('./smoke-test');

test('mutation verdicts exclude browser timeouts and infrastructure failures', () => {
  const { classifyMutationResult } = require('./test-outcome');
  for (const failure of ['testCodeFailure TimeoutError: locator timed out', 'AssertionError testTimeoutFailure', 'testCodeFailure MODULE_NOT_FOUND', 'AssertionError round4 revert must apply']) {
    assert.equal(classifyMutationResult({ status: 1, stdout: failure }), 'inconclusive');
    assert.equal(classifyMutationResult({ status: 1, stdout: failure }, true), 'inconclusive');
  }
  assert.equal(classifyMutationResult({ status: null, error: { code: 'ETIMEDOUT' } }), 'timeout');
  assert.equal(classifyMutationResult({ status: 1, stderr: 'AssertionError: expected persisted deletion' }), 'detected');
  assert.equal(classifyMutationResult({ status: 0, stdout: 'passed' }), 'survived');
  for (const failure of ['testCodeFailure TypeError: helper is not a function', 'testCodeFailure SyntaxError: unexpected token', 'testCodeFailure Error: unrelated', 'testCodeFailure Error: mutated', 'Error: mutated', 'Error: mutated ippan', 'TimeoutError: locator.click: Timeout 5000ms exceeded']) assert.equal(classifyMutationResult({ status: 1, stderr: failure }), 'inconclusive');
});

test('quoted CSV/TSV cells preserve separators, newlines and escaped quotes', () => {
  const t = loadContentApi({ window: { confirm: () => false } }).__test;
  const parse = value => JSON.parse(JSON.stringify(t.parseDelimitedRows(value)));
  assert.deepEqual(parse('"Name, one","two""quoted"\n"line\nbreak",last\n'), [['Name, one', 'two"quoted'], ['line\nbreak', 'last']]);
  assert.deepEqual(parse('Name\t"memo\twith tab"'), [['Name', 'memo\twith tab']]);
  assert.throws(() => parse('"unfinished'), /引用符/);
  assert.throws(() => parse('x\n'.repeat(1001)), /中止/);
});

test('expressions and preset ID references survive normalization', () => {
  const api = loadContentApi();
  const skill = api.normalizeSkillDocument({ schemaVersion: 2, skills: [{ name: 'Expression', cost: 'SL×2', slMax: '効果参照' }] }).skills[0];
  assert.equal(skill.cost, 'SL×2');
  assert.equal(skill.slMax, '効果参照');
  assert.equal(api.normalizeSkillDocument({ schemaVersion: 2, skills: [{ name: 'Negative', cost: -1 }] }).skills[0].cost, 0);
  const value = api.__test.normalizeItemDocument({ schemaVersion: 2,
    items: [{ id: 'item-a', name: 'First' }, { id: 'item-b', name: 'Name, comma' }],
    presets: [{ name: 'Preset', itemNames: 'item-a\n"Name, comma"' }]
  }).document;
  assert.deepEqual(Array.from(value.presets[0].itemIds), ['item-a', 'item-b']);
});

test('invalid shapes and inherited lookup names are rejected clearly', () => {
  const api = loadContentApi();
  assert.equal(api.normalizeDocument({ schemaVersion: '2', equipment: [] }).schemaVersion, 2);
  for (const schemaVersion of [1.5, -1]) assert.throws(() => api.normalizeDocument({ schemaVersion, equipment: [] }), /schemaVersion/);
  for (const record of [null, {}, { name: {} }, { name: 'Named', id: {} }]) assert.throws(() => api.normalizeDocument({ schemaVersion: 2, equipment: [record] }));
  assert.equal(api.normalizeDocument({ schemaVersion: 2, equipment: [{ name: 'Bad', slots: ['constructor'] }] }).equipment[0].slots.length, 0);
  assert.throws(() => api.normalizeItemDocument({ schemaVersion: 2, items: [], presets: {} }), /presets/);
  assert.ok(!api.__test.formatUserError(new SyntaxError('secret input fragment')).includes('secret'));
});

test('duplicate deletion preserves whitespace, line endings and slot order differences', () => {
  const api = loadContentApi();
  const source = api.normalizeDocument({ schemaVersion: 2, equipment: [
    { id: 'a', name: 'Same', slots: ['HandR', 'HandL'], note: 'Line A\r\nLine B ' },
    { id: 'b', name: 'Same', slots: ['HandL', 'HandR'], note: 'Line A\nLine B' }
  ] });
  assert.equal(api.__test.createDuplicateRemovalPlan('equipment', source).count, 0);
  assert.equal(api.__test.createDuplicateRemovalPlan('equipment', source).similarGroups.length, 1);
});


test('name ordering reverses for voiced kana without losing deterministic ties', () => {
  const api = loadContentApi();
  const items = api.normalizeDocument({ schemaVersion: 2, equipment: [{ name: 'カ', slots: ['HandR'] }, { name: 'ガ', slots: ['HandR'] }] }).equipment;
  const ascending = Array.from(api.sortEquipmentItems(items, 'nameAsc'), item => item.name);
  const descending = Array.from(api.sortEquipmentItems(items, 'nameDesc'), item => item.name);
  assert.deepEqual(descending, [...ascending].reverse());
});


test('saved legacy blank names and large databases remain readable without relaxing imports', () => {
  const api = loadContentApi();
  for (const kind of ['equipment', 'skill', 'item']) {
    const key = kind === 'skill' ? 'skills' : kind === 'item' ? 'items' : 'equipment';
    for (const stamped of [false, true]) {
      const record = { id: 'legacy', name: 'Record', ...(stamped ? { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } : {}) };
      const blank = { schemaVersion: 2, [key]: [{ ...record, name: '' }] };
      const large = { schemaVersion: 2, [key]: Array.from({ length: 10001 }, (_, i) => ({ ...record, id: String(i) })) };
      assert.equal(api.__test.normalizeByKind(kind, blank, { stored: true }).document[key][0].name, '');
      assert.equal(api.__test.normalizeByKind(kind, large, { stored: true }).document[key].length, 10001);
      assert.throws(() => api.__test.normalizeByKind(kind, JSON.stringify(blank)), /名前がありません/);
      assert.equal(api.__test.normalizeByKind(kind, JSON.stringify(large)).document[key].length, 10001);
      const boundary = { ...large, [key]: large[key].slice(0, 10000) };
      assert.equal(api.__test.normalizeByKind(kind, boundary).document[key].length, 10000);
    }
  }
});


test('a failed storage save is retryable and invalidated extensions never write site storage', async () => {
  let fail = true, siteWrites = 0;
  const chrome = { runtime: { id: 'round2', sendMessage: async () => fail ? { saved: false, error: 'quota' } : { saved: true, revision: 1 } }, storage: { local: {} } };
  const api = loadContentApi({ chrome, localStorage: { getItem() { return null; }, setItem() { siteWrites++; } } });
  assert.equal(await api.__test.persistMirror('equipment'), false);
  assert.equal(api.__test.state.externalUpdates.equipment, false);
  fail = false;
  assert.equal(await api.__test.persistMirror('equipment'), true);
  chrome.runtime.id = undefined;
  assert.equal(await api.__test.persistMirror('equipment'), false);
  assert.equal(siteWrites, 0);
});
