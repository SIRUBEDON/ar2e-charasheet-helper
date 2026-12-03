const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness() {
  let focused;
  function element(tagName, className = '', text = '') {
    const node = {
      tagName, className, text, children: [], listeners: {}, disabled: false,
      setAttribute() {},
      appendChild(child) { child.parent = this; this.children.push(child); return child; },
      append(...children) { children.forEach(child => this.appendChild(child)); },
      remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); },
      addEventListener(name, handler) { this.listeners[name] = handler; },
      click() { if (!this.disabled) this.listeners.click(); },
      focus() { focused = this; },
      scrollIntoView() { this.scrolled = true; },
      get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
    };
    return node;
  }
  const panel = element('div');
  const kinds = ['equipment', 'skill', 'item'];
  const documents = Object.fromEntries(kinds.map(kind => [kind, { schemaVersion: 2, meta: {}, [kind === 'equipment' ? kind : kind + 's']: [{ id: 'keep', name: 'Keep' }] }]));
  const stored = structuredClone(documents);
  const files = [];
  const context = vm.createContext({
    window: { showSaveFilePicker: () => Promise.resolve({ createWritable: async () => ({ write: async text => files.push(JSON.parse(text)), close: async () => {} }) }) },
    document: { getElementById: () => panel, body: panel },
    createElement: element,
    KIND_LABELS: { equipment: '装備', skill: 'スキル', item: 'アイテム' },
    CURRENT_SCHEMA_VERSION: 2,
    STORAGE_KEYS: Object.fromEntries(kinds.map(kind => [kind, kind])),
    state: { writerId: 'round8', favorites: { equipment: [], skill: [], item: [] }, backups: {}, backupRestored: {} },
    clone: structuredClone,
    currentDocument: kind => structuredClone(documents[kind]),
    nowIso: () => '2026-11-28T00:00:00.000Z',
    storageGet: async key => structuredClone(stored[key]),
    storageSet: async () => { throw new Error('quota'); }
  });
  for (const file of ['ui/data-tab.js', 'storage/backup.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/content', file), 'utf8'), context, { filename: file });
  }
  const choose = (kind = 'equipment', purpose = '同梱データへの復帰') => context.chooseSaveFile({ suggestedName: `backup-${kind}.json` }, '退避してから続けます。', { kind, purpose });
  return { context, panel, documents, stored, files, choose, focused: () => focused };
}

test('R7-01: identical pending requests reuse focus without sharing a handle or starting a second continuation', async () => {
  const h = harness();
  let pickerCalls = 0;
  let inClick = false;
  let finishPicker;
  const handle = {};
  h.context.window.showSaveFilePicker = () => {
    assert.equal(inClick, true, 'K-14: picker runs in the execute click call stack');
    pickerCalls++;
    return new Promise(resolve => { finishPicker = resolve; });
  };
  const first = h.choose();
  const section = h.panel.children[0];
  const save = section.children[1];
  await assert.rejects(h.choose(), /装備DB.*同梱データへの復帰.*待っています/);
  assert.equal(h.panel.children.length, 1);
  assert.equal(h.focused(), save);
  assert.equal(pickerCalls, 0);
  inClick = true;
  save.click();
  save.click();
  inClick = false;
  assert.equal(pickerCalls, 1);
  await assert.rejects(h.choose(), /待っています/);
  assert.equal(h.focused(), section, 'the busy request remains focusable');
  finishPicker(handle);
  assert.equal(await first, handle);
  assert.equal(h.panel.children.length, 0);
  const retry = h.choose();
  const rejected = assert.rejects(retry, { name: 'AbortError' });
  h.panel.children[0].children[2].click();
  await rejected;
});

test('R7-01: different kinds and purposes remain available and every explanation names its target', async () => {
  const h = harness();
  const requests = [h.choose(), h.choose('skill'), h.choose('item'), h.choose('equipment', 'JSONの置換')];
  assert.equal(h.panel.children.length, 4);
  for (const [i, label] of ['装備DB（同梱データへの復帰）', 'スキルDB（同梱データへの復帰）', 'アイテムDB（同梱データへの復帰）', '装備DB（JSONの置換）'].entries()) {
    assert.ok(h.panel.children[i].textContent.includes(label));
  }
  const rejected = requests.map(request => assert.rejects(request, { name: 'AbortError' }));
  [...h.panel.children].forEach(section => section.children[2].click());
  await Promise.all(rejected);
  assert.equal(h.panel.children.length, 0);
});

test('R7-01: cancelled, synchronously failed and asynchronously failed selection allow the same request to be retried', async () => {
  const h = harness();
  for (const picker of [() => { throw new Error('sync'); }, () => Promise.reject(new Error('async'))]) {
    h.context.window.showSaveFilePicker = picker;
    const request = h.choose();
    const rejected = assert.rejects(request, /sync/);
    h.panel.children[0].children[1].click();
    await rejected;
    assert.equal(h.panel.children.length, 0);
  }
  const request = h.choose();
  const rejected = assert.rejects(request, { name: 'AbortError' });
  h.panel.children[0].children[2].click();
  await rejected;
});

test('R7-01: repeated required backups offer one confirmation and only the original request writes', async () => {
  const h = harness();
  const first = h.context.saveBackup('equipment', { required: true, purpose: '同梱データへの復帰' });
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(h.context.saveBackup('equipment', { required: true, purpose: '同梱データへの復帰' }), /待っています/);
  assert.equal(h.panel.children.length, 1);
  h.panel.children[0].children[1].click();
  await first;
  assert.equal(h.files.length, 1);
  assert.deepEqual(h.stored.equipment, h.documents.equipment);
});

test('R7-02: all three kinds archive the latest stars added or removed while confirmation is pending', async () => {
  for (const kind of ['equipment', 'skill', 'item']) for (const removing of [false, true]) {
    const h = harness();
    h.context.state.favorites[kind] = removing ? ['keep'] : [];
    const request = h.context.saveBackup(kind, { required: true });
    await new Promise(resolve => setImmediate(resolve));
    h.context.state.favorites[kind] = removing ? [] : ['keep'];
    // A different kind changing must not block this kind's backup.
    h.context.state.favorites[kind === 'equipment' ? 'skill' : 'equipment'] = ['other'];
    h.panel.children[0].children[1].click();
    const backup = await request;
    const expected = removing ? [] : ['keep'];
    assert.deepEqual(h.files[0].meta.paletteFavorites, expected, kind);
    assert.deepEqual(backup.favorites, expected, kind);
    assert.deepEqual(h.context.state.backups[kind].favorites, expected, kind);
  }
});

test('R7-02: stars are captured after the picker and createWritable finish, immediately before write', async () => {
  const h = harness();
  let selected, writableReady;
  h.context.window.showSaveFilePicker = () => new Promise(resolve => { selected = resolve; });
  const request = h.context.saveBackup('equipment', { required: true });
  await new Promise(resolve => setImmediate(resolve));
  h.panel.children[0].children[1].click();
  selected({ createWritable: () => new Promise(resolve => { writableReady = resolve; }) });
  await new Promise(resolve => setImmediate(resolve));
  h.context.state.favorites.equipment = ['keep'];
  writableReady({ write: async text => h.files.push(JSON.parse(text)), close: async () => {} });
  await request;
  assert.deepEqual(h.files[0].meta.paletteFavorites, ['keep']);
});

test('R7-02: star changes during write, close or final DB read prevent replacement from being authorized', async () => {
  for (const stage of ['write', 'close', 'read']) {
    const h = harness();
    h.context.state.favorites.equipment = ['keep'];
    const change = () => { h.context.state.favorites.equipment = []; };
    let closed = false;
    h.context.window.showSaveFilePicker = async () => ({ createWritable: async () => ({
      write: async text => { h.files.push(JSON.parse(text)); if (stage === 'write') change(); },
      close: async () => { closed = true; if (stage === 'close') change(); }
    }) });
    const read = h.context.storageGet;
    h.context.storageGet = async key => { const value = await read(key); if (stage === 'read' && closed) change(); return value; };
    const request = h.context.saveBackup('equipment', { required: true });
    const rejected = assert.rejects(request, /バックアップ中にDBまたは★が変更/);
    await new Promise(resolve => setImmediate(resolve));
    h.panel.children[0].children[1].click();
    await rejected;
    assert.equal(closed, true);
    assert.deepEqual(h.files[0].meta.paletteFavorites, ['keep'], stage);
    assert.equal(h.context.state.backups.equipment, undefined, 'a stale archive is not marked successful');
    assert.deepEqual(h.stored.equipment, h.documents.equipment, 'the original DB remains');
  }
});
