const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function check(root, api, overrides = {}) {
  const read = name => Object.hasOwn(overrides, name) ? overrides[name] : fs.readFileSync(path.join(root, name), 'utf8');
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, JSON.parse(read('package.json')).version);
  assert.ok(manifest.name);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.ok(manifest.content_scripts?.some(entry => entry.world === 'MAIN' && entry.js.includes('src/main-world.js')));
  assert.ok(manifest.content_scripts?.some(entry => entry.world !== 'MAIN' && Array.isArray(entry.js) && entry.js.length > 0));
  for (const entry of manifest.content_scripts) {
    assert.ok(entry.matches?.length);
    for (const file of [...entry.js || [], ...entry.css || []]) assert.ok(read(file).trim(), `${file} must exist and be nonempty`);
  }
  for (const file of Object.values(manifest.icons)) assert.ok(fs.statSync(path.join(root, file)).size > 0);
  for (const [file, key, normalize] of [
    ['data/equipment.json', 'equipment', api.normalizeDocumentWithWarnings],
    ['data/skills.json', 'skills', api.__test.normalizeSkillDocument],
    ['data/items.json', 'items', api.__test.normalizeItemDocument]
  ]) {
    const raw = JSON.parse(read(file));
    assert.equal(raw.schemaVersion, 2, `${file} schema`);
    assert.ok(Array.isArray(raw[key]) && raw[key].length > 0, `${file} records`);
    const normalized = normalize(raw);
    assert.equal(normalized.document[key].length, raw[key].length);
    assert.deepEqual(Array.from(normalized.warnings), [], `${file} must normalize without warnings`);
  }
  const listeners = new Map();
  const replies = [];
  let calls = 0;
  vm.runInNewContext(read('src/main-world.js'), {
    document: {
      addEventListener(name, fn) { listeners.set(name, fn); },
      dispatchEvent(event) { if (event.type === 'ytar2e:page-function-result') replies.push(event.detail); listeners.get(event.type)?.(event); }
    },
    window: { calcBattle() { calls++; }, forbidden() { calls += 100; }, calcCash() { throw new Error('page error'); } },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    console
  });
  assert.ok(listeners.has('ytar2e:call-page-function'), 'MAIN world bridge must register');
  listeners.get('ytar2e:call-page-function')({ detail: { name: 'calcBattle', args: [] } });
  assert.equal(calls, 1, 'MAIN world bridge must call the page calculator');
  assert.equal(replies.at(-1).success, true);
  listeners.get('ytar2e:call-page-function')({ detail: { requestId: 'denied', name: 'forbidden', args: [] } });
  assert.equal(calls, 1, 'unlisted page functions must not run');
  assert.equal(replies.at(-1).success, false);
  listeners.get('ytar2e:call-page-function')({ detail: { requestId: 'throws', name: 'calcCash', args: [] } });
  assert.equal(replies.at(-1).success, false, 'page exceptions must be reported as failure');
}

function checkMutations(root, api) {
  for (const file of ['manifest.json', 'data/equipment.json', 'data/skills.json', 'data/items.json']) {
    assert.throws(() => check(root, api, { [file]: '{}' }), `${file} corruption must fail validation`);
  }
  assert.throws(() => check(root, api, { 'src/main-world.js': '/* bridge removed */' }), 'missing bridge behavior must fail');
  assert.throws(() => check(root, api, { 'src/main-world.js': '' }), 'empty bridge must fail');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  manifest.version = '99.0.0';
  assert.throws(() => check(root, api, { 'manifest.json': JSON.stringify(manifest) }), 'version mismatch must fail');
  console.log('Integrity checks passed, including seven corruption probes.');
}

module.exports = { check, checkMutations };
